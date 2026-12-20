using System;
using System.Collections.Generic;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Security.Claims;
using System.Text;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using FightTimeLine.Auth;
using FightTimeLine.Controllers;
using FightTimeLine.DataModels;
using FightTimeLine.FFLogs;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Hosting.Internal;
using Microsoft.Extensions.Logging.Abstractions;
using Xunit;

namespace FightTimeLine.Tests
{
     public class FFLogsProxyTests : IDisposable
     {
          private const string Code = "AbCdEfGh12345678";

          private readonly FakeFFLogs _ffLogs = new FakeFFLogs();
          private readonly ServiceProvider _services;
          private readonly FFLogsSettings _settings;
          private readonly FFLogsAppToken _appToken;
          private readonly MemoryCache _cache = new MemoryCache(new MemoryCacheOptions());
          private FFLogsUserLimiter _limiter = new FFLogsUserLimiter();

          public FFLogsProxyTests()
          {
               var configuration = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string>
               {
                    ["FFLogs:ClientId"] = "client-id",
                    ["FFLogs:ClientSecret"] = "client-secret",
               }).Build();
               var services = new ServiceCollection();
               services.AddLogging();
               services.AddSingleton<IHostEnvironment>(new HostingEnvironment { EnvironmentName = Environments.Production });
               services.AddAuthentication().AddFFLogs(configuration);
               _services = services.BuildServiceProvider();
               _settings = _services.GetRequiredService<FFLogsSettings>();
               _appToken = new FFLogsAppToken(new Factory(_ffLogs), _settings, NullLogger<FFLogsAppToken>.Instance);
          }

          public void Dispose()
          {
               _services.Dispose();
               _cache.Dispose();
               _limiter.Dispose();
          }

          // ---- helpers ----

          /// <summary>The cookie a connected browser has, made by the cookie scheme itself.</summary>
          private async Task<string> ConnectedCookieAsync(string user = "42", string token = "user-token")
          {
               var context = new DefaultHttpContext { RequestServices = _services.CreateScope().ServiceProvider };
               var identity = new ClaimsIdentity(new[]
               {
                    new Claim(FFLogsAuthentication.IdClaim, user),
                    new Claim(FFLogsAuthentication.NameClaim, "Tester"),
               }, FFLogsAuthentication.Scheme);
               var properties = new AuthenticationProperties { IsPersistent = true };
               properties.StoreTokens(new[]
               {
                    new AuthenticationToken { Name = "access_token", Value = token },
                    new AuthenticationToken { Name = "expires_at", Value = DateTimeOffset.UtcNow.AddDays(300).ToString("o") },
               });
               await context.SignInAsync(FFLogsAuthentication.CookieScheme, new ClaimsPrincipal(identity), properties);
               return context.Response.Headers.SetCookie.Select(h => h!).Single(h => h.StartsWith("__Secure-ftl-fflogs=")).Split(';')[0];
          }

          private FFLogsController Controller(string cookie = null, bool header = true, FFLogsSettings settings = null)
          {
               var context = new DefaultHttpContext { RequestServices = _services.CreateScope().ServiceProvider };
               context.Request.Scheme = "https";
               context.Request.Host = new HostString("ffxiv-fightline.com");
               if (cookie != null)
                    context.Request.Headers.Cookie = cookie;
               if (header)
                    context.Request.Headers[FFLogsAuthentication.RequestHeader] = "1";
               var api = new FFLogsApi(new HttpClient(_ffLogs), settings ?? _settings, _appToken, NullLogger<FFLogsApi>.Instance);
               return new FFLogsController(api, settings ?? _settings, _limiter, _cache)
               {
                    ControllerContext = new ControllerContext { HttpContext = context }
               };
          }

          private static (int Status, string Error, string Message) ErrorOf(IActionResult result)
          {
               var objectResult = Assert.IsAssignableFrom<ObjectResult>(result);
               var error = Assert.IsType<FFLogsError>(objectResult.Value);
               return (objectResult.StatusCode ?? 200, error.Error, error.Message);
          }

          private static JsonElement JsonOf(IActionResult result)
          {
               var content = Assert.IsType<ContentResult>(result);
               Assert.Equal("application/json", content.ContentType);
               return JsonDocument.Parse(content.Content!).RootElement;
          }

          private static string CacheControl(Controller controller) => controller.Response.Headers.CacheControl.ToString();

          // ---- refused before FFLogs is asked ----

          [Fact]
          public async Task Without_the_site_header_nothing_is_asked()
          {
               var cookie = await ConnectedCookieAsync();
               var result = await Controller(cookie, header: false).Fights(Code);

               Assert.Equal((400, FFLogsError.MissingRequestHeader, null), ErrorOf(result));
               Assert.Empty(_ffLogs.Requests);
          }

          [Fact]
          public async Task Without_a_client_nothing_is_offered()
          {
               var none = FFLogsSettings.From(new ConfigurationBuilder().Build());
               var result = await Controller(settings: none).Zones();

               Assert.Equal((404, FFLogsError.NotConfigured, null), ErrorOf(result));
               Assert.Empty(_ffLogs.Requests);
          }

          [Fact]
          public async Task Without_the_cookie_the_page_is_told_to_connect()
          {
               var result = await Controller().Fights(Code);

               Assert.Equal((401, FFLogsError.NotConnected, null), ErrorOf(result));
               Assert.Empty(_ffLogs.Requests);
          }

          [Theory]
          [InlineData("abc")]
          [InlineData("AbCdEfGh123456789")]
          [InlineData("AbCdEfGh1234567!")]
          [InlineData("../../api/v2/use")]
          [InlineData(null)]
          public async Task Only_a_report_code_is_sent(string code)
          {
               var cookie = await ConnectedCookieAsync();
               var result = await Controller(cookie).Fights(code);

               Assert.Equal((400, FFLogsError.InvalidRequest, null), ErrorOf(result));
               Assert.Empty(_ffLogs.Requests);
          }

          // ---- fights ----

          [Fact]
          public async Task Fights_asks_the_user_api_with_the_cookie_token_and_answers_the_report()
          {
               _ffLogs.Answer = _ => FakeFFLogs.Json("""{"data":{"reportData":{"report":{"code":"AbCdEfGh12345678","fights":[{"id":1}]}}}}""");
               var cookie = await ConnectedCookieAsync(token: "the-users-token");
               var controller = Controller(cookie);

               var report = JsonOf(await controller.Fights(Code, translate: false));

               Assert.Equal("AbCdEfGh12345678", report.GetProperty("code").GetString());
               Assert.Equal("no-store", CacheControl(controller));
               var sent = Assert.Single(_ffLogs.Requests);
               Assert.Equal("https://www.fflogs.com/api/v2/user", sent.Url);
               Assert.Equal("Bearer the-users-token", sent.Authorization);
               Assert.Equal(FFLogsQueries.Fights, sent.Query);
               Assert.Equal(Code, sent.Variables.GetProperty("code").GetString());
               Assert.False(sent.Variables.GetProperty("translate").GetBoolean());
          }

          [Fact]
          public async Task A_report_FFLogs_does_not_show_is_not_found_with_FFLogs_reason()
          {
               _ffLogs.Answer = _ => FakeFFLogs.Json(
                    """{"errors":[{"message":"You do not have permission to view this report."}],"data":{"reportData":{"report":null}}}""");
               var cookie = await ConnectedCookieAsync();

               var result = await Controller(cookie).Fights(Code);

               Assert.Equal((404, FFLogsError.NotFound, "You do not have permission to view this report."), ErrorOf(result));
          }

          [Theory]
          [InlineData(HttpStatusCode.Unauthorized, null)]
          [InlineData(HttpStatusCode.OK, """{"errors":[{"message":"Unauthenticated."}],"data":null}""")]
          public async Task A_token_FFLogs_refuses_is_forgotten(HttpStatusCode status, string body)
          {
               _ffLogs.Answer = _ => new HttpResponseMessage(status) { Content = new StringContent(body ?? "", Encoding.UTF8, "application/json") };
               var cookie = await ConnectedCookieAsync();
               var controller = Controller(cookie);

               var result = await controller.Fights(Code);

               Assert.Equal((401, FFLogsError.NotConnected, null), ErrorOf(result));
               var deleted = controller.Response.Headers.SetCookie.Select(h => h!).Single(h => h.StartsWith("__Secure-ftl-fflogs="));
               Assert.Contains("expires=Thu, 01 Jan 1970", deleted);
          }

          [Fact]
          public async Task FFLogs_rate_limit_is_passed_on_with_its_wait()
          {
               _ffLogs.Answer = _ =>
               {
                    var response = new HttpResponseMessage(HttpStatusCode.TooManyRequests);
                    response.Headers.RetryAfter = new System.Net.Http.Headers.RetryConditionHeaderValue(TimeSpan.FromSeconds(120));
                    return response;
               };
               var cookie = await ConnectedCookieAsync();
               var controller = Controller(cookie);

               var result = await controller.Fights(Code);

               Assert.Equal((429, FFLogsError.RateLimited, null), ErrorOf(result));
               Assert.Equal("120", controller.Response.Headers.RetryAfter.ToString());
          }

          [Theory]
          [InlineData(HttpStatusCode.InternalServerError, "oops")]
          [InlineData(HttpStatusCode.OK, "<html>not json</html>")]
          [InlineData(HttpStatusCode.OK, """{"errors":[{"message":"Syntax error"}]}""")]
          public async Task Anything_else_from_FFLogs_is_unavailable_without_its_text(HttpStatusCode status, string body)
          {
               _ffLogs.Answer = _ => new HttpResponseMessage(status) { Content = new StringContent(body) };
               var cookie = await ConnectedCookieAsync();

               var result = await Controller(cookie).Fights(Code);

               Assert.Equal((502, FFLogsError.Unavailable, null), ErrorOf(result));
          }

          [Fact]
          public async Task FFLogs_out_of_reach_is_unavailable()
          {
               _ffLogs.Answer = _ => throw new HttpRequestException("No such host");
               var cookie = await ConnectedCookieAsync();

               var result = await Controller(cookie).Fights(Code);

               Assert.Equal((502, FFLogsError.Unavailable, null), ErrorOf(result));
          }

          // ---- events ----

          [Fact]
          public async Task Events_sends_the_page_of_the_fight_with_the_filter_as_a_variable()
          {
               _ffLogs.Answer = _ => FakeFFLogs.Json("""{"data":{"reportData":{"report":{"events":{"data":[{"timestamp":5}],"nextPageTimestamp":900}}}}}""");
               var cookie = await ConnectedCookieAsync();
               var filter = "ability.id in (7531, 7535) and source.type=\"NPC\"";

               var page = JsonOf(await Controller(cookie).Events(Code, new FFLogsEventsRequest
               {
                    Fight = 3, Start = 100, End = 5000, Filter = filter, Translate = true, Hostility = "enemies", Resources = true,
               }));

               Assert.Equal(900, page.GetProperty("nextPageTimestamp").GetDouble());
               Assert.Equal(5, page.GetProperty("data")[0].GetProperty("timestamp").GetInt32());
               var sent = Assert.Single(_ffLogs.Requests);
               Assert.Equal(FFLogsQueries.Events, sent.Query);
               // one fight goes to FFLogs as a list of one
               Assert.Equal("[3]", sent.Variables.GetProperty("fights").GetRawText().Replace(" ", ""));
               Assert.Equal(100, sent.Variables.GetProperty("start").GetDouble());
               Assert.Equal(5000, sent.Variables.GetProperty("end").GetDouble());
               Assert.Equal(filter, sent.Variables.GetProperty("filter").GetString());
               Assert.Equal("Enemies", sent.Variables.GetProperty("hostility").GetString());
               Assert.True(sent.Variables.GetProperty("resources").GetBoolean());
          }

          [Fact]
          public async Task Events_of_several_fights_are_asked_in_one_query()
          {
               _ffLogs.Answer = _ => FakeFFLogs.Json("""{"data":{"reportData":{"report":{"events":{"data":[{"timestamp":5,"fight":4}],"nextPageTimestamp":null}}}}}""");
               var cookie = await ConnectedCookieAsync();

               var page = JsonOf(await Controller(cookie).Events(Code, new FFLogsEventsRequest
               {
                    Fights = new[] { 3, 4, 7 }, Start = 100, End = 5000, Filter = "type = 'death'",
               }));

               Assert.Equal(4, page.GetProperty("data")[0].GetProperty("fight").GetInt32());
               var sent = Assert.Single(_ffLogs.Requests);
               Assert.Equal(FFLogsQueries.Events, sent.Query);
               Assert.Equal("[3,4,7]", sent.Variables.GetProperty("fights").GetRawText().Replace(" ", ""));
               Assert.False(sent.Variables.TryGetProperty("fight", out _));
          }

          [Fact]
          public void A_list_of_up_to_100_different_fights_is_valid()
          {
               Assert.True(FFLogsController.IsValid(new FFLogsEventsRequest { Fights = new[] { 1 }, End = 1 }, out _));
               Assert.True(FFLogsController.IsValid(
                    new FFLogsEventsRequest { Fights = Enumerable.Range(1, FFLogsController.MaxFights).ToArray(), End = 1 }, out _));
          }

          public static IEnumerable<object[]> BadEventRequests()
          {
               FFLogsEventsRequest Good() => new FFLogsEventsRequest { Fight = 1, Start = 0, End = 10 };
               FFLogsEventsRequest GoodList() => new FFLogsEventsRequest { Fights = new[] { 1, 2 }, Start = 0, End = 10 };
               yield return new object[] { null };
               yield return new object[] { Change(Good(), r => r.Fight = 0) };
               yield return new object[] { Change(Good(), r => r.Fight = 100_001) };
               // neither a fight nor a list
               yield return new object[] { Change(Good(), r => r.Fight = null) };
               // both
               yield return new object[] { Change(GoodList(), r => r.Fight = 1) };
               yield return new object[] { Change(GoodList(), r => r.Fights = Array.Empty<int>()) };
               yield return new object[] { Change(GoodList(), r => r.Fights = Enumerable.Range(1, FFLogsController.MaxFights + 1).ToArray()) };
               yield return new object[] { Change(GoodList(), r => r.Fights = new[] { 2, 3, 2 }) };
               yield return new object[] { Change(GoodList(), r => r.Fights = new[] { 2, 0 }) };
               yield return new object[] { Change(GoodList(), r => r.Fights = new[] { 2, -4 }) };
               yield return new object[] { Change(GoodList(), r => r.Fights = new[] { 2, 100_001 }) };
               yield return new object[] { Change(Good(), r => r.Start = -1) };
               yield return new object[] { Change(Good(), r => r.End = -5) };
               yield return new object[] { Change(Good(), r => r.Start = double.NaN) };
               yield return new object[] { Change(Good(), r => r.End = double.PositiveInfinity) };
               yield return new object[] { Change(Good(), r => r.End = 1e12) };
               yield return new object[] { Change(Good(), r => r.Filter = new string('a', FFLogsController.MaxFilterLength + 1)) };
               yield return new object[] { Change(Good(), r => r.Filter = "a\u0000b") };
               yield return new object[] { Change(Good(), r => r.Hostility = "both") };
          }

          private static FFLogsEventsRequest Change(FFLogsEventsRequest request, Action<FFLogsEventsRequest> change)
          {
               change(request);
               return request;
          }

          [Theory]
          [MemberData(nameof(BadEventRequests))]
          public async Task A_page_of_events_out_of_bounds_is_not_sent(FFLogsEventsRequest request)
          {
               var cookie = await ConnectedCookieAsync();

               var result = await Controller(cookie).Events(Code, request);

               Assert.Equal((400, FFLogsError.InvalidRequest, null), ErrorOf(result));
               Assert.Empty(_ffLogs.Requests);
          }

          [Fact]
          public void Friendlies_is_the_default_hostility()
          {
               Assert.True(FFLogsController.IsValid(new FFLogsEventsRequest { Fight = 1, End = 1 }, out var hostility));
               Assert.Equal("Friendlies", hostility);
          }

          // ---- characters and parses ----

          [Fact]
          public async Task Characters_are_the_claimed_ones_of_the_account()
          {
               _ffLogs.Answer = _ => FakeFFLogs.Json(
                    """{"data":{"userData":{"currentUser":{"characters":[{"id":7,"name":"Tapko Wild","hidden":false,"server":{"slug":"raiden","name":"Raiden","region":{"slug":"EU","compactName":"EU"}}}]}}}}""");
               var cookie = await ConnectedCookieAsync();

               var characters = JsonOf(await Controller(cookie).Characters());

               Assert.Equal(7, characters[0].GetProperty("id").GetInt32());
               Assert.Equal(FFLogsQueries.Characters, Assert.Single(_ffLogs.Requests).Query);
          }

          [Fact]
          public async Task No_characters_is_an_empty_list()
          {
               _ffLogs.Answer = _ => FakeFFLogs.Json("""{"data":{"userData":{"currentUser":{"characters":null}}}}""");
               var cookie = await ConnectedCookieAsync();

               Assert.Equal(0, JsonOf(await Controller(cookie).Characters()).GetArrayLength());
          }

          [Theory]
          [InlineData(7, true)]
          [InlineData(0, false)]
          [InlineData(-1, false)]
          [InlineData(null, false)]
          public void A_character_is_looked_up_by_its_FFLogs_id(int? id, bool valid)
          {
               var lookup = FFLogsController.ParsesLookup(id);

               Assert.Equal(valid, lookup != null);
          }

          [Fact]
          public async Task Parses_need_a_character_id()
          {
               var cookie = await ConnectedCookieAsync();

               Assert.Equal(400, ErrorOf(await Controller(cookie).Parses(null)).Status);
               Assert.Empty(_ffLogs.Requests);
          }

          [Fact]
          public async Task Parses_are_read_from_the_encounters_the_character_ranked_in_newest_first()
          {
               _ffLogs.Answer = request => request.Query == FFLogsQueries.Character
                    ? FakeFFLogs.Json("""
                         {"data":{"characterData":{"character":{"id":7,"hidden":false,"zoneRankings":
                           {"rankings":[{"encounter":{"id":101,"name":"Boss A"}},{"encounter":{"id":102,"name":"Boss B"}}]}}}}}
                         """)
                    : FakeFFLogs.Json("""
                         {"data":{"characterData":{"character":{
                           "e0":{"difficulty":101,"ranks":[{"rankPercent":95.5,"spec":"WhiteMage","startTime":1000,"duration":600000,"report":{"code":"Report0000000001","fightID":4,"startTime":900}}]},
                           "e1":{"difficulty":101,"ranks":[{"rankPercent":40,"spec":"Scholar","startTime":3000,"duration":500000,"report":{"code":"Report0000000002","fightID":9,"startTime":2900}},
                                                           {"rankPercent":10,"spec":"Scholar","startTime":2000,"duration":1}]}
                         }}}}
                         """);
               var cookie = await ConnectedCookieAsync();

               var parses = Assert.IsAssignableFrom<IEnumerable<FFLogsParse>>(
                    Assert.IsType<JsonResult>(await Controller(cookie).Parses(7)).Value).ToList();

               Assert.Equal(new[] { "Report0000000002", "Report0000000001" }, parses.Select(p => p.ReportId));
               Assert.Equal((102, "Boss B", 9, "Scholar", 40.0, 3000L, 500000L, 101),
                    (parses[0].EncounterId, parses[0].EncounterName, parses[0].FightId, parses[0].Spec, parses[0].Percentile,
                         parses[0].StartTime, parses[0].Duration, parses[0].Difficulty!.Value));
               Assert.Equal(2, _ffLogs.Requests.Count);
               var rankings = _ffLogs.Requests[1];
               Assert.Equal(7, rankings.Variables.GetProperty("id").GetInt32());
               Assert.Equal(101, rankings.Variables.GetProperty("e0").GetInt32());
               Assert.Equal(102, rankings.Variables.GetProperty("e1").GetInt32());
          }

          [Fact]
          public async Task A_hidden_character_has_no_parses_and_costs_one_call()
          {
               _ffLogs.Answer = _ => FakeFFLogs.Json("""{"data":{"characterData":{"character":{"id":7,"hidden":true,"zoneRankings":{}}}}}""");
               var cookie = await ConnectedCookieAsync();

               var result = Assert.IsType<JsonResult>(await Controller(cookie).Parses(7));

               Assert.Empty(Assert.IsAssignableFrom<IEnumerable<FFLogsParse>>(result.Value));
               Assert.Single(_ffLogs.Requests);
          }

          [Fact]
          public async Task An_unknown_character_is_not_found()
          {
               _ffLogs.Answer = _ => FakeFFLogs.Json("""{"data":{"characterData":{"character":null}}}""");
               var cookie = await ConnectedCookieAsync();

               Assert.Equal(404, ErrorOf(await Controller(cookie).Parses(8)).Status);
          }

          [Fact]
          public void Rankings_given_as_a_string_of_JSON_are_read_too()
          {
               using var document = JsonDocument.Parse("""{"z":"{\"rankings\":[{\"encounter\":{\"id\":5,\"name\":\"X\"}},{\"encounter\":{\"id\":5,\"name\":\"X\"}}]}"}""");

               Assert.Equal(new[] { (5, "X") }, FFLogsQueries.RankedEncounters(document.RootElement.GetProperty("z")));
          }

          [Fact]
          public void The_rankings_query_puts_every_encounter_in_a_variable()
          {
               var (query, variables) = FFLogsQueries.EncounterRankings(7, new[] { 101, 102 });

               Assert.Equal("query ($id: Int!, $e0: Int!, $e1: Int!) { characterData { character(id: $id) {"
                            + " e0: encounterRankings(encounterID: $e0, includePrivateLogs: true)"
                            + " e1: encounterRankings(encounterID: $e1, includePrivateLogs: true) } } }", query);
               Assert.Equal(new Dictionary<string, object> { ["id"] = 7, ["e0"] = 101, ["e1"] = 102 }, variables);
          }

          // ---- zones ----

          [Fact]
          public async Task Zones_use_the_site_token_and_are_kept_for_a_day()
          {
               _ffLogs.Answer = request => request.Url.EndsWith("/oauth/token")
                    ? FakeFFLogs.Json("""{"token_type":"Bearer","expires_in":31104000,"access_token":"app-token"}""")
                    : FakeFFLogs.Json("""{"data":{"worldData":{"zones":[{"id":1,"name":"Zone","encounters":[{"id":101,"name":"Boss A"}]}]}}}""");

               var first = Controller();
               var zones = JsonOf(await first.Zones());
               var second = Controller();
               JsonOf(await second.Zones());

               Assert.Equal(101, zones[0].GetProperty("encounters")[0].GetProperty("id").GetInt32());
               Assert.Equal("public, max-age=3600", CacheControl(first));
               Assert.Equal(2, _ffLogs.Requests.Count);
               Assert.Equal("Basic " + Convert.ToBase64String(Encoding.UTF8.GetBytes("client-id:client-secret")), _ffLogs.Requests[0].Authorization);
               Assert.Equal("grant_type=client_credentials", _ffLogs.Requests[0].Body);
               Assert.Equal("https://www.fflogs.com/api/v2/client", _ffLogs.Requests[1].Url);
               Assert.Equal("Bearer app-token", _ffLogs.Requests[1].Authorization);
               Assert.Equal(FFLogsQueries.Zones, _ffLogs.Requests[1].Query);
          }

          [Fact]
          public async Task A_site_token_FFLogs_refuses_is_replaced_once()
          {
               var tokens = 0;
               _ffLogs.Answer = request =>
               {
                    if (request.Url.EndsWith("/oauth/token"))
                         return FakeFFLogs.Json($$"""{"expires_in":31104000,"access_token":"app-token-{{++tokens}}"}""");
                    return request.Authorization == "Bearer app-token-1"
                         ? new HttpResponseMessage(HttpStatusCode.Unauthorized)
                         : FakeFFLogs.Json("""{"data":{"worldData":{"zones":[]}}}""");
               };

               JsonOf(await Controller().Zones());

               Assert.Equal(new[] { "/oauth/token", "/api/v2/client", "/oauth/token", "/api/v2/client" },
                    _ffLogs.Requests.Select(r => new Uri(r.Url).AbsolutePath));
          }

          [Fact]
          public async Task Client_credentials_FFLogs_refuses_make_zones_unavailable()
          {
               _ffLogs.Answer = _ => new HttpResponseMessage(HttpStatusCode.Unauthorized);

               Assert.Equal((502, FFLogsError.Unavailable, null), ErrorOf(await Controller().Zones()));
          }

          // ---- the limit per user ----

          [Fact]
          public async Task A_user_over_the_limit_is_stopped_before_FFLogs_and_others_are_not()
          {
               _limiter.Dispose();
               _limiter = new FFLogsUserLimiter(2, TimeSpan.FromMinutes(10));
               _ffLogs.Answer = _ => FakeFFLogs.Json("""{"data":{"reportData":{"report":{"code":"x"}}}}""");
               var busy = await ConnectedCookieAsync(user: "1");
               var other = await ConnectedCookieAsync(user: "2");

               await Controller(busy).Fights(Code);
               await Controller(busy).Fights(Code);
               var third = Controller(busy);
               var refused = await third.Fights(Code);
               var otherResult = await Controller(other).Fights(Code);

               Assert.Equal((429, FFLogsError.RateLimited, null), ErrorOf(refused));
               Assert.Equal("60", third.Response.Headers.RetryAfter.ToString());
               Assert.IsType<ContentResult>(otherResult);
               Assert.Equal(3, _ffLogs.Requests.Count);
          }

          // ---- reading answers ----

          [Fact]
          public void Data_with_an_error_is_kept_with_the_message_and_no_data_is_a_failure()
          {
               using var partial = JsonDocument.Parse("""{"errors":[{"message":"Not here"}],"data":{"x":null}}""");
               using var none = JsonDocument.Parse("""{"errors":[{"message":"Syntax error"}]}""");

               var kept = FFLogsApi.Interpret(partial.RootElement);
               var failed = FFLogsApi.Interpret(none.RootElement);

               Assert.Equal((FFLogsOutcome.Ok, "Not here"), (kept.Outcome, kept.Message));
               Assert.Equal((FFLogsOutcome.Failed, "Syntax error"), (failed.Outcome, failed.Message));
          }

          /// <summary>FFLogs' token endpoint and GraphQL APIs, answering what the test says.</summary>
          private sealed class FakeFFLogs : HttpMessageHandler
          {
               public sealed record Request(string Url, string Authorization, string Body)
               {
                    public string Query => Graphql()?.GetProperty("query").GetString();
                    public JsonElement Variables => Graphql()!.Value.GetProperty("variables");

                    private JsonElement? Graphql()
                    {
                         if (string.IsNullOrEmpty(Body) || Body[0] != '{')
                              return null;
                         return JsonDocument.Parse(Body).RootElement;
                    }
               }

               public List<Request> Requests { get; } = new List<Request>();
               public Func<Request, HttpResponseMessage> Answer { get; set; } = _ => new HttpResponseMessage(HttpStatusCode.NotFound);

               protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage message, CancellationToken cancellationToken)
               {
                    var body = message.Content == null ? "" : await message.Content.ReadAsStringAsync(cancellationToken);
                    var request = new Request(message.RequestUri!.ToString(), message.Headers.Authorization?.ToString(), body);
                    Requests.Add(request);
                    return Answer(request);
               }

               public static HttpResponseMessage Json(string json) =>
                    new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(json, Encoding.UTF8, "application/json") };
          }

          private sealed class Factory : IHttpClientFactory
          {
               private readonly HttpMessageHandler _handler;

               public Factory(HttpMessageHandler handler)
               {
                    _handler = handler;
               }

               public HttpClient CreateClient(string name) => new HttpClient(_handler, disposeHandler: false);
          }
     }
}
