using System.Collections.Generic;
using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Text;
using FightTimeLine.DataLayer;
using Microsoft.Extensions.Configuration;
using Microsoft.IdentityModel.Tokens;

namespace FightTimeLine.Auth
{
     /// <summary>
     /// Issues the token of this site, the same whichever way the user signed in:
     /// its "sub" is the user name, which the rest of the site takes as the user.
     /// </summary>
     public sealed class TokenIssuer
     {
          private readonly IConfiguration _configuration;

          public TokenIssuer(IConfiguration configuration)
          {
               _configuration = configuration;
          }

          public string Issue(UserEntity user)
          {
               var key = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(_configuration["Jwt:Key"]));
               var creds = new SigningCredentials(key, SecurityAlgorithms.HmacSha256);

               var claims = new List<Claim>()
               {
                    new(JwtRegisteredClaimNames.Sub, user.Name),
               };

               var token = new JwtSecurityToken(_configuration["Jwt:Issuer"],
                    "ffxivclient",
                    expires: null,
                    signingCredentials: creds,
                    claims: claims);

               return new JwtSecurityTokenHandler().WriteToken(token);
          }
     }
}
