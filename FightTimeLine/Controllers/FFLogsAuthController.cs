using System;
using System.Security.Cryptography;
using System.Threading.Tasks;
using FightTimeLine.Auth;
using FightTimeLine.DataModels;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Mvc;

namespace FightTimeLine.Controllers
{
     /// <summary>
     /// Connecting this browser to an FFLogs account, and forgetting it. FFLogs sends the user back
     /// to /api/fflogs/callback, which the OAuth handler answers before any controller.
     /// </summary>
     [Route("api/fflogs")]
     public class FFLogsAuthController : Controller
     {
          /// <summary>Where the popup ends: <see cref="Done"/>.</summary>
          public const string DonePath = "/api/fflogs/done";

          private readonly FFLogsSettings _settings;

          public FFLogsAuthController(FFLogsSettings settings)
          {
               _settings = settings ?? throw new ArgumentNullException(nameof(settings));
          }

          /// <summary>
          /// Sends the browser to FFLogs to approve the site, then back to <paramref name="returnUrl"/>
          /// (a path of this site) with ?fflogs=connected, denied or error.
          /// </summary>
          [HttpGet("login")]
          public IActionResult Login(string returnUrl)
          {
               if (!_settings.IsConfigured)
                    return NotFound(new FFLogsError { Error = FFLogsError.NotConfigured });

               // started on another host (www.), the correlation cookie would not be on the host
               // FFLogs sends the user back to: start again on the public one
               if (_settings.PublicOrigin != null
                   && !string.Equals(Request.Host.Host, new Uri(_settings.PublicOrigin).Host, StringComparison.OrdinalIgnoreCase))
                    return Redirect(_settings.PublicOrigin + Request.Path + Request.QueryString);

               var properties = new AuthenticationProperties
               {
                    RedirectUri = FFLogsAuthentication.SafeReturnUrl(returnUrl),
                    // kept when the browser closes: the lifetime is the cookie's (30 days unused)
                    IsPersistent = true,
               };
               return Challenge(properties, FFLogsAuthentication.Scheme);
          }

          /// <summary>Whether this browser is connected, and as whom. Spends no FFLogs points.</summary>
          [HttpGet("status")]
          public async Task<IActionResult> Status()
          {
               Response.Headers.CacheControl = "no-store";
               if (!_settings.IsConfigured)
                    return Json(new FFLogsStatus { Configured = false });

               var result = await HttpContext.AuthenticateAsync(FFLogsAuthentication.CookieScheme).ConfigureAwait(false);
               var principal = result.Succeeded ? result.Principal : null;
               return Json(new FFLogsStatus
               {
                    Configured = true,
                    Connected = principal != null,
                    Name = principal?.FindFirst(FFLogsAuthentication.NameClaim)?.Value,
               });
          }

          /// <summary>
          /// Forgets the FFLogs account in this browser. FFLogs has no way to revoke the token from
          /// here: the user removes the site's access on FFLogs.
          /// </summary>
          [HttpPost("logout")]
          public async Task<IActionResult> Logout()
          {
               if (!FFLogsAuthentication.HasRequestHeader(Request))
                    return BadRequest(new FFLogsError { Error = FFLogsError.MissingRequestHeader });
               await HttpContext.SignOutAsync(FFLogsAuthentication.CookieScheme).ConfigureAwait(false);
               return NoContent();
          }

          /// <summary>
          /// The last page of the popup: tells the page that opened it how connecting went, and
          /// closes. It tells it twice: FFLogs' pages may cut the popup from its opener, a
          /// BroadcastChannel of the site reaches the page anyway.
          /// </summary>
          [HttpGet("done")]
          public IActionResult Done([FromQuery(Name = FFLogsAuthentication.StatusParameter)] string status)
          {
               // only one of three fixed words is ever written into the page
               var outcome = status switch
               {
                    FFLogsAuthentication.Connected => FFLogsAuthentication.Connected,
                    FFLogsAuthentication.Denied => FFLogsAuthentication.Denied,
                    _ => FFLogsAuthentication.Failed,
               };
               var message = outcome switch
               {
                    FFLogsAuthentication.Connected => "Your FFLogs account is connected.",
                    FFLogsAuthentication.Denied => "Connecting FFLogs was cancelled.",
                    _ => "Connecting FFLogs failed. Please try again.",
               };
               var nonce = Convert.ToBase64String(RandomNumberGenerator.GetBytes(16));

               Response.Headers.CacheControl = "no-store";
               Response.Headers["Content-Security-Policy"] =
                    $"default-src 'none'; script-src 'nonce-{nonce}'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
               Response.Headers["Referrer-Policy"] = "no-referrer";
               Response.Headers["X-Content-Type-Options"] = "nosniff";

               var html = $$"""
                    <!DOCTYPE html>
                    <html lang="en">
                    <head><meta charset="utf-8"><title>FFXIV Fightline: FFLogs</title></head>
                    <body>
                    <p>{{message}} You can close this window.</p>
                    <p><a href="/">Back to FFXIV Fightline</a></p>
                    <script nonce="{{nonce}}">
                    (function () {
                      var message = { type: "fflogs", status: "{{outcome}}" };
                      try { new BroadcastChannel("fflogs").postMessage(message); } catch (e) { }
                      var opener = window.opener;
                      if (opener && !opener.closed) {
                        try { opener.postMessage(message, location.origin); } catch (e) { }
                      }
                      window.close();
                    })();
                    </script>
                    </body>
                    </html>
                    """;
               return Content(html, "text/html; charset=utf-8");
          }
     }
}
