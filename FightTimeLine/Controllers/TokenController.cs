using System.Threading.Tasks;
using FightTimeLine.Auth;
using FightTimeLine.DataLayer;
using FightTimeLine.DataModels;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace FightTimeLine.Controllers
{
    [Route("api/[controller]")]
    public class TokenController : Controller
    {
        private readonly FightTimelineDataContext _dataContext;
        private readonly TokenIssuer _tokenIssuer;
        private readonly UserPasswords _passwords;
        private ILogger<TokenController> _logger;

        public TokenController(FightTimelineDataContext dataContext, TokenIssuer tokenIssuer, UserPasswords passwords,
            ILogger<TokenController> logger)
        {
            _dataContext = dataContext;
            _tokenIssuer = tokenIssuer;
            _passwords = passwords;
            _logger = logger;
        }

        [AllowAnonymous]
        [HttpPost]
        [Route("[action]")]
        public async Task<IActionResult> CreateToken([FromBody] LoginModel login)
        {
            if (string.IsNullOrEmpty(login?.Username) || string.IsNullOrEmpty(login.Password))
                return Unauthorized();

            _logger.LogInformation("Creating token for user {User}", login.Username);
            IActionResult response = Unauthorized();
            var user = await Authenticate(login).ConfigureAwait(false);

            if (user != null)
            {
                _logger.LogInformation("User {User} authenticated", login.Username);
                var tokenString = _tokenIssuer.Issue(user);
                response = Ok(new { token = tokenString });
            }
            else
            {
                _logger.LogInformation("User {User} unauthenticated", login.Username);
            }
            return response;
        }

        private async Task<UserEntity> Authenticate(LoginModel login)
        {
            var user = await _dataContext.Users.FirstOrDefaultAsync(entity => entity.Name == login.Username).ConfigureAwait(false);
            _logger.LogInformation("User {User} found: {Found}", login.Username, user != null);
            if (user == null || !_passwords.Verify(user, login.Password))
                return null;

            // the password was kept in plain text or hashed the old way: it was hashed again
            if (_dataContext.ChangeTracker.HasChanges())
            {
                await _dataContext.SaveChangesAsync().ConfigureAwait(false);
                _logger.LogInformation("Password of user {User} hashed again", login.Username);
            }
            return user;
        }
    }



}
