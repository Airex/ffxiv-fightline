using System;
using System.Collections.Generic;
using System.IdentityModel.Tokens.Jwt;
using System.Linq;
using System.Security.Claims;
using System.Threading;
using System.Threading.Tasks;
using FightTimeLine.Auth;
using FightTimeLine.Contracts;
using FightTimeLine.Controllers;
using FightTimeLine.DataLayer;
using FightTimeLine.DataModels;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;
using Xunit;

namespace FightTimeLine.Tests
{
     /// <summary>Takes the credentials it was given, each for the Google account named.</summary>
     public sealed class FakeGoogleTokenValidator : IGoogleTokenValidator
     {
          public Dictionary<string, string> Subjects { get; } = new Dictionary<string, string>();
          public string ClientId { get; set; } = "client-id.apps.googleusercontent.com";

          /// <summary>Runs while the next credential is checked: another request made meanwhile.</summary>
          public Func<Task> WhileNextChecked { get; set; }

          public async Task<string> ValidateAsync(string credential)
          {
               var meanwhile = WhileNextChecked;
               WhileNextChecked = null;
               if (meanwhile != null)
                    await meanwhile();
               return credential != null && Subjects.TryGetValue(credential, out var subject) ? subject : null;
          }
     }

     /// <summary>
     /// Plays another request saving at the same time as the next save: it runs first, and the
     /// database then refuses the save, as a unique index does. The store in memory has no
     /// unique indexes of its own.
     /// </summary>
     public sealed class ConcurrentSaveInterceptor : SaveChangesInterceptor
     {
          public Func<Task> BeforeNextSave { get; set; }

          public override async ValueTask<InterceptionResult<int>> SavingChangesAsync(DbContextEventData eventData,
               InterceptionResult<int> result, CancellationToken cancellationToken = default)
          {
               var other = BeforeNextSave;
               if (other == null)
                    return result;
               BeforeNextSave = null;
               await other();
               throw new DbUpdateException("Duplicate entry for a unique index");
          }
     }

     public sealed class AuthFixture
     {
          private readonly DbContextOptions<FightTimelineDataContext> _options;

          public AuthFixture()
          {
               _options = new DbContextOptionsBuilder<FightTimelineDataContext>()
                    .UseInMemoryDatabase(Guid.NewGuid().ToString("N"))
                    .AddInterceptors(Concurrent)
                    .Options;
          }

          /// <summary>Another request that saves at the same time as the next save.</summary>
          public ConcurrentSaveInterceptor Concurrent { get; } = new ConcurrentSaveInterceptor();

          public FakeGoogleTokenValidator Google { get; } = new FakeGoogleTokenValidator();

          public static IConfiguration Configuration(string googleClientId = null)
          {
               return new ConfigurationBuilder()
                    .AddInMemoryCollection(new Dictionary<string, string>
                    {
                         ["Jwt:Key"] = "a test key that is long enough for HMAC SHA-256",
                         ["Jwt:Issuer"] = "test",
                         ["Google:ClientId"] = googleClientId,
                    })
                    .Build();
          }

          public TokenIssuer Issuer { get; } = new TokenIssuer(Configuration());

          public UserPasswords Passwords { get; } = new UserPasswords();

          public DbContextOptions<FightTimelineDataContext> Options => _options;

          public FightTimelineDataContext NewContext() => new FightTimelineDataContext(_options);

          /// <param name="password">Kept hashed; none when null.</param>
          public async Task AddUserAsync(string name, string password = null, string googleSubject = null)
          {
               await using var context = NewContext();
               var user = new UserEntity { Name = name, GoogleSubject = googleSubject };
               if (password != null)
                    user.PasswordHash = Passwords.Hash(user, password);
               context.Users.Add(user);
               await context.SaveChangesAsync();
          }

          /// <param name="passwordHash">The hash kept; made from the password when not given.</param>
          public async Task AddUserWithHashAsync(string name, string password, string passwordHash = null)
          {
               await using var context = NewContext();
               var user = new UserEntity { Name = name };
               user.PasswordHash = passwordHash ?? Passwords.Hash(user, password);
               context.Users.Add(user);
               await context.SaveChangesAsync();
          }

          public UserEntity User(string name) => Users().Single(user => user.Name == name);

          public UserEntity[] Users()
          {
               using var context = NewContext();
               return context.Users.AsNoTracking().ToArray();
          }

          /// <param name="signedInAs">The user name of the token of this site the request carries, if any.</param>
          public GoogleAuthController GoogleController(string signedInAs = null)
          {
               var httpContext = new DefaultHttpContext();
               if (signedInAs != null)
                    httpContext.User = new ClaimsPrincipal(new ClaimsIdentity(
                         new[] { new Claim(JwtRegisteredClaimNames.Sub, signedInAs) }, "test"));

               return new GoogleAuthController(NewContext(), Google, Issuer, NullLogger<GoogleAuthController>.Instance)
               {
                    ControllerContext = new ControllerContext { HttpContext = httpContext }
               };
          }

          public TokenController TokenController()
          {
               return new TokenController(NewContext(), Issuer, Passwords, NullLogger<TokenController>.Instance)
               {
                    ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext() }
               };
          }

          public UsersController UsersController()
          {
               return new UsersController(NewContext(), Passwords, NullLogger<UsersController>.Instance)
               {
                    ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext() }
               };
          }
     }

     public class GoogleAuthControllerTests
     {
          private static string SubjectOf(string token) => new JwtSecurityTokenHandler().ReadJwtToken(token).Subject;

          private static string ErrorOf(IActionResult result) =>
               Assert.IsType<GoogleError>(Assert.IsAssignableFrom<ObjectResult>(result).Value).Error;

          [Fact]
          public void The_page_is_given_the_client_id()
          {
               var fixture = new AuthFixture();

               var config = Assert.IsType<GoogleConfig>(Assert.IsType<JsonResult>(fixture.GoogleController().Config()).Value);

               Assert.Equal(fixture.Google.ClientId, config.ClientId);
          }

          [Fact]
          public void Without_a_client_id_Google_sign_in_is_off()
          {
               var validator = new GoogleTokenValidator(AuthFixture.Configuration(googleClientId: " "),
                    NullLogger<GoogleTokenValidator>.Instance);

               Assert.Null(validator.ClientId);
          }

          [Fact]
          public async Task An_invalid_credential_does_not_sign_in()
          {
               var fixture = new AuthFixture();

               var result = await fixture.GoogleController().SignIn(new GoogleCredentialModel { Credential = "forged" });

               Assert.Equal(StatusCodes.Status401Unauthorized, Assert.IsType<UnauthorizedObjectResult>(result).StatusCode);
               Assert.Equal(GoogleError.InvalidCredential, ErrorOf(result));
          }

          [Fact]
          public async Task A_Google_account_with_no_account_here_is_asked_for_a_name()
          {
               var fixture = new AuthFixture();
               fixture.Google.Subjects["credential"] = "google-1";

               var result = await fixture.GoogleController().SignIn(new GoogleCredentialModel { Credential = "credential" });

               var signIn = Assert.IsType<GoogleSignInResult>(Assert.IsType<JsonResult>(result).Value);
               Assert.True(signIn.RegistrationRequired);
               Assert.Null(signIn.Token);
               Assert.Empty(fixture.Users());
          }

          [Fact]
          public async Task A_linked_Google_account_signs_in_as_its_account()
          {
               var fixture = new AuthFixture();
               await fixture.AddUserAsync("Alice", password: "secret", googleSubject: "google-1");
               fixture.Google.Subjects["credential"] = "google-1";

               var result = await fixture.GoogleController().SignIn(new GoogleCredentialModel { Credential = "credential" });

               var signIn = Assert.IsType<GoogleSignInResult>(Assert.IsType<JsonResult>(result).Value);
               Assert.False(signIn.RegistrationRequired);
               Assert.Equal("Alice", signIn.Username);
               Assert.Equal("Alice", SubjectOf(signIn.Token));
          }

          [Fact]
          public async Task Registering_makes_an_account_without_a_password_and_signs_it_in()
          {
               var fixture = new AuthFixture();
               fixture.Google.Subjects["credential"] = "google-1";

               var result = await fixture.GoogleController()
                    .Register(new GoogleRegisterModel { Credential = "credential", Username = "  Bob  " });

               var signIn = Assert.IsType<GoogleSignInResult>(Assert.IsType<JsonResult>(result).Value);
               Assert.Equal("Bob", signIn.Username);
               Assert.Equal("Bob", SubjectOf(signIn.Token));
               var user = Assert.Single(fixture.Users());
               Assert.Equal("Bob", user.Name);
               Assert.Null(user.PasswordHash);
               Assert.Equal("google-1", user.GoogleSubject);
          }

          [Fact]
          public async Task Registering_with_an_invalid_credential_makes_no_account()
          {
               var fixture = new AuthFixture();

               var result = await fixture.GoogleController()
                    .Register(new GoogleRegisterModel { Credential = "forged", Username = "Bob" });

               Assert.IsType<UnauthorizedObjectResult>(result);
               Assert.Empty(fixture.Users());
          }

          [Fact]
          public async Task A_name_in_use_is_not_taken_again()
          {
               var fixture = new AuthFixture();
               await fixture.AddUserAsync("Bob", password: "secret");
               fixture.Google.Subjects["credential"] = "google-1";

               var result = await fixture.GoogleController()
                    .Register(new GoogleRegisterModel { Credential = "credential", Username = "Bob" });

               Assert.IsType<ConflictObjectResult>(result);
               Assert.Equal(GoogleError.UsernameTaken, ErrorOf(result));
               Assert.Null(Assert.Single(fixture.Users()).GoogleSubject);
          }

          [Theory]
          [InlineData(null)]
          [InlineData("   ")]
          [InlineData("anonymous")]
          [InlineData("Anonymous")]
          [InlineData("tab\there")]
          public async Task A_name_that_cannot_be_used_is_refused(string name)
          {
               var fixture = new AuthFixture();
               fixture.Google.Subjects["credential"] = "google-1";

               var result = await fixture.GoogleController()
                    .Register(new GoogleRegisterModel { Credential = "credential", Username = name });

               Assert.IsType<BadRequestObjectResult>(result);
               Assert.Equal(GoogleError.InvalidUsername, ErrorOf(result));
               Assert.Empty(fixture.Users());
          }

          [Fact]
          public void A_name_may_be_as_long_as_the_limit_and_no_longer()
          {
               Assert.True(GoogleAuthController.IsValidUserName(new string('a', GoogleAuthController.MaxUserNameLength)));
               Assert.False(GoogleAuthController.IsValidUserName(new string('a', GoogleAuthController.MaxUserNameLength + 1)));
          }

          [Fact]
          public async Task A_Google_account_registers_once()
          {
               var fixture = new AuthFixture();
               await fixture.AddUserAsync("Alice", googleSubject: "google-1");
               fixture.Google.Subjects["credential"] = "google-1";

               var result = await fixture.GoogleController()
                    .Register(new GoogleRegisterModel { Credential = "credential", Username = "Bob" });

               Assert.Equal(GoogleError.AlreadyRegistered, ErrorOf(Assert.IsType<ConflictObjectResult>(result)));
               Assert.Single(fixture.Users());
          }

          [Fact]
          public async Task A_name_registered_at_the_same_time_is_not_taken_again()
          {
               var fixture = new AuthFixture();
               fixture.Google.Subjects["credential"] = "google-1";
               fixture.Concurrent.BeforeNextSave = () => fixture.AddUserAsync("Bob", googleSubject: "google-2");

               var result = await fixture.GoogleController()
                    .Register(new GoogleRegisterModel { Credential = "credential", Username = "Bob" });

               Assert.Equal(GoogleError.UsernameTaken, ErrorOf(Assert.IsType<ConflictObjectResult>(result)));
               Assert.Equal("google-2", Assert.Single(fixture.Users()).GoogleSubject);
          }

          [Fact]
          public async Task A_Google_account_registered_at_the_same_time_registers_once()
          {
               var fixture = new AuthFixture();
               fixture.Google.Subjects["credential"] = "google-1";
               fixture.Concurrent.BeforeNextSave = () => fixture.AddUserAsync("Alice", googleSubject: "google-1");

               var result = await fixture.GoogleController()
                    .Register(new GoogleRegisterModel { Credential = "credential", Username = "Bob" });

               Assert.Equal(GoogleError.AlreadyRegistered, ErrorOf(Assert.IsType<ConflictObjectResult>(result)));
               Assert.Equal("Alice", Assert.Single(fixture.Users()).Name);
          }

          [Fact]
          public async Task A_save_refused_for_another_reason_is_not_taken_for_a_name_in_use()
          {
               var fixture = new AuthFixture();
               fixture.Google.Subjects["credential"] = "google-1";
               fixture.Concurrent.BeforeNextSave = () => Task.CompletedTask;

               await Assert.ThrowsAsync<DbUpdateException>(() => fixture.GoogleController()
                    .Register(new GoogleRegisterModel { Credential = "credential", Username = "Bob" }));
          }

          [Fact]
          public async Task Linking_lets_an_account_with_a_password_sign_in_with_Google()
          {
               var fixture = new AuthFixture();
               await fixture.AddUserAsync("Alice", password: "secret");
               fixture.Google.Subjects["credential"] = "google-1";

               var linked = await fixture.GoogleController(signedInAs: "Alice")
                    .Link(new GoogleCredentialModel { Credential = "credential" });
               var signIn = await fixture.GoogleController().SignIn(new GoogleCredentialModel { Credential = "credential" });

               Assert.IsType<NoContentResult>(linked);
               var user = Assert.Single(fixture.Users());
               Assert.Equal("google-1", user.GoogleSubject);
               Assert.True(fixture.Passwords.Verify(user, "secret"));
               Assert.Equal("Alice", Assert.IsType<GoogleSignInResult>(Assert.IsType<JsonResult>(signIn).Value).Username);
          }

          [Fact]
          public async Task Linking_the_Google_account_linked_already_does_nothing()
          {
               var fixture = new AuthFixture();
               await fixture.AddUserAsync("Alice", password: "secret", googleSubject: "google-1");
               fixture.Google.Subjects["credential"] = "google-1";

               var result = await fixture.GoogleController(signedInAs: "Alice")
                    .Link(new GoogleCredentialModel { Credential = "credential" });

               Assert.IsType<NoContentResult>(result);
               Assert.Equal("google-1", Assert.Single(fixture.Users()).GoogleSubject);
          }

          [Fact]
          public async Task A_Google_account_links_to_one_account_only()
          {
               var fixture = new AuthFixture();
               await fixture.AddUserAsync("Alice", password: "secret");
               await fixture.AddUserAsync("Bob", googleSubject: "google-1");
               fixture.Google.Subjects["credential"] = "google-1";

               var result = await fixture.GoogleController(signedInAs: "Alice")
                    .Link(new GoogleCredentialModel { Credential = "credential" });

               Assert.Equal(GoogleError.LinkedToOtherAccount, ErrorOf(Assert.IsType<ConflictObjectResult>(result)));
               Assert.Null(fixture.Users().Single(u => u.Name == "Alice").GoogleSubject);
          }

          [Fact]
          public async Task An_account_keeps_the_Google_account_it_has()
          {
               var fixture = new AuthFixture();
               await fixture.AddUserAsync("Alice", password: "secret", googleSubject: "google-1");
               fixture.Google.Subjects["other"] = "google-2";

               var result = await fixture.GoogleController(signedInAs: "Alice")
                    .Link(new GoogleCredentialModel { Credential = "other" });

               Assert.Equal(GoogleError.AccountHasOtherGoogle, ErrorOf(Assert.IsType<ConflictObjectResult>(result)));
               Assert.Equal("google-1", Assert.Single(fixture.Users()).GoogleSubject);
          }

          [Fact]
          public async Task Of_two_Google_accounts_linked_at_the_same_time_the_first_saved_is_kept()
          {
               var fixture = new AuthFixture();
               await fixture.AddUserAsync("Alice", password: "secret");
               fixture.Google.Subjects["first"] = "google-1";
               fixture.Google.Subjects["second"] = "google-2";
               IActionResult second = null;
               // the second request reads the account, and saves, while the first checks its credential
               fixture.Google.WhileNextChecked = async () => second = await fixture.GoogleController(signedInAs: "Alice")
                    .Link(new GoogleCredentialModel { Credential = "second" });

               var first = await fixture.GoogleController(signedInAs: "Alice")
                    .Link(new GoogleCredentialModel { Credential = "first" });

               Assert.IsType<NoContentResult>(second);
               Assert.Equal(GoogleError.AccountHasOtherGoogle, ErrorOf(Assert.IsType<ConflictObjectResult>(first)));
               Assert.Equal("google-2", Assert.Single(fixture.Users()).GoogleSubject);
          }

          [Fact]
          public async Task The_same_Google_account_linked_twice_at_the_same_time_links()
          {
               var fixture = new AuthFixture();
               await fixture.AddUserAsync("Alice", password: "secret");
               fixture.Google.Subjects["credential"] = "google-1";
               IActionResult second = null;
               fixture.Google.WhileNextChecked = async () => second = await fixture.GoogleController(signedInAs: "Alice")
                    .Link(new GoogleCredentialModel { Credential = "credential" });

               var first = await fixture.GoogleController(signedInAs: "Alice")
                    .Link(new GoogleCredentialModel { Credential = "credential" });

               Assert.IsType<NoContentResult>(second);
               Assert.IsType<NoContentResult>(first);
               Assert.Equal("google-1", Assert.Single(fixture.Users()).GoogleSubject);
          }

          [Fact]
          public async Task Linking_with_an_invalid_credential_links_nothing()
          {
               var fixture = new AuthFixture();
               await fixture.AddUserAsync("Alice", password: "secret");

               var result = await fixture.GoogleController(signedInAs: "Alice")
                    .Link(new GoogleCredentialModel { Credential = "forged" });

               Assert.Equal(GoogleError.InvalidCredential, ErrorOf(Assert.IsType<BadRequestObjectResult>(result)));
               Assert.Null(Assert.Single(fixture.Users()).GoogleSubject);
          }

          [Fact]
          public async Task Linking_needs_an_account_signed_in()
          {
               var fixture = new AuthFixture();
               fixture.Google.Subjects["credential"] = "google-1";

               var result = await fixture.GoogleController(signedInAs: null)
                    .Link(new GoogleCredentialModel { Credential = "credential" });

               Assert.IsType<UnauthorizedResult>(result);
          }
     }

     public class PasswordLoginTests
     {
          [Theory]
          [InlineData(null)]
          [InlineData("")]
          public async Task An_account_made_with_Google_cannot_log_in_without_a_password(string password)
          {
               var fixture = new AuthFixture();
               await fixture.AddUserAsync("Bob", password: null, googleSubject: "google-1");

               var result = await fixture.TokenController().CreateToken(new LoginModel { Username = "Bob", Password = password });

               Assert.IsType<UnauthorizedResult>(result);
          }

          [Fact]
          public async Task An_account_with_a_password_logs_in_as_before()
          {
               var fixture = new AuthFixture();
               await fixture.AddUserAsync("Alice", password: "secret");

               var result = await fixture.TokenController().CreateToken(new LoginModel { Username = "Alice", Password = "secret" });

               Assert.IsType<OkObjectResult>(result);
          }

          [Fact]
          public async Task A_wrong_password_does_not_log_in()
          {
               var fixture = new AuthFixture();
               await fixture.AddUserAsync("Alice", password: "secret");

               var result = await fixture.TokenController().CreateToken(new LoginModel { Username = "Alice", Password = "wrong" });

               Assert.IsType<UnauthorizedResult>(result);
          }
     }

     public class GoogleTokenValidatorTests
     {
          [Fact]
          public async Task Nothing_is_valid_when_Google_sign_in_is_off()
          {
               var validator = new GoogleTokenValidator(AuthFixture.Configuration(googleClientId: null),
                    NullLogger<GoogleTokenValidator>.Instance);

               Assert.Null(await validator.ValidateAsync("anything"));
          }

          [Fact]
          public async Task A_token_that_is_not_a_JWT_is_not_valid()
          {
               var validator = new GoogleTokenValidator(AuthFixture.Configuration(googleClientId: "client-id"),
                    NullLogger<GoogleTokenValidator>.Instance);

               Assert.Null(await validator.ValidateAsync("not-a-jwt"));
          }
     }
}
