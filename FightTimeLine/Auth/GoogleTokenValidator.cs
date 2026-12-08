using System.Threading.Tasks;
using FightTimeLine.Contracts;
using Google.Apis.Auth;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;

namespace FightTimeLine.Auth
{
     /// <summary>
     /// Checks Google ID tokens with Google's public keys: the signature, the issuer, the expiry
     /// and that the token was issued for this site's client id (the audience).
     /// </summary>
     public sealed class GoogleTokenValidator : IGoogleTokenValidator
     {
          private readonly ILogger<GoogleTokenValidator> _logger;

          public GoogleTokenValidator(IConfiguration configuration, ILogger<GoogleTokenValidator> logger)
          {
               _logger = logger;
               var clientId = configuration["Google:ClientId"];
               ClientId = string.IsNullOrWhiteSpace(clientId) ? null : clientId.Trim();
          }

          public string ClientId { get; }

          public async Task<string> ValidateAsync(string credential)
          {
               if (ClientId == null || string.IsNullOrWhiteSpace(credential))
                    return null;

               try
               {
                    var payload = await GoogleJsonWebSignature.ValidateAsync(credential,
                         new GoogleJsonWebSignature.ValidationSettings { Audience = new[] { ClientId } })
                         .ConfigureAwait(false);
                    return string.IsNullOrEmpty(payload.Subject) ? null : payload.Subject;
               }
               catch (InvalidJwtException e)
               {
                    // the reason only: the token itself is a credential and is not logged
                    _logger.LogInformation("Google token rejected: {Reason}", e.Message);
                    return null;
               }
          }
     }
}
