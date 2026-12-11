using System;
using System.Buffers.Binary;
using System.Collections.Generic;
using System.IdentityModel.Tokens.Jwt;
using System.Linq;
using System.Security.Claims;
using System.Threading;
using System.Threading.Tasks;
using FightTimeLine.Auth;
using FightTimeLine.DataLayer;
using FightTimeLine.DataModels;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.Tokens;
using Xunit;

namespace FightTimeLine.Tests
{
     public class UserPasswordsTests
     {
          private readonly UserPasswords _passwords = new UserPasswords();

          [Fact]
          public void A_hash_is_salted_and_checks_its_password()
          {
               var user = new UserEntity { Name = "Alice" };

               var first = _passwords.Hash(user, "secret");
               var second = _passwords.Hash(user, "secret");

               Assert.DoesNotContain("secret", first);
               Assert.NotEqual(first, second);
               user.PasswordHash = first;
               Assert.True(_passwords.Verify(user, "secret"));
               Assert.False(_passwords.Verify(user, "Secret"));
          }

          [Fact]
          public void A_hash_is_PBKDF2_with_HMAC_SHA512_and_the_iteration_count()
          {
               // the layout of Identity's version 3 hash: format marker, PRF, iterations, salt length
               var bytes = Convert.FromBase64String(_passwords.Hash(new UserEntity(), "secret"));

               Assert.Equal(0x01, bytes[0]);
               // KeyDerivationPrf: 0 HMACSHA1, 1 HMACSHA256, 2 HMACSHA512
               Assert.Equal(2u, BinaryPrimitives.ReadUInt32BigEndian(bytes.AsSpan(1)));
               Assert.Equal((uint)UserPasswords.IterationCount, BinaryPrimitives.ReadUInt32BigEndian(bytes.AsSpan(5)));
               Assert.True(BinaryPrimitives.ReadUInt32BigEndian(bytes.AsSpan(9)) >= 16);
          }

          [Theory]
          [InlineData(null)]
          [InlineData("")]
          public void An_empty_password_is_never_right(string password)
          {
               var user = new UserEntity { Name = "Alice" };
               user.PasswordHash = _passwords.Hash(user, "secret");

               Assert.False(_passwords.Verify(user, password));
               Assert.False(_passwords.Verify(new UserEntity(), password));
          }

          [Fact]
          public void An_account_without_a_password_cannot_log_in_with_one()
          {
               Assert.False(_passwords.Verify(new UserEntity { Name = "Bob", GoogleSubject = "google-1" }, "anything"));
          }

          [Fact]
          public void A_hash_with_fewer_iterations_is_made_again()
          {
               var user = new UserEntity { Name = "Alice" };
               var weak = new PasswordHasher<UserEntity>(Options.Create(new PasswordHasherOptions { IterationCount = 1_000 }));
               user.PasswordHash = weak.HashPassword(user, "secret");
               var old = user.PasswordHash;

               Assert.True(_passwords.Verify(user, "secret"));

               Assert.NotEqual(old, user.PasswordHash);
               var bytes = Convert.FromBase64String(user.PasswordHash);
               Assert.Equal((uint)UserPasswords.IterationCount, BinaryPrimitives.ReadUInt32BigEndian(bytes.AsSpan(5)));
          }
     }

     public class HashedPasswordLoginTests
     {
          [Fact]
          public async Task An_account_with_a_hashed_password_logs_in()
          {
               var fixture = new AuthFixture();
               await fixture.AddUserWithHashAsync("Alice", "secret");

               var result = await fixture.TokenController().CreateToken(new LoginModel { Username = "Alice", Password = "secret" });

               Assert.IsType<OkObjectResult>(result);
          }

          [Fact]
          public async Task A_wrong_password_does_not_log_in()
          {
               var fixture = new AuthFixture();
               await fixture.AddUserWithHashAsync("Alice", "secret");

               var result = await fixture.TokenController().CreateToken(new LoginModel { Username = "Alice", Password = "wrong" });

               Assert.IsType<UnauthorizedResult>(result);
          }

          [Fact]
          public async Task A_failed_login_changes_nothing()
          {
               var fixture = new AuthFixture();
               await fixture.AddUserAsync("Alice", password: "secret");
               var hash = fixture.User("Alice").PasswordHash;

               await fixture.TokenController().CreateToken(new LoginModel { Username = "Alice", Password = "wrong" });

               Assert.Equal(hash, fixture.User("Alice").PasswordHash);
          }

          [Fact]
          public async Task Logging_in_strengthens_a_weaker_hash()
          {
               var fixture = new AuthFixture();
               var weak = new PasswordHasher<UserEntity>(Options.Create(new PasswordHasherOptions { IterationCount = 1_000 }));
               var old = weak.HashPassword(new UserEntity { Name = "Alice" }, "secret");
               await fixture.AddUserWithHashAsync("Alice", "secret", passwordHash: old);

               await fixture.TokenController().CreateToken(new LoginModel { Username = "Alice", Password = "secret" });

               Assert.NotEqual(old, fixture.User("Alice").PasswordHash);
          }

          [Fact]
          public async Task An_unknown_user_does_not_log_in()
          {
               var fixture = new AuthFixture();

               var result = await fixture.TokenController().CreateToken(new LoginModel { Username = "Nobody", Password = "secret" });

               Assert.IsType<UnauthorizedResult>(result);
          }
     }

     public class RegistrationTests
     {
          [Fact]
          public async Task A_new_account_keeps_a_hash_not_the_password()
          {
               var fixture = new AuthFixture();

               var result = await fixture.UsersController().CreateUser(new RegisterUserModel { Username = "Alice", Password = "secret" });

               Assert.IsType<JsonResult>(result);
               var user = fixture.User("Alice");
               Assert.DoesNotContain("secret", user.PasswordHash);
               Assert.True(fixture.Passwords.Verify(user, "secret"));
          }

          [Theory]
          [InlineData(null)]
          [InlineData("")]
          public async Task An_account_needs_a_password(string password)
          {
               var fixture = new AuthFixture();

               var result = await fixture.UsersController().CreateUser(new RegisterUserModel { Username = "Alice", Password = password });

               Assert.IsType<BadRequestResult>(result);
               Assert.Empty(fixture.Users());
          }

          [Fact]
          public async Task A_name_in_use_is_not_registered_again()
          {
               var fixture = new AuthFixture();
               await fixture.AddUserAsync("Alice", password: "secret");

               var result = await fixture.UsersController().CreateUser(new RegisterUserModel { Username = "Alice", Password = "other" });

               Assert.IsType<BadRequestResult>(result);
               Assert.Single(fixture.Users());
          }

          [Fact]
          public async Task A_name_registered_at_the_same_time_is_not_registered_again()
          {
               var fixture = new AuthFixture();
               fixture.Concurrent.BeforeNextSave = () => fixture.AddUserAsync("Alice", password: "secret");

               var result = await fixture.UsersController().CreateUser(new RegisterUserModel { Username = "Alice", Password = "other" });

               Assert.IsType<BadRequestResult>(result);
               Assert.True(fixture.Passwords.Verify(Assert.Single(fixture.Users()), "secret"));
          }

          [Fact]
          public async Task A_name_longer_than_the_column_is_refused()
          {
               var fixture = new AuthFixture();

               var result = await fixture.UsersController().CreateUser(new RegisterUserModel
               {
                    Username = new string('a', UserEntity.MaxNameLength + 1), Password = "secret"
               });

               Assert.IsType<BadRequestResult>(result);
               Assert.Empty(fixture.Users());
          }

          [Fact]
          public void Names_are_unique_in_the_database()
          {
               using var context = new AuthFixture().NewContext();
               var users = context.Model.FindEntityType(typeof(UserEntity));

               var index = Assert.Single(users.GetIndexes(), it => it.Properties.Single().Name == nameof(UserEntity.Name));
               Assert.True(index.IsUnique);
               // MySQL indexes a column of a set length only
               Assert.Equal(UserEntity.MaxNameLength, users.FindProperty(nameof(UserEntity.Name)).GetMaxLength());
          }

          [Fact]
          public void Passwords_are_never_mapped_in_plain_text()
          {
               // the Password column is dropped from the database: a query that names it fails
               using var context = new AuthFixture().NewContext();
               var users = context.Model.FindEntityType(typeof(UserEntity));

               Assert.Null(users.FindProperty("Password"));
               Assert.NotNull(users.FindProperty(nameof(UserEntity.PasswordHash)));
          }
     }

     public class TokenLifetimeTests
     {
          private static IConfiguration Configuration(string lifetimeDays = null, string issuer = "test")
          {
               return new ConfigurationBuilder()
                    .AddInMemoryCollection(new Dictionary<string, string>
                    {
                         ["Jwt:Key"] = "a test key that is long enough for HMAC SHA-256",
                         ["Jwt:Issuer"] = issuer,
                         ["Jwt:LifetimeDays"] = lifetimeDays,
                    })
                    .Build();
          }

          private static readonly UserEntity Alice = new UserEntity { Name = "Alice" };

          private static ClaimsPrincipal Validate(string token, IConfiguration configuration)
          {
               // Program clears the inbound claim map: "sub" stays "sub"
               var handler = new JwtSecurityTokenHandler { MapInboundClaims = false };
               return handler.ValidateToken(token, TokenIssuer.ValidationParameters(configuration), out _);
          }

          [Fact]
          public void A_token_expires_after_14_days_by_default()
          {
               var now = new DateTime(2026, 12, 8, 12, 0, 0, DateTimeKind.Utc);

               var token = new JwtSecurityTokenHandler().ReadJwtToken(new TokenIssuer(Configuration(), () => now).Issue(Alice));

               Assert.Equal(now.AddDays(14), token.ValidTo);
               Assert.Equal(now, token.ValidFrom);
          }

          [Theory]
          [InlineData("3", 3)]
          [InlineData("0", TokenIssuer.DefaultLifetimeDays)]
          [InlineData("soon", TokenIssuer.DefaultLifetimeDays)]
          public void The_lifetime_is_configured_in_days(string configured, int days)
          {
               Assert.Equal(TimeSpan.FromDays(days), new TokenIssuer(Configuration(lifetimeDays: configured)).Lifetime);
          }

          [Fact]
          public void A_fresh_token_is_accepted_as_its_user()
          {
               var configuration = Configuration();

               var principal = Validate(new TokenIssuer(configuration).Issue(Alice), configuration);

               Assert.Equal("Alice", principal.FindFirst(JwtRegisteredClaimNames.Sub)?.Value);
          }

          [Fact]
          public void An_expired_token_is_refused()
          {
               var configuration = Configuration();
               var token = new TokenIssuer(configuration, () => DateTime.UtcNow.AddDays(-15)).Issue(Alice);

               Assert.Throws<SecurityTokenExpiredException>(() => Validate(token, configuration));
          }

          [Fact]
          public void A_token_issued_before_tokens_expired_is_refused()
          {
               // as TokenController issued them before: no expiry
               var configuration = Configuration();
               var old = new JwtSecurityTokenHandler().WriteToken(new JwtSecurityToken("test", TokenIssuer.Audience,
                    new[] { new Claim(JwtRegisteredClaimNames.Sub, "Alice") }, expires: null,
                    signingCredentials: new SigningCredentials(TokenIssuer.SigningKey(configuration), SecurityAlgorithms.HmacSha256)));

               Assert.Throws<SecurityTokenNoExpirationException>(() => Validate(old, configuration));
          }

          [Fact]
          public void A_token_for_another_client_is_refused()
          {
               var configuration = Configuration();
               var other = new JwtSecurityTokenHandler().WriteToken(new JwtSecurityToken("test", "another-client",
                    new[] { new Claim(JwtRegisteredClaimNames.Sub, "Alice") }, expires: DateTime.UtcNow.AddDays(1),
                    signingCredentials: new SigningCredentials(TokenIssuer.SigningKey(configuration), SecurityAlgorithms.HmacSha256)));

               Assert.Throws<SecurityTokenInvalidAudienceException>(() => Validate(other, configuration));
          }

          [Fact]
          public void A_token_signed_with_another_key_is_refused()
          {
               var forged = new TokenIssuer(new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string>
               {
                    ["Jwt:Key"] = "another key that is long enough for HMAC SHA-256",
                    ["Jwt:Issuer"] = "test",
               }).Build()).Issue(Alice);

               Assert.ThrowsAny<SecurityTokenException>(() => Validate(forged, Configuration()));
          }

          [Fact]
          public void A_token_from_another_issuer_is_refused()
          {
               var token = new TokenIssuer(Configuration(issuer: "elsewhere")).Issue(Alice);

               Assert.Throws<SecurityTokenInvalidIssuerException>(() => Validate(token, Configuration()));
          }

          [Fact]
          public void Without_an_issuer_configured_tokens_have_none_and_are_accepted()
          {
               var configuration = Configuration(issuer: null);

               var principal = Validate(new TokenIssuer(configuration).Issue(Alice), configuration);

               Assert.Equal("Alice", principal.FindFirst(JwtRegisteredClaimNames.Sub)?.Value);
          }

          [Fact]
          public async Task The_bearer_handler_of_the_site_keeps_sub_as_the_user()
          {
               // as a request is authenticated: the options and token handler Startup configures,
               // not the JwtSecurityTokenHandler map that Program clears
               var configuration = Configuration();
               var services = new ServiceCollection();
               services.AddLogging();
               new Startup(configuration).ConfigureServices(services);
               using var provider = services.BuildServiceProvider();
               var options = provider.GetRequiredService<IOptionsMonitor<JwtBearerOptions>>()
                    .Get(JwtBearerDefaults.AuthenticationScheme);

               var result = await options.TokenHandlers.Single()
                    .ValidateTokenAsync(new TokenIssuer(configuration).Issue(Alice), options.TokenValidationParameters);

               Assert.True(result.IsValid, result.Exception?.Message);
               Assert.Equal("Alice", result.ClaimsIdentity.FindFirst(JwtRegisteredClaimNames.Sub)?.Value);
          }
     }
}
