// // <copyright file="Models.cs" company="ZoralLabs">
// //   Copyright (c) 2018-2019 Zoral Limited. All Rights Reserved.
// //   This software licensed under exclusive legal right of the copyright holder
// //   with the intent that the licensee is given the right to use the software
// //   only under certain conditions, and restricted from other uses, such as
// //   sharing, redistribution, or reverse engineering.
// // </copyright>

using System;
using Newtonsoft.Json;

namespace FightTimeLine.DataModels
{
     public class AddCommandData
     {
          [JsonProperty("data")]
          public string Data { get; set; }
          [JsonProperty("fight")]
          public string Fight { get; set; }
     }

     public class AddCommandsData
     {
          [JsonProperty("fight")]
          public string Fight { get; set; }
          // the editing session the commands come from
          [JsonProperty("origin")]
          public string Origin { get; set; }
          // number of the first command, as the editing session counts its commands
          [JsonProperty("first")]
          public int First { get; set; }
          // hub connection of the sender
          [JsonProperty("connection")]
          public string Connection { get; set; }
          [JsonProperty("commands")]
          public string[] Commands { get; set; }
     }

     public class CommandsReceipt
     {
          // id of the command of the fight before the stored ones, null when not known
          [JsonProperty("prev")]
          public int? Prev { get; set; }
          [JsonProperty("ids")]
          public int[] Ids { get; set; }
     }

     public class CommandsPageItem
     {
          [JsonProperty("id")]
          public int Id { get; set; }
          [JsonProperty("data")]
          public string Data { get; set; }
     }

     public class CommandsPage
     {
          [JsonProperty("items")]
          public CommandsPageItem[] Items { get; set; }
          // every command of the fight with an id up to this one is in Items or was asked to be left out
          [JsonProperty("lastId")]
          public int LastId { get; set; }
     }

     public class CommandData
     {
          [JsonProperty("id")]
          public int Id { get; set; }
          [JsonProperty("userName")]
          public string UserName { get; set; }
          [JsonProperty("fight")]
          public string Fight { get; set; }
          [JsonProperty("data")]
          public string Data { get; set; }
          [JsonProperty("timestamp")]
          public DateTimeOffset Timestamp { get; set; }
     }

     public class BossData
     {
          [JsonProperty("id")]
          public string Id { get; set; }
          [JsonProperty("name")]
          public string Name { get; set; }
          [JsonProperty("userName")]
          public string UserName { get; set; }
          [JsonProperty("data")]
          public string Data { get; set; }
          [JsonProperty("isPrivate")]
          public bool IsPrivate { get; set; }
          [JsonProperty("ref")]
          public long Reference { get; set; }
          [JsonProperty("createDate")]
          public DateTimeOffset CreateDate { get; set; }
          [JsonProperty("modifiedDate")]
          public DateTimeOffset ModifiedDate { get; set; }
          [JsonProperty("game")]
          public string Game { get; set; }
     }

     public class FightData
     {
          [JsonProperty("id")]
          public string Id { get; set; }
          [JsonProperty("name")]
          public string Name { get; set; }
          [JsonProperty("userName")]
          public string UserName { get; set; }
          [JsonProperty("data")]
          public string Data { get; set; }
          [JsonProperty("isDraft")]
          public bool IsDraft { get; set; }
          [JsonProperty("dateModified")]
          public DateTimeOffset DateModified { get; set; }
          [JsonProperty("game")]
          public string Game { get; set; }
          // for a new fight: the commands of the fight will all have a higher id
          [JsonProperty("seq", NullValueHandling = NullValueHandling.Ignore)]
          public int? Seq { get; set; }
     }

     public class BossSearchResult
     {
          public string Id { get; set; }
          public string Name { get; set; }
          public string Owner { get; set; }
          public bool CanRemove { get; set; }
          [JsonProperty("createDate")]
          public DateTimeOffset CreateDate { get; set; }
          [JsonProperty("modifiedDate")]
          public DateTimeOffset ModifiedDate { get; set; }
     }

     public class FightSearchResult
     {
          public string Id { get; set; }
          public string Name { get; set; }
          public bool IsDraft { get; set; }
          public DateTimeOffset? DateModified { get; set; }
          public DateTimeOffset? DateCreated { get; set; }
     }

     public class LoginModel
     {
          public string Username { get; set; }
          public string Password { get; set; }
     }

     public class RegisterUserModel
     {
          public string Username { get; set; }
          public string Password { get; set; }
     }

     /// <summary>Deleting an account: the user types its name again, so that no slip deletes it.</summary>
     public class DeleteAccountModel
     {
          public string Confirm { get; set; }
     }

     /// <summary>What deleting an account removed.</summary>
     public class DeleteAccountResult
     {
          public int Fights { get; set; }
          public int Bosses { get; set; }
     }

     /// <summary>The ID token that Sign in with Google gave the page.</summary>
     public class GoogleCredentialModel
     {
          [JsonProperty("credential")]
          public string Credential { get; set; }
     }

     public class GoogleRegisterModel
     {
          [JsonProperty("credential")]
          public string Credential { get; set; }
          [JsonProperty("username")]
          public string Username { get; set; }
     }

     public class GoogleConfig
     {
          /// <summary>Null when Google sign-in is not configured: the page then does not offer it.</summary>
          [JsonProperty("clientId")]
          public string ClientId { get; set; }
     }

     public class GoogleSignInResult
     {
          /// <summary>True when no account is linked to the Google account yet: the user chooses a name.</summary>
          [JsonProperty("registrationRequired")]
          public bool RegistrationRequired { get; set; }
          [JsonProperty("token")]
          public string Token { get; set; }
          [JsonProperty("username")]
          public string Username { get; set; }
     }

     /// <summary>Why a Google request was refused, for the page to say.</summary>
     public class GoogleError
     {
          public const string InvalidCredential = "invalidCredential";
          public const string InvalidUsername = "invalidUsername";
          public const string UsernameTaken = "usernameTaken";
          public const string AlreadyRegistered = "alreadyRegistered";
          public const string LinkedToOtherAccount = "linkedToOtherAccount";
          public const string AccountHasOtherGoogle = "accountHasOtherGoogle";

          [JsonProperty("error")]
          public string Error { get; set; }
     }
}