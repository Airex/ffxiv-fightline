using System;
using System.IdentityModel.Tokens.Jwt;
using System.Linq;
using System.Security.Claims;
using System.Threading.Tasks;
using FightTimeLine.Controllers;
using FightTimeLine.DataLayer;
using FightTimeLine.DataModels;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using Xunit;

namespace FightTimeLine.Tests
{
     public class AccountDeletionTests
     {
          private static readonly Guid AlicePlan = Guid.NewGuid();
          private static readonly Guid BobPlan = Guid.NewGuid();
          private static readonly Guid AliceTemplate = Guid.NewGuid();
          private static readonly Guid BobTemplate = Guid.NewGuid();

          /// <summary>Alice and Bob, each with a plan and a public template; each edited the other's plan.</summary>
          private static async Task<AuthFixture> TwoUsersAsync()
          {
               var fixture = new AuthFixture();
               await fixture.AddUserWithHashAsync("Alice", "secret");
               await fixture.AddUserAsync("Bob", googleSubject: "google-bob");
               await using var context = fixture.NewContext();
               context.Fights.Add(new FightEntity { Identifier = AlicePlan, Name = "a", UserName = "Alice", Data = "" });
               context.Fights.Add(new FightEntity { Identifier = BobPlan, Name = "b", UserName = "Bob", Data = "" });
               context.Bosses.Add(new BossEntity { Identifier = AliceTemplate, Name = "a", UserName = "Alice", IsPrivate = false, Data = "" });
               context.Bosses.Add(new BossEntity { Identifier = BobTemplate, Name = "b", UserName = "Bob", IsPrivate = false, Data = "" });
               context.AttackCatalogs.Add(Catalog("alice public", "Alice", isPrivate: false));
               context.AttackCatalogs.Add(Catalog("alice private", "Alice", isPrivate: true));
               context.AttackCatalogs.Add(Catalog("bob public", "Bob", isPrivate: false));
               context.Commands.Add(new CommandEntity { Fight = AlicePlan, UserName = "Alice", Body = "alice in her plan" });
               context.Commands.Add(new CommandEntity { Fight = AlicePlan, UserName = "Bob", Body = "bob in alice's plan" });
               context.Commands.Add(new CommandEntity { Fight = BobPlan, UserName = "Alice", Body = "alice in bob's plan" });
               context.Commands.Add(new CommandEntity { Fight = BobPlan, UserName = "Bob", Body = "bob in his plan" });
               context.Sessions.Add(new SessionEntity { Fight = AlicePlan, UserName = "Bob" });
               context.Sessions.Add(new SessionEntity { Fight = BobPlan, UserName = "Alice" });
               context.Sessions.Add(new SessionEntity { Fight = BobPlan, UserName = "Bob" });
               context.PlanVersions.Add(Version("alice's version", AlicePlan, "Alice"));
               context.PlanVersions.Add(Version("bob's version", BobPlan, "Bob"));
               await context.SaveChangesAsync();
               return fixture;
          }

          private static PlanEditorEntity Editor(Guid plan, string name) =>
               new PlanEditorEntity { Fight = plan, UserName = name, AddedDate = DateTimeOffset.UtcNow };

          private static PlanInviteEntity Invite(Guid plan, string hash) =>
               new PlanInviteEntity
               {
                    Identifier = Guid.NewGuid(), Fight = plan, TokenHash = hash, CreateDate = DateTimeOffset.UtcNow,
                    ExpireDate = DateTimeOffset.UtcNow.AddHours(1)
               };

          private static AttackCatalogEntity Catalog(string name, string owner, bool isPrivate)
          {
               return new AttackCatalogEntity
               {
                    Identifier = Guid.NewGuid(), Name = name, UserName = owner, IsPrivate = isPrivate, Game = "ffxiv",
                    Reference = 93, Data = "[]"
               };
          }

          private static PlanVersionEntity Version(string name, Guid plan, string owner)
          {
               return new PlanVersionEntity
               {
                    Identifier = Guid.NewGuid(), Fight = plan, Name = name, UserName = owner, Data = "{}",
                    CreateDate = DateTimeOffset.UtcNow
               };
          }

          private static UsersController SignedIn(AuthFixture fixture, string name, FightTimelineDataContext dataContext = null)
          {
               var httpContext = new DefaultHttpContext();
               if (name != null)
                    httpContext.User = new ClaimsPrincipal(new ClaimsIdentity(
                         new[] { new Claim(JwtRegisteredClaimNames.Sub, name) }, "test"));
               return new UsersController(dataContext ?? fixture.NewContext(), fixture.Passwords, NullLogger<UsersController>.Instance)
               {
                    ControllerContext = new ControllerContext { HttpContext = httpContext }
               };
          }

          [Fact]
          public async Task Deleting_an_account_removes_it_and_what_it_made()
          {
               var fixture = await TwoUsersAsync();

               var result = await SignedIn(fixture, "Alice").DeleteAccount(new DeleteAccountModel { Confirm = "Alice" });

               var removed = Assert.IsType<DeleteAccountResult>(Assert.IsType<JsonResult>(result).Value);
               Assert.Equal(1, removed.Fights);
               Assert.Equal(1, removed.Bosses);
               Assert.Equal(2, removed.Catalogs);
               using var context = fixture.NewContext();
               Assert.Equal(new[] { "Bob" }, context.Users.Select(it => it.Name).ToArray());
               Assert.Equal(new[] { BobPlan }, context.Fights.Select(it => it.Identifier).ToArray());
               // a public template goes too
               Assert.Equal(new[] { BobTemplate }, context.Bosses.Select(it => it.Identifier).ToArray());
               // her catalogs of boss attacks go, the public one too: it shows her name
               Assert.Equal(new[] { "bob public" }, context.AttackCatalogs.Select(it => it.Name).ToArray());
               // the history of her plan goes, Bob's edit in it included
               Assert.DoesNotContain(context.Commands, it => it.Fight == AlicePlan);
               Assert.Equal(new[] { BobPlan }, context.Sessions.Select(it => it.Fight).Distinct().ToArray());
               Assert.DoesNotContain(context.Sessions, it => it.UserName == "Alice");
               // the versions of her plan go with it
               Assert.Equal(new[] { "bob's version" }, context.PlanVersions.Select(it => it.Name).ToArray());
          }

          [Fact]
          public async Task The_editors_and_invites_of_its_plans_go_and_its_own_rights_in_the_plans_of_others()
          {
               var fixture = await TwoUsersAsync();
               using (var context = fixture.NewContext())
               {
                    context.PlanEditors.AddRange(Editor(AlicePlan, "Bob"), Editor(AlicePlan, "Carol"),
                         Editor(BobPlan, "Alice"), Editor(BobPlan, "Carol"));
                    context.PlanInvites.AddRange(Invite(AlicePlan, "alice's"), Invite(BobPlan, "bob's"));
                    await context.SaveChangesAsync();
               }

               await SignedIn(fixture, "Alice").DeleteAccount(new DeleteAccountModel { Confirm = "Alice" });

               using var after = fixture.NewContext();
               var editor = Assert.Single(after.PlanEditors.ToArray());
               Assert.Equal(BobPlan, editor.Fight);
               Assert.Equal("Carol", editor.UserName);
               Assert.Equal(new[] { "bob's" }, after.PlanInvites.Select(it => it.TokenHash).ToArray());
          }

          [Fact]
          public async Task What_it_published_liked_and_bookmarked_goes_and_the_likes_of_others_are_still_counted()
          {
               var fixture = await TwoUsersAsync();
               var alices = GalleryControllerTests.Published("alice's", "Alice", likes: 2);
               var alicesRemoved = GalleryControllerTests.Published("alice's removed", "Alice", removed: true);
               var bobs = GalleryControllerTests.Published("bob's", "Bob", likes: 2);
               var bobsOther = GalleryControllerTests.Published("bob's other", "Bob", likes: 1);
               PlanLikeEntity Like(PublishedPlanEntity plan, string name) =>
                    new PlanLikeEntity { Plan = plan.Identifier, UserName = name, CreateDate = DateTimeOffset.UtcNow };
               PlanBookmarkEntity Bookmark(PublishedPlanEntity plan, string name) =>
                    new PlanBookmarkEntity { Plan = plan.Identifier, UserName = name, CreateDate = DateTimeOffset.UtcNow, SeenDate = DateTimeOffset.UtcNow };
               using (var context = fixture.NewContext())
               {
                    context.PublishedPlans.AddRange(alices, alicesRemoved, bobs, bobsOther);
                    context.PlanLikes.AddRange(Like(alices, "Bob"), Like(alices, "Carol"), Like(bobs, "Alice"),
                         Like(bobs, "Carol"), Like(bobsOther, "Carol"));
                    context.PlanBookmarks.AddRange(Bookmark(alices, "Alice"), Bookmark(alices, "Bob"),
                         Bookmark(alicesRemoved, "Carol"), Bookmark(bobs, "Alice"), Bookmark(bobs, "Carol"));
                    await context.SaveChangesAsync();
               }

               await SignedIn(fixture, "Alice").DeleteAccount(new DeleteAccountModel { Confirm = "Alice" });

               using var after = fixture.NewContext();
               Assert.Equal(new[] { ("bob's", 1), ("bob's other", 1) },
                    after.PublishedPlans.OrderBy(it => it.Title).ToArray().Select(it => (it.Title, it.Likes)));
               Assert.All(after.PublishedPlans.ToArray(), it => Assert.Equal("{\"jobs\":[]}", it.Data));
               Assert.Equal(2, after.PlanLikes.Count());
               Assert.All(after.PlanLikes.ToArray(), it => Assert.Equal("Carol", it.UserName));
               var bookmark = Assert.Single(after.PlanBookmarks.ToArray());
               Assert.Equal((bobs.Identifier, "Carol"), (bookmark.Plan, bookmark.UserName));
          }

          [Fact]
          public async Task Its_published_rotations_go_with_their_marks_and_its_like_on_anothers_is_taken_back()
          {
               var fixture = await TwoUsersAsync();
               var alices = RotationGalleryControllerTests.Published("alice's", "Alice", likes: 2);
               var alicesRemoved = RotationGalleryControllerTests.Published("alice's removed", "Alice", removed: true);
               var bobs = RotationGalleryControllerTests.Published("bob's", "Bob", likes: 2);
               var bobsOther = RotationGalleryControllerTests.Published("bob's other", "Bob", likes: 1);
               RotationLikeEntity Like(PublishedRotationEntity rotation, string name) =>
                    new RotationLikeEntity { Rotation = rotation.Identifier, UserName = name, CreateDate = DateTimeOffset.UtcNow };
               RotationBookmarkEntity Bookmark(PublishedRotationEntity rotation, string name) =>
                    new RotationBookmarkEntity { Rotation = rotation.Identifier, UserName = name, CreateDate = DateTimeOffset.UtcNow, SeenDate = DateTimeOffset.UtcNow };
               using (var context = fixture.NewContext())
               {
                    context.PublishedRotations.AddRange(alices, alicesRemoved, bobs, bobsOther);
                    context.RotationLikes.AddRange(Like(alices, "Bob"), Like(alices, "Carol"), Like(bobs, "Alice"),
                         Like(bobs, "Carol"), Like(bobsOther, "Carol"));
                    context.RotationBookmarks.AddRange(Bookmark(alices, "Alice"), Bookmark(alices, "Bob"),
                         Bookmark(alicesRemoved, "Carol"), Bookmark(bobs, "Alice"), Bookmark(bobs, "Carol"));
                    await context.SaveChangesAsync();
               }

               await SignedIn(fixture, "Alice").DeleteAccount(new DeleteAccountModel { Confirm = "Alice" });

               using var after = fixture.NewContext();
               Assert.Equal(new[] { ("bob's", 1), ("bob's other", 1) },
                    after.PublishedRotations.OrderBy(it => it.Title).ToArray().Select(it => (it.Title, it.Likes)));
               // only the count was written
               Assert.All(after.PublishedRotations.ToArray(), it => Assert.Equal(bobs.Data, it.Data));
               Assert.Equal(2, after.RotationLikes.Count());
               Assert.All(after.RotationLikes.ToArray(), it => Assert.Equal("Carol", it.UserName));
               var bookmark = Assert.Single(after.RotationBookmarks.ToArray());
               Assert.Equal((bobs.Identifier, "Carol"), (bookmark.Rotation, bookmark.UserName));
          }

          // Carol's like is stored between the reading and the saving of the deletion: the plan then
          // has other likes than were read, which is what refuses the save.
          [Fact]
          public async Task A_like_of_someone_else_at_the_same_moment_does_not_stop_it()
          {
               var fixture = await TwoUsersAsync();
               await fixture.AddUserAsync("Carol");
               var bobs = GalleryControllerTests.Published("bob's", "Bob", likes: 1);
               using (var context = fixture.NewContext())
               {
                    context.PublishedPlans.Add(bobs);
                    context.PlanLikes.Add(new PlanLikeEntity { Plan = bobs.Identifier, UserName = "Alice", CreateDate = DateTimeOffset.UtcNow });
                    await context.SaveChangesAsync();
               }
               using var racing = new FightTimelineDataContext(new DbContextOptionsBuilder<FightTimelineDataContext>(fixture.Options)
                    .AddInterceptors(new BeforeFirstSave(async () => Assert.IsType<JsonResult>(
                         await GalleryControllerTests.Controller(fixture.NewContext(), "Carol")
                              .Like(bobs.Identifier.ToString("N"), new GalleryMarkRequest { On = true }, default))))
                    .Options);

               var result = await SignedIn(fixture, "Alice", racing).DeleteAccount(new DeleteAccountModel { Confirm = "Alice" });

               var removed = Assert.IsType<DeleteAccountResult>(Assert.IsType<JsonResult>(result).Value);
               Assert.Equal((1, 1, 2), (removed.Fights, removed.Bosses, removed.Catalogs));
               using var after = fixture.NewContext();
               Assert.Equal(new[] { "Bob", "Carol" }, after.Users.Select(it => it.Name).OrderBy(it => it).ToArray());
               Assert.Equal(1, after.PublishedPlans.Single().Likes);
               Assert.Equal("Carol", after.PlanLikes.Single().UserName);
          }

          [Fact]
          public async Task Edits_in_the_plans_of_others_stay_without_the_name()
          {
               var fixture = await TwoUsersAsync();

               await SignedIn(fixture, "Alice").DeleteAccount(new DeleteAccountModel { Confirm = "Alice" });

               using var context = fixture.NewContext();
               var bobsHistory = context.Commands.Where(it => it.Fight == BobPlan).OrderBy(it => it.Id).ToArray();
               Assert.Equal(new[] { "alice in bob's plan", "bob in his plan" }, bobsHistory.Select(it => it.Body).ToArray());
               Assert.Equal(new string[] { null, "Bob" }, bobsHistory.Select(it => it.UserName).ToArray());
          }

          [Fact]
          public async Task A_deleted_account_cannot_sign_in_again()
          {
               var fixture = await TwoUsersAsync();

               await SignedIn(fixture, "Alice").DeleteAccount(new DeleteAccountModel { Confirm = "Alice" });
               var login = await fixture.TokenController().CreateToken(new LoginModel { Username = "Alice", Password = "secret" });

               Assert.IsAssignableFrom<UnauthorizedResult>(login);
          }

          [Fact]
          public async Task Deleting_an_account_with_Google_forgets_the_Google_account()
          {
               var fixture = await TwoUsersAsync();

               await SignedIn(fixture, "Bob").DeleteAccount(new DeleteAccountModel { Confirm = "Bob" });

               Assert.DoesNotContain(fixture.Users(), it => it.GoogleSubject == "google-bob");
          }

          [Theory]
          [InlineData(null)]
          [InlineData("")]
          [InlineData("alice")]
          [InlineData("Bob")]
          public async Task Without_the_name_typed_again_nothing_is_deleted(string confirm)
          {
               var fixture = await TwoUsersAsync();

               var result = await SignedIn(fixture, "Alice").DeleteAccount(new DeleteAccountModel { Confirm = confirm });

               Assert.IsType<BadRequestResult>(result);
               using var context = fixture.NewContext();
               Assert.Equal(2, context.Users.Count());
               Assert.Equal(2, context.Fights.Count());
               Assert.Equal(4, context.Commands.Count());
          }

          [Fact]
          public async Task Without_a_sign_in_nothing_is_deleted()
          {
               var fixture = await TwoUsersAsync();

               var result = await SignedIn(fixture, null).DeleteAccount(new DeleteAccountModel { Confirm = "Alice" });

               Assert.IsType<UnauthorizedResult>(result);
               Assert.Equal(2, fixture.Users().Length);
          }

          [Fact]
          public async Task A_token_of_an_account_already_gone_deletes_nothing()
          {
               var fixture = await TwoUsersAsync();

               var result = await SignedIn(fixture, "Carol").DeleteAccount(new DeleteAccountModel { Confirm = "Carol" });

               Assert.IsType<UnauthorizedResult>(result);
               Assert.Equal(2, fixture.Users().Length);
          }

          [Fact]
          public void Deleting_needs_a_sign_in()
          {
               var method = typeof(UsersController).GetMethod(nameof(UsersController.DeleteAccount));

               Assert.NotEmpty(method.GetCustomAttributes(typeof(Microsoft.AspNetCore.Authorization.AuthorizeAttribute), true));
          }
     }
}
