using System;
using System.IdentityModel.Tokens.Jwt;
using System.Linq;
using System.Security.Claims;
using System.Threading.Tasks;
using FightTimeLine.Auth;
using FightTimeLine.Controllers;
using FightTimeLine.DataLayer;
using FightTimeLine.DataModels;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Logging.Abstractions;
using Newtonsoft.Json;
using Xunit;

namespace FightTimeLine.Tests
{
     public class PlanVersionsControllerTests
     {
          private const string PlanData = "{\"boss\":{},\"jobs\":[],\"abilities\":[]}";

          private static PlanVersionsController Controller(LogFixture fixture, string signedInAs)
          {
               var httpContext = new DefaultHttpContext();
               if (signedInAs != null)
               {
                    httpContext.User = new ClaimsPrincipal(new ClaimsIdentity(
                         new[] { new Claim(JwtRegisteredClaimNames.Sub, signedInAs) }, "test"));
               }

               return new PlanVersionsController(fixture.NewContext())
               {
                    ControllerContext = new ControllerContext { HttpContext = httpContext }
               };
          }

          private static async Task<Guid> AddPlanAsync(LogFixture fixture, string owner, bool? isDraft = false)
          {
               var fight = Guid.NewGuid();
               using var context = fixture.NewContext();
               context.Fights.Add(new FightEntity
               {
                    Identifier = fight, Name = "plan", UserName = owner, Data = PlanData, Game = "ffxiv", IsDraft = isDraft
               });
               await context.SaveChangesAsync();
               return fight;
          }

          private static PlanVersionRequest Version(string name = "before the strat change", bool automatic = false,
               string data = PlanData) =>
               new PlanVersionRequest { Name = name, Data = data, Automatic = automatic };

          private static async Task<PlanVersionSummary> CreateAsync(LogFixture fixture, Guid plan, PlanVersionRequest request,
               string signedInAs = "Alice")
          {
               var result = await Controller(fixture, signedInAs).Create(plan.ToString("N"), request);
               return Assert.IsType<PlanVersionSummary>(Assert.IsType<JsonResult>(result).Value);
          }

          private static async Task<PlanVersionSummary[]> ListAsync(LogFixture fixture, Guid plan, string signedInAs = null)
          {
               var result = await Controller(fixture, signedInAs).List(plan.ToString("N"));
               return Assert.IsType<PlanVersionSummary[]>(Assert.IsType<JsonResult>(result).Value);
          }

          private static string ProblemOf(IActionResult result) =>
               Assert.IsType<PlanVersionProblem>(Assert.IsAssignableFrom<ObjectResult>(result).Value).Problem;

          private static int Stored(LogFixture fixture)
          {
               using var context = fixture.NewContext();
               return context.PlanVersions.Count();
          }

          // ---------------------------------------------------------------- who makes them

          [Fact]
          public async Task The_owner_of_a_saved_plan_makes_a_version_of_it()
          {
               var fixture = new LogFixture();
               var plan = await AddPlanAsync(fixture, "Alice");

               var made = await CreateAsync(fixture, plan, Version("  option B  "));

               Assert.Equal("option B", made.Name);
               Assert.Equal("Alice", made.UserName);
               Assert.False(made.Automatic);
               Assert.Equal(32, made.Id.Length);
               using var context = fixture.NewContext();
               var stored = context.PlanVersions.Single();
               Assert.Equal(plan, stored.Fight);
               Assert.Equal(PlanData, stored.Data);
               Assert.Equal("Alice", stored.UserName);
          }

          [Fact]
          public async Task Another_user_makes_no_version_of_the_plan()
          {
               var fixture = new LogFixture();
               var plan = await AddPlanAsync(fixture, "Alice");

               var result = await Controller(fixture, "Bob").Create(plan.ToString("N"), Version());

               // 403, not 401: a 401 signs the page out, and Bob's token is good
               Assert.IsType<ForbidResult>(result);
               Assert.Equal(0, Stored(fixture));
          }

          [Fact]
          public async Task Nobody_makes_a_version_without_signing_in()
          {
               var fixture = new LogFixture();
               var plan = await AddPlanAsync(fixture, "Alice");

               var result = await Controller(fixture, null).Create(plan.ToString("N"), Version());

               Assert.IsType<UnauthorizedResult>(result);
               Assert.Equal(0, Stored(fixture));
          }

          [Fact]
          public async Task A_plan_made_without_an_account_has_no_versions()
          {
               var fixture = new LogFixture();
               var plan = await AddPlanAsync(fixture, "anonymous");

               var result = await Controller(fixture, "Alice").Create(plan.ToString("N"), Version());

               Assert.IsType<ForbidResult>(result);
               Assert.Equal(0, Stored(fixture));
          }

          [Fact]
          public async Task A_draft_has_no_versions_until_it_is_saved()
          {
               var fixture = new LogFixture();
               var plan = await AddPlanAsync(fixture, "Alice", isDraft: true);

               var result = await Controller(fixture, "Alice").Create(plan.ToString("N"), Version());

               Assert.IsType<ConflictObjectResult>(result);
               Assert.Equal(PlanVersionProblem.NotSaved, ProblemOf(result));
               Assert.Equal(0, Stored(fixture));
          }

          [Fact]
          public async Task A_plan_stored_before_drafts_existed_counts_as_saved()
          {
               var fixture = new LogFixture();
               var plan = await AddPlanAsync(fixture, "Alice", isDraft: null);

               await CreateAsync(fixture, plan, Version());

               Assert.Equal(1, Stored(fixture));
          }

          [Fact]
          public async Task A_plan_that_is_not_there_has_no_versions()
          {
               var fixture = new LogFixture();

               var result = await Controller(fixture, "Alice").Create(Guid.NewGuid().ToString("N"), Version());

               Assert.IsType<NotFoundResult>(result);
          }

          [Fact]
          public void Making_renaming_and_deleting_need_a_sign_in_and_reading_does_not()
          {
               bool Anonymous(string method) => typeof(PlanVersionsController).GetMethod(method)!
                    .GetCustomAttributes(typeof(AllowAnonymousAttribute), false).Any();

               Assert.NotEmpty(typeof(PlanVersionsController).GetCustomAttributes(typeof(AuthorizeAttribute), false));
               Assert.False(Anonymous(nameof(PlanVersionsController.Create)));
               Assert.False(Anonymous(nameof(PlanVersionsController.Rename)));
               Assert.False(Anonymous(nameof(PlanVersionsController.Remove)));
               Assert.True(Anonymous(nameof(PlanVersionsController.List)));
               Assert.True(Anonymous(nameof(PlanVersionsController.Get)));
          }

          [Fact]
          public void A_whole_plan_fits_in_a_request()
          {
               var limit = typeof(PlanVersionsController).GetMethod(nameof(PlanVersionsController.Create))!
                    .GetCustomAttributes(typeof(RequestSizeLimitAttribute), false).Cast<RequestSizeLimitAttribute>().Single();
               Assert.NotNull(limit);
               Assert.Equal(8 * 1024 * 1024, PlanVersionsController.MaxRequestBytes);
          }

          // ---------------------------------------------------------------- what is kept

          [Theory]
          [InlineData(null, PlanVersionProblem.NameRequired)]
          [InlineData("", PlanVersionProblem.NameRequired)]
          [InlineData("   ", PlanVersionProblem.NameRequired)]
          public async Task A_version_has_a_name(string name, string problem)
          {
               var fixture = new LogFixture();
               var plan = await AddPlanAsync(fixture, "Alice");

               var result = await Controller(fixture, "Alice").Create(plan.ToString("N"), Version(name));

               Assert.IsType<BadRequestObjectResult>(result);
               Assert.Equal(problem, ProblemOf(result));
               Assert.Equal(0, Stored(fixture));
          }

          [Fact]
          public async Task A_name_has_at_most_100_characters_once_trimmed()
          {
               var fixture = new LogFixture();
               var plan = await AddPlanAsync(fixture, "Alice");

               var longest = await CreateAsync(fixture, plan, Version(" " + new string('a', 100) + " "));
               var result = await Controller(fixture, "Alice").Create(plan.ToString("N"), Version(new string('a', 101)));

               Assert.Equal(100, longest.Name.Length);
               Assert.Equal(PlanVersionProblem.NameTooLong, ProblemOf(result));
               Assert.Equal(1, Stored(fixture));
          }

          [Theory]
          [InlineData(null)]
          [InlineData("")]
          [InlineData("not json")]
          [InlineData("[1,2]")]
          [InlineData("\"text\"")]
          [InlineData("42")]
          [InlineData("{\"a\":1")]
          [InlineData("{\"a\":1} {\"b\":2}")]
          public async Task The_plan_of_a_version_is_a_json_object(string data)
          {
               var fixture = new LogFixture();
               var plan = await AddPlanAsync(fixture, "Alice");

               var result = await Controller(fixture, "Alice").Create(plan.ToString("N"), Version(data: data));

               Assert.Equal(PlanVersionProblem.DataInvalid, ProblemOf(result));
               Assert.Equal(0, Stored(fixture));
          }

          [Fact]
          public async Task A_plan_keeps_50_named_versions_and_refuses_another()
          {
               var fixture = new LogFixture();
               var plan = await AddPlanAsync(fixture, "Alice");
               for (var i = 0; i < PlanVersionsController.MaxNamedVersions; i++)
                    await CreateAsync(fixture, plan, Version("v" + i));

               var refused = await Controller(fixture, "Alice").Create(plan.ToString("N"), Version("one more"));
               // an automatic one is not counted with them
               await CreateAsync(fixture, plan, Version("Before restoring v1", automatic: true));

               var conflict = Assert.IsType<ConflictObjectResult>(refused);
               var problem = Assert.IsType<PlanVersionProblem>(conflict.Value);
               Assert.Equal(PlanVersionProblem.TooManyVersions, problem.Problem);
               Assert.Contains("50", problem.Message);
               Assert.Equal(51, Stored(fixture));
          }

          [Fact]
          public async Task The_eleventh_automatic_version_takes_the_place_of_the_oldest()
          {
               var fixture = new LogFixture();
               var plan = await AddPlanAsync(fixture, "Alice");
               var named = await CreateAsync(fixture, plan, Version("named"));
               for (var i = 1; i <= PlanVersionsController.MaxAutomaticVersions + 1; i++)
                    await CreateAsync(fixture, plan, Version("auto " + i, automatic: true));

               var listed = await ListAsync(fixture, plan);

               var automatic = listed.Where(v => v.Automatic).Select(v => v.Name).ToArray();
               Assert.Equal(10, automatic.Length);
               Assert.DoesNotContain("auto 1", automatic);
               Assert.Contains("auto 2", automatic);
               Assert.Contains("auto 11", automatic);
               Assert.Contains(listed, v => v.Id == named.Id);
          }

          [Fact]
          public async Task The_automatic_versions_of_another_plan_are_not_counted()
          {
               var fixture = new LogFixture();
               var plan = await AddPlanAsync(fixture, "Alice");
               var other = await AddPlanAsync(fixture, "Alice");
               for (var i = 0; i < PlanVersionsController.MaxAutomaticVersions; i++)
                    await CreateAsync(fixture, other, Version("other " + i, automatic: true));

               await CreateAsync(fixture, plan, Version("mine", automatic: true));

               Assert.Equal(10, (await ListAsync(fixture, other)).Length);
               Assert.Single(await ListAsync(fixture, plan));
          }

          // ---------------------------------------------------------------- reading them

          [Fact]
          public async Task Anyone_lists_the_versions_newest_first_without_the_plans()
          {
               var fixture = new LogFixture();
               var plan = await AddPlanAsync(fixture, "Alice");
               var other = await AddPlanAsync(fixture, "Alice");
               var now = DateTimeOffset.UtcNow;
               using (var context = fixture.NewContext())
               {
                    context.PlanVersions.AddRange(
                         new PlanVersionEntity { Identifier = Guid.NewGuid(), Fight = plan, Name = "old", UserName = "Alice", Data = PlanData, CreateDate = now.AddDays(-2) },
                         new PlanVersionEntity { Identifier = Guid.NewGuid(), Fight = plan, Name = "new", UserName = "Alice", Data = PlanData, CreateDate = now, Automatic = true },
                         new PlanVersionEntity { Identifier = Guid.NewGuid(), Fight = plan, Name = "middle", UserName = "Alice", Data = PlanData, CreateDate = now.AddDays(-1) },
                         new PlanVersionEntity { Identifier = Guid.NewGuid(), Fight = other, Name = "of another plan", UserName = "Alice", Data = PlanData, CreateDate = now });
                    await context.SaveChangesAsync();
               }

               var listed = await ListAsync(fixture, plan, signedInAs: null);

               Assert.Equal(new[] { "new", "middle", "old" }, listed.Select(v => v.Name));
               Assert.True(listed[0].Automatic);
               Assert.All(listed, v => Assert.IsNotType<PlanVersionData>(v));
               Assert.DoesNotContain("\"data\"", JsonConvert.SerializeObject(listed));
          }

          [Fact]
          public async Task Anyone_reads_a_version_through_its_own_plan()
          {
               var fixture = new LogFixture();
               var plan = await AddPlanAsync(fixture, "Alice");
               var other = await AddPlanAsync(fixture, "Alice");
               var made = await CreateAsync(fixture, plan, Version("option B"));

               var read = await Controller(fixture, "Bob").Get(plan.ToString("N"), made.Id);
               var throughAnother = await Controller(fixture, null).Get(other.ToString("N"), made.Id);
               var unknown = await Controller(fixture, null).Get(plan.ToString("N"), Guid.NewGuid().ToString("N"));

               var version = Assert.IsType<PlanVersionData>(Assert.IsType<JsonResult>(read).Value);
               Assert.Equal("option B", version.Name);
               Assert.Equal(PlanData, version.Data);
               Assert.IsType<NotFoundResult>(throughAnother);
               Assert.IsType<NotFoundResult>(unknown);
          }

          // ---------------------------------------------------------------- renaming and deleting

          [Fact]
          public async Task The_owner_renames_a_version_and_nobody_else_does()
          {
               var fixture = new LogFixture();
               var plan = await AddPlanAsync(fixture, "Alice");
               var made = await CreateAsync(fixture, plan, Version("option B"));

               var byBob = await Controller(fixture, "Bob").Rename(plan.ToString("N"), made.Id, Version("Bob's"));
               var byNobody = await Controller(fixture, null).Rename(plan.ToString("N"), made.Id, Version("nobody's"));
               var empty = await Controller(fixture, "Alice").Rename(plan.ToString("N"), made.Id, Version(" "));
               var renamed = await Controller(fixture, "Alice").Rename(plan.ToString("N"), made.Id, Version(" option C "));

               Assert.IsType<ForbidResult>(byBob);
               Assert.IsType<UnauthorizedResult>(byNobody);
               Assert.Equal(PlanVersionProblem.NameRequired, ProblemOf(empty));
               Assert.Equal("option C", Assert.IsType<PlanVersionSummary>(Assert.IsType<JsonResult>(renamed).Value).Name);
               Assert.Equal(new[] { "option C" }, (await ListAsync(fixture, plan)).Select(v => v.Name));
          }

          [Fact]
          public async Task The_owner_deletes_a_version_and_nobody_else_does()
          {
               var fixture = new LogFixture();
               var plan = await AddPlanAsync(fixture, "Alice");
               var other = await AddPlanAsync(fixture, "Alice");
               var made = await CreateAsync(fixture, plan, Version("option B"));

               var byBob = await Controller(fixture, "Bob").Remove(plan.ToString("N"), made.Id);
               var byNobody = await Controller(fixture, null).Remove(plan.ToString("N"), made.Id);
               var throughAnother = await Controller(fixture, "Alice").Remove(other.ToString("N"), made.Id);
               Assert.Equal(1, Stored(fixture));

               var removed = await Controller(fixture, "Alice").Remove(plan.ToString("N"), made.Id);

               Assert.IsType<ForbidResult>(byBob);
               Assert.IsType<UnauthorizedResult>(byNobody);
               Assert.IsType<NotFoundResult>(throughAnother);
               Assert.IsType<OkResult>(removed);
               Assert.Equal(0, Stored(fixture));
          }

          // ---------------------------------------------------------------- with the plan

          [Fact]
          public async Task Deleting_a_plan_deletes_its_versions_and_no_others()
          {
               var fixture = new LogFixture();
               var plan = await AddPlanAsync(fixture, "Alice");
               var kept = await AddPlanAsync(fixture, "Alice");
               using (var context = fixture.NewContext())
               {
                    context.Users.Add(new UserEntity { Name = "Alice" });
                    await context.SaveChangesAsync();
               }
               await CreateAsync(fixture, plan, Version("a"));
               await CreateAsync(fixture, plan, Version("b", automatic: true));
               await CreateAsync(fixture, kept, Version("c"));

               var context2 = fixture.NewContext();
               var data = new DataController(context2, fixture.NewLog(context2), new PlanAccess(context2), NullLogger<DataController>.Instance)
               {
                    ControllerContext = new ControllerContext
                    {
                         HttpContext = new DefaultHttpContext
                         {
                              User = new ClaimsPrincipal(new ClaimsIdentity(
                                   new[] { new Claim(JwtRegisteredClaimNames.Sub, "Alice") }, "test"))
                         }
                    }
               };
               var result = await data.RemoveFights(new[] { plan.ToString("N") });

               Assert.IsType<OkResult>(result);
               Assert.Empty(await ListAsync(fixture, plan));
               Assert.Equal(new[] { "c" }, (await ListAsync(fixture, kept)).Select(v => v.Name));
          }
     }
}
