using System.Security.Cryptography;
using System.Text;
using FightTimeLine.DataLayer;
using Microsoft.AspNetCore.Identity;
using Microsoft.Extensions.Options;

namespace FightTimeLine.Auth
{
     /// <summary>
     /// Hashes and checks passwords with the PasswordHasher of ASP.NET Core Identity: PBKDF2 with
     /// HMAC-SHA512, a salt of its own for every password, and the iteration count below.
     /// The count is in each hash, so a hash made with fewer iterations is still checked, and is
     /// made again when it is.
     /// </summary>
     public sealed class UserPasswords
     {
          /// <summary>OWASP's recommendation for PBKDF2-HMAC-SHA512 (Password Storage Cheat Sheet).</summary>
          public const int IterationCount = 210_000;

          private readonly PasswordHasher<UserEntity> _hasher = new(Options.Create(new PasswordHasherOptions
          {
               CompatibilityMode = PasswordHasherCompatibilityMode.IdentityV3,
               IterationCount = IterationCount,
          }));

          public string Hash(UserEntity user, string password)
          {
               return _hasher.HashPassword(user, password);
          }

          /// <summary>
          /// Checks the password of the user. When it is right and the user's password is kept the
          /// old way (in plain text, or hashed with fewer iterations), it is hashed again: the caller
          /// saves the user.
          /// </summary>
          /// <returns>True when the password is right.</returns>
          public bool Verify(UserEntity user, string password)
          {
               if (string.IsNullOrEmpty(password))
                    return false;

               if (user.PasswordHash != null)
               {
                    switch (_hasher.VerifyHashedPassword(user, user.PasswordHash, password))
                    {
                         case PasswordVerificationResult.Success:
                              return true;
                         case PasswordVerificationResult.SuccessRehashNeeded:
                              user.PasswordHash = Hash(user, password);
                              return true;
                         default:
                              return false;
                    }
               }

               // an account not migrated yet: its password is in plain text
               if (user.Password != null && FixedTimeEquals(user.Password, password))
               {
                    Migrate(user);
                    return true;
               }

               // an account made with Google, with no password
               return false;
          }

          /// <summary>Hashes the plain text password of a user not migrated yet, and forgets it.</summary>
          public void Migrate(UserEntity user)
          {
               if (user.Password == null)
                    return;
               user.PasswordHash = Hash(user, user.Password);
               user.Password = null;
          }

          private static bool FixedTimeEquals(string expected, string actual)
          {
               return CryptographicOperations.FixedTimeEquals(Encoding.UTF8.GetBytes(expected), Encoding.UTF8.GetBytes(actual));
          }
     }
}
