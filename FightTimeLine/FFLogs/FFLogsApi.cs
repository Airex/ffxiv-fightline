using System;
using System.Collections.Generic;
using System.Net;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using System.Threading;
using System.Threading.RateLimiting;
using System.Threading.Tasks;
using FightTimeLine.Auth;
using Microsoft.Extensions.Logging;

namespace FightTimeLine.FFLogs
{
     public enum FFLogsOutcome
     {
          Ok,
          /// <summary>FFLogs refused the token: expired, or the user removed the site's access.</summary>
          Unauthorized,
          /// <summary>FFLogs' points for the hour are spent.</summary>
          RateLimited,
          /// <summary>FFLogs could not be reached, or answered with an error.</summary>
          Failed,
     }

     /// <summary>What a GraphQL call to FFLogs gave: its data, or why there is none.</summary>
     public sealed class FFLogsResult
     {
          public FFLogsOutcome Outcome { get; private init; }
          /// <summary>The "data" of the answer, when <see cref="Outcome"/> is Ok.</summary>
          public JsonElement Data { get; private init; }
          /// <summary>FFLogs' first error message, also with data (a report it does not show, ...).</summary>
          public string Message { get; private init; }
          public TimeSpan? RetryAfter { get; private init; }

          public static FFLogsResult Ok(JsonElement data, string message = null) =>
               new FFLogsResult { Outcome = FFLogsOutcome.Ok, Data = data, Message = message };
          public static FFLogsResult Unauthorized() => new FFLogsResult { Outcome = FFLogsOutcome.Unauthorized };
          public static FFLogsResult RateLimited(TimeSpan? retryAfter) =>
               new FFLogsResult { Outcome = FFLogsOutcome.RateLimited, RetryAfter = retryAfter };
          public static FFLogsResult Failed(string message) => new FFLogsResult { Outcome = FFLogsOutcome.Failed, Message = message };
     }

     /// <summary>
     /// FFLogs' v2 GraphQL API: the user API with the token of the browser's cookie, the client API
     /// with the site's own token. Tokens are never logged.
     /// </summary>
     public sealed class FFLogsApi
     {
          private readonly HttpClient _http;
          private readonly FFLogsSettings _settings;
          private readonly FFLogsAppToken _appToken;
          private readonly ILogger<FFLogsApi> _logger;

          public FFLogsApi(HttpClient http, FFLogsSettings settings, FFLogsAppToken appToken, ILogger<FFLogsApi> logger)
          {
               _http = http ?? throw new ArgumentNullException(nameof(http));
               _settings = settings ?? throw new ArgumentNullException(nameof(settings));
               _appToken = appToken ?? throw new ArgumentNullException(nameof(appToken));
               _logger = logger ?? throw new ArgumentNullException(nameof(logger));
          }

          /// <summary>A query as the connected user: their private reports and characters too.</summary>
          public Task<FFLogsResult> UserQueryAsync(string accessToken, string query, object variables, CancellationToken cancellationToken) =>
               SendAsync(_settings.BaseUrl + "/api/v2/user", accessToken, query, variables, cancellationToken);

          /// <summary>A query as the site: public data only.</summary>
          public async Task<FFLogsResult> ClientQueryAsync(string query, object variables, CancellationToken cancellationToken)
          {
               var token = await _appToken.GetAsync(cancellationToken).ConfigureAwait(false);
               if (token == null)
                    return FFLogsResult.Failed("No token for the site's FFLogs client");
               var result = await SendAsync(_settings.BaseUrl + "/api/v2/client", token, query, variables, cancellationToken).ConfigureAwait(false);
               if (result.Outcome != FFLogsOutcome.Unauthorized)
                    return result;

               // the client's secret may have changed, or FFLogs dropped the token early: once more with a new one
               _appToken.Invalidate(token);
               token = await _appToken.GetAsync(cancellationToken).ConfigureAwait(false);
               if (token == null)
                    return FFLogsResult.Failed("No token for the site's FFLogs client");
               result = await SendAsync(_settings.BaseUrl + "/api/v2/client", token, query, variables, cancellationToken).ConfigureAwait(false);
               return result.Outcome == FFLogsOutcome.Unauthorized ? FFLogsResult.Failed("FFLogs refused the site's token") : result;
          }

          private async Task<FFLogsResult> SendAsync(string url, string token, string query, object variables, CancellationToken cancellationToken)
          {
               using var request = FFLogsAuthentication.GraphQlRequest(url, token, query, variables);
               HttpResponseMessage response;
               try
               {
                    response = await _http.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, cancellationToken).ConfigureAwait(false);
               }
               catch (HttpRequestException exception)
               {
                    _logger.LogWarning("FFLogs could not be reached: {Reason}", exception.Message);
                    return FFLogsResult.Failed("FFLogs could not be reached");
               }
               catch (TaskCanceledException) when (!cancellationToken.IsCancellationRequested)
               {
                    _logger.LogWarning("FFLogs did not answer in time");
                    return FFLogsResult.Failed("FFLogs did not answer in time");
               }

               using (response)
               {
                    if (response.StatusCode == HttpStatusCode.Unauthorized)
                         return FFLogsResult.Unauthorized();
                    if (response.StatusCode == HttpStatusCode.TooManyRequests)
                         return FFLogsResult.RateLimited(RetryAfter(response.Headers.RetryAfter));
                    if (!response.IsSuccessStatusCode)
                    {
                         _logger.LogWarning("FFLogs answered {Status}", (int)response.StatusCode);
                         return FFLogsResult.Failed($"FFLogs answered {(int)response.StatusCode}");
                    }

                    try
                    {
                         await using var stream = await response.Content.ReadAsStreamAsync(cancellationToken).ConfigureAwait(false);
                         using var document = await JsonDocument.ParseAsync(stream, cancellationToken: cancellationToken).ConfigureAwait(false);
                         var result = Interpret(document.RootElement);
                         if (result.Message != null)
                              _logger.LogInformation("FFLogs: {Message}", result.Message);
                         return result;
                    }
                    catch (JsonException)
                    {
                         _logger.LogWarning("FFLogs answered with something that is not JSON");
                         return FFLogsResult.Failed("FFLogs answered with something that is not JSON");
                    }
               }
          }

          /// <summary>
          /// A GraphQL answer: its data, kept also when FFLogs adds errors (a report it does not show
          /// comes as a null report and an error), unless the error is about the token.
          /// </summary>
          public static FFLogsResult Interpret(JsonElement root)
          {
               string message = null;
               if (root.ValueKind == JsonValueKind.Object
                   && root.TryGetProperty("errors", out var errors) && errors.ValueKind == JsonValueKind.Array
                   && errors.GetArrayLength() > 0)
               {
                    var first = errors[0];
                    message = first.ValueKind == JsonValueKind.Object && first.TryGetProperty("message", out var text)
                                                                       && text.ValueKind == JsonValueKind.String
                         ? text.GetString()
                         : "FFLogs answered with an error";
                    if (message!.Contains("Unauthenticated", StringComparison.OrdinalIgnoreCase))
                         return FFLogsResult.Unauthorized();
               }

               if (root.ValueKind == JsonValueKind.Object
                   && root.TryGetProperty("data", out var data) && data.ValueKind == JsonValueKind.Object)
                    return FFLogsResult.Ok(data.Clone(), message);
               return FFLogsResult.Failed(message ?? "FFLogs answered without data");
          }

          private static TimeSpan? RetryAfter(RetryConditionHeaderValue header)
          {
               if (header?.Delta is { } delta)
                    return delta;
               if (header?.Date is { } date)
               {
                    var wait = date - DateTimeOffset.UtcNow;
                    return wait > TimeSpan.Zero ? wait : TimeSpan.Zero;
               }
               return null;
          }
     }

     /// <summary>
     /// The site's own FFLogs token (client credentials), for public data such as the zones. It lasts
     /// 360 days; it is kept in memory only and asked for again when it is about to expire.
     /// </summary>
     public sealed class FFLogsAppToken
     {
          public const string HttpClientName = "FFLogsToken";

          private static readonly TimeSpan Margin = TimeSpan.FromMinutes(5);

          private readonly IHttpClientFactory _httpClientFactory;
          private readonly FFLogsSettings _settings;
          private readonly TimeProvider _time;
          private readonly ILogger<FFLogsAppToken> _logger;
          private readonly SemaphoreSlim _lock = new SemaphoreSlim(1, 1);
          private string _token;
          private DateTimeOffset _expiresAt;

          public FFLogsAppToken(IHttpClientFactory httpClientFactory, FFLogsSettings settings, ILogger<FFLogsAppToken> logger)
               : this(httpClientFactory, settings, logger, TimeProvider.System)
          {
          }

          public FFLogsAppToken(IHttpClientFactory httpClientFactory, FFLogsSettings settings, ILogger<FFLogsAppToken> logger, TimeProvider time)
          {
               _httpClientFactory = httpClientFactory;
               _settings = settings;
               _logger = logger;
               _time = time;
          }

          /// <summary>The token, or null when FFLogs gives none.</summary>
          public async Task<string> GetAsync(CancellationToken cancellationToken)
          {
               var token = Current();
               if (token != null)
                    return token;

               await _lock.WaitAsync(cancellationToken).ConfigureAwait(false);
               try
               {
                    token = Current();
                    if (token != null)
                         return token;

                    using var request = new HttpRequestMessage(HttpMethod.Post, _settings.BaseUrl + "/oauth/token")
                    {
                         Content = new FormUrlEncodedContent(new Dictionary<string, string> { ["grant_type"] = "client_credentials" })
                    };
                    request.Headers.Accept.Add(new MediaTypeWithQualityHeaderValue("application/json"));
                    request.Headers.Authorization = new AuthenticationHeaderValue("Basic",
                         Convert.ToBase64String(Encoding.UTF8.GetBytes(_settings.ClientId + ":" + _settings.ClientSecret)));

                    using var response = await _httpClientFactory.CreateClient(HttpClientName)
                         .SendAsync(request, cancellationToken).ConfigureAwait(false);
                    if (!response.IsSuccessStatusCode)
                    {
                         _logger.LogWarning("FFLogs refused the site's client credentials ({Status})", (int)response.StatusCode);
                         return null;
                    }

                    using var document = JsonDocument.Parse(await response.Content.ReadAsStringAsync(cancellationToken).ConfigureAwait(false));
                    var root = document.RootElement;
                    if (!root.TryGetProperty("access_token", out var accessToken) || accessToken.ValueKind != JsonValueKind.String)
                         return null;
                    var lifetime = root.TryGetProperty("expires_in", out var expiresIn) && expiresIn.TryGetInt64(out var seconds)
                         ? TimeSpan.FromSeconds(seconds)
                         : TimeSpan.FromHours(1);
                    _token = accessToken.GetString();
                    _expiresAt = _time.GetUtcNow() + lifetime;
                    return _token;
               }
               catch (Exception exception) when (exception is HttpRequestException or JsonException
                                                     or TaskCanceledException && !cancellationToken.IsCancellationRequested)
               {
                    _logger.LogWarning("The site's FFLogs token could not be had: {Reason}", exception.Message);
                    return null;
               }
               finally
               {
                    _lock.Release();
               }
          }

          /// <summary>Forgets the token, when FFLogs refused it.</summary>
          public void Invalidate(string token)
          {
               if (token != null && token == _token)
                    _token = null;
          }

          private string Current()
          {
               var token = _token;
               return token != null && _expiresAt > _time.GetUtcNow() + Margin ? token : null;
          }
     }

     /// <summary>
     /// How many calls of the FFLogs api one FFLogs user may make, per instance of the server. FFLogs
     /// spends the user's points first and the site's after them: without this, one user could
     /// spend the site's points for everyone. By user, not by address: behind the load balancer,
     /// every request comes from the same one.
     /// </summary>
     public sealed class FFLogsUserLimiter : IDisposable
     {
          /// <summary>Enough for importing a long fight several times over (one call per page of events).</summary>
          public const int DefaultPermits = 300;
          public static readonly TimeSpan DefaultWindow = TimeSpan.FromMinutes(10);

          private readonly PartitionedRateLimiter<string> _limiter;

          public FFLogsUserLimiter() : this(DefaultPermits, DefaultWindow)
          {
          }

          public FFLogsUserLimiter(int permits, TimeSpan window)
          {
               _limiter = PartitionedRateLimiter.Create<string, string>(user =>
                    RateLimitPartition.GetSlidingWindowLimiter(user, _ => new SlidingWindowRateLimiterOptions
                    {
                         PermitLimit = permits,
                         Window = window,
                         SegmentsPerWindow = 10,
                         QueueLimit = 0,
                         AutoReplenishment = true,
                    }));
          }

          public bool TryAcquire(string user)
          {
               using var lease = _limiter.AttemptAcquire(user ?? "");
               return lease.IsAcquired;
          }

          public void Dispose() => _limiter.Dispose();
     }
}
