using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Text.Json;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using FightTimeLine.Auth;
using FightTimeLine.DataModels;
using FightTimeLine.FFLogs;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Caching.Memory;

namespace FightTimeLine.Controllers
{
     /// <summary>
     /// The FFLogs data the page needs, fetched by the server with the token of the browser's
     /// FFLogs cookie, which the page never sees. Each call sends one of the fixed queries of
     /// <see cref="FFLogsQueries"/> and answers FFLogs' data as it is (the page maps it), never
     /// cached here: reports may be private. Only the zones, public, are fetched with the site's
     /// own token and kept for a day.
     /// </summary>
     [Route("api/fflogs")]
     public class FFLogsController : Controller
     {
          /// <summary>A report code: 16 letters and digits, as in fflogs.com/reports/...</summary>
          private static readonly Regex ReportCode = new Regex("^[A-Za-z0-9]{16}$", RegexOptions.CultureInvariant);

          /// <summary>A server slug as FFLogs writes them: lower case, letters of any script, digits, ' and -.</summary>
          private static readonly Regex ServerSlug = new Regex(@"^[\p{Ll}\p{Lo}\p{N}'-]{1,40}$", RegexOptions.CultureInvariant);

          private static readonly Regex Region = new Regex("^[A-Z]{2,3}$", RegexOptions.CultureInvariant);

          /// <summary>The longest filter expression: the page lists every ability of the party's jobs.</summary>
          public const int MaxFilterLength = 32 * 1024;

          /// <summary>Report times are milliseconds from the report's start; reports last days at most.</summary>
          private const double MaxReportTime = 1e11;

          private const string ZonesCacheKey = "fflogs:zones";
          public static readonly TimeSpan ZonesLifetime = TimeSpan.FromDays(1);
          private static readonly SemaphoreSlim ZonesLock = new SemaphoreSlim(1, 1);

          private readonly FFLogsApi _api;
          private readonly FFLogsSettings _settings;
          private readonly FFLogsUserLimiter _limiter;
          private readonly IMemoryCache _cache;

          public FFLogsController(FFLogsApi api, FFLogsSettings settings, FFLogsUserLimiter limiter, IMemoryCache cache)
          {
               _api = api ?? throw new ArgumentNullException(nameof(api));
               _settings = settings ?? throw new ArgumentNullException(nameof(settings));
               _limiter = limiter ?? throw new ArgumentNullException(nameof(limiter));
               _cache = cache ?? throw new ArgumentNullException(nameof(cache));
          }

          private CancellationToken Aborted => HttpContext.RequestAborted;

          /// <summary>A report's fights, actors, abilities and phases: <c>reportData.report</c>.</summary>
          [HttpGet("reports/{code}/fights")]
          public async Task<IActionResult> Fights(string code, [FromQuery] bool translate = true)
          {
               if (Refused() is { } refused)
                    return refused;
               if (!IsReportCode(code))
                    return Invalid();
               var (token, problem) = await ConnectedAsync().ConfigureAwait(false);
               if (problem != null)
                    return problem;

               var result = await _api.UserQueryAsync(token, FFLogsQueries.Fights, new Dictionary<string, object>
               {
                    ["code"] = code,
                    ["translate"] = translate,
               }, Aborted).ConfigureAwait(false);
               return await AnswerAsync(result, "reportData", "report").ConfigureAwait(false);
          }

          /// <summary>
          /// A page of a fight's events: <c>{ data, nextPageTimestamp }</c>. A POST because the filter
          /// is too long for an address.
          /// </summary>
          [HttpPost("reports/{code}/events")]
          [RequestSizeLimit(64 * 1024)]
          public async Task<IActionResult> Events(string code, [FromBody] FFLogsEventsRequest request)
          {
               if (Refused() is { } refused)
                    return refused;
               if (!IsReportCode(code) || !IsValid(request, out var hostility))
                    return Invalid();
               var (token, problem) = await ConnectedAsync().ConfigureAwait(false);
               if (problem != null)
                    return problem;

               var result = await _api.UserQueryAsync(token, FFLogsQueries.Events, new Dictionary<string, object>
               {
                    ["code"] = code,
                    ["fight"] = request.Fight,
                    ["start"] = request.Start,
                    ["end"] = request.End,
                    ["filter"] = request.Filter ?? "",
                    ["translate"] = request.Translate,
                    ["hostility"] = hostility,
                    ["resources"] = request.Resources,
               }, Aborted).ConfigureAwait(false);
               return await AnswerAsync(result, "reportData", "report", "events").ConfigureAwait(false);
          }

          /// <summary>The characters claimed on the connected FFLogs account.</summary>
          [HttpGet("characters")]
          public async Task<IActionResult> Characters()
          {
               if (Refused() is { } refused)
                    return refused;
               var (token, problem) = await ConnectedAsync().ConfigureAwait(false);
               if (problem != null)
                    return problem;

               var result = await _api.UserQueryAsync(token, FFLogsQueries.Characters, null, Aborted).ConfigureAwait(false);
               if (result.Outcome != FFLogsOutcome.Ok)
                    return await FailureAsync(result).ConfigureAwait(false);
               var characters = At(result.Data, "userData", "currentUser", "characters");
               return Raw(characters is { ValueKind: JsonValueKind.Array } list ? list.GetRawText() : "[]");
          }

          /// <summary>
          /// The latest parses of a character, chosen by its FFLogs id (one of <see cref="Characters"/>)
          /// or by name, server slug and region. The user's private logs are included.
          /// </summary>
          [HttpGet("parses")]
          public async Task<IActionResult> Parses([FromQuery] int? characterId, [FromQuery] string name,
               [FromQuery] string server, [FromQuery] string region)
          {
               if (Refused() is { } refused)
                    return refused;
               var lookup = ParsesLookup(characterId, name, server, region);
               if (lookup == null)
                    return Invalid();
               var (token, problem) = await ConnectedAsync().ConfigureAwait(false);
               if (problem != null)
                    return problem;

               var found = await _api.UserQueryAsync(token, FFLogsQueries.Character, lookup, Aborted).ConfigureAwait(false);
               if (found.Outcome != FFLogsOutcome.Ok)
                    return await FailureAsync(found).ConfigureAwait(false);
               var character = At(found.Data, "characterData", "character");
               if (character is not { ValueKind: JsonValueKind.Object } c
                   || !c.TryGetProperty("id", out var idElement) || !idElement.TryGetInt32(out var id))
                    return NotFoundError(found.Message);
               if (c.TryGetProperty("hidden", out var hidden) && hidden.ValueKind == JsonValueKind.True
                   || !c.TryGetProperty("zoneRankings", out var zoneRankings))
                    return Json(Array.Empty<FFLogsParse>());

               var encounters = FFLogsQueries.RankedEncounters(zoneRankings);
               if (encounters.Count == 0)
                    return Json(Array.Empty<FFLogsParse>());

               var (query, variables) = FFLogsQueries.EncounterRankings(id, encounters.Select(e => e.Id).ToList());
               var rankings = await _api.UserQueryAsync(token, query, variables, Aborted).ConfigureAwait(false);
               if (rankings.Outcome != FFLogsOutcome.Ok)
                    return await FailureAsync(rankings).ConfigureAwait(false);
               var ranked = At(rankings.Data, "characterData", "character");
               NoStore();
               return Json(ranked is { } r ? FFLogsQueries.Parses(r, encounters) : new List<FFLogsParse>());
          }

          /// <summary>Every zone with its encounters. Public data: the site's token, kept for a day.</summary>
          [HttpGet("zones")]
          public async Task<IActionResult> Zones()
          {
               if (Refused() is { } refused)
                    return refused;

               if (!_cache.TryGetValue(ZonesCacheKey, out string zones))
               {
                    await ZonesLock.WaitAsync(Aborted).ConfigureAwait(false);
                    try
                    {
                         if (!_cache.TryGetValue(ZonesCacheKey, out zones))
                         {
                              var result = await _api.ClientQueryAsync(FFLogsQueries.Zones, null, Aborted).ConfigureAwait(false);
                              if (result.Outcome != FFLogsOutcome.Ok)
                                   return await FailureAsync(result).ConfigureAwait(false);
                              if (At(result.Data, "worldData", "zones") is not { ValueKind: JsonValueKind.Array } list)
                                   return Unavailable(result.Message);
                              zones = list.GetRawText();
                              _cache.Set(ZonesCacheKey, zones, ZonesLifetime);
                         }
                    }
                    finally
                    {
                         ZonesLock.Release();
                    }
               }

               Response.Headers.CacheControl = "public, max-age=3600";
               return Content(zones, "application/json");
          }

          // ---- checks ----

          /// <summary>No FFLogs client, or a call that is not the page's own: refused before anything else.</summary>
          private IActionResult Refused()
          {
               if (!_settings.IsConfigured)
                    return NotFound(new FFLogsError { Error = FFLogsError.NotConfigured });
               if (!FFLogsAuthentication.HasRequestHeader(Request))
                    return BadRequest(new FFLogsError { Error = FFLogsError.MissingRequestHeader });
               return null;
          }

          /// <summary>The token of the browser's FFLogs cookie, once the user is within the site's limit.</summary>
          private async Task<(string Token, IActionResult Problem)> ConnectedAsync()
          {
               var authentication = await HttpContext.AuthenticateAsync(FFLogsAuthentication.CookieScheme).ConfigureAwait(false);
               var token = authentication.Succeeded ? authentication.Properties?.GetTokenValue("access_token") : null;
               var user = authentication.Principal?.FindFirst(FFLogsAuthentication.IdClaim)?.Value;
               if (string.IsNullOrEmpty(token) || string.IsNullOrEmpty(user))
                    return (null, Error(StatusCodes.Status401Unauthorized, FFLogsError.NotConnected));
               if (!_limiter.TryAcquire(user))
                    return (null, RateLimited(TimeSpan.FromMinutes(1)));
               return (token, null);
          }

          public static bool IsReportCode(string code) => code != null && ReportCode.IsMatch(code);

          public static bool IsValid(FFLogsEventsRequest request, out string hostility)
          {
               hostility = null;
               if (request == null
                   || request.Fight < 1 || request.Fight > 100_000
                   || !double.IsFinite(request.Start) || !double.IsFinite(request.End)
                   || request.Start < 0 || request.End < request.Start || request.End > MaxReportTime
                   || (request.Filter?.Length ?? 0) > MaxFilterLength
                   || (request.Filter?.Any(ch => char.IsControl(ch) && ch != '\n' && ch != '\r' && ch != '\t') ?? false))
                    return false;
               hostility = request.Hostility?.ToLowerInvariant() switch
               {
                    null or "" or "friendlies" => "Friendlies",
                    "enemies" => "Enemies",
                    _ => null,
               };
               return hostility != null;
          }

          /// <summary>The variables of <see cref="FFLogsQueries.Character"/>, or null when the lookup is not valid.</summary>
          public static Dictionary<string, object> ParsesLookup(int? characterId, string name, string server, string region)
          {
               if (characterId != null)
                    return characterId > 0 && name == null && server == null && region == null
                         ? new Dictionary<string, object> { ["id"] = characterId.Value }
                         : null;

               name = name?.Trim();
               // FFLogs' slugs are the server's name in lower case without spaces ("Raiden" is "raiden")
               server = server?.Trim().Replace(" ", "").ToLowerInvariant();
               region = region?.Trim().ToUpperInvariant();
               if (string.IsNullOrEmpty(name) || name.Length > 64 || name.Any(char.IsControl)
                   || server == null || !ServerSlug.IsMatch(server)
                   || region == null || !Region.IsMatch(region))
                    return null;
               return new Dictionary<string, object> { ["name"] = name, ["server"] = server, ["region"] = region };
          }

          // ---- answers ----

          /// <summary>The part of the data at <paramref name="path"/>, as FFLogs gave it; a null there is "not found".</summary>
          private async Task<IActionResult> AnswerAsync(FFLogsResult result, params string[] path)
          {
               if (result.Outcome != FFLogsOutcome.Ok)
                    return await FailureAsync(result).ConfigureAwait(false);
               var value = At(result.Data, path);
               if (value is not { ValueKind: JsonValueKind.Object } found)
                    return NotFoundError(result.Message);
               return Raw(found.GetRawText());
          }

          private async Task<IActionResult> FailureAsync(FFLogsResult result)
          {
               switch (result.Outcome)
               {
                    case FFLogsOutcome.Unauthorized:
                         // the token is no good any more (the user removed the site on FFLogs): forget it
                         await HttpContext.SignOutAsync(FFLogsAuthentication.CookieScheme).ConfigureAwait(false);
                         return Error(StatusCodes.Status401Unauthorized, FFLogsError.NotConnected);
                    case FFLogsOutcome.RateLimited:
                         return RateLimited(result.RetryAfter);
                    default:
                         return Unavailable(null);
               }
          }

          private IActionResult Raw(string json)
          {
               NoStore();
               return Content(json, "application/json");
          }

          private void NoStore() => Response.Headers.CacheControl = "no-store";

          private IActionResult Invalid() => Error(StatusCodes.Status400BadRequest, FFLogsError.InvalidRequest);

          private IActionResult NotFoundError(string message) =>
               Error(StatusCodes.Status404NotFound, FFLogsError.NotFound, message);

          private IActionResult Unavailable(string message) =>
               Error(StatusCodes.Status502BadGateway, FFLogsError.Unavailable, message);

          private IActionResult RateLimited(TimeSpan? retryAfter)
          {
               if (retryAfter is { } wait)
                    Response.Headers.RetryAfter = Math.Max(1, (int)Math.Ceiling(wait.TotalSeconds)).ToString(CultureInfo.InvariantCulture);
               return Error(StatusCodes.Status429TooManyRequests, FFLogsError.RateLimited);
          }

          private IActionResult Error(int status, string error, string message = null)
          {
               NoStore();
               return StatusCode(status, new FFLogsError { Error = error, Message = message });
          }

          private static JsonElement? At(JsonElement element, params string[] path)
          {
               foreach (var name in path)
               {
                    if (element.ValueKind != JsonValueKind.Object || !element.TryGetProperty(name, out element))
                         return null;
               }
               return element;
          }
     }
}
