using System;
using System.Collections.Generic;
using System.Threading;
using System.Threading.Tasks;
using FightTimeLine.DataModels;
using FightTimeLine.Hubs;

namespace FightTimeLine.Contracts
{
     public sealed class AppendRequest
     {
          public Guid Fight { get; set; }
          public string UserName { get; set; }

          /// <summary>The editing session the commands come from. Null for clients that do not send one.</summary>
          public string Origin { get; set; }

          /// <summary>Number of the first command, as the editing session counts its commands.</summary>
          public int First { get; set; }

          /// <summary>Hub connection of the sender, when it has one.</summary>
          public string Connection { get; set; }

          public IReadOnlyList<string> Commands { get; set; }
     }

     /// <summary>
     /// The commands of a fight: every change the clients make, in the order all of them apply it.
     /// </summary>
     public interface IFightCommandLog
     {
          /// <summary>
          /// Stores the commands, all of them or none, and tells the clients that follow the fight.
          /// </summary>
          Task<AppendResult> AppendAsync(AppendRequest request, CancellationToken cancellationToken);

          /// <summary>
          /// The commands of the fight with an id above <paramref name="after"/>, or, when that is
          /// not given, those stored after <paramref name="since"/>.
          /// </summary>
          Task<CommandsPage> ReadAsync(Guid fight, int? after, DateTimeOffset? since, CancellationToken cancellationToken);

          /// <summary>True when the fight is in the database.</summary>
          Task<bool> FightExistsAsync(Guid fight, CancellationToken cancellationToken);
     }
}
