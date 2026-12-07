// // <copyright file="HubUsersStorage.cs" company="ZoralLabs">
// //   Copyright (c) 2018-2019 Zoral Limited. All Rights Reserved.
// //   This software licensed under exclusive legal right of the copyright holder
// //   with the intent that the licensee is given the right to use the software
// //   only under certain conditions, and restricted from other uses, such as
// //   sharing, redistribution, or reverse engineering.
// // </copyright>

using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using FightTimeLine.Contracts;

namespace FightTimeLine.Hubs
{
     public class UserContainer
     {
          /// <summary>The hub connection.</summary>
          public string Id { get; set; }
          public string Name { get; set; }
          public Guid Fight { get; set; }

          /// <summary>
          /// The editing session of the client. It stays the same when the client reconnects,
          /// the connection does not. Clients older than the "join" hub method do not send one.
          /// </summary>
          public string Origin { get; set; }

          /// <summary>A client that gets commands as the "command" event and loads each over HTTP.</summary>
          public bool Legacy { get; set; }
     }

     /// <summary>
     /// Keeps the connected users in memory, where SignalR keeps the connections and their groups.
     /// It has to be registered as a singleton. Nothing is left behind when the process stops,
     /// and nothing about the users is written to the database.
     /// </summary>
     public class InMemoryHubUsersStorage : IHubUsersStorage
     {
          private readonly object _sync = new object();
          private readonly Dictionary<string, UserContainer> _byConnection = new Dictionary<string, UserContainer>();
          private readonly Dictionary<Guid, List<UserContainer>> _byFight = new Dictionary<Guid, List<UserContainer>>();

          public Task<UserContainer> AddUserAsync(UserContainer user)
          {
               if (user == null) throw new ArgumentNullException(nameof(user));

               UserContainer replaced = null;
               lock (_sync)
               {
                    Remove(user.Id);

                    if (!_byFight.TryGetValue(user.Fight, out var users))
                    {
                         users = new List<UserContainer>();
                         _byFight.Add(user.Fight, users);
                    }

                    if (!string.IsNullOrEmpty(user.Origin))
                    {
                         replaced = users.FirstOrDefault(it => it.Origin == user.Origin);
                         if (replaced != null)
                         {
                              Remove(replaced.Id);
                              // removing the last user of a fight removes its list
                              if (!_byFight.TryGetValue(user.Fight, out users))
                              {
                                   users = new List<UserContainer>();
                                   _byFight.Add(user.Fight, users);
                              }
                         }
                    }

                    users.Add(user);
                    _byConnection[user.Id] = user;
               }

               return Task.FromResult(replaced);
          }

          public Task<UserContainer> RemoveUserAsync(string connectionId)
          {
               lock (_sync)
               {
                    return Task.FromResult(Remove(connectionId));
               }
          }

          public Task<IReadOnlyCollection<UserContainer>> GetUsersForFightAsync(Guid fight)
          {
               lock (_sync)
               {
                    IReadOnlyCollection<UserContainer> result = _byFight.TryGetValue(fight, out var users)
                         ? users.ToArray()
                         : Array.Empty<UserContainer>();
                    return Task.FromResult(result);
               }
          }

          private UserContainer Remove(string connectionId)
          {
               if (connectionId == null || !_byConnection.Remove(connectionId, out var user))
                    return null;

               if (_byFight.TryGetValue(user.Fight, out var users))
               {
                    users.Remove(user);
                    if (users.Count == 0)
                         _byFight.Remove(user.Fight);
               }

               return user;
          }
     }
}
