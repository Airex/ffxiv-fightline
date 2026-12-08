using System;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using FightTimeLine.DataLayer;
using FightTimeLine.Hubs;
using Xunit;

namespace FightTimeLine.Tests
{
     public class FightCommandLogTests
     {
          [Fact]
          public async Task Commands_are_stored_in_the_order_of_the_batch()
          {
               var fixture = new LogFixture();
               var fight = Guid.NewGuid();

               var result = await fixture.AppendAsync(fight, "a", 1, "one", "two", "three");

               Assert.Equal(new[] { "one", "two", "three" }, fixture.Stored(fight));
               Assert.Equal(3, result.Ids.Length);
               Assert.True(result.Ids[0] < result.Ids[1] && result.Ids[1] < result.Ids[2]);
          }

          [Fact]
          public async Task A_batch_tells_the_command_it_follows()
          {
               var fixture = new LogFixture();
               var fight = Guid.NewGuid();
               var other = Guid.NewGuid();

               var first = await fixture.AppendAsync(fight, "a", 1, "one");
               await fixture.AppendAsync(other, "x", 1, "of another fight");
               var second = await fixture.AppendAsync(fight, "b", 1, "two", "three");

               // nothing of the fight was stored before by this process: it is not known
               Assert.Null(first.Prev);
               // the last one of the fight, not the last one stored
               Assert.Equal(first.Ids[0], second.Prev);
          }

          [Fact]
          public async Task Clients_that_follow_the_fight_get_the_commands()
          {
               var fixture = new LogFixture();
               var fight = Guid.NewGuid();
               var other = Guid.NewGuid();

               await fixture.AppendAsync(fight, "a", 1, "one");
               var second = await fixture.AppendAsync(fight, "a", 2, "two", "three");
               await fixture.AppendAsync(other, "x", 1, "of another fight");

               var messages = fixture.Hub.Commands(fight).ToArray();
               Assert.Equal(2, messages.Length);
               Assert.Equal(second.Prev, messages[1].Prev);
               Assert.Equal("a", messages[1].Origin);
               Assert.Equal("connection-a", messages[1].User);
               Assert.Equal(second.Ids, messages[1].Items.Select(it => it.Id));
               Assert.Equal(new[] { "two", "three" }, messages[1].Items.Select(it => it.Data));
               Assert.Single(fixture.Hub.Commands(other));
          }

          [Fact]
          public async Task A_large_command_is_announced_without_its_content()
          {
               var fixture = new LogFixture();
               var fight = Guid.NewGuid();
               var large = new string('x', FightCommandLog.MaxPushedLength + 1);

               await fixture.AppendAsync(fight, "a", 1, "small", large);

               var message = fixture.Hub.Commands(fight).Single();
               Assert.Equal("small", message.Items[0].Data);
               Assert.Null(message.Items[1].Data);
               Assert.Equal(new[] { "small", large }, fixture.Stored(fight));
          }

          [Fact]
          public async Task A_batch_sent_again_is_not_stored_again()
          {
               var fixture = new LogFixture();
               var fight = Guid.NewGuid();

               var first = await fixture.AppendAsync(fight, "a", 1, "one", "two");
               var again = await fixture.AppendAsync(fight, "a", 1, "one", "two");

               Assert.Equal(first.Ids, again.Ids);
               Assert.Equal(first.Prev, again.Prev);
               Assert.Equal(new[] { "one", "two" }, fixture.Stored(fight));
               Assert.Single(fixture.Hub.Commands(fight));
          }

          [Fact]
          public async Task A_batch_sent_again_after_a_restart_is_not_stored_again()
          {
               var fixture = new LogFixture();
               var fight = Guid.NewGuid();
               await fixture.AppendAsync(fight, "x", 1, "zero");
               var first = await fixture.AppendAsync(fight, "a", 1, "one", "two");

               fixture.Restart();
               var again = await fixture.AppendAsync(fight, "a", 1, "one", "two");

               Assert.Equal(first.Ids, again.Ids);
               Assert.Equal(first.Prev, again.Prev);
               Assert.Equal(1, again.First);
               Assert.Equal(new[] { "zero", "one", "two" }, fixture.Stored(fight));
               // the clients were told the first time
               Assert.Equal(2, fixture.Hub.Commands(fight).Count());
          }

          [Fact]
          public async Task A_batch_sent_again_after_many_other_sessions_is_not_stored_again()
          {
               var fixture = new LogFixture();
               var fight = Guid.NewGuid();
               var first = await fixture.AppendAsync(fight, "a", 1, "one");
               for (var i = 0; i < 100; i++)
               {
                    await fixture.AppendAsync(fight, "other" + i, 1, "other");
               }

               var again = await fixture.AppendAsync(fight, "a", 1, "one");

               Assert.Equal(first.Ids, again.Ids);
               Assert.Equal(101, fixture.Stored(fight).Length);
          }

          [Fact]
          public async Task Commands_are_stored_with_their_session_and_number()
          {
               var fixture = new LogFixture();
               var fight = Guid.NewGuid();

               await fixture.AppendAsync(fight, "a", 4, "four", "five");
               await fixture.AppendAsync(fight, null, 0, "no session");

               using var context = fixture.NewContext();
               var stored = context.Commands.Where(it => it.Fight == fight).OrderBy(it => it.Id)
                    .Select(it => new { it.Origin, it.Number }).ToArray();
               Assert.Equal(new[] { "a", "a", null }, stored.Select(it => it.Origin));
               Assert.Equal(new int?[] { 4, 5, null }, stored.Select(it => it.Number));
          }

          [Fact]
          public async Task A_batch_that_is_partly_stored_is_refused()
          {
               var fixture = new LogFixture();
               var fight = Guid.NewGuid();
               await fixture.AppendAsync(fight, "a", 1, "one");
               fixture.Restart();

               await Assert.ThrowsAsync<CommandsConflictException>(() => fixture.AppendAsync(fight, "a", 1, "one", "two"));

               Assert.Equal(new[] { "one" }, fixture.Stored(fight));
          }

          [Fact]
          public async Task The_next_batch_of_a_session_is_stored()
          {
               var fixture = new LogFixture();
               var fight = Guid.NewGuid();

               await fixture.AppendAsync(fight, "a", 1, "one");
               await fixture.AppendAsync(fight, "a", 2, "two");
               // the same numbers from another session are other commands
               await fixture.AppendAsync(fight, "b", 1, "three");

               Assert.Equal(new[] { "one", "two", "three" }, fixture.Stored(fight));
          }

          [Fact]
          public async Task Commands_without_a_session_are_always_stored()
          {
               var fixture = new LogFixture();
               var fight = Guid.NewGuid();

               await fixture.AppendAsync(fight, null, 0, "one");
               await fixture.AppendAsync(fight, null, 0, "one");

               Assert.Equal(new[] { "one", "one" }, fixture.Stored(fight));
          }

          [Fact]
          public async Task Requests_for_one_fight_get_ids_in_the_order_the_clients_are_told()
          {
               var fixture = new LogFixture();
               var fight = Guid.NewGuid();

               var tasks = Enumerable.Range(0, 20)
                    .Select(index => Task.Run(() => fixture.AppendAsync(fight, "s" + index, 1, "a" + index, "b" + index)))
                    .ToArray();
               await Task.WhenAll(tasks);

               var messages = fixture.Hub.Commands(fight).ToArray();
               var announced = messages.SelectMany(it => it.Items.Select(item => item.Id)).ToArray();
               Assert.Equal(40, announced.Length);
               Assert.Equal(announced.OrderBy(it => it), announced);
               // every batch follows the one announced before it
               for (var i = 1; i < messages.Length; i++)
               {
                    Assert.Equal(messages[i - 1].Items.Last().Id, messages[i].Prev);
               }
          }

          [Fact]
          public async Task Clients_that_load_each_command_are_told_its_id()
          {
               var fixture = new LogFixture();
               var fight = Guid.NewGuid();
               await fixture.Users.AddUserAsync(new UserContainer { Fight = fight, Id = "old1", Legacy = true });
               await fixture.Users.AddUserAsync(new UserContainer { Fight = fight, Id = "new1", Origin = "n" });
               await fixture.Users.AddUserAsync(new UserContainer { Fight = Guid.NewGuid(), Id = "old2", Legacy = true });

               var result = await fixture.AppendAsync(fight, "a", 1, "one", "two");

               var notices = fixture.Hub.Sent.Where(it => it.Method == FightHub.LegacyCommandEvent).ToArray();
               Assert.Equal(2, notices.Length);
               Assert.All(notices, it => Assert.Equal("clients:old1", it.Target));
               Assert.Equal(result.Ids.Select(it => it.ToString()), notices.Select(it => ((CommandNotice)it.Argument).Id));
               Assert.All(notices, it => Assert.Equal("connection-a", ((CommandNotice)it.Argument).UserId));
          }

          [Fact]
          public async Task A_client_that_loads_each_command_tells_the_others_itself()
          {
               var fixture = new LogFixture();
               var fight = Guid.NewGuid();
               await fixture.Users.AddUserAsync(new UserContainer { Fight = fight, Id = "old1", Legacy = true });

               // it stores without a session and then tells the id through the hub
               await fixture.AppendAsync(fight, null, 0, "one");

               Assert.DoesNotContain(fixture.Hub.Sent, it => it.Method == FightHub.LegacyCommandEvent);
               Assert.Single(fixture.Hub.Commands(fight));
          }

          [Fact]
          public async Task Commands_are_stored_when_the_clients_cannot_be_told()
          {
               var fixture = new LogFixture();
               fixture.Hub.Fail = true;
               var fight = Guid.NewGuid();

               var result = await fixture.AppendAsync(fight, "a", 1, "one");

               Assert.Single(result.Ids);
               Assert.Equal(new[] { "one" }, fixture.Stored(fight));
          }

          [Fact]
          public async Task Reading_gives_the_commands_of_the_fight_after_an_id()
          {
               var fixture = new LogFixture();
               var fight = Guid.NewGuid();
               var other = Guid.NewGuid();
               var first = await fixture.AppendAsync(fight, "a", 1, "one", "two");
               await fixture.AppendAsync(other, "x", 1, "of another fight");
               var second = await fixture.AppendAsync(fight, "a", 3, "three");
               var last = await fixture.AppendAsync(other, "x", 2, "the last one stored");

               var page = await fixture.NewLog().ReadAsync(fight, first.Ids[0], null, CancellationToken.None);

               Assert.Equal(new[] { "two", "three" }, page.Items.Select(it => it.Data));
               Assert.Equal(new[] { first.Ids[1], second.Ids[0] }, page.Items.Select(it => it.Id));
               // up to the last command of all fights: nothing of this fight is below it and not in the answer
               Assert.Equal(last.Ids[0], page.LastId);
          }

          [Fact]
          public async Task Reading_tells_how_far_it_read_when_there_is_nothing_new()
          {
               var fixture = new LogFixture();
               var fight = Guid.NewGuid();
               var stored = await fixture.AppendAsync(fight, "a", 1, "one");

               var page = await fixture.NewLog().ReadAsync(fight, stored.Ids[0], null, CancellationToken.None);
               var empty = await new LogFixture().NewLog().ReadAsync(fight, 0, null, CancellationToken.None);

               Assert.Empty(page.Items);
               Assert.Equal(stored.Ids[0], page.LastId);
               Assert.Empty(empty.Items);
               Assert.Equal(0, empty.LastId);
          }

          [Fact]
          public async Task Reading_gives_the_commands_stored_after_a_time()
          {
               var fixture = new LogFixture();
               var fight = Guid.NewGuid();
               using (var context = fixture.NewContext())
               {
                    context.Commands.Add(new CommandEntity { Fight = fight, Body = "old", DateCreated = DateTimeOffset.UtcNow.AddHours(-2) });
                    context.Commands.Add(new CommandEntity { Fight = fight, Body = "new", DateCreated = DateTimeOffset.UtcNow });
                    await context.SaveChangesAsync();
               }

               var page = await fixture.NewLog().ReadAsync(fight, null, DateTimeOffset.UtcNow.AddHours(-1), CancellationToken.None);

               Assert.Equal(new[] { "new" }, page.Items.Select(it => it.Data));
          }

          [Fact]
          public async Task After_reading_a_fight_the_next_batch_tells_what_it_follows()
          {
               var fixture = new LogFixture();
               var fight = Guid.NewGuid();
               int stored;
               using (var context = fixture.NewContext())
               {
                    // stored before this process started
                    var entity = new CommandEntity { Fight = fight, Body = "earlier", DateCreated = DateTimeOffset.UtcNow };
                    context.Commands.Add(entity);
                    await context.SaveChangesAsync();
                    stored = entity.Id;
               }

               await fixture.NewLog().ReadAsync(fight, 0, null, CancellationToken.None);
               var result = await fixture.AppendAsync(fight, "a", 1, "one");

               Assert.Equal(stored, result.Prev);
          }

          [Fact]
          public async Task A_fight_is_looked_up_once()
          {
               var fixture = new LogFixture();
               var fight = await fixture.AddFightAsync();

               Assert.True(await fixture.NewLog().FightExistsAsync(fight, CancellationToken.None));
               Assert.False(await fixture.NewLog().FightExistsAsync(Guid.NewGuid(), CancellationToken.None));

               using (var context = fixture.NewContext())
               {
                    context.Fights.RemoveRange(context.Fights);
                    await context.SaveChangesAsync();
               }
               // those who work on it go on working
               Assert.True(await fixture.NewLog().FightExistsAsync(fight, CancellationToken.None));
          }
     }
}
