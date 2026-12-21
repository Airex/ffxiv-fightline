using System;
using System.Globalization;
using System.Threading.Tasks;
using FightTimeLine.Auth;
using FightTimeLine.DataModels;
using FightTimeLine.Feedback;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;

namespace FightTimeLine.Controllers
{
     /// <summary>
     /// Send feedback: a message, with the page it was sent from, posted to the site's Discord
     /// channel through its webhook. The server keeps nothing of it. Needs no account.
     /// </summary>
     [Route("api/feedback")]
     public class FeedbackController : Controller
     {
          public const int MaxBody = 64 * 1024;

          private readonly FeedbackSettings _settings;
          private readonly FeedbackSender _sender;
          private readonly FeedbackLimiter _limiter;

          public FeedbackController(FeedbackSettings settings, FeedbackSender sender, FeedbackLimiter limiter)
          {
               _settings = settings ?? throw new ArgumentNullException(nameof(settings));
               _sender = sender ?? throw new ArgumentNullException(nameof(sender));
               _limiter = limiter ?? throw new ArgumentNullException(nameof(limiter));
          }

          /// <summary>Whether the site takes feedback: the menu offers it only then.</summary>
          [HttpGet("enabled")]
          public IActionResult Enabled() => Json(new { enabled = _settings.IsConfigured });

          /// <summary>
          /// Posts the message to the channel. A text of 2000 characters fits many times in the size
          /// allowed: a larger body is refused before it is read.
          /// </summary>
          [HttpPost("")]
          [RequestSizeLimit(MaxBody)]
          public async Task<IActionResult> Send([FromBody] FeedbackRequest message)
          {
               if (!FFLogsAuthentication.HasRequestHeader(Request))
                    return Error(StatusCodes.Status400BadRequest, FeedbackError.MissingRequestHeader);
               if (FromAnotherSite(Request))
                    return Error(StatusCodes.Status403Forbidden, FeedbackError.InvalidRequest);
               if (!_settings.IsConfigured)
                    return Error(StatusCodes.Status404NotFound, FeedbackError.NotConfigured);

               var text = message?.Text?.Trim();
               var contact = message?.Contact?.Trim();
               var language = message?.Language?.Trim();
               if (string.IsNullOrEmpty(text) || text.Length > FeedbackMessage.MaxText
                   || contact?.Length > FeedbackMessage.MaxContact
                   || language?.Length > FeedbackMessage.MaxLanguage)
                    return Error(StatusCodes.Status400BadRequest, FeedbackError.InvalidRequest);

               if (!_limiter.TryAcquire(FeedbackLimiter.ClientOf(Request), out var wait))
                    return RateLimited(wait);

               var content = FeedbackMessage.Compose(text, PageOf(message.Page, Request), contact, language, DateTimeOffset.UtcNow);
               var (outcome, retryAfter) = await _sender.SendAsync(content, HttpContext.RequestAborted).ConfigureAwait(false);
               return outcome switch
               {
                    FeedbackOutcome.Sent => NoContent(),
                    FeedbackOutcome.RateLimited => RateLimited(retryAfter),
                    _ => Error(StatusCodes.Status502BadGateway, FeedbackError.Unavailable),
               };
          }

          /// <summary>
          /// The page the message was sent from, when it is a page of this site; else nothing. The
          /// page attaches it by itself, so a wrong one is left out rather than refused.
          /// </summary>
          public static string PageOf(string page, HttpRequest request)
          {
               var trimmed = page?.Trim();
               if (string.IsNullOrEmpty(trimmed) || trimmed.Length > FeedbackMessage.MaxPage
                   || !Uri.TryCreate(trimmed, UriKind.Absolute, out var uri)
                   || uri.Scheme != Uri.UriSchemeHttps && uri.Scheme != Uri.UriSchemeHttp
                   || uri.UserInfo != ""
                   || !string.Equals(uri.Host, request.Host.Host, StringComparison.OrdinalIgnoreCase))
                    return null;
               return uri.AbsoluteUri;
          }

          /// <summary>
          /// Whether another site's page made the call. The site's CORS policy lets any site call, with
          /// the header above too. The browser itself writes Sec-Fetch-Site; a call without it is not a page's.
          /// </summary>
          private static bool FromAnotherSite(HttpRequest request) =>
               request.Headers.TryGetValue("Sec-Fetch-Site", out var site) && site == "cross-site";

          private IActionResult RateLimited(TimeSpan? wait)
          {
               if (wait is { } after)
                    Response.Headers.RetryAfter = Math.Max(1, (int)Math.Ceiling(after.TotalSeconds)).ToString(CultureInfo.InvariantCulture);
               return Error(StatusCodes.Status429TooManyRequests, FeedbackError.RateLimited);
          }

          private IActionResult Error(int status, string error)
          {
               Response.Headers.CacheControl = "no-store";
               return StatusCode(status, new FeedbackError { Error = error });
          }
     }
}
