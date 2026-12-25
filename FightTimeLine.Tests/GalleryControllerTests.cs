using System;
using System.Collections.Generic;
using System.IdentityModel.Tokens.Jwt;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Reflection;
using System.Security.Claims;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using FightTimeLine.Auth;
using FightTimeLine.Controllers;
using FightTimeLine.DataLayer;
using FightTimeLine.DataModels;
using FightTimeLine.Feedback;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using Xunit;

namespace FightTimeLine.Tests
{
     public class GalleryControllerTests
     {
          private static readonly CancellationToken None = CancellationToken.None;
          private static readonly DateTimeOffset Day = new DateTimeOffset(2026, 12, 1, 12, 0, 0, TimeSpan.Zero);

          /// <summary>A plan as Save writes it, with all that a copy leaves out.</summary>
          private const string PlanData =
               "{\"boss\":{\"id\":\"b1\",\"userName\":\"Template Author\"},\"importedFrom\":\"https://www.fflogs.com/reports/abc#fight=3\",\"seq\":12,\"own\":3," +
               "\"sessions\":{\"s\":1},\"level\":100," +
               "\"jobs\":[{\"id\":\"1\",\"name\":\"WAR\",\"actorName\":\"Some Player\",\"stats\":{\"hp\":300000,\"gear\":{\"page\":\"sl|x\"}}}," +
               "{\"id\":\"2\",\"name\":\"SGE\",\"actorName\":\"Other Player\"}],\"abilities\":[]}";

          internal static GalleryController Controller(FightTimelineDataContext context, string signedInAs,
               ServiceProvider services = null)
          {
               services ??= Feedback(null, null);
               var httpContext = new DefaultHttpContext();
               httpContext.Request.Scheme = "https";
               httpContext.Request.Host = new HostString("www.ffxiv-fightline.com");
               httpContext.Connection.RemoteIpAddress = IPAddress.Parse("203.0.113.7");
               if (signedInAs != null)
               {
                    httpContext.User = new ClaimsPrincipal(new ClaimsIdentity(
                         new[] { new Claim(JwtRegisteredClaimNames.Sub, signedInAs) }, "test"));
               }

               return new GalleryController(context, new PlanAccess(context),
                    services.GetRequiredService<FeedbackSettings>(), services.GetRequiredService<FeedbackSender>(),
                    services.GetRequiredService<FeedbackLimiter>(), NullLogger<GalleryController>.Instance)
               {
                    ControllerContext = new ControllerContext { HttpContext = httpContext }
               };
          }

          private static GalleryController Controller(LogFixture fixture, string signedInAs) =>
               Controller(fixture.NewContext(), signedInAs);

          /// <summary>Accounts of Alice, Bob, Carol and an administrator.</summary>
          private static async Task<LogFixture> FixtureAsync()
          {
               var fixture = new LogFixture();
               using var context = fixture.NewContext();
               context.Users.AddRange(new UserEntity { Name = "Alice" }, new UserEntity { Name = "Bob" },
                    new UserEntity { Name = "Carol" }, new UserEntity { Name = "Admin", IsAdmin = true });
               await context.SaveChangesAsync();
               return fixture;
          }

          private static async Task<Guid> AddPlanAsync(LogFixture fixture, string owner = "Alice", bool? isDraft = false,
               string game = "ffxiv")
          {
               var fight = Guid.NewGuid();
               using var context = fixture.NewContext();
               context.Fights.Add(new FightEntity
               {
                    Identifier = fight, Name = "plan", UserName = owner, Data = PlanData, Game = game, IsDraft = isDraft
               });
               await context.SaveChangesAsync();
               return fight;
          }

          internal static PublishedPlanEntity Published(string title, string owner = "Alice", string jobs = ",WAR,SGE,",
               long reference = 101, string fightName = "Boss One", int likes = 0, int day = 0, bool removed = false,
               string game = "ffxiv")
          {
               return new PublishedPlanEntity
               {
                    Identifier = Guid.NewGuid(), Source = Guid.NewGuid(), UserName = owner, Title = title, Game = game,
                    Reference = reference, FightName = fightName, Jobs = jobs, Level = 100, Attacks = 40, Length = 600,
                    Data = "{\"jobs\":[]}", Likes = likes, CreateDate = Day, ModifiedDate = Day.AddDays(day),
                    RemovedReason = removed ? "the reason" : null, RemovedDate = removed ? Day.AddDays(20) : null
               };
          }

          private static async Task<Guid> AddAsync(LogFixture fixture, PublishedPlanEntity plan)
          {
               using var context = fixture.NewContext();
               context.PublishedPlans.Add(plan);
               await context.SaveChangesAsync();
               return plan.Identifier;
          }

          private static PublishRequest Request(Guid fight, Action<PublishRequest> change = null)
          {
               var request = new PublishRequest
               {
                    Fight = fight.ToString("N"), Title = "  Week one  ", Description = " two tanks ", Reference = 101,
                    FightName = " Boss One ", Jobs = new[] { "WAR", "Pure healer", "WAR" }, Level = 100, Attacks = 40, Length = 615,
                    Data = PlanData
               };
               change?.Invoke(request);
               return request;
          }

          private static T Value<T>(IActionResult result) => Assert.IsType<T>(Assert.IsType<JsonResult>(result).Value);

          private static async Task<PublishedPlan> PublishAsync(LogFixture fixture, Guid fight, Action<PublishRequest> change = null) =>
               Value<PublishedPlan>(await Controller(fixture, "Alice").Publish(Request(fight, change), None));

          private static async Task<GalleryPage> ListAsync(LogFixture fixture, string signedInAs = null, string game = "ffxiv",
               string list = null, long? fight = null, string with = null, string without = null, string q = null,
               string sort = null, int page = 0) =>
               Value<GalleryPage>(await Controller(fixture, signedInAs).List(game, list, fight, with, without, q, sort, page, None));

          private static string[] Titles(GalleryPage page) => page.Items.Select(it => it.Title).ToArray();

          private static int StatusOf(IActionResult result) => result switch
          {
               ObjectResult o => o.StatusCode ?? 200,
               StatusCodeResult s => s.StatusCode,
               _ => throw new InvalidOperationException(result.GetType().Name),
          };

          private static string ErrorOf(IActionResult result) =>
               (string)JObject.FromObject(Assert.IsAssignableFrom<ObjectResult>(result).Value)["error"];

          private static T Stored<T>(LogFixture fixture, Func<FightTimelineDataContext, T> read)
          {
               using var context = fixture.NewContext();
               return read(context);
          }

          private static Task<IActionResult> LikeAsync(LogFixture fixture, Guid plan, string name, bool on = true) =>
               Controller(fixture, name).Like(plan.ToString("N"), new GalleryMarkRequest { On = on }, None);

          private static Task<IActionResult> BookmarkAsync(LogFixture fixture, Guid plan, string name, bool on = true) =>
               Controller(fixture, name).Bookmark(plan.ToString("N"), new GalleryMarkRequest { On = on }, None);

          private static Task<IActionResult> UnpublishAsync(LogFixture fixture, Guid plan, string name, string reason = null) =>
               Controller(fixture, name).Unpublish(plan.ToString("N"),
                    reason == null ? null : new GalleryReasonRequest { Reason = reason }, None);

          // ---------------------------------------------------------------- the api

          [Fact]
          public void Reading_and_complaining_need_no_sign_in_and_the_rest_does()
          {
               Assert.NotEmpty(typeof(GalleryController).GetCustomAttributes(typeof(AuthorizeAttribute), false));
               var open = typeof(GalleryController)
                    .GetMethods(BindingFlags.Public | BindingFlags.Instance | BindingFlags.DeclaredOnly)
                    .Where(it => it.GetCustomAttributes(typeof(AllowAnonymousAttribute), false).Any())
                    .Select(it => it.Name);
               Assert.Equal(new[] { "Complain", "Fights", "Get", "List" }, open.OrderBy(it => it, StringComparer.Ordinal));
          }

          [Theory]
          [InlineData(nameof(GalleryController.List), "GET", "list/{game}")]
          [InlineData(nameof(GalleryController.Fights), "GET", "fights/{game}")]
          [InlineData(nameof(GalleryController.Get), "GET", "plan/{id}")]
          [InlineData(nameof(GalleryController.Source), "GET", "source/{fight}")]
          [InlineData(nameof(GalleryController.Publish), "POST", "publish")]
          [InlineData(nameof(GalleryController.Unpublish), "POST", "plan/{id}/unpublish")]
          [InlineData(nameof(GalleryController.Like), "POST", "plan/{id}/like")]
          [InlineData(nameof(GalleryController.Bookmark), "POST", "plan/{id}/bookmark")]
          [InlineData(nameof(GalleryController.Seen), "POST", "plan/{id}/seen")]
          [InlineData(nameof(GalleryController.Complain), "POST", "plan/{id}/report")]
          public void Each_call_has_its_address(string action, string method, string template)
          {
               Assert.Equal("api/gallery", typeof(GalleryController).GetCustomAttribute<RouteAttribute>().Template);
               var route = typeof(GalleryController).GetMethod(action)
                    .GetCustomAttributes<Microsoft.AspNetCore.Mvc.Routing.HttpMethodAttribute>().Single();
               Assert.Equal(template, route.Template);
               Assert.Equal(new[] { method }, route.HttpMethods);
          }

          [Fact]
          public async Task A_plan_is_told_with_the_names_the_page_reads()
          {
               var fixture = await FixtureAsync();
               var plan = await PublishAsync(fixture, await AddPlanAsync(fixture));

               var json = JObject.Parse(JsonConvert.SerializeObject(plan));

               Assert.Equal(new[]
                    {
                         "id", "title", "description", "owner", "reference", "fightName", "jobs", "level", "attacks", "length",
                         "likes", "liked", "bookmarked", "updatedSince", "published", "modified", "mine", "canRemove", "removed"
                    },
                    json.Properties().Select(it => it.Name));
               Assert.Equal(JTokenType.Null, json["removed"].Type);
          }

          // ---------------------------------------------------------------- publish

          [Fact]
          public async Task The_owner_publishes_a_copy_under_an_id_of_its_own()
          {
               var fixture = await FixtureAsync();
               var fight = await AddPlanAsync(fixture);

               var plan = await PublishAsync(fixture, fight);

               Assert.Equal(32, plan.Id.Length);
               Assert.NotEqual(fight.ToString("N"), plan.Id);
               Assert.Equal("Week one", plan.Title);
               Assert.Equal("two tanks", plan.Description);
               Assert.Equal("Alice", plan.Owner);
               Assert.Equal(101, plan.Reference);
               Assert.Equal("Boss One", plan.FightName);
               Assert.Equal(new[] { "WAR", "Pure healer", "WAR" }, plan.Jobs);
               Assert.Equal((100, 40, 615), (plan.Level, plan.Attacks, plan.Length));
               Assert.Equal(0, plan.Likes);
               Assert.True(plan.Mine);
               Assert.True(plan.CanRemove);
               Assert.Null(plan.Removed);
               Assert.Equal(plan.Published, plan.Modified);
               Assert.DoesNotContain(fight.ToString("N"), JsonConvert.SerializeObject(plan));
               var stored = Stored(fixture, context => context.PublishedPlans.Single());
               Assert.Equal(fight, stored.Source);
               Assert.Equal("ffxiv", stored.Game);
               Assert.Equal(",WAR,Pure healer,WAR,", stored.Jobs);
          }

          [Fact]
          public async Task The_copy_holds_no_names_no_report_and_no_gear_sets()
          {
               var fixture = await FixtureAsync();

               await PublishAsync(fixture, await AddPlanAsync(fixture));

               var data = Stored(fixture, context => context.PublishedPlans.Single().Data);
               Assert.Equal("{\"boss\":{\"id\":\"b1\",\"userName\":\"\"},\"level\":100," +
                    "\"jobs\":[{\"id\":\"1\",\"name\":\"WAR\",\"stats\":{\"hp\":300000}},{\"id\":\"2\",\"name\":\"SGE\"}],\"abilities\":[]}", data);
          }

          [Theory]
          [InlineData("{}")]
          [InlineData("{\"jobs\":null}")]
          [InlineData("{\"boss\":null}")]
          [InlineData("{\"boss\":\"userName\"}")]
          [InlineData("{\"boss\":[{\"userName\":\"x\"}]}")]
          [InlineData("{\"boss\":{\"id\":\"b1\"}}")]
          [InlineData("{\"jobs\":{\"actorName\":1}}")]
          [InlineData("{\"jobs\":[1,null,\"x\",[],{\"stats\":null},{\"stats\":[1]}]}")]
          [InlineData("{\"jobs\":7,\"at\":\"2026-12-25T10:00:00Z\",\"x\":0.1}")]
          public void A_plan_of_a_shape_the_server_does_not_know_is_kept_as_it_is(string data)
          {
               Assert.Equal(data, PublishedPlanRules.WithoutNames(data));
          }

          [Theory]
          [InlineData("title", 101)]
          [InlineData("title", 0)]
          [InlineData("description", 501)]
          [InlineData("fight", 101)]
          [InlineData("fight", 0)]
          public async Task A_text_that_is_missing_or_too_long_is_refused(string error, int length)
          {
               var fixture = await FixtureAsync();
               var fight = await AddPlanAsync(fixture);
               var text = length == 0 ? "   " : new string('a', length);

               var result = await Controller(fixture, "Alice").Publish(Request(fight, request =>
               {
                    if (error == "title") request.Title = text;
                    if (error == "description") request.Description = text;
                    if (error == "fight") request.FightName = text;
               }), None);

               Assert.IsType<BadRequestObjectResult>(result);
               Assert.Equal(error, ErrorOf(result));
               Assert.Equal(0, Stored(fixture, context => context.PublishedPlans.Count()));
          }

          public static IEnumerable<object[]> BadPlans()
          {
               object[] Case(string error, string what, Action<PublishRequest> change) => new object[] { error, what, change };
               yield return Case("title", "no title", it => it.Title = null);
               yield return Case("fight", "no reference", it => it.Reference = 0);
               yield return Case("fight", "a negative reference", it => it.Reference = -1);
               yield return Case("jobs", "no list of jobs", it => it.Jobs = null);
               yield return Case("jobs", "no jobs", it => it.Jobs = Array.Empty<string>());
               yield return Case("jobs", "25 jobs", it => it.Jobs = Enumerable.Repeat("WAR", 25).ToArray());
               yield return Case("jobs", "a job without a name", it => it.Jobs = new[] { "WAR", " " });
               yield return Case("jobs", "a job that is null", it => it.Jobs = new[] { "WAR", null });
               yield return Case("jobs", "a comma", it => it.Jobs = new[] { "WAR,DRK" });
               yield return Case("jobs", "a line break", it => it.Jobs = new[] { "WAR\n" });
               yield return Case("jobs", "a pattern", it => it.Jobs = new[] { "%" });
               yield return Case("jobs", "a long name", it => it.Jobs = new[] { new string('a', 33) });
               yield return Case("jobs", "more than the column holds", it => it.Jobs = Enumerable.Repeat(new string('a', 32), 8).ToArray());
               yield return Case("data", "level 0", it => it.Level = 0);
               yield return Case("data", "level 101", it => it.Level = 101);
               yield return Case("data", "negative attacks", it => it.Attacks = -1);
               yield return Case("data", "a negative length", it => it.Length = -1);
               yield return Case("data", "no plan", it => it.Data = null);
               yield return Case("data", "an array", it => it.Data = "[]");
               yield return Case("data", "no JSON", it => it.Data = "{\"jobs\":");
               yield return Case("data", "more after the object", it => it.Data = "{} {}");
          }

          [Theory]
          [MemberData(nameof(BadPlans))]
          public async Task What_cannot_be_a_plan_is_refused(string error, string what, Action<PublishRequest> change)
          {
               var fixture = await FixtureAsync();

               var result = await Controller(fixture, "Alice").Publish(Request(await AddPlanAsync(fixture), change), None);

               Assert.True(result is BadRequestObjectResult, what);
               Assert.Equal(error, ErrorOf(result));
               Assert.Equal(0, Stored(fixture, context => context.PublishedPlans.Count()));
          }

          [Fact]
          public async Task The_limits_themselves_are_taken_and_an_empty_description_is_none()
          {
               var fixture = await FixtureAsync();

               var plan = await PublishAsync(fixture, await AddPlanAsync(fixture), request =>
               {
                    request.Title = new string('t', 100);
                    request.Description = "  ";
                    request.FightName = new string('f', 100);
                    request.Jobs = Enumerable.Repeat("WAR", 24).ToArray();
                    request.Level = 1;
                    request.Attacks = 0;
                    request.Length = 0;
               });

               Assert.Null(plan.Description);
               Assert.Equal(24, plan.Jobs.Length);
          }

          [Fact]
          public async Task Only_the_owner_of_a_saved_plan_publishes_it()
          {
               var fixture = await FixtureAsync();
               var fight = await AddPlanAsync(fixture);
               var draft = await AddPlanAsync(fixture, isDraft: true);
               var nobodys = await AddPlanAsync(fixture, "anonymous");
               using (var context = fixture.NewContext())
               {
                    context.PlanEditors.Add(new PlanEditorEntity { Fight = fight, UserName = "Bob", AddedDate = Day });
                    await context.SaveChangesAsync();
               }

               // an editor changes the plan and does not publish it; nor does an administrator
               foreach (var name in new[] { "Bob", "Carol", "Admin" })
                    Assert.IsType<ForbidResult>(await Controller(fixture, name).Publish(Request(fight), None));
               Assert.IsType<ForbidResult>(await Controller(fixture, "Alice").Publish(Request(nobodys), None));
               Assert.IsType<NotFoundResult>(await Controller(fixture, "Alice").Publish(Request(draft), None));
               Assert.IsType<NotFoundResult>(await Controller(fixture, "Alice").Publish(Request(Guid.NewGuid()), None));
               Assert.IsType<NotFoundResult>(await Controller(fixture, "Alice").Publish(Request(fight, it => it.Fight = "no id"), None));
               Assert.IsType<UnauthorizedResult>(await Controller(fixture, null).Publish(Request(fight), None));
               Assert.Equal(0, Stored(fixture, context => context.PublishedPlans.Count()));
          }

          [Fact]
          public async Task A_plan_over_8_MB_is_refused()
          {
               var fixture = await FixtureAsync();
               var fight = await AddPlanAsync(fixture);
               string Sized(int bytes) => "{\"a\":\"" + new string('x', bytes - 8) + "\"}";

               var over = await Controller(fixture, "Alice").Publish(Request(fight, it => it.Data = Sized(8 * 1024 * 1024 + 1)), None);
               var at = await Controller(fixture, "Alice").Publish(Request(fight, it => it.Data = Sized(8 * 1024 * 1024)), None);

               Assert.Equal(413, StatusOf(over));
               Assert.IsType<JsonResult>(at);
               Assert.NotEmpty(typeof(GalleryController).GetMethod(nameof(GalleryController.Publish))
                    .GetCustomAttributes(typeof(RequestSizeLimitAttribute), false));
          }

          [Fact]
          public async Task Publishing_again_updates_the_copy_and_keeps_its_id_likes_bookmarks_and_first_date()
          {
               var fixture = await FixtureAsync();
               var fight = await AddPlanAsync(fixture);
               var first = await PublishAsync(fixture, fight);
               var id = Guid.Parse(first.Id);
               await LikeAsync(fixture, id, "Bob");
               await BookmarkAsync(fixture, id, "Bob");

               var second = await PublishAsync(fixture, fight, request =>
               {
                    request.Title = "Week two";
                    request.Description = null;
                    request.Reference = 102;
                    request.FightName = "Boss Two";
                    request.Jobs = new[] { "Tank" };
                    request.Data = "{\"level\":90}";
               });

               Assert.Equal(first.Id, second.Id);
               Assert.Equal(first.Published, second.Published);
               Assert.True(second.Modified > first.Modified);
               Assert.Equal(1, second.Likes);
               Assert.Equal(("Week two", null, 102, "Boss Two"), (second.Title, second.Description, second.Reference, second.FightName));
               Assert.Equal(new[] { "Tank" }, second.Jobs);
               using var context = fixture.NewContext();
               Assert.Equal("{\"level\":90}", context.PublishedPlans.Single().Data);
               Assert.Equal(1, context.PlanLikes.Count());
               Assert.Equal(1, context.PlanBookmarks.Count());
          }

          [Fact]
          public async Task An_account_publishes_50_plans_and_still_updates_them()
          {
               var fixture = await FixtureAsync();
               var fight = await AddPlanAsync(fixture);
               await PublishAsync(fixture, fight);
               using (var context = fixture.NewContext())
               {
                    // one a moderator removed counts, those of others do not
                    context.PublishedPlans.Add(Published("removed", removed: true));
                    context.PublishedPlans.AddRange(Enumerable.Range(0, 47).Select(i => Published("plan " + i)));
                    context.PublishedPlans.Add(Published("bob's", "Bob"));
                    await context.SaveChangesAsync();
               }

               await PublishAsync(fixture, await AddPlanAsync(fixture));
               var over = await Controller(fixture, "Alice").Publish(Request(await AddPlanAsync(fixture)), None);
               var update = await Controller(fixture, "Alice").Publish(Request(fight), None);

               Assert.IsType<ConflictObjectResult>(over);
               Assert.Equal("limit", ErrorOf(over));
               Assert.IsType<JsonResult>(update);
          }

          [Fact]
          public async Task A_copy_a_moderator_removed_is_unpublished_before_the_plan_is_published_again()
          {
               var fixture = await FixtureAsync();
               var fight = await AddPlanAsync(fixture);
               var first = await PublishAsync(fixture, fight);
               await UnpublishAsync(fixture, Guid.Parse(first.Id), "Admin", "not a plan");

               var refused = await Controller(fixture, "Alice").Publish(Request(fight), None);
               Assert.IsType<ConflictObjectResult>(refused);
               Assert.Equal("removed", ErrorOf(refused));

               Assert.IsType<NoContentResult>(await UnpublishAsync(fixture, Guid.Parse(first.Id), "Alice"));
               var again = await PublishAsync(fixture, fight);
               Assert.NotEqual(first.Id, again.Id);
               Assert.Null(again.Removed);
          }

          [Theory]
          [InlineData("ffxiv:savage", "ffxiv")]
          [InlineData(null, "ffxiv")]
          [InlineData("other", "other")]
          public async Task The_game_is_the_plans_without_its_part(string stored, string game)
          {
               var fixture = await FixtureAsync();

               await PublishAsync(fixture, await AddPlanAsync(fixture, game: stored));

               Assert.Equal(game, Stored(fixture, context => context.PublishedPlans.Single().Game));
          }

          [Fact]
          public async Task A_like_that_comes_while_the_plan_is_updated_is_kept()
          {
               var fixture = await FixtureAsync();
               var fight = await AddPlanAsync(fixture);
               var id = Guid.Parse((await PublishAsync(fixture, fight)).Id);

               using var context = fixture.NewContext(async () => await LikeAsync(fixture, id, "Bob"));
               var updated = Value<PublishedPlan>(await Controller(context, "Alice").Publish(Request(fight, it => it.Title = "new"), None));

               Assert.Equal(1, updated.Likes);
               Assert.Equal("new", updated.Title);
          }

          // ---------------------------------------------------------------- what was published from a plan

          [Fact]
          public async Task The_owner_finds_the_copy_by_the_plan()
          {
               var fixture = await FixtureAsync();
               var fight = await AddPlanAsync(fixture);
               var id = fight.ToString("N");

               Assert.Null(Assert.IsType<JsonResult>(await Controller(fixture, "Alice").Source(id, None)).Value);
               var plan = await PublishAsync(fixture, fight);
               Assert.Equal(plan.Id, Value<PublishedPlan>(await Controller(fixture, "Alice").Source(id, None)).Id);

               Assert.IsType<UnauthorizedResult>(await Controller(fixture, null).Source(id, None));
               Assert.IsType<ForbidResult>(await Controller(fixture, "Bob").Source(id, None));
               Assert.IsType<ForbidResult>(await Controller(fixture, "Admin").Source(id, None));
               Assert.IsType<NotFoundResult>(await Controller(fixture, "Alice").Source(Guid.NewGuid().ToString("N"), None));
               Assert.IsType<NotFoundResult>(await Controller(fixture, "Alice").Source("no id", None));
          }

          // ---------------------------------------------------------------- the lists

          [Fact]
          public async Task Everyone_lists_the_published_plans_the_most_liked_first()
          {
               var fixture = await FixtureAsync();
               await AddAsync(fixture, Published("old", likes: 1, day: 1));
               await AddAsync(fixture, Published("liked", likes: 5, day: 0));
               await AddAsync(fixture, Published("newer", likes: 1, day: 2));
               await AddAsync(fixture, Published("removed", likes: 9, removed: true));
               await AddAsync(fixture, Published("of another game", likes: 9, game: "other"));

               var page = await ListAsync(fixture);

               Assert.Equal(new[] { "liked", "newer", "old" }, Titles(page));
               Assert.Equal((3, 0, 24), (page.Total, page.Page, page.PageSize));
               Assert.All(page.Items, it => Assert.False(it.Liked || it.Bookmarked || it.UpdatedSince || it.Mine || it.CanRemove));
               Assert.Equal(new[] { "newer", "old", "liked" }, Titles(await ListAsync(fixture, sort: "new")));
               Assert.Equal(new[] { "of another game" }, Titles(await ListAsync(fixture, game: "other")));
          }

          [Fact]
          public async Task A_list_comes_in_pages_of_24()
          {
               var fixture = await FixtureAsync();
               for (var i = 0; i < 30; i++)
                    await AddAsync(fixture, Published("plan " + i, day: i));

               var first = await ListAsync(fixture, sort: "new");
               var second = await ListAsync(fixture, sort: "new", page: 1);

               Assert.Equal(24, first.Items.Length);
               Assert.Equal(6, second.Items.Length);
               Assert.Equal((30, 1), (second.Total, second.Page));
               Assert.Equal(Enumerable.Range(0, 30).Reverse().Select(i => "plan " + i), Titles(first).Concat(Titles(second)));
               Assert.Empty((await ListAsync(fixture, page: int.MaxValue)).Items);
               Assert.Equal(0, (await ListAsync(fixture, page: -1)).Page);
          }

          [Fact]
          public async Task A_list_is_filtered_by_fight_and_by_jobs()
          {
               var fixture = await FixtureAsync();
               await AddAsync(fixture, Published("a", jobs: ",WAR,DRK,SGE,", likes: 3));
               await AddAsync(fixture, Published("b", jobs: ",WAR,Pure healer,", likes: 2));
               await AddAsync(fixture, Published("c", jobs: ",Tank,SGE,", likes: 1, reference: 102));

               Assert.Equal(new[] { "c" }, Titles(await ListAsync(fixture, fight: 102)));
               Assert.Equal(new[] { "a", "b" }, Titles(await ListAsync(fixture, with: "WAR")));
               // every one of them, whatever order they are in
               Assert.Equal(new[] { "a" }, Titles(await ListAsync(fixture, with: "SGE,WAR")));
               Assert.Equal(new[] { "b" }, Titles(await ListAsync(fixture, with: "Pure healer")));
               Assert.Equal(new[] { "c" }, Titles(await ListAsync(fixture, without: "DRK, Pure healer")));
               Assert.Equal(new[] { "b" }, Titles(await ListAsync(fixture, with: "WAR", without: "SGE")));
               // a part of a name is not the name, and a pattern is not one
               Assert.Empty((await ListAsync(fixture, with: "WA")).Items);
               Assert.Empty((await ListAsync(fixture, with: "%")).Items);
               Assert.Empty((await ListAsync(fixture, with: "W_R")).Items);
               Assert.Equal(3, (await ListAsync(fixture, without: "%")).Total);
          }

          // The escape character itself is in SchemaMigratorTests, on MySQL: the in-memory LIKE drops it.
          [Fact]
          public async Task A_list_is_searched_by_title_and_owner_and_a_wildcard_is_text()
          {
               var fixture = await FixtureAsync();
               await AddAsync(fixture, Published("100% uptime", likes: 5));
               await AddAsync(fixture, Published("100 percent", likes: 4));
               await AddAsync(fixture, Published("snake_case", likes: 3));
               await AddAsync(fixture, Published("really yes", "Bob", likes: 2));

               Assert.Equal(new[] { "100% uptime", "100 percent" }, Titles(await ListAsync(fixture, q: "100")));
               Assert.Equal(new[] { "100% uptime" }, Titles(await ListAsync(fixture, q: "0% u")));
               Assert.Equal(new[] { "100% uptime" }, Titles(await ListAsync(fixture, q: "%")));
               Assert.Equal(new[] { "snake_case" }, Titles(await ListAsync(fixture, q: "_")));
               Assert.Equal(new[] { "really yes" }, Titles(await ListAsync(fixture, q: " Bob ")));
               Assert.Equal(4, (await ListAsync(fixture, q: "  ")).Total);
          }

          [Fact]
          public async Task Bookmarked_and_Mine_are_the_callers_own_lists()
          {
               var fixture = await FixtureAsync();
               var bobs = await AddAsync(fixture, Published("bob's", "Bob"));
               var bobsRemoved = await AddAsync(fixture, Published("bob's removed", "Bob", removed: true));
               await AddAsync(fixture, Published("alice's", likes: 1));
               await AddAsync(fixture, Published("alice's removed", removed: true));
               using (var context = fixture.NewContext())
               {
                    foreach (var plan in new[] { bobs, bobsRemoved })
                         context.PlanBookmarks.Add(new PlanBookmarkEntity { Plan = plan, UserName = "Alice", CreateDate = Day, SeenDate = Day });
                    context.PlanBookmarks.Add(new PlanBookmarkEntity { Plan = bobs, UserName = "Carol", CreateDate = Day, SeenDate = Day });
                    await context.SaveChangesAsync();
               }

               Assert.Equal(new[] { "bob's" }, Titles(await ListAsync(fixture, "Alice", list: "bookmarked")));
               var mine = await ListAsync(fixture, "Alice", list: "mine");
               Assert.Equal(new[] { "alice's", "alice's removed" }, Titles(mine));
               Assert.All(mine.Items, it => Assert.True(it.Mine && it.CanRemove));
               Assert.Null(mine.Items[0].Removed);
               Assert.Equal("the reason", mine.Items[1].Removed.Reason);
               Assert.Equal(Day.AddDays(20), mine.Items[1].Removed.Date);
               // not even an administrator has it in the list of everyone
               var all = await ListAsync(fixture, "Admin", list: "all");
               Assert.Equal(new[] { "alice's", "bob's" }, Titles(all));
               Assert.All(all.Items, it => Assert.True(it.CanRemove && !it.Mine));

               foreach (var list in new[] { "bookmarked", "mine" })
                    Assert.IsType<UnauthorizedResult>(await Controller(fixture, null).List("ffxiv", list, null, null, null, null, null, 0, None));
          }

          [Fact]
          public async Task The_fights_with_published_plans_are_counted_and_have_their_newest_name()
          {
               var fixture = await FixtureAsync();
               await AddAsync(fixture, Published("a", reference: 101, fightName: "Boss (old name)", day: 1));
               await AddAsync(fixture, Published("b", reference: 101, fightName: "Boss", day: 3));
               await AddAsync(fixture, Published("c", reference: 101, fightName: "Removed name", day: 5, removed: true));
               await AddAsync(fixture, Published("d", reference: 102, fightName: "Zurvan"));
               await AddAsync(fixture, Published("e", reference: 103, fightName: "Anabaseios"));
               await AddAsync(fixture, Published("f", reference: 104, fightName: "Only removed", removed: true));
               await AddAsync(fixture, Published("g", reference: 105, fightName: "Elsewhere", game: "other"));

               var fights = Value<GalleryFight[]>(await Controller(fixture, null).Fights("ffxiv", None));

               Assert.Equal(new[] { (101L, "Boss", 2), (103L, "Anabaseios", 1), (102L, "Zurvan", 1) },
                    fights.Select(it => (it.Reference, it.Name, it.Count)));
          }

          // ---------------------------------------------------------------- likes

          [Fact]
          public async Task Liking_twice_counts_once_and_so_does_taking_it_back()
          {
               var fixture = await FixtureAsync();
               var plan = await AddAsync(fixture, Published("plan"));

               async Task<(int, bool)> Send(string name, bool on)
               {
                    var likes = Value<GalleryLikes>(await LikeAsync(fixture, plan, name, on));
                    return (likes.Likes, likes.Liked);
               }

               Assert.Equal((0, false), await Send("Bob", false));
               Assert.Equal((1, true), await Send("Bob", true));
               Assert.Equal((1, true), await Send("Bob", true));
               Assert.Equal((2, true), await Send("Carol", true));
               Assert.True((await ListAsync(fixture, "Bob")).Items.Single().Liked);
               Assert.False((await ListAsync(fixture, "Admin")).Items.Single().Liked);
               Assert.Equal((1, false), await Send("Bob", false));
               Assert.Equal((1, false), await Send("Bob", false));
               Assert.Equal(new[] { "Carol" }, Stored(fixture, context => context.PlanLikes.Select(it => it.UserName).ToArray()));
               Assert.Equal(1, Stored(fixture, context => context.PublishedPlans.Single().Likes));
          }

          // Two likes at the same moment, of one account or of two, are in SchemaMigratorTests: the
          // in-memory database has no unique index, and keeps a part of a save that failed.
          [Fact]
          public async Task A_like_that_comes_while_another_is_taken_back_is_counted()
          {
               var fixture = await FixtureAsync();
               var plan = await AddAsync(fixture, Published("plan"));
               await LikeAsync(fixture, plan, "Bob");

               using var context = fixture.NewContext(async () => await LikeAsync(fixture, plan, "Carol"));
               var answer = Value<GalleryLikes>(await Controller(context, "Bob")
                    .Like(plan.ToString("N"), new GalleryMarkRequest(), None));

               Assert.Equal((1, false), (answer.Likes, answer.Liked));
               Assert.Equal(1, Stored(fixture, it => it.PublishedPlans.Single().Likes));
               Assert.Equal("Carol", Stored(fixture, it => it.PlanLikes.Single().UserName));
          }

          [Fact]
          public async Task Nobody_likes_a_plan_of_their_own_or_one_that_is_not_there()
          {
               var fixture = await FixtureAsync();
               var plan = await AddAsync(fixture, Published("plan"));
               var removed = await AddAsync(fixture, Published("removed", removed: true));

               var own = await LikeAsync(fixture, plan, "Alice");

               Assert.IsType<BadRequestObjectResult>(own);
               Assert.Equal("own", ErrorOf(own));
               Assert.IsType<NotFoundResult>(await LikeAsync(fixture, removed, "Bob"));
               Assert.IsType<NotFoundResult>(await LikeAsync(fixture, Guid.NewGuid(), "Bob"));
               Assert.IsType<UnauthorizedResult>(await LikeAsync(fixture, plan, null));
               // the token of an account that was deleted
               Assert.IsType<UnauthorizedResult>(await LikeAsync(fixture, plan, "Gone"));
               Assert.IsType<UnauthorizedResult>(await BookmarkAsync(fixture, plan, "Gone"));
               Assert.Equal(0, Stored(fixture, context => context.PlanLikes.Count() + context.PlanBookmarks.Count()));
          }

          // ---------------------------------------------------------------- bookmarks

          [Fact]
          public async Task A_bookmark_is_marked_when_the_plan_was_updated_until_it_is_opened()
          {
               var fixture = await FixtureAsync();
               var fight = await AddPlanAsync(fixture);
               var id = Guid.Parse((await PublishAsync(fixture, fight)).Id);
               async Task<PublishedPlan> ForBob() => (await ListAsync(fixture, "Bob")).Items.Single();

               Assert.True(Value<GalleryBookmark>(await BookmarkAsync(fixture, id, "Bob")).Bookmarked);
               var fresh = await ForBob();
               Assert.True(fresh.Bookmarked);
               Assert.False(fresh.UpdatedSince);

               await PublishAsync(fixture, fight);
               Assert.True((await ForBob()).UpdatedSince);
               // sent again, it is the bookmark there is: that is not opening the plan
               await BookmarkAsync(fixture, id, "Bob");
               Assert.True((await ForBob()).UpdatedSince);
               Assert.Equal(1, Stored(fixture, context => context.PlanBookmarks.Count()));

               Assert.IsType<NoContentResult>(await Controller(fixture, "Bob").Seen(id.ToString("N"), None));
               Assert.False((await ForBob()).UpdatedSince);

               Assert.False(Value<GalleryBookmark>(await BookmarkAsync(fixture, id, "Bob", on: false)).Bookmarked);
               Assert.False(Value<GalleryBookmark>(await BookmarkAsync(fixture, id, "Bob", on: false)).Bookmarked);
               Assert.False((await ForBob()).Bookmarked);
          }

          [Fact]
          public async Task Opening_a_plan_that_is_not_bookmarked_stores_nothing()
          {
               var fixture = await FixtureAsync();
               var plan = await AddAsync(fixture, Published("plan"));

               Assert.IsType<NoContentResult>(await Controller(fixture, "Bob").Seen(plan.ToString("N"), None));
               Assert.IsType<NoContentResult>(await Controller(fixture, "Bob").Seen(Guid.NewGuid().ToString("N"), None));
               Assert.IsType<UnauthorizedResult>(await Controller(fixture, null).Seen(plan.ToString("N"), None));
               Assert.Equal(0, Stored(fixture, context => context.PlanBookmarks.Count()));
          }

          [Fact]
          public async Task A_removed_plan_is_not_bookmarked_but_a_bookmark_on_it_is_taken_back()
          {
               var fixture = await FixtureAsync();
               var plan = await AddAsync(fixture, Published("plan"));
               await BookmarkAsync(fixture, plan, "Bob");
               await UnpublishAsync(fixture, plan, "Admin", "reason");

               Assert.IsType<NotFoundResult>(await BookmarkAsync(fixture, plan, "Carol"));
               Assert.IsType<JsonResult>(await BookmarkAsync(fixture, plan, "Bob", on: false));
               Assert.IsType<NotFoundResult>(await BookmarkAsync(fixture, Guid.NewGuid(), "Bob"));
               Assert.IsType<UnauthorizedResult>(await BookmarkAsync(fixture, plan, null));
               Assert.Equal(0, Stored(fixture, context => context.PlanBookmarks.Count()));
          }

          // ---------------------------------------------------------------- unpublish

          [Theory]
          [InlineData(false)]
          [InlineData(true)]
          public async Task Its_owner_deletes_the_copy_with_its_likes_and_bookmarks(bool removed)
          {
               var fixture = await FixtureAsync();
               var fight = await AddPlanAsync(fixture);
               var plan = Guid.Parse((await PublishAsync(fixture, fight)).Id);
               var other = await AddAsync(fixture, Published("other"));
               foreach (var id in new[] { plan, other })
               {
                    await LikeAsync(fixture, id, "Bob");
                    await BookmarkAsync(fixture, id, "Bob");
               }
               if (removed)
                    await UnpublishAsync(fixture, plan, "Admin", "reason");

               Assert.IsType<NoContentResult>(await UnpublishAsync(fixture, plan, "Alice"));

               using var context = fixture.NewContext();
               Assert.Equal(other, context.PublishedPlans.Single().Identifier);
               Assert.Equal(other, context.PlanLikes.Single().Plan);
               Assert.Equal(other, context.PlanBookmarks.Single().Plan);
               // the plan itself stays
               Assert.Equal(fight, context.Fights.Single().Identifier);
          }

          [Fact]
          public async Task An_administrator_removes_a_plan_with_a_reason_and_its_owner_reads_it()
          {
               var fixture = await FixtureAsync();
               var plan = await AddAsync(fixture, Published("plan"));
               var id = plan.ToString("N");

               foreach (var reason in new[] { null, "", "  ", new string('r', 501) })
               {
                    var refused = await UnpublishAsync(fixture, plan, "Admin", reason);
                    Assert.IsType<BadRequestObjectResult>(refused);
                    Assert.Equal("reason", ErrorOf(refused));
               }
               Assert.Null(Stored(fixture, context => context.PublishedPlans.Single().RemovedDate));

               Assert.IsType<NoContentResult>(await UnpublishAsync(fixture, plan, "Admin", "  someone's name in the notes  "));

               foreach (var name in new[] { "Alice", "Admin" })
               {
                    var seen = Value<PublishedPlan>(await Controller(fixture, name).Get(id, None));
                    Assert.Equal("someone's name in the notes", seen.Removed.Reason);
                    Assert.True(seen.CanRemove);
               }
               foreach (var name in new[] { "Bob", null })
                    Assert.IsType<NotFoundResult>(await Controller(fixture, name).Get(id, None));
               Assert.Empty((await ListAsync(fixture)).Items);
          }

          [Fact]
          public async Task An_administrator_deletes_a_plan_of_their_own_without_a_reason()
          {
               var fixture = await FixtureAsync();
               var plan = await AddAsync(fixture, Published("plan", "Admin"));

               Assert.IsType<NoContentResult>(await UnpublishAsync(fixture, plan, "Admin"));

               Assert.Equal(0, Stored(fixture, context => context.PublishedPlans.Count()));
          }

          [Fact]
          public async Task Nobody_else_unpublishes_a_plan()
          {
               var fixture = await FixtureAsync();
               var plan = await AddAsync(fixture, Published("plan"));

               Assert.IsType<ForbidResult>(await UnpublishAsync(fixture, plan, "Bob", "reason"));
               Assert.IsType<UnauthorizedResult>(await UnpublishAsync(fixture, plan, null, "reason"));
               Assert.IsType<NotFoundResult>(await UnpublishAsync(fixture, Guid.NewGuid(), "Alice"));

               Assert.Null(Stored(fixture, context => context.PublishedPlans.Single().RemovedDate));
          }

          [Fact]
          public async Task One_plan_is_read_by_everyone()
          {
               var fixture = await FixtureAsync();
               var plan = await AddAsync(fixture, Published("plan", likes: 3));

               var read = Value<PublishedPlan>(await Controller(fixture, null).Get(plan.ToString("N"), None));

               Assert.Equal(("plan", "Alice", 3), (read.Title, read.Owner, read.Likes));
               Assert.IsType<NotFoundResult>(await Controller(fixture, null).Get(Guid.NewGuid().ToString("N"), None));
               Assert.IsType<NotFoundResult>(await Controller(fixture, null).Get("no id", None));
          }

          // ---------------------------------------------------------------- complaints

          /// <summary>The site's own registrations of the feedback, with Discord faked: nothing reaches the network.</summary>
          internal static ServiceProvider Feedback(string webhook, Discord discord, FeedbackLimiter limiter = null)
          {
               var configuration = new ConfigurationBuilder()
                    .AddInMemoryCollection(new Dictionary<string, string> { ["Feedback:DiscordWebhook"] = webhook })
                    .Build();
               var services = new ServiceCollection();
               services.AddLogging();
               services.AddFeedback(configuration);
               services.AddHttpClient<FeedbackSender>().ConfigurePrimaryHttpMessageHandler(() => discord ?? new Discord());
               if (limiter != null)
                    services.AddSingleton(limiter);
               return services.BuildServiceProvider();
          }

          internal sealed class Discord : HttpMessageHandler
          {
               public const string Webhook = "https://discord.com/api/webhooks/0/not-a-token";

               public List<JsonElement> Bodies { get; } = new List<JsonElement>();
               public HttpStatusCode Answer { get; set; } = HttpStatusCode.NoContent;

               protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage message, CancellationToken cancellationToken)
               {
                    Bodies.Add(JsonDocument.Parse(await message.Content!.ReadAsStringAsync(cancellationToken)).RootElement);
                    return new HttpResponseMessage(Answer);
               }
          }

          private static Task<IActionResult> ComplainAsync(LogFixture fixture, ServiceProvider services, Guid plan,
               string reason = "It has a name in the notes", string signedInAs = null) =>
               Controller(fixture.NewContext(), signedInAs, services)
                    .Complain(plan.ToString("N"), new GalleryReasonRequest { Reason = reason }, None);

          [Theory]
          [InlineData("Bob", "the account Bob")]
          [InlineData(null, "a visitor")]
          public async Task A_complaint_goes_to_the_channel_with_the_plan_the_reason_and_who_sent_it(string signedInAs, string sender)
          {
               var fixture = await FixtureAsync();
               var plan = await AddAsync(fixture, Published("Week\none"));
               var discord = new Discord();
               using var services = Feedback(Discord.Webhook, discord);

               var result = await ComplainAsync(fixture, services, plan, "  Look, @everyone  ", signedInAs);

               Assert.IsType<NoContentResult>(result);
               var body = Assert.Single(discord.Bodies);
               Assert.Empty(body.GetProperty("allowed_mentions").GetProperty("parse").EnumerateArray());
               var lines = body.GetProperty("content").GetString().Split('\n');
               // a title does not start a line of its own
               Assert.Equal("Report of a published plan: Week one", lines[0]);
               Assert.Equal("Look, @\u200Beveryone", lines[2]);
               Assert.Equal("Owner: Alice", lines[4]);
               Assert.Equal("Plan: https://www.ffxiv-fightline.com/" + plan.ToString("N"), lines[5]);
               Assert.Equal("Sent by: " + sender, lines[6]);
               Assert.Matches(@"^\d{4}-\d\d-\d\d \d\d:\d\d UTC$", lines[7]);
          }

          [Fact]
          public void A_complaint_is_cut_to_what_discord_takes()
          {
               var content = ComplaintMessage.Compose(new string('t', 100), new string('o', 255), "https://x/y",
                    string.Concat(Enumerable.Repeat("@here ", 400)), new string('s', 255), DateTimeOffset.UnixEpoch);

               Assert.Equal(FeedbackMessage.MaxContent, content.Length);
               Assert.EndsWith("\nPlan: https://x/y\nSent by: the account " + new string('s', 255) + "\n1970-01-01 00:00 UTC", content);
          }

          [Fact]
          public void A_complaint_says_whether_it_is_about_a_plan_or_a_rotation()
          {
               string Compose(params ComplaintSubject[] subject) => subject.Length == 0
                    ? ComplaintMessage.Compose("title", "Alice", "https://x/y", "why", null, DateTimeOffset.UnixEpoch)
                    : ComplaintMessage.Compose("title", "Alice", "https://x/y", "why", null, DateTimeOffset.UnixEpoch, subject[0]);

               const string plan = "Report of a published plan: title\n\nwhy\n\nOwner: Alice\nPlan: https://x/y\nSent by: a visitor\n1970-01-01 00:00 UTC";
               Assert.Equal(plan, Compose());
               Assert.Equal(plan, Compose(ComplaintSubject.Plan));
               Assert.Equal("Report of a published rotation: title\n\nwhy\n\nOwner: Alice\nRotation: https://x/y\nSent by: a visitor\n1970-01-01 00:00 UTC",
                    Compose(ComplaintSubject.Rotation));
          }

          [Fact]
          public async Task A_complaint_needs_a_reason_and_a_plan_and_a_refused_one_spends_no_turn()
          {
               var fixture = await FixtureAsync();
               var plan = await AddAsync(fixture, Published("plan"));
               var removed = await AddAsync(fixture, Published("removed", removed: true));
               var discord = new Discord();
               using var services = Feedback(Discord.Webhook, discord, new FeedbackLimiter(1, 100, TimeSpan.FromMinutes(10)));

               foreach (var reason in new[] { null, "  ", new string('r', 1001) })
               {
                    var refused = await ComplainAsync(fixture, services, plan, reason);
                    Assert.Equal(400, StatusOf(refused));
                    Assert.Equal("reason", ErrorOf(refused));
               }
               Assert.Equal(404, StatusOf(await ComplainAsync(fixture, services, removed)));
               Assert.Equal(404, StatusOf(await ComplainAsync(fixture, services, Guid.NewGuid())));
               Assert.Empty(discord.Bodies);

               Assert.Equal(204, StatusOf(await ComplainAsync(fixture, services, plan, new string('r', 1000))));
          }

          [Fact]
          public async Task Complaints_have_the_limit_of_the_feedback()
          {
               var fixture = await FixtureAsync();
               var plan = await AddAsync(fixture, Published("plan"));
               var discord = new Discord();
               using var services = Feedback(Discord.Webhook, discord);
               for (var i = 0; i < FeedbackLimiter.DefaultPerClient; i++)
                    Assert.Equal(204, StatusOf(await ComplainAsync(fixture, services, plan)));

               var controller = Controller(fixture.NewContext(), null, services);
               var result = await controller.Complain(plan.ToString("N"), new GalleryReasonRequest { Reason = "again" }, None);

               Assert.Equal(429, StatusOf(result));
               Assert.Equal("rateLimited", ErrorOf(result));
               Assert.True(int.Parse(controller.Response.Headers.RetryAfter.ToString()) >= 1);
               Assert.Equal(FeedbackLimiter.DefaultPerClient, discord.Bodies.Count);
          }

          [Fact]
          public async Task A_complaint_that_cannot_be_sent_says_so()
          {
               var fixture = await FixtureAsync();
               var plan = await AddAsync(fixture, Published("plan"));
               using var off = Feedback(null, null);
               using var limited = Feedback(Discord.Webhook, new Discord { Answer = HttpStatusCode.TooManyRequests });
               using var broken = Feedback(Discord.Webhook, new Discord { Answer = HttpStatusCode.InternalServerError });

               Assert.Equal(503, StatusOf(await ComplainAsync(fixture, off, plan)));
               Assert.Equal(429, StatusOf(await ComplainAsync(fixture, limited, plan)));
               Assert.Equal(502, StatusOf(await ComplainAsync(fixture, broken, plan)));
          }

          [Fact]
          public async Task Another_sites_page_sends_no_complaint()
          {
               var fixture = await FixtureAsync();
               var plan = await AddAsync(fixture, Published("plan"));
               var discord = new Discord();
               using var services = Feedback(Discord.Webhook, discord);
               var controller = Controller(fixture.NewContext(), null, services);
               controller.Request.Headers["Sec-Fetch-Site"] = "cross-site";

               Assert.Equal(403, StatusOf(await controller.Complain(plan.ToString("N"), new GalleryReasonRequest { Reason = "x" }, None)));

               Assert.Empty(discord.Bodies);
          }

          // ---------------------------------------------------------------- the copy opens like a plan

          private static DataController Data(LogFixture fixture, string signedInAs)
          {
               var context = fixture.NewContext();
               return new DataController(context, fixture.NewLog(context), new PlanAccess(context), NullLogger<DataController>.Instance)
               {
                    ControllerContext = Controller(fixture, signedInAs).ControllerContext
               };
          }

          [Theory]
          [InlineData("Alice", true)]
          [InlineData("Admin", false)]
          [InlineData("Bob", false)]
          [InlineData(null, false)]
          public async Task A_copy_opens_at_its_id_view_only_for_everyone(string signedInAs, bool mine)
          {
               var fixture = await FixtureAsync();
               var fight = await AddPlanAsync(fixture);
               var plan = await PublishAsync(fixture, fight);

               var data = Value<FightData>(await Data(fixture, signedInAs).Fight(plan.Id));

               Assert.Equal((plan.Id, "Week one", "Alice", "ffxiv"), (data.Id, data.Name, data.UserName, data.Game));
               Assert.Equal(Stored(fixture, context => context.PublishedPlans.Single().Data), data.Data);
               Assert.False(data.IsDraft);
               Assert.True(data.EditorsOnly);
               Assert.False(data.CanEdit);
               Assert.Equal("none", data.Role);
               Assert.Equal(plan.Id, data.Published.Id);
               Assert.Equal(mine, data.Published.Mine);
               var json = JsonConvert.SerializeObject(data);
               Assert.Contains("\"published\":{", json);
               Assert.DoesNotContain(fight.ToString("N"), json);
               Assert.DoesNotContain(fight.ToString(), json);
          }

          [Fact]
          public async Task A_plan_says_nothing_of_a_published_copy()
          {
               var fixture = await FixtureAsync();
               var fight = await AddPlanAsync(fixture);
               await PublishAsync(fixture, fight);

               var data = Value<FightData>(await Data(fixture, "Bob").Fight(fight.ToString("N")));

               Assert.True(data.CanEdit);
               Assert.DoesNotContain("published", JsonConvert.SerializeObject(data));
          }

          [Fact]
          public async Task A_removed_copy_opens_only_for_its_owner_and_administrators()
          {
               var fixture = await FixtureAsync();
               var plan = await AddAsync(fixture, Published("plan", removed: true));

               foreach (var name in new[] { "Alice", "Admin" })
                    Assert.Equal("the reason", Value<FightData>(await Data(fixture, name).Fight(plan.ToString("N"))).Published.Removed.Reason);
               foreach (var name in new[] { "Bob", null })
                    Assert.Null(Assert.IsType<JsonResult>(await Data(fixture, name).Fight(plan.ToString("N"))).Value);
               Assert.Null(Assert.IsType<JsonResult>(await Data(fixture, null).Fight(Guid.NewGuid().ToString("N"))).Value);
          }

          [Fact]
          public async Task Deleting_the_plan_leaves_its_copy()
          {
               var fixture = await FixtureAsync();
               var fight = await AddPlanAsync(fixture);
               var plan = await PublishAsync(fixture, fight);

               await Data(fixture, "Alice").RemoveFights(new[] { fight.ToString("N") });

               Assert.Equal(0, Stored(fixture, context => context.Fights.Count()));
               Assert.Equal(plan.Id, (await ListAsync(fixture, "Alice", list: "mine")).Items.Single().Id);
               Assert.NotNull(Assert.IsType<JsonResult>(await Data(fixture, null).Fight(plan.Id)).Value);
          }

          // ---------------------------------------------------------------- nothing is written under its id

          /// <summary>Everyone there is: its owner and an administrator change a copy no more than others.</summary>
          private static readonly string[] Everyone = { "Alice", "Admin", "Bob", null };

          private static void AssertUnchanged(LogFixture fixture, Guid plan)
          {
               using var context = fixture.NewContext();
               Assert.Empty(context.Commands.ToArray());
               Assert.Empty(context.Fights.ToArray());
               Assert.Empty(context.PlanVersions.ToArray());
               Assert.Empty(context.PlanEditors.ToArray());
               Assert.Empty(context.PlanInvites.ToArray());
               Assert.Equal("{\"jobs\":[]}", context.PublishedPlans.Single(it => it.Identifier == plan).Data);
               Assert.Empty(fixture.Hub.Sent);
          }

          private static void AssertRefused(IActionResult result, string signedInAs) =>
               Assert.IsType(signedInAs == null ? typeof(UnauthorizedResult) : typeof(ForbidResult), result);

          [Theory]
          [InlineData(false)]
          [InlineData(true)]
          public async Task Nobody_may_change_a_copy(bool removed)
          {
               var fixture = await FixtureAsync();
               var plan = await AddAsync(fixture, Published("plan", removed: removed));

               foreach (var name in Everyone)
               {
                    var access = new PlanAccess(fixture.NewContext());
                    var role = await access.ForAsync(plan, name, None);
                    Assert.True(role.Exists && role.Saved && role.EditorsOnly);
                    Assert.Equal("none", role.Role);
                    Assert.False(role.CanEdit);
                    Assert.False(await access.CanEditAsync(plan, name, None));
               }
          }

          [Fact]
          public async Task No_command_is_stored_for_a_copy_or_read_from_it()
          {
               var fixture = await FixtureAsync();
               var plan = await AddAsync(fixture, Published("plan"));
               var id = plan.ToString("N");

               foreach (var name in Everyone)
               {
                    Assert.IsType<NotFoundResult>(await Data(fixture, name).AddCommands(new AddCommandsData
                    {
                         Fight = id, Origin = "session", First = 1, Commands = new[] { "one" }
                    }, None));
                    AssertRefused(await Data(fixture, name).AddCommand(new AddCommandData { Fight = id, Data = "one" }, None), name);
               }

               Assert.Empty(Value<CommandsPage>(await Data(fixture, null).Commands(id, 0, null, None)).Items);
               Assert.Empty(Value<CommandData[]>(await Data(fixture, null).LoadCommands(id, null)));
               AssertUnchanged(fixture, plan);
          }

          [Fact]
          public async Task A_copy_is_not_saved_over_and_saving_it_makes_no_plan()
          {
               var fixture = await FixtureAsync();
               var plan = await AddAsync(fixture, Published("plan"));

               foreach (var name in Everyone)
                    AssertRefused(await Data(fixture, name).SaveFight(new FightData
                    {
                         Id = plan.ToString("N"), Name = "x", Data = "changed", Game = "ffxiv"
                    }), name);
               await Data(fixture, "Alice").RemoveFights(new[] { plan.ToString("N") });

               AssertUnchanged(fixture, plan);
          }

          [Fact]
          public async Task A_copy_has_no_versions()
          {
               var fixture = await FixtureAsync();
               var plan = await AddAsync(fixture, Published("plan"));
               var id = plan.ToString("N");
               PlanVersionsController Versions(string name) => new PlanVersionsController(fixture.NewContext())
               {
                    ControllerContext = Controller(fixture, name).ControllerContext
               };

               Assert.Empty(Value<PlanVersionSummary[]>(await Versions(null).List(id)));
               Assert.IsType<NotFoundResult>(await Versions("Alice").Create(id, new PlanVersionRequest { Name = "v", Data = "{}" }));

               AssertUnchanged(fixture, plan);
          }

          [Theory]
          [InlineData("Alice")]
          [InlineData("Admin")]
          [InlineData("Bob")]
          [InlineData(null)]
          public async Task Who_may_change_a_copy_is_set_by_nobody(string name)
          {
               var fixture = await FixtureAsync();
               var plan = await AddAsync(fixture, Published("plan"));
               var id = plan.ToString("N");
               PlanAccessController Access() => PlanAccessControllerTests.Controller(fixture.NewContext(), fixture.Hub, name);

               AssertRefused(await Access().Set(id, new PlanAccessRequest { EditorsOnly = false }, None), name);
               AssertRefused(await Access().Editors(id, None), name);
               AssertRefused(await Access().AddEditor(id, new PlanEditorRequest { UserName = "Carol" }, None), name);
               AssertRefused(await Access().RemoveEditor(id, new PlanEditorRequest { UserName = name ?? "Carol" }, None), name);
               AssertRefused(await Access().Invites(id, None), name);
               AssertRefused(await Access().CreateInvite(id, None), name);
               AssertRefused(await Access().RemoveInvite(id, id, None), name);
               var accepted = await Access().AcceptInvite(id, new PlanInviteAcceptRequest { Token = "token" }, None);
               Assert.True(name == null ? accepted is UnauthorizedResult : accepted is NotFoundObjectResult);

               AssertUnchanged(fixture, plan);
          }

          [Fact]
          public async Task A_copy_is_not_published_itself()
          {
               var fixture = await FixtureAsync();
               var plan = await AddAsync(fixture, Published("plan"));

               Assert.IsType<ForbidResult>(await Controller(fixture, "Alice").Publish(Request(plan), None));
               Assert.IsType<ForbidResult>(await Controller(fixture, "Alice").Source(plan.ToString("N"), None));

               AssertUnchanged(fixture, plan);
          }
     }
}
