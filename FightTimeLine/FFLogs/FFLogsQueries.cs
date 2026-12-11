using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Text.Json;
using FightTimeLine.DataModels;

namespace FightTimeLine.FFLogs
{
     /// <summary>
     /// The only queries the site sends to FFLogs. They are fixed; what the page sends goes in as
     /// variables, checked first by the controller, never into the text of a query.
     /// </summary>
     public static class FFLogsQueries
     {
          /// <summary>A report's fights, players, pets, enemies, abilities and phases: what an import needs.</summary>
          public const string Fights = """
               query ($code: String!, $translate: Boolean) {
                 reportData {
                   report(code: $code) {
                     code title startTime endTime visibility
                     zone { id name }
                     archiveStatus { isArchived isAccessible }
                     fights(translate: $translate) {
                       id encounterID name difficulty size kill inProgress standardComposition
                       startTime endTime bossPercentage fightPercentage
                       lastPhase lastPhaseAsAbsoluteIndex lastPhaseIsIntermission
                       friendlyPlayers
                       friendlyPets { id gameID petOwner }
                       enemyNPCs { id gameID instanceCount groupCount petOwner }
                       enemyPets { id gameID petOwner }
                       phaseTransitions { id startTime }
                     }
                     masterData(translate: $translate) {
                       lang
                       abilities { gameID name icon type }
                       actors { id gameID name type subType server petOwner icon }
                     }
                     phases { encounterID separatesWipes phases { id name isIntermission } }
                   }
                 }
               }
               """;

          /// <summary>One page of a fight's events; the page asks for the next from nextPageTimestamp.</summary>
          public const string Events = """
               query ($code: String!, $fight: Int!, $start: Float, $end: Float, $filter: String,
                      $translate: Boolean, $hostility: HostilityType, $resources: Boolean) {
                 reportData {
                   report(code: $code) {
                     events(fightIDs: [$fight], startTime: $start, endTime: $end, filterExpression: $filter,
                            translate: $translate, hostilityType: $hostility,
                            includeResources: $resources, limit: 10000) {
                       data nextPageTimestamp
                     }
                   }
                 }
               }
               """;

          /// <summary>The characters the user claimed on FFLogs (the view-user-profile scope).</summary>
          public const string Characters = """
               query {
                 userData {
                   currentUser {
                     characters { id name hidden server { slug name region { slug compactName } } }
                   }
                 }
               }
               """;

          /// <summary>A character, and the encounters of the current zone it ranked in.</summary>
          public const string Character = """
               query ($id: Int, $name: String, $server: String, $region: String) {
                 characterData {
                   character(id: $id, name: $name, serverSlug: $server, serverRegion: $region) {
                     id hidden zoneRankings
                   }
                 }
               }
               """;

          /// <summary>Every zone with its encounters, for the boss lists. Public: the site's token.</summary>
          public const string Zones = """
               query {
                 worldData {
                   zones {
                     id name frozen
                     expansion { id name }
                     encounters { id name }
                     brackets { min max bucket type }
                     partitions { id name compactName default }
                     difficulties { id name sizes }
                   }
                 }
               }
               """;

          /// <summary>The most encounters the parses are read for: a zone has a handful.</summary>
          public const int MaxParseEncounters = 12;

          /// <summary>The most parses returned, newest first.</summary>
          public const int MaxParses = 30;

          /// <summary>
          /// The rankings of a character in several encounters, in one query: one aliased field per
          /// encounter (e0, e1, ...), each encounter id a variable.
          /// </summary>
          public static (string Query, Dictionary<string, object> Variables) EncounterRankings(int characterId, IReadOnlyList<int> encounterIds)
          {
               var declarations = new StringBuilder("$id: Int!");
               var fields = new StringBuilder();
               var variables = new Dictionary<string, object> { ["id"] = characterId };
               for (var i = 0; i < encounterIds.Count; i++)
               {
                    declarations.Append($", $e{i}: Int!");
                    fields.Append($" e{i}: encounterRankings(encounterID: $e{i}, includePrivateLogs: true)");
                    variables[$"e{i}"] = encounterIds[i];
               }
               return ($"query ({declarations}) {{ characterData {{ character(id: $id) {{{fields} }} }} }}", variables);
          }

          /// <summary>The encounters of zoneRankings' rankings, at most <see cref="MaxParseEncounters"/>.</summary>
          public static List<(int Id, string Name)> RankedEncounters(JsonElement zoneRankings)
          {
               var result = new List<(int, string)>();
               var rankings = Json(zoneRankings);
               if (rankings is not { ValueKind: JsonValueKind.Object } r
                   || !r.TryGetProperty("rankings", out var list) || list.ValueKind != JsonValueKind.Array)
                    return result;
               foreach (var ranking in list.EnumerateArray())
               {
                    if (ranking.ValueKind == JsonValueKind.Object
                        && ranking.TryGetProperty("encounter", out var encounter) && encounter.ValueKind == JsonValueKind.Object
                        && encounter.TryGetProperty("id", out var id) && id.TryGetInt32(out var encounterId) && encounterId > 0
                        && result.All(e => e.Item1 != encounterId))
                         result.Add((encounterId, Text(encounter, "name")));
                    if (result.Count == MaxParseEncounters)
                         break;
               }
               return result;
          }

          /// <summary>
          /// The parses of a character from its encounter rankings (data.characterData.character.eN),
          /// as the page's import dialog lists them: newest first, at most <see cref="MaxParses"/>.
          /// </summary>
          public static List<FFLogsParse> Parses(JsonElement character, IReadOnlyList<(int Id, string Name)> encounters)
          {
               var parses = new List<FFLogsParse>();
               for (var i = 0; i < encounters.Count; i++)
               {
                    if (character.ValueKind != JsonValueKind.Object || !character.TryGetProperty($"e{i}", out var field))
                         continue;
                    var rankings = Json(field);
                    if (rankings is not { ValueKind: JsonValueKind.Object } r
                        || !r.TryGetProperty("ranks", out var ranks) || ranks.ValueKind != JsonValueKind.Array)
                         continue;
                    var difficulty = Number(r, "difficulty");
                    foreach (var rank in ranks.EnumerateArray())
                    {
                         if (rank.ValueKind != JsonValueKind.Object
                             || !rank.TryGetProperty("report", out var report) || report.ValueKind != JsonValueKind.Object)
                              continue;
                         var code = Text(report, "code");
                         if (string.IsNullOrEmpty(code))
                              continue;
                         parses.Add(new FFLogsParse
                         {
                              EncounterId = encounters[i].Id,
                              EncounterName = encounters[i].Name,
                              ReportId = code,
                              FightId = (int)(Number(report, "fightID") ?? 0),
                              Spec = Text(rank, "spec"),
                              Percentile = Number(rank, "rankPercent") ?? 0,
                              StartTime = (long)(Number(rank, "startTime") ?? Number(report, "startTime") ?? 0),
                              Duration = (long)(Number(rank, "duration") ?? 0),
                              Difficulty = (int?)difficulty,
                         });
                    }
               }
               return parses
                    .OrderByDescending(p => p.StartTime)
                    .Take(MaxParses)
                    .ToList();
          }

          /// <summary>A JSON scalar of the schema: an object, or the same as a string of JSON.</summary>
          private static JsonElement? Json(JsonElement value)
          {
               if (value.ValueKind != JsonValueKind.String)
                    return value;
               try
               {
                    using var document = JsonDocument.Parse(value.GetString()!);
                    return document.RootElement.Clone();
               }
               catch (JsonException)
               {
                    return null;
               }
          }

          private static string Text(JsonElement element, string name) =>
               element.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.String ? value.GetString() : null;

          private static double? Number(JsonElement element, string name) =>
               element.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.Number ? value.GetDouble() : null;
     }
}
