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
using Xunit;

namespace FightTimeLine.Tests
{
     public class DataControllerBossesTests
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

          private static BossData Template(string id = "", string userName = null, string data = "{}",
               bool isPrivate = false)
          {
               return new BossData
               {
                    Id = id,
                    Name = "Template",
                    UserName = userName,
                    Data = data,
                    IsPrivate = isPrivate,
                    Reference = 93,
                    Game = "ffxiv"
               };
          }

          private static BossEntity Stored(LogFixture fixture)
          {
               using var context = fixture.NewContext();
               return context.Bosses.Single();
          }

          private static async Task<string> SaveAsync(LogFixture fixture, string signedInAs, BossData template)
          {
               var result = await Controller(fixture, signedInAs).SaveBoss(template);
               return Assert.IsType<BossData>(Assert.IsType<JsonResult>(result).Value).Id;
          }

          [Fact]
          public async Task A_new_template_belongs_to_who_saves_it()
          {
               var fixture = new LogFixture();

               var result = await Controller(fixture, "Alice").SaveBoss(Template());

               var saved = Assert.IsType<BossData>(Assert.IsType<JsonResult>(result).Value);
               Assert.Equal("Alice", saved.UserName);
               Assert.Equal("Alice", Stored(fixture).UserName);
               Assert.Equal(93, Stored(fixture).Reference);
          }

          // The page sends the user name of the template a plan was loaded from. It used to become
          // the author of the new template: anyone could save a template under the name of another user.
          [Fact]
          public async Task A_new_template_does_not_take_its_author_from_the_request()
          {
               var fixture = new LogFixture();

               await SaveAsync(fixture, "Alice", Template(userName: "Bob"));

               Assert.Equal("Alice", Stored(fixture).UserName);
          }

          [Fact]
          public async Task Its_author_saves_over_a_template()
          {
               var fixture = new LogFixture();
               var id = await SaveAsync(fixture, "Alice", Template());

               await SaveAsync(fixture, "Alice", Template(id, data: "{\"attacks\":[]}"));

               Assert.Equal("{\"attacks\":[]}", Stored(fixture).Data);
               Assert.Equal("Alice", Stored(fixture).UserName);
          }

          [Fact]
          public async Task Nobody_else_saves_over_a_template()
          {
               var fixture = new LogFixture();
               var id = await SaveAsync(fixture, "Alice", Template());

               var result = await Controller(fixture, "Bob").SaveBoss(Template(id, userName: "Alice", data: "changed"));

               // 403, not 401: a 401 signs the page out, and Bob's token is good
               Assert.IsType<ForbidResult>(result);
               Assert.Equal("{}", Stored(fixture).Data);
          }

          [Fact]
          public async Task A_visitor_does_not_save_a_template()
          {
               var fixture = new LogFixture();

               var result = await Controller(fixture, null).SaveBoss(Template(userName: "Alice"));

               Assert.IsType<UnauthorizedResult>(result);
               using var context = fixture.NewContext();
               Assert.Empty(context.Bosses);
          }

          [Fact]
          public async Task Its_author_opens_a_private_template()
          {
               var fixture = new LogFixture();
               var id = await SaveAsync(fixture, "Alice", Template(isPrivate: true));

               var result = await Controller(fixture, "Alice").Boss(id);

               Assert.IsType<BossData>(Assert.IsType<JsonResult>(result).Value);
          }

          [Fact]
          public async Task Another_user_does_not_open_a_private_template()
          {
               var fixture = new LogFixture();
               var id = await SaveAsync(fixture, "Alice", Template(isPrivate: true));

               var result = await Controller(fixture, "Bob").Boss(id);

               // 403, not 401: a 401 signs the page out, and Bob's token is good
               Assert.IsType<ForbidResult>(result);
          }

          [Fact]
          public async Task A_visitor_is_asked_to_sign_in_for_a_private_template()
          {
               var fixture = new LogFixture();
               var id = await SaveAsync(fixture, "Alice", Template(isPrivate: true));

               var result = await Controller(fixture, null).Boss(id);

               Assert.IsType<UnauthorizedResult>(result);
          }

          [Fact]
          public async Task The_list_of_an_encounter_names_the_author_and_who_may_delete()
          {
               var fixture = new LogFixture();
               await SaveAsync(fixture, "Alice", Template());

               var forAlice = (await Controller(fixture, "Alice").Bosses(93, null, false, "ffxiv")).Single();
               var forBob = (await Controller(fixture, "Bob").Bosses(93, null, false, "ffxiv")).Single();
               var forVisitor = (await Controller(fixture, null).Bosses(93, null, false, "ffxiv")).Single();

               Assert.Equal("Alice", forAlice.Owner);
               Assert.True(forAlice.CanRemove);
               Assert.Equal("Alice", forBob.Owner);
               Assert.False(forBob.CanRemove);
               Assert.False(forVisitor.CanRemove);
               Assert.Empty(await Controller(fixture, "Alice").Bosses(94, null, false, "ffxiv"));
          }
     }
}
