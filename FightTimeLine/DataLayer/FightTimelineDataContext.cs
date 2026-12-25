using System;
using System.ComponentModel;
using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;
using Microsoft.AspNetCore.DataProtection.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage.ValueConversion;

namespace FightTimeLine.DataLayer
{
     [Table("Bosses")]
     public class BossEntity
     {
          [Key]
          public int Id { get; set; }
          public Guid Identifier { get; set; }
          public string Name { get; set; }
          public string UserName { get; set; }
          public bool IsPrivate { get; set; }
          public string Data { get; set; }
          public long? Reference { get; set; }
          [DefaultValue("ffxiv")]
          public string Game { get; set; }
          public DateTimeOffset? CreateDate { get; set; }
          public DateTimeOffset? ModifiedDate { get; set; }
     }

     [Table("Fights")]
     [Index(nameof(Identifier))]
     public class FightEntity
     {
          [Key]
          public int Id { get; set; }
          public Guid Identifier { get; set; }
          public string Name { get; set; }
          public string UserName { get; set; }
          public string Data { get; set; }
          [DefaultValue("ffxiv")]
          public string Game { get; set; }
          [DefaultValue(true)]
          public bool? IsDraft { get; set; }
          /// <summary>
          /// Only the owner and the editors (<see cref="PlanEditorEntity"/>) change the plan; for
          /// everyone else it is view-only. Null, as in every plan stored before, is false: anyone
          /// with the link changes it. PlanAccess says when it counts.
          /// </summary>
          public bool? EditorsOnly { get; set; }
          public DateTimeOffset? CreateDate { get; set; }
          public DateTimeOffset? ModifiedDate { get; set; }
     }

     // The schema is changed with migrations (DataLayer/Migrations, see its README). Everything
     // here but the Password column is in the first one, which a database made before migrations
     // has to have already: the statements that were run by hand for it are what SchemaMigrator
     // reports for a database that lacks one.
     // A unique index lets any number of rows have no Google account (NULL).
     // The unique index of Name needs a column of a set length. MySQL compares names as the
     // collation of the column does (in most, "Alice" is "alice"), in the index as in a query.
     // Still by hand, as it needs a look at the data first: the Password column, which kept
     // passwords in plain text before they were hashed, is dropped once no row has one
     // (SELECT COUNT(*) FROM Users WHERE Password IS NOT NULL; is 0),
     //   ALTER TABLE Users DROP COLUMN Password;
     // No migration drops it: a database made since never had it.
     [Table("Users")]
     [Index(nameof(GoogleSubject), IsUnique = true)]
     [Index(nameof(Name), IsUnique = true)]
     public class UserEntity
     {
          public const int MaxNameLength = 255;

          [Key]
          public int Id { get; set; }
          /// <summary>
          /// Unique: the account is found by its name, at login and from the token. Registering
          /// checks it first; the index refuses a name registered at the same time.
          /// </summary>
          [MaxLength(MaxNameLength)]
          public string Name { get; set; }
          /// <summary>
          /// The password, hashed with PBKDF2 (see UserPasswords). Null for an account made with
          /// Google that has no password.
          /// </summary>
          [MaxLength(255)]
          public string PasswordHash { get; set; }
          [DefaultValue(false)]
          public bool IsAdmin { get; set; }
          /// <summary>
          /// The "sub" of the Google account linked to this one: the only thing kept from Google.
          /// It is stable for the account, unlike its email address.
          /// A concurrency token: linking saves it only while it is still the one read, so that
          /// two Google accounts linked at the same time do not both succeed, the later one kept.
          /// </summary>
          [MaxLength(255)]
          [ConcurrencyCheck]
          public string GoogleSubject { get; set; }
     }

     // The commands of a fight are read by fight and id, hence the index of the two.
     // Origin and Number: commands stored before them, and those of clients that send no
     // editing session, have NULL there, and a unique index lets any number of rows have NULL.
     [Table("Commands")]
     [Index(nameof(Fight), nameof(Id))]
     [Index(nameof(Fight), nameof(Origin), nameof(Number), IsUnique = true)]
     public class CommandEntity
     {
          [Key]
          public int Id { get; set; }
          public Guid Fight { get; set; }
          public string UserName { get; set; }
          public DateTimeOffset DateCreated { get; set; }
          public string Body { get; set; }
          /// <summary>
          /// The editing session that made the command. With <see cref="Number"/> it tells a
          /// batch sent again from one sent for the first time, also after a restart.
          /// </summary>
          [MaxLength(64)]
          public string Origin { get; set; }
          /// <summary>Number of the command among those of its editing session.</summary>
          public int? Number { get; set; }
     }

     [Table("Sessions")]
     public class SessionEntity
     {
          [Key]
          public int Id { get; set; }
          public Guid Fight { get; set; }
          public string UserName { get; set; }
          public string UserId { get; set; }
          public DateTimeOffset? LastTouched { get; set; }
     }

     /// <summary>
     /// A named set of boss attacks of one boss, kept apart from any plan: what each attack is,
     /// without a time. Its owner saves and changes it; a public one is read by everyone, who
     /// can use it and save a copy of their own.
     /// </summary>
     [Table("AttackCatalogs")]
     [Index(nameof(Identifier), IsUnique = true)]
     [Index(nameof(Game), nameof(Reference))]
     [Index(nameof(UserName))]
     public class AttackCatalogEntity
     {
          public const int MaxNameLength = 100;
          public const int MaxGameLength = 32;

          [Key]
          public int Id { get; set; }
          public Guid Identifier { get; set; }
          [Required]
          [MaxLength(MaxNameLength)]
          public string Name { get; set; }
          /// <summary>The owner: the account signed in when the catalog was made, never a name a client sent.</summary>
          [Required]
          [MaxLength(UserEntity.MaxNameLength)]
          public string UserName { get; set; }
          public bool IsPrivate { get; set; }
          [Required]
          [MaxLength(MaxGameLength)]
          public string Game { get; set; }
          /// <summary>The boss: the id of its encounter, as a boss template has it.</summary>
          public long Reference { get; set; }
          /// <summary>
          /// The attacks, as JSON the server wrote itself from what it accepted (see
          /// AttackCatalogRules): no players, no FFLogs data, nothing a client added on its own.
          /// </summary>
          [Required]
          public string Data { get; set; }
          /// <summary>How many attacks <see cref="Data"/> holds, so that a list need not read it.</summary>
          public int AttackCount { get; set; }
          /// <summary>
          /// The sequences of attacks, as JSON the server wrote itself from what it accepted (see
          /// AttackCatalogRules); null for a catalog that has none.
          /// </summary>
          public string Sequences { get; set; }
          /// <summary>How many sequences <see cref="Sequences"/> holds, so that a list need not read it.</summary>
          public int SequenceCount { get; set; }
          public DateTimeOffset CreateDate { get; set; }
          public DateTimeOffset ModifiedDate { get; set; }
     }

     /// <summary>
     /// A named version of a saved plan: the whole plan as Save writes it, kept as it was when the
     /// version was made. Its owner makes, renames and deletes versions; anyone who can open the
     /// plan reads them. They go with the plan, and with the account of its owner.
     /// </summary>
     [Table("PlanVersions")]
     [Index(nameof(Identifier), IsUnique = true)]
     [Index(nameof(Fight))]
     public class PlanVersionEntity
     {
          public const int MaxNameLength = 100;

          [Key]
          public int Id { get; set; }
          public Guid Identifier { get; set; }
          /// <summary>The plan: the Identifier of its fight.</summary>
          public Guid Fight { get; set; }
          [Required]
          [MaxLength(MaxNameLength)]
          public string Name { get; set; }
          /// <summary>Who made it: the account signed in then, never a name a client sent.</summary>
          [Required]
          [MaxLength(UserEntity.MaxNameLength)]
          public string UserName { get; set; }
          /// <summary>The plan as JSON, in the format of a saved plan (FightEntity.Data).</summary>
          [Required]
          public string Data { get; set; }
          /// <summary>Made by the site, as the plan before a version was restored over it.</summary>
          public bool Automatic { get; set; }
          public DateTimeOffset CreateDate { get; set; }
     }

     /// <summary>
     /// An editor of a plan: an account its owner lets change it while the plan is set to Only
     /// editors. The owner adds it by its name, or it opened an invite link. It goes with the
     /// plan, and with either account.
     /// </summary>
     [Table("PlanEditors")]
     [Index(nameof(Fight), nameof(UserName), IsUnique = true)]
     [Index(nameof(UserName))]
     public class PlanEditorEntity
     {
          [Key]
          public int Id { get; set; }
          /// <summary>The plan: the Identifier of its fight.</summary>
          public Guid Fight { get; set; }
          /// <summary>The name of the account as the Users table has it, never as someone typed it.</summary>
          [Required]
          [MaxLength(UserEntity.MaxNameLength)]
          public string UserName { get; set; }
          public DateTimeOffset AddedDate { get; set; }
     }

     /// <summary>
     /// An invite link of a plan: whoever opens it signed in, before it ends, becomes an editor.
     /// It goes once it has ended (the next time the plan's invites are used), and with the plan.
     /// </summary>
     [Table("PlanInvites")]
     [Index(nameof(Identifier), IsUnique = true)]
     [Index(nameof(TokenHash), IsUnique = true)]
     [Index(nameof(Fight))]
     public class PlanInviteEntity
     {
          [Key]
          public int Id { get; set; }
          public Guid Identifier { get; set; }
          /// <summary>The plan: the Identifier of its fight.</summary>
          public Guid Fight { get; set; }
          /// <summary>
          /// The SHA-256 of the link's token, as lower-case hex. The token itself is never stored:
          /// whoever reads this table cannot make the link again.
          /// </summary>
          [Required]
          [MaxLength(64)]
          public string TokenHash { get; set; }
          public DateTimeOffset CreateDate { get; set; }
          public DateTimeOffset ExpireDate { get; set; }
     }

     /// <summary>
     /// A published plan: a frozen copy of a saved plan, under an id of its own. Everyone opens it
     /// and nobody changes it: its owner publishes the plan again to update it, or unpublishes it.
     /// It outlives the plan it was made from, and goes with the account of its owner.
     /// </summary>
     [Table("PublishedPlans")]
     [Index(nameof(Identifier), IsUnique = true)]
     [Index(nameof(Source), IsUnique = true)]
     [Index(nameof(UserName))]
     [Index(nameof(Game), nameof(Reference))]
     public class PublishedPlanEntity
     {
          public const int MaxTitleLength = 100;
          public const int MaxDescriptionLength = 500;
          public const int MaxFightNameLength = 100;
          public const int MaxJobsLength = 255;
          public const int MaxRemovedReasonLength = 500;

          [Key]
          public int Id { get; set; }
          /// <summary>The copy's own id: its link. Never the id of the plan, whose link is the key to that.</summary>
          public Guid Identifier { get; set; }
          /// <summary>
          /// The Identifier of the fight it was published from. Told to nobody: a plan can be one
          /// that anyone with its link changes.
          /// </summary>
          public Guid Source { get; set; }
          /// <summary>The owner: the account signed in when it was published, never a name a client sent.</summary>
          [Required]
          [MaxLength(UserEntity.MaxNameLength)]
          public string UserName { get; set; }
          [Required]
          [MaxLength(MaxTitleLength)]
          public string Title { get; set; }
          [MaxLength(MaxDescriptionLength)]
          public string Description { get; set; }
          [Required]
          [MaxLength(AttackCatalogEntity.MaxGameLength)]
          public string Game { get; set; }
          /// <summary>The fight in the game: the id of its encounter on FFLogs, as a catalog has it.</summary>
          public long Reference { get; set; }
          [Required]
          [MaxLength(MaxFightNameLength)]
          public string FightName { get; set; }
          /// <summary>
          /// The jobs and role slots of the party in their order, with a comma before the first and
          /// after the last (",WAR,DRK,Tank,"): a job is found as LIKE '%,WAR,%'.
          /// </summary>
          [Required]
          [MaxLength(MaxJobsLength)]
          public string Jobs { get; set; }
          public int Level { get; set; }
          /// <summary>How many boss attacks the plan has.</summary>
          public int Attacks { get; set; }
          /// <summary>How long the fight is, in seconds.</summary>
          public int Length { get; set; }
          /// <summary>The plan as JSON, in the format of a saved plan, without the names in it (see PublishedPlanRules).</summary>
          [Required]
          public string Data { get; set; }
          /// <summary>
          /// How many accounts like it: the rows of <see cref="PlanLikeEntity"/>, so that a list can
          /// be sorted without counting them. A concurrency token: two likes at the same time do not
          /// both write the same number.
          /// </summary>
          [ConcurrencyCheck]
          public int Likes { get; set; }
          /// <summary>When it was first published.</summary>
          public DateTimeOffset CreateDate { get; set; }
          /// <summary>When it was last published or updated.</summary>
          public DateTimeOffset ModifiedDate { get; set; }
          /// <summary>Why a moderator removed it, for its owner to read.</summary>
          [MaxLength(MaxRemovedReasonLength)]
          public string RemovedReason { get; set; }
          /// <summary>When a moderator removed it: only its owner and the administrators still see it. Null: it is published.</summary>
          public DateTimeOffset? RemovedDate { get; set; }
     }

     /// <summary>An account likes a published plan. It goes with the plan, and with either account.</summary>
     [Table("PlanLikes")]
     [Index(nameof(Plan), nameof(UserName), IsUnique = true)]
     [Index(nameof(UserName))]
     public class PlanLikeEntity
     {
          [Key]
          public int Id { get; set; }
          /// <summary>The Identifier of the published plan.</summary>
          public Guid Plan { get; set; }
          [Required]
          [MaxLength(UserEntity.MaxNameLength)]
          public string UserName { get; set; }
          public DateTimeOffset CreateDate { get; set; }
     }

     /// <summary>An account bookmarked a published plan. It goes with the plan, and with either account.</summary>
     [Table("PlanBookmarks")]
     [Index(nameof(Plan), nameof(UserName), IsUnique = true)]
     [Index(nameof(UserName))]
     public class PlanBookmarkEntity
     {
          [Key]
          public int Id { get; set; }
          /// <summary>The Identifier of the published plan.</summary>
          public Guid Plan { get; set; }
          [Required]
          [MaxLength(UserEntity.MaxNameLength)]
          public string UserName { get; set; }
          public DateTimeOffset CreateDate { get; set; }
          /// <summary>When the account last opened the plan: one updated after that is marked in its list.</summary>
          public DateTimeOffset SeenDate { get; set; }
     }

     /// <summary>
     /// A published rotation: a frozen copy of a rotation of the rotation planner, under an id of
     /// its own. The rotation itself is in its owner's browser only. Everyone opens the copy and
     /// nobody changes it: its owner puts another one in its place, or unpublishes it. It goes with
     /// the account of its owner.
     /// </summary>
     [Table("PublishedRotations")]
     [Index(nameof(Identifier), IsUnique = true)]
     [Index(nameof(UserName))]
     [Index(nameof(Job))]
     public class PublishedRotationEntity
     {
          public const int MaxTitleLength = 80;
          public const int MaxDescriptionLength = 500;
          public const int MaxJobLength = 8;
          public const int MaxRemovedReasonLength = 500;

          [Key]
          public int Id { get; set; }
          /// <summary>The copy's own id: its link.</summary>
          public Guid Identifier { get; set; }
          /// <summary>The owner: the account signed in when it was published, never a name a client sent.</summary>
          [Required]
          [MaxLength(UserEntity.MaxNameLength)]
          public string UserName { get; set; }
          [Required]
          [MaxLength(MaxTitleLength)]
          public string Title { get; set; }
          [MaxLength(MaxDescriptionLength)]
          public string Description { get; set; }
          /// <summary>The three letters of the job (DRK).</summary>
          [Required]
          [MaxLength(MaxJobLength)]
          public string Job { get; set; }
          public int Level { get; set; }
          /// <summary>
          /// The rotation as JSON, in the format of the rotation planner, without the link of its
          /// gear set (see PublishedRotationRules).
          /// </summary>
          [Required]
          public string Data { get; set; }
          /// <summary>
          /// The icons of its first abilities, as JSON the server wrote itself from what it accepted
          /// (see PublishedRotationRules), so that a list need not read <see cref="Data"/>.
          /// </summary>
          [Required]
          public string Preview { get; set; }
          /// <summary>
          /// Potency a second. This and the numbers below are the owner's browser's own: the server
          /// cannot check them, and sorts by none of them.
          /// </summary>
          public double Pps { get; set; }
          /// <summary>The GCD in hundredths of a second.</summary>
          public int Gcd { get; set; }
          /// <summary>How long the opener is, in seconds; the whole rotation when it has no loop.</summary>
          public int Opener { get; set; }
          /// <summary>How long one pass of the loop is, in seconds; 0 without a loop.</summary>
          public int Loop { get; set; }
          /// <summary>Party buffs are counted in <see cref="Pps"/>.</summary>
          public bool Buffs { get; set; }
          /// <summary>
          /// How many accounts like it: the rows of <see cref="RotationLikeEntity"/>, so that a list
          /// can be sorted without counting them. A concurrency token: two likes at the same time do
          /// not both write the same number.
          /// </summary>
          [ConcurrencyCheck]
          public int Likes { get; set; }
          /// <summary>When it was first published.</summary>
          public DateTimeOffset CreateDate { get; set; }
          /// <summary>When it was last published or updated.</summary>
          public DateTimeOffset ModifiedDate { get; set; }
          /// <summary>Why a moderator removed it, for its owner to read.</summary>
          [MaxLength(MaxRemovedReasonLength)]
          public string RemovedReason { get; set; }
          /// <summary>When a moderator removed it: only its owner and the administrators still see it. Null: it is published.</summary>
          public DateTimeOffset? RemovedDate { get; set; }
     }

     /// <summary>An account likes a published rotation. It goes with the rotation, and with either account.</summary>
     [Table("RotationLikes")]
     [Index(nameof(Rotation), nameof(UserName), IsUnique = true)]
     [Index(nameof(UserName))]
     public class RotationLikeEntity
     {
          [Key]
          public int Id { get; set; }
          /// <summary>The Identifier of the published rotation.</summary>
          public Guid Rotation { get; set; }
          [Required]
          [MaxLength(UserEntity.MaxNameLength)]
          public string UserName { get; set; }
          public DateTimeOffset CreateDate { get; set; }
     }

     /// <summary>An account bookmarked a published rotation. It goes with the rotation, and with either account.</summary>
     [Table("RotationBookmarks")]
     [Index(nameof(Rotation), nameof(UserName), IsUnique = true)]
     [Index(nameof(UserName))]
     public class RotationBookmarkEntity
     {
          [Key]
          public int Id { get; set; }
          /// <summary>The Identifier of the published rotation.</summary>
          public Guid Rotation { get; set; }
          [Required]
          [MaxLength(UserEntity.MaxNameLength)]
          public string UserName { get; set; }
          public DateTimeOffset CreateDate { get; set; }
          /// <summary>When the account last opened the rotation: one updated after that is marked in its list.</summary>
          public DateTimeOffset SeenDate { get; set; }
     }

     public interface IFightTimelineDbContext
     {
          DbSet<BossEntity> Bosses { get; set; }
          DbSet<FightEntity> Fights { get; set; }
          DbSet<UserEntity> Users { get; set; }
          DbSet<CommandEntity> Commands { get; set; }
          DbSet<SessionEntity> Sessions { get; set; }
          DbSet<AttackCatalogEntity> AttackCatalogs { get; set; }
          DbSet<PlanVersionEntity> PlanVersions { get; set; }
          DbSet<PlanEditorEntity> PlanEditors { get; set; }
          DbSet<PlanInviteEntity> PlanInvites { get; set; }
          DbSet<PublishedPlanEntity> PublishedPlans { get; set; }
          DbSet<PlanLikeEntity> PlanLikes { get; set; }
          DbSet<PlanBookmarkEntity> PlanBookmarks { get; set; }
          DbSet<PublishedRotationEntity> PublishedRotations { get; set; }
          DbSet<RotationLikeEntity> RotationLikes { get; set; }
          DbSet<RotationBookmarkEntity> RotationBookmarks { get; set; }
     }


     public class FightTimelineDataContext : DbContext, IFightTimelineDbContext, IDataProtectionKeyContext
     {
          public DbSet<BossEntity> Bosses { get; set; }
          public DbSet<FightEntity> Fights { get; set; }
          public DbSet<UserEntity> Users { get; set; }
          public DbSet<CommandEntity> Commands { get; set; }
          public DbSet<SessionEntity> Sessions { get; set; }
          public DbSet<AttackCatalogEntity> AttackCatalogs { get; set; }
          public DbSet<PlanVersionEntity> PlanVersions { get; set; }
          public DbSet<PlanEditorEntity> PlanEditors { get; set; }
          public DbSet<PlanInviteEntity> PlanInvites { get; set; }
          public DbSet<PublishedPlanEntity> PublishedPlans { get; set; }
          public DbSet<PlanLikeEntity> PlanLikes { get; set; }
          public DbSet<PlanBookmarkEntity> PlanBookmarks { get; set; }
          public DbSet<PublishedRotationEntity> PublishedRotations { get; set; }
          public DbSet<RotationLikeEntity> RotationLikes { get; set; }
          public DbSet<RotationBookmarkEntity> RotationBookmarks { get; set; }

          /// <summary>
          /// The keys that encrypt the site's cookies (the FFLogs connection), shared by every
          /// instance and kept across restarts.
          /// The keys are stored as they are: whoever reads this table can read the cookies.
          /// </summary>
          public DbSet<DataProtectionKey> DataProtectionKeys { get; set; }

          public FightTimelineDataContext(DbContextOptions options) : base(options)
          {
               // Every save is one transaction. Left to itself, the MySQL provider ran a save of an
               // UPDATE followed by an INSERT without one: the like of a published rotation, where
               // the like's row then stayed when the count of likes, written first, was refused
               // (two likes at the same moment, see SchemaMigratorTests). Other saves of two
               // statements had one; which do is the provider's business, so it is asked for always.
               Database.AutoTransactionBehavior = AutoTransactionBehavior.Always;
          }

          protected override void ConfigureConventions(ModelConfigurationBuilder configurationBuilder)
          {
               // Times are kept in UTC in datetime(6), as Pomelo created and wrote them. The MySQL
               // provider of Oracle makes them datetime by default, and reads a DateTimeOffset to
               // the second only. Commands are read "since" a time the site gave out, which has to
               // be the time stored: so the times are read and written as UTC DateTime instead.
               configurationBuilder.Properties<DateTimeOffset>()
                    .HaveConversion<UtcDateTimeConverter>()
                    .HavePrecision(6);
          }

          private sealed class UtcDateTimeConverter : ValueConverter<DateTimeOffset, DateTime>
          {
               public UtcDateTimeConverter() : base(
                    value => value.UtcDateTime,
                    value => new DateTimeOffset(DateTime.SpecifyKind(value, DateTimeKind.Utc)))
               {
               }
          }
     }
}