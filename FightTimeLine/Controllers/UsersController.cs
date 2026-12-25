using System;
using System.IdentityModel.Tokens.Jwt;
using System.Linq;
using System.Threading.Tasks;
using FightTimeLine.Auth;
using FightTimeLine.DataLayer;
using FightTimeLine.DataModels;
using FightTimeLine.Filters;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace FightTimeLine.Controllers
{
   [Route("api/[controller]")]
   public class UsersController : Controller
   {
      private readonly FightTimelineDataContext _dataContext;
      private readonly UserPasswords _passwords;
      ILogger<UsersController> _logger;

      public UsersController(FightTimelineDataContext dataContext, UserPasswords passwords,
         ILogger<UsersController> logger)
      {
         _dataContext = dataContext;
         _passwords = passwords;
         _logger = logger;
      }

      [HttpGet]
      [AllowAnonymous]
      [Route("[action]")]
      public async Task<IActionResult> Exists([FromQuery] string username)
      {
         var userEntity = await _dataContext.Users.AsNoTracking().FirstOrDefaultAsync(entity => entity.Name == username);
         return Json(userEntity != null || string.Equals(username, "anonymous", StringComparison.OrdinalIgnoreCase));
      }

      [AllowAnonymous]
      [HttpPost]
      [Route("[action]")]
      [CaptchaValidate]
      public async Task<IActionResult> CreateUser([FromBody] RegisterUserModel model)
      {
         if (string.IsNullOrWhiteSpace(model?.Username) || string.IsNullOrEmpty(model.Password) ||
             model.Username.Length > UserEntity.MaxNameLength)
            return BadRequest();

         _logger.LogInformation("Creating user for {User}", model.Username);
         if (await _dataContext.Users.AsNoTracking().AnyAsync(entity => entity.Name == model.Username))
         {
            _logger.LogInformation("Duplicate user found for user {User}", model.Username);
            return BadRequest();
         }

         var userEntity = new UserEntity { Name = model.Username };
         userEntity.PasswordHash = _passwords.Hash(userEntity, model.Password);
         await _dataContext.Users.AddAsync(userEntity);
         int inserted;
         try
         {
            inserted = await _dataContext.SaveChangesAsync();
         }
         catch (DbUpdateException)
         {
            // the unique index of Name: the same name registered at the same time
            if (!await _dataContext.Users.AsNoTracking().AnyAsync(entity => entity.Name == model.Username))
               throw;
            _logger.LogInformation("Duplicate user found for user {User}", model.Username);
            return BadRequest();
         }
         
         _logger.LogInformation("User {User} created with status: {Status}", model.Username, inserted > 0);

         return new JsonResult(new { created = inserted > 0 });
      }

      /// <summary>
      /// Deletes the account signed in and what it made (GDPR Art. 17): its fights with their edit
      /// history, their named versions, their editors and their invite links, its boss templates and
      /// catalogs of boss attacks (public ones too), its published plans with the likes and bookmarks
      /// on them, its published rotations with theirs, its own likes and bookmarks, its editing
      /// sessions and its place among the editors of the fights of others. Edits it made in
      /// the fights of others stay, as they are part of those fights, without its name.
      /// Everything goes in one save, so a failure leaves the account as it was. A like of someone
      /// else at the same moment is no failure: what is stored is read again, and deleted then.
      /// </summary>
      [Authorize]
      [HttpPost]
      [Route("[action]")]
      public async Task<IActionResult> DeleteAccount([FromBody] DeleteAccountModel model)
      {
         var name = HttpContext.User.Claims.FirstOrDefault(claim => claim.Type == JwtRegisteredClaimNames.Sub)?.Value;
         if (name == null)
            return Unauthorized();
         // the name as the token has it, not as the database compares it: "alice" does not delete "Alice"
         if (!string.Equals(model?.Confirm, name, StringComparison.Ordinal))
            return BadRequest();

         return await GalleryController.TryAsync(_dataContext, () => DeleteAccountAsync(name));
      }

      private async Task<IActionResult> DeleteAccountAsync(string name)
      {
         var user = await _dataContext.Users.FirstOrDefaultAsync(entity => entity.Name == name);
         if (user == null)
            return Unauthorized();

         var fights = await _dataContext.Fights.Where(entity => entity.UserName == name).ToListAsync();
         var fightIds = fights.Select(entity => entity.Identifier).ToList();
         var bosses = await _dataContext.Bosses.Where(entity => entity.UserName == name).ToListAsync();
         var catalogs = await _dataContext.AttackCatalogs.Where(entity => entity.UserName == name).ToListAsync();
         var ownHistory = await _dataContext.Commands.Where(entity => fightIds.Contains(entity.Fight)).ToListAsync();
         var editsElsewhere = await _dataContext.Commands
            .Where(entity => entity.UserName == name && !fightIds.Contains(entity.Fight))
            .ToListAsync();
         // the versions of its plans, and any other it made
         var versions = await _dataContext.PlanVersions
            .Where(entity => entity.UserName == name || fightIds.Contains(entity.Fight))
            .ToListAsync();
         // the editors of its plans, and its own place among the editors of others' plans
         var editors = await _dataContext.PlanEditors
            .Where(entity => entity.UserName == name || fightIds.Contains(entity.Fight))
            .ToListAsync();
         var invites = await _dataContext.PlanInvites.Where(entity => fightIds.Contains(entity.Fight)).ToListAsync();
         var sessions = await _dataContext.Sessions
            .Where(entity => entity.UserName == name || fightIds.Contains(entity.Fight))
            .ToListAsync();
         // what it published, those a moderator removed too, and what it liked and bookmarked
         var published = await _dataContext.PublishedPlans.AsNoTracking()
            .Where(entity => entity.UserName == name)
            .Select(entity => new { entity.Id, entity.Identifier, entity.Likes })
            .ToListAsync();
         var publishedIds = published.Select(entity => entity.Identifier).ToList();
         var likes = await _dataContext.PlanLikes
            .Where(entity => entity.UserName == name || publishedIds.Contains(entity.Plan))
            .ToListAsync();
         var bookmarks = await _dataContext.PlanBookmarks
            .Where(entity => entity.UserName == name || publishedIds.Contains(entity.Plan))
            .ToListAsync();
         var likedIds = likes.Select(entity => entity.Plan).Except(publishedIds).ToList();
         var liked = await _dataContext.PublishedPlans.AsNoTracking()
            .Where(entity => likedIds.Contains(entity.Identifier))
            .Select(entity => new { entity.Id, entity.Likes })
            .ToListAsync();
         // the same of rotations
         var rotations = await _dataContext.PublishedRotations.AsNoTracking()
            .Where(entity => entity.UserName == name)
            .Select(entity => new { entity.Id, entity.Identifier, entity.Likes })
            .ToListAsync();
         var rotationIds = rotations.Select(entity => entity.Identifier).ToList();
         var rotationLikes = await _dataContext.RotationLikes
            .Where(entity => entity.UserName == name || rotationIds.Contains(entity.Rotation))
            .ToListAsync();
         var rotationBookmarks = await _dataContext.RotationBookmarks
            .Where(entity => entity.UserName == name || rotationIds.Contains(entity.Rotation))
            .ToListAsync();
         var likedRotationIds = rotationLikes.Select(entity => entity.Rotation).Except(rotationIds).ToList();
         var likedRotations = await _dataContext.PublishedRotations.AsNoTracking()
            .Where(entity => likedRotationIds.Contains(entity.Identifier))
            .Select(entity => new { entity.Id, entity.Likes })
            .ToListAsync();

         _dataContext.PlanLikes.RemoveRange(likes);
         _dataContext.PlanBookmarks.RemoveRange(bookmarks);
         foreach (var plan in published)
            _dataContext.PublishedPlans.Remove(GalleryController.Attach(_dataContext, plan.Id, plan.Likes));
         // the plans of others it liked have one like less
         foreach (var plan in liked)
            GalleryController.Attach(_dataContext, plan.Id, plan.Likes).Likes--;
         _dataContext.RotationLikes.RemoveRange(rotationLikes);
         _dataContext.RotationBookmarks.RemoveRange(rotationBookmarks);
         foreach (var rotation in rotations)
            _dataContext.PublishedRotations.Remove(RotationGalleryController.Attach(_dataContext, rotation.Id, rotation.Likes));
         foreach (var rotation in likedRotations)
            RotationGalleryController.Attach(_dataContext, rotation.Id, rotation.Likes).Likes--;
         _dataContext.Commands.RemoveRange(ownHistory);
         foreach (var command in editsElsewhere)
            command.UserName = null;
         _dataContext.Sessions.RemoveRange(sessions);
         _dataContext.PlanVersions.RemoveRange(versions);
         _dataContext.PlanEditors.RemoveRange(editors);
         _dataContext.PlanInvites.RemoveRange(invites);
         _dataContext.Fights.RemoveRange(fights);
         _dataContext.Bosses.RemoveRange(bosses);
         // the public ones too: a catalog shows its owner's name
         _dataContext.AttackCatalogs.RemoveRange(catalogs);
         _dataContext.Users.Remove(user);
         await _dataContext.SaveChangesAsync();

         // no name in the log: the account is meant to be gone
         _logger.LogInformation(
            "An account was deleted with {Fights} fights, {Bosses} boss templates and {Catalogs} attack catalogs",
            fights.Count, bosses.Count, catalogs.Count);
         return Json(new DeleteAccountResult { Fights = fights.Count, Bosses = bosses.Count, Catalogs = catalogs.Count });
      }
   }
}