using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using FightTimeLine.Contracts;
using FightTimeLine.DataLayer;
using FightTimeLine.Hubs;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.Logging.Abstractions;

namespace FightTimeLine.Tests
{
     /// <summary>
     /// What a hub context was asked to send, and to whom.
     /// </summary>
     public sealed class SentMessage
     {
          /// <summary>"group:name" or "clients:id,id".</summary>
          public string Target { get; set; }
          public string Method { get; set; }
          public object Argument { get; set; }
     }

     public sealed class RecordingHubContext : IHubContext<FightHub>
     {
          private readonly object _sync = new object();
          private readonly List<SentMessage> _sent = new List<SentMessage>();

          public RecordingHubContext()
          {
               Clients = new RecordingClients(this);
          }

          /// <summary>Makes every send take this long, as a client that does not read does.</summary>
          public TimeSpan SendDelay { get; set; }

          /// <summary>Makes every send fail.</summary>
          public bool Fail { get; set; }

          public IReadOnlyList<SentMessage> Sent
          {
               get
               {
                    lock (_sync) return _sent.ToArray();
               }
          }

          public IEnumerable<CommandsMessage> Commands(Guid fight)
          {
               return Sent
                    .Where(it => it.Target == "group:" + FightHub.GroupName(fight) && it.Method == FightHub.CommandsEvent)
                    .Select(it => (CommandsMessage)it.Argument);
          }

          public IHubClients Clients { get; }
          public IGroupManager Groups => throw new NotSupportedException();

          private async Task RecordAsync(string target, string method, object[] args)
          {
               if (Fail)
                    throw new InvalidOperationException("The connection is gone");
               if (SendDelay > TimeSpan.Zero)
                    await Task.Delay(SendDelay);
               lock (_sync)
               {
                    _sent.Add(new SentMessage { Target = target, Method = method, Argument = args.FirstOrDefault() });
               }
          }

          private sealed class RecordingClients : IHubClients
          {
               private readonly RecordingHubContext _owner;

               public RecordingClients(RecordingHubContext owner)
               {
                    _owner = owner;
               }

               public IClientProxy All => Proxy("all");
               public IClientProxy AllExcept(IReadOnlyList<string> excludedConnectionIds) => Proxy("all");
               public IClientProxy Client(string connectionId) => Proxy("clients:" + connectionId);
               public IClientProxy Clients(IReadOnlyList<string> connectionIds) => Proxy("clients:" + string.Join(",", connectionIds));
               public IClientProxy Group(string groupName) => Proxy("group:" + groupName);
               public IClientProxy GroupExcept(string groupName, IReadOnlyList<string> excludedConnectionIds) => Proxy("group:" + groupName);
               public IClientProxy Groups(IReadOnlyList<string> groupNames) => Proxy("groups:" + string.Join(",", groupNames));
               public IClientProxy User(string userId) => Proxy("user:" + userId);
               public IClientProxy Users(IReadOnlyList<string> userIds) => Proxy("users:" + string.Join(",", userIds));

               private IClientProxy Proxy(string target) => new RecordingProxy(_owner, target);
          }

          private sealed class RecordingProxy : IClientProxy
          {
               private readonly RecordingHubContext _owner;
               private readonly string _target;

               public RecordingProxy(RecordingHubContext owner, string target)
               {
                    _owner = owner;
                    _target = target;
               }

               public Task SendCoreAsync(string method, object[] args, CancellationToken cancellationToken = default)
               {
                    return _owner.RecordAsync(_target, method, args);
               }
          }
     }

     /// <summary>Does something just before a context saves for the first time.</summary>
     public sealed class BeforeFirstSave : SaveChangesInterceptor
     {
          private Func<Task> _action;

          public BeforeFirstSave(Func<Task> action)
          {
               _action = action;
          }

          public override async ValueTask<InterceptionResult<int>> SavingChangesAsync(DbContextEventData eventData,
               InterceptionResult<int> result, CancellationToken cancellationToken = default)
          {
               var action = _action;
               _action = null;
               if (action != null)
                    await action();
               return result;
          }
     }

     /// <summary>
     /// A command log on a database of its own, kept in memory.
     /// </summary>
     public sealed class LogFixture
     {
          private readonly DbContextOptions<FightTimelineDataContext> _options;

          public FightSequencer Sequencer { get; private set; } = new FightSequencer();
          public RecordingHubContext Hub { get; } = new RecordingHubContext();
          public InMemoryHubUsersStorage Users { get; } = new InMemoryHubUsersStorage();

          public LogFixture()
          {
               _options = new DbContextOptionsBuilder<FightTimelineDataContext>()
                    .UseInMemoryDatabase(Guid.NewGuid().ToString("N"))
                    // the store has no transactions: every command of a batch is saved for itself
                    .ConfigureWarnings(warnings => warnings.Ignore(InMemoryEventId.TransactionIgnoredWarning))
                    .Options;
          }

          public FightTimelineDataContext NewContext() => new FightTimelineDataContext(_options);

          /// <summary>
          /// A context that does something just before it saves for the first time: what another
          /// request does at the same moment.
          /// </summary>
          public FightTimelineDataContext NewContext(Func<Task> beforeFirstSave) => new FightTimelineDataContext(
               new DbContextOptionsBuilder<FightTimelineDataContext>(_options)
                    .AddInterceptors(new BeforeFirstSave(beforeFirstSave))
                    .Options);

          /// <summary>What a restart, or another instance, knows: the database and nothing else.</summary>
          public void Restart() => Sequencer = new FightSequencer();

          /// <summary>A log as one request gets it: with a database context of its own.</summary>
          public FightCommandLog NewLog(FightTimelineDataContext context = null)
          {
               return new FightCommandLog(context ?? NewContext(), Sequencer, Hub, Users,
                    NullLogger<FightCommandLog>.Instance);
          }

          public Task<AppendResult> AppendAsync(Guid fight, string origin, int first, params string[] commands)
          {
               return NewLog().AppendAsync(new AppendRequest
               {
                    Fight = fight,
                    Origin = origin,
                    First = first,
                    Connection = origin == null ? null : "connection-" + origin,
                    Commands = commands
               }, CancellationToken.None);
          }

          public async Task<Guid> AddFightAsync()
          {
               var fight = Guid.NewGuid();
               using var context = NewContext();
               context.Fights.Add(new FightEntity { Identifier = fight, Name = "fight", UserName = "anonymous", Data = "" });
               await context.SaveChangesAsync();
               return fight;
          }

          public string[] Stored(Guid fight)
          {
               using var context = NewContext();
               return context.Commands.Where(it => it.Fight == fight).OrderBy(it => it.Id).Select(it => it.Body).ToArray();
          }
     }
}
