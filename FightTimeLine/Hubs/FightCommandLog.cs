using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using FightTimeLine.Contracts;
using FightTimeLine.DataLayer;
using FightTimeLine.DataModels;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace FightTimeLine.Hubs
{
     /// <summary>
     /// The "commands" hub event: commands of a fight that were stored one after another.
     /// </summary>
     public sealed class CommandsMessage
     {
          public string Fight { get; set; }

          /// <summary>Id of the command of the fight before the first of <see cref="Items"/>, when known.</summary>
          public int? Prev { get; set; }

          /// <summary>The editing session the commands come from.</summary>
          public string Origin { get; set; }

          /// <summary>Hub connection of the sender.</summary>
          public string User { get; set; }

          public CommandsMessageItem[] Items { get; set; }
     }

     public sealed class CommandsMessageItem
     {
          public int Id { get; set; }

          /// <summary>The command. Null when it is too large to push: the client then asks for it.</summary>
          public string Data { get; set; }
     }

     /// <summary>
     /// A batch of commands that the log has in part only: it is not the batch that was sent before.
     /// </summary>
     public sealed class CommandsConflictException : Exception
     {
          public CommandsConflictException(string message) : base(message)
          {
          }
     }

     public class FightCommandLog : IFightCommandLog
     {
          /// <summary>
          /// Larger commands (an imported fight is one command) are not pushed to every client.
          /// </summary>
          public const int MaxPushedLength = 128 * 1024;

          /// <summary>
          /// How long storing waits for the clients to be told. A client that does not read
          /// must not hold up the others: it is told later or asks for what it missed.
          /// </summary>
          private static readonly TimeSpan PublishWait = TimeSpan.FromSeconds(2);

          private readonly FightTimelineDataContext _dataContext;
          private readonly FightSequencer _sequencer;
          private readonly IHubContext<FightHub> _hubContext;
          private readonly IHubUsersStorage _usersStorage;
          private readonly ILogger<FightCommandLog> _logger;

          public FightCommandLog(
               FightTimelineDataContext dataContext,
               FightSequencer sequencer,
               IHubContext<FightHub> hubContext,
               IHubUsersStorage usersStorage,
               ILogger<FightCommandLog> logger)
          {
               _dataContext = dataContext ?? throw new ArgumentNullException(nameof(dataContext));
               _sequencer = sequencer ?? throw new ArgumentNullException(nameof(sequencer));
               _hubContext = hubContext ?? throw new ArgumentNullException(nameof(hubContext));
               _usersStorage = usersStorage ?? throw new ArgumentNullException(nameof(usersStorage));
               _logger = logger ?? throw new ArgumentNullException(nameof(logger));
          }

          public async Task<AppendResult> AppendAsync(AppendRequest request, CancellationToken cancellationToken)
          {
               if (request == null) throw new ArgumentNullException(nameof(request));
               if (request.Commands == null || request.Commands.Count == 0)
                    throw new ArgumentException("No commands to store", nameof(request));

               using var lease = await _sequencer.LockAsync(request.Fight, cancellationToken).ConfigureAwait(false);
               var sequence = lease.Sequence;

               // the same batch again: its sender did not get the answer to the first request
               if (sequence.TryGetReceipt(request.Origin, request.First, request.Commands.Count, out var stored))
                    return stored;

               // what this process remembers is a cache: after a restart, on another instance, or
               // when other sessions took its place, the database tells
               if (!string.IsNullOrEmpty(request.Origin))
               {
                    stored = await FindStoredAsync(request, cancellationToken).ConfigureAwait(false);
                    if (stored != null)
                    {
                         sequence.Remember(request.Origin, stored);
                         return stored;
                    }
               }

               var now = DateTimeOffset.UtcNow;
               var entities = request.Commands.Select((body, index) => new CommandEntity
               {
                    Fight = request.Fight,
                    UserName = request.UserName ?? "anonymous",
                    Body = body,
                    DateCreated = now,
                    Origin = string.IsNullOrEmpty(request.Origin) ? null : request.Origin,
                    Number = string.IsNullOrEmpty(request.Origin) ? null : request.First + index
               }).ToArray();

               await using (var transaction = await _dataContext.Database
                                 .BeginTransactionAsync(cancellationToken).ConfigureAwait(false))
               {
                    // one at a time: the ids follow the order of the batch
                    foreach (var entity in entities)
                    {
                         _dataContext.Commands.Add(entity);
                         await _dataContext.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
                    }

                    await transaction.CommitAsync(CancellationToken.None).ConfigureAwait(false);
               }

               var result = new AppendResult
               {
                    First = request.First,
                    Prev = sequence.LastId,
                    Ids = entities.Select(entity => entity.Id).ToArray()
               };
               sequence.LastId = result.Ids[result.Ids.Length - 1];
               sequence.Exists = true;
               sequence.Remember(request.Origin, result);

               // while holding the lease: the clients are told about the batches in the order of their ids
               await PublishAsync(request, result).ConfigureAwait(false);

               return result;
          }

          public async Task<CommandsPage> ReadAsync(Guid fight, int? after, DateTimeOffset? since,
               CancellationToken cancellationToken)
          {
               // The lease keeps a batch of this fight from being half way in: every command of the
               // fight that has an id up to LastId is in the answer, later ones get a higher id.
               using var lease = await _sequencer.LockAsync(fight, cancellationToken).ConfigureAwait(false);

               var lastId = await _dataContext.Commands.AsNoTracking()
                    .MaxAsync(entity => (int?)entity.Id, cancellationToken).ConfigureAwait(false) ?? 0;

               var query = _dataContext.Commands.AsNoTracking().Where(entity => entity.Fight == fight);
               if (after.HasValue)
               {
                    var afterId = after.Value;
                    query = query.Where(entity => entity.Id > afterId);
               }
               else if (since.HasValue)
               {
                    var sinceTime = since.Value.ToUniversalTime();
                    query = query.Where(entity => entity.DateCreated > sinceTime);
               }

               var items = await query
                    .OrderBy(entity => entity.Id)
                    .Select(entity => new CommandsPageItem { Id = entity.Id, Data = entity.Body })
                    .ToArrayAsync(cancellationToken).ConfigureAwait(false);

               if (items.Length > 0)
               {
                    var last = items[items.Length - 1].Id;
                    lease.Sequence.LastId ??= last;
                    lease.Sequence.Exists = true;
                    if (last > lastId)
                         lastId = last;
               }

               return new CommandsPage { Items = items, LastId = lastId };
          }

          /// <summary>
          /// The answer a batch got when it was stored, from the database. Null when it is not stored.
          /// </summary>
          private async Task<AppendResult> FindStoredAsync(AppendRequest request, CancellationToken cancellationToken)
          {
               var first = request.First;
               var last = request.First + request.Commands.Count - 1;
               var ids = await _dataContext.Commands.AsNoTracking()
                    .Where(entity => entity.Fight == request.Fight && entity.Origin == request.Origin
                                     && entity.Number >= first && entity.Number <= last)
                    .OrderBy(entity => entity.Number)
                    .Select(entity => entity.Id)
                    .ToArrayAsync(cancellationToken).ConfigureAwait(false);
               if (ids.Length == 0)
                    return null;
               // a client sends a batch again as it was: one that overlaps another is not that
               if (ids.Length != request.Commands.Count)
                    throw new CommandsConflictException("Some of the commands are stored already");

               var firstId = ids[0];
               var prev = await _dataContext.Commands.AsNoTracking()
                    .Where(entity => entity.Fight == request.Fight && entity.Id < firstId)
                    .MaxAsync(entity => (int?)entity.Id, cancellationToken).ConfigureAwait(false);

               return new AppendResult { First = request.First, Prev = prev, Ids = ids };
          }

          public async Task<bool> FightExistsAsync(Guid fight, CancellationToken cancellationToken)
          {
               using var lease = await _sequencer.LockAsync(fight, cancellationToken).ConfigureAwait(false);
               if (lease.Sequence.Exists)
                    return true;

               var exists = await _dataContext.Fights.AsNoTracking()
                    .AnyAsync(entity => entity.Identifier == fight, cancellationToken).ConfigureAwait(false);
               lease.Sequence.Exists = exists;
               return exists;
          }

          private async Task PublishAsync(AppendRequest request, AppendResult result)
          {
               try
               {
                    var publish = SendAsync(request, result);
                    var finished = await Task.WhenAny(publish, Task.Delay(PublishWait)).ConfigureAwait(false);
                    if (finished == publish)
                    {
                         await publish.ConfigureAwait(false);
                         return;
                    }

                    _logger.LogWarning("Telling the clients about commands up to {CommandId} takes longer than {Wait}",
                         result.Ids[result.Ids.Length - 1], PublishWait);
                    _ = publish.ContinueWith(
                         task => _logger.LogWarning(task.Exception, "Unable to tell the clients about commands up to {CommandId}",
                              result.Ids[result.Ids.Length - 1]),
                         CancellationToken.None, TaskContinuationOptions.OnlyOnFaulted, TaskScheduler.Default);
               }
               catch (Exception exception)
               {
                    // The commands are stored. A client that was not told asks for them
                    // when the next command shows it that it misses some.
                    _logger.LogWarning(exception, "Unable to tell the clients about commands up to {CommandId}",
                         result.Ids[result.Ids.Length - 1]);
               }
          }

          private async Task SendAsync(AppendRequest request, AppendResult result)
          {
               var group = FightHub.GroupName(request.Fight);
               var message = new CommandsMessage
               {
                    Fight = group,
                    Prev = result.Prev,
                    Origin = request.Origin,
                    User = request.Connection,
                    Items = result.Ids.Select((id, index) =>
                    {
                         var body = request.Commands[index];
                         return new CommandsMessageItem
                         {
                              Id = id,
                              Data = body.Length <= MaxPushedLength ? body : null
                         };
                    }).ToArray()
               };

               var tasks = new List<Task>
               {
                    _hubContext.Clients.Group(group).SendAsync(FightHub.CommandsEvent, message)
               };

               // Clients from before the "commands" event load each command when they are told its id.
               // One of them that stores a command tells the others itself, through the hub.
               if (!string.IsNullOrEmpty(request.Origin))
               {
                    var users = await _usersStorage.GetUsersForFightAsync(request.Fight).ConfigureAwait(false);
                    var legacy = users
                         .Where(user => user.Legacy && user.Id != request.Connection)
                         .Select(user => user.Id)
                         .ToArray();
                    if (legacy.Length > 0)
                    {
                         var clients = _hubContext.Clients.Clients(legacy);
                         foreach (var id in result.Ids)
                         {
                              tasks.Add(clients.SendAsync(FightHub.LegacyCommandEvent,
                                   new CommandNotice { Id = id.ToString(), UserId = request.Connection }));
                         }
                    }
               }

               await Task.WhenAll(tasks).ConfigureAwait(false);
          }
     }
}
