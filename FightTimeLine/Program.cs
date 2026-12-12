using System;
using System.IdentityModel.Tokens.Jwt;
using System.Linq;
using FightTimeLine.DataLayer;
using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Serilog;
using Serilog.Events;
using Serilog.Formatting.Compact;

namespace FightTimeLine
{
    public class Program
    {
        public static void Main(string[] args)
        {
            JwtSecurityTokenHandler.DefaultInboundClaimTypeMap.Clear();
            JwtSecurityTokenHandler.DefaultOutboundClaimTypeMap.Clear();
            if (args.Contains(SchemaCheckArgument) || args.Contains(MigrateArgument))
            {
                Environment.ExitCode = RunSchemaCommand(args);
                return;
            }
            CreateHostBuilder(args).Build().Run();
        }

        /// <summary>Says what migrating would do to the database, and changes nothing.</summary>
        public const string SchemaCheckArgument = "--schema-check";

        /// <summary>Migrates the database and stops, without starting the site.</summary>
        public const string MigrateArgument = "--migrate";

        /// <summary>
        /// The schema of the database without the site: <c>dotnet FightTimeLine.dll --schema-check</c>
        /// before a release, <c>--migrate</c> as a step of its own (an init container, a job).
        /// The exit code is 0 when the database is, or can be brought, up to date; 1 otherwise.
        /// </summary>
        private static int RunSchemaCommand(string[] args)
        {
            // the configuration and logging of the site; the site itself is not started
            using var host = CreateHostBuilder(args.Where(a => a != SchemaCheckArgument && a != MigrateArgument).ToArray()).Build();
            var configuration = host.Services.GetRequiredService<IConfiguration>();
            var logger = host.Services.GetRequiredService<ILoggerFactory>().CreateLogger("FightTimeLine.Schema");
            try
            {
                using var context = SchemaMigrator.NewContext(configuration);
                if (args.Contains(MigrateArgument))
                {
                    Console.WriteLine(SchemaMigrator.Migrate(context, logger).Describe());
                    return 0;
                }

                var report = SchemaMigrator.Inspect(context);
                Console.WriteLine(report.Describe());
                return report.CanMigrate ? 0 : 1;
            }
            catch (SchemaMismatchException mismatch)
            {
                Console.Error.WriteLine(mismatch.Message);
                return 1;
            }
            catch (Exception error)
            {
                // the message only: a connection error can name the server and the account
                logger.LogError(error, "The schema command failed");
                return 1;
            }
        }

        private static IHostBuilder CreateHostBuilder(string[] args) =>
            Host.CreateDefaultBuilder(args)
                .ConfigureAppConfiguration((_, builder) =>
                {
                    builder.AddJsonFile("appsettings.json", true);
                    builder.AddEnvironmentVariables();
                })
                .UseSerilog((context, configuration) =>
                    configuration
                        .MinimumLevel.Debug()
                        .MinimumLevel.Override("Microsoft.AspNetCore", LogEventLevel.Warning)
                        .MinimumLevel.Override("Microsoft", LogEventLevel.Information)
                        .Enrich.FromLogContext()
                        .WriteTo.Console()
                        .When(() => context.HostingEnvironment.IsProduction(), cfg =>
                        {
                            cfg.WriteTo.Console(new RenderedCompactJsonFormatter());
                            cfg.MinimumLevel.Override("Microsoft.EntityFrameworkCore.Database.Command",
                                LogEventLevel.Error);
                        })
                )
                .ConfigureWebHostDefaults(builder => builder.UseStartup<Startup>());
    }
}
