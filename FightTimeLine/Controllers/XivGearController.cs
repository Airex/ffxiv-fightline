using System;
using System.Globalization;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using FightTimeLine.Auth;
using FightTimeLine.DataModels;
using FightTimeLine.XivGear;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;

namespace FightTimeLine.Controllers
{
     /// <summary>
     /// The gear sets of xivgear.app, fetched by the server so that the browser never calls it.
     /// Needs no account: the sheets are public to whoever has their link.
     /// </summary>
     [Route("api/xivgear")]
     public class XivGearController : Controller
     {
          /// <summary>A shared sheet or set ("sl|uuid"), or one of the site's own ("bis|war|current").</summary>
          private static readonly Regex Page = new Regex(
               @"^(sl\|[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}|bis(\|[a-z0-9_-]{1,40}){2,4})\z", RegexOptions.CultureInvariant);

          private readonly XivGearApi _api;
          private readonly XivGearCache _cache;

          public XivGearController(XivGearApi api, XivGearCache cache)
          {
               _api = api ?? throw new ArgumentNullException(nameof(api));
               _cache = cache ?? throw new ArgumentNullException(nameof(cache));
          }

          /// <summary>
          /// The sets of a sheet with their stats. With <paramref name="party"/> the main stat and HP
          /// have the 5% of a full party in them.
          /// </summary>
          [HttpGet("sheet")]
          public async Task<IActionResult> Sheet([FromQuery] string page, [FromQuery] bool party = false)
          {
               if (!FFLogsAuthentication.HasRequestHeader(Request))
                    return Error(StatusCodes.Status400BadRequest, XivGearError.MissingRequestHeader);
               if (FromAnotherSite(Request))
                    return Error(StatusCodes.Status403Forbidden, XivGearError.InvalidRequest);
               if (NormalizePage(page) is not { } asked)
                    return Error(StatusCodes.Status400BadRequest, XivGearError.InvalidRequest);

               var result = await _cache.GetAsync(asked, party, () => _api.SheetAsync(asked, party), HttpContext.RequestAborted)
                    .ConfigureAwait(false);
               switch (result.Outcome)
               {
                    case XivGearOutcome.Ok:
                         Response.Headers.CacheControl = "private, max-age=600";
                         return Json(result.Sheet);
                    case XivGearOutcome.NotFound:
                         return Error(StatusCodes.Status404NotFound, XivGearError.NotFound);
                    case XivGearOutcome.RateLimited:
                         if (result.RetryAfter is { } wait)
                              Response.Headers.RetryAfter = Math.Max(1, (int)Math.Ceiling(wait.TotalSeconds)).ToString(CultureInfo.InvariantCulture);
                         return Error(StatusCodes.Status429TooManyRequests, XivGearError.RateLimited);
                    default:
                         return Error(StatusCodes.Status502BadGateway, XivGearError.Unavailable);
               }
          }

          /// <summary>
          /// Whether another site's page made the call. The site's CORS policy lets any site call, with
          /// the header above too, and the calls the site may make in an hour are shared by everyone.
          /// The browser itself writes Sec-Fetch-Site; a call without it is not a page's.
          /// </summary>
          private static bool FromAnotherSite(HttpRequest request) =>
               request.Headers.TryGetValue("Sec-Fetch-Site", out var site) && site == "cross-site";

          /// <summary>The page as xivgear takes it, or null when it is not one.</summary>
          public static string NormalizePage(string page)
          {
               var lower = page?.ToLowerInvariant();
               return lower != null && Page.IsMatch(lower) ? lower : null;
          }

          private IActionResult Error(int status, string error)
          {
               Response.Headers.CacheControl = "no-store";
               return StatusCode(status, new XivGearError { Error = error });
          }
     }
}
