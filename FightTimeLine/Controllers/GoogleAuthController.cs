using System;
using System.IdentityModel.Tokens.Jwt;
using System.Linq;
using System.Threading.Tasks;
using FightTimeLine.Auth;
using FightTimeLine.Contracts;
using FightTimeLine.DataLayer;
using FightTimeLine.DataModels;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace FightTimeLine.Controllers
{
     /// <summary>
     /// Sign in with Google. Google proves who the user is; the account, its name and the token
     /// are this site's own, as for a password: the rest of the site does not know the difference.
     /// </summary>
     [Route("api/google")]
     public class GoogleAuthController : Controller
     {
          public const int MaxUserNameLength = 64;

          private readonly FightTimelineDataContext _dataContext;
          private readonly IGoogleTokenValidator _validator;
          private readonly TokenIssuer _tokenIssuer;
          private readonly ILogger<GoogleAuthController> _logger;

          public GoogleAuthController(FightTimelineDataContext dataContext, IGoogleTokenValidator validator,
               TokenIssuer tokenIssuer, ILogger<GoogleAuthController> logger)
          {
               _dataContext = dataContext ?? throw new ArgumentNullException(nameof(dataContext));
               _validator = validator ?? throw new ArgumentNullException(nameof(validator));
               _tokenIssuer = tokenIssuer ?? throw new ArgumentNullException(nameof(tokenIssuer));
               _logger = logger ?? throw new ArgumentNullException(nameof(logger));
          }

          private string CurrentUserName =>
               HttpContext.User.Claims.FirstOrDefault(claim => claim.Type == JwtRegisteredClaimNames.Sub)?.Value;

          /// <summary>The client id the page needs to show the Google button; null when it is off.</summary>
          [AllowAnonymous]
          [HttpGet("config")]
          public IActionResult Config()
          {
               return Json(new GoogleConfig { ClientId = _validator.ClientId });
          }

          /// <summary>
          /// Signs in the account linked to the Google account, or says that there is none yet.
          /// </summary>
          [AllowAnonymous]
          [HttpPost("signin")]
          public async Task<IActionResult> SignIn([FromBody] GoogleCredentialModel model)
          {
               var subject = await _validator.ValidateAsync(model?.Credential).ConfigureAwait(false);
               if (subject == null)
                    return Unauthorized(new GoogleError { Error = GoogleError.InvalidCredential });

               var user = await _dataContext.Users.AsNoTracking()
                    .FirstOrDefaultAsync(entity => entity.GoogleSubject == subject).ConfigureAwait(false);
               if (user == null)
               {
                    _logger.LogInformation("Google sign-in of an account not registered yet");
                    return Json(new GoogleSignInResult { RegistrationRequired = true });
               }

               _logger.LogInformation("User {User} signed in with Google", user.Name);
               return Json(new GoogleSignInResult { Token = _tokenIssuer.Issue(user), Username = user.Name });
          }

          /// <summary>
          /// Makes an account for a Google account that has none, with the name the user chose,
          /// and signs it in. The account has no password.
          /// </summary>
          [AllowAnonymous]
          [HttpPost("register")]
          public async Task<IActionResult> Register([FromBody] GoogleRegisterModel model)
          {
               var subject = await _validator.ValidateAsync(model?.Credential).ConfigureAwait(false);
               if (subject == null)
                    return Unauthorized(new GoogleError { Error = GoogleError.InvalidCredential });

               var name = model.Username?.Trim();
               if (!IsValidUserName(name))
                    return BadRequest(new GoogleError { Error = GoogleError.InvalidUsername });

               if (await _dataContext.Users.AnyAsync(entity => entity.GoogleSubject == subject).ConfigureAwait(false))
                    return Conflict(new GoogleError { Error = GoogleError.AlreadyRegistered });

               if (await _dataContext.Users.AnyAsync(entity => entity.Name == name).ConfigureAwait(false))
                    return Conflict(new GoogleError { Error = GoogleError.UsernameTaken });

               var user = new UserEntity { Name = name, Password = null, GoogleSubject = subject };
               await _dataContext.Users.AddAsync(user).ConfigureAwait(false);
               try
               {
                    await _dataContext.SaveChangesAsync().ConfigureAwait(false);
               }
               catch (DbUpdateException)
               {
                    // a unique index: the same Google account, or the same name, registered at the
                    // same time. Which one is read again: the error of the database does not say it
                    // the same way on every server.
                    if (await _dataContext.Users.AsNoTracking().AnyAsync(entity => entity.GoogleSubject == subject)
                             .ConfigureAwait(false))
                         return Conflict(new GoogleError { Error = GoogleError.AlreadyRegistered });
                    if (await _dataContext.Users.AsNoTracking().AnyAsync(entity => entity.Name == name)
                             .ConfigureAwait(false))
                         return Conflict(new GoogleError { Error = GoogleError.UsernameTaken });
                    throw;
               }

               _logger.LogInformation("User {User} created with Google", name);
               return Json(new GoogleSignInResult { Token = _tokenIssuer.Issue(user), Username = user.Name });
          }

          /// <summary>
          /// Links a Google account to the account signed in, so that it can sign in with Google too.
          /// Linking the Google account that is linked already does nothing.
          /// </summary>
          [Authorize]
          [HttpPost("link")]
          public async Task<IActionResult> Link([FromBody] GoogleCredentialModel model)
          {
               var name = CurrentUserName;
               var user = string.IsNullOrEmpty(name)
                    ? null
                    : await _dataContext.Users.FirstOrDefaultAsync(entity => entity.Name == name).ConfigureAwait(false);
               if (user == null)
                    return Unauthorized();

               // 400, not 401: the token of this site is good, the Google one is not
               var subject = await _validator.ValidateAsync(model?.Credential).ConfigureAwait(false);
               if (subject == null)
                    return BadRequest(new GoogleError { Error = GoogleError.InvalidCredential });

               if (user.GoogleSubject == subject)
                    return NoContent();

               if (user.GoogleSubject != null)
                    return Conflict(new GoogleError { Error = GoogleError.AccountHasOtherGoogle });

               // another account: this one may have been linked to it meanwhile, which is not a conflict
               if (await _dataContext.Users.AnyAsync(entity => entity.GoogleSubject == subject && entity.Id != user.Id)
                        .ConfigureAwait(false))
                    return Conflict(new GoogleError { Error = GoogleError.LinkedToOtherAccount });

               user.GoogleSubject = subject;
               try
               {
                    // saved only while the account still has no Google account (a concurrency token)
                    await _dataContext.SaveChangesAsync().ConfigureAwait(false);
               }
               catch (DbUpdateConcurrencyException)
               {
                    // a Google account was linked to this account at the same time
                    var linked = await _dataContext.Users.AsNoTracking()
                         .Where(entity => entity.Id == user.Id)
                         .Select(entity => entity.GoogleSubject)
                         .FirstOrDefaultAsync().ConfigureAwait(false);
                    if (linked == subject)
                         return NoContent();
                    return Conflict(new GoogleError { Error = GoogleError.AccountHasOtherGoogle });
               }
               catch (DbUpdateException)
               {
                    return Conflict(new GoogleError { Error = GoogleError.LinkedToOtherAccount });
               }

               _logger.LogInformation("User {User} linked a Google account", user.Name);
               return NoContent();
          }

          /// <summary>
          /// A name other users see on fights: not empty, not too long, no control characters,
          /// and not "anonymous", the name of fights saved without an account.
          /// </summary>
          public static bool IsValidUserName(string name)
          {
               return !string.IsNullOrWhiteSpace(name)
                      && name.Length <= MaxUserNameLength
                      && !name.Any(char.IsControl)
                      && !string.Equals(name, "anonymous", StringComparison.OrdinalIgnoreCase);
          }
     }
}
