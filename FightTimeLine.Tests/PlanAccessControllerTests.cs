using System;
using System.IdentityModel.Tokens.Jwt;
using System.Linq;
using System.Reflection;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using FightTimeLine.Auth;
using FightTimeLine.Controllers;
using FightTimeLine.DataLayer;
using FightTimeLine.DataModels;
using FightTimeLine.Hubs;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using Newtonsoft.Json;
using Xunit;

namespace FightTimeLine.Tests
{
     public class PlanAccessControllerTests
     {
          private static readonly CancellationToken None = CancellationToken.None;

          internal static PlanAccessController Controller(FightTimelineDataContext context, IHubContext<FightHub> hub,
               string signedInAs)
          {
               var httpContext = new DefaultHttpContext();
               if (signedInAs != null)
               {
                    httpContext.User = new ClaimsPrincipal(new ClaimsIdentity(
                         new[] { new Claim(JwtRegisteredClaimNames.Sub, signedInAs) }, "test"));
               }

               return new PlanAccessController(context, new PlanAccess(context), hub, NullLogger<PlanAccessController>.Instance)
               {
                    ControllerContext = new ControllerContext { HttpContext = httpContext }
               };
          }

          private static PlanAccessController Controller(LogFixture fixture, string signedInAs) =>
               Controller(fixture.NewContext(), fixture.Hub, signedInAs);

          /// <summary>Accounts of Alice, Bob, Carol and an admin.</summary>
          private static async Task<LogFixture> FixtureAsync()
          {
               var fixture = new LogFixture();
               using var context = fixture.NewContext();
               context.Users.AddRange(new UserEntity { Name = "Alice" }, new UserEntity { Name = "Bob" },
                    new UserEntity { Name = "Carol" }, new UserEntity { Name = "Admin", IsAdmin = true });
               await context.SaveChangesAsync();
               return fixture;
          }

          private static async Task<Guid> AddPlanAsync(LogFixture fixture, string owner = "Alice", bool? isDraft = false,
               bool? editorsOnly = null, params string[] editors)
          {
               var fight = Guid.NewGuid();
               using var context = fixture.NewContext();
               context.Fights.Add(new FightEntity
               {
                    Identifier = fight, Name = "plan", UserName = owner, Data = "{}", Game = "ffxiv", IsDraft = isDraft,
                    EditorsOnly = editorsOnly
               });
               foreach (var editor in editors)
                    context.PlanEditors.Add(new PlanEditorEntity { Fight = fight, UserName = editor, AddedDate = DateTimeOffset.UtcNow });
               await context.SaveChangesAsync();
               return fight;
          }

          private static async Task<Guid> AddInviteAsync(LogFixture fixture, Guid plan, string token, TimeSpan endsIn)
          {
               var id = Guid.NewGuid();
               using var context = fixture.NewContext();
               context.PlanInvites.Add(new PlanInviteEntity
               {
                    Identifier = id, Fight = plan, TokenHash = Hash(token),
                    CreateDate = DateTimeOffset.UtcNow + endsIn - PlanAccessController.InviteLifetime,
                    ExpireDate = DateTimeOffset.UtcNow + endsIn
               });
               await context.SaveChangesAsync();
               return id;
          }

          private static string Hash(string token) =>
               Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(token))).ToLowerInvariant();

          private static string[] Editors(LogFixture fixture, Guid plan)
          {
               using var context = fixture.NewContext();
               return context.PlanEditors.Where(it => it.Fight == plan).Select(it => it.UserName).OrderBy(it => it).ToArray();
          }

          private static int Invites(LogFixture fixture)
          {
               using var context = fixture.NewContext();
               return context.PlanInvites.Count();
          }

          private static T Value<T>(IActionResult result) => Assert.IsType<T>(Assert.IsType<JsonResult>(result).Value);

          private static string ProblemOf(IActionResult result) =>
               Assert.IsType<PlanAccessProblem>(Assert.IsAssignableFrom<ObjectResult>(result).Value).Problem;

          private static async Task<PlanAccessData> AccessAsync(LogFixture fixture, Guid plan, string signedInAs) =>
               Value<PlanAccessData>(await Controller(fixture, signedInAs).Get(plan.ToString("N"), None));

          private static Task<IActionResult> SetAsync(LogFixture fixture, Guid plan, string signedInAs, bool editorsOnly) =>
               Controller(fixture, signedInAs).Set(plan.ToString("N"), new PlanAccessRequest { EditorsOnly = editorsOnly }, None);

          private static Task<IActionResult> AddAsync(LogFixture fixture, Guid plan, string signedInAs, string name) =>
               Controller(fixture, signedInAs).AddEditor(plan.ToString("N"), new PlanEditorRequest { UserName = name }, None);

          private static Task<IActionResult> RemoveAsync(LogFixture fixture, Guid plan, string signedInAs, string name) =>
               Controller(fixture, signedInAs).RemoveEditor(plan.ToString("N"), new PlanEditorRequest { UserName = name }, None);

          private static Task<IActionResult> AcceptAsync(LogFixture fixture, Guid plan, string signedInAs, string token) =>
               Controller(fixture, signedInAs).AcceptInvite(plan.ToString("N"), new PlanInviteAcceptRequest { Token = token }, None);

          /// <summary>The pages that follow the plan were told once to ask again, and nobody was named.</summary>
          private static void AssertTold(LogFixture fixture, Guid plan, int times = 1)
          {
               Assert.Equal(times, fixture.Hub.Sent.Count);
               Assert.All(fixture.Hub.Sent, sent =>
               {
                    Assert.Equal("group:" + plan.ToString("N"), sent.Target);
                    Assert.Equal("access", sent.Method);
                    Assert.Equal($"{{\"Fight\":\"{plan:N}\"}}", JsonConvert.SerializeObject(Assert.IsType<AccessNotice>(sent.Argument)));
               });
          }

          // ---------------------------------------------------------------- what the caller may do

          [Theory]
          [InlineData("Alice", "owner", true)]
          [InlineData("Bob", "editor", true)]
          [InlineData("Carol", "none", false)]
          // an admin may delete a plan, and gets no right to change one
          [InlineData("Admin", "none", false)]
          // names are taken as they are written
          [InlineData("alice", "none", false)]
          [InlineData(null, "none", false)]
          public async Task Everyone_learns_what_they_may_do_with_a_plan_set_to_Only_editors(string signedInAs, string role, bool canEdit)
          {
               var fixture = await FixtureAsync();
               var plan = await AddPlanAsync(fixture, editorsOnly: true, editors: "Bob");

               var access = await AccessAsync(fixture, plan, signedInAs);

               Assert.True(access.EditorsOnly);
               Assert.True(access.Saved);
               Assert.Equal("Alice", access.Owner);
               Assert.Equal(role, access.Role);
               Assert.Equal(canEdit, access.CanEdit);
          }

          [Theory]
          [InlineData("Alice", "owner")]
          [InlineData("Bob", "editor")]
          [InlineData("Carol", "none")]
          [InlineData(null, "none")]
          public async Task Anyone_may_change_a_plan_never_set_to_Only_editors(string signedInAs, string role)
          {
               var fixture = await FixtureAsync();
               var plan = await AddPlanAsync(fixture, editors: "Bob");

               var access = await AccessAsync(fixture, plan, signedInAs);

               Assert.False(access.EditorsOnly);
               Assert.True(access.CanEdit);
               Assert.Equal(role, access.Role);
          }

          [Theory]
          [InlineData("Alice", true, "Alice", false)]
          [InlineData("anonymous", false, null, true)]
          [InlineData("Anonymous", false, null, true)]
          [InlineData(" ", false, null, true)]
          [InlineData(null, false, null, true)]
          public async Task A_draft_and_a_plan_without_an_owner_are_never_view_only(string storedOwner, bool isDraft,
               string owner, bool saved)
          {
               var fixture = await FixtureAsync();
               // the column is set all the same: it does not count
               var plan = await AddPlanAsync(fixture, storedOwner, isDraft, editorsOnly: true);

               foreach (var caller in new[] { "Alice", "Carol", "anonymous", null })
               {
                    var access = await AccessAsync(fixture, plan, caller);
                    Assert.False(access.EditorsOnly);
                    Assert.True(access.CanEdit);
                    Assert.Equal(owner, access.Owner);
                    Assert.Equal(saved, access.Saved);
                    Assert.Equal(caller != null && caller == owner ? "owner" : "none", access.Role);
                    Assert.True(await new PlanAccess(fixture.NewContext()).CanEditAsync(plan, caller, None));
               }
          }

          [Fact]
          public async Task A_plan_that_is_not_there_has_no_access_and_nobody_can_say_who_changes_it()
          {
               var fixture = await FixtureAsync();

               Assert.IsType<NotFoundResult>(await Controller(fixture, null).Get(Guid.NewGuid().ToString("N"), None));
               Assert.IsType<BadRequestObjectResult>(await Controller(fixture, null).Get("not a plan", None));
               Assert.Null(await new PlanAccess(fixture.NewContext()).CanEditAsync(Guid.NewGuid(), "Alice", None));
          }

          [Fact]
          public void Only_reading_what_one_may_do_needs_no_sign_in()
          {
               Assert.NotEmpty(typeof(PlanAccessController).GetCustomAttributes(typeof(AuthorizeAttribute), false));
               var open = typeof(PlanAccessController)
                    .GetMethods(BindingFlags.Public | BindingFlags.Instance | BindingFlags.DeclaredOnly)
                    .Where(it => it.GetCustomAttributes(typeof(AllowAnonymousAttribute), false).Any())
                    .Select(it => it.Name);
               Assert.Equal(new[] { nameof(PlanAccessController.Get) }, open);
          }

          // The one sweep over who is refused: nothing a caller may not do changes anything or tells anyone.
          [Theory]
          [InlineData("Bob")]
          [InlineData("Carol")]
          [InlineData("Admin")]
          [InlineData(null)]
          public async Task Only_the_owner_sets_the_plan_and_names_its_editors_and_invites(string signedInAs)
          {
               var fixture = await FixtureAsync();
               var plan = await AddPlanAsync(fixture, editorsOnly: true, editors: "Bob");
               var invite = await AddInviteAsync(fixture, plan, "token", TimeSpan.FromHours(1));
               var id = plan.ToString("N");

               var refused = new[]
               {
                    await SetAsync(fixture, plan, signedInAs, false),
                    await AddAsync(fixture, plan, signedInAs, "Carol"),
                    await RemoveAsync(fixture, plan, signedInAs, "Alice"),
                    await Controller(fixture, signedInAs).Invites(id, None),
                    await Controller(fixture, signedInAs).CreateInvite(id, None),
                    await Controller(fixture, signedInAs).RemoveInvite(id, invite.ToString("N"), None)
               };

               // 401 asks a visitor to sign in; 403 for a user signed in, whose token is good
               Assert.All(refused, result => Assert.IsType(signedInAs == null ? typeof(UnauthorizedResult) : typeof(ForbidResult), result));
               Assert.True((await AccessAsync(fixture, plan, null)).EditorsOnly);
               Assert.Equal(new[] { "Bob" }, Editors(fixture, plan));
               Assert.Equal(1, Invites(fixture));
               Assert.Empty(fixture.Hub.Sent);
          }

          [Fact]
          public async Task Nothing_is_done_to_a_plan_that_is_not_there()
          {
               var fixture = await FixtureAsync();
               var plan = Guid.NewGuid();
               var id = plan.ToString("N");

               Assert.IsType<NotFoundResult>(await SetAsync(fixture, plan, "Alice", true));
               Assert.IsType<NotFoundResult>(await Controller(fixture, "Alice").Editors(id, None));
               Assert.IsType<NotFoundResult>(await AddAsync(fixture, plan, "Alice", "Bob"));
               Assert.IsType<NotFoundResult>(await RemoveAsync(fixture, plan, "Alice", "Bob"));
               Assert.IsType<NotFoundResult>(await Controller(fixture, "Alice").Invites(id, None));
               Assert.IsType<NotFoundResult>(await Controller(fixture, "Alice").CreateInvite(id, None));
               Assert.IsType<NotFoundResult>(await Controller(fixture, "Alice").RemoveInvite(id, id, None));
               Assert.Equal(PlanAccessProblem.InviteInvalid, ProblemOf(await AcceptAsync(fixture, plan, "Bob", "token")));
          }

          // ---------------------------------------------------------------- Only editors

          [Fact]
          public async Task The_owner_sets_a_saved_plan_to_Only_editors_and_back()
          {
               var fixture = await FixtureAsync();
               var plan = await AddPlanAsync(fixture);

               var on = Value<PlanAccessData>(await SetAsync(fixture, plan, "Alice", true));
               var carolThen = await AccessAsync(fixture, plan, "Carol");
               AssertTold(fixture, plan);
               var off = Value<PlanAccessData>(await SetAsync(fixture, plan, "Alice", false));

               Assert.True(on.EditorsOnly);
               Assert.True(on.CanEdit);
               Assert.Equal("owner", on.Role);
               Assert.False(carolThen.CanEdit);
               Assert.False(off.EditorsOnly);
               Assert.True((await AccessAsync(fixture, plan, "Carol")).CanEdit);
               AssertTold(fixture, plan, times: 2);
          }

          [Fact]
          public async Task Setting_a_plan_to_what_it_is_tells_nobody()
          {
               var fixture = await FixtureAsync();
               var plan = await AddPlanAsync(fixture, editorsOnly: true);

               Assert.True(Value<PlanAccessData>(await SetAsync(fixture, plan, "Alice", true)).EditorsOnly);

               Assert.Empty(fixture.Hub.Sent);
          }

          [Fact]
          public async Task A_plan_stored_before_drafts_existed_can_be_set_to_Only_editors()
          {
               var fixture = await FixtureAsync();
               var plan = await AddPlanAsync(fixture, isDraft: null);

               Assert.True(Value<PlanAccessData>(await SetAsync(fixture, plan, "Alice", true)).EditorsOnly);
          }

          [Fact]
          public async Task A_draft_has_no_editors_until_it_is_saved()
          {
               var fixture = await FixtureAsync();
               var plan = await AddPlanAsync(fixture, isDraft: true);

               var set = await SetAsync(fixture, plan, "Alice", true);
               var add = await AddAsync(fixture, plan, "Alice", "Bob");
               var invite = await Controller(fixture, "Alice").CreateInvite(plan.ToString("N"), None);

               foreach (var result in new[] { set, add, invite })
               {
                    Assert.IsType<ConflictObjectResult>(result);
                    Assert.Equal(PlanAccessProblem.NotSaved, ProblemOf(result));
               }
               Assert.Empty(Editors(fixture, plan));
               Assert.Equal(0, Invites(fixture));
               Assert.Empty(fixture.Hub.Sent);
          }

          [Theory]
          [InlineData("Alice")]
          [InlineData("anonymous")]
          public async Task A_plan_made_by_nobody_signed_in_cannot_be_switched(string signedInAs)
          {
               var fixture = await FixtureAsync();
               var plan = await AddPlanAsync(fixture, "anonymous");

               Assert.IsType<ForbidResult>(await SetAsync(fixture, plan, signedInAs, true));
               Assert.IsType<ForbidResult>(await AddAsync(fixture, plan, signedInAs, "Bob"));
               Assert.False((await AccessAsync(fixture, plan, null)).EditorsOnly);
          }

          [Fact]
          public async Task A_change_is_kept_when_the_pages_cannot_be_told()
          {
               var fixture = await FixtureAsync();
               var plan = await AddPlanAsync(fixture);
               fixture.Hub.Fail = true;

               Assert.IsType<JsonResult>(await SetAsync(fixture, plan, "Alice", true));
               Assert.IsType<JsonResult>(await AddAsync(fixture, plan, "Alice", "Bob"));

               Assert.True((await AccessAsync(fixture, plan, "Carol")).EditorsOnly);
               Assert.Equal(new[] { "Bob" }, Editors(fixture, plan));
          }

          // ---------------------------------------------------------------- editors

          [Fact]
          public async Task The_owner_makes_an_account_an_editor()
          {
               var fixture = await FixtureAsync();
               var plan = await AddPlanAsync(fixture, editorsOnly: true);

               var added = Value<PlanEditorData>(await AddAsync(fixture, plan, "Alice", "  Bob "));

               Assert.Equal("Bob", added.UserName);
               Assert.InRange(added.AddedDate, DateTimeOffset.UtcNow.AddMinutes(-1), DateTimeOffset.UtcNow);
               Assert.Equal(new[] { "Bob" }, Editors(fixture, plan));
               Assert.True((await AccessAsync(fixture, plan, "Bob")).CanEdit);
               AssertTold(fixture, plan);
          }

          [Theory]
          [InlineData(null, PlanAccessProblem.NameRequired, 400)]
          [InlineData("  ", PlanAccessProblem.NameRequired, 400)]
          [InlineData("Nobody", PlanAccessProblem.UserNotFound, 404)]
          [InlineData("anonymous", PlanAccessProblem.UserNotFound, 404)]
          [InlineData("Alice", PlanAccessProblem.IsOwner, 409)]
          public async Task An_editor_is_an_account_other_than_the_owner(string name, string problem, int status)
          {
               var fixture = await FixtureAsync();
               var plan = await AddPlanAsync(fixture);

               var result = await AddAsync(fixture, plan, "Alice", name);

               Assert.Equal(problem, ProblemOf(result));
               Assert.Equal(status, ((ObjectResult)result).StatusCode);
               Assert.Empty(Editors(fixture, plan));
               Assert.Empty(fixture.Hub.Sent);
          }

          [Fact]
          public async Task A_name_longer_than_any_account_has_is_not_found()
          {
               var fixture = await FixtureAsync();
               var plan = await AddPlanAsync(fixture);

               var result = await AddAsync(fixture, plan, "Alice", new string('a', UserEntity.MaxNameLength + 1));

               Assert.Equal(PlanAccessProblem.UserNotFound, ProblemOf(result));
          }

          [Fact]
          public async Task Adding_an_editor_again_answers_the_one_there_is()
          {
               var fixture = await FixtureAsync();
               var plan = await AddPlanAsync(fixture);
               var first = Value<PlanEditorData>(await AddAsync(fixture, plan, "Alice", "Bob"));

               var again = Value<PlanEditorData>(await AddAsync(fixture, plan, "Alice", "Bob"));

               Assert.Equal(first.AddedDate, again.AddedDate);
               Assert.Equal(new[] { "Bob" }, Editors(fixture, plan));
               AssertTold(fixture, plan);
          }

          [Fact]
          public async Task The_same_editor_added_at_the_same_time_is_answered_as_the_one_there_is()
          {
               var fixture = await FixtureAsync();
               var plan = await AddPlanAsync(fixture);
               var added = DateTimeOffset.UtcNow.AddSeconds(-1);
               // the unique index refuses the second: the in-memory store has none, so it is said here
               var context = fixture.NewContext(async () =>
               {
                    using var other = fixture.NewContext();
                    other.PlanEditors.Add(new PlanEditorEntity { Fight = plan, UserName = "Bob", AddedDate = added });
                    await other.SaveChangesAsync();
                    throw new DbUpdateException("Duplicate entry");
               });

               var result = await Controller(context, fixture.Hub, "Alice")
                    .AddEditor(plan.ToString("N"), new PlanEditorRequest { UserName = "Bob" }, None);

               Assert.Equal(added, Value<PlanEditorData>(result).AddedDate);
               Assert.Equal(new[] { "Bob" }, Editors(fixture, plan));
          }

          [Fact]
          public async Task A_save_that_fails_for_another_reason_is_not_hidden()
          {
               var fixture = await FixtureAsync();
               var plan = await AddPlanAsync(fixture);
               var context = fixture.NewContext(() => throw new DbUpdateException("The database is gone"));

               await Assert.ThrowsAsync<DbUpdateException>(() => Controller(context, fixture.Hub, "Alice")
                    .AddEditor(plan.ToString("N"), new PlanEditorRequest { UserName = "Bob" }, None));
          }

          [Fact]
          public async Task A_plan_has_30_editors_and_refuses_another()
          {
               var fixture = await FixtureAsync();
               var names = Enumerable.Range(1, PlanAccessController.MaxEditors).Select(it => "editor " + it).ToArray();
               var plan = await AddPlanAsync(fixture, editors: names);
               await AddInviteAsync(fixture, plan, "token", TimeSpan.FromHours(1));

               var byName = await AddAsync(fixture, plan, "Alice", "Bob");
               var byInvite = await AcceptAsync(fixture, plan, "Bob", "token");

               Assert.Equal(30, PlanAccessController.MaxEditors);
               foreach (var result in new[] { byName, byInvite })
               {
                    Assert.IsType<ConflictObjectResult>(result);
                    Assert.Equal(PlanAccessProblem.TooManyEditors, ProblemOf(result));
               }
               Assert.Equal(30, Editors(fixture, plan).Length);
               Assert.Empty(fixture.Hub.Sent);
          }

          [Fact]
          public async Task The_owner_and_the_editors_list_the_editors_by_name_and_nobody_else_does()
          {
               var fixture = await FixtureAsync();
               var plan = await AddPlanAsync(fixture, editors: new[] { "Carol", "Bob" });
               await AddPlanAsync(fixture, editors: "of another plan");
               var id = plan.ToString("N");

               var byAlice = Value<PlanEditorData[]>(await Controller(fixture, "Alice").Editors(id, None));
               var byBob = Value<PlanEditorData[]>(await Controller(fixture, "Bob").Editors(id, None));

               Assert.Equal(new[] { "Bob", "Carol" }, byAlice.Select(it => it.UserName));
               Assert.Equal(new[] { "Bob", "Carol" }, byBob.Select(it => it.UserName));
               Assert.IsType<ForbidResult>(await Controller(fixture, "Admin").Editors(id, None));
               Assert.IsType<UnauthorizedResult>(await Controller(fixture, null).Editors(id, None));
          }

          [Fact]
          public async Task The_owner_removes_any_editor()
          {
               var fixture = await FixtureAsync();
               var plan = await AddPlanAsync(fixture, editorsOnly: true, editors: new[] { "Bob", "Carol" });
               var other = await AddPlanAsync(fixture, editors: "Bob");

               Assert.IsType<OkResult>(await RemoveAsync(fixture, plan, "Alice", " Bob "));

               Assert.Equal(new[] { "Carol" }, Editors(fixture, plan));
               Assert.Equal(new[] { "Bob" }, Editors(fixture, other));
               Assert.False((await AccessAsync(fixture, plan, "Bob")).CanEdit);
               AssertTold(fixture, plan);

               // one that is not there is removed already
               Assert.IsType<OkResult>(await RemoveAsync(fixture, plan, "Alice", "Bob"));
               AssertTold(fixture, plan);
               Assert.Equal(PlanAccessProblem.NameRequired, ProblemOf(await RemoveAsync(fixture, plan, "Alice", " ")));
          }

          [Fact]
          public async Task An_editor_removes_only_themselves()
          {
               var fixture = await FixtureAsync();
               var plan = await AddPlanAsync(fixture, editorsOnly: true, editors: new[] { "Bob", "Carol" });

               Assert.IsType<ForbidResult>(await RemoveAsync(fixture, plan, "Bob", "Carol"));
               Assert.IsType<ForbidResult>(await RemoveAsync(fixture, plan, "Bob", null));
               Assert.Equal(new[] { "Bob", "Carol" }, Editors(fixture, plan));

               Assert.IsType<OkResult>(await RemoveAsync(fixture, plan, "Bob", "Bob"));

               Assert.Equal(new[] { "Carol" }, Editors(fixture, plan));
               AssertTold(fixture, plan);
               // no longer an editor: nothing here is theirs to do
               Assert.IsType<ForbidResult>(await RemoveAsync(fixture, plan, "Bob", "Bob"));
          }

          [Fact]
          public async Task Someone_who_is_not_an_editor_cannot_leave()
          {
               var fixture = await FixtureAsync();
               var plan = await AddPlanAsync(fixture, editors: "Bob");

               Assert.IsType<ForbidResult>(await RemoveAsync(fixture, plan, "Carol", "Carol"));
               Assert.IsType<UnauthorizedResult>(await RemoveAsync(fixture, plan, null, "Bob"));
               Assert.Equal(new[] { "Bob" }, Editors(fixture, plan));
          }

          [Fact]
          public async Task An_editor_whose_name_has_a_space_around_it_is_removed_too()
          {
               var fixture = await FixtureAsync();
               var plan = await AddPlanAsync(fixture, editors: new[] { " Dave", "Bob" });

               Assert.IsType<OkResult>(await RemoveAsync(fixture, plan, " Dave", " Dave"));

               Assert.Equal(new[] { "Bob" }, Editors(fixture, plan));
          }

          [Fact]
          public async Task An_editor_removed_twice_at_the_same_time_is_removed()
          {
               var fixture = await FixtureAsync();
               var plan = await AddPlanAsync(fixture, editors: "Bob");
               var context = fixture.NewContext(async () =>
               {
                    using var other = fixture.NewContext();
                    other.PlanEditors.RemoveRange(other.PlanEditors.ToArray());
                    await other.SaveChangesAsync();
               });

               var result = await Controller(context, fixture.Hub, "Alice")
                    .RemoveEditor(plan.ToString("N"), new PlanEditorRequest { UserName = "Bob" }, None);

               Assert.IsType<OkResult>(result);
               Assert.Empty(Editors(fixture, plan));
          }

          // ---------------------------------------------------------------- invite links

          [Fact]
          public async Task The_token_of_an_invite_is_given_once_and_only_its_hash_is_kept()
          {
               var fixture = await FixtureAsync();
               var plan = await AddPlanAsync(fixture);
               var id = plan.ToString("N");

               var made = Value<PlanInviteData>(await Controller(fixture, "Alice").CreateInvite(id, None));
               var listed = Value<PlanInviteData[]>(await Controller(fixture, "Alice").Invites(id, None));

               // 32 bytes as base64url without padding
               Assert.Matches("^[A-Za-z0-9_-]{43}$", made.Token);
               Assert.Equal(TimeSpan.FromHours(24), made.ExpireDate - made.CreateDate);
               var row = Assert.Single(listed);
               Assert.Equal(made.Id, row.Id);
               Assert.Equal(32, row.Id.Length);
               Assert.DoesNotContain("token", JsonConvert.SerializeObject(listed));
               using var context = fixture.NewContext();
               var stored = context.PlanInvites.Single();
               Assert.Equal(Hash(made.Token), stored.TokenHash);
               Assert.Equal(plan, stored.Fight);
               // an invite changes nobody's rights until it is opened
               Assert.Empty(fixture.Hub.Sent);
          }

          [Fact]
          public async Task Invites_are_listed_newest_first_and_those_that_ended_are_deleted()
          {
               var fixture = await FixtureAsync();
               var plan = await AddPlanAsync(fixture);
               var other = await AddPlanAsync(fixture);
               var older = await AddInviteAsync(fixture, plan, "older", TimeSpan.FromHours(2));
               var newer = await AddInviteAsync(fixture, plan, "newer", TimeSpan.FromHours(20));
               await AddInviteAsync(fixture, plan, "ended", TimeSpan.FromMinutes(-1));
               await AddInviteAsync(fixture, other, "ended, of another plan", TimeSpan.FromMinutes(-1));

               var listed = Value<PlanInviteData[]>(await Controller(fixture, "Alice").Invites(plan.ToString("N"), None));

               Assert.Equal(new[] { newer.ToString("N"), older.ToString("N") }, listed.Select(it => it.Id));
               Assert.Equal(3, Invites(fixture));
          }

          [Fact]
          public async Task A_plan_has_5_invites_that_work_and_refuses_another()
          {
               var fixture = await FixtureAsync();
               var plan = await AddPlanAsync(fixture);
               var id = plan.ToString("N");
               // one that ended is not counted, and goes when another is made
               await AddInviteAsync(fixture, plan, "ended", TimeSpan.FromMinutes(-1));
               for (var i = 0; i < PlanAccessController.MaxInvites; i++)
                    Value<PlanInviteData>(await Controller(fixture, "Alice").CreateInvite(id, None));

               var refused = await Controller(fixture, "Alice").CreateInvite(id, None);

               Assert.Equal(5, PlanAccessController.MaxInvites);
               Assert.IsType<ConflictObjectResult>(refused);
               Assert.Equal(PlanAccessProblem.TooManyInvites, ProblemOf(refused));
               Assert.Equal(5, Invites(fixture));
          }

          [Fact]
          public async Task Ended_invites_deleted_by_another_request_at_the_same_time_stop_nothing()
          {
               var fixture = await FixtureAsync();
               var plan = await AddPlanAsync(fixture);
               await AddInviteAsync(fixture, plan, "ended", TimeSpan.FromMinutes(-1));
               var works = await AddInviteAsync(fixture, plan, "token", TimeSpan.FromHours(1));
               var context = fixture.NewContext(async () =>
               {
                    using var other = fixture.NewContext();
                    other.PlanInvites.Remove(other.PlanInvites.Single(it => it.TokenHash == Hash("ended")));
                    await other.SaveChangesAsync();
               });

               // accepting at such a moment is tested on MySQL (SchemaMigratorTests): this store saves by halves
               var result = await Controller(context, fixture.Hub, "Alice").Invites(plan.ToString("N"), None);

               Assert.Equal(works.ToString("N"), Assert.Single(Value<PlanInviteData[]>(result)).Id);
          }

          [Fact]
          public async Task The_owner_removes_an_invite_of_the_plan()
          {
               var fixture = await FixtureAsync();
               var plan = await AddPlanAsync(fixture);
               var other = await AddPlanAsync(fixture);
               var invite = await AddInviteAsync(fixture, plan, "token", TimeSpan.FromHours(1));

               var throughAnother = await Controller(fixture, "Alice").RemoveInvite(other.ToString("N"), invite.ToString("N"), None);
               Assert.Equal(1, Invites(fixture));
               var removed = await Controller(fixture, "Alice").RemoveInvite(plan.ToString("N"), invite.ToString("N"), None);
               var again = await Controller(fixture, "Alice").RemoveInvite(plan.ToString("N"), invite.ToString("N"), None);

               Assert.IsType<NotFoundResult>(throughAnother);
               Assert.IsType<OkResult>(removed);
               Assert.IsType<NotFoundResult>(again);
               Assert.Equal(PlanAccessProblem.InviteInvalid, ProblemOf(await AcceptAsync(fixture, plan, "Bob", "token")));
          }

          [Fact]
          public async Task Whoever_opens_an_invite_link_becomes_an_editor_and_the_invite_stays_for_others()
          {
               var fixture = await FixtureAsync();
               var plan = await AddPlanAsync(fixture, editorsOnly: true);
               var made = Value<PlanInviteData>(await Controller(fixture, "Alice").CreateInvite(plan.ToString("N"), None));

               var bob = Value<PlanAccessData>(await AcceptAsync(fixture, plan, "Bob", made.Token));
               var carol = Value<PlanAccessData>(await AcceptAsync(fixture, plan, "Carol", made.Token));

               Assert.Equal("editor", bob.Role);
               Assert.True(bob.CanEdit);
               Assert.True(bob.EditorsOnly);
               Assert.Equal("Alice", bob.Owner);
               Assert.Equal("editor", carol.Role);
               Assert.Equal(new[] { "Bob", "Carol" }, Editors(fixture, plan));
               Assert.Equal(1, Invites(fixture));
               AssertTold(fixture, plan, times: 2);
          }

          [Fact]
          public async Task Accepting_twice_adds_one_editor_and_tells_once()
          {
               var fixture = await FixtureAsync();
               var plan = await AddPlanAsync(fixture);
               await AddInviteAsync(fixture, plan, "token", TimeSpan.FromHours(1));

               await AcceptAsync(fixture, plan, "Bob", "token");
               var again = Value<PlanAccessData>(await AcceptAsync(fixture, plan, "Bob", "token"));

               Assert.Equal("editor", again.Role);
               Assert.Equal(new[] { "Bob" }, Editors(fixture, plan));
               AssertTold(fixture, plan);
          }

          [Fact]
          public async Task The_owner_who_opens_the_link_stays_the_owner()
          {
               var fixture = await FixtureAsync();
               var plan = await AddPlanAsync(fixture);
               await AddInviteAsync(fixture, plan, "token", TimeSpan.FromHours(1));
               await AddInviteAsync(fixture, plan, "ended", TimeSpan.FromMinutes(-1));

               var access = Value<PlanAccessData>(await AcceptAsync(fixture, plan, "Alice", "token"));

               Assert.Equal("owner", access.Role);
               Assert.Empty(Editors(fixture, plan));
               Assert.Empty(fixture.Hub.Sent);
               // the one that ended was deleted on the way
               Assert.Equal(1, Invites(fixture));
          }

          [Fact]
          public async Task An_invite_that_is_unknown_ended_or_of_another_plan_does_not_work()
          {
               var fixture = await FixtureAsync();
               var plan = await AddPlanAsync(fixture);
               var other = await AddPlanAsync(fixture);
               await AddInviteAsync(fixture, plan, "ended", TimeSpan.FromSeconds(-1));
               await AddInviteAsync(fixture, other, "of another plan", TimeSpan.FromHours(1));

               foreach (var token in new[] { null, "", "unknown", "ended", "of another plan", Hash("of another plan") })
               {
                    var result = await AcceptAsync(fixture, plan, "Bob", token);
                    Assert.IsType<NotFoundObjectResult>(result);
                    Assert.Equal(PlanAccessProblem.InviteInvalid, ProblemOf(result));
               }
               Assert.Empty(Editors(fixture, plan));
               Assert.Empty(fixture.Hub.Sent);
          }

          [Fact]
          public async Task An_invite_needs_an_account_that_is_there()
          {
               var fixture = await FixtureAsync();
               var plan = await AddPlanAsync(fixture);
               await AddInviteAsync(fixture, plan, "token", TimeSpan.FromHours(1));

               Assert.IsType<UnauthorizedResult>(await AcceptAsync(fixture, plan, null, "token"));
               // Dave's account was deleted, his token has not ended
               Assert.IsType<UnauthorizedResult>(await AcceptAsync(fixture, plan, "Dave", "token"));
               Assert.Empty(Editors(fixture, plan));
          }
     }
}
