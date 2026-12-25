using System;
using System.IdentityModel.Tokens.Jwt;
using System.Linq;
using System.Security.Claims;
using System.Threading.Tasks;
using FightTimeLine.Auth;
using FightTimeLine.Controllers;
using FightTimeLine.DataLayer;
using FightTimeLine.DataModels;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Logging.Abstractions;
using Newtonsoft.Json;
using Xunit;

namespace FightTimeLine.Tests
{
     public class DataControllerFightsTests
     {
          private static DataController Controller(LogFixture fixture, string signedInAs)
          {
               var httpContext = new DefaultHttpContext();
               if (signedInAs != null)
               {
                    httpContext.User = new ClaimsPrincipal(new ClaimsIdentity(
                         new[] { new Claim(JwtRegisteredClaimNames.Sub, signedInAs) }, "test"));
               }

               var context = fixture.NewContext();
               return new DataController(context, fixture.NewLog(context), new PlanAccess(context), NullLogger<DataController>.Instance)
               {
                    ControllerContext = new ControllerContext { HttpContext = httpContext }
               };
          }

          private static async Task<Guid> AddFightAsync(LogFixture fixture, string userName, bool? isDraft = null)
          {
               var fight = Guid.NewGuid();
               using var context = fixture.NewContext();
               context.Fights.Add(new FightEntity { Identifier = fight, Name = "fight", UserName = userName, Data = "{}", Game = "ffxiv", IsDraft = isDraft });
               await context.SaveChangesAsync();
               return fight;
          }

          private static FightEntity Stored(LogFixture fixture)
          {
               using var context = fixture.NewContext();
               return context.Fights.Single();
          }

          [Fact]
          public async Task Its_author_saves_over_a_fight()
          {
               var fixture = new LogFixture();
               var fight = await AddFightAsync(fixture, "Alice");

               var result = await Controller(fixture, "Alice").SaveFight(new FightData { Id = fight.ToString("N"), Name = "saved", Data = "changed" });

               Assert.IsType<JsonResult>(result);
               Assert.Equal("changed", Stored(fixture).Data);
          }

          [Fact]
          public async Task Another_user_does_not_save_over_a_fight()
          {
               var fixture = new LogFixture();
               var fight = await AddFightAsync(fixture, "Alice");

               var result = await Controller(fixture, "Bob").SaveFight(new FightData { Id = fight.ToString("N"), Name = "saved", Data = "changed" });

               // 403, not 401: a 401 signs the page out, and Bob's token is good
               Assert.IsType<ForbidResult>(result);
               Assert.Equal("{}", Stored(fixture).Data);
          }

          [Fact]
          public async Task The_list_has_only_the_users_saved_fights()
          {
               var fixture = new LogFixture();
               var saved = Guid.NewGuid();
               var legacy = Guid.NewGuid();
               using (var context = fixture.NewContext())
               {
                    context.Fights.Add(new FightEntity { Identifier = saved, Name = "saved", UserName = "Alice", Data = "", Game = "ffxiv", IsDraft = false });
                    // stored before drafts existed
                    context.Fights.Add(new FightEntity { Identifier = legacy, Name = "legacy", UserName = "Alice", Data = "", Game = "ffxiv", IsDraft = null });
                    context.Fights.Add(new FightEntity { Identifier = Guid.NewGuid(), Name = "draft", UserName = "Alice", Data = "", Game = "ffxiv", IsDraft = true });
                    context.Fights.Add(new FightEntity { Identifier = Guid.NewGuid(), Name = "bob's", UserName = "Bob", Data = "", Game = "ffxiv", IsDraft = false });
                    await context.SaveChangesAsync();
               }

               var result = Assert.IsType<JsonResult>(await Controller(fixture, "Alice").Fights("ffxiv"));

               var ids = ((FightSearchResult[])result.Value).Select(it => it.Id).OrderBy(it => it).ToArray();
               Assert.Equal(new[] { saved.ToString("N"), legacy.ToString("N") }.OrderBy(it => it).ToArray(), ids);
          }

          [Fact]
          public async Task A_draft_is_listed_once_saved()
          {
               var fixture = new LogFixture();
               var fight = await AddFightAsync(fixture, "Alice", isDraft: true);
               var controller = Controller(fixture, "Alice");

               await controller.SaveFight(new FightData { Id = fight.ToString("N"), Name = "saved", Data = "changed", Game = "ffxiv" });

               var result = Assert.IsType<JsonResult>(await Controller(fixture, "Alice").Fights("ffxiv"));
               Assert.Equal(fight.ToString("N"), Assert.Single((FightSearchResult[])result.Value).Id);
          }

          [Fact]
          public async Task A_user_saves_over_a_fight_made_without_an_account()
          {
               var fixture = new LogFixture();
               var fight = await AddFightAsync(fixture, "anonymous");

               var result = await Controller(fixture, "Bob").SaveFight(new FightData { Id = fight.ToString("N"), Name = "saved", Data = "changed" });

               Assert.IsType<JsonResult>(result);
               Assert.Equal("changed", Stored(fixture).Data);
          }

          // ---------------------------------------------------------------- who may change it

          private static async Task<Guid> AddSharedAsync(LogFixture fixture, string name, bool? isDraft = false,
               bool? editorsOnly = true, string owner = "Alice", string game = "ffxiv", string editor = "Bob")
          {
               var fight = Guid.NewGuid();
               using var context = fixture.NewContext();
               context.Fights.Add(new FightEntity
               {
                    Identifier = fight, Name = name, UserName = owner, Data = "{}", Game = game, IsDraft = isDraft,
                    EditorsOnly = editorsOnly, CreateDate = DateTimeOffset.UtcNow, ModifiedDate = DateTimeOffset.UtcNow
               });
               context.PlanEditors.Add(new PlanEditorEntity { Fight = fight, UserName = editor, AddedDate = DateTimeOffset.UtcNow });
               context.PlanInvites.Add(new PlanInviteEntity
               {
                    Identifier = Guid.NewGuid(), Fight = fight, TokenHash = fight.ToString("N"),
                    CreateDate = DateTimeOffset.UtcNow, ExpireDate = DateTimeOffset.UtcNow.AddHours(1)
               });
               await context.SaveChangesAsync();
               return fight;
          }

          [Theory]
          [InlineData("Alice", "owner", true)]
          [InlineData("Bob", "editor", true)]
          [InlineData("Carol", "none", false)]
          [InlineData(null, "none", false)]
          public async Task An_opened_fight_tells_the_caller_what_they_may_do(string signedInAs, string role, bool canEdit)
          {
               var fixture = new LogFixture();
               var fight = await AddSharedAsync(fixture, "plan");

               var result = await Controller(fixture, signedInAs).Fight(fight.ToString("N"));

               var data = Assert.IsType<FightData>(Assert.IsType<JsonResult>(result).Value);
               Assert.Equal("{}", data.Data);
               Assert.True(data.EditorsOnly);
               Assert.Equal(role, data.Role);
               Assert.Equal(canEdit, data.CanEdit);
          }

          [Fact]
          public async Task A_fight_never_set_to_Only_editors_is_changed_by_anyone()
          {
               var fixture = new LogFixture();
               var fight = await AddFightAsync(fixture, "Alice", isDraft: false);

               var result = await Controller(fixture, null).Fight(fight.ToString("N"));

               var data = Assert.IsType<FightData>(Assert.IsType<JsonResult>(result).Value);
               Assert.False(data.EditorsOnly);
               Assert.True(data.CanEdit);
               Assert.Equal("none", data.Role);
          }

          [Fact]
          public async Task A_new_or_saved_fight_is_answered_without_who_may_change_it()
          {
               var fixture = new LogFixture();

               var made = Assert.IsType<JsonResult>(await Controller(fixture, "Alice").NewFight("ffxiv"));
               var saved = Assert.IsType<JsonResult>(await Controller(fixture, "Alice")
                    .SaveFight(new FightData { Name = "plan", Data = "{}", Game = "ffxiv" }));

               foreach (var json in new[] { JsonConvert.SerializeObject(made.Value), JsonConvert.SerializeObject(saved.Value) })
               {
                    Assert.DoesNotContain("editorsOnly", json);
                    Assert.DoesNotContain("canEdit", json);
                    Assert.DoesNotContain("role", json);
               }
          }

          [Fact]
          public async Task The_list_has_the_saved_plans_of_others_the_user_is_an_editor_of()
          {
               var fixture = new LogFixture();
               var own = await AddFightAsync(fixture, "Bob", isDraft: false);
               var shared = await AddSharedAsync(fixture, "shared");
               // being an editor counts while anyone may change the plan, too; a legacy plan counts as saved
               var open = await AddSharedAsync(fixture, "open", isDraft: null, editorsOnly: null, game: "ffxiv:savage");
               await AddSharedAsync(fixture, "draft", isDraft: true);
               await AddSharedAsync(fixture, "of another game", game: "other");
               await AddSharedAsync(fixture, "shared with Carol", editor: "Carol");

               var result = Assert.IsType<JsonResult>(await Controller(fixture, "Bob").Fights("ffxiv"));

               var listed = (FightSearchResult[])result.Value;
               Assert.Equal(new[] { own, shared, open }.Select(it => it.ToString("N")).OrderBy(it => it),
                    listed.Select(it => it.Id).OrderBy(it => it));
               Assert.Null(listed.Single(it => it.Id == own.ToString("N")).Owner);
               var row = listed.Single(it => it.Id == shared.ToString("N"));
               Assert.Equal("Alice", row.Owner);
               Assert.Equal("shared", row.Name);
               Assert.False(row.IsDraft);
               Assert.NotNull(row.DateModified);
               Assert.NotNull(row.DateCreated);
          }

          [Fact]
          public async Task Removing_a_fight_removes_its_editors_and_invites_and_no_others()
          {
               var fixture = new LogFixture();
               var fight = await AddSharedAsync(fixture, "removed");
               var kept = await AddSharedAsync(fixture, "kept");
               using (var context = fixture.NewContext())
               {
                    context.Users.AddRange(new UserEntity { Name = "Alice" }, new UserEntity { Name = "Bob" });
                    await context.SaveChangesAsync();
               }

               // an editor does not remove the plan, nor its editors
               await Controller(fixture, "Bob").RemoveFights(new[] { fight.ToString("N") });
               using (var context = fixture.NewContext())
                    Assert.Equal(2, context.PlanEditors.Count());
               var result = await Controller(fixture, "Alice").RemoveFights(new[] { fight.ToString("N") });

               Assert.IsType<OkResult>(result);
               using var after = fixture.NewContext();
               Assert.Equal(kept, after.Fights.Single().Identifier);
               Assert.Equal(kept, after.PlanEditors.Single().Fight);
               Assert.Equal(kept, after.PlanInvites.Single().Fight);
          }
     }
}
