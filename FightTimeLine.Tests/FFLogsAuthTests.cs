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
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Authentication.OAuth;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Hosting.Internal;
using Microsoft.Extensions.Options;
using Xunit;

namespace FightTimeLine.Tests
{
     public class FFLogsAuthTests
     {
          private const string PublicOrigin = "https://ffxiv-fightline.com";

          private static Dictionary<string, string> Configured(Dictionary<string, string> more = null)
          {
               var settings = new Dictionary<string, string>
               {
                    ["FFLogs:ClientId"] = "client-id",
                    ["FFLogs:ClientSecret"] = "client-secret",
                    ["FFLogs:PublicOrigin"] = PublicOrigin,
               };
               foreach (var (key, value) in more ?? new Dictionary<string, string>())
                    settings[key] = value;
               return settings;
          }

          private static ServiceProvider Services(Dictionary<string, string> settings, FakeFFLogs ffLogs = null)
          {
               var configuration = new ConfigurationBuilder().AddInMemoryCollection(settings).Build();
               var services = new ServiceCollection();
               services.AddLogging();
               services.AddSingleton<IHostEnvironment>(new HostingEnvironment { EnvironmentName = Environments.Production });
               services.AddAuthentication().AddFFLogs(configuration);
               if (ffLogs != null)
                    // the handler's HttpClient is made before this runs: it is replaced, so that nothing reaches FFLogs
                    services.PostConfigure<OAuthOptions>(FFLogsAuthentication.Scheme, options => options.Backchannel = new HttpClient(ffLogs));
               return services.BuildServiceProvider();
          }

          private static DefaultHttpContext Context(IServiceProvider services, string path = "/", string query = "", string cookies = null)
          {
               // a scope per request, as the server makes: the handler provider keeps its handlers per scope
               var context = new DefaultHttpContext { RequestServices = services.CreateScope().ServiceProvider };
               // as the pod sees it, behind the load balancer
               context.Request.Scheme = "http";
               context.Request.Host = new HostString("ffxiv-fightline.com");
               context.Request.Path = path;
               context.Request.QueryString = new QueryString(query);
               if (cookies != null)
                    context.Request.Headers.Cookie = cookies;
               return context;
          }

          private static async Task<IAuthenticationHandler> Handler(HttpContext context) =>
               (await context.RequestServices.GetRequiredService<IAuthenticationHandlerProvider>()
                    .GetHandlerAsync(context, FFLogsAuthentication.Scheme))!;

          private static FFLogsAuthController Controller(FFLogsSettings settings, HttpContext context = null)
          {
               return new FFLogsAuthController(settings)
               {
                    ControllerContext = new ControllerContext { HttpContext = context ?? new DefaultHttpContext() }
               };
          }

          private static FFLogsSettings SettingsOf(Dictionary<string, string> settings) =>
               FFLogsSettings.From(new ConfigurationBuilder().AddInMemoryCollection(settings).Build());

          /// <summary>"name=value" of every cookie the response sets.</summary>
          private static List<string> CookiesSet(HttpContext context) =>
               context.Response.Headers.SetCookie.Select(header => header!.Split(';')[0]).ToList();

          // ---- options ----

          [Fact]
          public void The_code_flow_uses_FFLogs_endpoints_PKCE_the_profile_scope_and_the_cookie()
          {
               using var services = Services(Configured());
               var options = services.GetRequiredService<IOptionsMonitor<OAuthOptions>>().Get(FFLogsAuthentication.Scheme);

               Assert.Equal("https://www.fflogs.com/oauth/authorize", options.AuthorizationEndpoint);
               Assert.Equal("https://www.fflogs.com/oauth/token", options.TokenEndpoint);
               Assert.Equal("/api/fflogs/callback", options.CallbackPath);
               Assert.Equal(FFLogsAuthentication.CookieScheme, options.SignInScheme);
               Assert.True(options.UsePkce);
               Assert.True(options.SaveTokens);
               Assert.Equal(new[] { "view-user-profile" }, options.Scope.ToArray());
               Assert.Equal(CookieSecurePolicy.Always, options.CorrelationCookie.SecurePolicy);
               Assert.True(options.CorrelationCookie.HttpOnly);
          }

          [Fact]
          public void The_cookie_is_secure_httpOnly_lax_for_the_fflogs_api_only_and_slides_over_30_days()
          {
               using var services = Services(Configured());
               var options = services.GetRequiredService<IOptionsMonitor<CookieAuthenticationOptions>>().Get(FFLogsAuthentication.CookieScheme);

               Assert.Equal("__Secure-ftl-fflogs", options.Cookie.Name);
               Assert.Equal("/api/fflogs", options.Cookie.Path);
               Assert.True(options.Cookie.HttpOnly);
               Assert.Equal(CookieSecurePolicy.Always, options.Cookie.SecurePolicy);
               Assert.Equal(SameSiteMode.Lax, options.Cookie.SameSite);
               Assert.Null(options.Cookie.Domain);
               Assert.Equal(TimeSpan.FromDays(30), options.ExpireTimeSpan);
               Assert.True(options.SlidingExpiration);
          }

          [Fact]
          public async Task Without_a_client_there_is_no_FFLogs_scheme_but_the_cookie_one_is_there()
          {
               using var services = Services(new Dictionary<string, string> { ["FFLogs:ClientId"] = "only-the-id" });
               var schemes = services.GetRequiredService<IAuthenticationSchemeProvider>();

               Assert.Null(await schemes.GetSchemeAsync(FFLogsAuthentication.Scheme));
               Assert.NotNull(await schemes.GetSchemeAsync(FFLogsAuthentication.CookieScheme));
          }

          [Fact]
          public void PKCE_can_be_turned_off_should_FFLogs_refuse_it_with_a_secret()
          {
               using var services = Services(Configured(new Dictionary<string, string> { ["FFLogs:UsePkce"] = "false" }));
               var options = services.GetRequiredService<IOptionsMonitor<OAuthOptions>>().Get(FFLogsAuthentication.Scheme);

               Assert.False(options.UsePkce);
          }

          [Theory]
          [InlineData("https://ffxiv-fightline.com", "https://ffxiv-fightline.com")]
          [InlineData("https://ffxiv-fightline.com/", "https://ffxiv-fightline.com")]
          [InlineData("https://localhost:5001", "https://localhost:5001")]
          [InlineData("", null)]
          [InlineData(null, null)]
          public void The_public_origin_is_an_https_origin(string configured, string expected)
          {
               Assert.Equal(expected, FFLogsSettings.NormalizeOrigin(configured));
          }

          [Theory]
          [InlineData("http://ffxiv-fightline.com")]
          [InlineData("https://ffxiv-fightline.com/app")]
          [InlineData("https://ffxiv-fightline.com/?a=1")]
          [InlineData("ffxiv-fightline.com")]
          public void Any_other_public_origin_stops_the_server(string configured)
          {
               Assert.Throws<InvalidOperationException>(() => FFLogsSettings.NormalizeOrigin(configured));
          }

          // ---- the token request ----

          [Fact]
          public async Task The_token_request_sends_the_client_in_basic_auth_and_the_verifier_in_the_form()
          {
               var options = new OAuthOptions
               {
                    ClientId = "client-id",
                    ClientSecret = "client-secret",
                    TokenEndpoint = "https://www.fflogs.com/oauth/token",
               };

               using var request = FFLogsAuthentication.TokenRequest(options, "the-code", PublicOrigin + "/api/fflogs/callback", "the-verifier");
               var form = QueryHelpers.ParseQuery(await request.Content!.ReadAsStringAsync());

               Assert.Equal(HttpMethod.Post, request.Method);
               Assert.Equal("Basic", request.Headers.Authorization!.Scheme);
               Assert.Equal("client-id:client-secret", Encoding.UTF8.GetString(Convert.FromBase64String(request.Headers.Authorization.Parameter!)));
               Assert.Equal("authorization_code", form["grant_type"]);
               Assert.Equal("the-code", form["code"]);
               Assert.Equal("https://ffxiv-fightline.com/api/fflogs/callback", form["redirect_uri"]);
               Assert.Equal("the-verifier", form["code_verifier"]);
               Assert.False(form.ContainsKey("client_secret"));
          }

          // ---- the cookie's token ----

          private static AuthenticationProperties WithTokens(params (string Name, string Value)[] tokens)
          {
               var properties = new AuthenticationProperties();
               properties.StoreTokens(tokens.Select(t => new AuthenticationToken { Name = t.Name, Value = t.Value }));
               return properties;
          }

          [Fact]
          public void A_cookie_without_a_token_or_with_one_about_to_expire_is_expired()
          {
               var now = new DateTimeOffset(2026, 12, 11, 12, 0, 0, TimeSpan.Zero);

               Assert.True(FFLogsAuthentication.TokenExpired(new AuthenticationProperties(), now));
               Assert.True(FFLogsAuthentication.TokenExpired(WithTokens(("access_token", "t"), ("expires_at", now.AddMinutes(1).ToString("o"))), now));
               Assert.True(FFLogsAuthentication.TokenExpired(WithTokens(("access_token", "t"), ("expires_at", now.AddDays(-1).ToString("o"))), now));
               Assert.False(FFLogsAuthentication.TokenExpired(WithTokens(("access_token", "t"), ("expires_at", now.AddDays(300).ToString("o"))), now));
               // FFLogs did not say: the cookie's own lifetime still ends it
               Assert.False(FFLogsAuthentication.TokenExpired(WithTokens(("access_token", "t")), now));
          }

          // ---- return addresses ----

          [Theory]
          [InlineData("/", "/")]
          [InlineData("/fightline/abc?x=1", "/fightline/abc?x=1")]
          [InlineData("/api/fflogs/done", "/api/fflogs/done")]
          [InlineData(null, "/")]
          [InlineData("", "/")]
          [InlineData("https://evil.example/", "/")]
          [InlineData("//evil.example/", "/")]
          [InlineData("/\\evil.example/", "/")]
          [InlineData("/a\\b", "/")]
          [InlineData("javascript:alert(1)", "/")]
          [InlineData("/a\r\nSet-Cookie: x=1", "/")]
          [InlineData("/api/fflogs/callback?code=1", "/")]
          public void Only_a_path_of_this_site_is_returned_to(string url, string expected)
          {
               Assert.Equal(expected, FFLogsAuthentication.SafeReturnUrl(url));
          }

          [Fact]
          public void The_outcome_is_added_to_the_return_address()
          {
               Assert.Equal("/?fflogs=connected", FFLogsAuthentication.WithStatus("/", "connected"));
               Assert.Equal("/fightline/abc?x=1&fflogs=denied", FFLogsAuthentication.WithStatus("/fightline/abc?x=1", "denied"));
          }

          // ---- the user ----

          [Fact]
          public void The_current_user_is_read_from_the_answer_and_nothing_else_is_taken_for_one()
          {
               using var good = JsonDocument.Parse("""{"data":{"userData":{"currentUser":{"id":42,"name":"Tester"}}}}""");
               using var errors = JsonDocument.Parse("""{"errors":[{"message":"Unauthenticated."}],"data":{"userData":{"currentUser":null}}}""");
               using var noName = JsonDocument.Parse("""{"data":{"userData":{"currentUser":{"id":42,"name":""}}}}""");

               Assert.Equal(("42", "Tester"), FFLogsAuthentication.ReadCurrentUser(good.RootElement));
               Assert.Null(FFLogsAuthentication.ReadCurrentUser(errors.RootElement));
               Assert.Null(FFLogsAuthentication.ReadCurrentUser(noName.RootElement));
          }

          // ---- the whole flow, FFLogs faked ----

          [Fact]
          public async Task Connecting_goes_to_FFLogs_comes_back_and_leaves_only_an_encrypted_cookie()
          {
               var ffLogs = new FakeFFLogs();
               using var services = Services(Configured(), ffLogs);

               // 1. the challenge sends the browser to FFLogs, with the public callback
               var start = Context(services, "/api/fflogs/login");
               await (await Handler(start))
                    .ChallengeAsync(new AuthenticationProperties { RedirectUri = "/fightline/abc", IsPersistent = true });

               Assert.Equal(StatusCodes.Status302Found, start.Response.StatusCode);
               var authorize = new Uri(start.Response.Headers.Location!);
               var query = QueryHelpers.ParseQuery(authorize.Query);
               Assert.Equal("https://www.fflogs.com/oauth/authorize", authorize.GetLeftPart(UriPartial.Path));
               Assert.Equal("client-id", query["client_id"]);
               Assert.Equal("code", query["response_type"]);
               Assert.Equal("https://ffxiv-fightline.com/api/fflogs/callback", query["redirect_uri"]);
               Assert.Equal("view-user-profile", query["scope"]);
               Assert.Equal("S256", query["code_challenge_method"]);
               Assert.False(string.IsNullOrEmpty(query["code_challenge"]));
               Assert.False(query.ContainsKey("client_secret"));
               var correlation = Assert.Single(CookiesSet(start));

               // 2. FFLogs sends the browser back with a code
               var callback = Context(services, "/api/fflogs/callback",
                    QueryString.Create(new Dictionary<string, string> { ["code"] = "the-code", ["state"] = query["state"] }).Value,
                    correlation);
               var handled = await ((IAuthenticationRequestHandler)(await Handler(callback)))
                    .HandleRequestAsync();

               Assert.True(handled);
               Assert.Equal(StatusCodes.Status302Found, callback.Response.StatusCode);
               Assert.Equal("/fightline/abc?fflogs=connected", callback.Response.Headers.Location.ToString());

               // the code was exchanged as FFLogs documents it, then the user read with the token
               var token = ffLogs.Requests[0];
               Assert.Equal("https://www.fflogs.com/oauth/token", token.Url);
               Assert.Equal("Basic " + Convert.ToBase64String(Encoding.UTF8.GetBytes("client-id:client-secret")), token.Authorization);
               var form = QueryHelpers.ParseQuery(token.Body);
               Assert.Equal("the-code", form["code"]);
               Assert.Equal("https://ffxiv-fightline.com/api/fflogs/callback", form["redirect_uri"]);
               Assert.False(string.IsNullOrEmpty(form["code_verifier"]));
               var user = ffLogs.Requests[1];
               Assert.Equal("https://www.fflogs.com/api/v2/user", user.Url);
               Assert.Equal("Bearer user-access-token", user.Authorization);

               // 3. the cookie: secure, httpOnly, only for /api/fflogs, and the token not readable in it
               var setCookie = callback.Response.Headers.SetCookie.Select(h => h!).Single(h => h.StartsWith("__Secure-ftl-fflogs="));
               Assert.Contains("path=/api/fflogs", setCookie);
               Assert.Contains("secure", setCookie);
               Assert.Contains("samesite=lax", setCookie);
               Assert.Contains("httponly", setCookie);
               Assert.Contains("expires=", setCookie);
               Assert.DoesNotContain("user-access-token", setCookie);
               Assert.DoesNotContain("user-refresh-token", setCookie);
               var cookie = setCookie.Split(';')[0];

               // 4. with the cookie the browser is connected, as the FFLogs user
               var statusContext = Context(services, "/api/fflogs/status", cookies: cookie);
               var status = Assert.IsType<FFLogsStatus>(Assert.IsType<JsonResult>(
                    await Controller(services.GetRequiredService<FFLogsSettings>(), statusContext).Status()).Value);
               Assert.True(status.Configured);
               Assert.True(status.Connected);
               Assert.Equal("Tester", status.Name);
               Assert.Equal("no-store", statusContext.Response.Headers.CacheControl.ToString());

               // the server keeps the token for the proxy, and nothing that was not asked
               var ticket = await statusContext.AuthenticateAsync(FFLogsAuthentication.CookieScheme);
               Assert.Equal("user-access-token", ticket.Properties!.GetTokenValue("access_token"));
               Assert.Null(ticket.Properties.GetTokenValue("refresh_token"));
               Assert.NotNull(ticket.Properties.GetTokenValue("expires_at"));
               Assert.False(ticket.Properties.Items.ContainsKey(OAuthConstants.CodeVerifierKey));
          }

          [Fact]
          public async Task Coming_back_without_the_correlation_cookie_fails_without_asking_FFLogs()
          {
               var ffLogs = new FakeFFLogs();
               using var services = Services(Configured(), ffLogs);
               var start = Context(services, "/api/fflogs/login");
               await (await Handler(start))
                    .ChallengeAsync(new AuthenticationProperties { RedirectUri = "/fightline/abc" });
               var state = QueryHelpers.ParseQuery(new Uri(start.Response.Headers.Location!).Query)["state"];

               // a code sent to another browser (login CSRF): no correlation cookie here
               var callback = Context(services, "/api/fflogs/callback",
                    QueryString.Create(new Dictionary<string, string> { ["code"] = "the-code", ["state"] = state }).Value);
               await ((IAuthenticationRequestHandler)(await Handler(callback)))
                    .HandleRequestAsync();

               Assert.Equal("/fightline/abc?fflogs=error", callback.Response.Headers.Location.ToString());
               Assert.Empty(ffLogs.Requests);
               Assert.DoesNotContain(CookiesSet(callback), c => c.StartsWith("__Secure-ftl-fflogs="));
          }

          [Fact]
          public async Task Cancelling_on_FFLogs_comes_back_as_denied()
          {
               var ffLogs = new FakeFFLogs();
               using var services = Services(Configured(), ffLogs);
               var start = Context(services, "/api/fflogs/login");
               await (await Handler(start))
                    .ChallengeAsync(new AuthenticationProperties { RedirectUri = "/api/fflogs/done" });
               var state = QueryHelpers.ParseQuery(new Uri(start.Response.Headers.Location!).Query)["state"];

               var callback = Context(services, "/api/fflogs/callback",
                    QueryString.Create(new Dictionary<string, string> { ["error"] = "access_denied", ["state"] = state }).Value,
                    Assert.Single(CookiesSet(start)));
               await ((IAuthenticationRequestHandler)(await Handler(callback)))
                    .HandleRequestAsync();

               Assert.Equal("/api/fflogs/done?fflogs=denied", callback.Response.Headers.Location.ToString());
               Assert.Empty(ffLogs.Requests);
          }

          [Fact]
          public async Task A_refused_code_comes_back_as_an_error()
          {
               var ffLogs = new FakeFFLogs { TokenStatus = HttpStatusCode.BadRequest };
               using var services = Services(Configured(), ffLogs);
               var start = Context(services, "/api/fflogs/login");
               await (await Handler(start))
                    .ChallengeAsync(new AuthenticationProperties { RedirectUri = "/" });
               var state = QueryHelpers.ParseQuery(new Uri(start.Response.Headers.Location!).Query)["state"];

               var callback = Context(services, "/api/fflogs/callback",
                    QueryString.Create(new Dictionary<string, string> { ["code"] = "bad", ["state"] = state }).Value,
                    Assert.Single(CookiesSet(start)));
               await ((IAuthenticationRequestHandler)(await Handler(callback)))
                    .HandleRequestAsync();

               Assert.Equal("/?fflogs=error", callback.Response.Headers.Location.ToString());
               Assert.Equal("https://www.fflogs.com/oauth/token", Assert.Single(ffLogs.Requests).Url);
               Assert.DoesNotContain(CookiesSet(callback), c => c.StartsWith("__Secure-ftl-fflogs="));
          }

          // ---- the controller ----

          [Fact]
          public void Login_without_a_client_is_not_found()
          {
               var result = Controller(SettingsOf(new Dictionary<string, string>())).Login("/");

               var notFound = Assert.IsType<NotFoundObjectResult>(result);
               Assert.Equal(FFLogsError.NotConfigured, Assert.IsType<FFLogsError>(notFound.Value).Error);
          }

          [Fact]
          public void Login_on_another_host_starts_again_on_the_public_one()
          {
               var context = new DefaultHttpContext();
               context.Request.Host = new HostString("www.ffxiv-fightline.com");
               context.Request.Path = "/api/fflogs/login";
               context.Request.QueryString = new QueryString("?returnUrl=%2Ffightline%2Fabc");

               var result = Controller(SettingsOf(Configured()), context).Login("/fightline/abc");

               Assert.Equal("https://ffxiv-fightline.com/api/fflogs/login?returnUrl=%2Ffightline%2Fabc", Assert.IsType<RedirectResult>(result).Url);
          }

          [Fact]
          public void Login_challenges_FFLogs_with_a_safe_return_address_and_a_lasting_cookie()
          {
               var context = new DefaultHttpContext();
               context.Request.Host = new HostString("ffxiv-fightline.com");

               var result = Assert.IsType<ChallengeResult>(Controller(SettingsOf(Configured()), context).Login("//evil.example"));

               Assert.Equal(new[] { FFLogsAuthentication.Scheme }, result.AuthenticationSchemes.ToArray());
               Assert.Equal("/", result.Properties!.RedirectUri);
               Assert.True(result.Properties.IsPersistent);
          }

          [Fact]
          public async Task Status_without_a_client_says_so()
          {
               var result = await Controller(SettingsOf(new Dictionary<string, string>())).Status();

               var status = Assert.IsType<FFLogsStatus>(Assert.IsType<JsonResult>(result).Value);
               Assert.False(status.Configured);
               Assert.False(status.Connected);
          }

          [Fact]
          public async Task Status_without_the_cookie_is_not_connected()
          {
               using var services = Services(Configured());
               var context = Context(services, "/api/fflogs/status");

               var status = Assert.IsType<FFLogsStatus>(Assert.IsType<JsonResult>(
                    await Controller(services.GetRequiredService<FFLogsSettings>(), context).Status()).Value);

               Assert.True(status.Configured);
               Assert.False(status.Connected);
               Assert.Null(status.Name);
          }

          [Fact]
          public async Task Logout_needs_the_site_header_and_then_deletes_the_cookie()
          {
               using var services = Services(Configured());

               var refused = Context(services, "/api/fflogs/logout");
               var badRequest = Assert.IsType<BadRequestObjectResult>(await Controller(services.GetRequiredService<FFLogsSettings>(), refused).Logout());
               Assert.Equal(FFLogsError.MissingRequestHeader, Assert.IsType<FFLogsError>(badRequest.Value).Error);
               Assert.Empty(CookiesSet(refused));

               var accepted = Context(services, "/api/fflogs/logout");
               accepted.Request.Headers[FFLogsAuthentication.RequestHeader] = "1";
               Assert.IsType<NoContentResult>(await Controller(services.GetRequiredService<FFLogsSettings>(), accepted).Logout());
               var deleted = accepted.Response.Headers.SetCookie.Select(h => h!).Single(h => h.StartsWith("__Secure-ftl-fflogs="));
               Assert.Contains("expires=Thu, 01 Jan 1970", deleted);
               Assert.Contains("path=/api/fflogs", deleted);
          }

          [Theory]
          [InlineData("connected", "connected")]
          [InlineData("denied", "denied")]
          [InlineData("error", "error")]
          [InlineData(null, "error")]
          [InlineData("\"});alert(1);//", "error")]
          public void Done_tells_the_opener_one_of_three_outcomes_under_a_strict_policy(string status, string expected)
          {
               var context = new DefaultHttpContext();
               var result = Assert.IsType<ContentResult>(Controller(SettingsOf(Configured()), context).Done(status));

               Assert.Contains($"status: \"{expected}\"", result.Content);
               Assert.DoesNotContain("alert", result.Content);
               Assert.Equal("text/html; charset=utf-8", result.ContentType);
               Assert.Equal("no-store", context.Response.Headers.CacheControl.ToString());
               var policy = context.Response.Headers["Content-Security-Policy"].ToString();
               Assert.StartsWith("default-src 'none'; script-src 'nonce-", policy);
               Assert.Contains("frame-ancestors 'none'", policy);
               var nonce = policy.Split("'nonce-")[1].Split('\'')[0];
               Assert.Contains($"<script nonce=\"{nonce}\">", result.Content);
               Assert.Contains("postMessage(message, location.origin)", result.Content);
          }

          [Fact]
          public void Each_done_page_has_its_own_nonce()
          {
               var first = new DefaultHttpContext();
               var second = new DefaultHttpContext();
               Controller(SettingsOf(Configured()), first).Done("connected");
               Controller(SettingsOf(Configured()), second).Done("connected");

               Assert.NotEqual(first.Response.Headers["Content-Security-Policy"].ToString(),
                    second.Response.Headers["Content-Security-Policy"].ToString());
          }

          /// <summary>FFLogs' token endpoint and user API, answering as the docs and the schema say.</summary>
          private sealed class FakeFFLogs : HttpMessageHandler
          {
               public sealed record Request(string Url, string Authorization, string Body);

               public List<Request> Requests { get; } = new List<Request>();
               public HttpStatusCode TokenStatus { get; set; } = HttpStatusCode.OK;

               protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
               {
                    var body = request.Content == null ? "" : await request.Content.ReadAsStringAsync(cancellationToken);
                    Requests.Add(new Request(request.RequestUri!.ToString(), request.Headers.Authorization?.ToString(), body));

                    return request.RequestUri.AbsolutePath switch
                    {
                         "/oauth/token" when TokenStatus != HttpStatusCode.OK => new HttpResponseMessage(TokenStatus)
                         {
                              Content = new StringContent("""{"error":"invalid_grant"}""", Encoding.UTF8, "application/json")
                         },
                         // as FFLogs answered the dev client on 2026-12-11: 360 days, with a refresh token
                         "/oauth/token" => Json("""{"token_type":"Bearer","expires_in":31104000,"access_token":"user-access-token","refresh_token":"user-refresh-token"}"""),
                         "/api/v2/user" => Json("""{"data":{"userData":{"currentUser":{"id":42,"name":"Tester"}}}}"""),
                         _ => new HttpResponseMessage(HttpStatusCode.NotFound),
                    };
               }

               private static HttpResponseMessage Json(string json) =>
                    new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(json, Encoding.UTF8, "application/json") };
          }
     }
}
