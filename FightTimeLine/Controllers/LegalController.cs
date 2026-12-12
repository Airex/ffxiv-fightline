using System.IO;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Configuration;

namespace FightTimeLine.Controllers
{
     /// <summary>
     /// The legal pages: plain HTML from the server, in English, so that they open without the
     /// app, its scripts or its analytics, and so that Google's checks of the sign-in setup can
     /// read the privacy policy. Their routes are found before the app's own routes, which would
     /// otherwise take "privacy" for the id of a plan.
     /// </summary>
     public class LegalController : Controller
     {
          /// <summary>Where people write about their data, when Legal:ContactEmail is not set.</summary>
          public const string DefaultContactEmail = "airex.s@gmail.com";

          /// <summary>The name the site is run under, when Legal:Operator is not set.</summary>
          public const string DefaultOperator = "Tapko Wild @ Raiden";

          /// <summary>The day the texts below took effect; changing them means a new date.</summary>
          public const string EffectiveDate = "12 December 2026";

          /// <summary>What the production build writes: the licences of the packages in the bundles.</summary>
          public const string LicensesFile = "3rdpartylicenses.txt";

          private readonly IConfiguration _configuration;
          private readonly IWebHostEnvironment _environment;

          public LegalController(IConfiguration configuration, IWebHostEnvironment environment)
          {
               _configuration = configuration;
               _environment = environment;
          }

          [HttpGet("/privacy")]
          public IActionResult Privacy() => Page("Privacy", "Privacy policy");

          [HttpGet("/terms")]
          public IActionResult Terms() => Page("Terms", "Terms of use");

          [HttpGet("/legal")]
          public IActionResult Notices() => Page("Notices", "Legal notices");

          /// <summary>
          /// The licence texts of the open source packages built into the app. The build puts the
          /// file next to the folder the app is served from (older builds put it inside).
          /// </summary>
          [HttpGet("/licenses")]
          public IActionResult Licenses()
          {
               var dist = Path.Combine(_environment.ContentRootPath, "ClientApp", "dist");
               foreach (var path in new[] { Path.Combine(dist, LicensesFile), Path.Combine(dist, "browser", LicensesFile) })
               {
                    if (System.IO.File.Exists(path))
                         return PhysicalFile(path, "text/plain; charset=utf-8");
               }
               return NotFound("The licence list is made by the production build of the app.");
          }

          private IActionResult Page(string view, string title)
          {
               ViewData["Title"] = title;
               ViewData["Page"] = view;
               ViewData["Contact"] = Setting("Legal:ContactEmail", DefaultContactEmail);
               ViewData["Operator"] = Setting("Legal:Operator", DefaultOperator);
               ViewData["Effective"] = EffectiveDate;
               return View(view);
          }

          private string Setting(string key, string fallback)
          {
               var value = _configuration[key];
               return string.IsNullOrWhiteSpace(value) ? fallback : value.Trim();
          }
     }
}
