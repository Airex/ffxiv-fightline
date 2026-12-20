using System;
using System.IdentityModel.Tokens.Jwt;
using System.Linq;
using System.Threading.Tasks;
using FightTimeLine.DataLayer;
using FightTimeLine.DataModels;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;

namespace FightTimeLine.Controllers
{
   /// <summary>
   /// Named versions of a saved plan: copies of the whole plan, kept apart from it. The owner of
   /// the plan makes, renames and deletes them; anyone who can open the plan (its link is the key)
   /// lists them and reads them, to compare. A version is made by hand, or by the site as the plan
   /// before a version is restored over it (an automatic one).
   /// </summary>
   [Route("api/data/versions")]
   [Authorize]
   public class PlanVersionsController : Controller
   {
      /// <summary>The most named versions a plan keeps: a new one is refused until one is deleted.</summary>
      public const int MaxNamedVersions = 50;

      /// <summary>The automatic versions a plan keeps: the oldest goes when another is made.</summary>
      public const int MaxAutomaticVersions = 10;

      /// <summary>A plan as Save writes it, with room to spare: plans of a whole fight are well under 1 MB.</summary>
      public const int MaxRequestBytes = 8 * 1024 * 1024;

      private const string Anonymous = "anonymous";

      private readonly FightTimelineDataContext _dataContext;

      public PlanVersionsController(FightTimelineDataContext dataContext)
      {
         _dataContext = dataContext ?? throw new ArgumentNullException(nameof(dataContext));
      }

      private string CurrentUserName =>
         HttpContext.User.Claims.FirstOrDefault(claim => claim.Type == JwtRegisteredClaimNames.Sub)?.Value;

      /// <summary>A version of a list, as the database gives it: plain columns, never the plan.</summary>
      public sealed class VersionRow
      {
         public Guid Identifier { get; init; }
         public string Name { get; init; }
         public bool Automatic { get; init; }
         public DateTimeOffset CreateDate { get; init; }
         public string UserName { get; init; }
      }

      /// <summary>
      /// The versions of a plan, newest first, without the plans they hold. Plain columns, so that
      /// the MySQL provider translates it (see DataContextModelTests).
      /// </summary>
      public static IQueryable<VersionRow> ListQuery(FightTimelineDataContext dataContext, Guid fight)
      {
         return dataContext.PlanVersions
            .AsNoTracking()
            .Where(s => s.Fight == fight)
            .OrderByDescending(s => s.CreateDate)
            .ThenByDescending(s => s.Id)
            .Select(s => new VersionRow
            {
               Identifier = s.Identifier,
               Name = s.Name,
               Automatic = s.Automatic,
               CreateDate = s.CreateDate,
               UserName = s.UserName
            });
      }

      [HttpGet("{fight}")]
      [AllowAnonymous]
      public async Task<IActionResult> List([FromRoute] string fight)
      {
         if (!TryParseId(fight, out var fightId))
            return BadRequest("Fight is not provided");

         var rows = await ListQuery(_dataContext, fightId).ToArrayAsync().ConfigureAwait(false);
         return Json(rows.Select(Summary).ToArray());
      }

      [HttpGet("{fight}/{version}")]
      [AllowAnonymous]
      public async Task<IActionResult> Get([FromRoute] string fight, [FromRoute] string version)
      {
         if (!TryParseId(fight, out var fightId) || !TryParseId(version, out var versionId))
            return BadRequest("Version is not provided");

         // a version is read through its own plan: the id of another plan finds nothing
         var entity = await _dataContext.PlanVersions.AsNoTracking()
            .FirstOrDefaultAsync(s => s.Identifier == versionId && s.Fight == fightId).ConfigureAwait(false);
         if (entity == null)
            return NotFound();

         return Json(new PlanVersionData
         {
            Id = entity.Identifier.ToString("N"),
            Name = entity.Name,
            Automatic = entity.Automatic,
            CreateDate = entity.CreateDate,
            UserName = entity.UserName,
            Data = entity.Data
         });
      }

      /// <summary>
      /// Makes a version of the plan. Only the owner of a saved plan makes one. A named version is
      /// refused once the plan has <see cref="MaxNamedVersions"/>; an automatic one takes the place
      /// of the oldest automatic one once there are <see cref="MaxAutomaticVersions"/>.
      /// </summary>
      [HttpPost("{fight}")]
      [RequestSizeLimit(MaxRequestBytes)]
      public async Task<IActionResult> Create([FromRoute] string fight, [FromBody] PlanVersionRequest request)
      {
         var name = CurrentUserName;
         if (name == null)
            return Unauthorized();
         if (!TryParseId(fight, out var fightId))
            return BadRequest("Fight is not provided");

         var refused = await OwnPlanAsync(fightId, name).ConfigureAwait(false);
         if (refused != null)
            return refused;

         var problem = NameProblem(request?.Name, out var versionName) ?? DataProblem(request?.Data);
         if (problem != null)
            return BadRequest(new PlanVersionProblem { Problem = problem });

         if (request.Automatic)
         {
            // the oldest automatic ones go, so that with the new one there are as many as are kept
            var automatic = await _dataContext.PlanVersions
               .Where(s => s.Fight == fightId && s.Automatic)
               .OrderBy(s => s.CreateDate)
               .ThenBy(s => s.Id)
               .ToListAsync().ConfigureAwait(false);
            var over = automatic.Count - (MaxAutomaticVersions - 1);
            if (over > 0)
               _dataContext.PlanVersions.RemoveRange(automatic.Take(over));
         }
         else
         {
            var named = await _dataContext.PlanVersions.CountAsync(s => s.Fight == fightId && !s.Automatic)
               .ConfigureAwait(false);
            if (named >= MaxNamedVersions)
               return Conflict(new PlanVersionProblem
               {
                  Problem = PlanVersionProblem.TooManyVersions,
                  Message = $"A plan keeps at most {MaxNamedVersions} named versions: delete one to make another"
               });
         }

         var entity = new PlanVersionEntity
         {
            Identifier = Guid.NewGuid(),
            Fight = fightId,
            Name = versionName,
            // whoever is signed in, never a name the client sends
            UserName = name,
            Data = request.Data,
            Automatic = request.Automatic,
            CreateDate = DateTimeOffset.UtcNow
         };
         await _dataContext.PlanVersions.AddAsync(entity).ConfigureAwait(false);
         await _dataContext.SaveChangesAsync().ConfigureAwait(false);

         return Json(Summary(entity));
      }

      [HttpPost("{fight}/{version}/rename")]
      public async Task<IActionResult> Rename([FromRoute] string fight, [FromRoute] string version,
         [FromBody] PlanVersionRequest request)
      {
         var name = CurrentUserName;
         if (name == null)
            return Unauthorized();
         if (!TryParseId(fight, out var fightId) || !TryParseId(version, out var versionId))
            return BadRequest("Version is not provided");

         var refused = await OwnPlanAsync(fightId, name).ConfigureAwait(false);
         if (refused != null)
            return refused;

         var problem = NameProblem(request?.Name, out var versionName);
         if (problem != null)
            return BadRequest(new PlanVersionProblem { Problem = problem });

         var entity = await _dataContext.PlanVersions
            .FirstOrDefaultAsync(s => s.Identifier == versionId && s.Fight == fightId).ConfigureAwait(false);
         if (entity == null)
            return NotFound();

         entity.Name = versionName;
         await _dataContext.SaveChangesAsync().ConfigureAwait(false);
         return Json(Summary(entity));
      }

      [HttpPost("{fight}/{version}/remove")]
      public async Task<IActionResult> Remove([FromRoute] string fight, [FromRoute] string version)
      {
         var name = CurrentUserName;
         if (name == null)
            return Unauthorized();
         if (!TryParseId(fight, out var fightId) || !TryParseId(version, out var versionId))
            return BadRequest("Version is not provided");

         var refused = await OwnPlanAsync(fightId, name).ConfigureAwait(false);
         if (refused != null)
            return refused;

         var entity = await _dataContext.PlanVersions
            .FirstOrDefaultAsync(s => s.Identifier == versionId && s.Fight == fightId).ConfigureAwait(false);
         if (entity == null)
            return NotFound();

         _dataContext.PlanVersions.Remove(entity);
         await _dataContext.SaveChangesAsync().ConfigureAwait(false);
         return Ok();
      }

      /// <summary>
      /// Null when the plan is saved and the user's own; otherwise why not. The owner is the one of
      /// SaveFight, without its exception: a plan made by nobody signed in has no owner to keep versions.
      /// </summary>
      private async Task<IActionResult> OwnPlanAsync(Guid fightId, string name)
      {
         var plan = await _dataContext.Fights.AsNoTracking()
            .Where(s => s.Identifier == fightId)
            .Select(s => new { s.UserName, s.IsDraft })
            .FirstOrDefaultAsync().ConfigureAwait(false);
         if (plan == null)
            return NotFound();

         var owner = plan.UserName?.Trim();
         // not 401: the user is signed in, the plan is not theirs
         if (owner != name || string.Equals(owner, Anonymous, StringComparison.OrdinalIgnoreCase))
            return Forbid();

         // A plan stored before drafts existed has no flag, and counts as saved (as in the list of plans)
         if (plan.IsDraft == true)
            return Conflict(new PlanVersionProblem
            {
               Problem = PlanVersionProblem.NotSaved,
               Message = "Save the plan first: only a saved plan has versions"
            });

         return null;
      }

      private static string NameProblem(string requested, out string name)
      {
         name = (requested ?? "").Trim();
         if (name.Length == 0)
            return PlanVersionProblem.NameRequired;
         return name.Length > PlanVersionEntity.MaxNameLength ? PlanVersionProblem.NameTooLong : null;
      }

      /// <summary>The plan is kept as it is sent, so it has to be one: a JSON object.</summary>
      private static string DataProblem(string data)
      {
         if (string.IsNullOrWhiteSpace(data))
            return PlanVersionProblem.DataInvalid;
         try
         {
            using var reader = new JsonTextReader(new System.IO.StringReader(data)) { DateParseHandling = DateParseHandling.None };
            var token = JToken.ReadFrom(reader);
            // nothing after the object
            if (reader.Read() && reader.TokenType != JsonToken.Comment)
               return PlanVersionProblem.DataInvalid;
            return token.Type == JTokenType.Object ? null : PlanVersionProblem.DataInvalid;
         }
         catch (JsonReaderException)
         {
            return PlanVersionProblem.DataInvalid;
         }
      }

      private static bool TryParseId(string id, out Guid guid) =>
         Guid.TryParse(id, out guid) || Guid.TryParseExact(id, "N", out guid);

      private static PlanVersionSummary Summary(VersionRow row) => new PlanVersionSummary
      {
         Id = row.Identifier.ToString("N"),
         Name = row.Name,
         Automatic = row.Automatic,
         CreateDate = row.CreateDate,
         UserName = row.UserName
      };

      private static PlanVersionSummary Summary(PlanVersionEntity entity) => new PlanVersionSummary
      {
         Id = entity.Identifier.ToString("N"),
         Name = entity.Name,
         Automatic = entity.Automatic,
         CreateDate = entity.CreateDate,
         UserName = entity.UserName
      };
   }
}
