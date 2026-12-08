using System;
using System.ComponentModel;
using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;
using Microsoft.EntityFrameworkCore;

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
          public DateTimeOffset? CreateDate { get; set; }
          public DateTimeOffset? ModifiedDate { get; set; }
     }

     // GoogleSubject and its index are created with a new database only (there are no
     // migrations): on a database that exists they are created by hand,
     //   ALTER TABLE Users ADD COLUMN GoogleSubject varchar(255) NULL;
     //   CREATE UNIQUE INDEX IX_Users_GoogleSubject ON Users (GoogleSubject);
     // A unique index lets any number of rows have no Google account (NULL).
     // PasswordHash, the same way,
     //   ALTER TABLE Users ADD COLUMN PasswordHash varchar(255) NULL;
     // and the unique index of Name, which needs a column of a set length. Names used twice,
     // or too long, have to be found and dealt with first: these two have to return nothing,
     //   SELECT Name, COUNT(*) FROM Users GROUP BY Name HAVING COUNT(*) > 1;
     //   SELECT Id, Name FROM Users WHERE CHAR_LENGTH(Name) > 255;
     // then
     //   ALTER TABLE Users MODIFY Name varchar(255) NULL;
     //   CREATE UNIQUE INDEX IX_Users_Name ON Users (Name);
     // MySQL compares names as the collation of the column does (in most, "Alice" is "alice"),
     // in the index as in the query that finds names used twice.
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
          /// The password as it was kept before passwords were hashed, in plain text. It is
          /// replaced by <see cref="PasswordHash"/> at the next login or by
          /// LegacyPasswordMigration, and is null after that. New accounts never have it.
          /// </summary>
          public string Password { get; set; }
          /// <summary>
          /// The password, hashed with PBKDF2 (see UserPasswords). Null for an account made with
          /// Google that has no password, and for an account not migrated yet.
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

     // The commands of a fight are read by fight and id. The index is created with a new
     // database only (there are no migrations): on a database that exists it is created by hand,
     //   CREATE INDEX IX_Commands_Fight_Id ON Commands (Fight, Id);
     // and, for the fights themselves,
     //   CREATE INDEX IX_Fights_Identifier ON Fights (Identifier);
     [Table("Commands")]
     [Index(nameof(Fight), nameof(Id))]
     public class CommandEntity
     {
          [Key]
          public int Id { get; set; }
          public Guid Fight { get; set; }
          public string UserName { get; set; }
          public DateTimeOffset DateCreated { get; set; }
          public string Body { get; set; }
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

     public interface IFightTimelineDbContext
     {
          DbSet<BossEntity> Bosses { get; set; }
          DbSet<FightEntity> Fights { get; set; }
          DbSet<UserEntity> Users { get; set; }
          DbSet<CommandEntity> Commands { get; set; }
          DbSet<SessionEntity> Sessions { get; set; }
     }


     public class FightTimelineDataContext : DbContext, IFightTimelineDbContext
     {
          public DbSet<BossEntity> Bosses { get; set; }
          public DbSet<FightEntity> Fights { get; set; }
          public DbSet<UserEntity> Users { get; set; }
          public DbSet<CommandEntity> Commands { get; set; }
          public DbSet<SessionEntity> Sessions { get; set; }

          public FightTimelineDataContext(DbContextOptions options) : base(options)
          {
          }
     }
}