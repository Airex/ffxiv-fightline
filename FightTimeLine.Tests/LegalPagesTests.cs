using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Reflection;
using FightTimeLine.Controllers;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Routing;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.FileProviders;
using Xunit;

namespace FightTimeLine.Tests
{
     public class LegalPagesTests : IDisposable
     {
          private readonly string _root = Path.Combine(Path.GetTempPath(), "ftl-legal-" + Guid.NewGuid().ToString("N"));

          public void Dispose()
          {
               if (Directory.Exists(_root))
                    Directory.Delete(_root, true);
          }

          private sealed class Environment : IWebHostEnvironment
          {
               public string WebRootPath { get; set; }
               public IFileProvider WebRootFileProvider { get; set; }
               public string ApplicationName { get; set; } = "FightTimeLine";
               public IFileProvider ContentRootFileProvider { get; set; }
               public string ContentRootPath { get; set; }
               public string EnvironmentName { get; set; } = "Production";
          }

          private LegalController Controller(Dictionary<string, string> settings = null)
          {
               var configuration = new ConfigurationBuilder().AddInMemoryCollection(settings ?? new Dictionary<string, string>()).Build();
               return new LegalController(configuration, new Environment { ContentRootPath = _root });
          }

          // the app's own routes take any one word for the id of a plan: these must be found first,
          // which an absolute route of a controller is
          [Theory]
          [InlineData(nameof(LegalController.Privacy), "/privacy")]
          [InlineData(nameof(LegalController.Terms), "/terms")]
          [InlineData(nameof(LegalController.Notices), "/legal")]
          [InlineData(nameof(LegalController.Licenses), "/licenses")]
          public void Each_page_has_its_own_address(string action, string path)
          {
               var route = typeof(LegalController).GetMethod(action).GetCustomAttributes<HttpGetAttribute>().Single();

               Assert.Equal(path, route.Template);
          }

          [Theory]
          [InlineData(nameof(LegalController.Privacy), "Privacy", "Privacy policy")]
          [InlineData(nameof(LegalController.Terms), "Terms", "Terms of use")]
          [InlineData(nameof(LegalController.Notices), "Notices", "Legal notices")]
          public void A_page_is_its_view_with_the_contact(string action, string view, string title)
          {
               var controller = Controller();

               var result = Assert.IsType<ViewResult>(typeof(LegalController).GetMethod(action).Invoke(controller, null));

               Assert.Equal(view, result.ViewName);
               Assert.Equal(title, result.ViewData["Title"]);
               Assert.Equal(LegalController.DefaultContactEmail, result.ViewData["Contact"]);
               Assert.Equal(LegalController.DefaultOperator, result.ViewData["Operator"]);
          }

          [Fact]
          public void The_contact_and_the_operator_can_be_set()
          {
               var controller = Controller(new Dictionary<string, string>
               {
                    ["Legal:ContactEmail"] = " privacy@example.org ",
                    ["Legal:Operator"] = "Someone",
               });

               var result = Assert.IsType<ViewResult>(controller.Privacy());

               Assert.Equal("privacy@example.org", result.ViewData["Contact"]);
               Assert.Equal("Someone", result.ViewData["Operator"]);
          }

          [Fact]
          public void The_licences_are_the_file_of_the_build()
          {
               Directory.CreateDirectory(Path.Combine(_root, "ClientApp", "dist"));
               var path = Path.Combine(_root, "ClientApp", "dist", LegalController.LicensesFile);
               File.WriteAllText(path, "MIT");

               var result = Assert.IsType<PhysicalFileResult>(Controller().Licenses());

               Assert.Equal(path, result.FileName);
               Assert.StartsWith("text/plain", result.ContentType);
          }

          [Fact]
          public void The_licences_of_an_older_build_are_in_the_folder_of_the_app()
          {
               Directory.CreateDirectory(Path.Combine(_root, "ClientApp", "dist", "browser"));
               var path = Path.Combine(_root, "ClientApp", "dist", "browser", LegalController.LicensesFile);
               File.WriteAllText(path, "MIT");

               var result = Assert.IsType<PhysicalFileResult>(Controller().Licenses());

               Assert.Equal(path, result.FileName);
          }

          /// <summary>The text of a page as it is written, on one line, found from where the tests run.</summary>
          private static string Text(string view)
          {
               var folder = new DirectoryInfo(AppContext.BaseDirectory);
               while (folder != null && !File.Exists(Path.Combine(folder.FullName, "FightTimeLine.sln")))
                    folder = folder.Parent;
               Assert.NotNull(folder);
               var text = File.ReadAllText(Path.Combine(folder.FullName, "FightTimeLine", "Views", "Legal", view + ".cshtml"));
               return string.Join(" ", text.Split((char[])null, StringSplitOptions.RemoveEmptyEntries));
          }

          /// <summary>What a page says between a heading and the next one.</summary>
          private static string Section(string text, string id)
          {
               var from = text.IndexOf($"<h2 id=\"{id}\">", StringComparison.Ordinal);
               Assert.True(from >= 0, id);
               var to = text.IndexOf("<h2 ", from + 1, StringComparison.Ordinal);
               return to < 0 ? text[from..] : text[from..to];
          }

          [Fact]
          public void The_privacy_policy_tells_what_publishing_does_with_data()
          {
               var text = Text("Privacy");

               var processed = Section(text, "what");
               Assert.Contains("<strong>Plans you publish</strong>", processed);
               Assert.Contains("<strong>Likes and bookmarks</strong>", processed);
               Assert.Contains("<strong>Reports of published plans</strong>", processed);
               Assert.Contains("reports of published plans arrive", Section(text, "others"));
               Assert.Contains("A published plan carries no player names", Section(text, "named"));
               var kept = Section(text, "retention");
               Assert.Contains("<td>Published plans</td>", kept);
               Assert.Contains("<td>Likes and bookmarks</td>", kept);
               Assert.Contains("your published plans, your likes and your bookmarks go with it", Section(text, "rights"));
          }

          [Fact]
          public void The_terms_have_a_section_on_plans_you_publish_and_count_their_sections()
          {
               var text = Text("Terms");

               var published = Section(text, "published");
               Assert.Contains("4. Plans you publish", published);
               Assert.Contains("stays yours", published);
               Assert.Contains("copy it into plans of their own", published);
               Assert.Contains("no personal data of other people", published);
               Assert.Contains("We may remove a published plan", published);
               Assert.Contains("mailto:@contact", published);
               var numbers = System.Text.RegularExpressions.Regex.Matches(text, "<h2 id=\"[a-z]+\">(\\d+)\\. ")
                    .Select(match => int.Parse(match.Groups[1].Value)).ToArray();
               Assert.Equal(Enumerable.Range(1, 10), numbers);
          }

          [Fact]
          public void Without_a_production_build_there_are_no_licences()
          {
               Assert.IsType<NotFoundObjectResult>(Controller().Licenses());
          }
     }
}
