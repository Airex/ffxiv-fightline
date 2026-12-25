using System;
using System.Globalization;
using System.Net;
using System.Net.Http;
using System.Net.Http.Json;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.RateLimiting;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;

namespace FightTimeLine.Feedback
{
     /// <summary>
     /// Where the messages of Send feedback go: a webhook of the site's Discord channel, section
     /// "Feedback" of the configuration. Whoever has the address can post into the channel, so it
     /// comes from a Kubernetes Secret in production (Feedback__DiscordWebhook) and from user
     /// secrets in development, never from a file of the repository. Without it, feedback is off.
     /// </summary>
     public sealed class FeedbackSettings
     {
          public const string Section = "Feedback";

          public string DiscordWebhook { get; set; }

          /// <summary>The webhook, when <see cref="DiscordWebhook"/> is one of Discord's; else null.</summary>
          public Uri Webhook { get; private set; }

          public bool IsConfigured => Webhook != null;

          /// <summary>Set, but not a Discord webhook: feedback is off, and the start says so.</summary>
          public bool IsInvalid => !string.IsNullOrWhiteSpace(DiscordWebhook) && Webhook == null;

          public static FeedbackSettings From(IConfiguration configuration)
          {
               var settings = new FeedbackSettings();
               configuration.GetSection(Section).Bind(settings);
               settings.Webhook = WebhookOf(settings.DiscordWebhook);
               return settings;
          }

          /// <summary>
          /// The address, when it is a webhook of Discord: https, discord.com or discordapp.com,
          /// under /api/webhooks/. Anything else is not posted to: it may be a typo, or a leak.
          /// </summary>
          public static Uri WebhookOf(string address)
          {
               if (string.IsNullOrWhiteSpace(address)
                   || !Uri.TryCreate(address.Trim(), UriKind.Absolute, out var uri)
                   || uri.Scheme != Uri.UriSchemeHttps
                   || !uri.IsDefaultPort
                   || uri.UserInfo != ""
                   || !(string.Equals(uri.Host, "discord.com", StringComparison.OrdinalIgnoreCase)
                        || string.Equals(uri.Host, "discordapp.com", StringComparison.OrdinalIgnoreCase))
                   || !uri.AbsolutePath.StartsWith("/api/webhooks/", StringComparison.Ordinal))
                    return null;
               return uri;
          }
     }

     public static class FeedbackServices
     {
          /// <summary>The settings, the limits and the client of the webhook.</summary>
          public static IServiceCollection AddFeedback(this IServiceCollection services, IConfiguration configuration)
          {
               services.AddSingleton(FeedbackSettings.From(configuration));
               services.AddSingleton<FeedbackLimiter>();
               services.AddHttpClient<FeedbackSender>(client => client.Timeout = TimeSpan.FromSeconds(10))
                    .ConfigurePrimaryHttpMessageHandler(FeedbackSender.NewHandler)
                    // they would log the address of the webhook, which is its password
                    .RemoveAllLoggers();
               return services;
          }

          /// <summary>Says once, at the start, when the webhook set is not one: never the address itself.</summary>
          public static void LogFeedbackSettings(this IApplicationBuilder app)
          {
               var settings = app.ApplicationServices.GetRequiredService<FeedbackSettings>();
               var logger = app.ApplicationServices.GetRequiredService<ILoggerFactory>().CreateLogger("FightTimeLine.Feedback");
               if (settings.IsInvalid)
                    logger.LogWarning("{Section}:DiscordWebhook is not a Discord webhook (https://discord.com/api/webhooks/...): Send feedback is off", FeedbackSettings.Section);
               else if (!settings.IsConfigured)
                    logger.LogInformation("{Section}:DiscordWebhook is not set: Send feedback is off", FeedbackSettings.Section);
          }
     }

     /// <summary>
     /// How many messages may be sent, per instance of the server: 5 from one client in 10 minutes,
     /// and 30 from everyone together, so that the channel cannot be flooded.
     /// </summary>
     public sealed class FeedbackLimiter : IDisposable
     {
          public const int DefaultPerClient = 5;
          public const int DefaultInTotal = 30;
          public static readonly TimeSpan DefaultWindow = TimeSpan.FromMinutes(10);
          /// <summary>The longest a client key is kept: a header can be as long as its sender likes.</summary>
          public const int MaxClientLength = 64;

          private readonly PartitionedRateLimiter<string> _clients;
          private readonly RateLimiter _total;
          private readonly TimeSpan _segment;

          public FeedbackLimiter() : this(DefaultPerClient, DefaultInTotal, DefaultWindow)
          {
          }

          public FeedbackLimiter(int perClient, int inTotal, TimeSpan window)
          {
               const int segments = 10;
               _segment = window / segments;
               _clients = PartitionedRateLimiter.Create<string, string>(client =>
                    RateLimitPartition.GetSlidingWindowLimiter(client, _ => Options(perClient, window, segments)));
               _total = new SlidingWindowRateLimiter(Options(inTotal, window, segments));
          }

          private static SlidingWindowRateLimiterOptions Options(int permits, TimeSpan window, int segments) => new SlidingWindowRateLimiterOptions
          {
               PermitLimit = permits,
               Window = window,
               SegmentsPerWindow = segments,
               QueueLimit = 0,
               AutoReplenishment = true,
          };

          /// <summary>True when the client may send one more; else how long to wait.</summary>
          public bool TryAcquire(string client, out TimeSpan retryAfter)
          {
               using (var lease = _clients.AttemptAcquire(client ?? ""))
               {
                    if (!lease.IsAcquired)
                    {
                         retryAfter = Wait(lease);
                         return false;
                    }
               }
               using (var lease = _total.AttemptAcquire())
               {
                    if (!lease.IsAcquired)
                    {
                         retryAfter = Wait(lease);
                         return false;
                    }
               }
               retryAfter = TimeSpan.Zero;
               return true;
          }

          /// <summary>
          /// Who sent the request. The site has no forwarded-headers set-up and runs behind the
          /// cluster's ingress, so the address of the connection may be the ingress's: the last
          /// address of X-Forwarded-For is the one the ingress saw. Those before it are the
          /// sender's own word.
          /// </summary>
          public static string ClientOf(HttpRequest request)
          {
               var forwarded = request.Headers["X-Forwarded-For"].ToString();
               var last = forwarded.Split(',', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries);
               var client = last.Length > 0
                    ? last[^1]
                    : request.HttpContext.Connection.RemoteIpAddress?.ToString() ?? "";
               return client.Length > MaxClientLength ? client[..MaxClientLength] : client;
          }

          private TimeSpan Wait(RateLimitLease lease) =>
               lease.TryGetMetadata(MetadataName.RetryAfter, out var wait) && wait > TimeSpan.Zero ? wait : _segment;

          public void Dispose()
          {
               _clients.Dispose();
               _total.Dispose();
          }
     }

     public enum FeedbackOutcome
     {
          Sent,
          /// <summary>Discord's own limit.</summary>
          RateLimited,
          /// <summary>Discord could not be reached, or refused the message.</summary>
          Failed,
     }

     /// <summary>Posts a message to the webhook of the site's Discord channel.</summary>
     public sealed class FeedbackSender
     {
          /// <summary>The name the messages show in the channel.</summary>
          public const string Username = "FightLine feedback";

          private readonly HttpClient _http;
          private readonly FeedbackSettings _settings;
          private readonly ILogger<FeedbackSender> _logger;

          public FeedbackSender(HttpClient http, FeedbackSettings settings, ILogger<FeedbackSender> logger)
          {
               _http = http ?? throw new ArgumentNullException(nameof(http));
               _settings = settings ?? throw new ArgumentNullException(nameof(settings));
               _logger = logger ?? throw new ArgumentNullException(nameof(logger));
          }

          /// <summary>No redirects: the only address posted to is the webhook.</summary>
          public static HttpMessageHandler NewHandler() => new SocketsHttpHandler
          {
               AllowAutoRedirect = false,
               UseCookies = false,
          };

          /// <summary>
          /// Posts the content. Nobody is pinged by it, whatever it says: Discord is told to parse no
          /// mention. The log has the status of the answer, never the address.
          /// </summary>
          public async Task<(FeedbackOutcome Outcome, TimeSpan? RetryAfter)> SendAsync(string content, CancellationToken cancellationToken)
          {
               if (!_settings.IsConfigured)
                    return (FeedbackOutcome.Failed, null);

               var body = new
               {
                    content,
                    allowed_mentions = new { parse = Array.Empty<string>() },
                    username = Username,
               };
               try
               {
                    using var response = await _http.PostAsync(_settings.Webhook, JsonContent.Create(body), cancellationToken).ConfigureAwait(false);
                    if (response.IsSuccessStatusCode)
                         return (FeedbackOutcome.Sent, null);
                    _logger.LogWarning("Discord answered the feedback with {Status}", (int)response.StatusCode);
                    return response.StatusCode == HttpStatusCode.TooManyRequests
                         ? (FeedbackOutcome.RateLimited, response.Headers.RetryAfter?.Delta)
                         : (FeedbackOutcome.Failed, null);
               }
               catch (HttpRequestException exception)
               {
                    _logger.LogWarning("Discord could not be reached with the feedback: {Reason}", exception.HttpRequestError);
                    return (FeedbackOutcome.Failed, null);
               }
               catch (TaskCanceledException) when (!cancellationToken.IsCancellationRequested)
               {
                    _logger.LogWarning("Discord did not answer the feedback in time");
                    return (FeedbackOutcome.Failed, null);
               }
          }
     }

     /// <summary>The message as it is posted in the channel.</summary>
     public static class FeedbackMessage
     {
          /// <summary>The most a Discord message may hold.</summary>
          public const int MaxContent = 2000;
          public const int MaxText = 2000;
          public const int MaxContact = 100;
          public const int MaxPage = 500;
          public const int MaxLanguage = 10;

          private const string Cut = "…";
          private const char ZeroWidthSpace = '\u200B';

          /// <summary>
          /// The text, then the page, who to reply to and when. Within Discord's 2000 characters: a
          /// long text is cut, the lines under it never are.
          /// </summary>
          public static string Compose(string text, string page, string contact, string language, DateTimeOffset at)
          {
               var meta = "";
               if (!string.IsNullOrEmpty(page))
                    meta += "\nPage: " + Quiet(page);
               if (!string.IsNullOrEmpty(contact))
                    meta += "\nReply to: " + Quiet(contact);
               var when = at.UtcDateTime.ToString("yyyy-MM-dd HH:mm 'UTC'", CultureInfo.InvariantCulture);
               meta += "\n" + (string.IsNullOrEmpty(language) ? when : Quiet(language) + " · " + when);

               return Fit(Quiet(text), meta);
          }

          /// <summary>The body with the lines under it, the body cut to what the message has room for.</summary>
          internal static string Fit(string body, string meta)
          {
               var room = MaxContent - meta.Length - 1;
               if (body.Length > room)
               {
                    var keep = room - Cut.Length;
                    // not between the two halves of a character outside the basic plane
                    if (keep > 0 && char.IsHighSurrogate(body[keep - 1]))
                         keep--;
                    body = body[..Math.Max(0, keep)] + Cut;
               }
               return body + "\n" + meta;
          }

          /// <summary>
          /// @everyone and @here written so that they ping nobody, even where Discord would parse
          /// them: a zero-width space after the @.
          /// </summary>
          public static string Quiet(string value) =>
               Mention.Replace(value, "@" + ZeroWidthSpace);

          private static readonly Regex Mention = new Regex(@"@(?=(everyone|here)\b)", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);
     }

     /// <summary>What a complaint is about.</summary>
     public enum ComplaintSubject
     {
          Plan,
          Rotation,
     }

     /// <summary>
     /// A complaint about a published plan or rotation, as it is posted in the channel of the
     /// feedback. The page calls it a report; a report in this code is one of FFLogs.
     /// </summary>
     public static class ComplaintMessage
     {
          /// <summary>
          /// Which plan or rotation and why, then its owner, its link, who sent it and when. A long reason is
          /// cut, as the text of a feedback; the lines around it never are.
          /// </summary>
          /// <param name="title">The title of the plan or the rotation.</param>
          /// <param name="owner">The account that published it.</param>
          /// <param name="link">Where it opens.</param>
          /// <param name="reason">What the sender wrote.</param>
          /// <param name="sender">The account signed in, null for a visitor.</param>
          /// <param name="at">When it was sent.</param>
          /// <param name="subject">What it is about.</param>
          public static string Compose(string title, string owner, string link, string reason, string sender, DateTimeOffset at,
               ComplaintSubject subject = ComplaintSubject.Plan)
          {
               var (name, label) = subject == ComplaintSubject.Rotation ? ("rotation", "Rotation") : ("plan", "Plan");
               var meta = "\nOwner: " + Line(owner)
                    + "\n" + label + ": " + link
                    + "\nSent by: " + (sender == null ? "a visitor" : "the account " + Line(sender))
                    + "\n" + at.UtcDateTime.ToString("yyyy-MM-dd HH:mm 'UTC'", CultureInfo.InvariantCulture);
               return FeedbackMessage.Fit("Report of a published " + name + ": " + Line(title) + "\n\n" + FeedbackMessage.Quiet(reason), meta);
          }

          /// <summary>On one line, so that a title cannot pass for a line of the message.</summary>
          private static string Line(string value) =>
               FeedbackMessage.Quiet(string.Join(" ", value.Split((char[])null, StringSplitOptions.RemoveEmptyEntries)));
     }
}
