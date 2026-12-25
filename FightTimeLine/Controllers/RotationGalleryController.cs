using System;
using System.Collections.Generic;
using System.Globalization;
using System.IdentityModel.Tokens.Jwt;
using System.Linq;
using System.Linq.Expressions;
using System.Threading;
using System.Threading.Tasks;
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
   /// Published rotations: frozen copies of rotations of the rotation planner, listed for everyone.
   /// A rotation is kept in the browser only, so an account publishes the one it sends, as a new
   /// copy or in place of one of its own, and unpublishes it. Likes, bookmarks, complaints and
   /// what a moderator removes are those of the published plans (GalleryController). A copy is no
   /// plan: it opens in the rotation planner, never at the address of a plan.
   /// </summary>
   [Route("api/rotations")]
   [Authorize]
   public class RotationGalleryController : Controller
   {
      public const int PageSize = GalleryController.PageSize;

      private readonly FightTimelineDataContext _dataContext;
      private readonly FeedbackSettings _feedback;
      private readonly FeedbackSender _sender;
      private readonly FeedbackLimiter _limiter;
      private readonly ILogger<RotationGalleryController> _logger;

      public RotationGalleryController(FightTimelineDataContext dataContext, FeedbackSettings feedback,
         FeedbackSender sender, FeedbackLimiter limiter, ILogger<RotationGalleryController> logger)
      {
         _dataContext = dataContext ?? throw new ArgumentNullException(nameof(dataContext));
         _feedback = feedback ?? throw new ArgumentNullException(nameof(feedback));
         _sender = sender ?? throw new ArgumentNullException(nameof(sender));
         _limiter = limiter ?? throw new ArgumentNullException(nameof(limiter));
         _logger = logger ?? throw new ArgumentNullException(nameof(logger));
      }

      private string CurrentUserName =>
         HttpContext.User.Claims.FirstOrDefault(claim => claim.Type == JwtRegisteredClaimNames.Sub)?.Value;

      /// <summary>A published rotation of a list, as the database gives it: plain columns, never the rotation.</summary>
      public sealed class PublishedRow
      {
         public Guid Identifier { get; init; }
         public string UserName { get; init; }
         public string Title { get; init; }
         public string Description { get; init; }
         public string Job { get; init; }
         public int Level { get; init; }
         public string Preview { get; init; }
         public double Pps { get; init; }
         public int Gcd { get; init; }
         public int Opener { get; init; }
         public int Loop { get; init; }
         public bool Buffs { get; init; }
         public int Likes { get; init; }
         public DateTimeOffset CreateDate { get; init; }
         public DateTimeOffset ModifiedDate { get; init; }
         public string RemovedReason { get; init; }
         public DateTimeOffset? RemovedDate { get; init; }
      }

      /// <summary>What a list is asked for. <see cref="Name"/> is the account signed in, null for a visitor.</summary>
      public sealed class ListFilter
      {
         public string List { get; init; } = GalleryController.AllList;
         public string Name { get; init; }
         public string Job { get; init; }
         public string Text { get; init; }
         public string Sort { get; init; } = GalleryController.TopSort;
      }

      private static readonly Expression<Func<PublishedRotationEntity, PublishedRow>> ToRow = s => new PublishedRow
      {
         Identifier = s.Identifier,
         UserName = s.UserName,
         Title = s.Title,
         Description = s.Description,
         Job = s.Job,
         Level = s.Level,
         Preview = s.Preview,
         Pps = s.Pps,
         Gcd = s.Gcd,
         Opener = s.Opener,
         Loop = s.Loop,
         Buffs = s.Buffs,
         Likes = s.Likes,
         CreateDate = s.CreateDate,
         ModifiedDate = s.ModifiedDate,
         RemovedReason = s.RemovedReason,
         RemovedDate = s.RemovedDate
      };

      private static readonly Func<PublishedRotationEntity, PublishedRow> RowOf = ToRow.Compile();

      /// <summary>
      /// The published rotations of a list in its order, all of its pages. One a moderator removed
      /// is in its owner's own list only. Never sorted by the numbers a client sent. Plain columns
      /// and comparisons, so that the MySQL provider translates it (see DataContextModelTests).
      /// </summary>
      public static IQueryable<PublishedRow> ListQuery(FightTimelineDataContext dataContext, ListFilter filter)
      {
         var name = filter.Name;
         var rotations = dataContext.PublishedRotations.AsNoTracking();

         if (filter.List == GalleryController.MineList)
            rotations = rotations.Where(s => s.UserName == name);
         else
            rotations = rotations.Where(s => s.RemovedDate == null);
         if (filter.List == GalleryController.BookmarkedList)
            rotations = rotations.Where(s =>
               dataContext.RotationBookmarks.Any(mark => mark.Rotation == s.Identifier && mark.UserName == name));

         if (!string.IsNullOrEmpty(filter.Job))
         {
            var job = filter.Job;
            rotations = rotations.Where(s => s.Job == job);
         }
         if (!string.IsNullOrEmpty(filter.Text))
         {
            var pattern = GalleryController.Containing(filter.Text);
            rotations = rotations.Where(s => EF.Functions.Like(s.Title, pattern, GalleryController.LikeEscape) ||
                                             EF.Functions.Like(s.UserName, pattern, GalleryController.LikeEscape));
         }

         var sorted = filter.Sort == GalleryController.NewSort
            ? rotations.OrderByDescending(s => s.ModifiedDate)
            : rotations.OrderByDescending(s => s.Likes).ThenByDescending(s => s.ModifiedDate);
         return sorted.ThenByDescending(s => s.Id).Select(ToRow);
      }

      /// <summary>The jobs that have published rotations, with how many.</summary>
      public static IQueryable<RotationGalleryJob> JobsQuery(FightTimelineDataContext dataContext)
      {
         return dataContext.PublishedRotations
            .AsNoTracking()
            .Where(s => s.RemovedDate == null)
            .GroupBy(s => s.Job)
            .Select(rotations => new RotationGalleryJob { Job = rotations.Key, Count = rotations.Count() });
      }

      [HttpGet("list")]
      [AllowAnonymous]
      public async Task<IActionResult> List([FromQuery] string list, [FromQuery] string job, [FromQuery] string q,
         [FromQuery] string sort, [FromQuery] int page, CancellationToken cancellationToken)
      {
         var name = CurrentUserName;
         if (name == null && list is GalleryController.MineList or GalleryController.BookmarkedList)
            return Unauthorized();

         var query = ListQuery(_dataContext, new ListFilter
         {
            List = list,
            Name = name,
            Job = job?.Trim(),
            Text = q?.Trim(),
            Sort = sort
         });
         // the last page there can be, so that its first row is still a number
         page = Math.Clamp(page, 0, int.MaxValue / PageSize);
         var total = await query.CountAsync(cancellationToken).ConfigureAwait(false);
         var rows = await query.Skip(page * PageSize).Take(PageSize).ToArrayAsync(cancellationToken).ConfigureAwait(false);

         return Json(new RotationGalleryPage
         {
            Items = await DescribeAsync(rows, name, cancellationToken).ConfigureAwait(false),
            Total = total,
            Page = page,
            PageSize = PageSize
         });
      }

      [HttpGet("jobs")]
      [AllowAnonymous]
      public async Task<IActionResult> Jobs(CancellationToken cancellationToken)
      {
         var jobs = await JobsQuery(_dataContext).ToArrayAsync(cancellationToken).ConfigureAwait(false);
         return Json(jobs
            .OrderByDescending(job => job.Count)
            .ThenBy(job => job.Job, StringComparer.Ordinal)
            .ToArray());
      }

      /// <summary>
      /// A published rotation with the rotation itself. One a moderator removed is there for those
      /// who may remove it: its owner and the administrators.
      /// </summary>
      [HttpGet("item/{id}")]
      [AllowAnonymous]
      public async Task<IActionResult> Get([FromRoute] string id, CancellationToken cancellationToken)
      {
         if (!GalleryController.TryParseId(id, out var rotationId))
            return NotFound();

         var entity = await _dataContext.PublishedRotations.AsNoTracking()
            .FirstOrDefaultAsync(s => s.Identifier == rotationId, cancellationToken).ConfigureAwait(false);
         if (entity == null)
            return NotFound();
         var rotation = (await DescribeAsync(new[] { RowOf(entity) }, CurrentUserName, cancellationToken).ConfigureAwait(false))[0];
         if (rotation.Removed != null && !rotation.CanRemove)
            return NotFound();

         return Json(new PublishedRotationCopy { Rotation = rotation, Data = entity.Data });
      }

      /// <summary>
      /// Publishes the rotation sent: as a new copy, or in place of one the caller published
      /// before, which keeps its id, its likes and bookmarks and the date it was first published.
      /// </summary>
      [HttpPost("publish")]
      [RequestSizeLimit(PublishedRotationRules.MaxRequestBytes)]
      public async Task<IActionResult> Publish([FromBody] PublishRotationRequest request, CancellationToken cancellationToken)
      {
         var name = CurrentUserName;
         if (name == null || !await AccountExistsAsync(name, cancellationToken).ConfigureAwait(false))
            return Unauthorized();
         if (request == null)
            return BadRequest(GalleryController.Refusal(GalleryError.Data));
         var isNew = request.Id == null;
         var rotationId = Guid.Empty;
         if (!isNew && !GalleryController.TryParseId(request.Id, out rotationId))
            return NotFound();

         if (PublishedRotationRules.IsTooLarge(request.Data))
            return StatusCode(StatusCodes.Status413PayloadTooLarge);
         var problem = PublishedRotationRules.Normalize(request);
         if (problem != null)
            return BadRequest(GalleryController.Refusal(problem));

         var refused = await GalleryController.TryAsync<IActionResult>(_dataContext, async () =>
         {
            var now = DateTimeOffset.UtcNow;
            PublishedRotationEntity entity;
            if (isNew)
            {
               var published = await _dataContext.PublishedRotations.CountAsync(s => s.UserName == name, cancellationToken)
                  .ConfigureAwait(false);
               if (published >= PublishedRotationRules.MaxRotationsPerUser)
                  return Conflict(GalleryController.Refusal(GalleryError.Limit));

               rotationId = Guid.NewGuid();
               entity = new PublishedRotationEntity
               {
                  Identifier = rotationId,
                  // whoever is signed in, never a name the client sends
                  UserName = name,
                  Job = request.Job,
                  CreateDate = now
               };
               _dataContext.PublishedRotations.Add(entity);
            }
            else
            {
               entity = await _dataContext.PublishedRotations
                  .FirstOrDefaultAsync(s => s.Identifier == rotationId, cancellationToken).ConfigureAwait(false);
               if (entity == null)
                  return NotFound();
               // not 401: the user is signed in, the rotation is not theirs
               if (!GalleryController.IsOwner(entity.UserName, name))
                  return Forbid();
               if (entity.RemovedDate != null)
                  return Conflict(GalleryController.Refusal(GalleryError.Removed));
               // whoever liked or bookmarked it did so for its job
               if (entity.Job != request.Job)
                  return BadRequest(GalleryController.Refusal(GalleryError.Job));
            }

            entity.Title = request.Title;
            entity.Description = request.Description;
            entity.Level = request.Level;
            entity.Data = request.Data;
            entity.Preview = request.Preview;
            entity.Pps = request.Pps;
            entity.Gcd = request.Gcd;
            entity.Opener = request.Opener;
            entity.Loop = request.Loop;
            entity.Buffs = request.Buffs;
            entity.ModifiedDate = now;
            await _dataContext.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
            return null;
         }).ConfigureAwait(false);
         if (refused != null)
            return refused;

         var rows = await _dataContext.PublishedRotations.AsNoTracking()
            .Where(s => s.Identifier == rotationId)
            .Select(ToRow)
            .Take(1)
            .ToArrayAsync(cancellationToken).ConfigureAwait(false);
         return Json((await DescribeAsync(rows, name, cancellationToken).ConfigureAwait(false)).FirstOrDefault());
      }

      /// <summary>
      /// The owner deletes the copy, with its likes and bookmarks. An administrator removes it from
      /// the lists with a reason: it stays for its owner, who reads it.
      /// </summary>
      [HttpPost("item/{id}/unpublish")]
      public async Task<IActionResult> Unpublish([FromRoute] string id, [FromBody] GalleryReasonRequest request,
         CancellationToken cancellationToken)
      {
         var name = CurrentUserName;
         if (name == null)
            return Unauthorized();
         if (!GalleryController.TryParseId(id, out var rotationId))
            return NotFound();
         var isAdmin = await GalleryController.IsAdminAsync(_dataContext, name, cancellationToken).ConfigureAwait(false);

         return await GalleryController.TryAsync<IActionResult>(_dataContext, async () =>
         {
            var rotation = await _dataContext.PublishedRotations.AsNoTracking()
               .Where(s => s.Identifier == rotationId)
               .Select(s => new { s.Id, s.UserName, s.Likes })
               .FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false);
            if (rotation == null)
               return NotFound();

            if (GalleryController.IsOwner(rotation.UserName, name))
            {
               _dataContext.RotationLikes.RemoveRange(await _dataContext.RotationLikes
                  .Where(s => s.Rotation == rotationId).ToArrayAsync(cancellationToken).ConfigureAwait(false));
               _dataContext.RotationBookmarks.RemoveRange(await _dataContext.RotationBookmarks
                  .Where(s => s.Rotation == rotationId).ToArrayAsync(cancellationToken).ConfigureAwait(false));
               _dataContext.PublishedRotations.Remove(Attach(_dataContext, rotation.Id, rotation.Likes));
               await _dataContext.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
               return NoContent();
            }

            if (!isAdmin)
               return Forbid();
            var reason = (request?.Reason ?? "").Trim();
            if (reason.Length == 0 || reason.Length > PublishedRotationEntity.MaxRemovedReasonLength)
               return BadRequest(GalleryController.Refusal(GalleryError.Reason));

            var entity = Attach(_dataContext, rotation.Id, rotation.Likes);
            entity.RemovedReason = reason;
            entity.RemovedDate = DateTimeOffset.UtcNow;
            await _dataContext.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
            _logger.LogInformation("An administrator removed the published rotation {Rotation}", rotationId.ToString("N"));
            return NoContent();
         }).ConfigureAwait(false);
      }

      [HttpPost("item/{id}/like")]
      public async Task<IActionResult> Like([FromRoute] string id, [FromBody] GalleryMarkRequest request,
         CancellationToken cancellationToken)
      {
         var name = CurrentUserName;
         if (name == null || !await AccountExistsAsync(name, cancellationToken).ConfigureAwait(false))
            return Unauthorized();
         if (request == null)
            return BadRequest("Request is not provided");
         if (!GalleryController.TryParseId(id, out var rotationId))
            return NotFound();

         return await GalleryController.TryAsync<IActionResult>(_dataContext, async () =>
         {
            var rotation = await _dataContext.PublishedRotations.AsNoTracking()
               .Where(s => s.Identifier == rotationId)
               .Select(s => new { s.Id, s.UserName, s.Likes, s.RemovedDate })
               .FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false);
            if (rotation == null || rotation.RemovedDate != null)
               return NotFound();
            if (GalleryController.IsOwner(rotation.UserName, name))
               return BadRequest(GalleryController.Refusal(GalleryError.Own));

            var like = await _dataContext.RotationLikes
               .FirstOrDefaultAsync(s => s.Rotation == rotationId && s.UserName == name, cancellationToken).ConfigureAwait(false);
            if (request.On == (like != null))
               return Json(new GalleryLikes { Likes = rotation.Likes, Liked = request.On });

            var entity = Attach(_dataContext, rotation.Id, rotation.Likes);
            if (request.On)
            {
               _dataContext.RotationLikes.Add(new RotationLikeEntity
               {
                  Rotation = rotationId, UserName = name, CreateDate = DateTimeOffset.UtcNow
               });
               entity.Likes++;
            }
            else
            {
               _dataContext.RotationLikes.Remove(like);
               entity.Likes--;
            }
            // the count and the like go in one save: neither is stored without the other
            await _dataContext.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
            return Json(new GalleryLikes { Likes = entity.Likes, Liked = request.On });
         }).ConfigureAwait(false);
      }

      [HttpPost("item/{id}/bookmark")]
      public async Task<IActionResult> Bookmark([FromRoute] string id, [FromBody] GalleryMarkRequest request,
         CancellationToken cancellationToken)
      {
         var name = CurrentUserName;
         if (name == null || !await AccountExistsAsync(name, cancellationToken).ConfigureAwait(false))
            return Unauthorized();
         if (request == null)
            return BadRequest("Request is not provided");
         if (!GalleryController.TryParseId(id, out var rotationId))
            return NotFound();

         return await GalleryController.TryAsync<IActionResult>(_dataContext, async () =>
         {
            var rotation = await _dataContext.PublishedRotations.AsNoTracking()
               .Where(s => s.Identifier == rotationId)
               .Select(s => new { s.RemovedDate })
               .FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false);
            // one a moderator removed is not bookmarked any more, but a bookmark on it can be taken back
            if (rotation == null || rotation.RemovedDate != null && request.On)
               return NotFound();

            var bookmark = await _dataContext.RotationBookmarks
               .FirstOrDefaultAsync(s => s.Rotation == rotationId && s.UserName == name, cancellationToken).ConfigureAwait(false);
            if (bookmark == null && request.On)
            {
               var now = DateTimeOffset.UtcNow;
               _dataContext.RotationBookmarks.Add(new RotationBookmarkEntity
               {
                  Rotation = rotationId, UserName = name, CreateDate = now, SeenDate = now
               });
            }
            else if (bookmark != null && !request.On)
            {
               _dataContext.RotationBookmarks.Remove(bookmark);
            }
            await _dataContext.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
            return Json(new GalleryBookmark { Bookmarked = request.On });
         }).ConfigureAwait(false);
      }

      /// <summary>The caller opened the rotation: until it is updated again, their bookmark is not marked as updated.</summary>
      [HttpPost("item/{id}/seen")]
      public async Task<IActionResult> Seen([FromRoute] string id, CancellationToken cancellationToken)
      {
         var name = CurrentUserName;
         if (name == null)
            return Unauthorized();
         if (!GalleryController.TryParseId(id, out var rotationId))
            return NoContent();

         return await GalleryController.TryAsync<IActionResult>(_dataContext, async () =>
         {
            var bookmark = await _dataContext.RotationBookmarks
               .FirstOrDefaultAsync(s => s.Rotation == rotationId && s.UserName == name, cancellationToken).ConfigureAwait(false);
            if (bookmark != null)
            {
               bookmark.SeenDate = DateTimeOffset.UtcNow;
               await _dataContext.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
            }
            return NoContent();
         }).ConfigureAwait(false);
      }

      /// <summary>
      /// Sends the site a complaint about a published rotation, through the channel of Send
      /// feedback. Needs no account, and nothing of it is stored here.
      /// </summary>
      [HttpPost("item/{id}/report")]
      [AllowAnonymous]
      [RequestSizeLimit(FeedbackController.MaxBody)]
      public async Task<IActionResult> Complain([FromRoute] string id, [FromBody] GalleryReasonRequest request,
         CancellationToken cancellationToken)
      {
         if (FeedbackController.FromAnotherSite(Request))
            return StatusCode(StatusCodes.Status403Forbidden, new FeedbackError { Error = FeedbackError.InvalidRequest });
         if (!GalleryController.TryParseId(id, out var rotationId))
            return NotFound();
         var reason = (request?.Reason ?? "").Trim();
         if (reason.Length == 0 || reason.Length > GalleryController.MaxComplaintLength)
            return BadRequest(GalleryController.Refusal(GalleryError.Reason));

         var rotation = await _dataContext.PublishedRotations.AsNoTracking()
            .Where(s => s.Identifier == rotationId && s.RemovedDate == null)
            .Select(s => new { s.Title, s.UserName })
            .FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false);
         if (rotation == null)
            return NotFound();
         if (!_feedback.IsConfigured)
            return StatusCode(StatusCodes.Status503ServiceUnavailable, new FeedbackError { Error = FeedbackError.NotConfigured });
         if (!_limiter.TryAcquire(FeedbackLimiter.ClientOf(Request), out var wait))
            return RateLimited(wait);

         var link = $"{Request.Scheme}://{Request.Host}/rotation#p={rotationId:N}";
         var content = ComplaintMessage.Compose(rotation.Title, rotation.UserName, link, reason, CurrentUserName,
            DateTimeOffset.UtcNow, ComplaintSubject.Rotation);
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
      /// A published rotation to change or delete without reading the whole rotation it holds: only
      /// what is set on it is written. It is written only while it still has these likes.
      /// </summary>
      internal static PublishedRotationEntity Attach(FightTimelineDataContext dataContext, int id, int likes) =>
         dataContext.PublishedRotations.Attach(new PublishedRotationEntity { Id = id, Likes = likes }).Entity;

      /// <summary>The rotations as the caller is shown them: one query for all the likes, one for the bookmarks.</summary>
      private async Task<PublishedRotation[]> DescribeAsync(IReadOnlyCollection<PublishedRow> rows, string name,
         CancellationToken cancellationToken)
      {
         var isAdmin = false;
         var liked = new HashSet<Guid>();
         var seen = new Dictionary<Guid, DateTimeOffset>();
         if (name != null && rows.Count > 0)
         {
            var ids = rows.Select(row => row.Identifier).ToArray();
            isAdmin = await GalleryController.IsAdminAsync(_dataContext, name, cancellationToken).ConfigureAwait(false);
            liked = (await _dataContext.RotationLikes.AsNoTracking()
               .Where(s => s.UserName == name && ids.Contains(s.Rotation))
               .Select(s => s.Rotation)
               .ToArrayAsync(cancellationToken).ConfigureAwait(false)).ToHashSet();
            seen = await _dataContext.RotationBookmarks.AsNoTracking()
               .Where(s => s.UserName == name && ids.Contains(s.Rotation))
               .Select(s => new { s.Rotation, s.SeenDate })
               .ToDictionaryAsync(s => s.Rotation, s => s.SeenDate, cancellationToken).ConfigureAwait(false);
         }

         return rows.Select(row =>
         {
            var mine = GalleryController.IsOwner(row.UserName, name);
            var bookmarked = seen.TryGetValue(row.Identifier, out var seenDate);
            return new PublishedRotation
            {
               Id = row.Identifier.ToString("N"),
               Title = row.Title,
               Description = row.Description,
               Owner = row.UserName,
               Job = row.Job,
               Level = row.Level,
               Preview = row.Preview,
               Pps = row.Pps,
               Gcd = row.Gcd,
               Opener = row.Opener,
               Loop = row.Loop,
               Buffs = row.Buffs,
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

      // a token lives longer than an account that was deleted: no row for a name nobody has
      private async Task<bool> AccountExistsAsync(string name, CancellationToken cancellationToken)
      {
         return await _dataContext.Users.AsNoTracking().AnyAsync(entity => entity.Name == name, cancellationToken)
            .ConfigureAwait(false);
      }
   }
}
