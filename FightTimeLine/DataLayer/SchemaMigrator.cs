using System;
using System.Collections.Generic;
using System.Data;
using System.Data.Common;
using System.Linq;
using System.Text;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.EntityFrameworkCore.Migrations.Operations;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;

namespace FightTimeLine.DataLayer
{
     /// <summary>Where a database stands before its migrations are applied.</summary>
     public enum SchemaState
     {
          /// <summary>No table of the site: every migration is applied, the first one creates the tables.</summary>
          Empty,
          /// <summary>
          /// The tables are there and no migration is recorded: a database from before migrations,
          /// made by <c>EnsureCreated</c> and changed by hand since.
          /// </summary>
          BeforeMigrations,
          /// <summary>Migrations are recorded: the ones that are not are applied.</summary>
          Migrated
     }

     /// <summary>What <see cref="SchemaMigrator"/> found in a database, and what it would do or did.</summary>
     public sealed class SchemaReport
     {
          public string Database { get; init; }
          public string ServerVersion { get; init; }
          public SchemaState State { get; init; }
          /// <summary>Migrations the database records as applied.</summary>
          public IReadOnlyList<string> Applied { get; init; } = Array.Empty<string>();
          /// <summary>Migrations still to apply. For a database from before migrations, the first one is not among them.</summary>
          public IReadOnlyList<string> Pending { get; init; } = Array.Empty<string>();
          /// <summary>
          /// What a database from before migrations lacks of the first migration. While there is
          /// any, nothing is recorded and nothing is applied.
          /// </summary>
          public IReadOnlyList<string> Problems { get; init; } = Array.Empty<string>();
          /// <summary>The statements that would make up for <see cref="Problems"/>. They are never run from here.</summary>
          public IReadOnlyList<string> Repairs { get; init; } = Array.Empty<string>();
          /// <summary>Differences that stop nothing: another column type, a column the site does not know.</summary>
          public IReadOnlyList<string> Notes { get; init; } = Array.Empty<string>();

          public bool CanMigrate => Problems.Count == 0;

          public string Describe()
          {
               var text = new StringBuilder();
               text.AppendLine($"Database {Database} on MySQL {ServerVersion}: {Describe(State)}");
               text.AppendLine($"Applied migrations: {(Applied.Count == 0 ? "none" : string.Join(", ", Applied))}");
               text.AppendLine($"Pending migrations: {(Pending.Count == 0 ? "none" : string.Join(", ", Pending))}");
               Append(text, "Problems (nothing is applied while there is one)", Problems);
               Append(text, "Statements that would repair them (run by hand, after checking the data)", Repairs);
               Append(text, "Notes", Notes);
               return text.ToString().TrimEnd();
          }

          private static string Describe(SchemaState state) => state switch
          {
               SchemaState.Empty => "empty, every migration creates it",
               SchemaState.BeforeMigrations =>
                    $"made before migrations, to be recorded as {SchemaMigrator.BaselineMigration} once it has what that migration creates",
               _ => "under migrations"
          };

          private static void Append(StringBuilder text, string title, IReadOnlyList<string> lines)
          {
               if (lines.Count == 0) return;
               text.AppendLine(title + ":");
               foreach (var line in lines)
                    text.AppendLine("  " + line);
          }
     }

     /// <summary>A database from before migrations lacks something the first migration creates.</summary>
     public sealed class SchemaMismatchException : Exception
     {
          public SchemaReport Report { get; }

          public SchemaMismatchException(SchemaReport report)
               : base("The database lacks what the site needs; nothing was changed.\n" + report.Describe())
          {
               Report = report;
          }
     }

     /// <summary>
     /// Brings a database to the schema of the site with its migrations (DataLayer/Migrations).
     /// A new database gets every migration. A database from before migrations already has the
     /// tables of the first one: it is checked against that migration, the migration is recorded
     /// as applied without running it, and the later ones are applied. Instances that start at
     /// the same time take a lock of the MySQL server, so one of them migrates and the others
     /// wait and find nothing left to do.
     /// </summary>
     public static class SchemaMigrator
     {
          /// <summary>
          /// The first migration: the schema as <c>EnsureCreated</c> made it when migrations were
          /// introduced. A database that has its tables is not sent through it again.
          /// </summary>
          public const string BaselineMigration = "20261212085748_Initial";

          /// <summary>How long an instance waits for another one that migrates.</summary>
          public static readonly TimeSpan LockTimeout = TimeSpan.FromMinutes(5);

          /// <summary>An index built on a table with many rows takes longer than the 30 seconds of a query.</summary>
          private static readonly TimeSpan CommandTimeout = TimeSpan.FromMinutes(10);

          private const string HistoryTable = "__EFMigrationsHistory";

          /// <summary>
          /// A context for migrating, apart from the pool of the site. It connects with
          /// <c>ConnectionStrings:Migrations</c> when there is one, so that the account that may
          /// change the schema can be another than the one the site reads and writes with.
          /// </summary>
          public static FightTimelineDataContext NewContext(IConfiguration configuration)
          {
               var connection = configuration.GetConnectionString("Migrations");
               if (string.IsNullOrWhiteSpace(connection))
                    connection = configuration.GetConnectionString("Default");
               return NewContext(connection);
          }

          public static FightTimelineDataContext NewContext(string connectionString)
          {
               var options = new DbContextOptionsBuilder<FightTimelineDataContext>()
                    .UseMySQL(connectionString, mysql => mysql.CommandTimeout((int)CommandTimeout.TotalSeconds))
                    .Options;
               return new FightTimelineDataContext(options);
          }

          /// <summary>What <see cref="Migrate"/> would do. Reads only.</summary>
          public static SchemaReport Inspect(FightTimelineDataContext context)
          {
               var opened = OpenConnection(context);
               try
               {
                    return InspectOpen(context);
               }
               finally
               {
                    if (opened) context.Database.CloseConnection();
               }
          }

          /// <summary>
          /// Applies the migrations the database lacks. Throws <see cref="SchemaMismatchException"/>,
          /// having changed nothing, for a database from before migrations that lacks something of
          /// the first migration.
          /// </summary>
          public static SchemaReport Migrate(FightTimelineDataContext context, ILogger logger)
          {
               var opened = OpenConnection(context);
               string lockName = null;
               try
               {
                    lockName = AcquireLock(context);
                    var before = InspectOpen(context);
                    if (!before.CanMigrate)
                         throw new SchemaMismatchException(before);

                    foreach (var note in before.Notes)
                         logger.LogWarning("Database schema: {Note}", note);

                    if (before.State == SchemaState.BeforeMigrations)
                    {
                         RecordBaseline(context);
                         logger.LogInformation(
                              "The database was made before migrations and has what {Migration} creates: recorded as applied",
                              BaselineMigration);
                    }

                    if (before.Pending.Count > 0)
                         logger.LogInformation("Applying migrations: {Migrations}", string.Join(", ", before.Pending));
                    context.Database.Migrate();

                    var after = InspectOpen(context);
                    if (before.Pending.Count > 0)
                         logger.LogInformation("The database is at {Migration}", after.Applied.LastOrDefault());
                    return after;
               }
               finally
               {
                    if (lockName != null) ReleaseLock(context, lockName);
                    if (opened) context.Database.CloseConnection();
               }
          }

          // ---------------------------------------------------------------- the state of a database

          private static SchemaReport InspectOpen(FightTimelineDataContext context)
          {
               var connection = context.Database.GetDbConnection();
               var (database, version) = Query(connection, "SELECT DATABASE(), VERSION()",
                    row => (Text(row, 0), Text(row, 1))).Single();

               var columns = Query(connection,
                    "SELECT TABLE_NAME, COLUMN_NAME, COLUMN_TYPE, IS_NULLABLE, COLUMN_DEFAULT, EXTRA " +
                    "FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() " +
                    "ORDER BY TABLE_NAME, ORDINAL_POSITION",
                    row => new ColumnRow(Text(row, 0), Text(row, 1), Text(row, 2), Text(row, 3) == "YES",
                         row.IsDBNull(4) ? null : Text(row, 4), Text(row, 5)));
               var indexParts = Query(connection,
                    "SELECT TABLE_NAME, INDEX_NAME, NON_UNIQUE, COLUMN_NAME " +
                    "FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() " +
                    "ORDER BY TABLE_NAME, INDEX_NAME, SEQ_IN_INDEX",
                    row => (Table: Text(row, 0), Index: Text(row, 1), Unique: Convert.ToInt64(row.GetValue(2)) == 0,
                         Column: Text(row, 3)));
               var indexes = indexParts
                    .GroupBy(part => (Key(part.Table), part.Index))
                    .Select(group => new IndexRow(group.First().Table, group.First().Index, group.First().Unique,
                         group.Select(part => part.Column).ToArray()))
                    .ToList();

               var tables = columns.Select(column => column.Table).Distinct(StringComparer.OrdinalIgnoreCase).ToList();
               var hasHistory = tables.Contains(HistoryTable, StringComparer.OrdinalIgnoreCase);
               var applied = hasHistory
                    ? Query(connection, $"SELECT MigrationId FROM `{HistoryTable}` ORDER BY MigrationId", row => Text(row, 0))
                    : new List<string>();

               var migrations = context.GetService<IMigrationsAssembly>().Migrations.Keys.OrderBy(id => id, StringComparer.Ordinal).ToList();
               var baseline = Baseline(context);
               var hasSiteTables = baseline.Tables.Any(table => tables.Contains(table.Name, StringComparer.OrdinalIgnoreCase));

               var state = applied.Count > 0 ? SchemaState.Migrated
                    : hasSiteTables ? SchemaState.BeforeMigrations
                    : SchemaState.Empty;

               var problems = new List<string>();
               var repairs = new List<string>();
               var notes = new List<string>();
               var counted = applied.AsEnumerable();
               if (state == SchemaState.BeforeMigrations)
               {
                    Compare(context, baseline, columns, indexes, problems, repairs, notes);
                    counted = counted.Append(BaselineMigration);
               }

               return new SchemaReport
               {
                    Database = database,
                    ServerVersion = version,
                    State = state,
                    Applied = applied,
                    Pending = migrations.Except(counted, StringComparer.OrdinalIgnoreCase).ToList(),
                    Problems = problems,
                    Repairs = repairs,
                    Notes = notes
               };
          }

          private sealed record ColumnRow(string Table, string Name, string Type, bool Nullable, string Default, string Extra);

          private sealed record IndexRow(string Table, string Name, bool Unique, string[] Columns);

          /// <summary>What the first migration creates, read from the migration itself.</summary>
          private sealed record BaselineSchema(
               IReadOnlyList<CreateTableOperation> Tables,
               IReadOnlyList<CreateIndexOperation> Indexes);

          private static BaselineSchema Baseline(FightTimelineDataContext context)
          {
               var assembly = context.GetService<IMigrationsAssembly>();
               var migration = assembly.CreateMigration(assembly.Migrations[BaselineMigration], context.Database.ProviderName);
               return new BaselineSchema(
                    migration.UpOperations.OfType<CreateTableOperation>().ToList(),
                    migration.UpOperations.OfType<CreateIndexOperation>().ToList());
          }

          /// <summary>
          /// A database from before migrations against the first migration. Missing tables, columns
          /// and indexes are problems: the site, or a later migration, counts on them. What differs
          /// without being missing is noted: the database has worked with it so far.
          /// </summary>
          private static void Compare(FightTimelineDataContext context, BaselineSchema baseline,
               IReadOnlyList<ColumnRow> columns, IReadOnlyList<IndexRow> indexes,
               List<string> problems, List<string> repairs, List<string> notes)
          {
               foreach (var table in baseline.Tables)
               {
                    var actual = columns.Where(column => Same(column.Table, table.Name)).ToList();
                    if (actual.Count == 0)
                    {
                         problems.Add($"Table {table.Name} is missing.");
                         repairs.AddRange(Sql(context, table));
                         continue;
                    }

                    foreach (var column in table.Columns)
                    {
                         var found = actual.FirstOrDefault(row => Same(row.Name, column.Name));
                         if (found == null)
                         {
                              problems.Add($"Column {table.Name}.{column.Name} ({column.ColumnType}) is missing.");
                              repairs.AddRange(Sql(context, AsAddColumn(column)));
                              continue;
                         }

                         if (!Same(found.Type, column.ColumnType))
                              notes.Add($"Column {table.Name}.{column.Name} is {found.Type}; a new database has {column.ColumnType}.");
                         if (!found.Nullable && column.IsNullable)
                              notes.Add($"Column {table.Name}.{column.Name} is NOT NULL; a new database allows NULL.");
                    }

                    foreach (var extra in actual.Where(row => !table.Columns.Any(column => Same(column.Name, row.Name))))
                    {
                         var required = !extra.Nullable && extra.Default == null &&
                                        extra.Extra.IndexOf("auto_increment", StringComparison.OrdinalIgnoreCase) < 0;
                         notes.Add($"Column {table.Name}.{extra.Name} ({extra.Type}) is not one the site uses" +
                                   (required ? ", and it needs a value: rows the site adds would be refused." : "."));
                    }
               }

               foreach (var index in baseline.Indexes)
               {
                    // a table that is missing was told above, with its indexes to follow
                    if (!columns.Any(column => Same(column.Table, index.Table)))
                    {
                         repairs.AddRange(Sql(context, index));
                         continue;
                    }

                    var onColumns = indexes.Where(row => Same(row.Table, index.Table) &&
                                                         row.Columns.SequenceEqual(index.Columns, StringComparer.OrdinalIgnoreCase)).ToList();
                    if (onColumns.Count == 0)
                    {
                         problems.Add($"Index {index.Name} on {index.Table} ({string.Join(", ", index.Columns)}) is missing.");
                         repairs.AddRange(Sql(context, index));
                    }
                    else if (index.IsUnique && !onColumns.Any(row => row.Unique))
                    {
                         problems.Add($"Index {onColumns[0].Name} on {index.Table} ({string.Join(", ", index.Columns)}) is not unique.");
                         repairs.Add($"-- after making sure no value is there twice: DROP INDEX `{onColumns[0].Name}` ON `{index.Table}`;");
                         repairs.AddRange(Sql(context, index));
                    }
                    else if (!onColumns.Any(row => Same(row.Name, index.Name)))
                    {
                         notes.Add($"Index {index.Name} on {index.Table} is named {onColumns[0].Name}.");
                    }
               }
          }

          private static AddColumnOperation AsAddColumn(AddColumnOperation column) => new AddColumnOperation
          {
               Schema = column.Schema,
               Table = column.Table,
               Name = column.Name,
               ClrType = column.ClrType,
               ColumnType = column.ColumnType,
               IsNullable = column.IsNullable,
               MaxLength = column.MaxLength,
               Precision = column.Precision,
               Scale = column.Scale,
               IsUnicode = column.IsUnicode,
               DefaultValue = column.DefaultValue,
               DefaultValueSql = column.DefaultValueSql
          };

          /// <summary>The statements of an operation, as a migration would run them; a note when they cannot be told.</summary>
          private static IEnumerable<string> Sql(FightTimelineDataContext context, MigrationOperation operation)
          {
               try
               {
                    return context.GetService<IMigrationsSqlGenerator>()
                         .Generate(new[] { operation })
                         .Select(command => command.CommandText.Trim())
                         .ToList();
               }
               catch (Exception error)
               {
                    return new[] { $"-- no statement for {operation.GetType().Name}: {error.Message}" };
               }
          }

          // ---------------------------------------------------------------- recording the first migration

          private static void RecordBaseline(FightTimelineDataContext context)
          {
               var history = context.GetService<IHistoryRepository>();
               if (!history.Exists())
                    context.Database.ExecuteSqlRaw(Escape(history.GetCreateIfNotExistsScript()));
               context.Database.ExecuteSqlRaw(Escape(history.GetInsertScript(
                    new HistoryRow(BaselineMigration, ProductInfo.GetVersion()))));
          }

          /// <summary>ExecuteSqlRaw reads braces as places of parameters: a script has none.</summary>
          private static string Escape(string script) => script.Replace("{", "{{").Replace("}", "}}");

          // ---------------------------------------------------------------- one instance at a time

          private static string AcquireLock(FightTimelineDataContext context)
          {
               var connection = context.Database.GetDbConnection();
               // the lock is of the server, not of the database: named by the database, so that two
               // databases of one server do not wait for each other. A name is 64 characters at most.
               var name = "ftl-schema:" + connection.Database;
               if (name.Length > 64) name = name.Substring(0, 64);

               using var command = connection.CreateCommand();
               command.CommandText = "SELECT GET_LOCK(@name, @seconds)";
               command.CommandTimeout = (int)LockTimeout.TotalSeconds + 30;
               AddParameter(command, "@name", name);
               AddParameter(command, "@seconds", (int)LockTimeout.TotalSeconds);
               var result = command.ExecuteScalar();
               if (result == null || result == DBNull.Value || Convert.ToInt64(result) != 1)
                    throw new TimeoutException(
                         $"Another instance has been changing the schema for more than {LockTimeout.TotalMinutes:0} minutes.");
               return name;
          }

          private static void ReleaseLock(FightTimelineDataContext context, string name)
          {
               try
               {
                    using var command = context.Database.GetDbConnection().CreateCommand();
                    command.CommandText = "SELECT RELEASE_LOCK(@name)";
                    AddParameter(command, "@name", name);
                    command.ExecuteScalar();
               }
               catch (DbException)
               {
                    // the lock goes with the connection, which is closed next
               }
          }

          // ---------------------------------------------------------------- reading

          private static bool OpenConnection(FightTimelineDataContext context)
          {
               if (context.Database.GetDbConnection().State == ConnectionState.Open)
                    return false;
               context.Database.OpenConnection();
               return true;
          }

          private static List<T> Query<T>(DbConnection connection, string sql, Func<DbDataReader, T> read)
          {
               using var command = connection.CreateCommand();
               command.CommandText = sql;
               using var reader = command.ExecuteReader();
               var rows = new List<T>();
               while (reader.Read())
                    rows.Add(read(reader));
               return rows;
          }

          /// <summary>information_schema gives some of its texts as bytes.</summary>
          private static string Text(DbDataReader row, int ordinal)
          {
               var value = row.GetValue(ordinal);
               return value switch
               {
                    null or DBNull => null,
                    byte[] bytes => Encoding.UTF8.GetString(bytes),
                    _ => Convert.ToString(value)
               };
          }

          private static void AddParameter(DbCommand command, string name, object value)
          {
               var parameter = command.CreateParameter();
               parameter.ParameterName = name;
               parameter.Value = value;
               command.Parameters.Add(parameter);
          }

          private static bool Same(string a, string b) => string.Equals(a, b, StringComparison.OrdinalIgnoreCase);

          private static string Key(string name) => name?.ToLowerInvariant();
     }
}
