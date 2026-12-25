// // <copyright file="Models.cs" company="ZoralLabs">
// //   Copyright (c) 2018-2019 Zoral Limited. All Rights Reserved.
// //   This software licensed under exclusive legal right of the copyright holder
// //   with the intent that the licensee is given the right to use the software
// //   only under certain conditions, and restricted from other uses, such as
// //   sharing, redistribution, or reverse engineering.
// // </copyright>

using System;
using System.Collections.Generic;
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
          // for an opened fight: who may change it, and what the caller is to it (see PlanAccessData)
          [JsonProperty("editorsOnly", NullValueHandling = NullValueHandling.Ignore)]
          public bool? EditorsOnly { get; set; }
          [JsonProperty("canEdit", NullValueHandling = NullValueHandling.Ignore)]
          public bool? CanEdit { get; set; }
          [JsonProperty("role", NullValueHandling = NullValueHandling.Ignore)]
          public string Role { get; set; }
          // for an opened published plan: what the gallery tells about it; a plan has none
          [JsonProperty("published", NullValueHandling = NullValueHandling.Ignore)]
          public PublishedPlan Published { get; set; }
     }

     /// <summary>Who may change a plan, and what the caller is to it.</summary>
     public class PlanAccessData
     {
          /// <summary>Only the owner and the editors change the plan; false: anyone with the link does.</summary>
          [JsonProperty("editorsOnly")]
          public bool EditorsOnly { get; set; }
          /// <summary>The owner's name, null for a plan made by nobody signed in.</summary>
          [JsonProperty("owner")]
          public string Owner { get; set; }
          /// <summary>"owner", "editor" or "none".</summary>
          [JsonProperty("role")]
          public string Role { get; set; }
          [JsonProperty("canEdit")]
          public bool CanEdit { get; set; }
          /// <summary>False for a draft: only a saved plan can be set to Only editors.</summary>
          [JsonProperty("saved")]
          public bool Saved { get; set; }
     }

     /// <summary>An editor of a plan.</summary>
     public class PlanEditorData
     {
          [JsonProperty("userName")]
          public string UserName { get; set; }
          [JsonProperty("addedDate")]
          public DateTimeOffset AddedDate { get; set; }
     }

     /// <summary>An invite link of a plan.</summary>
     public class PlanInviteData
     {
          [JsonProperty("id")]
          public string Id { get; set; }
          [JsonProperty("createDate")]
          public DateTimeOffset CreateDate { get; set; }
          [JsonProperty("expireDate")]
          public DateTimeOffset ExpireDate { get; set; }
          /// <summary>What the link carries. Given once, to the owner who makes the invite: the site keeps its hash only.</summary>
          [JsonProperty("token", NullValueHandling = NullValueHandling.Ignore)]
          public string Token { get; set; }
     }

     /// <summary>Who may change the plan from now on.</summary>
     public class PlanAccessRequest
     {
          [JsonProperty("editorsOnly")]
          public bool EditorsOnly { get; set; }
     }

     /// <summary>The account to make an editor, or to take that from.</summary>
     public class PlanEditorRequest
     {
          [JsonProperty("userName")]
          public string UserName { get; set; }
     }

     /// <summary>The token of the invite link that was opened.</summary>
     public class PlanInviteAcceptRequest
     {
          [JsonProperty("token")]
          public string Token { get; set; }
     }

     /// <summary>Why a change of who may change a plan was refused, for the page to say.</summary>
     public class PlanAccessProblem
     {
          /// <summary>The plan is a draft: only a saved plan has editors.</summary>
          public const string NotSaved = "notSaved";
          public const string NameRequired = "nameRequired";
          /// <summary>No account has the name.</summary>
          public const string UserNotFound = "userNotFound";
          /// <summary>The name is the owner's own.</summary>
          public const string IsOwner = "isOwner";
          public const string TooManyEditors = "tooManyEditors";
          public const string TooManyInvites = "tooManyInvites";
          /// <summary>No such invite, one that has ended, or one of another plan: the answer does not say which.</summary>
          public const string InviteInvalid = "inviteInvalid";

          [JsonProperty("problem")]
          public string Problem { get; set; }
          [JsonProperty("message")]
          public string Message { get; set; }
     }

     /// <summary>A named version of a plan, as a list shows it: without the plan itself.</summary>
     public class PlanVersionSummary
     {
          [JsonProperty("id")]
          public string Id { get; set; }
          [JsonProperty("name")]
          public string Name { get; set; }
          /// <summary>Made by the site before a version was restored, not by hand.</summary>
          [JsonProperty("automatic")]
          public bool Automatic { get; set; }
          [JsonProperty("createDate")]
          public DateTimeOffset CreateDate { get; set; }
          [JsonProperty("userName")]
          public string UserName { get; set; }
     }

     /// <summary>A named version with the plan as it was then (JSON in the format of a saved plan).</summary>
     public class PlanVersionData : PlanVersionSummary
     {
          [JsonProperty("data")]
          public string Data { get; set; }
     }

     /// <summary>A version to make: its name and the plan; or a new name, to rename one.</summary>
     public class PlanVersionRequest
     {
          [JsonProperty("name")]
          public string Name { get; set; }
          [JsonProperty("data")]
          public string Data { get; set; }
          [JsonProperty("automatic")]
          public bool Automatic { get; set; }
     }

     /// <summary>Why a version was refused, for the page to say.</summary>
     public class PlanVersionProblem
     {
          public const string NameRequired = "nameRequired";
          public const string NameTooLong = "nameTooLong";
          /// <summary>The plan is not a JSON object.</summary>
          public const string DataInvalid = "dataInvalid";
          /// <summary>The plan is a draft: only a saved plan has versions.</summary>
          public const string NotSaved = "notSaved";
          /// <summary>The plan has as many named versions as it may keep.</summary>
          public const string TooManyVersions = "tooManyVersions";

          [JsonProperty("problem")]
          public string Problem { get; set; }
          [JsonProperty("message")]
          public string Message { get; set; }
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
          /// <summary>The owner of a plan of someone else the user is an editor of; null for the user's own.</summary>
          public string Owner { get; set; }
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
          /// <summary>Catalogs of boss attacks.</summary>
          public int Catalogs { get; set; }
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

     /// <summary>Whether this browser is connected to an FFLogs account, and to which.</summary>
     public class FFLogsStatus
     {
          /// <summary>False when the server has no FFLogs client: the page then offers no import.</summary>
          [JsonProperty("configured")]
          public bool Configured { get; set; }
          [JsonProperty("connected")]
          public bool Connected { get; set; }
          /// <summary>The FFLogs user name, null when not connected.</summary>
          [JsonProperty("name")]
          public string Name { get; set; }
     }

     /// <summary>
     /// A page of events to load, of one fight or of several fights of the report; the filter is
     /// FFLogs' expression language. Exactly one of <see cref="Fight"/> and <see cref="Fights"/> is given.
     /// </summary>
     public class FFLogsEventsRequest
     {
          [JsonProperty("fight")]
          public int? Fight { get; set; }
          /// <summary>
          /// Several fights in one query, as the report statistics read every pull of a boss: the
          /// events carry their fight. 1 to <c>FFLogsController.MaxFights</c> different ids.
          /// </summary>
          [JsonProperty("fights")]
          public int[] Fights { get; set; }
          [JsonProperty("start")]
          public double Start { get; set; }
          [JsonProperty("end")]
          public double End { get; set; }
          [JsonProperty("filter")]
          public string Filter { get; set; }
          [JsonProperty("translate")]
          public bool Translate { get; set; } = true;
          /// <summary>
          /// The actors' HP and position with the events, as FFLogs' v1 sent them: the boss's HP is
          /// a sync condition of boss templates. Off by default: it makes the pages much larger.
          /// </summary>
          [JsonProperty("resources")]
          public bool Resources { get; set; }
          /// <summary>"friendlies" (the default) or "enemies".</summary>
          [JsonProperty("hostility")]
          public string Hostility { get; set; }
     }

     /// <summary>A parse of a character, with the names the page's v1 code reads.</summary>
     public class FFLogsParse
     {
          [JsonProperty("encounterID")]
          public int EncounterId { get; set; }
          [JsonProperty("encounterName")]
          public string EncounterName { get; set; }
          [JsonProperty("reportID")]
          public string ReportId { get; set; }
          [JsonProperty("fightID")]
          public int FightId { get; set; }
          [JsonProperty("spec")]
          public string Spec { get; set; }
          [JsonProperty("percentile")]
          public double Percentile { get; set; }
          /// <summary>Milliseconds since 1970.</summary>
          [JsonProperty("startTime")]
          public long StartTime { get; set; }
          /// <summary>Milliseconds.</summary>
          [JsonProperty("duration")]
          public long Duration { get; set; }
          [JsonProperty("difficulty")]
          public int? Difficulty { get; set; }
     }

     /// <summary>Why an FFLogs request was refused, for the page to say.</summary>
     public class FFLogsError
     {
          public const string NotConfigured = "notConfigured";
          /// <summary>A call without the X-FTL-Request header: maybe made by another site.</summary>
          public const string MissingRequestHeader = "missingRequestHeader";
          /// <summary>Not connected, or FFLogs no longer takes the token: the page offers to connect.</summary>
          public const string NotConnected = "notConnected";
          public const string InvalidRequest = "invalidRequest";
          /// <summary>No such report or character, or one the user may not see.</summary>
          public const string NotFound = "notFound";
          /// <summary>Too many calls: FFLogs' points, or the site's limit per user. See Retry-After.</summary>
          public const string RateLimited = "rateLimited";
          /// <summary>FFLogs could not be reached, or answered with an error.</summary>
          public const string Unavailable = "unavailable";

          /// <summary>FFLogs' own words, when it gave a reason.</summary>
          [JsonProperty("message", NullValueHandling = NullValueHandling.Ignore)]
          public string Message { get; set; }

          [JsonProperty("error")]
          public string Error { get; set; }
     }

     /// <summary>A sheet of gear sets from xivgear.app, with what the page uses of it.</summary>
     public class XivGearSheet
     {
          /// <summary>Its name at xivgear: "sl|uuid" or "bis|war|current".</summary>
          [JsonProperty("page")]
          public string Page { get; set; }
          [JsonProperty("name")]
          public string Name { get; set; }
          [JsonProperty("sets")]
          public List<XivGearSet> Sets { get; set; } = new List<XivGearSet>();
     }

     public class XivGearSet
     {
          /// <summary>The set's place in the sheet, headings counted: what xivgear's links call onlySetIndex.</summary>
          [JsonProperty("index")]
          public int Index { get; set; }
          [JsonProperty("name")]
          public string Name { get; set; }
          /// <summary>The job's abbreviation, as ours.</summary>
          [JsonProperty("job")]
          public string Job { get; set; }
          [JsonProperty("level")]
          public int Level { get; set; }
          [JsonProperty("stats")]
          public XivGearStats Stats { get; set; }
     }

     /// <summary>A set's stats, with its food.</summary>
     public class XivGearStats
     {
          [JsonProperty("weaponDamage")]
          public int WeaponDamage { get; set; }
          [JsonProperty("mainStat")]
          public int MainStat { get; set; }
          [JsonProperty("determination")]
          public int Determination { get; set; }
          [JsonProperty("criticalHit")]
          public int CriticalHit { get; set; }
          [JsonProperty("directHit")]
          public int DirectHit { get; set; }
          [JsonProperty("skillSpeed")]
          public int SkillSpeed { get; set; }
          [JsonProperty("spellSpeed")]
          public int SpellSpeed { get; set; }
          [JsonProperty("tenacity")]
          public int Tenacity { get; set; }
          [JsonProperty("hp")]
          public int Hp { get; set; }
     }

     /// <summary>Why a request for a sheet of xivgear.app was refused, for the page to say.</summary>
     public class XivGearError
     {
          public const string InvalidRequest = "invalidRequest";
          /// <summary>A call without the X-FTL-Request header: maybe made by another site.</summary>
          public const string MissingRequestHeader = "missingRequestHeader";
          /// <summary>No such sheet, or xivgear failed: it answers both the same way.</summary>
          public const string NotFound = "notFound";
          /// <summary>Too many calls: xivgear's limit, or the site's. See Retry-After.</summary>
          public const string RateLimited = "rateLimited";
          /// <summary>xivgear could not be reached, or answered with an error.</summary>
          public const string Unavailable = "unavailable";

          [JsonProperty("error")]
          public string Error { get; set; }
     }

     /// <summary>A message of Send feedback, for the site's Discord channel.</summary>
     public class FeedbackRequest
     {
          /// <summary>What the user wrote.</summary>
          [JsonProperty("text")]
          public string Text { get; set; }
          /// <summary>How to reply, as the user typed it: a Discord name. Optional.</summary>
          [JsonProperty("contact")]
          public string Contact { get; set; }
          /// <summary>The address of the page the message was sent from.</summary>
          [JsonProperty("page")]
          public string Page { get; set; }
          /// <summary>The language of the site the user has on.</summary>
          [JsonProperty("language")]
          public string Language { get; set; }
     }

     /// <summary>Why a message of Send feedback was not sent, for the page to say.</summary>
     public class FeedbackError
     {
          public const string InvalidRequest = "invalidRequest";
          /// <summary>A call without the X-FTL-Request header: maybe made by another site.</summary>
          public const string MissingRequestHeader = "missingRequestHeader";
          /// <summary>The site has no Discord webhook: feedback is off.</summary>
          public const string NotConfigured = "notConfigured";
          /// <summary>Too many messages: the site's limit, or Discord's. See Retry-After.</summary>
          public const string RateLimited = "rateLimited";
          /// <summary>Discord could not be reached, or refused the message.</summary>
          public const string Unavailable = "unavailable";

          [JsonProperty("error")]
          public string Error { get; set; }
     }
}
