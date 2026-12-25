using System;
using System.IdentityModel.Tokens.Jwt;
using System.Linq;
using System.Security.Claims;
using System.Threading;
using System.Threading.Tasks;
using FightTimeLine.Auth;
using FightTimeLine.Controllers;
using FightTimeLine.DataLayer;
using FightTimeLine.DataModels;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Infrastructure;
using Microsoft.Extensions.Logging.Abstractions;
using Xunit;

namespace FightTimeLine.Tests
{
     public class DataControllerCommandsTests
     {
          private static DataController Controller(LogFixture fixture, string signedInAs = null)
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

          /// <summary>Alice's saved plan, set to Only editors, with Bob as an editor.</summary>
          private static async Task<Guid> AddEditorsOnlyFightAsync(LogFixture fixture)
          {
               var fight = Guid.NewGuid();
               using var context = fixture.NewContext();
               context.Fights.Add(new FightEntity
               {
                    Identifier = fight, Name = "plan", UserName = "Alice", Data = "{}", Game = "ffxiv", IsDraft = false,
                    EditorsOnly = true
               });
               context.PlanEditors.Add(new PlanEditorEntity { Fight = fight, UserName = "Bob", AddedDate = DateTimeOffset.UtcNow });
               await context.SaveChangesAsync();
               return fight;
          }

          /// <summary>Sends a command the way of now, or the way of clients from before AddCommands.</summary>
          private static Task<IActionResult> SendAsync(LogFixture fixture, bool legacy, Guid fight, string command,
               string signedInAs)
          {
               var controller = Controller(fixture, signedInAs);
               if (legacy)
                    return controller.AddCommand(new AddCommandData { Fight = fight.ToString("N"), Data = command }, CancellationToken.None);
               var batch = Batch(fight, command);
               batch.Origin = "session of " + signedInAs;
               return controller.AddCommands(batch, CancellationToken.None);
          }

          private static AddCommandsData Batch(Guid fight, params string[] commands)
          {
               return new AddCommandsData
               {
                    Fight = fight.ToString("N"),
                    Origin = "session",
                    First = 1,
                    Connection = "connection",
                    Commands = commands
               };
          }

          [Fact]
          public async Task Commands_of_a_fight_are_stored()
          {
               var fixture = new LogFixture();
               var fight = await fixture.AddFightAsync();

               var result = await Controller(fixture).AddCommands(Batch(fight, "one", "two"), CancellationToken.None);

               var receipt = Assert.IsType<CommandsReceipt>(Assert.IsType<JsonResult>(result).Value);
               Assert.Equal(2, receipt.Ids.Length);
               Assert.Equal(new[] { "one", "two" }, fixture.Stored(fight));
          }

          [Fact]
          public async Task The_id_of_a_fight_is_taken_in_any_form()
          {
               var fixture = new LogFixture();
               var fight = await fixture.AddFightAsync();
               var batch = Batch(fight, "one");
               batch.Fight = fight.ToString("D").ToUpperInvariant();

               var result = await Controller(fixture).AddCommands(batch, CancellationToken.None);

               Assert.IsType<JsonResult>(result);
               Assert.Equal(new[] { "one" }, fixture.Stored(fight));
               // and the clients are told in the one group of the fight
               Assert.Single(fixture.Hub.Commands(fight));
          }

          [Fact]
          public async Task Commands_of_an_unknown_fight_are_refused()
          {
               var fixture = new LogFixture();
               var fight = Guid.NewGuid();

               var result = await Controller(fixture).AddCommands(Batch(fight, "one"), CancellationToken.None);

               Assert.IsType<NotFoundResult>(result);
               Assert.Empty(fixture.Stored(fight));
          }

          [Theory]
          [InlineData("no fight")]
          [InlineData("no commands")]
          [InlineData("empty command")]
          [InlineData("too many")]
          [InlineData("long session")]
          public async Task A_batch_that_is_not_complete_is_refused(string what)
          {
               var fixture = new LogFixture();
               var fight = await fixture.AddFightAsync();
               var batch = Batch(fight, "one");
               switch (what)
               {
                    case "no fight":
                         batch.Fight = "not a fight";
                         break;
                    case "no commands":
                         batch.Commands = Array.Empty<string>();
                         break;
                    case "empty command":
                         batch.Commands = new[] { "one", " " };
                         break;
                    case "too many":
                         batch.Commands = Enumerable.Repeat("one", 201).ToArray();
                         break;
                    case "long session":
                         batch.Origin = new string('s', 65);
                         break;
               }

               var result = await Controller(fixture).AddCommands(batch, CancellationToken.None);

               Assert.IsType<BadRequestObjectResult>(result);
               Assert.Empty(fixture.Stored(fight));
          }

          [Fact]
          public async Task A_batch_that_does_not_match_what_is_stored_is_refused()
          {
               var fixture = new LogFixture();
               var fight = await fixture.AddFightAsync();
               await Controller(fixture).AddCommands(Batch(fight, "one"), CancellationToken.None);
               fixture.Restart();

               var result = await Controller(fixture).AddCommands(Batch(fight, "one", "two"), CancellationToken.None);

               Assert.Equal(StatusCodes.Status409Conflict, Assert.IsAssignableFrom<IStatusCodeActionResult>(result).StatusCode);
               Assert.Equal(new[] { "one" }, fixture.Stored(fight));
          }

          [Fact]
          public async Task Nothing_is_refused_without_a_request()
          {
               var result = await Controller(new LogFixture()).AddCommands(null, CancellationToken.None);

               Assert.IsType<BadRequestObjectResult>(result);
          }

          // ---------------------------------------------------------------- a plan set to Only editors

          [Theory]
          [InlineData(false)]
          [InlineData(true)]
          public async Task A_view_only_plan_takes_no_commands_from_others(bool legacy)
          {
               var fixture = new LogFixture();
               var fight = await AddEditorsOnlyFightAsync(fixture);

               var byNobody = await SendAsync(fixture, legacy, fight, "one", null);
               var byCarol = await SendAsync(fixture, legacy, fight, "two", "Carol");

               Assert.IsType<UnauthorizedResult>(byNobody);
               // 403, not 401: a 401 signs the page out, and Carol's token is good
               Assert.IsType<ForbidResult>(byCarol);
               Assert.Empty(fixture.Stored(fight));
               Assert.Empty(fixture.Hub.Sent);
          }

          [Theory]
          [InlineData(false)]
          [InlineData(true)]
          public async Task Its_owner_and_editors_change_a_plan_set_to_Only_editors(bool legacy)
          {
               var fixture = new LogFixture();
               var fight = await AddEditorsOnlyFightAsync(fixture);

               var byAlice = await SendAsync(fixture, legacy, fight, "alice's", "Alice");
               var byBob = await SendAsync(fixture, legacy, fight, "bob's", "Bob");

               Assert.IsType<JsonResult>(byAlice);
               Assert.IsType<JsonResult>(byBob);
               Assert.Equal(new[] { "alice's", "bob's" }, fixture.Stored(fight));
               Assert.Equal(2, fixture.Hub.Commands(fight).Count());
          }

          [Theory]
          [InlineData(false)]
          [InlineData(true)]
          public async Task A_removed_editor_is_refused_from_then_on(bool legacy)
          {
               var fixture = new LogFixture();
               var fight = await AddEditorsOnlyFightAsync(fixture);
               await SendAsync(fixture, legacy, fight, "before", "Bob");
               using (var context = fixture.NewContext())
               {
                    context.PlanEditors.RemoveRange(context.PlanEditors.ToArray());
                    await context.SaveChangesAsync();
               }

               var after = await SendAsync(fixture, legacy, fight, "after", "Bob");

               Assert.IsType<ForbidResult>(after);
               Assert.Equal(new[] { "before" }, fixture.Stored(fight));
          }

          [Theory]
          [InlineData(false, null)]
          [InlineData(false, false)]
          [InlineData(true, null)]
          [InlineData(true, false)]
          public async Task A_saved_plan_anyone_may_change_takes_commands_from_everyone(bool legacy, bool? editorsOnly)
          {
               var fixture = new LogFixture();
               var fight = Guid.NewGuid();
               using (var context = fixture.NewContext())
               {
                    context.Fights.Add(new FightEntity
                    {
                         Identifier = fight, Name = "plan", UserName = "Alice", Data = "{}", IsDraft = false, EditorsOnly = editorsOnly
                    });
                    await context.SaveChangesAsync();
               }

               await SendAsync(fixture, legacy, fight, "nobody's", null);
               await SendAsync(fixture, legacy, fight, "carol's", "Carol");

               Assert.Equal(new[] { "nobody's", "carol's" }, fixture.Stored(fight));
          }

          [Fact]
          public async Task A_client_that_stores_one_at_a_time_may_still_store_for_a_fight_that_is_not_there()
          {
               var fixture = new LogFixture();
               var fight = Guid.NewGuid();

               var result = await SendAsync(fixture, true, fight, "one", null);

               Assert.IsType<JsonResult>(result);
               Assert.Equal(new[] { "one" }, fixture.Stored(fight));
          }

          [Fact]
          public async Task Commands_are_read_after_an_id()
          {
               var fixture = new LogFixture();
               var fight = await fixture.AddFightAsync();
               var stored = await fixture.AppendAsync(fight, "a", 1, "one", "two");

               var result = await Controller(fixture).Commands(fight.ToString("N"), stored.Ids[0], null, CancellationToken.None);

               var page = Assert.IsType<CommandsPage>(Assert.IsType<JsonResult>(result).Value);
               Assert.Equal(new[] { "two" }, page.Items.Select(it => it.Data));
               Assert.Equal(stored.Ids[1], page.LastId);
          }

          [Fact]
          public async Task Reading_commands_needs_a_position()
          {
               var fixture = new LogFixture();
               var fight = await fixture.AddFightAsync();
               var controller = Controller(fixture);

               Assert.IsType<BadRequestObjectResult>(await controller.Commands(fight.ToString("N"), null, null, CancellationToken.None));
               Assert.IsType<BadRequestObjectResult>(await controller.Commands("not a fight", 0, null, CancellationToken.None));
               Assert.IsType<BadRequestObjectResult>(await controller.Commands(fight.ToString("N"), null, long.MaxValue, CancellationToken.None));
          }

          [Fact]
          public async Task A_command_of_a_client_that_stores_one_at_a_time_reaches_the_others()
          {
               var fixture = new LogFixture();
               var fight = await fixture.AddFightAsync();

               var result = await Controller(fixture).AddCommand(
                    new AddCommandData { Fight = fight.ToString("N"), Data = "one" }, CancellationToken.None);

               Assert.IsType<JsonResult>(result);
               Assert.Equal(new[] { "one" }, fixture.Stored(fight));
               Assert.Equal("one", fixture.Hub.Commands(fight).Single().Items.Single().Data);
          }

          [Fact]
          public async Task A_command_is_given_by_its_id_only_shortly_after_it_was_stored()
          {
               var fixture = new LogFixture();
               var fight = Guid.NewGuid();
               int fresh, old;
               using (var context = fixture.NewContext())
               {
                    var freshEntity = new CommandEntity { Fight = fight, Body = "fresh", DateCreated = DateTimeOffset.UtcNow };
                    var oldEntity = new CommandEntity { Fight = fight, Body = "old", DateCreated = DateTimeOffset.UtcNow.AddHours(-1) };
                    context.Commands.AddRange(freshEntity, oldEntity);
                    await context.SaveChangesAsync();
                    fresh = freshEntity.Id;
                    old = oldEntity.Id;
               }
               var controller = Controller(fixture);

               Assert.Equal("fresh", Assert.IsType<OkObjectResult>(await controller.GetCommand(fresh.ToString())).Value);
               Assert.IsType<NotFoundResult>(await controller.GetCommand(old.ToString()));
               Assert.IsType<NotFoundResult>(await controller.GetCommand("123456"));
               Assert.IsType<BadRequestObjectResult>(await controller.GetCommand("not an id"));
          }

          [Fact]
          public async Task Commands_after_a_save_are_listed_in_the_order_they_were_stored()
          {
               var fixture = new LogFixture();
               var fight = Guid.NewGuid();
               var now = DateTimeOffset.UtcNow;
               using (var context = fixture.NewContext())
               {
                    // two with the same time, stored one after the other
                    context.Commands.Add(new CommandEntity { Fight = fight, Body = "first", DateCreated = now, UserName = "u" });
                    await context.SaveChangesAsync();
                    context.Commands.Add(new CommandEntity { Fight = fight, Body = "second", DateCreated = now, UserName = "u" });
                    await context.SaveChangesAsync();
               }

               var result = await Controller(fixture).LoadCommands(fight.ToString("N"), now.AddMinutes(-1).ToUnixTimeMilliseconds());

               var commands = Assert.IsType<CommandData[]>(Assert.IsType<JsonResult>(result).Value);
               Assert.Equal(new[] { "first", "second" }, commands.Select(it => it.Data));
               Assert.True(commands[0].Id < commands[1].Id);
          }
     }
}
