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
using Microsoft.Extensions.Logging.Abstractions;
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
               return new DataController(context, fixture.NewLog(context), NullLogger<DataController>.Instance)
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
     }
}
