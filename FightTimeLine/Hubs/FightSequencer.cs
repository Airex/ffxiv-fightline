using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;

namespace FightTimeLine.Hubs
{
     /// <summary>
     /// What storing a batch of commands gave.
     /// </summary>
     public sealed class AppendResult
     {
          /// <summary>Number of the first command of the batch, as its client counts them.</summary>
          public int First { get; set; }

          /// <summary>
          /// Id of the command of the fight stored before the batch.
          /// Null when this process stored none before: then it is not known.
          /// </summary>
          public int? Prev { get; set; }

          /// <summary>Ids of the stored commands, in the order of the batch.</summary>
          public int[] Ids { get; set; }
     }

     /// <summary>
     /// The part of a fight's command log this process remembers between requests.
     /// It is used only while holding the lease of the fight.
     /// </summary>
     public sealed class FightSequence
     {
          private const int MaxReceipts = 64;

          private readonly Dictionary<string, Receipt> _receipts = new Dictionary<string, Receipt>();
          private long _receiptStamp;

          internal SemaphoreSlim Gate { get; } = new SemaphoreSlim(1, 1);
          internal long LastUsed { get; set; }

          /// <summary>Id of the last command of the fight, when this process knows it.</summary>
          public int? LastId { get; set; }

          /// <summary>The fight was found in the database.</summary>
          public bool Exists { get; set; }

          /// <summary>
          /// A client that got no answer sends its batch again. When that batch was stored,
          /// this gives what the first request was answered with.
          /// </summary>
          public bool TryGetReceipt(string origin, int first, int count, out AppendResult result)
          {
               result = null;
               if (string.IsNullOrEmpty(origin) || !_receipts.TryGetValue(origin, out var receipt))
                    return false;
               if (receipt.Result.First != first || receipt.Result.Ids.Length != count)
                    return false;

               result = receipt.Result;
               return true;
          }

          public void Remember(string origin, AppendResult result)
          {
               if (string.IsNullOrEmpty(origin))
                    return;

               if (!_receipts.ContainsKey(origin) && _receipts.Count >= MaxReceipts)
               {
                    var oldest = _receipts.OrderBy(it => it.Value.Stamp).First().Key;
                    _receipts.Remove(oldest);
               }

               _receipts[origin] = new Receipt { Result = result, Stamp = ++_receiptStamp };
          }

          private sealed class Receipt
          {
               public AppendResult Result { get; set; }
               public long Stamp { get; set; }
          }
     }

     /// <summary>
     /// The right to read and extend the command log of one fight. Dispose it to give it back.
     /// </summary>
     public sealed class FightSequenceLease : IDisposable
     {
          private FightSequence _sequence;

          internal FightSequenceLease(FightSequence sequence)
          {
               _sequence = sequence;
          }

          public FightSequence Sequence => _sequence ?? throw new ObjectDisposedException(nameof(FightSequenceLease));

          public void Dispose()
          {
               Interlocked.Exchange(ref _sequence, null)?.Gate.Release();
          }
     }

     /// <summary>
     /// Makes the requests that store or read the commands of a fight take turns. With that
     /// the ids of the commands of a fight grow in the order the clients are told about them,
     /// and a reader sees no id below one it has already seen appear later.
     /// It works within one process: several replicas need a lock they share (the clients still
     /// recover, they ask for the commands they miss, but they do it more often).
     /// </summary>
     public sealed class FightSequencer
     {
          private static readonly TimeSpan IdleLifetime = TimeSpan.FromMinutes(30);
          private static readonly TimeSpan TrimInterval = TimeSpan.FromMinutes(5);

          private readonly ConcurrentDictionary<Guid, FightSequence> _fights = new ConcurrentDictionary<Guid, FightSequence>();
          private long _nextTrim = Environment.TickCount64 + (long)TrimInterval.TotalMilliseconds;

          public int Count => _fights.Count;

          public async Task<FightSequenceLease> LockAsync(Guid fight, CancellationToken cancellationToken = default)
          {
               while (true)
               {
                    var sequence = _fights.GetOrAdd(fight, _ => new FightSequence());
                    await sequence.Gate.WaitAsync(cancellationToken).ConfigureAwait(false);

                    // Trim can drop the sequence while this call waits for its gate
                    if (_fights.TryGetValue(fight, out var current) && ReferenceEquals(current, sequence))
                    {
                         sequence.LastUsed = Environment.TickCount64;
                         TrimWhenDue();
                         return new FightSequenceLease(sequence);
                    }

                    sequence.Gate.Release();
               }
          }

          /// <summary>
          /// Forgets the fights nothing was read from or stored to for the given time.
          /// </summary>
          public void Trim(TimeSpan idleFor)
          {
               var limit = Environment.TickCount64 - (long)idleFor.TotalMilliseconds;
               foreach (var pair in _fights)
               {
                    var sequence = pair.Value;
                    if (sequence.LastUsed > limit || !sequence.Gate.Wait(0))
                         continue;

                    try
                    {
                         if (sequence.LastUsed <= limit)
                              _fights.TryRemove(pair);
                    }
                    finally
                    {
                         sequence.Gate.Release();
                    }
               }
          }

          private void TrimWhenDue()
          {
               var now = Environment.TickCount64;
               var due = Interlocked.Read(ref _nextTrim);
               if (now < due)
                    return;
               if (Interlocked.CompareExchange(ref _nextTrim, now + (long)TrimInterval.TotalMilliseconds, due) != due)
                    return;

               Trim(IdleLifetime);
          }
     }
}
