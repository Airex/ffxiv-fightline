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
        private ILogger<TokenController> _logger;

        public TokenController(FightTimelineDataContext dataContext, TokenIssuer tokenIssuer, ILogger<TokenController> logger)
        {
            _dataContext = dataContext;
            _tokenIssuer = tokenIssuer;
            _logger = logger;
        }

        [AllowAnonymous]
        [HttpPost]
        [Route("[action]")]
        public async Task<IActionResult> CreateToken([FromBody] LoginModel login)
        {
            // An account made with Google has no password (NULL), and the query below would
            // match a missing password to it: a password is required.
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

        private Task<UserEntity> Authenticate(LoginModel login)
        {
            _logger.LogInformation("Authenticating user {User}", login.Username);
            var found = _dataContext.Users.FirstOrDefaultAsync(entity => entity.Name == login.Username && entity.Password == login.Password);
            _logger.LogInformation("User {User} found: {Found}", login.Username, found!=null);
            return found;
        }
    }



}
