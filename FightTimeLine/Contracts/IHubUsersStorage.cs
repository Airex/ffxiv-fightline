// // <copyright file="IHubUsersStorage.cs" company="ZoralLabs">
// //   Copyright (c) 2018-2019 Zoral Limited. All Rights Reserved.
// //   This software licensed under exclusive legal right of the copyright holder
// //   with the intent that the licensee is given the right to use the software
// //   only under certain conditions, and restricted from other uses, such as
// //   sharing, redistribution, or reverse engineering.
// // </copyright>

using System;
using System.Collections.Generic;
using System.Threading.Tasks;
using FightTimeLine.Hubs;

namespace FightTimeLine.Contracts
{
     /// <summary>
     /// Who is connected to which fight. One entry per hub connection.
     /// </summary>
     public interface IHubUsersStorage
     {
          /// <summary>
          /// Registers a connection in a fight. A client that reconnected has a new connection:
          /// its entry replaces the one of its previous connection, which is returned.
          /// </summary>
          Task<UserContainer> AddUserAsync(UserContainer user);

          /// <summary>
          /// Removes a connection. Returns its entry, or null when it has none
          /// (it never joined a fight, or a newer connection of the same client replaced it).
          /// </summary>
          Task<UserContainer> RemoveUserAsync(string connectionId);

          Task<IReadOnlyCollection<UserContainer>> GetUsersForFightAsync(Guid fight);
     }
}
