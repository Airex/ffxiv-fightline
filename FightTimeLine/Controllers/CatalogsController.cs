using System;
using System.Collections.Generic;
using System.IdentityModel.Tokens.Jwt;
using System.Linq;
using System.Threading.Tasks;
using FightTimeLine.DataLayer;
using FightTimeLine.DataModels;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace FightTimeLine.Controllers
{
   /// <summary>
   /// Catalogs of boss attacks: named sets of the attacks of one boss, kept apart from any plan.
   /// A public catalog is read by everyone; a private one by its owner. Only its owner changes
   /// a catalog: anyone else saves a copy, which is their own.
   /// </summary>
   [Route("api/catalogs")]
   [Authorize]
   public class CatalogsController : Controller
   {
      private readonly FightTimelineDataContext _dataContext;
      private readonly ILogger<CatalogsController> _logger;

      public CatalogsController(FightTimelineDataContext dataContext, ILogger<CatalogsController> logger)
      {
         _dataContext = dataContext ?? throw new ArgumentNullException(nameof(dataContext));
         _logger = logger;
      }

      private string CurrentUserName =>
         HttpContext.User.Claims.FirstOrDefault(claim => claim.Type == JwtRegisteredClaimNames.Sub)?.Value;

      /// <summary>A catalog of a list, as the database gives it: plain columns, never the attacks.</summary>
      public sealed class CatalogRow
      {
         public Guid Identifier { get; init; }
         public string Name { get; init; }
         public string UserName { get; init; }
         public bool IsPrivate { get; init; }
         public string Game { get; init; }
         public long Reference { get; init; }
         public int AttackCount { get; init; }
         public int SequenceCount { get; init; }
         public DateTimeOffset CreateDate { get; init; }
         public DateTimeOffset ModifiedDate { get; init; }
      }

      /// <summary>
      /// The catalogs of a boss the caller may read: the public ones and the caller's own. With
      /// <paramref name="mineOnly"/>, the caller's own only. Plain columns and comparisons, so
      /// that the MySQL provider translates it (see DataContextModelTests).
      /// </summary>
      public static IQueryable<CatalogRow> ListQuery(FightTimelineDataContext dataContext, string game, long reference,
         bool mineOnly, string name)
      {
         return Rows(dataContext.AttackCatalogs
            .AsNoTracking()
            .Where(s => s.Game == game && s.Reference == reference &&
                        (s.UserName == name || !s.IsPrivate && !mineOnly)));
      }

      /// <summary>Every catalog of the account, of any boss of the game.</summary>
      public static IQueryable<CatalogRow> MineQuery(FightTimelineDataContext dataContext, string game, string name)
      {
         return Rows(dataContext.AttackCatalogs
            .AsNoTracking()
            .Where(s => s.Game == game && s.UserName == name));
      }

      private static IQueryable<CatalogRow> Rows(IQueryable<AttackCatalogEntity> catalogs)
      {
         return catalogs
            .OrderBy(s => s.Name)
            .ThenBy(s => s.Id)
            .Select(s => new CatalogRow
            {
               Identifier = s.Identifier,
               Name = s.Name,
               UserName = s.UserName,
               IsPrivate = s.IsPrivate,
               Game = s.Game,
               Reference = s.Reference,
               AttackCount = s.AttackCount,
               SequenceCount = s.SequenceCount,
               CreateDate = s.CreateDate,
               ModifiedDate = s.ModifiedDate
            });
      }

      [HttpGet("{game}/{reference:long}")]
      [AllowAnonymous]
      public async Task<IEnumerable<AttackCatalogSummary>> List([FromRoute] string game, [FromRoute] long reference,
         [FromQuery] bool mineOnly = false)
      {
         var name = CurrentUserName;
         // nobody signed in has no catalog of their own: the public ones, or none
         if (name == null && mineOnly)
            return Array.Empty<AttackCatalogSummary>();

         var isAdmin = await IsAdminAsync(name).ConfigureAwait(false);
         var rows = await ListQuery(_dataContext, game, reference, mineOnly, name).ToArrayAsync().ConfigureAwait(false);
         return rows.Select(row => Summary(row, name, isAdmin)).ToArray();
      }

      [HttpGet("mine/{game}")]
      public async Task<IActionResult> Mine([FromRoute] string game)
      {
         var name = CurrentUserName;
         if (name == null)
            return Unauthorized();

         var rows = await MineQuery(_dataContext, game, name).ToArrayAsync().ConfigureAwait(false);
         return Json(rows.Select(row => Summary(row, name, false)).ToArray());
      }

      [HttpGet("{id}")]
      [AllowAnonymous]
      public async Task<IActionResult> Get([FromRoute] string id)
      {
         if (!TryParseId(id, out var guid))
            return BadRequest("Catalog id is not provided");

         var catalog = await _dataContext.AttackCatalogs.AsNoTracking()
            .FirstOrDefaultAsync(entity => entity.Identifier == guid).ConfigureAwait(false);
         if (catalog == null)
            return NotFound();

         var name = CurrentUserName;
         // 401 asks a visitor to sign in; 403 tells a user signed in that the catalog is not theirs.
         // A 401 would sign that user out: the page takes it for a token the server refused.
         if (catalog.IsPrivate && !IsOwner(catalog.UserName, name))
            return name == null ? Unauthorized() : Forbid();

         return Json(Whole(catalog, name, AttackCatalogRules.Deserialize(catalog.Data),
            AttackCatalogRules.DeserializeSequences(catalog.Sequences)));
      }

      /// <summary>
      /// Makes a catalog (no id) or changes the caller's own (its id). The answer is the catalog
      /// as it was kept, which can be less than what was sent: see <see cref="AttackCatalogRules"/>.
      /// </summary>
      [HttpPost]
      [RequestSizeLimit(AttackCatalogRules.MaxRequestBytes)]
      public async Task<IActionResult> Save([FromBody] AttackCatalogData request)
      {
         var name = CurrentUserName;
         if (name == null)
            return Unauthorized();

         var problem = AttackCatalogRules.Normalize(request, out var attacks, out var sequences);
         if (problem != null)
            return BadRequest(problem);

         AttackCatalogEntity catalog = null;
         if (!string.IsNullOrEmpty(request.Id))
         {
            if (!TryParseId(request.Id, out var guid))
               return BadRequest("Catalog id is not valid");
            catalog = await _dataContext.AttackCatalogs.FirstOrDefaultAsync(entity => entity.Identifier == guid)
               .ConfigureAwait(false);
            if (catalog == null)
               return NotFound();
            // not 401: the user is signed in, the catalog is not theirs
            if (!IsOwner(catalog.UserName, name))
               return Forbid();
         }

         var now = DateTimeOffset.UtcNow;
         if (catalog == null)
         {
            var owned = await _dataContext.AttackCatalogs.CountAsync(entity => entity.UserName == name)
               .ConfigureAwait(false);
            if (owned >= AttackCatalogRules.MaxCatalogsPerUser)
               return BadRequest(new AttackCatalogProblem { Problem = "tooManyCatalogs" });

            catalog = new AttackCatalogEntity
            {
               Identifier = Guid.NewGuid(),
               // The owner is whoever is signed in, never a name the client sends: that name
               // decides who may change and delete the catalog.
               UserName = name,
               // the boss of a catalog is set once: its attacks are that boss's
               Game = request.Game,
               Reference = request.Reference,
               CreateDate = now
            };
            await _dataContext.AttackCatalogs.AddAsync(catalog).ConfigureAwait(false);
         }

         catalog.Name = request.Name;
         catalog.IsPrivate = request.IsPrivate;
         catalog.Data = AttackCatalogRules.Serialize(attacks);
         catalog.AttackCount = attacks.Count;
         catalog.Sequences = sequences.Count > 0 ? AttackCatalogRules.Serialize(sequences) : null;
         catalog.SequenceCount = sequences.Count;
         catalog.ModifiedDate = now;

         await _dataContext.SaveChangesAsync().ConfigureAwait(false);

         return Json(Whole(catalog, name, attacks, sequences));
      }

      /// <summary>Removes the caller's own catalogs among those named; an administrator removes any.</summary>
      [HttpPost("remove")]
      public async Task<IActionResult> Remove([FromBody] string[] ids)
      {
         var name = CurrentUserName;
         if (name == null)
            return Unauthorized();
         if (ids == null || ids.Length == 0)
            return Ok(0);

         var guids = ids.Select(id => TryParseId(id, out var guid) ? guid : Guid.Empty)
            .Where(guid => guid != Guid.Empty)
            .Distinct()
            .ToArray();
         var isAdmin = await IsAdminAsync(name).ConfigureAwait(false);

         var catalogs = await _dataContext.AttackCatalogs
            .Where(entity => guids.Contains(entity.Identifier) && (entity.UserName == name || isAdmin))
            .ToArrayAsync().ConfigureAwait(false);

         _dataContext.AttackCatalogs.RemoveRange(catalogs);
         await _dataContext.SaveChangesAsync().ConfigureAwait(false);

         if (isAdmin && catalogs.Any(catalog => !IsOwner(catalog.UserName, name)))
            _logger.LogInformation("An administrator removed {Count} attack catalogs of other accounts",
               catalogs.Count(catalog => !IsOwner(catalog.UserName, name)));
         return Ok(catalogs.Length);
      }

      private async Task<bool> IsAdminAsync(string name)
      {
         if (name == null)
            return false;
         var user = await _dataContext.Users.AsNoTracking().FirstOrDefaultAsync(entity => entity.Name == name)
            .ConfigureAwait(false);
         return user?.IsAdmin ?? false;
      }

      // Told here and not in SQL: MySql.EntityFrameworkCore 11 fails to translate string.Equals
      // with OrdinalIgnoreCase. Names are compared as MySQL compares them in the unique index
      // of Users.Name, which in most collations takes "Alice" for "alice".
      private static bool IsOwner(string owner, string name) =>
         !string.IsNullOrWhiteSpace(name) && string.Equals(owner, name, StringComparison.OrdinalIgnoreCase);

      private static bool TryParseId(string id, out Guid guid) =>
         Guid.TryParse(id, out guid) || Guid.TryParseExact(id, "N", out guid);

      private static AttackCatalogSummary Summary(CatalogRow row, string name, bool isAdmin)
      {
         var mine = IsOwner(row.UserName, name);
         return new AttackCatalogSummary
         {
            Id = row.Identifier.ToString("N"),
            Name = row.Name,
            Owner = row.UserName,
            IsPrivate = row.IsPrivate,
            Game = row.Game,
            Reference = row.Reference,
            AttackCount = row.AttackCount,
            SequenceCount = row.SequenceCount,
            Mine = mine,
            CanRemove = mine || isAdmin,
            CreateDate = row.CreateDate,
            ModifiedDate = row.ModifiedDate
         };
      }

      private static AttackCatalogData Whole(AttackCatalogEntity catalog, string name, List<CatalogAttack> attacks,
         List<CatalogSequence> sequences)
      {
         return new AttackCatalogData
         {
            Id = catalog.Identifier.ToString("N"),
            Name = catalog.Name,
            Owner = catalog.UserName,
            IsPrivate = catalog.IsPrivate,
            Game = catalog.Game,
            Reference = catalog.Reference,
            Attacks = attacks,
            Sequences = sequences.Count > 0 ? sequences : null,
            Mine = IsOwner(catalog.UserName, name),
            CreateDate = catalog.CreateDate,
            ModifiedDate = catalog.ModifiedDate
         };
      }
   }
}
