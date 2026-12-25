using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.RegularExpressions;
using FightTimeLine.DataLayer;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;

namespace FightTimeLine.DataModels
{
     /// <summary>A published plan as a list shows it, for the caller: without the plan itself.</summary>
     public class PublishedPlan
     {
          /// <summary>The copy's own id, which opens it like a plan. The plan it was made from is told to nobody.</summary>
          [JsonProperty("id")]
          public string Id { get; set; }
          [JsonProperty("title")]
          public string Title { get; set; }
          [JsonProperty("description")]
          public string Description { get; set; }
          [JsonProperty("owner")]
          public string Owner { get; set; }
          /// <summary>The id of the encounter on FFLogs.</summary>
          [JsonProperty("reference")]
          public long Reference { get; set; }
          [JsonProperty("fightName")]
          public string FightName { get; set; }
          /// <summary>The jobs and role slots, in the plan's order.</summary>
          [JsonProperty("jobs")]
          public string[] Jobs { get; set; }
          [JsonProperty("level")]
          public int Level { get; set; }
          [JsonProperty("attacks")]
          public int Attacks { get; set; }
          /// <summary>Seconds.</summary>
          [JsonProperty("length")]
          public int Length { get; set; }
          [JsonProperty("likes")]
          public int Likes { get; set; }
          [JsonProperty("liked")]
          public bool Liked { get; set; }
          [JsonProperty("bookmarked")]
          public bool Bookmarked { get; set; }
          /// <summary>Bookmarked, and updated after the caller last opened it.</summary>
          [JsonProperty("updatedSince")]
          public bool UpdatedSince { get; set; }
          /// <summary>When it was first published.</summary>
          [JsonProperty("published")]
          public DateTimeOffset Published { get; set; }
          /// <summary>When it was last published or updated.</summary>
          [JsonProperty("modified")]
          public DateTimeOffset Modified { get; set; }
          [JsonProperty("mine")]
          public bool Mine { get; set; }
          /// <summary>The caller is its owner or an administrator.</summary>
          [JsonProperty("canRemove")]
          public bool CanRemove { get; set; }
          /// <summary>Set when a moderator removed it; null while it is published.</summary>
          [JsonProperty("removed")]
          public PublishedPlanRemoval Removed { get; set; }
     }

     /// <summary>Why and when a moderator removed a published plan.</summary>
     public class PublishedPlanRemoval
     {
          [JsonProperty("reason")]
          public string Reason { get; set; }
          [JsonProperty("date")]
          public DateTimeOffset Date { get; set; }
     }

     public class GalleryPage
     {
          [JsonProperty("items")]
          public PublishedPlan[] Items { get; set; }
          /// <summary>How many plans there are on all the pages.</summary>
          [JsonProperty("total")]
          public int Total { get; set; }
          /// <summary>From 0.</summary>
          [JsonProperty("page")]
          public int Page { get; set; }
          [JsonProperty("pageSize")]
          public int PageSize { get; set; }
     }

     /// <summary>A fight that has published plans.</summary>
     public class GalleryFight
     {
          [JsonProperty("reference")]
          public long Reference { get; set; }
          [JsonProperty("name")]
          public string Name { get; set; }
          [JsonProperty("count")]
          public int Count { get; set; }
     }

     /// <summary>A plan to publish, or to update the copy of.</summary>
     public class PublishRequest
     {
          /// <summary>The id of the saved plan.</summary>
          [JsonProperty("fight")]
          public string Fight { get; set; }
          [JsonProperty("title")]
          public string Title { get; set; }
          [JsonProperty("description")]
          public string Description { get; set; }
          [JsonProperty("reference")]
          public long Reference { get; set; }
          [JsonProperty("fightName")]
          public string FightName { get; set; }
          [JsonProperty("jobs")]
          public string[] Jobs { get; set; }
          [JsonProperty("level")]
          public int Level { get; set; }
          [JsonProperty("attacks")]
          public int Attacks { get; set; }
          [JsonProperty("length")]
          public int Length { get; set; }
          [JsonProperty("data")]
          public string Data { get; set; }
     }

     /// <summary>A reason: of a moderator who removes a published plan, or of a complaint about one.</summary>
     public class GalleryReasonRequest
     {
          [JsonProperty("reason")]
          public string Reason { get; set; }
     }

     /// <summary>A like or a bookmark to set or to take back.</summary>
     public class GalleryMarkRequest
     {
          [JsonProperty("on")]
          public bool On { get; set; }
     }

     public class GalleryLikes
     {
          [JsonProperty("likes")]
          public int Likes { get; set; }
          [JsonProperty("liked")]
          public bool Liked { get; set; }
     }

     public class GalleryBookmark
     {
          [JsonProperty("bookmarked")]
          public bool Bookmarked { get; set; }
     }

     /// <summary>Why a request about a published plan or rotation was refused, for the page to say.</summary>
     public class GalleryError
     {
          public const string Title = "title";
          public const string Description = "description";
          /// <summary>The fight in the game: its id or its name.</summary>
          public const string Fight = "fight";
          public const string Jobs = "jobs";
          /// <summary>The job of a rotation: no job, or not that of the published rotation it replaces.</summary>
          public const string Job = "job";
          /// <summary>
          /// The plan or the rotation is no JSON object, or what is told of it (its level, attacks and
          /// length) cannot be.
          /// </summary>
          public const string Data = "data";
          /// <summary>The icons of the first abilities of a rotation.</summary>
          public const string Preview = "preview";
          /// <summary>The account has as many published plans as it may have.</summary>
          public const string Limit = "limit";
          /// <summary>A moderator removed the copy: its owner unpublishes it before publishing the plan again.</summary>
          public const string Removed = "removed";
          public const string Reason = "reason";
          /// <summary>Nobody likes a plan of their own.</summary>
          public const string Own = "own";

          [JsonProperty("error")]
          public string Error { get; set; }
     }

     /// <summary>
     /// What a published plan may be, and what of the plan its copy keeps: no player's name, no
     /// link to the FFLogs report it was imported from, no links to gear sets, no name of who made
     /// the boss template. The page leaves them out before it publishes; the server does it again,
     /// so that it does not depend on the page.
     /// </summary>
     public static class PublishedPlanRules
     {
          public const int MaxJobs = 24;
          public const int MaxLevel = 100;
          /// <summary>How many published plans an account may have, those a moderator removed counted.</summary>
          public const int MaxPlansPerUser = 50;
          /// <summary>The largest plan, in bytes: as a named version.</summary>
          public const int MaxDataBytes = 8 * 1024 * 1024;
          /// <summary>
          /// The largest request, in bytes. The plan is JSON in a text of JSON, where every quote
          /// takes one more: twice its size and more has to pass, for a plan at its limit to fit.
          /// </summary>
          public const int MaxRequestBytes = 20 * 1024 * 1024;

          /// <summary>The name of a job (WAR) or of a role slot (Pure healer): never a comma, which parts them.</summary>
          private static readonly Regex JobPattern = new Regex(@"^[\p{L} ]{1,32}\z", RegexOptions.CultureInvariant);

          /// <summary>What the copy has no use for: where it came from, and its place among the commands of the plan.</summary>
          private static readonly string[] LeftOut = { "importedFrom", "seq", "own", "sessions" };

          public static bool IsTooLarge(string data) => data != null && Encoding.UTF8.GetByteCount(data) > MaxDataBytes;

          /// <summary>
          /// The request as it is kept: texts trimmed, an empty description none, the names out of
          /// the plan. Returns which part stops it from being published, or null.
          /// </summary>
          public static string Normalize(PublishRequest request)
          {
               if (request == null)
                    return GalleryError.Data;

               request.Title = (request.Title ?? "").Trim();
               if (request.Title.Length == 0 || request.Title.Length > PublishedPlanEntity.MaxTitleLength)
                    return GalleryError.Title;

               request.Description = request.Description?.Trim();
               if (request.Description?.Length > PublishedPlanEntity.MaxDescriptionLength)
                    return GalleryError.Description;
               if (request.Description?.Length == 0)
                    request.Description = null;

               request.FightName = (request.FightName ?? "").Trim();
               if (request.Reference <= 0 || request.FightName.Length == 0 ||
                   request.FightName.Length > PublishedPlanEntity.MaxFightNameLength)
                    return GalleryError.Fight;

               var jobs = request.Jobs ?? Array.Empty<string>();
               if (jobs.Length == 0 || jobs.Length > MaxJobs ||
                   jobs.Any(job => string.IsNullOrWhiteSpace(job) || !JobPattern.IsMatch(job)) ||
                   JoinJobs(jobs).Length > PublishedPlanEntity.MaxJobsLength)
                    return GalleryError.Jobs;

               if (request.Level < 1 || request.Level > MaxLevel || request.Attacks < 0 || request.Length < 0)
                    return GalleryError.Data;

               request.Data = WithoutNames(request.Data);
               return request.Data == null ? GalleryError.Data : null;
          }

          /// <summary>As the column has them: a comma before the first job and after the last.</summary>
          public static string JoinJobs(IEnumerable<string> jobs) => "," + string.Join(",", jobs) + ",";

          public static string[] SplitJobs(string jobs) =>
               (jobs ?? "").Split(',', StringSplitOptions.RemoveEmptyEntries);

          /// <summary>
          /// The plan without the names, links and positions in it; null when it is no JSON object.
          /// What it does not know it leaves as it is: a later plan may have another shape.
          /// </summary>
          public static string WithoutNames(string data)
          {
               if (!TryRead(data, out var plan))
                    return null;

               foreach (var name in LeftOut)
                    plan.Remove(name);
               // emptied and not removed, as the page does it: a plan always has the key
               if (plan["boss"] is JObject boss && boss.ContainsKey("userName"))
                    boss["userName"] = "";
               if (plan["jobs"] is JArray jobs)
               {
                    foreach (var job in jobs.OfType<JObject>())
                    {
                         job.Remove("actorName");
                         (job["stats"] as JObject)?.Remove("gear");
                    }
               }
               return plan.ToString(Formatting.None);
          }

          /// <summary>Reads a text that is one JSON object, with its dates left as the texts they are.</summary>
          internal static bool TryRead(string data, out JObject plan)
          {
               plan = null;
               if (string.IsNullOrWhiteSpace(data))
                    return false;
               try
               {
                    using var reader = new JsonTextReader(new StringReader(data)) { DateParseHandling = DateParseHandling.None };
                    plan = JToken.ReadFrom(reader) as JObject;
                    // nothing after the object
                    return plan != null && (!reader.Read() || reader.TokenType == JsonToken.Comment);
               }
               catch (JsonReaderException)
               {
                    return false;
               }
          }
     }
}
