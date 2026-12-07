using System;
using System.Collections.Generic;
using System.Linq;
using System.Security.Claims;
using System.Threading;
using System.Threading.Tasks;
using FightTimeLine.Hubs;
using Microsoft.AspNetCore.Http.Features;
using Microsoft.AspNetCore.SignalR;
using Xunit;

namespace FightTimeLine.Tests
{
     public class FightHubTests
     {
          /// <summary>
          /// A hub server reduced to what FightHub uses: connections, groups, and what was sent to whom.
          /// </summary>
          private sealed class Server
          {
               public InMemoryHubUsersStorage Users { get; } = new InMemoryHubUsersStorage();
               public Dictionary<string, HashSet<string>> Groups { get; } = new Dictionary<string, HashSet<string>>();
               public List<(string To, string Method, object Argument)> Sent { get; } = new List<(string, string, object)>();
               private readonly Dictionary<string, Connection> _connections = new Dictionary<string, Connection>();

               public FightHub Hub(string connectionId)
               {
                    if (!_connections.TryGetValue(connectionId, out var connection))
                    {
                         connection = new Connection(connectionId);
                         _connections.Add(connectionId, connection);
                    }

                    return new FightHub(Users)
                    {
                         Context = connection,
                         Clients = new Clients(this, connectionId),
                         Groups = new GroupManager(this)
                    };
               }

               public IEnumerable<(string Method, User User)> UsersSentTo(string connectionId)
               {
                    return Sent.Where(it => it.To == connectionId && it.Argument is User)
                         .Select(it => (it.Method, (User)it.Argument));
               }

               private sealed class Connection : HubCallerContext
               {
                    public Connection(string connectionId)
                    {
                         ConnectionId = connectionId;
                    }

                    public override string ConnectionId { get; }
                    public override string UserIdentifier => null;
                    public override ClaimsPrincipal User => null;
                    public override IDictionary<object, object> Items { get; } = new Dictionary<object, object>();
                    public override IFeatureCollection Features { get; } = new FeatureCollection();
                    public override CancellationToken ConnectionAborted => CancellationToken.None;
                    public override void Abort()
                    {
                    }
               }

               private sealed class GroupManager : IGroupManager
               {
                    private readonly Server _server;

                    public GroupManager(Server server)
                    {
                         _server = server;
                    }

                    public Task AddToGroupAsync(string connectionId, string groupName, CancellationToken cancellationToken = default)
                    {
                         if (!_server.Groups.TryGetValue(groupName, out var members))
                              _server.Groups.Add(groupName, members = new HashSet<string>());
                         members.Add(connectionId);
                         return Task.CompletedTask;
                    }

                    public Task RemoveFromGroupAsync(string connectionId, string groupName, CancellationToken cancellationToken = default)
                    {
                         if (_server.Groups.TryGetValue(groupName, out var members))
                              members.Remove(connectionId);
                         return Task.CompletedTask;
                    }
               }

               private sealed class Clients : IHubCallerClients
               {
                    private readonly Server _server;
                    private readonly string _caller;

                    public Clients(Server server, string caller)
                    {
                         _server = server;
                         _caller = caller;
                    }

                    public IClientProxy Caller => To(new[] { _caller });
                    public IClientProxy OthersInGroup(string groupName)
                    {
                         var members = _server.Groups.TryGetValue(groupName, out var found) ? found : new HashSet<string>();
                         return To(members.Where(it => it != _caller).ToArray());
                    }

                    public IClientProxy Others => throw new NotSupportedException();
                    public IClientProxy All => throw new NotSupportedException();
                    public IClientProxy AllExcept(IReadOnlyList<string> excludedConnectionIds) => throw new NotSupportedException();
                    public IClientProxy Client(string connectionId) => throw new NotSupportedException();
                    IClientProxy IHubClients<IClientProxy>.Clients(IReadOnlyList<string> connectionIds) => throw new NotSupportedException();
                    public IClientProxy Group(string groupName) => throw new NotSupportedException();
                    public IClientProxy GroupExcept(string groupName, IReadOnlyList<string> excludedConnectionIds) => throw new NotSupportedException();
                    public IClientProxy Groups(IReadOnlyList<string> groupNames) => throw new NotSupportedException();
                    public IClientProxy User(string userId) => throw new NotSupportedException();
                    public IClientProxy Users(IReadOnlyList<string> userIds) => throw new NotSupportedException();

                    private IClientProxy To(string[] connections) => new Proxy(_server, connections);
               }

               private sealed class Proxy : IClientProxy
               {
                    private readonly Server _server;
                    private readonly string[] _connections;

                    public Proxy(Server server, string[] connections)
                    {
                         _server = server;
                         _connections = connections;
                    }

                    public Task SendCoreAsync(string method, object[] args, CancellationToken cancellationToken = default)
                    {
                         foreach (var connection in _connections)
                         {
                              _server.Sent.Add((connection, method, args.FirstOrDefault()));
                         }

                         return Task.CompletedTask;
                    }
               }
          }

          private static readonly Guid Fight = Guid.NewGuid();
          private static readonly string FightId = Fight.ToString("N");

          [Fact]
          public async Task Joining_gives_the_others_and_tells_them()
          {
               var server = new Server();

               var first = await server.Hub("c1").Join(FightId, "Ann", "s1");
               var second = await server.Hub("c2").Join(FightId, "Ben", "s2");

               Assert.Empty(first);
               var other = Assert.Single(second);
               Assert.Equal(("c1", "Ann", "s1"), (other.id, other.name, other.origin));
               var told = Assert.Single(server.UsersSentTo("c1"));
               Assert.Equal("connected", told.Method);
               Assert.Equal(("c2", "Ben", "s2"), (told.User.id, told.User.name, told.User.origin));
               Assert.Empty(server.UsersSentTo("c2"));
          }

          [Fact]
          public async Task Everybody_is_in_one_group_however_the_id_of_the_fight_is_written()
          {
               var server = new Server();

               await server.Hub("c1").Join(FightId, "Ann", "s1");
               await server.Hub("c2").Join(Fight.ToString("D").ToUpperInvariant(), "Ben", "s2");

               Assert.Equal(new[] { "c1", "c2" }, server.Groups[FightHub.GroupName(Fight)].OrderBy(it => it));
               Assert.Single(server.Groups);
          }

          [Fact]
          public async Task A_fight_that_is_not_one_cannot_be_joined()
          {
               var server = new Server();

               await Assert.ThrowsAsync<HubException>(() => server.Hub("c1").Join("not a fight", "Ann", "s1"));

               Assert.Empty(server.Groups);
          }

          [Fact]
          public async Task Leaving_tells_the_others()
          {
               var server = new Server();
               await server.Hub("c1").Join(FightId, "Ann", "s1");
               await server.Hub("c2").Join(FightId, "Ben", "s2");
               server.Sent.Clear();

               await server.Hub("c2").OnDisconnectedAsync(null);

               var told = Assert.Single(server.UsersSentTo("c1"));
               Assert.Equal(("disconnected", "c2"), (told.Method, told.User.id));
               Assert.Equal(new[] { "c1" }, (await server.Users.GetUsersForFightAsync(Fight)).Select(it => it.Id));
          }

          [Fact]
          public async Task A_connection_that_never_joined_leaves_silently()
          {
               var server = new Server();
               await server.Hub("c1").Join(FightId, "Ann", "s1");
               server.Sent.Clear();

               await server.Hub("c9").OnDisconnectedAsync(new InvalidOperationException("closed"));

               Assert.Empty(server.Sent);
          }

          [Fact]
          public async Task A_client_that_reconnects_takes_the_place_of_its_earlier_connection()
          {
               var server = new Server();
               await server.Hub("c1").Join(FightId, "Ann", "s1");
               await server.Hub("c2").Join(FightId, "Ben", "s2");
               server.Sent.Clear();

               // Ben is back on a new connection before the server noticed the old one is gone
               var others = await server.Hub("c3").Join(FightId, "Ben", "s2");

               Assert.Equal(new[] { "c1" }, others.Select(it => it.id));
               Assert.Equal(new[] { ("disconnected", "c2"), ("connected", "c3") },
                    server.UsersSentTo("c1").Select(it => (it.Method, it.User.id)));
               Assert.All(server.UsersSentTo("c1"), it => Assert.Equal("s2", it.User.origin));

               // the old connection closing later is nothing new
               server.Sent.Clear();
               await server.Hub("c2").OnDisconnectedAsync(null);
               Assert.Empty(server.UsersSentTo("c1"));
               Assert.Equal(new[] { "c1", "c3" }, (await server.Users.GetUsersForFightAsync(Fight)).Select(it => it.Id));
          }

          [Fact]
          public async Task Joining_another_fight_leaves_the_first()
          {
               var server = new Server();
               var other = Guid.NewGuid();
               await server.Hub("c1").Join(FightId, "Ann", "s1");
               await server.Hub("c2").Join(FightId, "Ben", "s2");
               server.Sent.Clear();

               await server.Hub("c2").Join(other.ToString("N"), "Ben", "s3");

               Assert.Equal(("disconnected", "c2"), server.UsersSentTo("c1").Select(it => (it.Method, it.User.id)).Single());
               Assert.Equal(new[] { "c1" }, server.Groups[FightId]);
               Assert.Equal(new[] { "c2" }, server.Groups[FightHub.GroupName(other)]);
          }

          [Fact]
          public async Task Names_are_cut_to_a_length_that_can_be_shown()
          {
               var server = new Server();

               await server.Hub("c1").Join(FightId, new string('n', 500), "s1");
               await server.Hub("c2").Join(FightId, "   ", "s2");

               var users = await server.Users.GetUsersForFightAsync(Fight);
               Assert.Equal(64, users.First(it => it.Id == "c1").Name.Length);
               Assert.Equal("Anonymous", users.First(it => it.Id == "c2").Name);
          }

          [Fact]
          public async Task Clients_from_before_join_follow_the_fight_too()
          {
               var server = new Server();
               await server.Hub("c1").Join(FightId, "Ann", "s1");
               server.Sent.Clear();

               await server.Hub("old1").Connect(FightId, "Old");
               await server.Hub("old2").StartSession(FightId, "Older");
               // joining twice on one connection used to fail
               await server.Hub("old1").Connect(FightId, "Old");

               Assert.Equal(new[] { "c1", "old1", "old2" }, server.Groups[FightId].OrderBy(it => it));
               var users = await server.Users.GetUsersForFightAsync(Fight);
               Assert.True(users.First(it => it.Id == "old1").Legacy);
               Assert.False(users.First(it => it.Id == "c1").Legacy);
               // Connect answers with the others, as an event
               var active = server.Sent.Last(it => it.To == "old1" && it.Method == "activeUsers");
               Assert.Equal(new[] { "c1", "old2" }, ((User[])active.Argument).Select(it => it.id).OrderBy(it => it));
          }

          [Fact]
          public async Task A_client_from_before_tells_the_others_the_id_of_its_command()
          {
               var server = new Server();
               await server.Hub("c1").Join(FightId, "Ann", "s1");
               await server.Hub("old1").Connect(FightId, "Old");
               server.Sent.Clear();

               await server.Hub("old1").Command(FightId, "Old", "17");

               var sent = Assert.Single(server.Sent);
               Assert.Equal(("c1", FightHub.LegacyCommandEvent), (sent.To, sent.Method));
               var notice = Assert.IsType<CommandNotice>(sent.Argument);
               Assert.Equal(("17", "old1"), (notice.Id, notice.UserId));
          }
     }
}
