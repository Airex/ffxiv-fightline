using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.RegularExpressions;
using FightTimeLine.DataLayer;
using Newtonsoft.Json;

namespace FightTimeLine.DataModels
{
     /// <summary>
     /// A boss attack of a catalog: what the attack is, without a time. Only these fields are
     /// read from a request, so nothing else a client sends is kept: no FFLogs data, no sync
     /// rule, no players.
     /// </summary>
     public class CatalogAttack
     {
          [JsonProperty("name")]
          public string Name { get; set; }
          /// <summary>The damage type: 0 unaspected, 1 physical, 2 magical, 3 both.</summary>
          [JsonProperty("type", NullValueHandling = NullValueHandling.Ignore)]
          public int? Type { get; set; }
          [JsonProperty("tags", NullValueHandling = NullValueHandling.Ignore)]
          public List<string> Tags { get; set; }
          /// <summary>Who it hits: raidwide, targeted or stack.</summary>
          [JsonProperty("hitPattern", NullValueHandling = NullValueHandling.Ignore)]
          public string HitPattern { get; set; }
          /// <summary>
          /// The groups a targeted or stack attack hits (@target, @tanks, @healers, @dps). The
          /// players of a plan are that plan's own and are left out, as in a boss template.
          /// </summary>
          [JsonProperty("hitTargets", NullValueHandling = NullValueHandling.Ignore)]
          public List<string> HitTargets { get; set; }
          [JsonProperty("source", NullValueHandling = NullValueHandling.Ignore)]
          public string Source { get; set; }
          [JsonProperty("rawDamage", NullValueHandling = NullValueHandling.Ignore)]
          public long? RawDamage { get; set; }
          [JsonProperty("untargetable", NullValueHandling = NullValueHandling.Ignore)]
          public bool? Untargetable { get; set; }
          [JsonProperty("color", NullValueHandling = NullValueHandling.Ignore)]
          public string Color { get; set; }
          [JsonProperty("description", NullValueHandling = NullValueHandling.Ignore)]
          public string Description { get; set; }
     }

     /// <summary>An attack of a sequence: what it is, and how long after the first attack it comes.</summary>
     public class CatalogSequenceAttack
     {
          /// <summary>Whole seconds after the first attack of the sequence; 0 for the first.</summary>
          [JsonProperty("at")]
          public int At { get; set; }
          [JsonProperty("attack")]
          public CatalogAttack Attack { get; set; }
     }

     /// <summary>
     /// A sequence of a catalog: a named run of attacks with the time between them, placed in a
     /// plan as one unit. A catalog has each name once.
     /// </summary>
     public class CatalogSequence
     {
          [JsonProperty("name")]
          public string Name { get; set; }
          /// <summary>In the order of their time.</summary>
          [JsonProperty("attacks")]
          public List<CatalogSequenceAttack> Attacks { get; set; }
     }

     /// <summary>A catalog as it is saved and read whole.</summary>
     public class AttackCatalogData
     {
          [JsonProperty("id")]
          public string Id { get; set; }
          [JsonProperty("name")]
          public string Name { get; set; }
          /// <summary>The owner. Read only: a saved catalog belongs to whoever is signed in.</summary>
          [JsonProperty("owner")]
          public string Owner { get; set; }
          [JsonProperty("isPrivate")]
          public bool IsPrivate { get; set; }
          [JsonProperty("game")]
          public string Game { get; set; }
          /// <summary>The boss: the id of its encounter. Set when the catalog is made, not changed after.</summary>
          [JsonProperty("ref")]
          public long Reference { get; set; }
          [JsonProperty("attacks")]
          public List<CatalogAttack> Attacks { get; set; }
          /// <summary>Its sequences of attacks; left out when it has none.</summary>
          [JsonProperty("sequences", NullValueHandling = NullValueHandling.Ignore)]
          public List<CatalogSequence> Sequences { get; set; }
          /// <summary>Whether the catalog is the caller's own, to change. Read only.</summary>
          [JsonProperty("mine")]
          public bool Mine { get; set; }
          [JsonProperty("createDate")]
          public DateTimeOffset CreateDate { get; set; }
          [JsonProperty("modifiedDate")]
          public DateTimeOffset ModifiedDate { get; set; }
     }

     /// <summary>A catalog in a list: without its attacks.</summary>
     public class AttackCatalogSummary
     {
          [JsonProperty("id")]
          public string Id { get; set; }
          [JsonProperty("name")]
          public string Name { get; set; }
          [JsonProperty("owner")]
          public string Owner { get; set; }
          [JsonProperty("isPrivate")]
          public bool IsPrivate { get; set; }
          [JsonProperty("game")]
          public string Game { get; set; }
          [JsonProperty("ref")]
          public long Reference { get; set; }
          /// <summary>How many attacks it has.</summary>
          [JsonProperty("attackCount")]
          public int AttackCount { get; set; }
          /// <summary>How many sequences it has.</summary>
          [JsonProperty("sequenceCount")]
          public int SequenceCount { get; set; }
          [JsonProperty("mine")]
          public bool Mine { get; set; }
          /// <summary>Its owner, or an administrator, may remove it.</summary>
          [JsonProperty("canRemove")]
          public bool CanRemove { get; set; }
          [JsonProperty("createDate")]
          public DateTimeOffset CreateDate { get; set; }
          [JsonProperty("modifiedDate")]
          public DateTimeOffset ModifiedDate { get; set; }
     }

     /// <summary>Why a catalog was not saved. The page shows a text for each.</summary>
     public class AttackCatalogProblem
     {
          /// <summary>
          /// nameRequired, nameTooLong, gameRequired, bossRequired, attacksRequired, tooManyAttacks,
          /// attackNameRequired, attackTooLong, tooManyTags, tooManyCatalogs, tooManySequences,
          /// sequenceNameRequired, sequenceNameTooLong, sequenceAttacksRequired, sequenceTooLong.
          /// </summary>
          [JsonProperty("problem")]
          public string Problem { get; set; }
          /// <summary>
          /// The place of the attack it is about, from 0: among the attacks sent, or among those
          /// of the sequence when <see cref="Sequence"/> is given. None for the catalog itself.
          /// </summary>
          [JsonProperty("attack", NullValueHandling = NullValueHandling.Ignore)]
          public int? Attack { get; set; }
          /// <summary>The place of the sequence it is about among those sent, from 0; none otherwise.</summary>
          [JsonProperty("sequence", NullValueHandling = NullValueHandling.Ignore)]
          public int? Sequence { get; set; }
     }

     /// <summary>
     /// What a catalog may hold. A public catalog is shown to everyone, so the server keeps only
     /// what it knows and bounds every text; the limits are far above what a fight needs.
     /// </summary>
     public static class AttackCatalogRules
     {
          public const int MaxAttacks = 300;
          public const int MaxAttackNameLength = 120;
          public const int MaxTags = 20;
          public const int MaxTagLength = 50;
          public const int MaxSourceLength = 120;
          public const int MaxDescriptionLength = 2000;
          public const long MaxRawDamage = 100_000_000_000;
          public const int MaxSequences = 50;
          public const int MaxSequenceNameLength = 100;
          public const int MaxSequenceAttacks = 100;
          /// <summary>The last second of a plan's timeline: no attack of a sequence comes later after its first.</summary>
          public const int MaxSequenceSecond = 59 * 60 + 59;
          /// <summary>How many catalogs an account may have: a bound on what one account can store.</summary>
          public const int MaxCatalogsPerUser = 200;
          /// <summary>
          /// The largest request that saves a catalog, in bytes: 300 attacks with every text at its
          /// limit fit. Sequences count against the same bound, so a catalog cannot hold every
          /// sequence at its limit with long descriptions: the request is refused first.
          /// </summary>
          public const int MaxRequestBytes = 1024 * 1024;

          public static readonly IReadOnlyCollection<string> HitPatterns = new[] { "raidwide", "targeted", "stack" };
          public static readonly IReadOnlyCollection<string> HitGroups = new[] { "@target", "@tanks", "@healers", "@dps" };

          /// <summary>A colour is a name of the site's palette or a hex colour: nothing that could be more than a colour.</summary>
          private static readonly Regex ColorPattern = new Regex("^#?[A-Za-z0-9_-]{1,31}$", RegexOptions.CultureInvariant);

          private static readonly JsonSerializerSettings Json = new JsonSerializerSettings
          {
               NullValueHandling = NullValueHandling.Ignore
          };

          /// <summary>
          /// The catalog as it is kept: texts trimmed, what is empty or unknown left out. Returns
          /// the problem that stops it from being saved, or null. A catalog needs something in
          /// it: an attack, or a sequence.
          /// </summary>
          public static AttackCatalogProblem Normalize(AttackCatalogData catalog, out List<CatalogAttack> attacks,
               out List<CatalogSequence> sequences)
          {
               attacks = new List<CatalogAttack>();
               sequences = new List<CatalogSequence>();
               if (catalog == null)
                    return Problem("attacksRequired");

               catalog.Name = catalog.Name?.Trim();
               catalog.Game = catalog.Game?.Trim();
               if (string.IsNullOrEmpty(catalog.Name))
                    return Problem("nameRequired");
               if (catalog.Name.Length > AttackCatalogEntity.MaxNameLength)
                    return Problem("nameTooLong");
               if (string.IsNullOrEmpty(catalog.Game) || catalog.Game.Length > AttackCatalogEntity.MaxGameLength)
                    return Problem("gameRequired");
               if (catalog.Reference <= 0)
                    return Problem("bossRequired");
               var sent = catalog.Attacks ?? new List<CatalogAttack>();
               var sentSequences = catalog.Sequences ?? new List<CatalogSequence>();
               if (sent.Count == 0 && sentSequences.Count == 0)
                    return Problem("attacksRequired");
               if (sent.Count > MaxAttacks)
                    return Problem("tooManyAttacks");
               if (sentSequences.Count > MaxSequences)
                    return Problem("tooManySequences");

               for (var i = 0; i < sent.Count; i++)
               {
                    var problem = Normalize(sent[i], out var attack);
                    if (problem != null)
                         return Problem(problem, i);
                    attacks.Add(attack);
               }

               for (var i = 0; i < sentSequences.Count; i++)
               {
                    var problem = Normalize(sentSequences[i], i, out var sequence);
                    if (problem != null)
                         return problem;
                    // a catalog has each name once: a later one of the same name takes its place
                    sequences.RemoveAll(kept => string.Equals(kept.Name, sequence.Name, StringComparison.OrdinalIgnoreCase));
                    sequences.Add(sequence);
               }

               return null;
          }

          /// <summary>
          /// The sequence as it is kept: its attacks as a catalog keeps any attack, in the order
          /// of their time and counted from the first one.
          /// </summary>
          private static AttackCatalogProblem Normalize(CatalogSequence sent, int index, out CatalogSequence sequence)
          {
               sequence = null;
               var name = sent?.Name?.Trim();
               if (string.IsNullOrEmpty(name))
                    return SequenceProblem("sequenceNameRequired", index);
               if (name.Length > MaxSequenceNameLength)
                    return SequenceProblem("sequenceNameTooLong", index);
               var sentAttacks = sent.Attacks ?? new List<CatalogSequenceAttack>();
               if (sentAttacks.Count == 0)
                    return SequenceProblem("sequenceAttacksRequired", index);
               if (sentAttacks.Count > MaxSequenceAttacks)
                    return SequenceProblem("sequenceTooLong", index);

               var attacks = new List<CatalogSequenceAttack>();
               for (var i = 0; i < sentAttacks.Count; i++)
               {
                    var problem = Normalize(sentAttacks[i]?.Attack, out var attack);
                    if (problem != null)
                         return SequenceProblem(problem, index, i);
                    attacks.Add(new CatalogSequenceAttack
                    {
                         At = Math.Clamp(sentAttacks[i].At, 0, MaxSequenceSecond),
                         Attack = attack
                    });
               }

               // OrderBy keeps the order sent for attacks of the same second
               attacks = attacks.OrderBy(attack => attack.At).ToList();
               var first = attacks[0].At;
               attacks.ForEach(attack => attack.At -= first);
               sequence = new CatalogSequence { Name = name, Attacks = attacks };
               return null;
          }

          private static string Normalize(CatalogAttack sent, out CatalogAttack attack)
          {
               attack = null;
               var name = sent?.Name?.Trim();
               if (string.IsNullOrEmpty(name))
                    return "attackNameRequired";
               var source = Text(sent.Source);
               var description = Text(sent.Description);
               if (name.Length > MaxAttackNameLength || source?.Length > MaxSourceLength ||
                   description?.Length > MaxDescriptionLength)
                    return "attackTooLong";

               var tags = (sent.Tags ?? new List<string>())
                    .Select(Text)
                    .Where(tag => tag != null)
                    .Distinct(StringComparer.Ordinal)
                    .ToList();
               if (tags.Count > MaxTags)
                    return "tooManyTags";
               if (tags.Any(tag => tag.Length > MaxTagLength))
                    return "attackTooLong";

               var pattern = HitPatterns.Contains(sent.HitPattern) ? sent.HitPattern : null;
               // the groups only: a player is of one plan, and not something to publish
               var targets = pattern == null || pattern == "raidwide"
                    ? new List<string>()
                    : (sent.HitTargets ?? new List<string>()).Where(HitGroups.Contains).Distinct().ToList();
               var color = Text(sent.Color);

               attack = new CatalogAttack
               {
                    Name = name,
                    Type = sent.Type is >= 0 and <= 3 ? sent.Type : null,
                    Tags = tags.Count > 0 ? tags : null,
                    HitPattern = pattern,
                    HitTargets = targets.Count > 0 ? targets : null,
                    Source = source,
                    RawDamage = sent.RawDamage is > 0 and <= MaxRawDamage ? sent.RawDamage : null,
                    Untargetable = sent.Untargetable == true ? true : null,
                    Color = color != null && ColorPattern.IsMatch(color) ? color : null,
                    Description = description
               };
               return null;
          }

          public static string Serialize(IReadOnlyCollection<CatalogAttack> attacks) =>
               JsonConvert.SerializeObject(attacks, Json);

          /// <summary>The attacks of a stored catalog; none for what cannot be read.</summary>
          public static List<CatalogAttack> Deserialize(string data)
          {
               if (string.IsNullOrWhiteSpace(data))
                    return new List<CatalogAttack>();
               try
               {
                    return JsonConvert.DeserializeObject<List<CatalogAttack>>(data) ?? new List<CatalogAttack>();
               }
               catch (JsonException)
               {
                    return new List<CatalogAttack>();
               }
          }

          private static string Text(string value)
          {
               var trimmed = value?.Trim();
               return string.IsNullOrEmpty(trimmed) ? null : trimmed;
          }

          public static string Serialize(IReadOnlyCollection<CatalogSequence> sequences) =>
               JsonConvert.SerializeObject(sequences, Json);

          /// <summary>The sequences of a stored catalog; none for a catalog without them and for what cannot be read.</summary>
          public static List<CatalogSequence> DeserializeSequences(string data)
          {
               if (string.IsNullOrWhiteSpace(data))
                    return new List<CatalogSequence>();
               try
               {
                    return JsonConvert.DeserializeObject<List<CatalogSequence>>(data) ?? new List<CatalogSequence>();
               }
               catch (JsonException)
               {
                    return new List<CatalogSequence>();
               }
          }

          private static AttackCatalogProblem Problem(string problem, int? attack = null) =>
               new AttackCatalogProblem { Problem = problem, Attack = attack };

          private static AttackCatalogProblem SequenceProblem(string problem, int sequence, int? attack = null) =>
               new AttackCatalogProblem { Problem = problem, Sequence = sequence, Attack = attack };
     }
}
