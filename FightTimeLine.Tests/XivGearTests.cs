using System;
using System.Collections.Generic;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Text;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using FightTimeLine.Auth;
using FightTimeLine.Controllers;
using FightTimeLine.DataModels;
using FightTimeLine.XivGear;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.DependencyInjection;
using Newtonsoft.Json.Linq;
using Xunit;

namespace FightTimeLine.Tests
{
     public class XivGearTests : IDisposable
     {
          private const string Uuid = "0f1e2d3c-4b5a-6978-8796-a5b4c3d2e1f0";
          private const string Shared = "sl|" + Uuid;

          private readonly FakeXivGear _xivGear = new FakeXivGear();
          private readonly List<ServiceProvider> _providers = new List<ServiceProvider>();
          private readonly ServiceProvider _services;

          public XivGearTests()
          {
               _services = Services();
          }

          public void Dispose()
          {
               foreach (var provider in _providers)
                    provider.Dispose();
          }

          // ---- helpers ----

          /// <summary>The site's own registrations, with xivgear faked: nothing reaches the network.</summary>
          private ServiceProvider Services(XivGearGate gate = null, TimeSpan? timeout = null)
          {
               var services = new ServiceCollection();
               services.AddLogging();
               services.AddXivGear();
               services.AddHttpClient<XivGearApi>(client =>
               {
                    if (timeout is { } wait)
                         client.Timeout = wait;
               }).ConfigurePrimaryHttpMessageHandler(() => _xivGear);
               if (gate != null)
                    services.AddSingleton(gate);
               var provider = services.BuildServiceProvider();
               _providers.Add(provider);
               return provider;
          }

          private XivGearController Controller(bool header = true, ServiceProvider services = null, CancellationToken aborted = default)
          {
               services ??= _services;
               var context = new DefaultHttpContext { RequestAborted = aborted };
               if (header)
                    context.Request.Headers[FFLogsAuthentication.RequestHeader] = "1";
               return new XivGearController(services.GetRequiredService<XivGearApi>(), services.GetRequiredService<XivGearCache>())
               {
                    ControllerContext = new ControllerContext { HttpContext = context }
               };
          }

          private static XivGearSheet SheetOf(IActionResult result) =>
               Assert.IsType<XivGearSheet>(Assert.IsType<JsonResult>(result).Value);

          private static (int Status, string Error) ErrorOf(IActionResult result)
          {
               var objectResult = Assert.IsAssignableFrom<ObjectResult>(result);
               return (objectResult.StatusCode ?? 200, Assert.IsType<XivGearError>(objectResult.Value).Error);
          }

          private static string CacheControl(Controller controller) => controller.Response.Headers.CacheControl.ToString();

          private static HttpResponseMessage Json(string json) =>
               new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(json, Encoding.UTF8, "application/json") };

          private static JObject Stats(string job = "WAR", string main = "strength", int hp = 325262) => JObject.FromObject(new
          {
               job, level = 100, hp,
               strength = 6795, dexterity = 450, intelligence = 300, mind = 250,
               determination = 2567, crit = 3344, dhit = 1234, skillspeed = 420, spellspeed = 421, tenacity = 900,
               wdPhys = 158, wdMag = 79,
               jobStats = new { mainStat = main },
          });

          private static JObject Set(string name, JObject stats, bool separator = false) =>
               new JObject { ["name"] = name, ["isSeparator"] = separator, ["computedStats"] = stats };

          private static string Sheet(params JObject[] sets) =>
               new JObject { ["job"] = "WAR", ["level"] = 100, ["name"] = "The sheet", ["sets"] = new JArray(sets.Cast<object>().ToArray()) }.ToString();

          private static XivGearSheet Read(string json)
          {
               using var document = JsonDocument.Parse(json);
               return XivGearApi.ReadSheet(document.RootElement, Shared);
          }

          // ---- reading the answer ----

          [Fact]
          public void A_heading_is_left_out_and_the_sets_keep_their_places_and_repeated_names()
          {
               var heading = Stats();
               heading["wdPhys"] = heading["wdMag"] = 0;

               var sheet = Read(Sheet(Set("  2.50 - DMU ", Stats()), Set("Others", heading, separator: true), Set("2.50 - DMU", Stats(hp: 1)), Set("", Stats())));

               Assert.Equal((Shared, "The sheet"), (sheet.Page, sheet.Name));
               Assert.Equal(new[] { (0, "2.50 - DMU"), (2, "2.50 - DMU"), (3, "") }, sheet.Sets.Select(s => (s.Index, s.Name)));
               Assert.Equal(("WAR", 100), (sheet.Sets[0].Job, sheet.Sets[0].Level));
          }

          [Fact]
          public void Every_stat_is_read_into_ours()
          {
               var stats = Assert.Single(Read(Sheet(Set("a", Stats()))).Sets).Stats;

               Assert.Equal(
                    (158, 6795, 2567, 3344, 1234, 420, 421, 900, 325262),
                    (stats.WeaponDamage, stats.MainStat, stats.Determination, stats.CriticalHit, stats.DirectHit, stats.SkillSpeed, stats.SpellSpeed, stats.Tenacity, stats.Hp));
          }

          [Theory]
          [InlineData(158, 79, 158)]
          [InlineData(79, 158, 158)]
          [InlineData(158, 158, 158)]
          public void Weapon_damage_is_the_larger_one(int physical, int magical, int expected)
          {
               var stats = Stats();
               stats["wdPhys"] = physical;
               stats["wdMag"] = magical;

               Assert.Equal(expected, Read(Sheet(Set("a", stats))).Sets[0].Stats.WeaponDamage);
          }

          [Theory]
          [InlineData("strength", 6795)]
          [InlineData("dexterity", 450)]
          [InlineData("intelligence", 300)]
          [InlineData("mind", 250)]
          public void The_main_stat_is_the_one_the_job_has(string main, int expected)
          {
               Assert.Equal(expected, Read(Sheet(Set("a", Stats(main: main)))).Sets[0].Stats.MainStat);
          }

          public static IEnumerable<object[]> BadFields()
          {
               yield return new object[] { "hp", null };
               yield return new object[] { "hp", "325262" };
               yield return new object[] { "hp", -1 };
               yield return new object[] { "hp", 1.5 };
               yield return new object[] { "hp", 1e300 };
               yield return new object[] { "crit", new JObject() };
               yield return new object[] { "strength", new JArray(1) };
               yield return new object[] { "job", 5 };
               yield return new object[] { "job", "" };
               yield return new object[] { "jobStats", "strength" };
               yield return new object[] { "jobStats", new JObject { ["mainStat"] = "vitality" } };
               yield return new object[] { "jobStats", new JObject { ["mainStat"] = 1 } };
          }

          [Theory]
          [MemberData(nameof(BadFields))]
          public void A_set_with_a_field_missing_or_of_another_type_is_left_out(string field, object value)
          {
               var bad = Stats();
               if (value == null)
                    bad.Remove(field);
               else
                    bad[field] = JToken.FromObject(value);

               var sheet = Read(Sheet(Set("bad", bad), Set("good", Stats())));

               Assert.Equal((1, "good"), (Assert.Single(sheet.Sets).Index, sheet.Sets[0].Name));
          }

          [Theory]
          [InlineData("[]")]
          [InlineData("5")]
          [InlineData("null")]
          [InlineData("{}")]
          [InlineData("""{"name":7,"sets":{}}""")]
          [InlineData("""{"sets":[null,1,"a",[],{},{"name":"x"},{"name":"x","computedStats":[]},{"computedStats":{}}]}""")]
          public void An_answer_of_another_shape_has_no_sets(string json)
          {
               Assert.Empty(Read(json).Sets);
          }

          [Fact]
          public void Long_names_are_cut_and_so_are_long_sheets()
          {
               var sets = Enumerable.Range(0, 250).Select(_ => Set(new string('a', 300), Stats())).ToArray();
               var emoji = Read(Sheet(Set(new string('a', 99) + "\U0001F6E1", Stats()))).Sets[0].Name;

               var sheet = Read(Sheet(sets));

               Assert.Equal(200, sheet.Sets.Count);
               Assert.Equal(100, sheet.Sets[0].Name.Length);
               Assert.Equal(new string('a', 99), emoji);
          }

          // ---- what is asked ----

          [Theory]
          [InlineData(false, "0")]
          [InlineData(true, "5")]
          public async Task The_fixed_address_is_asked_with_the_page_escaped_and_the_party_bonus(bool party, string bonus)
          {
               _xivGear.Answer = _ => Json(Sheet(Set("a", Stats())));
               var controller = Controller();

               var sheet = SheetOf(await controller.Sheet(Shared, party));

               Assert.Equal(Shared, sheet.Page);
               Assert.Equal("private, max-age=600", CacheControl(controller));
               var sent = Assert.Single(_xivGear.Requests);
               Assert.Equal($"https://api.xivgear.app/fulldata?page=sl%7C{Uuid}&partyBonus={bonus}", sent.Url);
               Assert.Equal("FightTimeLine/1.0 (+https://www.ffxiv-fightline.com)", sent.UserAgent);
          }

          [Fact]
          public void Redirects_are_not_followed()
          {
               var handler = Assert.IsType<SocketsHttpHandler>(XivGearApi.NewHandler());

               Assert.False(handler.AllowAutoRedirect);
               Assert.False(handler.UseCookies);
          }

          [Fact]
          public async Task The_answer_has_the_names_the_page_reads()
          {
               _xivGear.Answer = _ => Json(Sheet(Set("a", Stats())));

               var json = JObject.FromObject(SheetOf(await Controller().Sheet(Shared)));

               Assert.Equal(new[] { "page", "name", "sets" }, json.Properties().Select(p => p.Name));
               var set = (JObject)json["sets"]![0]!;
               Assert.Equal(new[] { "index", "name", "job", "level", "stats" }, set.Properties().Select(p => p.Name));
               Assert.Equal(
                    new[] { "weaponDamage", "mainStat", "determination", "criticalHit", "directHit", "skillSpeed", "spellSpeed", "tenacity", "hp" },
                    ((JObject)set["stats"]!).Properties().Select(p => p.Name));
          }

          [Theory]
          [InlineData(Shared, Shared)]
          [InlineData("SL|0F1E2D3C-4B5A-6978-8796-A5B4C3D2E1F0", Shared)]
          [InlineData("bis|war|current", "bis|war|current")]
          [InlineData("BIS|WAR|Current", "bis|war|current")]
          [InlineData("bis|sge|endwalker|anabaseios", "bis|sge|endwalker|anabaseios")]
          [InlineData("bis|war", null)]
          [InlineData("bis|a|b|c|d|e", null)]
          [InlineData("bis|war|..", null)]
          [InlineData("bis|war|a/b", null)]
          [InlineData("bis|war|", null)]
          [InlineData("sl|" + Uuid + "&partyBonus=9", null)]
          [InlineData("sl|" + Uuid + "\n", null)]
          [InlineData("bis|war|current\n", null)]
          [InlineData("sl|" + Uuid + "0", null)]
          [InlineData("sl|..", null)]
          [InlineData("https://example.com/", null)]
          [InlineData("//example.com", null)]
          [InlineData("", null)]
          [InlineData(null, null)]
          public void Only_a_page_of_xivgear_is_taken(string page, string expected)
          {
               Assert.Equal(expected, XivGearController.NormalizePage(page));
          }

          [Fact]
          public async Task Another_page_is_refused_before_xivgear_is_asked()
          {
               var controller = Controller();

               Assert.Equal((400, XivGearError.InvalidRequest), ErrorOf(await controller.Sheet("https://example.com/")));
               Assert.Equal("no-store", CacheControl(controller));
               Assert.Empty(_xivGear.Requests);
          }

          [Fact]
          public async Task Without_the_site_header_nothing_is_asked()
          {
               Assert.Equal((400, XivGearError.MissingRequestHeader), ErrorOf(await Controller(header: false).Sheet(Shared)));
               Assert.Empty(_xivGear.Requests);
          }

          [Theory]
          [InlineData("cross-site", false)]
          [InlineData("same-origin", true)]
          [InlineData(null, true)]
          public async Task A_page_of_another_site_is_refused(string site, bool answered)
          {
               _xivGear.Answer = _ => Json(Sheet(Set("a", Stats())));
               var controller = Controller();
               if (site != null)
                    controller.Request.Headers["Sec-Fetch-Site"] = site;

               var result = await controller.Sheet(Shared);

               if (answered)
                    Assert.NotEmpty(SheetOf(result).Sets);
               else
                    Assert.Equal((403, XivGearError.InvalidRequest), ErrorOf(result));
               Assert.Equal(answered ? 1 : 0, _xivGear.Requests.Count);
          }

          // ---- errors ----

          [Theory]
          [InlineData(404, 404, XivGearError.NotFound)]
          [InlineData(400, 404, XivGearError.NotFound)]
          [InlineData(500, 404, XivGearError.NotFound)]
          [InlineData(429, 429, XivGearError.RateLimited)]
          [InlineData(403, 502, XivGearError.Unavailable)]
          [InlineData(503, 502, XivGearError.Unavailable)]
          [InlineData(302, 502, XivGearError.Unavailable)]
          public async Task An_error_of_xivgear_is_told_as_ours_without_its_text_and_kept(int theirs, int status, string error)
          {
               _xivGear.Answer = _ => new HttpResponseMessage((HttpStatusCode)theirs) { Content = new StringContent("""{"error":"their words"}""") };
               var controller = Controller();

               var first = await controller.Sheet(Shared);
               var second = await Controller().Sheet(Shared);

               Assert.Equal((status, error), ErrorOf(first));
               Assert.Equal((status, error), ErrorOf(second));
               Assert.Equal("no-store", CacheControl(controller));
               Assert.DoesNotContain("their words", JObject.FromObject(((ObjectResult)first).Value!).ToString());
               Assert.Single(_xivGear.Requests);
          }

          [Fact]
          public async Task The_wait_xivgear_asks_for_is_passed_on()
          {
               _xivGear.Answer = _ =>
               {
                    var response = new HttpResponseMessage(HttpStatusCode.TooManyRequests);
                    response.Headers.RetryAfter = new System.Net.Http.Headers.RetryConditionHeaderValue(TimeSpan.FromSeconds(120));
                    return response;
               };
               var controller = Controller();

               Assert.Equal((429, XivGearError.RateLimited), ErrorOf(await controller.Sheet(Shared)));
               Assert.Equal("120", controller.Response.Headers.RetryAfter.ToString());
          }

          [Fact]
          public async Task A_sheet_without_a_set_to_use_is_not_found()
          {
               _xivGear.Answer = _ => Json(Sheet(Set("Heading", Stats(), separator: true)));

               Assert.Equal((404, XivGearError.NotFound), ErrorOf(await Controller().Sheet(Shared)));
          }

          [Fact]
          public async Task An_answer_that_is_not_JSON_is_unavailable()
          {
               _xivGear.Answer = _ => Json("<html>not json</html>");

               Assert.Equal((502, XivGearError.Unavailable), ErrorOf(await Controller().Sheet(Shared)));
          }

          [Fact]
          public async Task An_answer_over_the_size_is_not_read_and_not_asked_for_again()
          {
               _xivGear.Answer = _ => Json(new string(' ', XivGearApi.MaxAnswerSize + 1));

               Assert.Equal((502, XivGearError.Unavailable), ErrorOf(await Controller().Sheet(Shared)));
               Assert.Equal((502, XivGearError.Unavailable), ErrorOf(await Controller().Sheet(Shared)));
               Assert.Single(_xivGear.Requests);
          }

          // ---- the cache ----

          [Fact]
          public void A_sheet_is_kept_for_two_hours_and_a_failure_for_five_minutes()
          {
               Assert.Equal(TimeSpan.FromHours(2), XivGearCache.SheetLifetime);
               Assert.Equal(TimeSpan.FromMinutes(5), XivGearCache.FailureLifetime);
          }

          [Fact]
          public async Task A_sheet_is_asked_for_once_by_page_and_party()
          {
               _xivGear.Answer = _ => Json(Sheet(Set("a", Stats())));

               SheetOf(await Controller().Sheet(Shared));
               SheetOf(await Controller().Sheet(Shared.ToUpperInvariant()));
               Assert.Single(_xivGear.Requests);

               SheetOf(await Controller().Sheet(Shared, party: true));
               SheetOf(await Controller().Sheet("bis|war|current"));
               Assert.Equal(3, _xivGear.Requests.Count);
          }

          [Fact]
          public async Task A_host_out_of_reach_is_unavailable_and_asked_again_next_time()
          {
               _xivGear.Answer = _ => throw new HttpRequestException("No such host");
               Assert.Equal((502, XivGearError.Unavailable), ErrorOf(await Controller().Sheet(Shared)));

               _xivGear.Answer = _ => Json(Sheet(Set("a", Stats())));
               SheetOf(await Controller().Sheet(Shared));
          }

          [Fact]
          public async Task A_timeout_is_unavailable_and_asked_again_next_time()
          {
               var services = Services(timeout: TimeSpan.FromMilliseconds(50));
               _xivGear.Hold = new TaskCompletionSource();
               Assert.Equal((502, XivGearError.Unavailable), ErrorOf(await Controller(services: services).Sheet(Shared)));

               _xivGear.Hold = null;
               _xivGear.Answer = _ => Json(Sheet(Set("a", Stats())));
               SheetOf(await Controller(services: services).Sheet(Shared));
          }

          [Fact]
          public async Task Two_callers_at_once_make_one_call_and_one_leaving_does_not_end_it()
          {
               _xivGear.Answer = _ => Json(Sheet(Set("a", Stats())));
               _xivGear.Hold = new TaskCompletionSource();
               using var leaving = new CancellationTokenSource();

               var first = Controller(aborted: leaving.Token).Sheet(Shared);
               await _xivGear.Asked.WaitAsync(TimeSpan.FromSeconds(10));
               var second = Controller().Sheet(Shared);
               leaving.Cancel();
               await Assert.ThrowsAnyAsync<OperationCanceledException>(() => first);
               Assert.False(second.IsCompleted);
               _xivGear.Hold.SetResult();

               Assert.Equal("a", SheetOf(await second).Sets[0].Name);
               Assert.Single(_xivGear.Requests);
          }

          // ---- the limits ----

          [Fact]
          public async Task Over_the_limit_of_the_hour_xivgear_is_not_asked_and_the_refusal_is_not_kept()
          {
               var services = Services(new XivGearGate(3, 2, TimeSpan.FromSeconds(10)));
               _xivGear.Answer = _ => Json(Sheet(Set("a", Stats())));
               SheetOf(await Controller(services: services).Sheet("bis|war|current"));
               SheetOf(await Controller(services: services).Sheet("bis|pld|current"));
               var controller = Controller(services: services);

               var refused = await controller.Sheet("bis|drk|current");

               Assert.Equal((429, XivGearError.RateLimited), ErrorOf(refused));
               Assert.Equal("300", controller.Response.Headers.RetryAfter.ToString());
               // a sheet that is kept needs no call
               SheetOf(await Controller(services: services).Sheet("bis|war|current"));
               Assert.Equal(2, _xivGear.Requests.Count);
               Assert.False((await services.GetRequiredService<XivGearApi>().SheetAsync("bis|drk|current", false)).Answered);
          }

          [Fact]
          public async Task Only_so_many_calls_run_at_once_and_the_next_one_waits_its_turn()
          {
               using var gate = new XivGearGate(2, 100, TimeSpan.FromSeconds(10));
               var first = await gate.EnterAsync();
               using var second = await gate.EnterAsync();

               var third = gate.EnterAsync();
               Assert.False(third.IsCompleted);
               first.Dispose();
               first.Dispose();

               using var pass = await third;
               Assert.Null(pass.Refusal);
               // giving a turn back twice does not make another one
               Assert.False(gate.EnterAsync().IsCompleted);
          }

          [Fact]
          public async Task A_call_that_gets_no_turn_in_time_is_refused_as_busy()
          {
               using var gate = new XivGearGate(1, 100, TimeSpan.FromMilliseconds(20));
               using var first = await gate.EnterAsync();

               Assert.Equal(XivGearRefusal.Busy, (await gate.EnterAsync()).Refusal);
               Assert.Equal((3, 600), (XivGearGate.DefaultAtOnce, XivGearGate.DefaultPerHour));
          }

          /// <summary>xivgear's api, answering what the test says.</summary>
          private sealed class FakeXivGear : HttpMessageHandler
          {
               public List<(string Url, string UserAgent)> Requests { get; } = new List<(string, string)>();
               public Func<HttpRequestMessage, HttpResponseMessage> Answer { get; set; } = _ => new HttpResponseMessage(HttpStatusCode.NotFound);
               /// <summary>When set, the answer waits for it.</summary>
               public TaskCompletionSource Hold { get; set; }
               private readonly TaskCompletionSource _asked = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
               public Task Asked => _asked.Task;

               protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage message, CancellationToken cancellationToken)
               {
                    lock (Requests)
                         Requests.Add((message.RequestUri!.AbsoluteUri, message.Headers.UserAgent.ToString()));
                    _asked.TrySetResult();
                    if (Hold != null)
                         await Hold.Task.WaitAsync(cancellationToken);
                    return Answer(message);
               }
          }
     }
}
