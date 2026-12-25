using System;
using System.Linq;
using FightTimeLine.DataLayer;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace FightTimeLine.Tests
{
     public class DataContextModelTests
     {
          private static readonly DateTimeOffset InKyiv =
               new DateTimeOffset(2026, 12, 9, 10, 0, 0, 123, TimeSpan.FromHours(2)).AddTicks(4560);

          [Fact]
          public void Every_time_is_a_utc_datetime_of_microseconds_in_MySql()
          {
               // as the site runs: the model of the MySQL provider is built without a connection
               var options = new DbContextOptionsBuilder<FightTimelineDataContext>()
                    .UseMySQL("server=localhost;database=ftl")
                    .Options;
               using var context = new FightTimelineDataContext(options);

               var times = context.Model.GetEntityTypes()
                    .SelectMany(entity => entity.GetProperties())
                    .Where(property => property.ClrType == typeof(DateTimeOffset) || property.ClrType == typeof(DateTimeOffset?))
                    .ToArray();

               // Bosses, Fights and AttackCatalogs: CreateDate, ModifiedDate; Commands: DateCreated; Sessions: LastTouched;
               // PlanVersions: CreateDate; PlanEditors: AddedDate; PlanInvites: CreateDate, ExpireDate;
               // PublishedPlans: CreateDate, ModifiedDate, RemovedDate; PlanLikes: CreateDate; PlanBookmarks: CreateDate, SeenDate;
               // PublishedRotations: CreateDate, ModifiedDate, RemovedDate; RotationLikes: CreateDate;
               // RotationBookmarks: CreateDate, SeenDate
               Assert.Equal(24, times.Length);
               Assert.All(times, property =>
               {
                    Assert.Equal("datetime(6)", property.GetColumnType());
                    Assert.Equal(typeof(DateTime), property.GetTypeMapping().Converter?.ProviderClrType);
               });
          }

          // The in-memory database runs any LINQ; the MySQL provider must turn the list of templates
          // into SQL. It once failed in production: "COLLATE utf8mb4_bin ... does not have a type mapping".
          [Theory]
          [InlineData(null, null, false)]
          [InlineData("Alice", null, false)]
          [InlineData("Alice", "Ultimate%", true)]
          public void The_list_of_templates_translates_to_MySql(string signedInAs, string value, bool privateOnly)
          {
               var options = new DbContextOptionsBuilder<FightTimelineDataContext>()
                    .UseMySQL("server=localhost;database=ftl")
                    .Options;
               using var context = new FightTimelineDataContext(options);

               var sql = Controllers.DataController
                    .BossListQuery(context, 1085, value, privateOnly, "ffxiv", signedInAs)
                    .ToQueryString();

               Assert.Contains("FROM `Bosses`", sql);
               Assert.DoesNotContain("`Data`", sql);
          }

          // The same for the catalogs of boss attacks: their lists never read the attacks.
          [Theory]
          [InlineData(null, false)]
          [InlineData("Alice", false)]
          [InlineData("Alice", true)]
          public void The_list_of_catalogs_translates_to_MySql(string signedInAs, bool mineOnly)
          {
               var options = new DbContextOptionsBuilder<FightTimelineDataContext>()
                    .UseMySQL("server=localhost;database=ftl")
                    .Options;
               using var context = new FightTimelineDataContext(options);

               var ofBoss = Controllers.CatalogsController.ListQuery(context, "ffxiv", 1085, mineOnly, signedInAs).ToQueryString();
               var ofAccount = Controllers.CatalogsController.MineQuery(context, "ffxiv", signedInAs).ToQueryString();

               Assert.Contains("FROM `AttackCatalogs`", ofBoss);
               Assert.DoesNotContain("`Data`", ofBoss);
               Assert.Contains("FROM `AttackCatalogs`", ofAccount);
               Assert.DoesNotContain("`Data`", ofAccount);
          }

          // The list of a plan's versions never reads the plans they hold.
          [Fact]
          public void The_list_of_versions_translates_to_MySql()
          {
               var options = new DbContextOptionsBuilder<FightTimelineDataContext>()
                    .UseMySQL("server=localhost;database=ftl")
                    .Options;
               using var context = new FightTimelineDataContext(options);

               var sql = Controllers.PlanVersionsController.ListQuery(context, Guid.NewGuid()).ToQueryString();

               Assert.Contains("FROM `PlanVersions`", sql);
               Assert.Contains("ORDER BY", sql);
               Assert.DoesNotContain("`Data`", sql);
          }

          [Fact]
          public void The_list_of_editors_translates_to_MySql()
          {
               var options = new DbContextOptionsBuilder<FightTimelineDataContext>()
                    .UseMySQL("server=localhost;database=ftl")
                    .Options;
               using var context = new FightTimelineDataContext(options);

               var sql = Controllers.PlanAccessController.EditorsQuery(context, Guid.NewGuid()).ToQueryString();

               Assert.Contains("FROM `PlanEditors`", sql);
               Assert.Contains("ORDER BY", sql);
          }

          // The list of invites never reads the hashes of their tokens.
          [Fact]
          public void The_list_of_invites_translates_to_MySql()
          {
               var options = new DbContextOptionsBuilder<FightTimelineDataContext>()
                    .UseMySQL("server=localhost;database=ftl")
                    .Options;
               using var context = new FightTimelineDataContext(options);

               var sql = Controllers.PlanAccessController.InvitesQuery(context, Guid.NewGuid(), InKyiv).ToQueryString();

               Assert.Contains("FROM `PlanInvites`", sql);
               Assert.Contains("ORDER BY", sql);
               Assert.DoesNotContain("`TokenHash`", sql);
          }

          // The list of the plans shared with a user never reads the plans.
          [Fact]
          public void The_list_of_plans_shared_with_a_user_translates_to_MySql()
          {
               var options = new DbContextOptionsBuilder<FightTimelineDataContext>()
                    .UseMySQL("server=localhost;database=ftl")
                    .Options;
               using var context = new FightTimelineDataContext(options);

               var sql = Controllers.DataController.SharedListQuery(context, "ffxiv", "Bob").ToQueryString();

               Assert.Contains("FROM `PlanEditors`", sql);
               Assert.Contains("JOIN", sql);
               Assert.Contains("`Fights`", sql);
               Assert.DoesNotContain("`Data`", sql);
          }

          // The lists of published plans never read the plans.
          [Theory]
          [InlineData("all", "top")]
          [InlineData("all", "new")]
          [InlineData("bookmarked", "top")]
          [InlineData("mine", "new")]
          public void The_lists_of_published_plans_translate_to_MySql(string list, string sort)
          {
               var options = new DbContextOptionsBuilder<FightTimelineDataContext>()
                    .UseMySQL("server=localhost;database=ftl")
                    .Options;
               using var context = new FightTimelineDataContext(options);

               var query = Controllers.GalleryController.ListQuery(context, new Controllers.GalleryController.ListFilter
               {
                    Game = "ffxiv", List = list, Name = "Alice", Fight = 101, With = new[] { "WAR", "Pure healer" },
                    Without = new[] { "DRK" }, Text = "100%", Sort = sort
               });
               var sql = query.Skip(24).Take(24).ToQueryString();

               Assert.Contains("FROM `PublishedPlans`", sql);
               Assert.Contains("ORDER BY", sql);
               Assert.Contains("LIMIT", sql);
               // the jobs with and without, the title and the owner
               Assert.Equal(5, sql.Split(" LIKE ").Length - 1);
               Assert.Equal(5, sql.Split("ESCAPE '!'").Length - 1);
               Assert.Equal(list == "bookmarked", sql.Contains("`PlanBookmarks`"));
               Assert.DoesNotContain("`Data`", sql);
          }

          [Fact]
          public void The_fights_of_published_plans_translate_to_MySql()
          {
               var options = new DbContextOptionsBuilder<FightTimelineDataContext>()
                    .UseMySQL("server=localhost;database=ftl")
                    .Options;
               using var context = new FightTimelineDataContext(options);

               var sql = Controllers.GalleryController.FightsQuery(context, "ffxiv").ToQueryString();

               Assert.Contains("FROM `PublishedPlans`", sql);
               Assert.Contains("GROUP BY", sql);
               Assert.DoesNotContain("`Data`", sql);
          }

          // The lists of published rotations never read the rotations.
          [Theory]
          [InlineData("all", "top")]
          [InlineData("all", "new")]
          [InlineData("bookmarked", "top")]
          [InlineData("bookmarked", "new")]
          [InlineData("mine", "top")]
          [InlineData("mine", "new")]
          public void The_lists_of_published_rotations_translate_to_MySql(string list, string sort)
          {
               var options = new DbContextOptionsBuilder<FightTimelineDataContext>()
                    .UseMySQL("server=localhost;database=ftl")
                    .Options;
               using var context = new FightTimelineDataContext(options);

               var query = Controllers.RotationGalleryController.ListQuery(context, new Controllers.RotationGalleryController.ListFilter
               {
                    List = list, Name = "Alice", Job = "DRK", Text = "100%", Sort = sort
               });
               var sql = query.Skip(24).Take(24).ToQueryString();

               Assert.Contains("FROM `PublishedRotations`", sql);
               Assert.Contains("ORDER BY", sql);
               Assert.Equal(sort == "top", sql[sql.IndexOf("ORDER BY", StringComparison.Ordinal)..].Contains("`Likes`"));
               Assert.Contains("LIMIT", sql);
               // the title and the owner
               Assert.Equal(2, sql.Split(" LIKE ").Length - 1);
               Assert.Equal(2, sql.Split("ESCAPE '!'").Length - 1);
               Assert.Equal(list == "bookmarked", sql.Contains("`RotationBookmarks`"));
               Assert.Contains("`Preview`", sql);
               Assert.DoesNotContain("`Data`", sql);
          }

          [Fact]
          public void The_jobs_of_published_rotations_translate_to_MySql()
          {
               var options = new DbContextOptionsBuilder<FightTimelineDataContext>()
                    .UseMySQL("server=localhost;database=ftl")
                    .Options;
               using var context = new FightTimelineDataContext(options);

               var sql = Controllers.RotationGalleryController.JobsQuery(context).ToQueryString();

               Assert.Contains("FROM `PublishedRotations`", sql);
               Assert.Contains("GROUP BY", sql);
               Assert.DoesNotContain("`Data`", sql);
          }

          // What it is for is in SchemaMigratorTests: the in-memory database has no transactions.
          [Fact]
          public void Every_save_is_a_transaction_also_in_a_context_the_pool_gives_again()
          {
               var options = new DbContextOptionsBuilder<FightTimelineDataContext>()
                    .UseInMemoryDatabase(Guid.NewGuid().ToString("N"))
                    .Options;
               using (var context = new FightTimelineDataContext(options))
                    Assert.Equal(AutoTransactionBehavior.Always, context.Database.AutoTransactionBehavior);

               // as the site registers it
               var services = new ServiceCollection();
               services.AddDbContextPool<FightTimelineDataContext>(builder => builder.UseInMemoryDatabase("pool"));
               using var provider = services.BuildServiceProvider();
               FightTimelineDataContext first;
               using (var scope = provider.CreateScope())
               {
                    first = scope.ServiceProvider.GetRequiredService<FightTimelineDataContext>();
                    Assert.Equal(AutoTransactionBehavior.Always, first.Database.AutoTransactionBehavior);
               }
               using (var scope = provider.CreateScope())
               {
                    var again = scope.ServiceProvider.GetRequiredService<FightTimelineDataContext>();
                    Assert.Same(first, again);
                    Assert.Equal(AutoTransactionBehavior.Always, again.Database.AutoTransactionBehavior);
               }
          }

          [Fact]
          public void A_time_is_kept_as_its_instant_in_utc_to_the_tick()
          {
               var options = new DbContextOptionsBuilder<FightTimelineDataContext>()
                    .UseInMemoryDatabase(Guid.NewGuid().ToString("N"))
                    .Options;
               using (var context = new FightTimelineDataContext(options))
               {
                    context.Commands.Add(new CommandEntity { Fight = Guid.NewGuid(), Body = "{}", DateCreated = InKyiv });
                    context.SaveChanges();
               }

               using (var context = new FightTimelineDataContext(options))
               {
                    var read = context.Commands.Single().DateCreated;

                    Assert.Equal(InKyiv, read);
                    Assert.Equal(TimeSpan.Zero, read.Offset);
                    Assert.Equal(InKyiv.UtcTicks, read.UtcTicks);
                    // a time in milliseconds, as a client sends one back, is before the time stored
                    Assert.Equal(1, context.Commands.Count(entity => entity.DateCreated > InKyiv.AddTicks(-4560)));
                    Assert.Equal(0, context.Commands.Count(entity => entity.DateCreated > InKyiv));
               }
          }
     }
}
