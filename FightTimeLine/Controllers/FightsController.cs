using System;
using System.Collections.Generic;
using System.IdentityModel.Tokens.Jwt;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using FightTimeLine.Auth;
using FightTimeLine.Contracts;
using FightTimeLine.DataLayer;
using FightTimeLine.DataModels;
using FightTimeLine.Hubs;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace FightTimeLine.Controllers
{
   [Route("api/[controller]")]
   [Authorize]
   public class DataController : Controller
   {
      // a client sends what it has waiting in one request
      private const int MaxCommandsInBatch = 200;
      private const int MaxClientIdLength = 64;

      // Clients from before the "commands" hub event load a command right after they are told
      // its id. Its id alone must not open a command for longer: ids can be counted up.
      private static readonly TimeSpan CommandByIdLifetime = TimeSpan.FromMinutes(5);

      private readonly FightTimelineDataContext _dataContext;
      private readonly IFightCommandLog _commandLog;
      private readonly PlanAccess _planAccess;
      private ILogger<DataController> _logger;

      private string CurrentUserName
      {
         get
         {
            return HttpContext.User.Claims.FirstOrDefault(claim => claim.Type == JwtRegisteredClaimNames.Sub)?.Value;
         }
      }

      public DataController(FightTimelineDataContext dataContext, IFightCommandLog commandLog,
         PlanAccess planAccess, ILogger<DataController> logger)
      {
         _dataContext = dataContext ?? throw new ArgumentNullException(nameof(dataContext));
         _commandLog = commandLog ?? throw new ArgumentNullException(nameof(commandLog));
         _planAccess = planAccess ?? throw new ArgumentNullException(nameof(planAccess));
         _logger = logger;
      }

      [HttpGet("[action]/{reference:long}/{game}/{value?}")]
      [AllowAnonymous]
      public async Task<IEnumerable<BossSearchResult>> Bosses([FromRoute] long reference, [FromRoute] string value,
         [FromQuery] bool privateOnly, [FromRoute] string game)
      {
         var name = CurrentUserName;

         var user = await _dataContext.Users.FirstOrDefaultAsync(entity => entity.Name == name).ConfigureAwait(false);
         var isAdmin = user?.IsAdmin ?? false;
         var rows = await BossListQuery(_dataContext, reference, value, privateOnly, game, name)
            .ToArrayAsync().ConfigureAwait(false);

         // Who may delete is worked out here, not in SQL: MySql.EntityFrameworkCore 11 fails to
         // translate string.Equals with OrdinalIgnoreCase (a COLLATE without a type mapping).
         return rows.Select(s => new BossSearchResult()
         {
            Id = s.Identifier.ToString("N"),
            Name = s.Name,
            Owner = s.UserName,
            CanRemove = !string.IsNullOrWhiteSpace(name) &&
                        (string.Equals(name, s.UserName, StringComparison.OrdinalIgnoreCase) || isAdmin),
            CreateDate = s.CreateDate.GetValueOrDefault(),
            ModifiedDate = s.ModifiedDate.GetValueOrDefault()
         }).ToArray();
      }

      public sealed class BossListRow
      {
         public Guid Identifier { get; init; }
         public string Name { get; init; }
         public string UserName { get; init; }
         public DateTimeOffset? CreateDate { get; init; }
         public DateTimeOffset? ModifiedDate { get; init; }
      }

      // The SQL of the list of templates: only plain columns, so the MySQL provider translates it.
      public static IQueryable<BossListRow> BossListQuery(FightTimelineDataContext dataContext, long reference,
         string value, bool privateOnly, string game, string name)
      {
         return dataContext.Bosses
            .AsNoTracking()
            .Where(s => (string.IsNullOrEmpty(value) || EF.Functions.Like(s.Name, value)) && s.Reference == reference &&
                        s.Game == game && (!s.IsPrivate && !privateOnly || s.IsPrivate && s.UserName == name))
            .Select(s => new BossListRow
            {
               Identifier = s.Identifier,
               Name = s.Name,
               UserName = s.UserName,
               CreateDate = s.CreateDate,
               ModifiedDate = s.ModifiedDate
            });
      }

      [HttpGet("[action]/{id?}")]
      [AllowAnonymous]
      public async Task<IActionResult> Boss(string id)
      {
         if (!Guid.TryParse(id, out var guid) && !Guid.TryParseExact(id, "N", out guid))
            return BadRequest("Boss id is not provided");

         var data = await _dataContext.Bosses.FirstOrDefaultAsync(entity => entity.Identifier == guid)
            .ConfigureAwait(false);
         if (data == null) return NotFound();

         var name = CurrentUserName;

         // 401 asks a visitor to sign in; 403 tells a user signed in that the template is not theirs.
         // A 401 would sign that user out: the page takes it for a token the server refused.
         if (data.IsPrivate && data.UserName != name)
            return name == null ? Unauthorized() : Forbid();

         return Json(new BossData()
         {
            Id = data.Identifier.ToString("N"),
            Name = data.Name,
            UserName = name,
            Data = data.Data,
            Reference = data.Reference ?? 0,
            IsPrivate = data.IsPrivate,
         });
      }

      [HttpPost("[action]")]
      public async Task<IActionResult> SaveBoss([FromBody] BossData request)
      {
         var nameClaim = CurrentUserName;
         if (nameClaim == null)
            return Unauthorized();

         if (!Guid.TryParse(request.Id, out var guid)) guid = Guid.Empty;
         var boss = await _dataContext.Bosses.FirstOrDefaultAsync(entity => entity.Identifier == guid)
            .ConfigureAwait(false);
         if (boss != null)
         {
            // not 401: the user is signed in, the template is not theirs
            if (boss.UserName != nameClaim)
               return Forbid();
            boss.Data = request.Data;
            boss.IsPrivate = request.IsPrivate;
         }
         else
         {
            boss = new BossEntity()
            {
               Identifier = Guid.NewGuid(),
               Name = request.Name,
               // The author is whoever is signed in, never a name the client sends: that name
               // decides who may change and delete the template.
               UserName = nameClaim,
               IsPrivate = request.IsPrivate,
               Data = request.Data,
               Reference = request.Reference,
               CreateDate = DateTimeOffset.UtcNow,
               Game = request.Game
            };
            await _dataContext.Bosses.AddAsync(boss);
         }

         boss.ModifiedDate = DateTimeOffset.UtcNow;

         await _dataContext.SaveChangesAsync().ConfigureAwait(false);

         return Json(new BossData()
         {
            Id = boss.Identifier.ToString("N"),
            Name = boss.Name,
            UserName = boss.UserName,
            Data = "",
            IsPrivate = boss.IsPrivate,
            Reference = boss.Reference.GetValueOrDefault(),
            CreateDate = boss.CreateDate.GetValueOrDefault(),
            ModifiedDate = boss.ModifiedDate.GetValueOrDefault(),
            Game = boss.Game
         });
      }

      [HttpPost("[action]")]
      public async Task<IActionResult> RemoveBosses([FromBody] string[] ids)
      {
         var nameClaim = CurrentUserName;
         if (nameClaim == null)
            return Unauthorized();

         var guids = ids.Select(s =>
         {
            if (!Guid.TryParse(s, out var guid) && !Guid.TryParseExact(s, "N", out guid))
               return Guid.Empty;
            return guid;
         }).ToArray();

         var user = await _dataContext.Users.FirstOrDefaultAsync(entity => entity.Name == nameClaim)
            .ConfigureAwait(false);
         if (user == null)
            return Unauthorized();

         var data = await _dataContext.Bosses
            .Where(entity => guids.Contains(entity.Identifier) && (entity.UserName == nameClaim || user.IsAdmin))
            .ToArrayAsync().ConfigureAwait(false);

         _dataContext.Bosses.RemoveRange(data);
         await _dataContext.SaveChangesAsync().ConfigureAwait(false);

         return Ok();
      }

      [HttpGet("[action]/{id?}")]
      [AllowAnonymous]
      public async Task<IActionResult> Fight(string id)
      {
         if (!Guid.TryParse(id, out var guid) && !Guid.TryParseExact(id, "N", out guid))
            return BadRequest("Fight is not provided");

         var data = await _dataContext.Fights.FirstOrDefaultAsync(entity => entity.Identifier == guid)
            .ConfigureAwait(false);
         // not a plan: a published copy of one, or nothing
         if (data == null)
            return Json(await GalleryController.OpenAsync(_dataContext, guid, CurrentUserName, HttpContext.RequestAborted)
               .ConfigureAwait(false));

         var access = await _planAccess.ForAsync(guid, CurrentUserName, HttpContext.RequestAborted)
            .ConfigureAwait(false);

         return Json(new FightData
         {
            Id = data.Identifier.ToString("N"),
            Name = data.Name,
            UserName = data.UserName,
            Data = data.Data,
            IsDraft = data.IsDraft.GetValueOrDefault(true),
            DateModified = data.ModifiedDate.GetValueOrDefault(DateTimeOffset.UtcNow),
            Game = data.Game,
            EditorsOnly = access.EditorsOnly,
            CanEdit = access.CanEdit,
            Role = access.Role
         });
      }

      [HttpPost("[action]/{game}")]
      [AllowAnonymous]
      public async Task<IActionResult> NewFight([FromRoute] string game)
      {
         var nameClaim = CurrentUserName;

         var entityEntry = await _dataContext.Fights.AddAsync(new FightEntity()
         {
            IsDraft = true,
            Name = "new",
            CreateDate = DateTimeOffset.UtcNow,
            ModifiedDate = DateTimeOffset.UtcNow,
            Data = "",
            Identifier = Guid.NewGuid(),
            Game = game,
            UserName = nameClaim ?? "anonymous"
         }).ConfigureAwait(false);

         await _dataContext.SaveChangesAsync().ConfigureAwait(false);

         // every command of the new fight gets a higher id than the commands there are now
         var lastCommandId = await _dataContext.Commands.AsNoTracking()
            .MaxAsync(entity => (int?)entity.Id).ConfigureAwait(false) ?? 0;

         return Json(new FightData()
         {
            Id = entityEntry.Entity.Identifier.ToString("N"),
            Name = entityEntry.Entity.Name,
            IsDraft = entityEntry.Entity.IsDraft.GetValueOrDefault(true),
            UserName = entityEntry.Entity.UserName,
            Data = entityEntry.Entity.Data,
            DateModified = entityEntry.Entity.ModifiedDate.GetValueOrDefault(DateTimeOffset.UtcNow),
            Game = entityEntry.Entity.Game,
            Seq = lastCommandId
         });
      }

      [HttpPost("[action]")]
      [Authorize]
      public async Task<IActionResult> SaveFight([FromBody] FightData request)
      {
         var nameClaim = CurrentUserName;
         if (nameClaim == null)
            return Unauthorized();


         if (!Guid.TryParse(request.Id, out var guid)) guid = Guid.Empty;
         var fight = await _dataContext.Fights.FirstOrDefaultAsync(entity => entity.Identifier == guid)
            .ConfigureAwait(false);
         if (fight != null)
         {
            if (fight.UserName.Trim() != nameClaim &&
                !string.Equals(fight.UserName, "anonymous", StringComparison.OrdinalIgnoreCase))
               // not 401: the user is signed in, the fight is not theirs
               return Forbid();

            fight.Name = request.Name;
            fight.Data = request.Data;
            fight.IsDraft = false;
            fight.ModifiedDate = DateTimeOffset.UtcNow;
         }
         else
         {
            // the id of a published plan, which nobody changes: a new plan is not what was asked for
            if (await _planAccess.CanEditAsync(guid, nameClaim, HttpContext.RequestAborted).ConfigureAwait(false) == false)
               return Forbid();

            fight = new FightEntity()
            {
               Identifier = Guid.NewGuid(),
               Name = request.Name,
               UserName = nameClaim,
               Data = request.Data,
               IsDraft = false,
               CreateDate = DateTimeOffset.UtcNow,
               ModifiedDate = DateTimeOffset.UtcNow,
               Game = request.Game
            };
            _dataContext.Fights.Add(fight);
         }

         await _dataContext.SaveChangesAsync().ConfigureAwait(false);

         return Json(new FightData
         {
            Id = fight.Identifier.ToString("N"),
            Name = fight.Name,
            UserName = fight.UserName,
            Data = "",
            IsDraft = fight.IsDraft.GetValueOrDefault(true),
            DateModified = fight.ModifiedDate.GetValueOrDefault(DateTimeOffset.UtcNow),
            Game = fight.Game
         });
      }

      [HttpGet("[action]/{game}")]
      [Authorize]
      public async Task<IActionResult> Fights([FromRoute] string game)
      {
         var nameClaim = CurrentUserName;
         if (nameClaim == null)
            return Unauthorized();

         // Only the plans the user saved. Every plan opened is stored as a draft (NewFight) so
         // its changes can be shared; drafts stay reachable by their link and the device's recent list.
         // A plan stored before drafts existed has no flag, and counts as saved.
         var data = await _dataContext.Fights
            .AsNoTracking()
            .Where(s => s.UserName == nameClaim && s.IsDraft != true &&
                        (EF.Functions.Like(s.Game, game + ":%") || s.Game == game))
            .Select(entity => new FightSearchResult()
            {
               Id = entity.Identifier.ToString("N"),
               Name = entity.Name,
               IsDraft = entity.IsDraft.GetValueOrDefault(false),
               DateModified = entity.ModifiedDate,
               DateCreated = entity.CreateDate,
            })
            .ToArrayAsync()
            .ConfigureAwait(false);

         // and the saved plans of others the user is an editor of, each with its owner
         var shared = await SharedListQuery(_dataContext, game, nameClaim).ToArrayAsync().ConfigureAwait(false);
         return Json(data.Concat(shared.Select(row => new FightSearchResult
         {
            Id = row.Identifier.ToString("N"),
            Name = row.Name,
            IsDraft = false,
            DateModified = row.ModifiedDate,
            DateCreated = row.CreateDate,
            Owner = row.UserName?.Trim()
         })).ToArray());
      }

      /// <summary>A plan of someone else in the list, as the database gives it: plain columns, never the plan.</summary>
      public sealed class SharedListRow
      {
         public Guid Identifier { get; init; }
         public string Name { get; init; }
         public string UserName { get; init; }
         public DateTimeOffset? CreateDate { get; init; }
         public DateTimeOffset? ModifiedDate { get; init; }
      }

      /// <summary>
      /// The saved fights a user is an editor of. Plain columns, so that the MySQL provider
      /// translates it (see DataContextModelTests).
      /// </summary>
      public static IQueryable<SharedListRow> SharedListQuery(FightTimelineDataContext dataContext, string game,
         string name)
      {
         var games = game + ":%";
         return dataContext.PlanEditors
            .AsNoTracking()
            .Where(editor => editor.UserName == name)
            .Join(dataContext.Fights.AsNoTracking(), editor => editor.Fight, fight => fight.Identifier,
               (editor, fight) => fight)
            .Where(s => s.IsDraft != true && (EF.Functions.Like(s.Game, games) || s.Game == game))
            .Select(s => new SharedListRow
            {
               Identifier = s.Identifier,
               Name = s.Name,
               UserName = s.UserName,
               CreateDate = s.CreateDate,
               ModifiedDate = s.ModifiedDate
            });
      }

      [HttpPost("[action]")]
      [Authorize]
      public async Task<IActionResult> RemoveFights([FromBody] string[] ids)
      {
         var nameClaim = CurrentUserName;
         if (nameClaim == null)
            return Unauthorized();

         var guids = ids.Select(s =>
         {
            if (!Guid.TryParse(s, out var guid) && !Guid.TryParseExact(s, "N", out guid))
               return Guid.Empty;
            return guid;
         }).ToArray();

         var user = await _dataContext.Users.AsNoTracking().FirstOrDefaultAsync(entity => entity.Name == nameClaim)
            .ConfigureAwait(false);
         if (user == null)
            return Unauthorized();

         var data = await _dataContext.Fights
            .Where(entity => guids.Contains(entity.Identifier) && (entity.UserName == nameClaim || user.IsAdmin))
            .ToArrayAsync().ConfigureAwait(false);

         // the plans' named versions, editors and invite links go with them
         var removed = data.Select(entity => entity.Identifier).ToArray();
         var versions = await _dataContext.PlanVersions
            .Where(entity => removed.Contains(entity.Fight))
            .ToArrayAsync().ConfigureAwait(false);
         var editors = await _dataContext.PlanEditors
            .Where(entity => removed.Contains(entity.Fight))
            .ToArrayAsync().ConfigureAwait(false);
         var invites = await _dataContext.PlanInvites
            .Where(entity => removed.Contains(entity.Fight))
            .ToArrayAsync().ConfigureAwait(false);

         _dataContext.PlanVersions.RemoveRange(versions);
         _dataContext.PlanEditors.RemoveRange(editors);
         _dataContext.PlanInvites.RemoveRange(invites);
         _dataContext.Fights.RemoveRange(data);
         await _dataContext.SaveChangesAsync().ConfigureAwait(false);

         return Ok();
      }

      /// <summary>
      /// Stores the commands a client made, in their order, and pushes them to the clients
      /// that follow the fight. Sending the same batch again stores nothing new.
      /// </summary>
      [HttpPost("[action]")]
      [AllowAnonymous]
      public async Task<IActionResult> AddCommands([FromBody] AddCommandsData data,
         CancellationToken cancellationToken)
      {
         if (data == null)
            return BadRequest("Request is not provided");
         if (!FightHub.TryParseFight(data.Fight, out var fight))
            return BadRequest("Fight is not provided");
         if (data.Commands == null || data.Commands.Length == 0)
            return BadRequest("Commands are not provided");
         if (data.Commands.Length > MaxCommandsInBatch)
            return BadRequest("Too many commands");
         if (data.Commands.Any(string.IsNullOrWhiteSpace))
            return BadRequest("Data is empty");
         if (data.Origin?.Length > MaxClientIdLength || data.Connection?.Length > MaxClientIdLength)
            return BadRequest("Client is not recognized");

         if (!await _commandLog.FightExistsAsync(fight, cancellationToken).ConfigureAwait(false))
            return NotFound();

         var refused = await RefusedToEditAsync(fight, cancellationToken).ConfigureAwait(false);
         if (refused != null)
            return refused;

         AppendResult result;
         try
         {
            result = await _commandLog.AppendAsync(new AppendRequest
            {
               Fight = fight,
               UserName = CurrentUserName,
               Origin = string.IsNullOrWhiteSpace(data.Origin) ? null : data.Origin,
               First = data.First,
               Connection = string.IsNullOrWhiteSpace(data.Connection) ? null : data.Connection,
               Commands = data.Commands
            }, cancellationToken).ConfigureAwait(false);
         }
         catch (CommandsConflictException exception)
         {
            return Conflict(exception.Message);
         }

         return Json(new CommandsReceipt { Prev = result.Prev, Ids = result.Ids });
      }

      /// <summary>
      /// Null when the caller may change the fight, or there is no such fight; otherwise the
      /// refusal: 401 asks a visitor to sign in, 403 tells a user signed in that the plan is
      /// view-only for them (a 401 would sign that user out).
      /// </summary>
      private async Task<IActionResult> RefusedToEditAsync(Guid fight, CancellationToken cancellationToken)
      {
         var name = CurrentUserName;
         if (await _planAccess.CanEditAsync(fight, name, cancellationToken).ConfigureAwait(false) != false)
            return null;
         return name == null ? Unauthorized() : Forbid();
      }

      /// <summary>
      /// The commands of a fight after the command with the id <paramref name="after"/>, or,
      /// for a fight whose saved data does not tell that id, those stored after
      /// <paramref name="since"/> (milliseconds, Unix time).
      /// </summary>
      [HttpGet("[action]/{fight}")]
      [AllowAnonymous]
      public async Task<IActionResult> Commands([FromRoute] string fight, [FromQuery] int? after,
         [FromQuery] long? since, CancellationToken cancellationToken)
      {
         if (!FightHub.TryParseFight(fight, out var fightValue))
            return BadRequest("Fight value is not recognized");
         if (!after.HasValue && !since.HasValue)
            return BadRequest("Position is not provided");

         DateTimeOffset? sinceTime = null;
         if (!after.HasValue)
         {
            try
            {
               sinceTime = DateTimeOffset.FromUnixTimeMilliseconds(since.Value);
            }
            catch (ArgumentOutOfRangeException)
            {
               return BadRequest("Position is not recognized");
            }
         }

         var page = await _commandLog.ReadAsync(fightValue, after, sinceTime, cancellationToken)
            .ConfigureAwait(false);
         return Json(page);
      }

      // For clients loaded before AddCommands existed: one command a request.
      [HttpPost("[action]")]
      [AllowAnonymous]
      public async Task<IActionResult> AddCommand([FromBody] AddCommandData data,
         CancellationToken cancellationToken)
      {
         if (data == null)
            return BadRequest("Request is not provided");
         if (!Guid.TryParse(data.Fight, out var id))
            return BadRequest("Fight is not provided");
         if (string.IsNullOrWhiteSpace(data.Data))
            return BadRequest("Data is empty");

         var refused = await RefusedToEditAsync(id, cancellationToken).ConfigureAwait(false);
         if (refused != null)
            return refused;

         // through the log, so the clients that follow the fight get the command pushed
         var result = await _commandLog.AppendAsync(new AppendRequest
         {
            Fight = id,
            UserName = CurrentUserName,
            Commands = new[] { data.Data }
         }, cancellationToken).ConfigureAwait(false);

         return Json(new { id = result.Ids[0] });
      }

      // For clients loaded before the "commands" hub event existed.
      [HttpGet("[action]/{id}")]
      [AllowAnonymous]
      public async Task<IActionResult> GetCommand([FromRoute] string id)
      {
         if (!int.TryParse(id, out var intid))
            return BadRequest("CommandId is not provided");

         var notBefore = DateTimeOffset.UtcNow - CommandByIdLifetime;
         var body = await _dataContext.Commands
            .AsNoTracking()
            .Where(entity => entity.Id == intid && entity.DateCreated > notBefore)
            .Select(entity => entity.Body)
            .FirstOrDefaultAsync()
            .ConfigureAwait(false);

         if (body == null)
            return NotFound();

         return Ok(body);
      }

      [HttpGet("[action]/{fight}/{timestamp?}")]
      [AllowAnonymous]
      public async Task<IActionResult> LoadCommands([FromRoute] string fight, [FromRoute] long? timestamp)
      {
         if (string.IsNullOrWhiteSpace(fight))
            return BadRequest("Fight is not provided");
         if (!Guid.TryParse(fight, out var fightValue))
            return BadRequest("Fight value is not recognized");

         DateTimeOffset? timeOffset = null;

         if (timestamp.HasValue)
         {
            timeOffset = DateTimeOffset.FromUnixTimeMilliseconds(timestamp.Value);
         }

         var query = _dataContext.Commands.AsNoTracking()
            .Where(entity => entity.Fight == fightValue);
         if (timeOffset.HasValue)
            query = query.Where(entity => entity.DateCreated > timeOffset.Value.ToUniversalTime());

         // by id: that is the order the commands were stored in, two can have the same time
         var arrayAsync = await query.OrderBy(entity => entity.Id).ToArrayAsync().ConfigureAwait(false);

         var commandDatas = arrayAsync.Select(entity => new CommandData()
         {
            Id = entity.Id,
            UserName = entity.UserName,
            Fight = entity.Fight.ToString("N"),
            Data = entity.Body,
            Timestamp = entity.DateCreated
         }).ToArray();

         return Json(commandDatas);
      }
   }
}