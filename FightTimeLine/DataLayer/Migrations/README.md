# Database migrations

The schema of the site's MySQL database is changed only through the migrations in this folder.
Before migrations (December 2026) a new database was made whole by `EnsureCreated`, and every later
change was a statement run by hand on the database of the site.

## What happens when the site starts

`SchemaMigrator` (`DataLayer/SchemaMigrator.cs`) runs before the site answers anything:

1. It takes a lock of the MySQL server (`GET_LOCK`), so that instances starting together do not
   migrate at the same time. The others wait, then find nothing left to do.
2. It looks at the database:
   - **empty**: every migration is applied, the first one creates the tables;
   - **made before migrations** (the tables are there, no migration is recorded): the tables are
     compared with what the first migration, `Initial`, creates. When nothing is missing, `Initial`
     is recorded as applied without being run. When something is missing, nothing is changed and
     the site does not start: the error lists what is missing and the statements that add it;
   - **under migrations**: nothing to check.
3. It applies the migrations the database does not have yet.

A failed migration stops the start. Give the deployment a readiness probe on `/health`, so that the
release before it keeps answering while the new one cannot start.

## Changing the schema

1. Change the entity in `FightTimelineDataContext.cs`.
2. Write the migration, from the repository root:

   ```sh
   dotnet tool restore
   dotnet ef migrations add <Name> --project FightTimeLine --output-dir DataLayer/Migrations
   ```

   It needs no database and no secrets. Read what it wrote before committing it.
3. Run the tests. `MigrationsTests` fails when an entity changed and no migration was written.
   `SchemaMigratorTests` runs the migrations on a real MySQL when `FTL_TEST_MYSQL` is set to a
   connection string without a database (the Tests workflow sets it); otherwise it is skipped.

   ```sh
   docker run -d --rm --name ftl-mysql-test -e MYSQL_ROOT_PASSWORD=<a password> -p 127.0.0.1:3308:3306 mysql:8.4
   FTL_TEST_MYSQL="server=127.0.0.1;port=3308;uid=root;pwd=<a password>" dotnet test FightTimeLine.Tests
   ```

Rules:

- **Never edit or rename a migration that was released.** A database records migrations by their
  id; a changed one is not run again. Fix a mistake with a new migration.
- **Add first, remove later.** During a release the old version still runs against the new schema.
  A new table, a new nullable column or a new index is safe. Renaming or dropping something the old
  version uses takes two releases: stop using it, then drop it.
- **Keep a migration small.** MySQL commits each statement that changes the schema: a migration
  that fails halfway is not undone.
- **A change that depends on the data** (a unique index where values may repeat, a column to drop
  once it is empty) starts with a query that proves it is safe, in the migration itself or by hand
  first.

## Checking and migrating without the site

```sh
dotnet FightTimeLine.dll --schema-check   # says what a start would do; changes nothing; exit 1 when it could not migrate
dotnet FightTimeLine.dll --migrate        # migrates and stops
```

Both read the configuration of the site. Settings:

| Setting | Meaning |
| --- | --- |
| `ConnectionStrings:Default` | The database of the site. |
| `ConnectionStrings:Migrations` | Optional. The connection migrations use, when the account that may change the schema is another than the one the site reads and writes with. |
| `Database:MigrateOnStartup` | `true` by default. With `false` the site leaves the schema alone: run `--migrate` before the release instead (an init container or a job). |

## A note on `dotnet ef`

`ClientApp/node_modules/client-app` is a link back to `ClientApp` (the client lists itself as a
dependency). `dotnet ef migrations add` looks for the snapshot file through the whole project
folder, and while there was none it walked that link without end. With
`FightTimelineDataContextModelSnapshot.cs` in this folder it finds it at once. Keep the snapshot,
or remove the link.
