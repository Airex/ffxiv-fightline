using System;
using System.IdentityModel.Tokens.Jwt;
using System.Linq;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using FightTimeLine.Auth;
using FightTimeLine.DataLayer;
using FightTimeLine.DataModels;
using FightTimeLine.Hubs;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.SignalR;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace FightTimeLine.Controllers
{
   /// <summary>
   /// Who may change a plan. The owner of a saved plan sets it to Only editors, or back to Anyone
   /// with the link, and names its editors: by the name of their account, or with an invite link.
   /// While it is Only editors the plan is view-only for everyone else, who can still open and
   /// follow it. The rules themselves are in <see cref="PlanAccess"/>.
   /// </summary>
   [Route("api/data/access")]
   [Authorize]
   public class PlanAccessController : Controller
   {
      /// <summary>The most editors a plan has: another is refused until one is removed.</summary>
      public const int MaxEditors = 30;

      /// <summary>The most invite links of a plan that have not ended.</summary>
      public const int MaxInvites = 5;

      /// <summary>How long an invite link works, for any number of people.</summary>
      public static readonly TimeSpan InviteLifetime = TimeSpan.FromHours(24);

      private const int TokenBytes = 32;

      // a page that does not read must not hold up the owner: it asks for its role when it is back
      private static readonly TimeSpan NoticeWait = TimeSpan.FromSeconds(2);

      private readonly FightTimelineDataContext _dataContext;
      private readonly PlanAccess _planAccess;
      private readonly IHubContext<FightHub> _hubContext;
      private readonly ILogger<PlanAccessController> _logger;

      public PlanAccessController(FightTimelineDataContext dataContext, PlanAccess planAccess,
         IHubContext<FightHub> hubContext, ILogger<PlanAccessController> logger)
      {
         _dataContext = dataContext ?? throw new ArgumentNullException(nameof(dataContext));
         _planAccess = planAccess ?? throw new ArgumentNullException(nameof(planAccess));
         _hubContext = hubContext ?? throw new ArgumentNullException(nameof(hubContext));
         _logger = logger ?? throw new ArgumentNullException(nameof(logger));
      }

      private string CurrentUserName =>
         HttpContext.User.Claims.FirstOrDefault(claim => claim.Type == JwtRegisteredClaimNames.Sub)?.Value;

      /// <summary>An editor of a list, as the database gives it.</summary>
      public sealed class EditorRow
      {
         public string UserName { get; init; }
         public DateTimeOffset AddedDate { get; init; }
      }

      /// <summary>An invite of a list, as the database gives it: never the hash of its token.</summary>
      public sealed class InviteRow
      {
         public Guid Identifier { get; init; }
         public DateTimeOffset CreateDate { get; init; }
         public DateTimeOffset ExpireDate { get; init; }
      }

      /// <summary>
      /// The editors of a plan, by name. Plain columns, as in the list of invites, so that the MySQL
      /// provider translates it (see DataContextModelTests).
      /// </summary>
      public static IQueryable<EditorRow> EditorsQuery(FightTimelineDataContext dataContext, Guid fight)
      {
         return dataContext.PlanEditors
            .AsNoTracking()
            .Where(s => s.Fight == fight)
            .OrderBy(s => s.UserName)
            .Select(s => new EditorRow { UserName = s.UserName, AddedDate = s.AddedDate });
      }

      /// <summary>The invites of a plan that have not ended at <paramref name="now"/>, newest first.</summary>
      public static IQueryable<InviteRow> InvitesQuery(FightTimelineDataContext dataContext, Guid fight, DateTimeOffset now)
      {
         return dataContext.PlanInvites
            .AsNoTracking()
            .Where(s => s.Fight == fight && s.ExpireDate > now)
            .OrderByDescending(s => s.CreateDate)
            .ThenByDescending(s => s.Id)
            .Select(s => new InviteRow
            {
               Identifier = s.Identifier,
               CreateDate = s.CreateDate,
               ExpireDate = s.ExpireDate
            });
      }

      /// <summary>What the caller may do with the plan, signed in or not.</summary>
      [HttpGet("{fight}")]
      [AllowAnonymous]
      public async Task<IActionResult> Get([FromRoute] string fight, CancellationToken cancellationToken)
      {
         if (!TryParseId(fight, out var fightId))
            return BadRequest("Fight is not provided");

         var role = await _planAccess.ForAsync(fightId, CurrentUserName, cancellationToken).ConfigureAwait(false);
         return role.Exists ? Json(AccessData(role)) : NotFound();
      }

      /// <summary>Sets the plan to Only editors, or back to Anyone with the link.</summary>
      [HttpPost("{fight}")]
      public async Task<IActionResult> Set([FromRoute] string fight, [FromBody] PlanAccessRequest request,
         CancellationToken cancellationToken)
      {
         var name = CurrentUserName;
         if (name == null)
            return Unauthorized();
         if (!TryParseId(fight, out var fightId))
            return BadRequest("Fight is not provided");
         if (request == null)
            return BadRequest("Request is not provided");

         var role = await _planAccess.ForAsync(fightId, name, cancellationToken).ConfigureAwait(false);
         var refused = OwnerOnly(role) ?? SavedOnly(role);
         if (refused != null)
            return refused;

         if (role.EditorsOnly != request.EditorsOnly)
         {
            var entity = await _dataContext.Fights
               .FirstOrDefaultAsync(s => s.Identifier == fightId, cancellationToken).ConfigureAwait(false);
            if (entity == null)
               return NotFound();
            entity.EditorsOnly = request.EditorsOnly;
            await _dataContext.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
            await TellAsync(fightId).ConfigureAwait(false);
         }

         return await AccessAsync(fightId, name, cancellationToken).ConfigureAwait(false);
      }

      [HttpGet("{fight}/editors")]
      public async Task<IActionResult> Editors([FromRoute] string fight, CancellationToken cancellationToken)
      {
         var name = CurrentUserName;
         if (name == null)
            return Unauthorized();
         if (!TryParseId(fight, out var fightId))
            return BadRequest("Fight is not provided");

         var role = await _planAccess.ForAsync(fightId, name, cancellationToken).ConfigureAwait(false);
         if (!role.Exists)
            return NotFound();
         if (role.Role == PlanRole.NoRole)
            return Forbid();

         var rows = await EditorsQuery(_dataContext, fightId).ToArrayAsync(cancellationToken).ConfigureAwait(false);
         return Json(rows.Select(row => new PlanEditorData { UserName = row.UserName, AddedDate = row.AddedDate }).ToArray());
      }

      /// <summary>
      /// Makes an account an editor, by its name. One that is an editor already is answered as it is.
      /// </summary>
      [HttpPost("{fight}/editors")]
      public async Task<IActionResult> AddEditor([FromRoute] string fight, [FromBody] PlanEditorRequest request,
         CancellationToken cancellationToken)
      {
         var name = CurrentUserName;
         if (name == null)
            return Unauthorized();
         if (!TryParseId(fight, out var fightId))
            return BadRequest("Fight is not provided");

         var role = await _planAccess.ForAsync(fightId, name, cancellationToken).ConfigureAwait(false);
         var refused = OwnerOnly(role) ?? SavedOnly(role);
         if (refused != null)
            return refused;

         var requested = (request?.UserName ?? "").Trim();
         if (requested.Length == 0)
            return BadRequest(Refusal(PlanAccessProblem.NameRequired, "Give the name of an account"));

         // the name as the account has it, which may be written another way than it was typed
         var account = requested.Length > UserEntity.MaxNameLength
            ? null
            : await AccountNameAsync(requested, cancellationToken).ConfigureAwait(false);
         if (account == null)
            return NotFound(Refusal(PlanAccessProblem.UserNotFound, "There is no account with this name"));
         if (account == role.Owner)
            return Conflict(Refusal(PlanAccessProblem.IsOwner, "The owner of a plan can always change it"));

         var (editor, added) = await EnsureEditorAsync(fightId, account, cancellationToken).ConfigureAwait(false);
         if (editor == null)
            return TooManyEditors();
         if (added)
            await TellAsync(fightId).ConfigureAwait(false);

         return Json(new PlanEditorData { UserName = editor.UserName, AddedDate = editor.AddedDate });
      }

      /// <summary>
      /// Takes an account from the editors: the owner takes any, an editor only themselves (Leave).
      /// </summary>
      [HttpPost("{fight}/editors/remove")]
      public async Task<IActionResult> RemoveEditor([FromRoute] string fight, [FromBody] PlanEditorRequest request,
         CancellationToken cancellationToken)
      {
         var name = CurrentUserName;
         if (name == null)
            return Unauthorized();
         if (!TryParseId(fight, out var fightId))
            return BadRequest("Fight is not provided");

         var role = await _planAccess.ForAsync(fightId, name, cancellationToken).ConfigureAwait(false);
         if (!role.Exists)
            return NotFound();

         // as it was given too: an account that came by an invite link may have a space around its name
         var given = request?.UserName ?? "";
         var requested = given.Trim();
         var self = given == name || requested == name;
         if (role.Role != PlanRole.OwnerRole && !(role.Role == PlanRole.EditorRole && self))
            return Forbid();
         if (requested.Length == 0)
            return BadRequest(Refusal(PlanAccessProblem.NameRequired, "Give the name of an editor"));

         var editors = await _dataContext.PlanEditors
            .Where(s => s.Fight == fightId && (s.UserName == given || s.UserName == requested))
            .ToArrayAsync(cancellationToken).ConfigureAwait(false);
         if (editors.Length > 0)
         {
            _dataContext.PlanEditors.RemoveRange(editors);
            await SaveAsync(cancellationToken).ConfigureAwait(false);
            await TellAsync(fightId).ConfigureAwait(false);
         }

         return Ok();
      }

      /// <summary>The invites that have not ended, without what their links carry: the site does not have it.</summary>
      [HttpGet("{fight}/invites")]
      public async Task<IActionResult> Invites([FromRoute] string fight, CancellationToken cancellationToken)
      {
         var name = CurrentUserName;
         if (name == null)
            return Unauthorized();
         if (!TryParseId(fight, out var fightId))
            return BadRequest("Fight is not provided");

         var role = await _planAccess.ForAsync(fightId, name, cancellationToken).ConfigureAwait(false);
         var refused = OwnerOnly(role);
         if (refused != null)
            return refused;

         var now = DateTimeOffset.UtcNow;
         await RemoveEndedInvitesAsync(fightId, now, cancellationToken).ConfigureAwait(false);
         await SaveAsync(cancellationToken).ConfigureAwait(false);

         var rows = await InvitesQuery(_dataContext, fightId, now).ToArrayAsync(cancellationToken).ConfigureAwait(false);
         return Json(rows.Select(row => new PlanInviteData
         {
            Id = row.Identifier.ToString("N"),
            CreateDate = row.CreateDate,
            ExpireDate = row.ExpireDate
         }).ToArray());
      }

      /// <summary>Makes an invite. Its token is in this answer and nowhere else: the site keeps the hash.</summary>
      [HttpPost("{fight}/invites")]
      public async Task<IActionResult> CreateInvite([FromRoute] string fight, CancellationToken cancellationToken)
      {
         var name = CurrentUserName;
         if (name == null)
            return Unauthorized();
         if (!TryParseId(fight, out var fightId))
            return BadRequest("Fight is not provided");

         var role = await _planAccess.ForAsync(fightId, name, cancellationToken).ConfigureAwait(false);
         var refused = OwnerOnly(role) ?? SavedOnly(role);
         if (refused != null)
            return refused;

         var now = DateTimeOffset.UtcNow;
         var working = await _dataContext.PlanInvites
            .CountAsync(s => s.Fight == fightId && s.ExpireDate > now, cancellationToken).ConfigureAwait(false);
         if (working >= MaxInvites)
            return Conflict(Refusal(PlanAccessProblem.TooManyInvites,
               $"A plan has at most {MaxInvites} invite links: remove one to make another"));

         await RemoveEndedInvitesAsync(fightId, now, cancellationToken).ConfigureAwait(false);
         var token = WebEncoders.Base64UrlEncode(RandomNumberGenerator.GetBytes(TokenBytes));
         var entity = new PlanInviteEntity
         {
            Identifier = Guid.NewGuid(),
            Fight = fightId,
            TokenHash = HashOf(token),
            CreateDate = now,
            ExpireDate = now + InviteLifetime
         };
         _dataContext.PlanInvites.Add(entity);
         await SaveAsync(cancellationToken).ConfigureAwait(false);

         return Json(new PlanInviteData
         {
            Id = entity.Identifier.ToString("N"),
            CreateDate = entity.CreateDate,
            ExpireDate = entity.ExpireDate,
            Token = token
         });
      }

      /// <summary>Ends an invite. Those who became editors with it stay editors.</summary>
      [HttpPost("{fight}/invites/{id}/remove")]
      public async Task<IActionResult> RemoveInvite([FromRoute] string fight, [FromRoute] string id,
         CancellationToken cancellationToken)
      {
         var name = CurrentUserName;
         if (name == null)
            return Unauthorized();
         if (!TryParseId(fight, out var fightId) || !TryParseId(id, out var inviteId))
            return BadRequest("Invite is not provided");

         var role = await _planAccess.ForAsync(fightId, name, cancellationToken).ConfigureAwait(false);
         var refused = OwnerOnly(role);
         if (refused != null)
            return refused;

         var entity = await _dataContext.PlanInvites
            .FirstOrDefaultAsync(s => s.Identifier == inviteId && s.Fight == fightId, cancellationToken).ConfigureAwait(false);
         if (entity == null)
            return NotFound();

         _dataContext.PlanInvites.Remove(entity);
         await SaveAsync(cancellationToken).ConfigureAwait(false);
         return Ok();
      }

      /// <summary>
      /// Makes whoever opened an invite link an editor. The invite stays for others until it ends.
      /// </summary>
      [HttpPost("{fight}/invites/accept")]
      public async Task<IActionResult> AcceptInvite([FromRoute] string fight, [FromBody] PlanInviteAcceptRequest request,
         CancellationToken cancellationToken)
      {
         var name = CurrentUserName;
         if (name == null)
            return Unauthorized();
         if (!TryParseId(fight, out var fightId))
            return BadRequest("Fight is not provided");

         // a token lives longer than an account that was deleted: no row for a name nobody has
         var account = await AccountNameAsync(name, cancellationToken).ConfigureAwait(false);
         if (account == null)
            return Unauthorized();

         var now = DateTimeOffset.UtcNow;
         var hash = HashOf(request?.Token ?? "");
         var works = await _dataContext.PlanInvites
            .AnyAsync(s => s.TokenHash == hash && s.Fight == fightId && s.ExpireDate > now, cancellationToken)
            .ConfigureAwait(false);
         var role = await _planAccess.ForAsync(fightId, name, cancellationToken).ConfigureAwait(false);
         if (!works || !role.Exists)
            return NotFound(Refusal(PlanAccessProblem.InviteInvalid, "This invite link does not work, or has ended"));

         await RemoveEndedInvitesAsync(fightId, now, cancellationToken).ConfigureAwait(false);
         if (role.Role == PlanRole.NoRole)
         {
            var (editor, added) = await EnsureEditorAsync(fightId, account, cancellationToken).ConfigureAwait(false);
            if (editor == null)
               return TooManyEditors();
            if (added)
               await TellAsync(fightId).ConfigureAwait(false);
         }
         else
         {
            await SaveAsync(cancellationToken).ConfigureAwait(false);
         }

         return await AccessAsync(fightId, name, cancellationToken).ConfigureAwait(false);
      }

      /// <summary>
      /// The editor the account is, made one when it is not yet, and whether it was made now. No
      /// editor when the plan has as many as it may have. Saves what else waits in the context.
      /// </summary>
      private async Task<(PlanEditorEntity Editor, bool Added)> EnsureEditorAsync(Guid fightId, string account,
         CancellationToken cancellationToken)
      {
         Task<PlanEditorEntity> FindAsync() => _dataContext.PlanEditors.AsNoTracking()
            .FirstOrDefaultAsync(s => s.Fight == fightId && s.UserName == account, cancellationToken);

         var existing = await FindAsync().ConfigureAwait(false);
         if (existing != null)
         {
            await SaveAsync(cancellationToken).ConfigureAwait(false);
            return (existing, false);
         }

         var count = await _dataContext.PlanEditors.CountAsync(s => s.Fight == fightId, cancellationToken)
            .ConfigureAwait(false);
         if (count >= MaxEditors)
            return (null, false);

         var entity = new PlanEditorEntity { Fight = fightId, UserName = account, AddedDate = DateTimeOffset.UtcNow };
         _dataContext.PlanEditors.Add(entity);
         try
         {
            await SaveAsync(cancellationToken).ConfigureAwait(false);
            return (entity, true);
         }
         catch (DbUpdateException)
         {
            // the unique index: the same account added at the same time
            existing = await FindAsync().ConfigureAwait(false);
            if (existing == null)
               throw;
            return (existing, false);
         }
      }

      /// <summary>Marks the plan's invites that have ended for removal: the caller saves.</summary>
      private async Task RemoveEndedInvitesAsync(Guid fightId, DateTimeOffset now, CancellationToken cancellationToken)
      {
         var ended = await _dataContext.PlanInvites
            .Where(s => s.Fight == fightId && s.ExpireDate <= now)
            .ToArrayAsync(cancellationToken).ConfigureAwait(false);
         _dataContext.PlanInvites.RemoveRange(ended);
      }

      /// <summary>Saves; a row to remove that another request removed just now is gone, as it should be.</summary>
      private async Task SaveAsync(CancellationToken cancellationToken)
      {
         while (true)
         {
            try
            {
               await _dataContext.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
               return;
            }
            catch (DbUpdateConcurrencyException exception)
               when (exception.Entries.Count > 0 && exception.Entries.All(entry => entry.State == EntityState.Deleted))
            {
               foreach (var entry in exception.Entries)
                  entry.State = EntityState.Detached;
            }
         }
      }

      /// <summary>
      /// Tells the pages that follow the plan to ask for their role again. The change is stored: a
      /// page that was not told learns it when the server refuses it or it is opened again.
      /// </summary>
      private async Task TellAsync(Guid fightId)
      {
         var group = FightHub.GroupName(fightId);
         try
         {
            await _hubContext.Clients.Group(group)
               .SendAsync(FightHub.AccessEvent, new AccessNotice { Fight = group })
               .WaitAsync(NoticeWait).ConfigureAwait(false);
         }
         catch (Exception exception)
         {
            _logger.LogWarning(exception, "Unable to tell the clients that who may change fight {Fight} has changed", group);
         }
      }

      private async Task<string> AccountNameAsync(string name, CancellationToken cancellationToken)
      {
         return await _dataContext.Users.AsNoTracking()
            .Where(entity => entity.Name == name)
            .Select(entity => entity.Name)
            .FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false);
      }

      private async Task<IActionResult> AccessAsync(Guid fightId, string name, CancellationToken cancellationToken)
      {
         var role = await _planAccess.ForAsync(fightId, name, cancellationToken).ConfigureAwait(false);
         return role.Exists ? Json(AccessData(role)) : NotFound();
      }

      /// <summary>Null when the plan is the user's own; otherwise why not.</summary>
      private IActionResult OwnerOnly(PlanRole role)
      {
         if (!role.Exists)
            return NotFound();
         // not 401: the user is signed in, the plan is not theirs
         return role.Role == PlanRole.OwnerRole ? null : Forbid();
      }

      private IActionResult SavedOnly(PlanRole role) => role.Saved
         ? null
         : Conflict(Refusal(PlanAccessProblem.NotSaved, "Save the plan first: only a saved plan has editors"));

      private IActionResult TooManyEditors() => Conflict(Refusal(PlanAccessProblem.TooManyEditors,
         $"A plan has at most {MaxEditors} editors: remove one to add another"));

      private static PlanAccessProblem Refusal(string problem, string message) =>
         new PlanAccessProblem { Problem = problem, Message = message };

      private static string HashOf(string token) =>
         Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(token)));

      private static bool TryParseId(string id, out Guid guid) =>
         Guid.TryParse(id, out guid) || Guid.TryParseExact(id, "N", out guid);

      private static PlanAccessData AccessData(PlanRole role) => new PlanAccessData
      {
         EditorsOnly = role.EditorsOnly,
         Owner = role.Owner,
         Role = role.Role,
         CanEdit = role.CanEdit,
         Saved = role.Saved
      };
   }
}
