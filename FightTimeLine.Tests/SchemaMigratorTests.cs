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
                    "20261220002607_PlanVersions", "20261225081559_PlanEditors"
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
