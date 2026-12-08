using System;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using FightTimeLine.DataLayer;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace FightTimeLine.Auth
{
     /// <summary>
     /// Hashes the passwords still kept in plain text, of every account and not only of those that
     /// log in again, and forgets the plain text. Once all are done it finds nothing to do.
     /// <para>
     /// Every replica runs it: two hashing the same password both make a valid hash, and the last
     /// one saved is kept. It never stops the site: a failure is logged, and the next start tries again.
     /// </para>
     /// </summary>
     public sealed class LegacyPasswordMigration : BackgroundService
     {
          private readonly IServiceScopeFactory _scopes;
          private readonly UserPasswords _passwords;
          private readonly ILogger<LegacyPasswordMigration> _logger;

          public LegacyPasswordMigration(IServiceScopeFactory scopes, UserPasswords passwords,
               ILogger<LegacyPasswordMigration> logger)
          {
               _scopes = scopes;
               _passwords = passwords;
               _logger = logger;
          }

          /// <summary>How long after the start the migration begins: the site starts first.</summary>
          public TimeSpan StartDelay { get; set; } = TimeSpan.FromSeconds(30);

          /// <summary>Hashing is slow on purpose: a few at a time, saved as they are done.</summary>
          public int BatchSize { get; set; } = 20;

          protected override async Task ExecuteAsync(CancellationToken stoppingToken)
          {
               try
               {
                    await Task.Delay(StartDelay, stoppingToken).ConfigureAwait(false);
                    var migrated = await MigrateAsync(stoppingToken).ConfigureAwait(false);
                    if (migrated > 0)
                         _logger.LogInformation("Hashed {Count} passwords kept in plain text", migrated);
               }
               catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
               {
                    // the site stops: the rest is done at the next start
               }
               catch (Exception e)
               {
                    // for example the PasswordHash column is not created yet
                    _logger.LogError(e, "Passwords kept in plain text were not hashed");
               }
          }

          /// <returns>How many passwords were hashed.</returns>
          public async Task<int> MigrateAsync(CancellationToken cancellationToken)
          {
               var migrated = 0;
               while (true)
               {
                    using var scope = _scopes.CreateScope();
                    var context = scope.ServiceProvider.GetRequiredService<FightTimelineDataContext>();
                    var users = await context.Users
                         .Where(entity => entity.Password != null)
                         .OrderBy(entity => entity.Id)
                         .Take(BatchSize)
                         .ToListAsync(cancellationToken)
                         .ConfigureAwait(false);
                    if (users.Count == 0)
                         return migrated;

                    foreach (var user in users)
                    {
                         cancellationToken.ThrowIfCancellationRequested();
                         _passwords.Migrate(user);
                    }

                    await context.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
                    migrated += users.Count;
               }
          }
     }
}
