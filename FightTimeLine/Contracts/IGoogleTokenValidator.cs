using System.Threading.Tasks;

namespace FightTimeLine.Contracts
{
     /// <summary>
     /// Checks the ID token ("credential") that Sign in with Google gives the page.
     /// </summary>
     public interface IGoogleTokenValidator
     {
          /// <summary>The OAuth client id of this site, or null when Google sign-in is not configured.</summary>
          string ClientId { get; }

          /// <summary>
          /// The Google account id ("sub") of a valid token, or null when the token is not valid:
          /// badly signed, expired, issued for another site, or when Google sign-in is off.
          /// </summary>
          Task<string> ValidateAsync(string credential);
     }
}
