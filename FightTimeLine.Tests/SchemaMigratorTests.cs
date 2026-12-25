using System;
using System.Collections.Generic;
using System.Data.Common;
using System.Linq;
using System.Threading.Tasks;
using FightTimeLine.Auth;
using FightTimeLine.Controllers;
using FightTimeLine.DataLayer;
using FightTimeLine.DataModels;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Logging.Abstractions;
using Xunit;

namespace FightTimeLine.Tests
{
     /// <summary>
     /// A test that needs a MySQL server. It runs when the environment variable FTL_TEST_MYSQL
     /// holds a connection string without a database, of an account that may create and drop
     /// databases (the Tests workflow starts a server for it); otherwise it is skipped. Every
     /// test makes a database of its own, named ftl_test_…, and drops it.
     /// </summary>
     public sealed class MySqlFactAttribute : FactAttribute
     {
          public const string Variable = "FTL_TEST_MYSQL";

          public static string Server => Environment.GetEnvironmentVariable(Variable);

          public MySqlFactAttribute()
          {
               if (string.IsNullOrWhiteSpace(Server))
                    Skip = $"Needs a MySQL server: set {Variable} to a connection string without a database.";
          }
     }

     /// <summary>What needs no database: the migrations as they are written.</summary>
     public class MigrationsTests
     {
          private static FightTimelineDataContext Context() => new DesignTimeContextFactory().CreateDbContext(Array.Empty<string>());

          // The guard against the way the schema was changed before migrations: an entity changed,
          // and the database of the site left to be altered by hand.
          [Fact]
          public void Every_change_of_the_model_has_a_migration()
          {
               using var context = Context();

               Assert.False(context.Database.HasPendingModelChanges(),
                    "The entities changed since the last migration. Add one: dotnet ef migrations add <Name> " +
                    "--project FightTimeLine --output-dir DataLayer/Migrations");
          }

          [Fact]
          public void The_baseline_is_the_first_migration()
          {
               using var context = Context();

               var first = context.Database.GetMigrations().First();

               Assert.Equal(SchemaMigrator.BaselineMigration, first);
          }

          // A migration is recorded by its id: one that is renamed, or put before one a database
          // already has, would be skipped or run out of order there.
          [Fact]
          public void Migrations_are_only_ever_added_at_the_end()
          {
               using var context = Context();

               var known = new[]
               {
                    "20261212085748_Initial", "20261212090209_AttackCatalogs", "20261212120044_AttackCatalogSequences",
                    "20261220002607_PlanVersions", "20261225081559_PlanEditors", "20261225151542_PublishedPlans",
                    "20261225225058_PublishedRotations"
               };

               Assert.Equal(known, context.Database.GetMigrations().Take(known.Length).ToArray());
          }
     }

     public class SchemaMigratorTests
     {
          private static readonly ILogger Logger = NullLogger.Instance;

          /// <summary>A database of its own on the test server, dropped at the end.</summary>
          private sealed class Database : IDisposable
          {
               public string Name { get; } = "ftl_test_" + Guid.NewGuid().ToString("N").Substring(0, 12);

               public Database()
               {
                    Run(MySqlFactAttribute.Server, $"CREATE DATABASE `{Name}`");
               }

               private string ConnectionString
               {
                    get
                    {
                         var builder = new DbConnectionStringBuilder { ConnectionString = MySqlFactAttribute.Server };
                         builder["database"] = Name;
                         return builder.ConnectionString;
                    }
               }

               public FightTimelineDataContext NewContext() => SchemaMigrator.NewContext(ConnectionString);

               /// <summary>A context that does something just before it saves for the first time.</summary>
               public FightTimelineDataContext NewContext(Func<Task> beforeFirstSave) => new FightTimelineDataContext(
                    new DbContextOptionsBuilder<FightTimelineDataContext>()
                         .UseMySQL(ConnectionString)
                         .AddInterceptors(new BeforeFirstSave(beforeFirstSave))
                         .Options);

               public void Run(params string[] statements)
               {
                    foreach (var statement in statements)
                         Run(ConnectionString, statement);
               }

               public List<string> Column(string sql)
               {
                    using var context = NewContext();
                    context.Database.OpenConnection();
                    using var command = context.Database.GetDbConnection().CreateCommand();
                    command.CommandText = sql;
                    using var reader = command.ExecuteReader();
                    var values = new List<string>();
                    while (reader.Read())
                         values.Add(Convert.ToString(reader.GetValue(0)));
                    return values;
               }

               public List<string> Tables() => Column(
                    "SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() ORDER BY TABLE_NAME");

               public List<string> History() => Tables().Contains("__EFMigrationsHistory")
                    ? Column("SELECT MigrationId FROM `__EFMigrationsHistory` ORDER BY MigrationId")
                    : new List<string>();

               /// <summary>
               /// The database as it was before migrations: the tables of the first migration, as
               /// EnsureCreated made them, and no migration recorded.
               /// </summary>
               public void MakeAsBeforeMigrations(bool emptyHistoryTable)
               {
                    using var context = NewContext();
                    var assembly = context.GetService<IMigrationsAssembly>();
                    var baseline = assembly.CreateMigration(assembly.Migrations[SchemaMigrator.BaselineMigration],
                         context.Database.ProviderName);
                    var commands = context.GetService<IMigrationsSqlGenerator>().Generate(baseline.UpOperations);
                    Run(commands.Select(command => command.CommandText).ToArray());
                    // a site from before migrations called Migrate with none to apply: that made the table
                    if (emptyHistoryTable)
                         Run(context.GetService<IHistoryRepository>().GetCreateIfNotExistsScript());
               }

               private static void Run(string connectionString, string statement)
               {
                    using var context = SchemaMigrator.NewContext(connectionString);
                    context.Database.OpenConnection();
                    using var command = context.Database.GetDbConnection().CreateCommand();
                    command.CommandText = statement;
                    command.ExecuteNonQuery();
               }

               public void Dispose()
               {
                    Run(MySqlFactAttribute.Server, $"DROP DATABASE IF EXISTS `{Name}`");
               }
          }

          private static string[] AllMigrations()
          {
               using var context = new DesignTimeContextFactory().CreateDbContext(Array.Empty<string>());
               return context.Database.GetMigrations().ToArray();
          }

          [MySqlFact]
          public void A_new_database_gets_every_migration()
          {
               using var database = new Database();
               using var context = database.NewContext();

               var before = SchemaMigrator.Inspect(context);
               var after = SchemaMigrator.Migrate(context, Logger);

               Assert.Equal(SchemaState.Empty, before.State);
               Assert.Equal(AllMigrations(), before.Pending);
               Assert.Equal(SchemaState.Migrated, after.State);
               Assert.Equal(AllMigrations(), after.Applied);
               Assert.Empty(after.Pending);
               Assert.Equal(AllMigrations(), database.History());
               Assert.Contains("AttackCatalogs", database.Tables());
               Assert.Contains("Users", database.Tables());
          }

          [MySqlFact]
          public void The_site_reads_and_writes_what_the_migrations_made()
          {
               using var database = new Database();
               using (var context = database.NewContext())
                    SchemaMigrator.Migrate(context, Logger);
               var id = Guid.NewGuid();
               var made = new DateTimeOffset(2026, 12, 12, 9, 30, 0, 123, TimeSpan.Zero);

               using (var context = database.NewContext())
               {
                    context.Users.Add(new UserEntity { Name = "Alice" });
                    context.AttackCatalogs.Add(new AttackCatalogEntity
                    {
                         Identifier = id, Name = "Bahamut", UserName = "Alice", Game = "ffxiv", Reference = 93,
                         Data = "[]", AttackCount = 0, CreateDate = made, ModifiedDate = made
                    });
                    context.PlanVersions.Add(new PlanVersionEntity
                    {
                         Identifier = id, Fight = id, Name = "option B", UserName = "Alice", Data = "{}", CreateDate = made
                    });
                    context.SaveChanges();
               }

               using (var context = database.NewContext())
               {
                    var read = Controllers.CatalogsController.ListQuery(context, "ffxiv", 93, false, null).Single();
                    Assert.Equal(id, read.Identifier);
                    Assert.Equal(made, read.CreateDate);
                    Assert.Empty(Controllers.CatalogsController.ListQuery(context, "ffxiv", 94, false, null));
                    Assert.Equal("Bahamut", Controllers.CatalogsController.MineQuery(context, "ffxiv", "Alice").Single().Name);
                    var version = Controllers.PlanVersionsController.ListQuery(context, id).Single();
                    Assert.Equal("option B", version.Name);
                    Assert.Equal(made, version.CreateDate);
                    Assert.Empty(Controllers.PlanVersionsController.ListQuery(context, Guid.NewGuid()));
               }
          }

          // What the in-memory tests cannot show: the SQL of every step, names compared as MySQL
          // compares them, and the unique index of a plan's editors.
          [MySqlFact]
          public async Task A_plan_is_shared_with_editors_on_the_database_the_migrations_made()
          {
               using var database = new Database();
               using (var context = database.NewContext())
                    SchemaMigrator.Migrate(context, Logger);
               var plan = Guid.NewGuid();
               var id = plan.ToString("N");
               using (var context = database.NewContext())
               {
                    context.Users.AddRange(new UserEntity { Name = "Alice" }, new UserEntity { Name = "Bob" },
                         new UserEntity { Name = "Carol" });
                    context.Fights.Add(new FightEntity
                    {
                         Identifier = plan, Name = "plan", UserName = "Alice", Data = "{}", Game = "ffxiv:savage", IsDraft = false
                    });
                    context.PlanInvites.Add(new PlanInviteEntity
                    {
                         Identifier = Guid.NewGuid(), Fight = plan, TokenHash = "ended",
                         CreateDate = DateTimeOffset.UtcNow.AddDays(-2), ExpireDate = DateTimeOffset.UtcNow.AddDays(-1)
                    });
                    await context.SaveChangesAsync();
               }
               var hub = new RecordingHubContext();
               PlanAccessController Access(FightTimelineDataContext context, string name) =>
                    PlanAccessControllerTests.Controller(context, hub, name);
               static T Value<T>(IActionResult result) => Assert.IsType<T>(Assert.IsType<JsonResult>(result).Value);

               // Bob is added by another request just before this one saves, the name typed another way
               using var first = database.NewContext();
               IActionResult other = null;
               using var second = database.NewContext(async () =>
                    other = await Access(first, "Alice").AddEditor(id, new PlanEditorRequest { UserName = " bob " }, default));
               var added = await Access(second, "Alice").AddEditor(id, new PlanEditorRequest { UserName = "Bob" }, default);
               Assert.Equal("Bob", Value<PlanEditorData>(other).UserName);
               Assert.Equal("Bob", Value<PlanEditorData>(added).UserName);
               Assert.Equal(1, first.PlanEditors.Count());

               using var third = database.NewContext();
               var access = Value<PlanAccessData>(await Access(third, "Alice").Set(id, new PlanAccessRequest { EditorsOnly = true }, default));
               Assert.True(access.EditorsOnly);
               var invite = Value<PlanInviteData>(await Access(third, "Alice").CreateInvite(id, default));
               Assert.Equal(invite.Id, Value<PlanInviteData[]>(await Access(third, "Alice").Invites(id, default)).Single().Id);
               // another request deletes the invite that ended just before Carol's does; making the
               // invite above had deleted the first one
               var ended = new PlanInviteEntity
               {
                    Identifier = Guid.NewGuid(), Fight = plan, TokenHash = "ended too",
                    CreateDate = DateTimeOffset.UtcNow.AddDays(-2), ExpireDate = DateTimeOffset.UtcNow.AddDays(-1)
               };
               Assert.Equal(1, third.PlanInvites.Count());
               third.PlanInvites.Add(ended);
               await third.SaveChangesAsync();
               using var fourth = database.NewContext(async () =>
               {
                    third.PlanInvites.Remove(ended);
                    await third.SaveChangesAsync();
               });
               var carol = Value<PlanAccessData>(await Access(fourth, "Carol")
                    .AcceptInvite(id, new PlanInviteAcceptRequest { Token = invite.Token }, default));
               Assert.Equal("editor", carol.Role);
               Assert.Equal(new[] { "Bob", "Carol" },
                    Value<PlanEditorData[]>(await Access(fourth, "Carol").Editors(id, default)).Select(it => it.UserName));
               Assert.Equal(1, fourth.PlanInvites.Count());

               Assert.Equal(plan, DataController.SharedListQuery(fourth, "ffxiv", "Bob").Single().Identifier);
               Assert.Empty(DataController.SharedListQuery(fourth, "ffxiv", "Alice"));
               Assert.Empty(DataController.SharedListQuery(fourth, "other", "Bob"));

               Assert.IsType<OkResult>(await Access(fourth, "Carol").RemoveEditor(id, new PlanEditorRequest { UserName = "Carol" }, default));
               var rules = new PlanAccess(fourth);
               Assert.True(await rules.CanEditAsync(plan, "Bob", default));
               Assert.False(await rules.CanEditAsync(plan, "Carol", default));
               Assert.False(await rules.CanEditAsync(plan, null, default));
          }

          // What the in-memory tests cannot show of the published plans: the SQL of every step, the
          // unique indexes, a change refused because the likes were counted anew, and the escape
          // character of LIKE.
          [MySqlFact]
          public async Task A_plan_is_published_liked_and_listed_on_the_database_the_migrations_made()
          {
               using var database = new Database();
               using (var context = database.NewContext())
                    SchemaMigrator.Migrate(context, Logger);
               var fight = Guid.NewGuid();
               using (var context = database.NewContext())
               {
                    context.Users.AddRange(new UserEntity { Name = "Alice" }, new UserEntity { Name = "Bob" },
                         new UserEntity { Name = "Carol" }, new UserEntity { Name = "Admin", IsAdmin = true });
                    context.Fights.Add(new FightEntity
                    {
                         Identifier = fight, Name = "plan", UserName = "Alice", Data = "{}", Game = "ffxiv", IsDraft = false
                    });
                    context.PublishedPlans.Add(GalleryControllerTests.Published("100 percent", "Bob", ",Tank,", fightName: "Old name"));
                    await context.SaveChangesAsync();
               }
               static T Value<T>(IActionResult result) => Assert.IsType<T>(Assert.IsType<JsonResult>(result).Value);
               PublishRequest Request(string title) => new PublishRequest
               {
                    Fight = fight.ToString("N"), Title = title, Reference = 101, FightName = "Boss", Jobs = new[] { "WAR", "Pure healer" },
                    Level = 100, Attacks = 40, Length = 600, Data = "{\"importedFrom\":\"x\",\"level\":100}"
               };
               var on = new GalleryMarkRequest { On = true };
               // every request has a context of its own, as in the site
               GalleryController As(string name, Func<Task> beforeFirstSave = null) => GalleryControllerTests.Controller(
                    beforeFirstSave == null ? database.NewContext() : database.NewContext(beforeFirstSave), name);

               // the same plan published twice at the same moment is one copy
               var plan = Value<PublishedPlan>(await As("Alice", async () => await As("Alice").Publish(Request("first"), default))
                    .Publish(Request("100% wow! yes"), default));
               Assert.Equal("100% wow! yes", plan.Title);
               using var reader = database.NewContext();
               Assert.Equal(1, reader.PublishedPlans.Count(it => it.Source == fight));

               // Bob's like sent twice at the same moment counts once, and none of two at once is lost
               Assert.Equal(1, Value<GalleryLikes>(await As("Bob", async () => await As("Bob").Like(plan.Id, on, default))
                    .Like(plan.Id, on, default)).Likes);
               Assert.Equal(3, Value<GalleryLikes>(await As("Carol", async () => await As("Admin").Like(plan.Id, on, default))
                    .Like(plan.Id, on, default)).Likes);
               Assert.Equal(3, reader.PlanLikes.Count());

               // the same bookmark twice at the same moment
               Assert.True(Value<GalleryBookmark>(await As("Bob", async () => await As("Bob").Bookmark(plan.Id, on, default))
                    .Bookmark(plan.Id, on, default)).Bookmarked);
               Assert.Equal(1, reader.PlanBookmarks.Count());

               async Task<string[]> Titles(string list = "all", string with = null, string without = null, string q = null, string sort = null) =>
                    Value<GalleryPage>(await As("Bob")
                         .List("ffxiv", list, 101, with, without, q, sort, 0, default)).Items.Select(it => it.Title).ToArray();
               Assert.Equal(new[] { "100% wow! yes", "100 percent" }, await Titles());
               Assert.Equal(new[] { "100% wow! yes", "100 percent" }, await Titles(sort: "new"));
               Assert.Equal(new[] { "100% wow! yes" }, await Titles("bookmarked"));
               Assert.Equal(new[] { "100 percent" }, await Titles("mine"));
               Assert.Equal(new[] { "100% wow! yes" }, await Titles(with: "Pure healer,WAR"));
               Assert.Equal(new[] { "100 percent" }, await Titles(without: "WAR"));
               Assert.Equal(new[] { "100% wow! yes" }, await Titles(q: "0%"));
               Assert.Equal(new[] { "100% wow! yes" }, await Titles(q: "wow! y"));
               Assert.Empty(await Titles(q: "wow!y"));
               Assert.Empty(await Titles(q: "\\"));
               var boss = Assert.Single(Value<GalleryFight[]>(await As(null).Fights("ffxiv", default)));
               Assert.Equal((101L, "Boss", 2), (boss.Reference, boss.Name, boss.Count));
               var opened = await GalleryController.OpenAsync(reader, Guid.Parse(plan.Id), "Bob", default);
               Assert.Equal("{\"level\":100}", opened.Data);
               Assert.True(opened.Published.Liked && opened.Published.Bookmarked);
               Assert.False(await new PlanAccess(reader).CanEditAsync(Guid.Parse(plan.Id), "Alice", default));

               // a moderator removes it, and Carol, who liked it, deletes her account
               Assert.IsType<NoContentResult>(await As("Admin")
                    .Unpublish(plan.Id, new GalleryReasonRequest { Reason = "reason" }, default));
               using var users = database.NewContext();
               await new UsersController(users, new UserPasswords(), NullLogger<UsersController>.Instance)
               {
                    ControllerContext = GalleryControllerTests.Controller(users, "Carol").ControllerContext
               }.DeleteAccount(new DeleteAccountModel { Confirm = "Carol" });
               var mine = Value<PublishedPlan>(await As("Alice").Source(fight.ToString("N"), default));
               Assert.Equal(("reason", 2), (mine.Removed.Reason, mine.Likes));

               Assert.IsType<NoContentResult>(await As("Alice").Unpublish(plan.Id, null, default));
               Assert.Equal((1, 0, 0), (reader.PublishedPlans.Count(), reader.PlanLikes.Count(), reader.PlanBookmarks.Count()));
          }

          // The same of the published rotations.
          [MySqlFact]
          public async Task A_rotation_is_published_liked_and_listed_on_the_database_the_migrations_made()
          {
               using var database = new Database();
               using (var context = database.NewContext())
                    SchemaMigrator.Migrate(context, Logger);
               using (var context = database.NewContext())
               {
                    context.Users.AddRange(new UserEntity { Name = "Alice" }, new UserEntity { Name = "Bob" },
                         new UserEntity { Name = "Carol" }, new UserEntity { Name = "Admin", IsAdmin = true });
                    context.PublishedRotations.Add(RotationGalleryControllerTests.Published("100 percent", "Bob", "WAR"));
                    await context.SaveChangesAsync();
               }
               static T Value<T>(IActionResult result) => Assert.IsType<T>(Assert.IsType<JsonResult>(result).Value);
               var on = new GalleryMarkRequest { On = true };
               // every request has a context of its own, as in the site
               RotationGalleryController As(string name, Func<Task> beforeFirstSave = null) => RotationGalleryControllerTests.Controller(
                    beforeFirstSave == null ? database.NewContext() : database.NewContext(beforeFirstSave), name);

               var rotation = Value<PublishedRotation>(await As("Alice").Publish(
                    RotationGalleryControllerTests.Request(it => it.Title = "100% wow! yes"), default));
               Assert.Equal(("100% wow! yes", "DRK", 412.25), (rotation.Title, rotation.Job, rotation.Pps));
               using var reader = database.NewContext();

               // Bob's like sent twice at the same moment counts once, and none of two at once is lost
               Assert.Equal(1, Value<GalleryLikes>(await As("Bob", async () => await As("Bob").Like(rotation.Id, on, default))
                    .Like(rotation.Id, on, default)).Likes);
               Assert.Equal(3, Value<GalleryLikes>(await As("Carol", async () => await As("Admin").Like(rotation.Id, on, default))
                    .Like(rotation.Id, on, default)).Likes);
               Assert.Equal(3, reader.RotationLikes.Count());

               // the same bookmark twice at the same moment
               Assert.True(Value<GalleryBookmark>(await As("Bob", async () => await As("Bob").Bookmark(rotation.Id, on, default))
                    .Bookmark(rotation.Id, on, default)).Bookmarked);
               Assert.Equal(1, reader.RotationBookmarks.Count());

               async Task<string[]> Titles(string list = "all", string job = null, string q = null, string sort = null) =>
                    Value<RotationGalleryPage>(await As("Bob").List(list, job, q, sort, 0, default)).Items.Select(it => it.Title).ToArray();
               Assert.Equal(new[] { "100% wow! yes", "100 percent" }, await Titles());
               Assert.Equal(new[] { "100% wow! yes", "100 percent" }, await Titles(sort: "new"));
               Assert.Equal(new[] { "100% wow! yes" }, await Titles("bookmarked"));
               Assert.Equal(new[] { "100 percent" }, await Titles("mine"));
               Assert.Equal(new[] { "100% wow! yes" }, await Titles(job: "DRK"));
               Assert.Equal(new[] { "100% wow! yes" }, await Titles(q: "0%"));
               Assert.Equal(new[] { "100% wow! yes" }, await Titles(q: "wow! y"));
               Assert.Empty(await Titles(q: "wow!y"));
               Assert.Empty(await Titles(q: "\\"));
               Assert.Equal(new[] { ("DRK", 1), ("WAR", 1) },
                    Value<RotationGalleryJob[]>(await As(null).Jobs(default)).Select(it => (it.Job, it.Count)));

               // the copy is replaced while the likes stay, and Bob's bookmark says so
               var replaced = Value<PublishedRotation>(await As("Alice").Publish(
                    RotationGalleryControllerTests.Request(it => it.Id = rotation.Id), default));
               Assert.Equal((rotation.Id, 3, rotation.Published), (replaced.Id, replaced.Likes, replaced.Published));
               var opened = Value<PublishedRotationCopy>(await As("Bob").Get(rotation.Id, default));
               Assert.Equal(RotationGalleryControllerTests.KeptData, opened.Data);
               Assert.Equal(RotationGalleryControllerTests.Preview, opened.Rotation.Preview);
               Assert.True(opened.Rotation.Liked && opened.Rotation.Bookmarked && opened.Rotation.UpdatedSince);

               // a moderator removes it, and Carol, who liked it, deletes her account
               Assert.IsType<NoContentResult>(await As("Admin")
                    .Unpublish(rotation.Id, new GalleryReasonRequest { Reason = "reason" }, default));
               using var users = database.NewContext();
               await new UsersController(users, new UserPasswords(), NullLogger<UsersController>.Instance)
               {
                    ControllerContext = GalleryControllerTests.Controller(users, "Carol").ControllerContext
               }.DeleteAccount(new DeleteAccountModel { Confirm = "Carol" });
               var mine = Value<PublishedRotationCopy>(await As("Alice").Get(rotation.Id, default)).Rotation;
               Assert.Equal(("reason", 2), (mine.Removed.Reason, mine.Likes));

               Assert.IsType<NoContentResult>(await As("Alice").Unpublish(rotation.Id, null, default));
               Assert.Equal((1, 0, 0), (reader.PublishedRotations.Count(), reader.RotationLikes.Count(), reader.RotationBookmarks.Count()));
          }

          // A save is one transaction (see FightTimelineDataContext): when the count of likes is refused,
          // the like is not deleted or added either, and the second try finds what was there.
          [MySqlFact]
          public async Task A_like_of_a_plan_taken_back_at_the_moment_of_another_leaves_the_count_and_the_likes_even()
          {
               using var database = new Database();
               using (var context = database.NewContext())
                    SchemaMigrator.Migrate(context, Logger);
               var first = GalleryControllerTests.Published("first");
               var second = GalleryControllerTests.Published("second");
               using (var context = database.NewContext())
               {
                    context.Users.AddRange(new UserEntity { Name = "Alice" }, new UserEntity { Name = "Bob" }, new UserEntity { Name = "Carol" });
                    context.PublishedPlans.AddRange(first, second);
                    await context.SaveChangesAsync();
               }
               // every request has a context of its own, as in the site
               async Task Like(Guid plan, string name, bool on, Func<Task> beforeFirstSave = null) => Assert.IsType<JsonResult>(
                    await GalleryControllerTests.Controller(
                         beforeFirstSave == null ? database.NewContext() : database.NewContext(beforeFirstSave), name)
                    .Like(plan.ToString("N"), new GalleryMarkRequest { On = on }, default));
               await Like(first.Identifier, "Bob", true);
               await Like(second.Identifier, "Bob", true);

               // Carol likes the first while Bob takes his like back, and Bob takes back that of the second while Carol likes it
               await Like(first.Identifier, "Bob", false, () => Like(first.Identifier, "Carol", true));
               await Like(second.Identifier, "Carol", true, () => Like(second.Identifier, "Bob", false));

               using var reader = database.NewContext();
               // the count of each, and whose likes there are
               string Told(PublishedPlanEntity plan) => plan.Title + ": " + reader.PublishedPlans.Single(it => it.Identifier == plan.Identifier).Likes + ", " +
                    string.Join(" and ", reader.PlanLikes.Where(it => it.Plan == plan.Identifier).OrderBy(it => it.UserName).Select(it => it.UserName));
               Assert.Equal(new[] { "first: 1, Carol", "second: 1, Carol" }, new[] { Told(first), Told(second) });
          }

          // The same of the published rotations, where a like is written after the count.
          [MySqlFact]
          public async Task A_like_of_a_rotation_taken_back_at_the_moment_of_another_leaves_the_count_and_the_likes_even()
          {
               using var database = new Database();
               using (var context = database.NewContext())
                    SchemaMigrator.Migrate(context, Logger);
               var first = RotationGalleryControllerTests.Published("first");
               var second = RotationGalleryControllerTests.Published("second");
               using (var context = database.NewContext())
               {
                    context.Users.AddRange(new UserEntity { Name = "Alice" }, new UserEntity { Name = "Bob" }, new UserEntity { Name = "Carol" });
                    context.PublishedRotations.AddRange(first, second);
                    await context.SaveChangesAsync();
               }
               // every request has a context of its own, as in the site
               async Task Like(Guid rotation, string name, bool on, Func<Task> beforeFirstSave = null) => Assert.IsType<JsonResult>(
                    await RotationGalleryControllerTests.Controller(
                         beforeFirstSave == null ? database.NewContext() : database.NewContext(beforeFirstSave), name)
                    .Like(rotation.ToString("N"), new GalleryMarkRequest { On = on }, default));
               await Like(first.Identifier, "Bob", true);
               await Like(second.Identifier, "Bob", true);

               // Carol likes the first while Bob takes his like back, and Bob takes back that of the second while Carol likes it
               await Like(first.Identifier, "Bob", false, () => Like(first.Identifier, "Carol", true));
               await Like(second.Identifier, "Carol", true, () => Like(second.Identifier, "Bob", false));

               using var reader = database.NewContext();
               // the count of each, and whose likes there are
               string Told(PublishedRotationEntity rotation) => rotation.Title + ": " + reader.PublishedRotations.Single(it => it.Identifier == rotation.Identifier).Likes + ", " +
                    string.Join(" and ", reader.RotationLikes.Where(it => it.Rotation == rotation.Identifier).OrderBy(it => it.UserName).Select(it => it.UserName));
               Assert.Equal(new[] { "first: 1, Carol", "second: 1, Carol" }, new[] { Told(first), Told(second) });
          }

          [MySqlFact]
          public void The_id_of_a_catalog_is_unique()
          {
               using var database = new Database();
               using (var context = database.NewContext())
                    SchemaMigrator.Migrate(context, Logger);
               var id = Guid.NewGuid();
               AttackCatalogEntity Catalog() => new AttackCatalogEntity
               {
                    Identifier = id, Name = "Bahamut", UserName = "Alice", Game = "ffxiv", Reference = 93, Data = "[]",
                    CreateDate = DateTimeOffset.UtcNow, ModifiedDate = DateTimeOffset.UtcNow
               };

               using var first = database.NewContext();
               first.AttackCatalogs.Add(Catalog());
               first.SaveChanges();
               using var second = database.NewContext();
               second.AttackCatalogs.Add(Catalog());

               Assert.Throws<DbUpdateException>(() => second.SaveChanges());
          }

          [MySqlFact]
          public void Migrating_again_changes_nothing()
          {
               using var database = new Database();
               using (var context = database.NewContext())
                    SchemaMigrator.Migrate(context, Logger);

               using var again = database.NewContext();
               var report = SchemaMigrator.Migrate(again, Logger);

               Assert.Equal(SchemaState.Migrated, report.State);
               Assert.Empty(report.Pending);
               Assert.Equal(AllMigrations(), database.History());
          }

          // The database of the site: its tables were made by EnsureCreated and altered by hand,
          // and the Migrate of a site without migrations left an empty history table.
          [MySqlFact]
          public void A_database_from_before_migrations_keeps_its_tables_and_gets_the_later_migrations()
          {
               using var database = new Database();
               database.MakeAsBeforeMigrations(emptyHistoryTable: true);
               database.Run("INSERT INTO `Users` (`Name`, `IsAdmin`) VALUES ('Alice', 0)");
               using var context = database.NewContext();

               var before = SchemaMigrator.Inspect(context);
               var after = SchemaMigrator.Migrate(context, Logger);

               Assert.Equal(SchemaState.BeforeMigrations, before.State);
               Assert.True(before.CanMigrate, before.Describe());
               Assert.Empty(before.Applied);
               Assert.Equal(AllMigrations().Skip(1), before.Pending);
               Assert.Equal(AllMigrations(), after.Applied);
               Assert.Equal(AllMigrations(), database.History());
               Assert.Contains("AttackCatalogs", database.Tables());
               // the first migration was recorded, not run: it would have failed on the tables, or emptied them
               Assert.Equal(new[] { "Alice" }, database.Column("SELECT `Name` FROM `Users`"));
          }

          [MySqlFact]
          public void A_database_from_before_migrations_without_a_history_table_is_taken_the_same()
          {
               using var database = new Database();
               database.MakeAsBeforeMigrations(emptyHistoryTable: false);
               using var context = database.NewContext();

               var after = SchemaMigrator.Migrate(context, Logger);

               Assert.Equal(AllMigrations(), after.Applied);
               Assert.Equal(AllMigrations(), database.History());
          }

          // A statement that was to be run by hand before a release, and was not.
          [MySqlFact]
          public void A_database_that_lacks_what_the_first_migration_makes_is_left_as_it_is()
          {
               using var database = new Database();
               database.MakeAsBeforeMigrations(emptyHistoryTable: true);
               database.Run(
                    "ALTER TABLE `Users` DROP COLUMN `GoogleSubject`",
                    "DROP INDEX `IX_Commands_Fight_Id` ON `Commands`",
                    "DROP INDEX `IX_Users_Name` ON `Users`",
                    "CREATE INDEX `IX_Users_Name` ON `Users` (`Name`)",
                    "DROP TABLE `DataProtectionKeys`");
               var tables = database.Tables();
               using var context = database.NewContext();

               var mismatch = Assert.Throws<SchemaMismatchException>(() => SchemaMigrator.Migrate(context, Logger));

               var report = mismatch.Report;
               Assert.False(report.CanMigrate);
               Assert.Contains(report.Problems, problem => problem.Contains("Users.GoogleSubject"));
               Assert.Contains(report.Problems, problem => problem.Contains("IX_Commands_Fight_Id"));
               Assert.Contains(report.Problems, problem => problem.Contains("IX_Users_Name") && problem.Contains("not unique"));
               Assert.Contains(report.Problems, problem => problem.Contains("Table DataProtectionKeys"));
               // nothing was recorded and nothing was applied
               Assert.Empty(database.History());
               Assert.Equal(tables, database.Tables());
               Assert.DoesNotContain("AttackCatalogs", database.Tables());
          }

          [MySqlFact]
          public void The_statements_of_the_report_repair_the_database()
          {
               using var database = new Database();
               database.MakeAsBeforeMigrations(emptyHistoryTable: true);
               database.Run(
                    "ALTER TABLE `Users` DROP COLUMN `GoogleSubject`",
                    "DROP INDEX `IX_Commands_Fight_Id` ON `Commands`",
                    "DROP TABLE `DataProtectionKeys`");
               SchemaReport report;
               using (var context = database.NewContext())
                    report = SchemaMigrator.Inspect(context);

               database.Run(report.Repairs.Where(statement => !statement.StartsWith("--")).ToArray());

               using var repaired = database.NewContext();
               var after = SchemaMigrator.Migrate(repaired, Logger);
               Assert.Equal(AllMigrations(), after.Applied);
          }

          // What differs without being missing: the database has worked so far, so it goes on.
          [MySqlFact]
          public void A_column_the_site_does_not_know_is_noted_and_stops_nothing()
          {
               using var database = new Database();
               database.MakeAsBeforeMigrations(emptyHistoryTable: true);
               database.Run(
                    "ALTER TABLE `Users` ADD COLUMN `Password` longtext NULL",
                    "ALTER TABLE `Users` ADD COLUMN `Legacy` int NOT NULL",
                    "ALTER TABLE `Bosses` MODIFY `Name` varchar(300) NULL");
               using var context = database.NewContext();

               var before = SchemaMigrator.Inspect(context);
               var after = SchemaMigrator.Migrate(context, Logger);

               Assert.True(before.CanMigrate, before.Describe());
               Assert.Contains(before.Notes, note => note.Contains("Users.Password") && !note.Contains("needs a value"));
               Assert.Contains(before.Notes, note => note.Contains("Users.Legacy") && note.Contains("needs a value"));
               Assert.Contains(before.Notes, note => note.Contains("Bosses.Name") && note.Contains("varchar(300)"));
               Assert.Equal(AllMigrations(), after.Applied);
          }

          // Two instances of the site started by one release.
          [MySqlFact]
          public async Task Instances_that_start_together_migrate_once()
          {
               using var database = new Database();
               database.MakeAsBeforeMigrations(emptyHistoryTable: true);

               var instances = Enumerable.Range(0, 4).Select(_ => Task.Run(() =>
               {
                    using var context = database.NewContext();
                    return SchemaMigrator.Migrate(context, Logger);
               })).ToArray();
               var reports = await Task.WhenAll(instances);

               Assert.All(reports, report => Assert.Equal(AllMigrations(), report.Applied));
               Assert.Equal(AllMigrations(), database.History());
          }

          [MySqlFact]
          public async Task Instances_that_start_together_on_a_new_database_migrate_once()
          {
               using var database = new Database();

               var instances = Enumerable.Range(0, 4).Select(_ => Task.Run(() =>
               {
                    using var context = database.NewContext();
                    return SchemaMigrator.Migrate(context, Logger);
               })).ToArray();
               var reports = await Task.WhenAll(instances);

               Assert.All(reports, report => Assert.Equal(AllMigrations(), report.Applied));
               Assert.Equal(AllMigrations(), database.History());
          }

          [MySqlFact]
          public void Inspecting_changes_nothing()
          {
               using var database = new Database();
               database.MakeAsBeforeMigrations(emptyHistoryTable: false);
               var tables = database.Tables();

               using (var context = database.NewContext())
                    SchemaMigrator.Inspect(context);

               Assert.Equal(tables, database.Tables());
               Assert.Empty(database.History());
          }
     }
}
