using System;
using System.Text;
using System.Text.RegularExpressions;
using FightTimeLine.DataLayer;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;

namespace FightTimeLine.DataModels
{
     /// <summary>A published rotation as a list shows it, for the caller: without the rotation itself.</summary>
     public class PublishedRotation
     {
          /// <summary>The copy's own id, which opens it in the rotation planner.</summary>
          [JsonProperty("id")]
          public string Id { get; set; }
          [JsonProperty("title")]
          public string Title { get; set; }
          [JsonProperty("description")]
          public string Description { get; set; }
          [JsonProperty("owner")]
          public string Owner { get; set; }
          [JsonProperty("job")]
          public string Job { get; set; }
          [JsonProperty("level")]
          public int Level { get; set; }
          /// <summary>The icons of its first abilities, as JSON (see <see cref="PublishedRotationRules"/>).</summary>
          [JsonProperty("preview")]
          public string Preview { get; set; }
          /// <summary>Potency a second, as the owner's browser worked it out.</summary>
          [JsonProperty("pps")]
          public double Pps { get; set; }
          /// <summary>Hundredths of a second.</summary>
          [JsonProperty("gcd")]
          public int Gcd { get; set; }
          /// <summary>Seconds; the whole rotation when it has no loop.</summary>
          [JsonProperty("opener")]
          public int Opener { get; set; }
          /// <summary>Seconds of one pass; 0 without a loop.</summary>
          [JsonProperty("loop")]
          public int Loop { get; set; }
          /// <summary>Party buffs are counted in the potency a second.</summary>
          [JsonProperty("buffs")]
          public bool Buffs { get; set; }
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

     /// <summary>A published rotation with the rotation itself, to open it.</summary>
     public class PublishedRotationCopy
     {
          [JsonProperty("rotation")]
          public PublishedRotation Rotation { get; set; }
          /// <summary>The rotation as JSON.</summary>
          [JsonProperty("data")]
          public string Data { get; set; }
     }

     public class RotationGalleryPage
     {
          [JsonProperty("items")]
          public PublishedRotation[] Items { get; set; }
          /// <summary>How many rotations there are on all the pages.</summary>
          [JsonProperty("total")]
          public int Total { get; set; }
          /// <summary>From 0.</summary>
          [JsonProperty("page")]
          public int Page { get; set; }
          [JsonProperty("pageSize")]
          public int PageSize { get; set; }
     }

     /// <summary>A job that has published rotations.</summary>
     public class RotationGalleryJob
     {
          [JsonProperty("job")]
          public string Job { get; set; }
          [JsonProperty("count")]
          public int Count { get; set; }
     }

     /// <summary>A rotation to publish, as a new one or in place of one published before.</summary>
     public class PublishRotationRequest
     {
          /// <summary>The id of the published rotation to replace; null for a new one.</summary>
          [JsonProperty("id")]
          public string Id { get; set; }
          [JsonProperty("title")]
          public string Title { get; set; }
          [JsonProperty("description")]
          public string Description { get; set; }
          [JsonProperty("job")]
          public string Job { get; set; }
          [JsonProperty("level")]
          public int Level { get; set; }
          [JsonProperty("data")]
          public string Data { get; set; }
          [JsonProperty("preview")]
          public string Preview { get; set; }
          [JsonProperty("pps")]
          public double Pps { get; set; }
          [JsonProperty("gcd")]
          public int Gcd { get; set; }
          [JsonProperty("opener")]
          public int Opener { get; set; }
          [JsonProperty("loop")]
          public int Loop { get; set; }
          [JsonProperty("buffs")]
          public bool Buffs { get; set; }
     }

     /// <summary>
     /// What a published rotation may be, and what of the rotation its copy keeps: no link of its
     /// gear set, and no mark that it came from a private report. The page leaves them out before
     /// it publishes; the server does it again, so that it does not depend on the page. The numbers
     /// told of a rotation are checked to be possible, not to be right: only the page can work
     /// them out.
     /// </summary>
     public static class PublishedRotationRules
     {
          public const int MaxLevel = 100;
          public const double MaxPps = 1000000;
          /// <summary>Hundredths of a second.</summary>
          public const int MinGcd = 100;
          public const int MaxGcd = 500;
          /// <summary>The longest opener, and the longest pass of the loop, in seconds.</summary>
          public const int MaxSeconds = 1800;
          /// <summary>How many published rotations an account may have, those a moderator removed counted.</summary>
          public const int MaxRotationsPerUser = 50;
          /// <summary>The largest rotation, in bytes.</summary>
          public const int MaxDataBytes = 512 * 1024;
          /// <summary>
          /// The largest request, in bytes. The rotation is JSON in a text of JSON, where every quote
          /// takes one more: more than twice its size has to pass, for a rotation at its limit to fit.
          /// </summary>
          public const int MaxRequestBytes = 2 * 1024 * 1024;

          public const int PreviewVersion = 1;
          public const int MaxPreviewLength = 16000;
          public const int MaxPreviewBefore = 20;
          public const int MaxPreviewSteps = 90;
          public const int MaxIconLength = 160;
          /// <summary>The earliest an ability of the preview is used before the pull, in seconds.</summary>
          public const int EarliestBefore = -30;

          /// <summary>Three capital letters: the server keeps no list of the jobs.</summary>
          private static readonly Regex JobPattern = new Regex(@"^[A-Z]{3}\z", RegexOptions.CultureInvariant);

          /// <summary>
          /// A path under the folder of the icons, URL-encoded by the page, which puts it in an image:
          /// it names no other site, and see <see cref="LeavesFolder"/>.
          /// </summary>
          private static readonly Regex IconPattern =
               new Regex(@"^[A-Za-z0-9%_.!~*'()-]+(/[A-Za-z0-9%_.!~*'()-]+)*\.png\z", RegexOptions.CultureInvariant);

          /// <summary>What an icon has no use for but to leave the folder: dots and slashes, encoded.</summary>
          private static readonly string[] LeavesFolder = { "..", "%2e", "%2f", "%5c" };

          public static bool IsTooLarge(string data) => data != null && Encoding.UTF8.GetByteCount(data) > MaxDataBytes;

          /// <summary>
          /// The request as it is kept: texts trimmed, an empty description none, the link of the
          /// gear set out of the rotation, the preview written anew. Returns which part stops it from
          /// being published, or null.
          /// </summary>
          public static string Normalize(PublishRotationRequest request)
          {
               if (request == null)
                    return GalleryError.Data;

               request.Title = (request.Title ?? "").Trim();
               if (request.Title.Length == 0 || request.Title.Length > PublishedRotationEntity.MaxTitleLength)
                    return GalleryError.Title;

               request.Description = request.Description?.Trim();
               if (request.Description?.Length > PublishedRotationEntity.MaxDescriptionLength)
                    return GalleryError.Description;
               if (request.Description?.Length == 0)
                    request.Description = null;

               if (request.Job == null || !JobPattern.IsMatch(request.Job))
                    return GalleryError.Job;

               if (request.Level < 1 || request.Level > MaxLevel ||
                   !double.IsFinite(request.Pps) || request.Pps < 0 || request.Pps > MaxPps ||
                   request.Gcd < MinGcd || request.Gcd > MaxGcd ||
                   request.Opener < 0 || request.Opener > MaxSeconds ||
                   request.Loop < 0 || request.Loop > MaxSeconds)
                    return GalleryError.Data;

               request.Data = WithoutLinks(request.Data, request.Job);
               if (request.Data == null)
                    return GalleryError.Data;

               request.Preview = PreviewOf(request.Preview);
               return request.Preview == null ? GalleryError.Preview : null;
          }

          /// <summary>
          /// The rotation without the link of its gear set and the mark of a private report; null when
          /// it is no rotation of the job. What it does not know it leaves as it is: a later version
          /// of the planner may add to it.
          /// </summary>
          public static string WithoutLinks(string data, string job)
          {
               if (!PublishedPlanRules.TryRead(data, out var rotation) ||
                   rotation["job"] is not JValue { Type: JTokenType.String } own || (string)own != job ||
                   rotation["steps"] is not JArray)
                    return null;

               rotation.Remove("fromPrivateReport");
               (rotation["settings"] as JObject)?.Remove("gear");
               return rotation.ToString(Formatting.None);
          }

          /// <summary>
          /// The preview, { v: 1, before: [[icon, at, kind]], steps: [[icon, kind]] }, written anew
          /// from what is accepted, so that nothing else is kept; null when it is no preview.
          /// </summary>
          public static string PreviewOf(string preview)
          {
               if (preview == null || preview.Length > MaxPreviewLength ||
                   !PublishedPlanRules.TryRead(preview, out var read) ||
                   !IsInteger(read["v"], PreviewVersion) ||
                   read["before"] is not JArray before || before.Count > MaxPreviewBefore ||
                   read["steps"] is not JArray steps || steps.Count == 0 || steps.Count > MaxPreviewSteps)
                    return null;

               var keptBefore = new JArray();
               foreach (var entry in before)
               {
                    if (entry is not JArray { Count: 3 } ability || !IsIcon(ability[0]) || !IsBefore(ability[1]) || !IsKind(ability[2]))
                         return null;
                    keptBefore.Add(new JArray(ability[0], ability[1], ability[2]));
               }

               var keptSteps = new JArray();
               foreach (var entry in steps)
               {
                    if (entry is not JArray { Count: 2 } ability || !IsIcon(ability[0]) || !IsKind(ability[1]))
                         return null;
                    keptSteps.Add(new JArray(ability[0], ability[1]));
               }

               return new JObject { ["v"] = PreviewVersion, ["before"] = keptBefore, ["steps"] = keptSteps }.ToString(Formatting.None);
          }

          private static bool IsIcon(JToken token)
          {
               if (token.Type != JTokenType.String)
                    return false;
               var icon = (string)token;
               return icon.Length <= MaxIconLength && IconPattern.IsMatch(icon) &&
                    !Array.Exists(LeavesFolder, part => icon.Contains(part, StringComparison.OrdinalIgnoreCase));
          }

          /// <summary>1 is a GCD, 0 an oGCD.</summary>
          private static bool IsKind(JToken token) => IsInteger(token, 0) || IsInteger(token, 1);

          private static bool IsBefore(JToken token) =>
               token.Type is JTokenType.Integer or JTokenType.Float && (double)token is >= EarliestBefore and <= 0;

          // as a double: a whole number of any length is one, and fits no int
          private static bool IsInteger(JToken token, int value) =>
               token?.Type == JTokenType.Integer && (double)token == value;
     }
}
