using System.IdentityModel.Tokens.Jwt;
using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Hosting;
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
            CreateHostBuilder(args).Build().Run();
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
