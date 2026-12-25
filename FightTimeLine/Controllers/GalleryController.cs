using System;
using System.Collections.Generic;
using System.Globalization;
using System.IdentityModel.Tokens.Jwt;
using System.Linq;
using System.Linq.Expressions;
using System.Threading;
using System.Threading.Tasks;
using FightTimeLine.Auth;
using FightTimeLine.DataLayer;
using FightTimeLine.DataModels;
using FightTimeLine.Feedback;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace FightTimeLine.Controllers
{
   /// <summary>
   /// Published plans: frozen copies of saved plans, listed for everyone. The owner of a plan
   /// publishes it, updates the copy by publishing again, and unpublishes it. Accounts like and
   /// bookmark published plans; anyone sends the site a complaint about one; an administrator
   /// removes one with a reason, which its owner reads. A copy opens at its own id like a plan
   /// (DataController.Fight), and nobody changes it there (PlanAccess).
   /// </summary>
   [Route("api/gallery")]
   [Authorize]
   public class GalleryController : Controller
   {
      public const int PageSize = 24;
      public const int MaxComplaintLength = 1000;

      public const string AllList = "all";
      public const string BookmarkedList = "bookmarked";
      public const string MineList = "mine";
      public const string TopSort = "top";
      public const string NewSort = "new";

      private const string DefaultGame = "ffxiv";

      /// <summary>How often a change is tried when others change the same plan at the same moment.</summary>
      private const int MaxAttempts = 10;

      // not the backslash: how MySQL reads one in a text depends on its settings
      internal const string LikeEscape = "!";

      private readonly FightTimelineDataContext _dataContext;
      private readonly PlanAccess _planAccess;
      private readonly FeedbackSettings _feedback;
      private readonly FeedbackSender _sender;
      private readonly FeedbackLimiter _limiter;
      private readonly ILogger<GalleryController> _logger;

      public GalleryController(FightTimelineDataContext dataContext, PlanAccess planAccess, FeedbackSettings feedback,
         FeedbackSender sender, FeedbackLimiter limiter, ILogger<GalleryController> logger)
      {
         _dataContext = dataContext ?? throw new ArgumentNullException(nameof(dataContext));
         _planAccess = planAccess ?? throw new ArgumentNullException(nameof(planAccess));
         _feedback = feedback ?? throw new ArgumentNullException(nameof(feedback));
         _sender = sender ?? throw new ArgumentNullException(nameof(sender));
         _limiter = limiter ?? throw new ArgumentNullException(nameof(limiter));
         _logger = logger ?? throw new ArgumentNullException(nameof(logger));
      }

      private string CurrentUserName =>
         HttpContext.User.Claims.FirstOrDefault(claim => claim.Type == JwtRegisteredClaimNames.Sub)?.Value;

      /// <summary>A published plan of a list, as the database gives it: plain columns, never the plan.</summary>
      public sealed class PublishedRow
      {
         public Guid Identifier { get; init; }
         public string UserName { get; init; }
         public string Title { get; init; }
         public string Description { get; init; }
         public long Reference { get; init; }
         public string FightName { get; init; }
         public string Jobs { get; init; }
         public int Level { get; init; }
         public int Attacks { get; init; }
         public int Length { get; init; }
         public int Likes { get; init; }
         public DateTimeOffset CreateDate { get; init; }
         public DateTimeOffset ModifiedDate { get; init; }
         public string RemovedReason { get; init; }
         public DateTimeOffset? RemovedDate { get; init; }
      }

      /// <summary>What a list is asked for. <see cref="Name"/> is the account signed in, null for a visitor.</summary>
      public sealed class ListFilter
      {
         public string Game { get; init; }
         public string List { get; init; } = AllList;
         public string Name { get; init; }
         public long? Fight { get; init; }
         public IReadOnlyCollection<string> With { get; init; } = Array.Empty<string>();
         public IReadOnlyCollection<string> Without { get; init; } = Array.Empty<string>();
         public string Text { get; init; }
         public string Sort { get; init; } = TopSort;
      }

      private static readonly Expression<Func<PublishedPlanEntity, PublishedRow>> ToRow = s => new PublishedRow
      {
         Identifier = s.Identifier,
         UserName = s.UserName,
         Title = s.Title,
         Description = s.Description,
         Reference = s.Reference,
         FightName = s.FightName,
         Jobs = s.Jobs,
         Level = s.Level,
         Attacks = s.Attacks,
         Length = s.Length,
         Likes = s.Likes,
         CreateDate = s.CreateDate,
         ModifiedDate = s.ModifiedDate,
         RemovedReason = s.RemovedReason,
         RemovedDate = s.RemovedDate
      };

      private static readonly Func<PublishedPlanEntity, PublishedRow> RowOf = ToRow.Compile();

      /// <summary>
      /// The published plans of a list in its order, all of its pages. One a moderator removed is
      /// in its owner's own list only. Plain columns and comparisons, as in the query of the fights,
      /// so that the MySQL provider translates it (see DataContextModelTests).
      /// </summary>
      public static IQueryable<PublishedRow> ListQuery(FightTimelineDataContext dataContext, ListFilter filter)
      {
         var game = filter.Game;
         var name = filter.Name;
         var plans = dataContext.PublishedPlans.AsNoTracking().Where(s => s.Game == game);

         if (filter.List == MineList)
            plans = plans.Where(s => s.UserName == name);
         else
            plans = plans.Where(s => s.RemovedDate == null);
         if (filter.List == BookmarkedList)
            plans = plans.Where(s => dataContext.PlanBookmarks.Any(mark => mark.Plan == s.Identifier && mark.UserName == name));

         if (filter.Fight is { } reference)
            plans = plans.Where(s => s.Reference == reference);
         foreach (var job in filter.With)
         {
            var pattern = Containing(PublishedPlanRules.JoinJobs(new[] { job }));
            plans = plans.Where(s => EF.Functions.Like(s.Jobs, pattern, LikeEscape));
         }
         foreach (var job in filter.Without)
         {
            var pattern = Containing(PublishedPlanRules.JoinJobs(new[] { job }));
            plans = plans.Where(s => !EF.Functions.Like(s.Jobs, pattern, LikeEscape));
         }
         if (!string.IsNullOrEmpty(filter.Text))
         {
            var pattern = Containing(filter.Text);
            plans = plans.Where(s => EF.Functions.Like(s.Title, pattern, LikeEscape) ||
                                     EF.Functions.Like(s.UserName, pattern, LikeEscape));
         }

         var sorted = filter.Sort == NewSort
            ? plans.OrderByDescending(s => s.ModifiedDate)
            : plans.OrderByDescending(s => s.Likes).ThenByDescending(s => s.ModifiedDate);
         return sorted.ThenByDescending(s => s.Id).Select(ToRow);
      }

      /// <summary>
      /// The fights that have published plans, with how many and the name the plan last published
      /// or updated gives the fight.
      /// </summary>
      public static IQueryable<GalleryFight> FightsQuery(FightTimelineDataContext dataContext, string game)
      {
         return dataContext.PublishedPlans
            .AsNoTracking()
            .Where(s => s.Game == game && s.RemovedDate == null)
            .GroupBy(s => s.Reference)
            .Select(plans => new GalleryFight
            {
               Reference = plans.Key,
               Count = plans.Count(),
               Name = dataContext.PublishedPlans
                  .Where(s => s.Game == game && s.RemovedDate == null && s.Reference == plans.Key)
                  .OrderByDescending(s => s.ModifiedDate)
                  .ThenByDescending(s => s.Id)
                  .Select(s => s.FightName)
                  .FirstOrDefault()
            });
      }

      /// <summary>
      /// A published plan as an opened plan: view-only for everyone, its owner too. Null when there
      /// is none with the id, or a moderator removed it and it is not the caller's to see.
      /// </summary>
      /// <param name="dataContext"></param>
      /// <param name="id">The Identifier of the published plan.</param>
      /// <param name="name">The account signed in, null for a visitor.</param>
      /// <param name="cancellationToken"></param>
      public static async Task<FightData> OpenAsync(FightTimelineDataContext dataContext, Guid id, string name,
         CancellationToken cancellationToken)
      {
         var entity = await dataContext.PublishedPlans.AsNoTracking()
            .FirstOrDefaultAsync(s => s.Identifier == id, cancellationToken).ConfigureAwait(false);
         if (entity == null)
            return null;
         var plan = (await DescribeAsync(dataContext, new[] { RowOf(entity) }, name, cancellationToken)
            .ConfigureAwait(false))[0];
         if (!IsVisible(plan))
            return null;

         return new FightData
         {
            Id = plan.Id,
            Name = plan.Title,
            UserName = plan.Owner,
            Data = entity.Data,
            IsDraft = false,
            DateModified = plan.Modified,
            Game = entity.Game,
            EditorsOnly = true,
            CanEdit = false,
            Role = PlanRole.NoRole,
            Published = plan
         };
      }

      [HttpGet("list/{game}")]
      [AllowAnonymous]
      public async Task<IActionResult> List([FromRoute] string game, [FromQuery] string list, [FromQuery] long? fight,
         [FromQuery] string with, [FromQuery] string without, [FromQuery] string q, [FromQuery] string sort,
         [FromQuery] int page, CancellationToken cancellationToken)
      {
         var name = CurrentUserName;
         if (name == null && list is MineList or BookmarkedList)
            return Unauthorized();

         var query = ListQuery(_dataContext, new ListFilter
         {
            Game = game,
            List = list,
            Name = name,
            Fight = fight,
            With = JobsOf(with),
            Without = JobsOf(without),
            Text = q?.Trim(),
            Sort = sort
         });
         // the last page there can be, so that its first row is still a number
         page = Math.Clamp(page, 0, int.MaxValue / PageSize);
         var total = await query.CountAsync(cancellationToken).ConfigureAwait(false);
         var rows = await query.Skip(page * PageSize).Take(PageSize).ToArrayAsync(cancellationToken).ConfigureAwait(false);

         return Json(new GalleryPage
         {
            Items = await DescribeAsync(_dataContext, rows, name, cancellationToken).ConfigureAwait(false),
            Total = total,
            Page = page,
            PageSize = PageSize
         });
      }

      [HttpGet("fights/{game}")]
      [AllowAnonymous]
      public async Task<IActionResult> Fights([FromRoute] string game, CancellationToken cancellationToken)
      {
         var fights = await FightsQuery(_dataContext, game).ToArrayAsync(cancellationToken).ConfigureAwait(false);
         return Json(fights
            .OrderByDescending(fight => fight.Count)
            .ThenBy(fight => fight.Name, StringComparer.OrdinalIgnoreCase)
            .ToArray());
      }

      [HttpGet("plan/{id}")]
      [AllowAnonymous]
      public async Task<IActionResult> Get([FromRoute] string id, CancellationToken cancellationToken)
      {
         if (!TryParseId(id, out var planId))
            return NotFound();

         var plan = await OneAsync(s => s.Identifier == planId, CurrentUserName, cancellationToken).ConfigureAwait(false);
         return plan != null && IsVisible(plan) ? Json(plan) : NotFound();
      }

      /// <summary>What was published from the plan, for its owner; null when nothing is.</summary>
      [HttpGet("source/{fight}")]
      public async Task<IActionResult> Source([FromRoute] string fight, CancellationToken cancellationToken)
      {
         var name = CurrentUserName;
         if (name == null)
            return Unauthorized();
         if (!TryParseId(fight, out var fightId))
            return NotFound();

         var role = await _planAccess.ForAsync(fightId, name, cancellationToken).ConfigureAwait(false);
         if (!role.Exists)
            return NotFound();
         // not 401: the user is signed in, the plan is not theirs
         if (role.Role != PlanRole.OwnerRole)
            return Forbid();

         return Json(await OneAsync(s => s.Source == fightId, name, cancellationToken).ConfigureAwait(false));
      }

      /// <summary>
      /// Publishes a saved plan of the caller, or updates the copy published from it before: that
      /// one keeps its id, its likes and bookmarks and the date it was first published.
      /// </summary>
      [HttpPost("publish")]
      [RequestSizeLimit(PublishedPlanRules.MaxRequestBytes)]
      public async Task<IActionResult> Publish([FromBody] PublishRequest request, CancellationToken cancellationToken)
      {
         var name = CurrentUserName;
         if (name == null || !await AccountExistsAsync(name, cancellationToken).ConfigureAwait(false))
            return Unauthorized();
         if (request == null)
            return BadRequest(Refusal(GalleryError.Data));
         if (!TryParseId(request.Fight, out var fightId))
            return NotFound();

         var role = await _planAccess.ForAsync(fightId, name, cancellationToken).ConfigureAwait(false);
         if (!role.Exists || !role.Saved)
            return NotFound();
         if (role.Role != PlanRole.OwnerRole)
            return Forbid();

         if (PublishedPlanRules.IsTooLarge(request.Data))
            return StatusCode(StatusCodes.Status413PayloadTooLarge);
         var problem = PublishedPlanRules.Normalize(request);
         if (problem != null)
            return BadRequest(Refusal(problem));
         var game = await GameOfAsync(fightId, cancellationToken).ConfigureAwait(false);
         if (game.Length > AttackCatalogEntity.MaxGameLength)
            return BadRequest(Refusal(GalleryError.Fight));

         var refused = await TryAsync<IActionResult>(_dataContext, async () =>
         {
            var now = DateTimeOffset.UtcNow;
            var entity = await _dataContext.PublishedPlans
               .FirstOrDefaultAsync(s => s.Source == fightId, cancellationToken).ConfigureAwait(false);
            if (entity?.RemovedDate != null)
               return Conflict(Refusal(GalleryError.Removed));
            if (entity == null)
            {
               var published = await _dataContext.PublishedPlans.CountAsync(s => s.UserName == name, cancellationToken)
                  .ConfigureAwait(false);
               if (published >= PublishedPlanRules.MaxPlansPerUser)
                  return Conflict(Refusal(GalleryError.Limit));

               entity = new PublishedPlanEntity
               {
                  Identifier = Guid.NewGuid(),
                  Source = fightId,
                  // whoever is signed in, never a name the client sends
                  UserName = name,
                  CreateDate = now
               };
               _dataContext.PublishedPlans.Add(entity);
            }

            entity.Title = request.Title;
            entity.Description = request.Description;
            entity.Game = game;
            entity.Reference = request.Reference;
            entity.FightName = request.FightName;
            entity.Jobs = PublishedPlanRules.JoinJobs(request.Jobs);
            entity.Level = request.Level;
            entity.Attacks = request.Attacks;
            entity.Length = request.Length;
            entity.Data = request.Data;
            entity.ModifiedDate = now;
            await _dataContext.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
            return null;
         }).ConfigureAwait(false);

         return refused ?? Json(await OneAsync(s => s.Source == fightId, name, cancellationToken).ConfigureAwait(false));
      }

      /// <summary>
      /// The owner deletes the copy, with its likes and bookmarks. An administrator removes it from
      /// the lists with a reason: it stays for its owner, who reads it.
      /// </summary>
      [HttpPost("plan/{id}/unpublish")]
      public async Task<IActionResult> Unpublish([FromRoute] string id, [FromBody] GalleryReasonRequest request,
         CancellationToken cancellationToken)
      {
         var name = CurrentUserName;
         if (name == null)
            return Unauthorized();
         if (!TryParseId(id, out var planId))
            return NotFound();
         var isAdmin = await IsAdminAsync(_dataContext, name, cancellationToken).ConfigureAwait(false);

         return await TryAsync<IActionResult>(_dataContext, async () =>
         {
            var plan = await _dataContext.PublishedPlans.AsNoTracking()
               .Where(s => s.Identifier == planId)
               .Select(s => new { s.Id, s.UserName, s.Likes })
               .FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false);
            if (plan == null)
               return NotFound();

            if (IsOwner(plan.UserName, name))
            {
               _dataContext.PlanLikes.RemoveRange(await _dataContext.PlanLikes
                  .Where(s => s.Plan == planId).ToArrayAsync(cancellationToken).ConfigureAwait(false));
               _dataContext.PlanBookmarks.RemoveRange(await _dataContext.PlanBookmarks
                  .Where(s => s.Plan == planId).ToArrayAsync(cancellationToken).ConfigureAwait(false));
               _dataContext.PublishedPlans.Remove(Attach(_dataContext, plan.Id, plan.Likes));
               await _dataContext.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
               return NoContent();
            }

            if (!isAdmin)
               return Forbid();
            var reason = (request?.Reason ?? "").Trim();
            if (reason.Length == 0 || reason.Length > PublishedPlanEntity.MaxRemovedReasonLength)
               return BadRequest(Refusal(GalleryError.Reason));

            var entity = Attach(_dataContext, plan.Id, plan.Likes);
            entity.RemovedReason = reason;
            entity.RemovedDate = DateTimeOffset.UtcNow;
            await _dataContext.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
            _logger.LogInformation("An administrator removed the published plan {Plan}", planId.ToString("N"));
            return NoContent();
         }).ConfigureAwait(false);
      }

      [HttpPost("plan/{id}/like")]
      public async Task<IActionResult> Like([FromRoute] string id, [FromBody] GalleryMarkRequest request,
         CancellationToken cancellationToken)
      {
         var name = CurrentUserName;
         if (name == null || !await AccountExistsAsync(name, cancellationToken).ConfigureAwait(false))
            return Unauthorized();
         if (request == null)
            return BadRequest("Request is not provided");
         if (!TryParseId(id, out var planId))
            return NotFound();

         return await TryAsync<IActionResult>(_dataContext, async () =>
         {
            var plan = await _dataContext.PublishedPlans.AsNoTracking()
               .Where(s => s.Identifier == planId)
               .Select(s => new { s.Id, s.UserName, s.Likes, s.RemovedDate })
               .FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false);
            if (plan == null || plan.RemovedDate != null)
               return NotFound();
            if (IsOwner(plan.UserName, name))
               return BadRequest(Refusal(GalleryError.Own));

            var like = await _dataContext.PlanLikes
               .FirstOrDefaultAsync(s => s.Plan == planId && s.UserName == name, cancellationToken).ConfigureAwait(false);
            if (request.On == (like != null))
               return Json(new GalleryLikes { Likes = plan.Likes, Liked = request.On });

            var entity = Attach(_dataContext, plan.Id, plan.Likes);
            if (request.On)
            {
               _dataContext.PlanLikes.Add(new PlanLikeEntity { Plan = planId, UserName = name, CreateDate = DateTimeOffset.UtcNow });
               entity.Likes++;
            }
            else
            {
               _dataContext.PlanLikes.Remove(like);
               entity.Likes--;
            }
            // the count and the like go in one save: neither is stored without the other
            await _dataContext.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
            return Json(new GalleryLikes { Likes = entity.Likes, Liked = request.On });
         }).ConfigureAwait(false);
      }

      [HttpPost("plan/{id}/bookmark")]
      public async Task<IActionResult> Bookmark([FromRoute] string id, [FromBody] GalleryMarkRequest request,
         CancellationToken cancellationToken)
      {
         var name = CurrentUserName;
         if (name == null || !await AccountExistsAsync(name, cancellationToken).ConfigureAwait(false))
            return Unauthorized();
         if (request == null)
            return BadRequest("Request is not provided");
         if (!TryParseId(id, out var planId))
            return NotFound();

         return await TryAsync<IActionResult>(_dataContext, async () =>
         {
            var plan = await _dataContext.PublishedPlans.AsNoTracking()
               .Where(s => s.Identifier == planId)
               .Select(s => new { s.RemovedDate })
               .FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false);
            // one a moderator removed is not bookmarked any more, but a bookmark on it can be taken back
            if (plan == null || plan.RemovedDate != null && request.On)
               return NotFound();

            var bookmark = await _dataContext.PlanBookmarks
               .FirstOrDefaultAsync(s => s.Plan == planId && s.UserName == name, cancellationToken).ConfigureAwait(false);
            if (bookmark == null && request.On)
            {
               var now = DateTimeOffset.UtcNow;
               _dataContext.PlanBookmarks.Add(new PlanBookmarkEntity { Plan = planId, UserName = name, CreateDate = now, SeenDate = now });
            }
            else if (bookmark != null && !request.On)
            {
               _dataContext.PlanBookmarks.Remove(bookmark);
            }
            await _dataContext.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
            return Json(new GalleryBookmark { Bookmarked = request.On });
         }).ConfigureAwait(false);
      }

      /// <summary>The caller opened the plan: until it is updated again, their bookmark is not marked as updated.</summary>
      [HttpPost("plan/{id}/seen")]
      public async Task<IActionResult> Seen([FromRoute] string id, CancellationToken cancellationToken)
      {
         var name = CurrentUserName;
         if (name == null)
            return Unauthorized();
         if (!TryParseId(id, out var planId))
            return NoContent();

         return await TryAsync<IActionResult>(_dataContext, async () =>
         {
            var bookmark = await _dataContext.PlanBookmarks
               .FirstOrDefaultAsync(s => s.Plan == planId && s.UserName == name, cancellationToken).ConfigureAwait(false);
            if (bookmark != null)
            {
               bookmark.SeenDate = DateTimeOffset.UtcNow;
               await _dataContext.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
            }
            return NoContent();
         }).ConfigureAwait(false);
      }

      /// <summary>
      /// Sends the site a complaint about a published plan, through the channel of Send feedback.
      /// Needs no account, and nothing of it is stored here.
      /// </summary>
      [HttpPost("plan/{id}/report")]
      [AllowAnonymous]
      [RequestSizeLimit(FeedbackController.MaxBody)]
      public async Task<IActionResult> Complain([FromRoute] string id, [FromBody] GalleryReasonRequest request,
         CancellationToken cancellationToken)
      {
         if (FeedbackController.FromAnotherSite(Request))
            return StatusCode(StatusCodes.Status403Forbidden, new FeedbackError { Error = FeedbackError.InvalidRequest });
         if (!TryParseId(id, out var planId))
            return NotFound();
         var reason = (request?.Reason ?? "").Trim();
         if (reason.Length == 0 || reason.Length > MaxComplaintLength)
            return BadRequest(Refusal(GalleryError.Reason));

         var plan = await _dataContext.PublishedPlans.AsNoTracking()
            .Where(s => s.Identifier == planId && s.RemovedDate == null)
            .Select(s => new { s.Title, s.UserName })
            .FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false);
         if (plan == null)
            return NotFound();
         if (!_feedback.IsConfigured)
            return StatusCode(StatusCodes.Status503ServiceUnavailable, new FeedbackError { Error = FeedbackError.NotConfigured });
         if (!_limiter.TryAcquire(FeedbackLimiter.ClientOf(Request), out var wait))
            return RateLimited(wait);

         var link = $"{Request.Scheme}://{Request.Host}/{planId:N}";
         var content = ComplaintMessage.Compose(plan.Title, plan.UserName, link, reason, CurrentUserName, DateTimeOffset.UtcNow);
         var (outcome, retryAfter) = await _sender.SendAsync(content, cancellationToken).ConfigureAwait(false);
         return outcome switch
         {
            FeedbackOutcome.Sent => NoContent(),
            FeedbackOutcome.RateLimited => RateLimited(retryAfter),
            _ => StatusCode(StatusCodes.Status502BadGateway, new FeedbackError { Error = FeedbackError.Unavailable })
         };
      }

      private IActionResult RateLimited(TimeSpan? wait)
      {
         if (wait is { } after)
            Response.Headers.RetryAfter = Math.Max(1, (int)Math.Ceiling(after.TotalSeconds)).ToString(CultureInfo.InvariantCulture);
         return StatusCode(StatusCodes.Status429TooManyRequests, new FeedbackError { Error = FeedbackError.RateLimited });
      }

      /// <summary>
      /// Makes a change, and makes it again from what is stored now when someone changed the same
      /// plan in between: the count of likes was another one, or a unique index refused what the
      /// same account had sent twice. The second time that like is there, and nothing is added.
      /// Deleting an account does the same, as it takes back its likes, and so do the published
      /// rotations.
      /// </summary>
      internal static async Task<T> TryAsync<T>(FightTimelineDataContext dataContext, Func<Task<T>> change)
      {
         for (var attempt = 1; ; attempt++)
         {
            try
            {
               return await change().ConfigureAwait(false);
            }
            catch (DbUpdateException) when (attempt < MaxAttempts)
            {
               dataContext.ChangeTracker.Clear();
            }
         }
      }

      /// <summary>
      /// A published plan to change or delete without reading the whole plan it holds: only what is
      /// set on it is written. It is written only while it still has these likes.
      /// </summary>
      internal static PublishedPlanEntity Attach(FightTimelineDataContext dataContext, int id, int likes) =>
         dataContext.PublishedPlans.Attach(new PublishedPlanEntity { Id = id, Likes = likes }).Entity;

      private async Task<PublishedPlan> OneAsync(Expression<Func<PublishedPlanEntity, bool>> which, string name,
         CancellationToken cancellationToken)
      {
         var rows = await _dataContext.PublishedPlans.AsNoTracking().Where(which).Select(ToRow).Take(1)
            .ToArrayAsync(cancellationToken).ConfigureAwait(false);
         return (await DescribeAsync(_dataContext, rows, name, cancellationToken).ConfigureAwait(false)).FirstOrDefault();
      }

      /// <summary>The plans as the caller is shown them: one query for all the likes, one for the bookmarks.</summary>
      private static async Task<PublishedPlan[]> DescribeAsync(FightTimelineDataContext dataContext,
         IReadOnlyCollection<PublishedRow> rows, string name, CancellationToken cancellationToken)
      {
         var isAdmin = false;
         var liked = new HashSet<Guid>();
         var seen = new Dictionary<Guid, DateTimeOffset>();
         if (name != null && rows.Count > 0)
         {
            var ids = rows.Select(row => row.Identifier).ToArray();
            isAdmin = await IsAdminAsync(dataContext, name, cancellationToken).ConfigureAwait(false);
            liked = (await dataContext.PlanLikes.AsNoTracking()
               .Where(s => s.UserName == name && ids.Contains(s.Plan))
               .Select(s => s.Plan)
               .ToArrayAsync(cancellationToken).ConfigureAwait(false)).ToHashSet();
            seen = await dataContext.PlanBookmarks.AsNoTracking()
               .Where(s => s.UserName == name && ids.Contains(s.Plan))
               .Select(s => new { s.Plan, s.SeenDate })
               .ToDictionaryAsync(s => s.Plan, s => s.SeenDate, cancellationToken).ConfigureAwait(false);
         }

         return rows.Select(row =>
         {
            var mine = IsOwner(row.UserName, name);
            var bookmarked = seen.TryGetValue(row.Identifier, out var seenDate);
            return new PublishedPlan
            {
               Id = row.Identifier.ToString("N"),
               Title = row.Title,
               Description = row.Description,
               Owner = row.UserName,
               Reference = row.Reference,
               FightName = row.FightName,
               Jobs = PublishedPlanRules.SplitJobs(row.Jobs),
               Level = row.Level,
               Attacks = row.Attacks,
               Length = row.Length,
               Likes = row.Likes,
               Liked = liked.Contains(row.Identifier),
               Bookmarked = bookmarked,
               UpdatedSince = bookmarked && row.ModifiedDate > seenDate,
               Published = row.CreateDate,
               Modified = row.ModifiedDate,
               Mine = mine,
               CanRemove = mine || isAdmin,
               Removed = row.RemovedDate is { } date
                  ? new PublishedPlanRemoval { Reason = row.RemovedReason, Date = date }
                  : null
            };
         }).ToArray();
      }

      /// <summary>One a moderator removed is seen by those who may remove it: its owner and the administrators.</summary>
      private static bool IsVisible(PublishedPlan plan) => plan.Removed == null || plan.CanRemove;

      // as the names are written, as PlanAccess takes the owner of a plan
      internal static bool IsOwner(string owner, string name) => name != null && owner == name;

      internal static async Task<bool> IsAdminAsync(FightTimelineDataContext dataContext, string name,
         CancellationToken cancellationToken)
      {
         return await dataContext.Users.AsNoTracking()
            .AnyAsync(entity => entity.Name == name && entity.IsAdmin, cancellationToken).ConfigureAwait(false);
      }

      // a token lives longer than an account that was deleted: no row for a name nobody has
      private async Task<bool> AccountExistsAsync(string name, CancellationToken cancellationToken)
      {
         return await _dataContext.Users.AsNoTracking().AnyAsync(entity => entity.Name == name, cancellationToken)
            .ConfigureAwait(false);
      }

      /// <summary>
      /// The game of the plan as the catalogs of boss attacks keep it: its name alone, where a plan
      /// may have a part of the game after a colon.
      /// </summary>
      private async Task<string> GameOfAsync(Guid fightId, CancellationToken cancellationToken)
      {
         var game = await _dataContext.Fights.AsNoTracking()
            .Where(entity => entity.Identifier == fightId)
            .Select(entity => entity.Game)
            .FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false);
         var name = (game ?? "").Split(':')[0].Trim();
         return name.Length > 0 ? name : DefaultGame;
      }

      private static string[] JobsOf(string value) =>
         (value ?? "").Split(',', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries)
         .Distinct()
         .Take(PublishedPlanRules.MaxJobs)
         .ToArray();

      /// <summary>The pattern of LIKE for a text that has this one in it, whatever characters it has.</summary>
      internal static string Containing(string text) => "%" + text
         .Replace(LikeEscape, LikeEscape + LikeEscape)
         .Replace("%", LikeEscape + "%")
         .Replace("_", LikeEscape + "_") + "%";

      internal static GalleryError Refusal(string error) => new GalleryError { Error = error };

      internal static bool TryParseId(string id, out Guid guid) =>
         Guid.TryParse(id, out guid) || Guid.TryParseExact(id, "N", out guid);
   }
}
