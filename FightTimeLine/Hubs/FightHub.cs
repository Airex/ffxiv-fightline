// // <copyright file="FightHub.cs" company="ZoralLabs">
// //   Copyright (c) 2018-2019 Zoral Limited. All Rights Reserved.
// //   This software licensed under exclusive legal right of the copyright holder
// //   with the intent that the licensee is given the right to use the software
// //   only under certain conditions, and restricted from other uses, such as
// //   sharing, redistribution, or reverse engineering.
// // </copyright>

using System;
using System.Linq;
using System.Threading.Tasks;
using FightTimeLine.Contracts;
using Microsoft.AspNetCore.SignalR;

namespace FightTimeLine.Hubs
{
     /// <summary>
     /// Who works on a fight, and the channel the commands of a fight are pushed through.
     /// The commands themselves are stored over HTTP (api/data/addCommands): storing them
     /// pushes them, so the order the clients get them in is the order they are stored in.
     /// </summary>
     public class FightHub : Hub
     {
          /// <summary>Commands of a fight, with their content. See <see cref="CommandsMessage"/>.</summary>
          public const string CommandsEvent = "commands";

          /// <summary>The id of one command, for clients that load it over HTTP.</summary>
          public const string LegacyCommandEvent = "command";

          /// <summary>
          /// Who may change a fight has changed. See <see cref="AccessNotice"/>. It names nobody:
          /// each page asks for its own role again.
          /// </summary>
          public const string AccessEvent = "access";

          private const string FightKey = "fight";
          private const int MaxNameLength = 64;

          private readonly IHubUsersStorage _usersStorage;

          public FightHub(IHubUsersStorage usersStorage)
          {
               _usersStorage = usersStorage ?? throw new ArgumentNullException(nameof(usersStorage));
          }

          /// <summary>
          /// The SignalR group of a fight. Group names are compared as they are written
          /// and clients send the id of a fight the way their address bar has it.
          /// </summary>
          public static string GroupName(Guid fight) => fight.ToString("N");

          public static bool TryParseFight(string fight, out Guid fightGuid)
          {
               return Guid.TryParseExact(fight, "N", out fightGuid) || Guid.TryParse(fight, out fightGuid);
          }

          /// <summary>
          /// Starts following a fight. Returns the others who follow it.
          /// </summary>
          /// <param name="fight">Id of the fight.</param>
          /// <param name="userName">Name to show to the others.</param>
          /// <param name="origin">
          /// The editing session of the client: the same value after a reconnect,
          /// so the others see the client come back instead of a second one.
          /// </param>
          public async Task<User[]> Join(string fight, string userName, string origin)
          {
               if (!TryParseFight(fight, out var fightGuid))
                    throw new HubException("Fight is not recognized");

               return await EnterAsync(fightGuid, userName, origin, false);
          }

          // The methods below are for clients loaded before "Join" existed.

          public async Task StartSession(string fight, string userName)
          {
               if (!TryParseFight(fight, out var fightGuid))
                    return;

               await EnterAsync(fightGuid, userName, null, true);
          }

          public async Task Connect(string fight, string userName)
          {
               if (!TryParseFight(fight, out var fightGuid))
                    return;

               var others = await EnterAsync(fightGuid, userName, null, true);
               await Clients.Caller.SendAsync("activeUsers", others);
          }

          public async Task Command(string fight, string userName, string commandId)
          {
               if (!TryParseFight(fight, out var fightGuid))
                    return;

               await Clients.OthersInGroup(GroupName(fightGuid)).SendAsync(LegacyCommandEvent, new CommandNotice()
               {
                    Id = commandId,
                    UserId = Context.ConnectionId
               });
          }

          public Task Disconnect(string fight)
          {
               return Task.CompletedTask;
          }

          public override async Task OnDisconnectedAsync(Exception exception)
          {
               try
               {
                    await LeaveAsync(false);
               }
               finally
               {
                    await base.OnDisconnectedAsync(exception);
               }
          }

          private async Task<User[]> EnterAsync(Guid fight, string userName, string origin, bool legacy)
          {
               // a connection follows one fight
               await LeaveAsync(true);

               var group = GroupName(fight);
               var user = new UserContainer()
               {
                    Fight = fight,
                    Id = Context.ConnectionId,
                    Name = Limit(userName) ?? "Anonymous",
                    Origin = Limit(origin),
                    Legacy = legacy
               };

               var replaced = await _usersStorage.AddUserAsync(user);
               Context.Items[FightKey] = fight;
               await Groups.AddToGroupAsync(Context.ConnectionId, group);

               // the connection this client had before it reconnected is gone
               if (replaced != null)
                    await Clients.OthersInGroup(group).SendAsync("disconnected", ToUser(replaced));
               await Clients.OthersInGroup(group).SendAsync("connected", ToUser(user));

               var users = await _usersStorage.GetUsersForFightAsync(fight);
               return users.Where(it => it.Id != Context.ConnectionId).Select(ToUser).ToArray();
          }

          private async Task LeaveAsync(bool leaveGroup)
          {
               var user = await _usersStorage.RemoveUserAsync(Context.ConnectionId);
               if (user == null)
                    return;

               var group = GroupName(user.Fight);
               if (leaveGroup)
                    await Groups.RemoveFromGroupAsync(Context.ConnectionId, group);
               await Clients.OthersInGroup(group).SendAsync("disconnected", ToUser(user));
          }

          private static string Limit(string value)
          {
               if (string.IsNullOrWhiteSpace(value))
                    return null;

               value = value.Trim();
               return value.Length <= MaxNameLength ? value : value.Substring(0, MaxNameLength);
          }

          private static User ToUser(UserContainer container)
          {
               return new User() { id = container.Id, name = container.Name, origin = container.Origin };
          }
     }

     // what the "command" event carries
     public class CommandNotice
     {
          public string Id { get; set; }
          public string UserId { get; set; }
     }

     // what the "access" event carries
     public class AccessNotice
     {
          public string Fight { get; set; }
     }
}
