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

          private static async Task<Guid> AddFightAsync(LogFixture fixture, string userName)
          {
               var fight = Guid.NewGuid();
               using var context = fixture.NewContext();
               context.Fights.Add(new FightEntity { Identifier = fight, Name = "fight", UserName = userName, Data = "{}" });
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
