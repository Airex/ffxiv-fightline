using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Security.Claims;
using System.Text;
using System.Text.Encodings.Web;
using System.Text.Json;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Authentication.OAuth;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace FightTimeLine.Auth
{
     /// <summary>
     /// The FFLogs client of the site, section "FFLogs" of the configuration. The id and the secret
     /// come from user secrets in development and from a Kubernetes Secret in production
     /// (FFLogs__ClientId, FFLogs__ClientSecret), never from a file of the repository.
     /// </summary>
     public sealed class FFLogsSettings
     {
          public const string Section = "FFLogs";
          public const string DefaultBaseUrl = "https://www.fflogs.com";

          public string ClientId { get; set; }
          public string ClientSecret { get; set; }

          /// <summary>FFLogs itself, without a trailing slash.</summary>
          public string BaseUrl { get; set; } = DefaultBaseUrl;

          /// <summary>
          /// The address of the site as FFLogs knows it, e.g. https://ffxiv-fightline.com: the
          /// callback sent to FFLogs is built from it, not from the request, which reaches the
          /// pod over http from the load balancer. Not set in development: the request's is used.
          /// </summary>
          public string PublicOrigin { get; set; }

          /// <summary>
          /// PKCE on top of the client secret. FFLogs documents PKCE for public clients only:
          /// should it refuse PKCE with a secret, FFLogs__UsePkce=false turns it off.
          /// </summary>
          public bool UsePkce { get; set; } = true;

          public bool IsConfigured => !string.IsNullOrWhiteSpace(ClientId) && !string.IsNullOrWhiteSpace(ClientSecret);

          public static FFLogsSettings From(IConfiguration configuration)
          {
               var settings = new FFLogsSettings();
               configuration.GetSection(Section).Bind(settings);
               settings.BaseUrl = string.IsNullOrWhiteSpace(settings.BaseUrl)
                    ? DefaultBaseUrl
                    : settings.BaseUrl.TrimEnd('/');
               settings.PublicOrigin = NormalizeOrigin(settings.PublicOrigin);
               return settings;
          }

          /// <summary>An https origin without a path, or null; anything else is a configuration error.</summary>
          public static string NormalizeOrigin(string origin)
          {
               if (string.IsNullOrWhiteSpace(origin))
                    return null;
               if (!Uri.TryCreate(origin.Trim(), UriKind.Absolute, out var uri)
                   || uri.Scheme != Uri.UriSchemeHttps
                   || uri.AbsolutePath != "/" || uri.Query != "" || uri.Fragment != "")
                    throw new InvalidOperationException($"{Section}:PublicOrigin must be an https address without a path, e.g. https://ffxiv-fightline.com");
               return uri.GetLeftPart(UriPartial.Authority);
          }
     }

     /// <summary>
     /// Connecting a browser to an FFLogs account. FFLogs' OAuth code flow runs on the server, with
     /// the client secret and PKCE; the access token is kept in an encrypted, httpOnly cookie that
     /// only /api/fflogs receives. The page never sees the token. It is independent of the site's
     /// own account (the JWT), which stays the default scheme.
     /// </summary>
     public static class FFLogsAuthentication
     {
          public const string Scheme = "FFLogs";
          public const string CookieScheme = "FFLogsCookie";
          public const string CookieName = "__Secure-ftl-fflogs";
          public const string CookiePath = "/api/fflogs";
          public static readonly PathString CallbackPath = "/api/fflogs/callback";

          /// <summary>The only scope FFLogs has: the user's name and claimed characters.</summary>
          public const string ProfileScope = "view-user-profile";

          /// <summary>Unused for this long, the connection is forgotten; never kept past the token's expiry.</summary>
          public static readonly TimeSpan CookieLifetime = TimeSpan.FromDays(30);

          /// <summary>A token about to expire is taken as expired: a call with it could fail half way.</summary>
          public static readonly TimeSpan ExpiryMargin = TimeSpan.FromMinutes(5);

          public const string IdClaim = "fflogs:id";
          public const string NameClaim = "fflogs:name";

          /// <summary>The query parameter the outcome is added to on the way back to the page.</summary>
          public const string StatusParameter = "fflogs";
          public const string Connected = "connected";
          public const string Denied = "denied";
          public const string Failed = "error";

          /// <summary>
          /// Every call of /api/fflogs that changes something, or spends the user's FFLogs points,
          /// carries it. Another site cannot add a header without a CORS preflight, which it does
          /// not pass, so the cookie alone never makes such a call.
          /// </summary>
          public const string RequestHeader = "X-FTL-Request";

          private const string CurrentUserQuery = "{ userData { currentUser { id name } } }";

          public static AuthenticationBuilder AddFFLogs(this AuthenticationBuilder builder, IConfiguration configuration)
          {
               var settings = FFLogsSettings.From(configuration);
               builder.Services.AddSingleton(settings);
               builder.AddCookie(CookieScheme, ConfigureCookie);
               // the handler checks its options on every request (to find its callback): without a
               // client it is not added at all, and the page offers no FFLogs import
               if (settings.IsConfigured)
                    builder.AddOAuth<OAuthOptions, FFLogsOAuthHandler>(Scheme, "FFLogs", options => ConfigureOAuth(options, settings));
               return builder;
          }

          public static void ConfigureCookie(CookieAuthenticationOptions options)
          {
               options.Cookie.Name = CookieName;
               options.Cookie.Path = CookiePath;
               options.Cookie.HttpOnly = true;
               options.Cookie.SecurePolicy = CookieSecurePolicy.Always;
               options.Cookie.SameSite = SameSiteMode.Lax;
               // strictly necessary: it exists only because the user asked to connect
               options.Cookie.IsEssential = true;
               options.ExpireTimeSpan = CookieLifetime;
               options.SlidingExpiration = true;
               // an api: no login page to send anyone to
               options.Events.OnRedirectToLogin = context =>
               {
                    context.Response.StatusCode = StatusCodes.Status401Unauthorized;
                    return Task.CompletedTask;
               };
               options.Events.OnRedirectToAccessDenied = context =>
               {
                    context.Response.StatusCode = StatusCodes.Status403Forbidden;
                    return Task.CompletedTask;
               };
               options.Events.OnValidatePrincipal = async context =>
               {
                    if (TokenExpired(context.Properties, DateTimeOffset.UtcNow))
                    {
                         context.RejectPrincipal();
                         await context.HttpContext.SignOutAsync(CookieScheme).ConfigureAwait(false);
                    }
               };
          }

          public static void ConfigureOAuth(OAuthOptions options, FFLogsSettings settings)
          {
               options.ClientId = settings.ClientId;
               options.ClientSecret = settings.ClientSecret;
               options.AuthorizationEndpoint = settings.BaseUrl + "/oauth/authorize";
               options.TokenEndpoint = settings.BaseUrl + "/oauth/token";
               options.CallbackPath = CallbackPath;
               options.SignInScheme = CookieScheme;
               options.UsePkce = settings.UsePkce;
               options.SaveTokens = true;
               options.Scope.Clear();
               options.Scope.Add(ProfileScope);
               options.CorrelationCookie.HttpOnly = true;
               options.CorrelationCookie.SecurePolicy = CookieSecurePolicy.Always;
               // FFLogs sends the user back with a top-level GET, which Lax cookies go with
               options.CorrelationCookie.SameSite = SameSiteMode.Lax;
               options.Events.OnCreatingTicket = CreatingTicketAsync;
               options.Events.OnTicketReceived = context =>
               {
                    context.ReturnUri = WithStatus(SafeReturnUrl(context.ReturnUri), Connected);
                    return Task.CompletedTask;
               };
               options.Events.OnAccessDenied = context =>
               {
                    context.Response.Redirect(WithStatus(SafeReturnUrl(context.Properties?.RedirectUri), Denied));
                    context.HandleResponse();
                    return Task.CompletedTask;
               };
               options.Events.OnRemoteFailure = context =>
               {
                    Logger(context.HttpContext).LogWarning("Connecting an FFLogs account failed: {Reason}", context.Failure?.Message);
                    context.Response.Redirect(WithStatus(SafeReturnUrl(context.Properties?.RedirectUri), Failed));
                    context.HandleResponse();
                    return Task.CompletedTask;
               };
          }

          /// <summary>
          /// Reads who connected: the FFLogs id and name are all that is kept, in the cookie.
          /// Nothing about the user is stored on the server.
          /// </summary>
          public static async Task CreatingTicketAsync(OAuthCreatingTicketContext context)
          {
               var settings = context.HttpContext.RequestServices.GetRequiredService<FFLogsSettings>();
               LogTokenShape(context);
               DropRefreshToken(context.Properties);

               using var request = GraphQlRequest(settings.BaseUrl + "/api/v2/user", context.AccessToken, CurrentUserQuery);
               using var response = await context.Backchannel.SendAsync(request, context.HttpContext.RequestAborted).ConfigureAwait(false);
               if (!response.IsSuccessStatusCode)
                    throw new AuthenticationFailureException($"FFLogs did not return the user ({(int)response.StatusCode}).");

               using var document = JsonDocument.Parse(await response.Content.ReadAsStringAsync(context.HttpContext.RequestAborted).ConfigureAwait(false));
               var (id, name) = ReadCurrentUser(document.RootElement)
                    ?? throw new AuthenticationFailureException("FFLogs did not return the user.");

               context.Identity!.AddClaim(new Claim(IdClaim, id, ClaimValueTypes.Integer, context.Options.ClaimsIssuer));
               context.Identity.AddClaim(new Claim(NameClaim, name, ClaimValueTypes.String, context.Options.ClaimsIssuer));
          }

          /// <summary>
          /// FFLogs' user tokens last 360 days, the cookie at most 30 unused: the refresh token FFLogs
          /// gives with them is never needed, and in the cookie it would only let a stolen cookie
          /// make new tokens. It is not kept.
          /// </summary>
          public static void DropRefreshToken(AuthenticationProperties properties)
          {
               var tokens = properties.GetTokens().ToList();
               if (tokens.RemoveAll(token => token.Name == "refresh_token") > 0)
                    properties.StoreTokens(tokens);
          }

          /// <summary>The id and name of data.userData.currentUser, or null when the answer has none.</summary>
          public static (string Id, string Name)? ReadCurrentUser(JsonElement root)
          {
               if (root.ValueKind == JsonValueKind.Object
                   && root.TryGetProperty("data", out var data) && data.ValueKind == JsonValueKind.Object
                   && data.TryGetProperty("userData", out var userData) && userData.ValueKind == JsonValueKind.Object
                   && userData.TryGetProperty("currentUser", out var user) && user.ValueKind == JsonValueKind.Object
                   && user.TryGetProperty("id", out var id) && id.ValueKind == JsonValueKind.Number
                   && user.TryGetProperty("name", out var name) && name.ValueKind == JsonValueKind.String
                   && !string.IsNullOrEmpty(name.GetString()))
                    return (id.GetRawText(), name.GetString());
               return null;
          }

          public static HttpRequestMessage GraphQlRequest(string url, string accessToken, string query, object variables = null)
          {
               var body = JsonSerializer.Serialize(new Dictionary<string, object> { ["query"] = query, ["variables"] = variables });
               var request = new HttpRequestMessage(HttpMethod.Post, url)
               {
                    Content = new StringContent(body, Encoding.UTF8, "application/json")
               };
               request.Headers.Accept.Add(new MediaTypeWithQualityHeaderValue("application/json"));
               request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", accessToken);
               return request;
          }

          /// <summary>
          /// The token request of the code flow as FFLogs documents it: the client id and secret in
          /// HTTP basic auth, as curl -u sends them, and the PKCE verifier when there is one.
          /// </summary>
          public static HttpRequestMessage TokenRequest(OAuthOptions options, string code, string redirectUri, string codeVerifier)
          {
               var parameters = new Dictionary<string, string>
               {
                    ["grant_type"] = "authorization_code",
                    ["code"] = code,
                    ["redirect_uri"] = redirectUri,
               };
               if (!string.IsNullOrEmpty(codeVerifier))
                    parameters[OAuthConstants.CodeVerifierKey] = codeVerifier;

               var request = new HttpRequestMessage(HttpMethod.Post, options.TokenEndpoint)
               {
                    Content = new FormUrlEncodedContent(parameters)
               };
               request.Headers.Accept.Add(new MediaTypeWithQualityHeaderValue("application/json"));
               request.Headers.Authorization = new AuthenticationHeaderValue("Basic",
                    Convert.ToBase64String(Encoding.UTF8.GetBytes(options.ClientId + ":" + options.ClientSecret)));
               return request;
          }

          /// <summary>True when the cookie holds no token, or one that expires within the margin.</summary>
          public static bool TokenExpired(AuthenticationProperties properties, DateTimeOffset now)
          {
               if (string.IsNullOrEmpty(properties?.GetTokenValue("access_token")))
                    return true;
               var expiresAt = properties.GetTokenValue("expires_at");
               return expiresAt != null
                      && DateTimeOffset.TryParse(expiresAt, CultureInfo.InvariantCulture, DateTimeStyles.RoundtripKind, out var at)
                      && at <= now + ExpiryMargin;
          }

          /// <summary>
          /// A path of this site to go back to, or "/": never another site (//evil.example,
          /// /\evil.example), nor the callback itself.
          /// </summary>
          public static string SafeReturnUrl(string url)
          {
               if (string.IsNullOrEmpty(url) || url.Length > 2048 || url[0] != '/'
                   || url.Contains('\\') || url.Any(char.IsControl)
                   || (url.Length > 1 && url[1] == '/')
                   || url.StartsWith(CallbackPath.Value!, StringComparison.OrdinalIgnoreCase))
                    return "/";
               return url;
          }

          public static string WithStatus(string url, string status) =>
               QueryHelpers.AddQueryString(url, StatusParameter, status);

          /// <summary>True when the request carries the header of the site's own calls.</summary>
          public static bool HasRequestHeader(HttpRequest request) =>
               request.Headers.TryGetValue(RequestHeader, out var value) && value == "1";

          /// <summary>
          /// In development only, the names of the token answer's fields, and its lifetime: whether
          /// FFLogs gives a refresh token is not documented. Never the values.
          /// </summary>
          private static void LogTokenShape(OAuthCreatingTicketContext context)
          {
               if (!context.HttpContext.RequestServices.GetRequiredService<IHostEnvironment>().IsDevelopment())
                    return;
               var root = context.TokenResponse.Response?.RootElement;
               var fields = root is { ValueKind: JsonValueKind.Object } r
                    ? string.Join(", ", r.EnumerateObject().Select(p => p.Name).OrderBy(n => n, StringComparer.Ordinal))
                    : "";
               Logger(context.HttpContext).LogInformation(
                    "FFLogs user token: fields {Fields}, expires_in {ExpiresIn}, refresh token {HasRefresh}",
                    fields, context.TokenResponse.ExpiresIn, !string.IsNullOrEmpty(context.RefreshToken));
          }

          private static ILogger Logger(HttpContext context) =>
               context.RequestServices.GetRequiredService<ILoggerFactory>().CreateLogger(typeof(FFLogsAuthentication).FullName!);
     }

     /// <summary>
     /// The OAuth handler, changed in two ways for FFLogs: the token request sends the client in
     /// basic auth, as FFLogs documents it (the stock handler puts it in the form), and the
     /// callback is built from FFLogs:PublicOrigin when it is set.
     /// </summary>
     public sealed class FFLogsOAuthHandler : OAuthHandler<OAuthOptions>
     {
          private readonly FFLogsSettings _settings;

          public FFLogsOAuthHandler(IOptionsMonitor<OAuthOptions> options, ILoggerFactory logger, UrlEncoder encoder,
               FFLogsSettings settings) : base(options, logger, encoder)
          {
               _settings = settings;
          }

          protected override string BuildChallengeUrl(AuthenticationProperties properties, string redirectUri) =>
               base.BuildChallengeUrl(properties, PublicRedirectUri(redirectUri));

          protected override async Task<OAuthTokenResponse> ExchangeCodeAsync(OAuthCodeExchangeContext context)
          {
               // the verifier was kept with the state; it is not to end up in the cookie
               context.Properties.Items.TryGetValue(OAuthConstants.CodeVerifierKey, out var codeVerifier);
               context.Properties.Items.Remove(OAuthConstants.CodeVerifierKey);

               using var request = FFLogsAuthentication.TokenRequest(Options, context.Code, PublicRedirectUri(context.RedirectUri), codeVerifier);
               using var response = await Backchannel.SendAsync(request, Context.RequestAborted).ConfigureAwait(false);
               if (!response.IsSuccessStatusCode)
                    return OAuthTokenResponse.Failed(new AuthenticationFailureException(
                         $"FFLogs refused the authorization code ({(int)response.StatusCode})."));

               var body = await response.Content.ReadAsStringAsync(Context.RequestAborted).ConfigureAwait(false);
               return OAuthTokenResponse.Success(JsonDocument.Parse(body));
          }

          private string PublicRedirectUri(string fromRequest) =>
               _settings.PublicOrigin == null ? fromRequest : _settings.PublicOrigin + Options.CallbackPath;
     }
}
