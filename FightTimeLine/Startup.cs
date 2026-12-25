using System;
using System.IO.Compression;
using System.Linq;
using FightTimeLine.Auth;
using FightTimeLine.Contracts;
using FightTimeLine.DataLayer;
using FightTimeLine.Feedback;
using FightTimeLine.FFLogs;
using FightTimeLine.Hubs;
using FightTimeLine.XivGear;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.Features;
using Microsoft.AspNetCore.ResponseCompression;
using Microsoft.AspNetCore.SpaServices.AngularCli;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace FightTimeLine
{
     public class Startup
     {
          public Startup(IConfiguration configuration)
          {
               Configuration = configuration;
          }

          public IConfiguration Configuration { get; }

          // This method gets called by the runtime. Use this method to add services to the container.
          public void ConfigureServices(IServiceCollection services)
          {
               services.AddOptions();
               services.AddRazorPages();
               services.AddMemoryCache();
               services.AddHttpClient();
               services.AddControllers().AddNewtonsoftJson();
               services.AddHealthChecks();

               // the bundles, styles, the page and the json assets: none of them is compressed
               // without this, HttpsCompression of the static file options only allows it
               services.AddResponseCompression(options =>
               {
                    options.EnableForHttps = true;
                    options.Providers.Add<BrotliCompressionProvider>();
                    options.Providers.Add<GzipCompressionProvider>();
                    options.MimeTypes = ResponseCompressionDefaults.MimeTypes
                         .Concat(["image/svg+xml", "image/x-icon"]);
               });
               services.Configure<BrotliCompressionProviderOptions>(options => options.Level = CompressionLevel.Fastest);
               services.Configure<GzipCompressionProviderOptions>(options => options.Level = CompressionLevel.Fastest);
               services.AddSingleton(Configuration);

               services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
                   .AddJwtBearer(options =>
                   {
                        // keep "sub" as it is: the site reads the user from it. Clearing the map of
                        // JwtSecurityTokenHandler (Program.Main) no longer does it, the bearer
                        // handler reads tokens with JsonWebTokenHandler since .NET 8
                        options.MapInboundClaims = false;
                        options.TokenValidationParameters = TokenIssuer.ValidationParameters(Configuration);
                   })
                   // connecting an FFLogs account: a cookie of its own, apart from the site's account
                   .AddFFLogs(Configuration);

               // the FFLogs api, for the connected user and for the site
               services.AddSingleton<FFLogsAppToken>();
               services.AddSingleton<FFLogsUserLimiter>();
               services.AddHttpClient<FFLogsApi>(client => client.Timeout = TimeSpan.FromSeconds(60));
               services.AddHttpClient(FFLogsAppToken.HttpClientName, client => client.Timeout = TimeSpan.FromSeconds(30));

               // the gear sets of xivgear.app: asked for by the server, never by the browser
               services.AddXivGear();

               // Send feedback: messages posted to the site's Discord channel, when its webhook is set
               services.AddFeedback(Configuration);

               // the keys that encrypt the cookies, in the database: shared by every instance and
               // kept across restarts, so a deploy does not disconnect everyone from FFLogs
               services.AddDataProtection()
                    .SetApplicationName("FightTimeLine")
                    .PersistKeysToDbContext<FightTimelineDataContext>();

               services.AddSingleton(new TokenIssuer(Configuration));
               services.AddSingleton<UserPasswords>();
               // Google sign-in is offered only when Google:ClientId is set
               services.AddSingleton<IGoogleTokenValidator, GoogleTokenValidator>();

               // SignalR keeps connections and groups in the memory of the process: so do these
               services.AddSingleton<IHubUsersStorage, InMemoryHubUsersStorage>();
               services.AddSingleton<FightSequencer>();
               services.AddScoped<IFightCommandLog, FightCommandLog>();
               // who may change a plan: asked by everything that changes one
               services.AddScoped<PlanAccess>();

               services.AddCors(options =>
                    {
                         options.AddDefaultPolicy(cb => cb
                              .AllowAnyMethod()
                              .AllowAnyHeader()
                              .AllowAnyOrigin());
                         options.AddPolicy("CorsPolicy", cb => cb
                              .AllowAnyMethod()
                              .AllowAnyHeader()
                              .AllowAnyOrigin()
                         );
                    }
               );

               services.AddSignalR().AddJsonProtocol();
               services.AddDbContextPool<FightTimelineDataContext>(builder =>
               {
                    builder.ConfigureWarnings(warnings => warnings
                         .Ignore(CoreEventId.ContextInitialized)
                         .Ignore(CoreEventId.ContextDisposed));
                    builder.UseMySQL(Configuration.GetConnectionString("Default"));
               });

               // In production, the Angular files will be served from this directory
               services.AddSpaStaticFiles(configuration =>
               {
                    configuration.RootPath = "ClientApp/dist/browser";
               });
          }

          /// <summary>
          /// Whether a response to the path may be compressed: the site's files may, the api and
          /// the hub may not, as their responses carry tokens and user data (BREACH).
          /// </summary>
          public static bool IsCompressible(PathString path) =>
               !path.StartsWithSegments("/api") && !path.StartsWithSegments("/fighthub");

          /// <summary>
          /// How long a browser may keep a file of the site. The texts that keep their name from release
          /// to release (help, What's new, translations) and the page itself are asked for each time: the
          /// server answers 304 when they did not change. Before, they were kept for 30 days, and a
          /// release's new texts did not show without a hard refresh. Bundles, whose names change with
          /// their content, pictures and icons are kept for 30 days.
          /// </summary>
          public static Microsoft.Net.Http.Headers.CacheControlHeaderValue CacheControlFor(PathString path)
          {
               if (path.StartsWithSegments("/assets/docs", StringComparison.OrdinalIgnoreCase)
                   || path.StartsWithSegments("/assets/changelog", StringComparison.OrdinalIgnoreCase)
                   || path.StartsWithSegments("/assets/i18n", StringComparison.OrdinalIgnoreCase)
                   || path.Equals("/index.html", StringComparison.OrdinalIgnoreCase))
               {
                    return Revalidate();
               }
               return new Microsoft.Net.Http.Headers.CacheControlHeaderValue
               {
                    Public = true,
                    MaxAge = TimeSpan.FromDays(30)
               };
          }

          private static Microsoft.Net.Http.Headers.CacheControlHeaderValue Revalidate() =>
               new Microsoft.Net.Http.Headers.CacheControlHeaderValue { NoCache = true };

          // This method gets called by the runtime. Use this method to configure the HTTP request pipeline.
          public void Configure(IApplicationBuilder app, IWebHostEnvironment env)
          {
               app.SeedData();
               app.LogFeedbackSettings();

               if (env.IsDevelopment())
               {
                    app.UseDeveloperExceptionPage();
               }
               else
               {
                    app.UseExceptionHandler("/Error");
                    app.UseHsts();
                    app.UseHttpsRedirection();
               }
               // not the api nor the hub: their responses carry tokens and user data, and
               // compressing secrets over https opens them to BREACH
               app.UseWhen(
                    context => IsCompressible(context.Request.Path),
                    branch => branch.UseResponseCompression());

               app.UseStaticFiles(new StaticFileOptions()
               {
                    HttpsCompression = HttpsCompressionMode.Compress,
                    OnPrepareResponse = context =>
                         context.Context.Response.GetTypedHeaders().CacheControl = CacheControlFor(context.Context.Request.Path)
               });
               app.UseSpaStaticFiles(new StaticFileOptions()
               {
                    HttpsCompression = HttpsCompressionMode.Compress,
                    OnPrepareResponse = context =>
                         context.Context.Response.GetTypedHeaders().CacheControl = CacheControlFor(context.Context.Request.Path)
               });

               app.UseCors();

               app.UseRouting();

               app.UseAuthentication();
               app.UseAuthorization();
               

               app.UseEndpoints(builder =>
               {
                    builder.MapControllers();
                    builder.MapHealthChecks("/health");
                    builder.MapControllerRoute("fightsApi", "api/{controller=Fights}/{action=Search}");
                    builder.MapHub<FightHub>("/fighthub",
                         options =>
                         {
                              options.ApplicationMaxBufferSize = 4 * 1024 * 1024;
                              options.TransportMaxBufferSize = 4 * 1024 * 1024;
                         });
               });

               app.UseSpa(spa =>
               {
                    // To learn more about options for serving an Angular SPA from ASP.NET Core,
                    // see https://go.microsoft.com/fwlink/?linkid=864501
               
                    spa.Options.SourcePath = "ClientApp";
                    // the page of every link of the site: it names the bundles of the release, so a
                    // browser asks for it each time instead of starting an older release
                    spa.Options.DefaultPageStaticFileOptions = new StaticFileOptions()
                    {
                         OnPrepareResponse = context =>
                              context.Context.Response.GetTypedHeaders().CacheControl = Revalidate()
                    };

                    if (env.IsDevelopment())
                    {
                         spa.UseAngularCliServer(npmScript: "start");
                    }
               });
          }
     }

     public static class DataSeeder
     {
          /// <summary>
          /// Brings the database to the schema of this release before the site answers anything:
          /// see <see cref="SchemaMigrator"/>. When it fails the site does not start, and behind a
          /// readiness probe (/health) the release before it keeps answering. With
          /// <c>Database:MigrateOnStartup</c> set to false the site leaves the schema alone: it is
          /// then migrated before the release, by running the site once with <c>--migrate</c>.
          /// </summary>
          public static void SeedData(this IApplicationBuilder app)
          {
               var configuration = app.ApplicationServices.GetRequiredService<IConfiguration>();
               var logger = app.ApplicationServices.GetRequiredService<ILoggerFactory>().CreateLogger("FightTimeLine.Schema");
               if (!configuration.GetValue("Database:MigrateOnStartup", true))
               {
                    logger.LogInformation("Database:MigrateOnStartup is off: the schema is left as it is");
                    return;
               }

               using var context = SchemaMigrator.NewContext(configuration);
               SchemaMigrator.Migrate(context, logger);
          }
     }
}
