using System;
using System.Linq;
using System.Threading.Tasks;
using FightTimeLine.Hubs;
using Xunit;

namespace FightTimeLine.Tests
{
     public class InMemoryHubUsersStorageTests
     {
          private static UserContainer User(Guid fight, string connection, string origin = null)
          {
               return new UserContainer { Fight = fight, Id = connection, Name = "name of " + connection, Origin = origin };
          }

          [Fact]
          public async Task Users_are_listed_by_fight()
          {
               var storage = new InMemoryHubUsersStorage();
               var fight = Guid.NewGuid();
               var other = Guid.NewGuid();

               await storage.AddUserAsync(User(fight, "c1"));
               await storage.AddUserAsync(User(fight, "c2"));
               await storage.AddUserAsync(User(other, "c3"));

               Assert.Equal(new[] { "c1", "c2" }, (await storage.GetUsersForFightAsync(fight)).Select(it => it.Id));
               Assert.Equal(new[] { "c3" }, (await storage.GetUsersForFightAsync(other)).Select(it => it.Id));
               Assert.Empty(await storage.GetUsersForFightAsync(Guid.NewGuid()));
          }

          [Fact]
          public async Task Removing_a_connection_gives_what_it_was()
          {
               var storage = new InMemoryHubUsersStorage();
               var fight = Guid.NewGuid();
               await storage.AddUserAsync(User(fight, "c1"));

               var removed = await storage.RemoveUserAsync("c1");

               Assert.Equal(fight, removed.Fight);
               Assert.Empty(await storage.GetUsersForFightAsync(fight));
               Assert.Null(await storage.RemoveUserAsync("c1"));
               Assert.Null(await storage.RemoveUserAsync("never there"));
               Assert.Null(await storage.RemoveUserAsync(null));
          }

          [Fact]
          public async Task A_client_that_reconnects_replaces_its_earlier_connection()
          {
               var storage = new InMemoryHubUsersStorage();
               var fight = Guid.NewGuid();
               await storage.AddUserAsync(User(fight, "c1", "session"));
               await storage.AddUserAsync(User(fight, "c2", "other session"));

               var replaced = await storage.AddUserAsync(User(fight, "c3", "session"));

               Assert.Equal("c1", replaced.Id);
               Assert.Equal(new[] { "c2", "c3" }, (await storage.GetUsersForFightAsync(fight)).Select(it => it.Id));
               // the earlier connection is closed later: there is nothing left to tell about it
               Assert.Null(await storage.RemoveUserAsync("c1"));
          }

          [Fact]
          public async Task Clients_that_tell_no_session_are_each_a_user()
          {
               var storage = new InMemoryHubUsersStorage();
               var fight = Guid.NewGuid();

               Assert.Null(await storage.AddUserAsync(User(fight, "c1")));
               Assert.Null(await storage.AddUserAsync(User(fight, "c2")));

               Assert.Equal(2, (await storage.GetUsersForFightAsync(fight)).Count);
          }

          [Fact]
          public async Task The_same_session_in_two_fights_is_two_users()
          {
               var storage = new InMemoryHubUsersStorage();
               var fight = Guid.NewGuid();
               var other = Guid.NewGuid();

               await storage.AddUserAsync(User(fight, "c1", "session"));
               var replaced = await storage.AddUserAsync(User(other, "c2", "session"));

               Assert.Null(replaced);
               Assert.Single(await storage.GetUsersForFightAsync(fight));
               Assert.Single(await storage.GetUsersForFightAsync(other));
          }

          [Fact]
          public async Task A_connection_follows_one_fight()
          {
               var storage = new InMemoryHubUsersStorage();
               var fight = Guid.NewGuid();
               var other = Guid.NewGuid();

               await storage.AddUserAsync(User(fight, "c1", "session"));
               await storage.AddUserAsync(User(other, "c1", "session"));

               Assert.Empty(await storage.GetUsersForFightAsync(fight));
               Assert.Equal(new[] { "c1" }, (await storage.GetUsersForFightAsync(other)).Select(it => it.Id));
          }
     }
}
