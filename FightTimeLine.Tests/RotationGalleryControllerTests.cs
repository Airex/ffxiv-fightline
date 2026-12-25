using System;
using System.Collections.Generic;
using System.Linq;
using System.Net;
using System.Reflection;
using System.Threading;
using System.Threading.Tasks;
using FightTimeLine.Auth;
using FightTimeLine.Controllers;
using FightTimeLine.DataLayer;
using FightTimeLine.DataModels;
using FightTimeLine.Feedback;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using Xunit;
using Discord = FightTimeLine.Tests.GalleryControllerTests.Discord;

namespace FightTimeLine.Tests
{
     public class RotationGalleryControllerTests
     {
          private static readonly CancellationToken None = CancellationToken.None;
          private static readonly DateTimeOffset Day = new DateTimeOffset(2026, 12, 1, 12, 0, 0, TimeSpan.Zero);

          /// <summary>A rotation as the planner keeps it, with all that a copy leaves out.</summary>
          private const string RotationData =
               "{\"v\":1,\"job\":\"DRK\",\"name\":\"Opener\",\"prepull\":[],\"steps\":[{\"id\":3617}],\"loopStart\":1," +
               "\"settings\":{\"fight\":600,\"gear\":{\"page\":\"sl|x\"},\"lock\":0.5},\"fromPrivateReport\":true,\"later\":{\"at\":\"2026-12-25T10:00:00Z\"}}";

          /// <summary>What a copy of <see cref="RotationData"/> keeps.</summary>
          internal const string KeptData =
               "{\"v\":1,\"job\":\"DRK\",\"name\":\"Opener\",\"prepull\":[],\"steps\":[{\"id\":3617}],\"loopStart\":1," +
               "\"settings\":{\"fight\":600,\"lock\":0.5},\"later\":{\"at\":\"2026-12-25T10:00:00Z\"}}";

          private const string Icon = "Dark%20Knight/Hard_Slash.png";
          internal const string Preview =
               "{\"v\":1,\"before\":[[\"" + Icon + "\",-2.5,0]],\"steps\":[[\"" + Icon + "\",1],[\"Dark%20Knight/Delirium.png\",0]]}";

          internal static RotationGalleryController Controller(FightTimelineDataContext context, string signedInAs,
               ServiceProvider services = null)
          {
               services ??= GalleryControllerTests.Feedback(null, null);
               return new RotationGalleryController(context,
                    services.GetRequiredService<FeedbackSettings>(), services.GetRequiredService<FeedbackSender>(),
                    services.GetRequiredService<FeedbackLimiter>(), NullLogger<RotationGalleryController>.Instance)
               {
                    ControllerContext = GalleryControllerTests.Controller(context, signedInAs).ControllerContext
               };
          }

          private static RotationGalleryController Controller(LogFixture fixture, string signedInAs) =>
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

          internal static PublishedRotationEntity Published(string title, string owner = "Alice", string job = "DRK",
               int likes = 0, int day = 0, bool removed = false, double pps = 400)
          {
               return new PublishedRotationEntity
               {
                    Identifier = Guid.NewGuid(), UserName = owner, Title = title, Job = job, Level = 100,
                    Data = "{\"job\":\"" + job + "\",\"steps\":[]}", Preview = Preview, Pps = pps, Gcd = 250, Opener = 30, Loop = 120,
                    Buffs = true, Likes = likes, CreateDate = Day, ModifiedDate = Day.AddDays(day),
                    RemovedReason = removed ? "the reason" : null, RemovedDate = removed ? Day.AddDays(20) : null
               };
          }

          private static async Task<Guid> AddAsync(LogFixture fixture, PublishedRotationEntity rotation)
          {
               using var context = fixture.NewContext();
               context.PublishedRotations.Add(rotation);
               await context.SaveChangesAsync();
               return rotation.Identifier;
          }

          internal static PublishRotationRequest Request(Action<PublishRotationRequest> change = null)
          {
               var request = new PublishRotationRequest
               {
                    Title = "  Two minutes  ", Description = " with a potion ", Job = "DRK", Level = 100, Data = RotationData,
                    Preview = Preview, Pps = 412.25, Gcd = 246, Opener = 31, Loop = 120, Buffs = true
               };
               change?.Invoke(request);
               return request;
          }

          private static T Value<T>(IActionResult result) => Assert.IsType<T>(Assert.IsType<JsonResult>(result).Value);

          private static async Task<PublishedRotation> PublishAsync(LogFixture fixture, Action<PublishRotationRequest> change = null) =>
               Value<PublishedRotation>(await Controller(fixture, "Alice").Publish(Request(change), None));

          private static async Task<RotationGalleryPage> ListAsync(LogFixture fixture, string signedInAs = null, string list = null,
               string job = null, string q = null, string sort = null, int page = 0) =>
               Value<RotationGalleryPage>(await Controller(fixture, signedInAs).List(list, job, q, sort, page, None));

          private static string[] Titles(RotationGalleryPage page) => page.Items.Select(it => it.Title).ToArray();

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

          private static Task<IActionResult> LikeAsync(LogFixture fixture, Guid rotation, string name, bool on = true) =>
               Controller(fixture, name).Like(rotation.ToString("N"), new GalleryMarkRequest { On = on }, None);

          private static Task<IActionResult> BookmarkAsync(LogFixture fixture, Guid rotation, string name, bool on = true) =>
               Controller(fixture, name).Bookmark(rotation.ToString("N"), new GalleryMarkRequest { On = on }, None);

          private static Task<IActionResult> UnpublishAsync(LogFixture fixture, Guid rotation, string name, string reason = null) =>
               Controller(fixture, name).Unpublish(rotation.ToString("N"),
                    reason == null ? null : new GalleryReasonRequest { Reason = reason }, None);

          // ---------------------------------------------------------------- the api

          [Fact]
          public void Reading_and_complaining_need_no_sign_in_and_the_rest_does()
          {
               Assert.NotEmpty(typeof(RotationGalleryController).GetCustomAttributes(typeof(AuthorizeAttribute), false));
               var open = typeof(RotationGalleryController)
                    .GetMethods(BindingFlags.Public | BindingFlags.Instance | BindingFlags.DeclaredOnly)
                    .Where(it => it.GetCustomAttributes(typeof(AllowAnonymousAttribute), false).Any())
                    .Select(it => it.Name);
               Assert.Equal(new[] { "Complain", "Get", "Jobs", "List" }, open.OrderBy(it => it, StringComparer.Ordinal));
          }

          [Theory]
          [InlineData(nameof(RotationGalleryController.List), "GET", "list")]
          [InlineData(nameof(RotationGalleryController.Jobs), "GET", "jobs")]
          [InlineData(nameof(RotationGalleryController.Get), "GET", "item/{id}")]
          [InlineData(nameof(RotationGalleryController.Publish), "POST", "publish")]
          [InlineData(nameof(RotationGalleryController.Unpublish), "POST", "item/{id}/unpublish")]
          [InlineData(nameof(RotationGalleryController.Like), "POST", "item/{id}/like")]
          [InlineData(nameof(RotationGalleryController.Bookmark), "POST", "item/{id}/bookmark")]
          [InlineData(nameof(RotationGalleryController.Seen), "POST", "item/{id}/seen")]
          [InlineData(nameof(RotationGalleryController.Complain), "POST", "item/{id}/report")]
          public void Each_call_has_its_address(string action, string method, string template)
          {
               Assert.Equal("api/rotations", typeof(RotationGalleryController).GetCustomAttribute<RouteAttribute>().Template);
               var route = typeof(RotationGalleryController).GetMethod(action)
                    .GetCustomAttributes<Microsoft.AspNetCore.Mvc.Routing.HttpMethodAttribute>().Single();
               Assert.Equal(template, route.Template);
               Assert.Equal(new[] { method }, route.HttpMethods);
          }

          [Fact]
          public async Task A_rotation_is_told_with_the_names_the_page_reads()
          {
               var fixture = await FixtureAsync();
               var rotation = await PublishAsync(fixture);

               var json = JObject.Parse(JsonConvert.SerializeObject(rotation));

               Assert.Equal(new[]
                    {
                         "id", "title", "description", "owner", "job", "level", "preview", "pps", "gcd", "opener", "loop", "buffs",
                         "likes", "liked", "bookmarked", "updatedSince", "published", "modified", "mine", "canRemove", "removed"
                    },
                    json.Properties().Select(it => it.Name));
               Assert.Equal(JTokenType.Null, json["removed"].Type);
               var request = JObject.Parse(JsonConvert.SerializeObject(new PublishRotationRequest()));
               Assert.Equal(new[]
                    {
                         "id", "title", "description", "job", "level", "data", "preview", "pps", "gcd", "opener", "loop", "buffs"
                    },
                    request.Properties().Select(it => it.Name));
               Assert.Equal(new[] { "rotation", "data" },
                    JObject.Parse(JsonConvert.SerializeObject(new PublishedRotationCopy())).Properties().Select(it => it.Name));
               Assert.Equal(new[] { "items", "total", "page", "pageSize" },
                    JObject.Parse(JsonConvert.SerializeObject(new RotationGalleryPage())).Properties().Select(it => it.Name));
               Assert.Equal(new[] { "job", "count" },
                    JObject.Parse(JsonConvert.SerializeObject(new RotationGalleryJob())).Properties().Select(it => it.Name));
          }

          // ---------------------------------------------------------------- publish

          [Fact]
          public async Task An_account_publishes_a_rotation_under_a_new_id()
          {
               var fixture = await FixtureAsync();

               var rotation = await PublishAsync(fixture);
               var other = await PublishAsync(fixture);

               Assert.Equal(32, rotation.Id.Length);
               Assert.NotEqual(rotation.Id, other.Id);
               Assert.Equal(("Two minutes", "with a potion", "Alice"), (rotation.Title, rotation.Description, rotation.Owner));
               Assert.Equal(("DRK", 100, 412.25, 246, 31, 120, true),
                    (rotation.Job, rotation.Level, rotation.Pps, rotation.Gcd, rotation.Opener, rotation.Loop, rotation.Buffs));
               Assert.Equal(Preview, rotation.Preview);
               Assert.Equal(0, rotation.Likes);
               Assert.True(rotation.Mine && rotation.CanRemove);
               Assert.Null(rotation.Removed);
               Assert.Equal(rotation.Published, rotation.Modified);
               Assert.Equal(new[] { "Alice", "Alice" }, Stored(fixture, context => context.PublishedRotations.Select(it => it.UserName).ToArray()));
          }

          [Theory]
          [InlineData(null)]
          // the token of an account that was deleted
          [InlineData("Gone")]
          public async Task Nobody_publishes_without_an_account(string signedInAs)
          {
               var fixture = await FixtureAsync();

               Assert.IsType<UnauthorizedResult>(await Controller(fixture, signedInAs).Publish(Request(), None));

               Assert.Equal(0, Stored(fixture, context => context.PublishedRotations.Count()));
          }

          [Fact]
          public async Task The_copy_holds_no_link_of_a_gear_set_and_keeps_what_the_server_does_not_know()
          {
               var fixture = await FixtureAsync();

               await PublishAsync(fixture);

               Assert.Equal(KeptData, Stored(fixture, context => context.PublishedRotations.Single().Data));
          }

          [Theory]
          [InlineData("{\"job\":\"DRK\",\"steps\":[]}")]
          [InlineData("{\"job\":\"DRK\",\"steps\":[],\"settings\":null}")]
          [InlineData("{\"job\":\"DRK\",\"steps\":[],\"settings\":[{\"gear\":1}]}")]
          [InlineData("{\"job\":\"DRK\",\"steps\":[1,null],\"gear\":7}")]
          public void A_rotation_of_a_shape_the_server_does_not_know_is_kept_as_it_is(string data)
          {
               Assert.Equal(data, PublishedRotationRules.WithoutLinks(data, "DRK"));
          }

          [Fact]
          public async Task The_preview_is_kept_without_what_does_not_belong_to_it()
          {
               var fixture = await FixtureAsync();

               var rotation = await PublishAsync(fixture, it => it.Preview =
                    "{ \"html\": \"<b>\", \"v\": 1, \"steps\": [ [\"" + Icon + "\", 1] ], \"before\": [], \"more\": { \"steps\": 1 } }");

               Assert.Equal("{\"v\":1,\"before\":[],\"steps\":[[\"" + Icon + "\",1]]}", rotation.Preview);
               Assert.Equal(rotation.Preview, Stored(fixture, context => context.PublishedRotations.Single().Preview));
          }

          private static string Steps(params string[] steps) => "{\"v\":1,\"before\":[],\"steps\":[" + string.Join(",", steps) + "]}";

          private static string Before(params string[] before) =>
               "{\"v\":1,\"before\":[" + string.Join(",", before) + "],\"steps\":[[\"a.png\",1]]}";

          public static IEnumerable<object[]> BadRotations()
          {
               object[] Case(string error, string what, Action<PublishRotationRequest> change) => new object[] { error, what, change };
               object[] BadPreview(string what, string preview) => Case("preview", what, it => it.Preview = preview);
               object[] BadIcon(string icon) => BadPreview("the icon " + icon, Steps("[" + JsonConvert.ToString(icon) + ",1]"));

               yield return Case("title", "no title", it => it.Title = null);
               yield return Case("title", "a blank title", it => it.Title = "  ");
               yield return Case("title", "81 characters", it => it.Title = new string('t', 81));
               yield return Case("description", "501 characters", it => it.Description = new string('d', 501));
               yield return Case("job", "no job", it => it.Job = null);
               yield return Case("job", "small letters", it => it.Job = "drk");
               yield return Case("job", "two letters", it => it.Job = "DR");
               yield return Case("job", "four letters", it => it.Job = "DRKK");
               yield return Case("job", "a line break", it => it.Job = "DRK\n");
               yield return Case("job", "letters of another alphabet", it => it.Job = "\u0414\u0420\u041A");
               yield return Case("data", "level 0", it => it.Level = 0);
               yield return Case("data", "level 101", it => it.Level = 101);
               yield return Case("data", "a negative potency", it => it.Pps = -0.1);
               yield return Case("data", "a potency over a million", it => it.Pps = 1000000.5);
               yield return Case("data", "a potency that is no number", it => it.Pps = double.NaN);
               yield return Case("data", "a potency without an end", it => it.Pps = double.PositiveInfinity);
               yield return Case("data", "a GCD of 0.99", it => it.Gcd = 99);
               yield return Case("data", "a GCD of 5.01", it => it.Gcd = 501);
               yield return Case("data", "a negative opener", it => it.Opener = -1);
               yield return Case("data", "a long opener", it => it.Opener = 1801);
               yield return Case("data", "a negative loop", it => it.Loop = -1);
               yield return Case("data", "a long loop", it => it.Loop = 1801);
               yield return Case("data", "no rotation", it => it.Data = null);
               yield return Case("data", "an array", it => it.Data = "[]");
               yield return Case("data", "no JSON", it => it.Data = "{\"job\":\"DRK\",\"steps\":[");
               yield return Case("data", "more after the object", it => it.Data = "{\"job\":\"DRK\",\"steps\":[]} {}");
               yield return Case("data", "another job in it", it => it.Data = "{\"job\":\"WAR\",\"steps\":[]}");
               yield return Case("data", "no job in it", it => it.Data = "{\"steps\":[]}");
               yield return Case("data", "a job that is no text", it => it.Data = "{\"job\":[\"DRK\"],\"steps\":[]}");
               yield return Case("data", "no steps", it => it.Data = "{\"job\":\"DRK\"}");
               yield return Case("data", "steps that are no list", it => it.Data = "{\"job\":\"DRK\",\"steps\":{}}");

               yield return BadPreview("no preview", null);
               yield return BadPreview("no JSON", "steps");
               yield return BadPreview("an array", "[]");
               yield return BadPreview("more after the object", Steps("[\"a.png\",1]") + "{}");
               yield return BadPreview("version 2", "{\"v\":2,\"before\":[],\"steps\":[[\"a.png\",1]]}");
               yield return BadPreview("no version", "{\"before\":[],\"steps\":[[\"a.png\",1]]}");
               yield return BadPreview("a version that is a text", "{\"v\":\"1\",\"before\":[],\"steps\":[[\"a.png\",1]]}");
               yield return BadPreview("no list before the pull", "{\"v\":1,\"steps\":[[\"a.png\",1]]}");
               yield return BadPreview("no steps", "{\"v\":1,\"before\":[]}");
               yield return BadPreview("0 steps", Steps());
               yield return BadPreview("91 steps", Steps(Enumerable.Repeat("[\"a.png\",1]", 91).ToArray()));
               yield return BadPreview("21 before the pull", Before(Enumerable.Repeat("[\"a.png\",-1,1]", 21).ToArray()));
               yield return BadPreview("more than 16000 characters", Steps("[\"a.png\",1]") + new string(' ', 16000));
               yield return BadPreview("a step that is no list", Steps("\"a.png\""));
               yield return BadPreview("a step without a kind", Steps("[\"a.png\"]"));
               yield return BadPreview("a step with more", Steps("[\"a.png\",1,1]"));
               yield return BadPreview("a kind of 2", Steps("[\"a.png\",2]"));
               yield return BadPreview("a kind of -1", Steps("[\"a.png\",-1]"));
               yield return BadPreview("a kind that is no whole number", Steps("[\"a.png\",1.0]"));
               yield return BadPreview("a kind that is a truth", Steps("[\"a.png\",true]"));
               yield return BadPreview("a kind no int holds", Steps("[\"a.png\",99999999999999999999999]"));
               yield return BadPreview("an icon that is a number", Steps("[1,1]"));
               yield return BadPreview("an icon that is null", Steps("[null,1]"));
               yield return BadPreview("1 second after the pull", Before("[\"a.png\",1,1]"));
               yield return BadPreview("31 seconds before the pull", Before("[\"a.png\",-31,1]"));
               yield return BadPreview("a time that is a text", Before("[\"a.png\",\"-1\",1]"));
               yield return BadPreview("a time that is no number", Before("[\"a.png\",NaN,1]"));
               yield return BadPreview("a kind of 2 before the pull", Before("[\"a.png\",-1,2]"));
               yield return BadPreview("no time before the pull", Before("[\"a.png\",1]"));
               yield return BadPreview("a bad icon before the pull", Before("[\"../a.png\",-1,1]"));

               yield return BadIcon("");
               yield return BadIcon("../a.png");
               yield return BadIcon("a/../b.png");
               yield return BadIcon("a..png");
               yield return BadIcon("%2E%2E/a.png");
               yield return BadIcon("%2e/a.png");
               yield return BadIcon("a%2fb.png");
               yield return BadIcon("a%2Fb.png");
               yield return BadIcon("a%5Cb.png");
               yield return BadIcon("a%5cb.png");
               yield return BadIcon("/a.png");
               yield return BadIcon("//example.org/a.png");
               yield return BadIcon("a//b.png");
               yield return BadIcon("http://example.org/a.png");
               yield return BadIcon("a\\b.png");
               yield return BadIcon("a.svg");
               yield return BadIcon("a.PNG");
               yield return BadIcon("a.png?x");
               yield return BadIcon("a.png#x");
               yield return BadIcon("a.png\n");
               yield return BadIcon("a b.png");
               yield return BadIcon("a\".png");
               yield return BadIcon("a<b.png");
               yield return BadIcon(".png");
               yield return BadIcon(new string('a', 157) + ".png");
          }

          [Theory]
          [MemberData(nameof(BadRotations))]
          public async Task What_cannot_be_a_rotation_is_refused(string error, string what, Action<PublishRotationRequest> change)
          {
               var fixture = await FixtureAsync();

               var result = await Controller(fixture, "Alice").Publish(Request(change), None);

               Assert.True(result is BadRequestObjectResult, what);
               Assert.Equal(error, ErrorOf(result));
               Assert.Equal(0, Stored(fixture, context => context.PublishedRotations.Count()));
          }

          [Fact]
          public async Task A_request_that_is_none_is_refused()
          {
               var fixture = await FixtureAsync();

               Assert.Equal("data", ErrorOf(await Controller(fixture, "Alice").Publish(null, None)));
          }

          [Fact]
          public async Task The_limits_themselves_are_taken_and_an_empty_description_is_none()
          {
               var fixture = await FixtureAsync();
               var icon = "A-z0/9_!~*'()." + new string('a', 142) + ".png";
               var before = Enumerable.Repeat("[\"" + "a.png" + "\",-30,1]", 19).Append("[\"a.png\",0,0]");
               var steps = Enumerable.Repeat("[\"a.png\",1]", 89).Append("[\"" + icon + "\",0]");
               Assert.Equal(160, icon.Length);

               var least = await PublishAsync(fixture, request =>
               {
                    request.Description = "  ";
                    request.Level = 1;
                    request.Pps = 0;
                    request.Gcd = 100;
                    request.Opener = 0;
                    request.Loop = 0;
                    request.Buffs = false;
               });
               var most = await PublishAsync(fixture, request =>
               {
                    request.Title = new string('t', 80);
                    request.Description = new string('d', 500);
                    request.Pps = 1000000;
                    request.Gcd = 500;
                    request.Opener = 1800;
                    request.Loop = 1800;
                    request.Preview = "{\"v\":1,\"before\":[" + string.Join(",", before) + "],\"steps\":[" + string.Join(",", steps) + "]}";
               });

               Assert.Null(least.Description);
               Assert.False(least.Buffs);
               Assert.Equal(500, most.Description.Length);
               var preview = JObject.Parse(most.Preview);
               Assert.Equal((20, 90), (preview["before"].Count(), preview["steps"].Count()));
          }

          [Fact]
          public async Task A_rotation_over_512_KB_is_refused()
          {
               var fixture = await FixtureAsync();
               const string start = "{\"job\":\"DRK\",\"steps\":[],\"a\":\"";
               // two bytes each in UTF-8: it is the bytes that are counted
               string Sized(int bytes) => start + new string('\u00e9', (bytes - start.Length - 2) / 2) +
                    new string('x', (bytes - start.Length - 2) % 2) + "\"}";

               var over = await Controller(fixture, "Alice").Publish(Request(it => it.Data = Sized(512 * 1024 + 1)), None);
               var at = await Controller(fixture, "Alice").Publish(Request(it => it.Data = Sized(512 * 1024)), None);

               Assert.Equal(413, StatusOf(over));
               Assert.IsType<JsonResult>(at);
               Assert.NotEmpty(typeof(RotationGalleryController).GetMethod(nameof(RotationGalleryController.Publish))
                    .GetCustomAttributes(typeof(RequestSizeLimitAttribute), false));
               Assert.Equal(2 * 1024 * 1024, PublishedRotationRules.MaxRequestBytes);
          }

          [Fact]
          public async Task Replacing_a_rotation_keeps_its_id_likes_bookmarks_and_first_date()
          {
               var fixture = await FixtureAsync();
               var first = await PublishAsync(fixture);
               var id = Guid.Parse(first.Id);
               await LikeAsync(fixture, id, "Bob");
               await BookmarkAsync(fixture, id, "Bob");
               async Task<PublishedRotation> ForBob() => (await ListAsync(fixture, "Bob")).Items.Single();
               Assert.False((await ForBob()).UpdatedSince);

               var second = await PublishAsync(fixture, request =>
               {
                    request.Id = first.Id;
                    request.Title = "Three minutes";
                    request.Description = null;
                    request.Level = 90;
                    request.Data = "{\"job\":\"DRK\",\"steps\":[1]}";
                    request.Preview = Steps("[\"a.png\",0]");
                    request.Pps = 1;
                    request.Gcd = 240;
                    request.Opener = 2;
                    request.Loop = 3;
                    request.Buffs = false;
               });

               Assert.Equal(first.Id, second.Id);
               Assert.Equal(first.Published, second.Published);
               Assert.True(second.Modified > first.Modified);
               Assert.Equal(("Three minutes", null, "DRK", 90), (second.Title, second.Description, second.Job, second.Level));
               Assert.Equal((1d, 240, 2, 3, false, 1),
                    (second.Pps, second.Gcd, second.Opener, second.Loop, second.Buffs, second.Likes));
               Assert.Equal(Steps("[\"a.png\",0]"), second.Preview);
               using (var context = fixture.NewContext())
               {
                    Assert.Equal("{\"job\":\"DRK\",\"steps\":[1]}", context.PublishedRotations.Single().Data);
                    Assert.Equal((1, 1), (context.RotationLikes.Count(), context.RotationBookmarks.Count()));
               }

               Assert.True((await ForBob()).UpdatedSince);
               // sent again, it is the bookmark there is: that is not opening the rotation
               await BookmarkAsync(fixture, id, "Bob");
               Assert.True((await ForBob()).UpdatedSince);
               Assert.IsType<NoContentResult>(await Controller(fixture, "Bob").Seen(first.Id, None));
               Assert.False((await ForBob()).UpdatedSince);
          }

          [Fact]
          public async Task Only_a_rotation_of_ones_own_that_is_there_is_replaced_and_by_one_of_its_job()
          {
               var fixture = await FixtureAsync();
               var bobs = await AddAsync(fixture, Published("bob's", "Bob"));
               var removed = await AddAsync(fixture, Published("removed", removed: true));
               var warrior = await AddAsync(fixture, Published("warrior", job: "WAR"));
               Task<IActionResult> Replace(string id, string name = "Alice") =>
                    Controller(fixture, name).Publish(Request(it => it.Id = id), None);

               Assert.IsType<ForbidResult>(await Replace(bobs.ToString("N")));
               // nor does an administrator
               Assert.IsType<ForbidResult>(await Replace(bobs.ToString("N"), "Admin"));
               Assert.IsType<NotFoundResult>(await Replace(Guid.NewGuid().ToString("N")));
               Assert.IsType<NotFoundResult>(await Replace("no id"));
               // it is not a new one either
               Assert.IsType<NotFoundResult>(await Replace(""));
               var ofRemoved = await Replace(removed.ToString("N"));
               Assert.IsType<ConflictObjectResult>(ofRemoved);
               Assert.Equal("removed", ErrorOf(ofRemoved));
               var ofAnotherJob = await Replace(warrior.ToString("N"));
               Assert.IsType<BadRequestObjectResult>(ofAnotherJob);
               Assert.Equal("job", ErrorOf(ofAnotherJob));

               Assert.Equal(new[] { "bob's", "removed", "warrior" },
                    Stored(fixture, context => context.PublishedRotations.Select(it => it.Title).OrderBy(it => it).ToArray()));
          }

          [Fact]
          public async Task An_account_publishes_50_rotations_and_still_replaces_them()
          {
               var fixture = await FixtureAsync();
               var first = await PublishAsync(fixture);
               using (var context = fixture.NewContext())
               {
                    // one a moderator removed counts, those of others do not
                    context.PublishedRotations.Add(Published("removed", removed: true));
                    context.PublishedRotations.AddRange(Enumerable.Range(0, 47).Select(i => Published("rotation " + i)));
                    context.PublishedRotations.Add(Published("bob's", "Bob"));
                    await context.SaveChangesAsync();
               }

               await PublishAsync(fixture);
               var over = await Controller(fixture, "Alice").Publish(Request(), None);
               var update = await Controller(fixture, "Alice").Publish(Request(it => it.Id = first.Id), None);

               Assert.IsType<ConflictObjectResult>(over);
               Assert.Equal("limit", ErrorOf(over));
               Assert.IsType<JsonResult>(update);
          }

          [Fact]
          public async Task A_like_that_comes_while_the_rotation_is_replaced_is_kept()
          {
               var fixture = await FixtureAsync();
               var first = await PublishAsync(fixture);

               using var context = fixture.NewContext(async () => await LikeAsync(fixture, Guid.Parse(first.Id), "Bob"));
               var replaced = Value<PublishedRotation>(await Controller(context, "Alice").Publish(Request(it =>
               {
                    it.Id = first.Id;
                    it.Title = "new";
               }), None));

               Assert.Equal((1, "new"), (replaced.Likes, replaced.Title));
          }

          // ---------------------------------------------------------------- the lists

          [Fact]
          public async Task Everyone_lists_the_published_rotations_the_most_liked_first()
          {
               var fixture = await FixtureAsync();
               // the numbers their browsers sent say nothing of the order
               await AddAsync(fixture, Published("old", likes: 1, day: 1, pps: 900));
               await AddAsync(fixture, Published("liked", likes: 5, day: 0, pps: 100));
               await AddAsync(fixture, Published("newer", likes: 1, day: 2, pps: 200));
               await AddAsync(fixture, Published("removed", likes: 9, removed: true));

               var page = await ListAsync(fixture);

               Assert.Equal(new[] { "liked", "newer", "old" }, Titles(page));
               Assert.Equal((3, 0, 24), (page.Total, page.Page, page.PageSize));
               Assert.All(page.Items, it => Assert.False(it.Liked || it.Bookmarked || it.UpdatedSince || it.Mine || it.CanRemove));
               Assert.All(page.Items, it => Assert.Equal(Preview, it.Preview));
               Assert.Equal(new[] { "newer", "old", "liked" }, Titles(await ListAsync(fixture, sort: "new")));
          }

          [Fact]
          public async Task Of_rotations_that_are_even_the_last_published_is_first()
          {
               var fixture = await FixtureAsync();
               await AddAsync(fixture, Published("first"));
               await AddAsync(fixture, Published("second"));

               Assert.Equal(new[] { "second", "first" }, Titles(await ListAsync(fixture)));
               Assert.Equal(new[] { "second", "first" }, Titles(await ListAsync(fixture, sort: "new")));
          }

          [Fact]
          public async Task A_list_comes_in_pages_of_24()
          {
               var fixture = await FixtureAsync();
               for (var i = 0; i < 30; i++)
                    await AddAsync(fixture, Published("rotation " + i, day: i));

               var first = await ListAsync(fixture, sort: "new");
               var second = await ListAsync(fixture, sort: "new", page: 1);

               Assert.Equal(24, first.Items.Length);
               Assert.Equal(6, second.Items.Length);
               Assert.Equal((30, 1), (second.Total, second.Page));
               Assert.Equal(Enumerable.Range(0, 30).Reverse().Select(i => "rotation " + i), Titles(first).Concat(Titles(second)));
               Assert.Empty((await ListAsync(fixture, page: int.MaxValue)).Items);
               Assert.Equal(0, (await ListAsync(fixture, page: -1)).Page);
          }

          // The escape character itself is in SchemaMigratorTests, on MySQL: the in-memory LIKE drops it.
          [Fact]
          public async Task A_list_is_filtered_by_job_and_searched_by_title_and_owner()
          {
               var fixture = await FixtureAsync();
               await AddAsync(fixture, Published("100% uptime", likes: 5));
               await AddAsync(fixture, Published("100 percent", likes: 4, job: "WAR"));
               await AddAsync(fixture, Published("snake_case", likes: 3));
               await AddAsync(fixture, Published("really yes", "Bob", likes: 2, job: "WAR"));

               Assert.Equal(new[] { "100% uptime", "snake_case" }, Titles(await ListAsync(fixture, job: "DRK")));
               Assert.Equal(new[] { "100 percent" }, Titles(await ListAsync(fixture, job: "WAR", q: "100")));
               Assert.Empty((await ListAsync(fixture, job: "SGE")).Items);
               Assert.Empty((await ListAsync(fixture, job: "%")).Items);
               Assert.Equal(4, (await ListAsync(fixture, job: "")).Total);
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
                    foreach (var rotation in new[] { bobs, bobsRemoved })
                         context.RotationBookmarks.Add(new RotationBookmarkEntity { Rotation = rotation, UserName = "Alice", CreateDate = Day, SeenDate = Day });
                    context.RotationBookmarks.Add(new RotationBookmarkEntity { Rotation = bobs, UserName = "Carol", CreateDate = Day, SeenDate = Day });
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
                    Assert.IsType<UnauthorizedResult>(await Controller(fixture, null).List(list, null, null, null, 0, None));
          }

          [Fact]
          public async Task The_jobs_with_published_rotations_are_counted_the_most_first()
          {
               var fixture = await FixtureAsync();
               foreach (var job in new[] { "WAR", "DRK", "SGE", "SGE" })
                    await AddAsync(fixture, Published("a", job: job));
               await AddAsync(fixture, Published("b", job: "WAR", removed: true));
               await AddAsync(fixture, Published("c", job: "PLD", removed: true));

               var jobs = Value<RotationGalleryJob[]>(await Controller(fixture, null).Jobs(None));

               Assert.Equal(new[] { ("SGE", 2), ("DRK", 1), ("WAR", 1) }, jobs.Select(it => (it.Job, it.Count)));
          }

          // ---------------------------------------------------------------- one rotation

          [Fact]
          public async Task One_rotation_is_opened_by_everyone()
          {
               var fixture = await FixtureAsync();
               var published = await PublishAsync(fixture);

               var copy = Value<PublishedRotationCopy>(await Controller(fixture, null).Get(published.Id, None));

               Assert.Equal(KeptData, copy.Data);
               Assert.Equal((published.Id, "Two minutes", "Alice", false),
                    (copy.Rotation.Id, copy.Rotation.Title, copy.Rotation.Owner, copy.Rotation.Mine));
               Assert.IsType<NotFoundResult>(await Controller(fixture, null).Get(Guid.NewGuid().ToString("N"), None));
               Assert.IsType<NotFoundResult>(await Controller(fixture, null).Get("no id", None));
          }

          [Fact]
          public async Task A_removed_rotation_opens_only_for_its_owner_and_administrators()
          {
               var fixture = await FixtureAsync();
               var id = (await AddAsync(fixture, Published("rotation", removed: true))).ToString("N");

               foreach (var name in new[] { "Alice", "Admin" })
                    Assert.Equal("the reason", Value<PublishedRotationCopy>(await Controller(fixture, name).Get(id, None)).Rotation.Removed.Reason);
               foreach (var name in new[] { "Bob", null })
                    Assert.IsType<NotFoundResult>(await Controller(fixture, name).Get(id, None));
          }

          [Fact]
          public async Task A_published_rotation_is_no_plan()
          {
               var fixture = await FixtureAsync();
               var rotation = await AddAsync(fixture, Published("rotation"));

               Assert.False((await new PlanAccess(fixture.NewContext()).ForAsync(rotation, "Alice", None)).Exists);
               Assert.Null(await GalleryController.OpenAsync(fixture.NewContext(), rotation, "Alice", None));
          }

          // ---------------------------------------------------------------- likes and bookmarks

          [Fact]
          public async Task Liking_twice_counts_once_and_so_does_taking_it_back()
          {
               var fixture = await FixtureAsync();
               var rotation = await AddAsync(fixture, Published("rotation"));

               async Task<(int, bool)> Send(string name, bool on)
               {
                    var likes = Value<GalleryLikes>(await LikeAsync(fixture, rotation, name, on));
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
               Assert.Equal(new[] { "Carol" }, Stored(fixture, context => context.RotationLikes.Select(it => it.UserName).ToArray()));
               var stored = Stored(fixture, context => context.PublishedRotations.Single());
               // only the count was written
               Assert.Equal((1, "rotation", Day), (stored.Likes, stored.Title, stored.ModifiedDate));
          }

          [Fact]
          public async Task A_like_that_comes_while_another_is_taken_back_is_counted()
          {
               var fixture = await FixtureAsync();
               var rotation = await AddAsync(fixture, Published("rotation"));
               await LikeAsync(fixture, rotation, "Bob");

               using var context = fixture.NewContext(async () => await LikeAsync(fixture, rotation, "Carol"));
               var answer = Value<GalleryLikes>(await Controller(context, "Bob")
                    .Like(rotation.ToString("N"), new GalleryMarkRequest(), None));

               Assert.Equal((1, false), (answer.Likes, answer.Liked));
               Assert.Equal("Carol", Stored(fixture, it => it.RotationLikes.Single().UserName));
          }

          [Fact]
          public async Task Nobody_likes_a_rotation_of_their_own_or_one_that_is_not_there()
          {
               var fixture = await FixtureAsync();
               var rotation = await AddAsync(fixture, Published("rotation"));
               var removed = await AddAsync(fixture, Published("removed", removed: true));

               var own = await LikeAsync(fixture, rotation, "Alice");

               Assert.IsType<BadRequestObjectResult>(own);
               Assert.Equal("own", ErrorOf(own));
               Assert.IsType<NotFoundResult>(await LikeAsync(fixture, removed, "Bob"));
               Assert.IsType<NotFoundResult>(await LikeAsync(fixture, Guid.NewGuid(), "Bob"));
               Assert.IsType<UnauthorizedResult>(await LikeAsync(fixture, rotation, null));
               // the token of an account that was deleted
               Assert.IsType<UnauthorizedResult>(await LikeAsync(fixture, rotation, "Gone"));
               Assert.IsType<UnauthorizedResult>(await BookmarkAsync(fixture, rotation, "Gone"));
               Assert.Equal(0, Stored(fixture, context => context.RotationLikes.Count() + context.RotationBookmarks.Count()));
          }

          [Fact]
          public async Task A_bookmark_is_set_once_and_taken_back()
          {
               var fixture = await FixtureAsync();
               var rotation = await AddAsync(fixture, Published("rotation"));

               for (var i = 0; i < 2; i++)
                    Assert.True(Value<GalleryBookmark>(await BookmarkAsync(fixture, rotation, "Bob")).Bookmarked);
               Assert.Equal(1, Stored(fixture, context => context.RotationBookmarks.Count()));
               Assert.True((await ListAsync(fixture, "Bob")).Items.Single().Bookmarked);
               Assert.False((await ListAsync(fixture, "Carol")).Items.Single().Bookmarked);

               for (var i = 0; i < 2; i++)
                    Assert.False(Value<GalleryBookmark>(await BookmarkAsync(fixture, rotation, "Bob", on: false)).Bookmarked);
               Assert.Equal(0, Stored(fixture, context => context.RotationBookmarks.Count()));
          }

          [Fact]
          public async Task A_removed_rotation_is_not_bookmarked_but_a_bookmark_on_it_is_taken_back()
          {
               var fixture = await FixtureAsync();
               var rotation = await AddAsync(fixture, Published("rotation"));
               await BookmarkAsync(fixture, rotation, "Bob");
               await UnpublishAsync(fixture, rotation, "Admin", "reason");

               Assert.IsType<NotFoundResult>(await BookmarkAsync(fixture, rotation, "Carol"));
               Assert.IsType<JsonResult>(await BookmarkAsync(fixture, rotation, "Bob", on: false));
               Assert.IsType<NotFoundResult>(await BookmarkAsync(fixture, Guid.NewGuid(), "Bob"));
               Assert.IsType<UnauthorizedResult>(await BookmarkAsync(fixture, rotation, null));
               Assert.Equal(0, Stored(fixture, context => context.RotationBookmarks.Count()));
          }

          [Fact]
          public async Task Opening_a_rotation_that_is_not_bookmarked_stores_nothing()
          {
               var fixture = await FixtureAsync();
               var rotation = await AddAsync(fixture, Published("rotation"));

               Assert.IsType<NoContentResult>(await Controller(fixture, "Bob").Seen(rotation.ToString("N"), None));
               Assert.IsType<NoContentResult>(await Controller(fixture, "Bob").Seen(Guid.NewGuid().ToString("N"), None));
               Assert.IsType<UnauthorizedResult>(await Controller(fixture, null).Seen(rotation.ToString("N"), None));
               Assert.Equal(0, Stored(fixture, context => context.RotationBookmarks.Count()));
          }

          // ---------------------------------------------------------------- unpublish

          [Theory]
          [InlineData(false)]
          [InlineData(true)]
          public async Task Its_owner_deletes_the_copy_with_its_likes_and_bookmarks(bool removed)
          {
               var fixture = await FixtureAsync();
               var rotation = await AddAsync(fixture, Published("rotation"));
               var other = await AddAsync(fixture, Published("other"));
               foreach (var id in new[] { rotation, other })
               {
                    await LikeAsync(fixture, id, "Bob");
                    await BookmarkAsync(fixture, id, "Bob");
               }
               if (removed)
                    await UnpublishAsync(fixture, rotation, "Admin", "reason");

               Assert.IsType<NoContentResult>(await UnpublishAsync(fixture, rotation, "Alice"));

               using var context = fixture.NewContext();
               Assert.Equal(other, context.PublishedRotations.Single().Identifier);
               Assert.Equal(other, context.RotationLikes.Single().Rotation);
               Assert.Equal(other, context.RotationBookmarks.Single().Rotation);
          }

          [Fact]
          public async Task An_administrator_removes_a_rotation_with_a_reason_and_its_owner_reads_it()
          {
               var fixture = await FixtureAsync();
               var rotation = await AddAsync(fixture, Published("rotation"));

               foreach (var reason in new[] { null, "", "  ", new string('r', 501) })
               {
                    var refused = await UnpublishAsync(fixture, rotation, "Admin", reason);
                    Assert.IsType<BadRequestObjectResult>(refused);
                    Assert.Equal("reason", ErrorOf(refused));
               }
               Assert.Null(Stored(fixture, context => context.PublishedRotations.Single().RemovedDate));

               Assert.IsType<NoContentResult>(await UnpublishAsync(fixture, rotation, "Admin", "  someone's name in the title  "));

               var mine = (await ListAsync(fixture, "Alice", list: "mine")).Items.Single();
               Assert.Equal("someone's name in the title", mine.Removed.Reason);
               Assert.Equal("rotation", mine.Title);
               Assert.Empty((await ListAsync(fixture)).Items);
          }

          [Fact]
          public async Task An_administrator_deletes_a_rotation_of_their_own_without_a_reason()
          {
               var fixture = await FixtureAsync();
               var rotation = await AddAsync(fixture, Published("rotation", "Admin"));

               Assert.IsType<NoContentResult>(await UnpublishAsync(fixture, rotation, "Admin"));

               Assert.Equal(0, Stored(fixture, context => context.PublishedRotations.Count()));
          }

          [Fact]
          public async Task Nobody_else_unpublishes_a_rotation()
          {
               var fixture = await FixtureAsync();
               var rotation = await AddAsync(fixture, Published("rotation"));

               Assert.IsType<ForbidResult>(await UnpublishAsync(fixture, rotation, "Bob", "reason"));
               Assert.IsType<UnauthorizedResult>(await UnpublishAsync(fixture, rotation, null, "reason"));
               Assert.IsType<NotFoundResult>(await UnpublishAsync(fixture, Guid.NewGuid(), "Alice"));

               Assert.Null(Stored(fixture, context => context.PublishedRotations.Single().RemovedDate));
          }

          // ---------------------------------------------------------------- complaints

          private static Task<IActionResult> ComplainAsync(LogFixture fixture, ServiceProvider services, Guid rotation,
               string reason = "It has a name in the title", string signedInAs = null) =>
               Controller(fixture.NewContext(), signedInAs, services)
                    .Complain(rotation.ToString("N"), new GalleryReasonRequest { Reason = reason }, None);

          [Theory]
          [InlineData("Bob", "the account Bob")]
          [InlineData(null, "a visitor")]
          public async Task A_complaint_goes_to_the_channel_with_the_rotation_the_reason_and_who_sent_it(string signedInAs, string sender)
          {
               var fixture = await FixtureAsync();
               var rotation = await AddAsync(fixture, Published("Two\nminutes"));
               var discord = new Discord();
               using var services = GalleryControllerTests.Feedback(Discord.Webhook, discord);

               var result = await ComplainAsync(fixture, services, rotation, "  Look, @everyone  ", signedInAs);

               Assert.IsType<NoContentResult>(result);
               var lines = Assert.Single(discord.Bodies).GetProperty("content").GetString().Split('\n');
               Assert.Equal("Report of a published rotation: Two minutes", lines[0]);
               Assert.Equal("Look, @\u200Beveryone", lines[2]);
               Assert.Equal("Owner: Alice", lines[4]);
               Assert.Equal("Rotation: https://www.ffxiv-fightline.com/rotation#p=" + rotation.ToString("N"), lines[5]);
               Assert.Equal("Sent by: " + sender, lines[6]);
               Assert.Matches(@"^\d{4}-\d\d-\d\d \d\d:\d\d UTC$", lines[7]);
          }

          [Fact]
          public async Task A_complaint_needs_a_reason_and_a_rotation_and_a_refused_one_spends_no_turn()
          {
               var fixture = await FixtureAsync();
               var rotation = await AddAsync(fixture, Published("rotation"));
               var removed = await AddAsync(fixture, Published("removed", removed: true));
               var discord = new Discord();
               using var services = GalleryControllerTests.Feedback(Discord.Webhook, discord, new FeedbackLimiter(1, 100, TimeSpan.FromMinutes(10)));

               foreach (var reason in new[] { null, "  ", new string('r', 1001) })
               {
                    var refused = await ComplainAsync(fixture, services, rotation, reason);
                    Assert.Equal(400, StatusOf(refused));
                    Assert.Equal("reason", ErrorOf(refused));
               }
               Assert.Equal(404, StatusOf(await ComplainAsync(fixture, services, removed)));
               Assert.Equal(404, StatusOf(await ComplainAsync(fixture, services, Guid.NewGuid())));
               Assert.Empty(discord.Bodies);

               Assert.Equal(204, StatusOf(await ComplainAsync(fixture, services, rotation, new string('r', 1000))));
          }

          [Fact]
          public async Task Complaints_share_the_limit_of_the_feedback_with_those_about_plans()
          {
               var fixture = await FixtureAsync();
               var rotation = await AddAsync(fixture, Published("rotation"));
               var plan = GalleryControllerTests.Published("plan");
               using (var context = fixture.NewContext())
               {
                    context.PublishedPlans.Add(plan);
                    await context.SaveChangesAsync();
               }
               var discord = new Discord();
               using var services = GalleryControllerTests.Feedback(Discord.Webhook, discord, new FeedbackLimiter(2, 100, TimeSpan.FromMinutes(10)));
               Assert.Equal(204, StatusOf(await GalleryControllerTests.Controller(fixture.NewContext(), null, services)
                    .Complain(plan.Identifier.ToString("N"), new GalleryReasonRequest { Reason = "x" }, None)));
               Assert.Equal(204, StatusOf(await ComplainAsync(fixture, services, rotation)));

               var controller = Controller(fixture.NewContext(), null, services);
               var result = await controller.Complain(rotation.ToString("N"), new GalleryReasonRequest { Reason = "again" }, None);

               Assert.Equal(429, StatusOf(result));
               Assert.Equal("rateLimited", ErrorOf(result));
               Assert.True(int.Parse(controller.Response.Headers.RetryAfter.ToString()) >= 1);
               Assert.Equal(2, discord.Bodies.Count);
          }

          [Fact]
          public async Task A_complaint_that_cannot_be_sent_says_so()
          {
               var fixture = await FixtureAsync();
               var rotation = await AddAsync(fixture, Published("rotation"));
               using var off = GalleryControllerTests.Feedback(null, null);
               using var limited = GalleryControllerTests.Feedback(Discord.Webhook, new Discord { Answer = HttpStatusCode.TooManyRequests });
               using var broken = GalleryControllerTests.Feedback(Discord.Webhook, new Discord { Answer = HttpStatusCode.InternalServerError });

               Assert.Equal(503, StatusOf(await ComplainAsync(fixture, off, rotation)));
               Assert.Equal(429, StatusOf(await ComplainAsync(fixture, limited, rotation)));
               Assert.Equal(502, StatusOf(await ComplainAsync(fixture, broken, rotation)));
          }

          [Fact]
          public async Task Another_sites_page_sends_no_complaint()
          {
               var fixture = await FixtureAsync();
               var rotation = await AddAsync(fixture, Published("rotation"));
               var discord = new Discord();
               using var services = GalleryControllerTests.Feedback(Discord.Webhook, discord);
               var controller = Controller(fixture.NewContext(), null, services);
               controller.Request.Headers["Sec-Fetch-Site"] = "cross-site";

               Assert.Equal(403, StatusOf(await controller.Complain(rotation.ToString("N"), new GalleryReasonRequest { Reason = "x" }, None)));

               Assert.Empty(discord.Bodies);
          }
     }
}
