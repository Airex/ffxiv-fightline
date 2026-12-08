using System;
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
   }
}