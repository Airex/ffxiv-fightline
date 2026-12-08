using System;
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
     /// It expires after Jwt:LifetimeDays (14 days when not set): the user then signs in again.
     /// </summary>
     public sealed class TokenIssuer
     {
          public const string Audience = "ffxivclient";
          public const int DefaultLifetimeDays = 14;

          private readonly IConfiguration _configuration;
          private readonly Func<DateTime> _utcNow;

          public TokenIssuer(IConfiguration configuration) : this(configuration, () => DateTime.UtcNow)
          {
          }

          /// <param name="utcNow">The clock, for tests.</param>
          public TokenIssuer(IConfiguration configuration, Func<DateTime> utcNow)
          {
               _configuration = configuration;
               _utcNow = utcNow;
               Lifetime = LifetimeOf(configuration);
          }

          public TimeSpan Lifetime { get; }

          public static TimeSpan LifetimeOf(IConfiguration configuration)
          {
               return int.TryParse(configuration["Jwt:LifetimeDays"], out var days) && days > 0
                    ? TimeSpan.FromDays(days)
                    : TimeSpan.FromDays(DefaultLifetimeDays);
          }

          public string Issue(UserEntity user)
          {
               var creds = new SigningCredentials(SigningKey(_configuration), SecurityAlgorithms.HmacSha256);

               var claims = new List<Claim>()
               {
                    new(JwtRegisteredClaimNames.Sub, user.Name),
               };

               var now = _utcNow();
               var token = new JwtSecurityToken(_configuration["Jwt:Issuer"],
                    Audience,
                    notBefore: now,
                    expires: now + Lifetime,
                    signingCredentials: creds,
                    claims: claims);

               return new JwtSecurityTokenHandler().WriteToken(token);
          }

          public static SymmetricSecurityKey SigningKey(IConfiguration configuration)
          {
               return new SymmetricSecurityKey(Encoding.UTF8.GetBytes(configuration["Jwt:Key"]!));
          }

          /// <summary>
          /// How a request's token is checked: signed with the key of the site, issued by it for this
          /// client, and not expired. A token issued before tokens expired has no expiry, and is refused.
          /// </summary>
          public static TokenValidationParameters ValidationParameters(IConfiguration configuration)
          {
               var issuer = configuration["Jwt:Issuer"];
               return new TokenValidationParameters()
               {
                    // a token has the issuer of the configuration, or none when it has none
                    ValidateIssuer = !string.IsNullOrEmpty(issuer),
                    ValidIssuer = issuer,
                    ValidateAudience = true,
                    ValidAudience = Audience,
                    ValidateLifetime = true,
                    RequireExpirationTime = true,
                    ClockSkew = TimeSpan.FromMinutes(2),
                    ValidateIssuerSigningKey = true,
                    IssuerSigningKey = SigningKey(configuration)
               };
          }
     }
}
