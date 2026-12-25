using System;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using FightTimeLine.DataLayer;
using Microsoft.EntityFrameworkCore;

namespace FightTimeLine.Auth
{
     /// <summary>What someone is to a plan, and whether they may change it.</summary>
     public sealed class PlanRole
     {
          public const string OwnerRole = "owner";
          public const string EditorRole = "editor";
          public const string NoRole = "none";

          public bool Exists { get; init; }

          /// <summary>False for a draft.</summary>
          public bool Saved { get; init; }

          /// <summary>
          /// Whether only the owner and the editors change the plan. Never for a draft or a plan
          /// without an owner, whatever is stored: nobody could change the setting back.
          /// </summary>
          public bool EditorsOnly { get; init; }

          /// <summary>The owner's name, null for a plan made by nobody signed in.</summary>
          public string Owner { get; init; }

          /// <summary><see cref="OwnerRole"/>, <see cref="EditorRole"/> or <see cref="NoRole"/>.</summary>
          public string Role { get; init; } = NoRole;

          public bool CanEdit => !EditorsOnly || Role != NoRole;
     }

     /// <summary>
     /// The one place that works out who may change a plan. Anyone with the link can, until its owner
     /// sets it to Only editors: then the owner and the editors can, and it is view-only for everyone
     /// else, admins too. Reading a plan never asks here: its link is the key to that.
     /// A published plan is under an id of its own, and nobody changes it there: not its owner
     /// either, who publishes the plan it was made from again.
     /// </summary>
     public sealed class PlanAccess
     {
          private const string Anonymous = "anonymous";

          private readonly FightTimelineDataContext _dataContext;

          public PlanAccess(FightTimelineDataContext dataContext)
          {
               _dataContext = dataContext ?? throw new ArgumentNullException(nameof(dataContext));
          }

          /// <param name="fight">The Identifier of the fight.</param>
          /// <param name="userName">The user signed in, null for a caller who is not.</param>
          /// <param name="cancellationToken"></param>
          public async Task<PlanRole> ForAsync(Guid fight, string userName, CancellationToken cancellationToken)
          {
               var plan = await ReadAsync(fight, cancellationToken).ConfigureAwait(false);
               if (plan == null)
                    return new PlanRole();

               var role = PlanRole.NoRole;
               if (!plan.Published && plan.IsOwner(userName))
                    role = PlanRole.OwnerRole;
               else if (!plan.Published && await IsEditorAsync(fight, userName, cancellationToken).ConfigureAwait(false))
                    role = PlanRole.EditorRole;

               return new PlanRole
               {
                    Exists = true,
                    Saved = plan.Saved,
                    EditorsOnly = plan.EditorsOnly,
                    Owner = plan.Owner,
                    Role = role
               };
          }

          /// <summary>
          /// Whether the user may change the fight; null when there is no such fight. Asked for every
          /// batch of commands: for a plan anyone may change it is one indexed read.
          /// </summary>
          public async Task<bool?> CanEditAsync(Guid fight, string userName, CancellationToken cancellationToken)
          {
               var plan = await ReadAsync(fight, cancellationToken).ConfigureAwait(false);
               if (plan == null)
                    return null;

               if (plan.Published)
                    return false;

               return !plan.EditorsOnly || plan.IsOwner(userName)
                    || await IsEditorAsync(fight, userName, cancellationToken).ConfigureAwait(false);
          }

          private async Task<Plan> ReadAsync(Guid fight, CancellationToken cancellationToken)
          {
               var row = await _dataContext.Fights.AsNoTracking()
                    .Where(entity => entity.Identifier == fight)
                    .Select(entity => new { entity.UserName, entity.IsDraft, entity.EditorsOnly })
                    .FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false);
               if (row == null)
                    return await ReadPublishedAsync(fight, cancellationToken).ConfigureAwait(false);

               var owner = row.UserName?.Trim();
               if (string.IsNullOrEmpty(owner) || string.Equals(owner, Anonymous, StringComparison.OrdinalIgnoreCase))
                    owner = null;
               // a plan stored before drafts existed has no flag, and counts as saved
               var saved = row.IsDraft != true;
               return new Plan(owner, saved, saved && owner != null && row.EditorsOnly == true);
          }

          // One a moderator removed too: it is still stored under its id.
          private async Task<Plan> ReadPublishedAsync(Guid id, CancellationToken cancellationToken)
          {
               var owner = await _dataContext.PublishedPlans.AsNoTracking()
                    .Where(entity => entity.Identifier == id)
                    .Select(entity => entity.UserName)
                    .FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false);
               return owner == null ? null : new Plan(owner, true, true, Published: true);
          }

          private async Task<bool> IsEditorAsync(Guid fight, string userName, CancellationToken cancellationToken)
          {
               return userName != null && await _dataContext.PlanEditors.AsNoTracking()
                    .AnyAsync(entity => entity.Fight == fight && entity.UserName == userName, cancellationToken)
                    .ConfigureAwait(false);
          }

          private sealed record Plan(string Owner, bool Saved, bool EditorsOnly, bool Published = false)
          {
               // as the names are written, not as the database compares them
               public bool IsOwner(string userName) => userName != null && Owner == userName;
          }
     }
}
