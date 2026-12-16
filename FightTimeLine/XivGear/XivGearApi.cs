using System;
using System.Collections.Generic;
using System.Net;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Text.Json;
using System.Threading;
using System.Threading.RateLimiting;
using System.Threading.Tasks;
using FightTimeLine.DataModels;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;

namespace FightTimeLine.XivGear
{
     public enum XivGearOutcome
     {
          Ok,
          /// <summary>xivgear has no such sheet, or none with a set to use.</summary>
          NotFound,
          /// <summary>Too many calls: xivgear's limit, or the site's own for an hour.</summary>
          RateLimited,
          /// <summary>xivgear could not be reached, or answered with an error.</summary>
          Failed,
     }

     /// <summary>What a call to xivgear gave: a sheet, or why there is none.</summary>
     public sealed class XivGearResult
     {
          public XivGearOutcome Outcome { get; private init; }
          /// <summary>The sheet, when <see cref="Outcome"/> is Ok.</summary>
          public XivGearSheet Sheet { get; private init; }
          public TimeSpan? RetryAfter { get; private init; }
          /// <summary>
          /// Whether xivgear itself said so: asking again at once would give the same. Not so for a
          /// timeout, a host out of reach or the site's own limit.
          /// </summary>
          public bool Answered { get; private init; }

          public static XivGearResult Ok(XivGearSheet sheet) =>
               new XivGearResult { Outcome = XivGearOutcome.Ok, Sheet = sheet, Answered = true };
          public static XivGearResult NotFound() =>
               new XivGearResult { Outcome = XivGearOutcome.NotFound, Answered = true };
          public static XivGearResult RateLimited(TimeSpan? retryAfter, bool answered) =>
               new XivGearResult { Outcome = XivGearOutcome.RateLimited, RetryAfter = retryAfter, Answered = answered };
          public static XivGearResult Failed(bool answered) =>
               new XivGearResult { Outcome = XivGearOutcome.Failed, Answered = answered };
     }

     public static class XivGearServices
     {
          /// <summary>The client of xivgear's api, its limits and its cache.</summary>
          public static IServiceCollection AddXivGear(this IServiceCollection services)
          {
               services.AddMemoryCache();
               services.AddSingleton<XivGearGate>();
               services.AddSingleton<XivGearCache>();
               services.AddHttpClient<XivGearApi>(client =>
                    {
                         client.Timeout = TimeSpan.FromSeconds(20);
                         client.MaxResponseContentBufferSize = XivGearApi.MaxAnswerSize;
                         client.DefaultRequestHeaders.UserAgent.ParseAdd(XivGearApi.UserAgent);
                    })
                    .ConfigurePrimaryHttpMessageHandler(XivGearApi.NewHandler)
                    // they would log the address: it names the user's sheet
                    .RemoveAllLoggers();
               return services;
          }
     }

     /// <summary>
     /// The gear sets of xivgear.app, a gear planner of the community. The browser never calls it:
     /// the server does, at one fixed address, and gives the page only the stats it uses.
     /// </summary>
     public sealed class XivGearApi
     {
          private const string Address = "https://api.xivgear.app/fulldata";

          /// <summary>xivgear asks callers to say who they are.</summary>
          public const string UserAgent = "FightTimeLine/1.0 (+https://www.ffxiv-fightline.com)";

          /// <summary>The largest answer read; a sheet is 20 to 80 KB.</summary>
          public const int MaxAnswerSize = 4 * 1024 * 1024;

          /// <summary>What a full party adds to the main stat, and to HP with it, in percent.</summary>
          public const int FullPartyBonus = 5;

          public const int MaxSets = 200;
          public const int MaxNameLength = 100;
          /// <summary>The last place in a sheet the page can keep a set by.</summary>
          public const int MaxIndex = 999;

          private readonly HttpClient _http;
          private readonly XivGearGate _gate;
          private readonly ILogger<XivGearApi> _logger;

          public XivGearApi(HttpClient http, XivGearGate gate, ILogger<XivGearApi> logger)
          {
               _http = http ?? throw new ArgumentNullException(nameof(http));
               _gate = gate ?? throw new ArgumentNullException(nameof(gate));
               _logger = logger ?? throw new ArgumentNullException(nameof(logger));
          }

          /// <summary>No redirects: the only address asked is the one above.</summary>
          public static HttpMessageHandler NewHandler() => new SocketsHttpHandler
          {
               AllowAutoRedirect = false,
               UseCookies = false,
               AutomaticDecompression = DecompressionMethods.All,
          };

          /// <summary>
          /// The sets of a sheet, with the 5% of a full party in their main stat and HP or without it.
          /// Not tied to one request: several may wait for the same answer. The client's timeout ends it.
          /// </summary>
          public async Task<XivGearResult> SheetAsync(string page, bool party)
          {
               using var pass = await _gate.EnterAsync().ConfigureAwait(false);
               if (pass.Refusal is { } refusal)
               {
                    _logger.LogWarning("xivgear is not asked: {Reason}", refusal);
                    return refusal == XivGearRefusal.HourlyLimit
                         ? XivGearResult.RateLimited(XivGearGate.LimitWait, answered: false)
                         : XivGearResult.Failed(answered: false);
               }

               var url = $"{Address}?page={Uri.EscapeDataString(page)}&partyBonus={(party ? FullPartyBonus : 0)}";
               try
               {
                    // read whole, within the client's timeout and size
                    using var response = await _http.GetAsync(url).ConfigureAwait(false);
                    if (!response.IsSuccessStatusCode)
                    {
                         _logger.LogInformation("xivgear answered {Status}", (int)response.StatusCode);
                         return response.StatusCode switch
                         {
                              // a sheet that does not exist is answered with 500, as a fault is
                              HttpStatusCode.NotFound or HttpStatusCode.BadRequest or HttpStatusCode.InternalServerError => XivGearResult.NotFound(),
                              HttpStatusCode.TooManyRequests => XivGearResult.RateLimited(RetryAfter(response.Headers.RetryAfter), answered: true),
                              _ => XivGearResult.Failed(answered: true),
                         };
                    }

                    await using var stream = await response.Content.ReadAsStreamAsync().ConfigureAwait(false);
                    using var document = await JsonDocument.ParseAsync(stream).ConfigureAwait(false);
                    var sheet = ReadSheet(document.RootElement, page);
                    return sheet.Sets.Count > 0 ? XivGearResult.Ok(sheet) : XivGearResult.NotFound();
               }
               catch (HttpRequestException exception)
               {
                    _logger.LogWarning("xivgear could not be reached: {Reason}", exception.HttpRequestError);
                    // an answer over the size stays over it
                    return XivGearResult.Failed(answered: exception.HttpRequestError == HttpRequestError.ConfigurationLimitExceeded);
               }
               catch (TaskCanceledException)
               {
                    _logger.LogWarning("xivgear did not answer in time");
                    return XivGearResult.Failed(answered: false);
               }
               catch (JsonException)
               {
                    _logger.LogWarning("xivgear answered with something that is not JSON");
                    return XivGearResult.Failed(answered: true);
               }
          }

          // ---- reading the answer ----

          /// <summary>
          /// The sets of xivgear's answer that have every stat. Headings ("separators") are left out, but
          /// a set keeps its place in the list with them: the number xivgear's own links use.
          /// </summary>
          public static XivGearSheet ReadSheet(JsonElement root, string page)
          {
               var sheet = new XivGearSheet { Page = page, Name = "" };
               if (root.ValueKind != JsonValueKind.Object)
                    return sheet;
               sheet.Name = Name(root) ?? "";
               if (!root.TryGetProperty("sets", out var sets) || sets.ValueKind != JsonValueKind.Array)
                    return sheet;

               var index = 0;
               foreach (var set in sets.EnumerateArray())
               {
                    if (index > MaxIndex || sheet.Sets.Count >= MaxSets)
                         break;
                    if (ReadSet(set, index) is { } read)
                         sheet.Sets.Add(read);
                    index++;
               }
               return sheet;
          }

          private static XivGearSet ReadSet(JsonElement set, int index)
          {
               if (set.ValueKind != JsonValueKind.Object
                   || set.TryGetProperty("isSeparator", out var separator) && separator.ValueKind == JsonValueKind.True
                   || !set.TryGetProperty("computedStats", out var computed) || computed.ValueKind != JsonValueKind.Object)
                    return null;

               var name = Name(set);
               var job = Text(computed, "job");
               if (name == null || string.IsNullOrEmpty(job) || job.Length > 10
                   || MainStat(computed) is not { } mainStat
                   || Whole(computed, "level") is not { } level
                   || Whole(computed, "wdPhys") is not { } physical
                   || Whole(computed, "wdMag") is not { } magical
                   || Whole(computed, "determination") is not { } determination
                   || Whole(computed, "crit") is not { } criticalHit
                   || Whole(computed, "dhit") is not { } directHit
                   || Whole(computed, "skillspeed") is not { } skillSpeed
                   || Whole(computed, "spellspeed") is not { } spellSpeed
                   || Whole(computed, "tenacity") is not { } tenacity
                   || Whole(computed, "hp") is not { } hp)
                    return null;

               return new XivGearSet
               {
                    Index = index,
                    Name = name,
                    Job = job,
                    Level = level,
                    Stats = new XivGearStats
                    {
                         // a tank's weapon has half of it as magic damage: the larger is the weapon's
                         WeaponDamage = Math.Max(physical, magical),
                         MainStat = mainStat,
                         Determination = determination,
                         CriticalHit = criticalHit,
                         DirectHit = directHit,
                         SkillSpeed = skillSpeed,
                         SpellSpeed = spellSpeed,
                         Tenacity = tenacity,
                         Hp = hp,
                    },
               };
          }

          private static int? MainStat(JsonElement computed)
          {
               if (!computed.TryGetProperty("jobStats", out var jobStats) || jobStats.ValueKind != JsonValueKind.Object)
                    return null;
               return Text(jobStats, "mainStat") is "strength" or "dexterity" or "intelligence" or "mind"
                    ? Whole(computed, Text(jobStats, "mainStat"))
                    : null;
          }

          private static string Name(JsonElement element)
          {
               var name = Text(element, "name");
               if (name == null || name.Length <= MaxNameLength)
                    return name;
               // not through the middle of a character of two units
               var length = char.IsHighSurrogate(name[MaxNameLength - 1]) ? MaxNameLength - 1 : MaxNameLength;
               return name[..length].Trim();
          }

          private static string Text(JsonElement element, string property) =>
               element.TryGetProperty(property, out var value) && value.ValueKind == JsonValueKind.String ? value.GetString()!.Trim() : null;

          private static int? Whole(JsonElement element, string property) =>
               element.TryGetProperty(property, out var value) && value.ValueKind == JsonValueKind.Number
               && value.TryGetDouble(out var number) && number >= 0 && number <= int.MaxValue && Math.Floor(number) == number
                    ? (int)number
                    : null;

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

     public enum XivGearRefusal
     {
          /// <summary>The calls of the hour are spent.</summary>
          HourlyLimit,
          /// <summary>The calls running now did not end in time for another.</summary>
          Busy,
     }

     /// <summary>
     /// How much the site asks of xivgear, per instance of the server. xivgear asks for at most 3
     /// calls at once and 1200 an hour; half of the hour's is used, as more than one instance can run.
     /// </summary>
     public sealed class XivGearGate : IDisposable
     {
          public const int DefaultAtOnce = 3;
          public const int DefaultPerHour = 600;
          /// <summary>How long to wait when the hour's calls are spent: some come back every 5 minutes.</summary>
          public static readonly TimeSpan LimitWait = TimeSpan.FromMinutes(5);
          private static readonly TimeSpan DefaultTurnWait = TimeSpan.FromSeconds(20);

          private readonly SemaphoreSlim _running;
          private readonly SlidingWindowRateLimiter _hour;
          private readonly TimeSpan _turnWait;

          public XivGearGate() : this(DefaultAtOnce, DefaultPerHour, DefaultTurnWait)
          {
          }

          public XivGearGate(int atOnce, int perHour, TimeSpan turnWait)
          {
               _running = new SemaphoreSlim(atOnce, atOnce);
               _turnWait = turnWait;
               _hour = new SlidingWindowRateLimiter(new SlidingWindowRateLimiterOptions
               {
                    PermitLimit = perHour,
                    Window = TimeSpan.FromHours(1),
                    SegmentsPerWindow = 12,
                    QueueLimit = 0,
                    AutoReplenishment = true,
               });
          }

          /// <summary>A call's turn, to dispose when the call is over; or why it may not be made.</summary>
          public async Task<Pass> EnterAsync()
          {
               using (var lease = _hour.AttemptAcquire())
               {
                    if (!lease.IsAcquired)
                         return new Pass(null, XivGearRefusal.HourlyLimit);
               }
               return await _running.WaitAsync(_turnWait).ConfigureAwait(false)
                    ? new Pass(_running, null)
                    : new Pass(null, XivGearRefusal.Busy);
          }

          public void Dispose()
          {
               _hour.Dispose();
               _running.Dispose();
          }

          public sealed class Pass : IDisposable
          {
               private SemaphoreSlim _held;

               internal Pass(SemaphoreSlim held, XivGearRefusal? refusal)
               {
                    _held = held;
                    Refusal = refusal;
               }

               public XivGearRefusal? Refusal { get; }

               public void Dispose() => Interlocked.Exchange(ref _held, null)?.Release();
          }
     }

     /// <summary>
     /// Keeps what xivgear answered, and makes one call of several for the same sheet at the same time.
     /// </summary>
     public sealed class XivGearCache
     {
          /// <summary>As long as xivgear lets its own answers be kept.</summary>
          public static readonly TimeSpan SheetLifetime = TimeSpan.FromHours(2);
          /// <summary>A job without a best-in-slot sheet is not asked for again and again.</summary>
          public static readonly TimeSpan FailureLifetime = TimeSpan.FromMinutes(5);

          private readonly IMemoryCache _cache;
          private readonly object _sync = new object();
          private readonly Dictionary<string, Task<XivGearResult>> _running = new Dictionary<string, Task<XivGearResult>>();

          public XivGearCache(IMemoryCache cache)
          {
               _cache = cache ?? throw new ArgumentNullException(nameof(cache));
          }

          /// <summary>
          /// The kept answer, the one on its way, or a new one from <paramref name="load"/>. A caller
          /// that leaves (<paramref name="cancellationToken"/>) does not end the call for the others.
          /// </summary>
          public Task<XivGearResult> GetAsync(string page, bool party, Func<Task<XivGearResult>> load, CancellationToken cancellationToken)
          {
               var key = $"xivgear:{(party ? "party" : "solo")}:{page}";
               Task<XivGearResult> answer;
               lock (_sync)
               {
                    if (_cache.TryGetValue(key, out XivGearResult kept))
                         return Task.FromResult(kept);
                    if (!_running.TryGetValue(key, out answer))
                    {
                         answer = Task.Run(() => LoadAsync(key, load), CancellationToken.None);
                         _running[key] = answer;
                    }
               }
               return answer.WaitAsync(cancellationToken);
          }

          private async Task<XivGearResult> LoadAsync(string key, Func<Task<XivGearResult>> load)
          {
               XivGearResult result = null;
               try
               {
                    result = await load().ConfigureAwait(false);
                    return result;
               }
               finally
               {
                    lock (_sync)
                    {
                         if (result is { Answered: true })
                              _cache.Set(key, result, result.Outcome == XivGearOutcome.Ok ? SheetLifetime : FailureLifetime);
                         _running.Remove(key);
                    }
               }
          }
     }
}
