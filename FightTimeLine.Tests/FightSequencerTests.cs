using System;
using System.Threading.Tasks;
using FightTimeLine.Hubs;
using Xunit;

namespace FightTimeLine.Tests
{
     public class FightSequencerTests
     {
          [Fact]
          public async Task One_request_at_a_time_works_on_a_fight()
          {
               var sequencer = new FightSequencer();
               var fight = Guid.NewGuid();

               var first = await sequencer.LockAsync(fight);
               var second = sequencer.LockAsync(fight);

               await Task.Delay(50);
               Assert.False(second.IsCompleted);

               first.Dispose();
               using var lease = await second.WaitAsync(TimeSpan.FromSeconds(5));
               Assert.NotNull(lease.Sequence);
          }

          [Fact]
          public async Task Fights_do_not_wait_for_each_other()
          {
               var sequencer = new FightSequencer();

               using var first = await sequencer.LockAsync(Guid.NewGuid());
               using var second = await sequencer.LockAsync(Guid.NewGuid()).WaitAsync(TimeSpan.FromSeconds(5));

               Assert.NotSame(first.Sequence, second.Sequence);
          }

          [Fact]
          public async Task What_is_known_of_a_fight_is_kept_between_requests()
          {
               var sequencer = new FightSequencer();
               var fight = Guid.NewGuid();

               using (var lease = await sequencer.LockAsync(fight))
               {
                    lease.Sequence.LastId = 42;
               }

               using (var lease = await sequencer.LockAsync(fight))
               {
                    Assert.Equal(42, lease.Sequence.LastId);
               }
          }

          [Fact]
          public async Task Giving_a_lease_back_twice_frees_the_fight_once()
          {
               var sequencer = new FightSequencer();
               var fight = Guid.NewGuid();

               var first = await sequencer.LockAsync(fight);
               first.Dispose();
               first.Dispose();

               using var second = await sequencer.LockAsync(fight);
               var third = sequencer.LockAsync(fight);
               await Task.Delay(50);

               Assert.False(third.IsCompleted);
               second.Dispose();
               (await third.WaitAsync(TimeSpan.FromSeconds(5))).Dispose();
          }

          [Fact]
          public async Task Fights_nobody_works_on_are_forgotten()
          {
               var sequencer = new FightSequencer();
               var idle = Guid.NewGuid();
               var held = Guid.NewGuid();

               (await sequencer.LockAsync(idle)).Dispose();
               using var lease = await sequencer.LockAsync(held);
               lease.Sequence.LastId = 7;

               sequencer.Trim(TimeSpan.Zero);

               Assert.Equal(1, sequencer.Count);
               // the one a request works on is still the same
               Assert.Equal(7, lease.Sequence.LastId);
          }

          [Fact]
          public async Task A_forgotten_fight_starts_anew()
          {
               var sequencer = new FightSequencer();
               var fight = Guid.NewGuid();

               using (var lease = await sequencer.LockAsync(fight))
               {
                    lease.Sequence.LastId = 7;
               }
               sequencer.Trim(TimeSpan.Zero);

               using (var lease = await sequencer.LockAsync(fight))
               {
                    Assert.Null(lease.Sequence.LastId);
               }
          }

          [Fact]
          public void A_batch_that_comes_again_is_recognized()
          {
               var sequence = new FightSequence();
               var stored = new AppendResult { First = 5, Prev = 10, Ids = new[] { 11, 12 } };

               sequence.Remember("session", stored);

               Assert.True(sequence.TryGetReceipt("session", 5, 2, out var again));
               Assert.Same(stored, again);
               // another batch of the same session, and the same numbers of another session
               Assert.False(sequence.TryGetReceipt("session", 7, 2, out _));
               Assert.False(sequence.TryGetReceipt("session", 5, 3, out _));
               Assert.False(sequence.TryGetReceipt("other", 5, 2, out _));
               Assert.False(sequence.TryGetReceipt(null, 5, 2, out _));
          }

          [Fact]
          public void Only_the_latest_sessions_are_remembered()
          {
               var sequence = new FightSequence();

               for (var i = 0; i < 100; i++)
               {
                    sequence.Remember("session" + i, new AppendResult { First = 1, Ids = new[] { i } });
               }

               Assert.False(sequence.TryGetReceipt("session0", 1, 1, out _));
               Assert.True(sequence.TryGetReceipt("session99", 1, 1, out _));
          }
     }
}
