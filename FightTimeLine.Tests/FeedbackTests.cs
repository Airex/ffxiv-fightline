using System;
using System.Collections.Generic;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using FightTimeLine.Auth;
using FightTimeLine.Controllers;
using FightTimeLine.DataModels;
using FightTimeLine.Feedback;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Newtonsoft.Json.Linq;
using Xunit;

namespace FightTimeLine.Tests
{
     public class FeedbackTests : IDisposable
     {
          /// <summary>The shape of a webhook, with no real id or token in it.</summary>
          private const string Webhook = "https://discord.com/api/webhooks/0/not-a-token";
          private const string Host = "www.ffxiv-fightline.com";
          private const string Page = "https://" + Host + "/abc#plan";

          private readonly FakeDiscord _discord = new FakeDiscord();
          private readonly List<ServiceProvider> _providers = new List<ServiceProvider>();

          public void Dispose()
          {
               foreach (var provider in _providers)
                    provider.Dispose();
          }

          // ---- helpers ----

          /// <summary>The site's own registrations, with Discord faked: nothing reaches the network.</summary>
          private ServiceProvider Services(string webhook = Webhook, FeedbackLimiter limiter = null)
          {
               var configuration = new ConfigurationBuilder()
                    .AddInMemoryCollection(new Dictionary<string, string> { ["Feedback:DiscordWebhook"] = webhook })
                    .Build();
               var services = new ServiceCollection();
               services.AddLogging();
               services.AddFeedback(configuration);
               services.AddHttpClient<FeedbackSender>().ConfigurePrimaryHttpMessageHandler(() => _discord);
               if (limiter != null)
                    services.AddSingleton(limiter);
               var provider = services.BuildServiceProvider();
               _providers.Add(provider);
               return provider;
          }

          private static FeedbackController Controller(ServiceProvider services, bool header = true, string site = null,
               string address = "203.0.113.7", string forwarded = null)
          {
               var context = new DefaultHttpContext();
               context.Request.Host = new HostString(Host);
               context.Connection.RemoteIpAddress = IPAddress.Parse(address);
               if (header)
                    context.Request.Headers[FFLogsAuthentication.RequestHeader] = "1";
               if (site != null)
                    context.Request.Headers["Sec-Fetch-Site"] = site;
               if (forwarded != null)
                    context.Request.Headers["X-Forwarded-For"] = forwarded;
               return new FeedbackController(
                    services.GetRequiredService<FeedbackSettings>(),
                    services.GetRequiredService<FeedbackSender>(),
                    services.GetRequiredService<FeedbackLimiter>())
               {
                    ControllerContext = new ControllerContext { HttpContext = context }
               };
          }

          private static FeedbackRequest Message(string text = "The shield of Haima looks wrong", string contact = "someone",
               string page = Page, string language = "en") =>
               new FeedbackRequest { Text = text, Contact = contact, Page = page, Language = language };

          private static int StatusOf(IActionResult result) => result switch
          {
               ObjectResult o => o.StatusCode ?? 200,
               StatusCodeResult s => s.StatusCode,
               _ => throw new InvalidOperationException(result.GetType().Name),
          };

          private static string ErrorOf(IActionResult result) =>
               Assert.IsType<FeedbackError>(Assert.IsAssignableFrom<ObjectResult>(result).Value).Error;

          private static bool EnabledOf(IActionResult result) =>
               (bool)JObject.FromObject(Assert.IsType<JsonResult>(result).Value)["enabled"];

          /// <summary>The content of the one message Discord got.</summary>
          private string Posted() => Assert.Single(_discord.Bodies).RootElement.GetProperty("content").GetString();

          // ---- configuration ----

          [Fact]
          public void Without_a_webhook_feedback_is_off_and_nothing_is_sent()
          {
               var services = Services(webhook: null);

               Assert.False(EnabledOf(Controller(services).Enabled()));
          }

          [Fact]
          public async Task A_message_without_a_webhook_is_refused_and_not_sent()
          {
               var result = await Controller(Services(webhook: "")).Send(Message());

               Assert.Equal(404, StatusOf(result));
               Assert.Equal(FeedbackError.NotConfigured, ErrorOf(result));
               Assert.Empty(_discord.Requests);
          }

          [Theory]
          [InlineData("http://discord.com/api/webhooks/0/x")]
          [InlineData("https://discord.com.example.org/api/webhooks/0/x")]
          [InlineData("https://example.org/api/webhooks/0/x")]
          [InlineData("https://discord.com/api/channels/0")]
          [InlineData("https://discord.com:8443/api/webhooks/0/x")]
          [InlineData("https://user@discord.com/api/webhooks/0/x")]
          [InlineData("not an address")]
          public async Task A_webhook_that_is_not_discords_counts_as_none(string webhook)
          {
               var services = Services(webhook);

               Assert.True(services.GetRequiredService<FeedbackSettings>().IsInvalid);
               Assert.False(EnabledOf(Controller(services).Enabled()));
               Assert.Equal(404, StatusOf(await Controller(services).Send(Message())));
               Assert.Empty(_discord.Requests);
          }

          [Theory]
          [InlineData("https://discord.com/api/webhooks/0/x")]
          [InlineData("https://discordapp.com/api/webhooks/0/x")]
          [InlineData("https://DISCORD.com/api/webhooks/0/x?thread_id=1")]
          public void A_discord_webhook_turns_feedback_on(string webhook)
          {
               Assert.True(EnabledOf(Controller(Services(webhook)).Enabled()));
          }

          // ---- what is refused ----

          [Fact]
          public async Task A_call_without_the_sites_header_is_refused()
          {
               var result = await Controller(Services(), header: false).Send(Message());

               Assert.Equal(400, StatusOf(result));
               Assert.Equal(FeedbackError.MissingRequestHeader, ErrorOf(result));
               Assert.Empty(_discord.Requests);
          }

          [Fact]
          public async Task A_call_of_another_sites_page_is_refused()
          {
               var result = await Controller(Services(), site: "cross-site").Send(Message());

               Assert.Equal(403, StatusOf(result));
               Assert.Empty(_discord.Requests);
          }

          public static IEnumerable<object[]> BadMessages()
          {
               yield return new object[] { null };
               yield return new object[] { Message(text: null) };
               yield return new object[] { Message(text: "") };
               yield return new object[] { Message(text: "  \n\t ") };
               yield return new object[] { Message(text: new string('a', 2001)) };
               yield return new object[] { Message(contact: new string('a', 101)) };
               yield return new object[] { Message(language: "abcdefghijk") };
          }

          [Theory]
          [MemberData(nameof(BadMessages))]
          public async Task An_empty_or_too_long_message_is_refused(FeedbackRequest message)
          {
               var result = await Controller(Services()).Send(message);

               Assert.Equal(400, StatusOf(result));
               Assert.Equal(FeedbackError.InvalidRequest, ErrorOf(result));
               Assert.Empty(_discord.Requests);
          }

          [Fact]
          public void A_large_body_is_refused_before_it_is_read()
          {
               var limit = typeof(FeedbackController).GetMethod(nameof(FeedbackController.Send))!
                    .GetCustomAttributes(typeof(RequestSizeLimitAttribute), false);

               Assert.Single(limit);
               Assert.Equal(64 * 1024, FeedbackController.MaxBody);
          }

          [Fact]
          public async Task Spaces_around_the_text_do_not_count()
          {
               var result = await Controller(Services()).Send(Message(text: "  " + new string('a', 2000) + "  \n"));

               Assert.Equal(204, StatusOf(result));
          }

          // ---- what is sent ----

          [Fact]
          public async Task A_message_is_posted_once_to_the_webhook_with_its_page_and_contact()
          {
               var result = await Controller(Services()).Send(Message());

               Assert.Equal(204, StatusOf(result));
               var (method, url) = Assert.Single(_discord.Requests);
               Assert.Equal((HttpMethod.Post, Webhook), (method, url));
               var body = Assert.Single(_discord.Bodies).RootElement;
               Assert.Empty(body.GetProperty("allowed_mentions").GetProperty("parse").EnumerateArray());
               Assert.Equal(FeedbackSender.Username, body.GetProperty("username").GetString());

               var lines = Posted().Split('\n');
               Assert.Equal("The shield of Haima looks wrong", lines[0]);
               Assert.Equal("", lines[1]);
               Assert.Equal("Page: " + Page, lines[2]);
               Assert.Equal("Reply to: someone", lines[3]);
               Assert.Matches(@"^en · \d{4}-\d\d-\d\d \d\d:\d\d UTC$", lines[4]);
          }

          [Fact]
          public async Task Without_a_contact_or_language_their_lines_are_left_out()
          {
               await Controller(Services()).Send(Message(contact: "  ", language: null));

               var content = Posted();
               Assert.DoesNotContain("Reply to:", content);
               Assert.Matches(@"\n\d{4}-\d\d-\d\d \d\d:\d\d UTC$", content);
          }

          [Fact]
          public async Task A_long_text_is_cut_and_the_lines_under_it_are_kept()
          {
               var services = Services();
               var text = new string('a', 2000);
               var message = Message(text: text, contact: new string('c', 100), page: "https://" + Host + "/" + new string('p', 400));

               // the text alone fits the server's limit; with the lines under it, not Discord's
               Assert.Equal(204, StatusOf(await Controller(services).Send(message)));

               var content = Posted();
               Assert.True(content.Length <= FeedbackMessage.MaxContent, $"{content.Length} characters");
               Assert.StartsWith("aaaa", content);
               Assert.Contains("…\n\nPage: https://" + Host + "/ppp", content);
               Assert.Contains("Reply to: " + new string('c', 100), content);
          }

          [Fact]
          public void Composing_cuts_a_5000_character_text_to_discords_limit()
          {
               var content = FeedbackMessage.Compose(new string('a', 5000), Page, "someone", "en", DateTimeOffset.UnixEpoch);

               Assert.Equal(FeedbackMessage.MaxContent, content.Length);
               Assert.EndsWith("\n\nPage: " + Page + "\nReply to: someone\nen · 1970-01-01 00:00 UTC", content);
          }

          [Fact]
          public void A_cut_does_not_split_a_character_in_two()
          {
               var meta = "\n\n1970-01-01 00:00 UTC".Length;
               var room = FeedbackMessage.MaxContent - meta;
               // the cut would fall between the two halves of the last emoji
               var text = new string('a', room - 2) + "😀😀";

               var content = FeedbackMessage.Compose(text, null, null, null, DateTimeOffset.UnixEpoch);

               Assert.StartsWith(new string('a', room - 2) + "…\n", content);
          }

          [Fact]
          public async Task Everyone_and_here_ping_nobody()
          {
               await Controller(Services()).Send(Message(text: "@everyone look, @Here too, not mail@hereford", contact: "@everyone"));

               var content = Posted();
               // (ordinal: the culture's comparison skips the zero-width space)
               Assert.DoesNotContain("@everyone", content, StringComparison.Ordinal);
               Assert.DoesNotContain("@Here", content, StringComparison.Ordinal);
               Assert.Contains("@\u200Beveryone look, @\u200BHere too, not mail@hereford", content);
               Assert.Contains("Reply to: @\u200Beveryone", content);
          }

          [Theory]
          [InlineData("https://evil.example.org/abc")]
          [InlineData("javascript:alert(1)")]
          [InlineData("ftp://" + Host + "/abc")]
          [InlineData("https://user@" + Host + "/abc")]
          [InlineData("/abc")]
          [InlineData("not a page")]
          public async Task A_page_of_another_site_is_left_out(string page)
          {
               Assert.Equal(204, StatusOf(await Controller(Services()).Send(Message(page: page))));

               Assert.DoesNotContain("Page:", Posted());
          }

          [Fact]
          public async Task A_page_too_long_is_left_out()
          {
               await Controller(Services()).Send(Message(page: "https://" + Host + "/" + new string('p', 500)));

               Assert.DoesNotContain("Page:", Posted());
          }

          [Fact]
          public void A_page_of_the_site_over_http_or_on_another_port_is_kept()
          {
               var request = new DefaultHttpContext().Request;
               request.Host = new HostString(Host);

               Assert.Equal("http://" + Host + ":4200/x", FeedbackController.PageOf("http://" + Host + ":4200/x", request));
          }

          // ---- Discord's answers ----

          [Fact]
          public async Task Discords_limit_is_passed_on()
          {
               _discord.Answer = _ =>
               {
                    var answer = new HttpResponseMessage(HttpStatusCode.TooManyRequests);
                    answer.Headers.RetryAfter = new System.Net.Http.Headers.RetryConditionHeaderValue(TimeSpan.FromSeconds(7));
                    return answer;
               };
               var controller = Controller(Services());

               var result = await controller.Send(Message());

               Assert.Equal(429, StatusOf(result));
               Assert.Equal(FeedbackError.RateLimited, ErrorOf(result));
               Assert.Equal("7", controller.Response.Headers.RetryAfter.ToString());
          }

          [Theory]
          [InlineData(HttpStatusCode.InternalServerError)]
          [InlineData(HttpStatusCode.NotFound)]
          [InlineData(HttpStatusCode.Unauthorized)]
          [InlineData(HttpStatusCode.Redirect)]
          public async Task A_refusal_of_discord_is_a_bad_gateway(HttpStatusCode status)
          {
               _discord.Answer = _ => new HttpResponseMessage(status);

               var result = await Controller(Services()).Send(Message());

               Assert.Equal(502, StatusOf(result));
               Assert.Equal(FeedbackError.Unavailable, ErrorOf(result));
          }

          [Fact]
          public async Task Discord_out_of_reach_is_a_bad_gateway()
          {
               _discord.Answer = _ => throw new HttpRequestException(HttpRequestError.NameResolutionError);

               Assert.Equal(502, StatusOf(await Controller(Services()).Send(Message())));
          }

          // ---- the site's limits ----

          [Fact]
          public async Task The_sixth_message_of_a_client_in_ten_minutes_is_refused()
          {
               var services = Services();
               for (var i = 0; i < FeedbackLimiter.DefaultPerClient; i++)
                    Assert.Equal(204, StatusOf(await Controller(services).Send(Message())));

               var controller = Controller(services);
               var result = await controller.Send(Message());

               Assert.Equal(429, StatusOf(result));
               Assert.Equal(FeedbackError.RateLimited, ErrorOf(result));
               Assert.True(int.Parse(controller.Response.Headers.RetryAfter.ToString()) >= 1);
               Assert.Equal(FeedbackLimiter.DefaultPerClient, _discord.Requests.Count);

               // another client still may
               Assert.Equal(204, StatusOf(await Controller(services, address: "198.51.100.9").Send(Message())));
          }

          [Fact]
          public async Task Behind_the_ingress_the_client_is_the_last_forwarded_address()
          {
               var services = Services(limiter: new FeedbackLimiter(1, 100, TimeSpan.FromMinutes(10)));
               const string ingress = "10.0.0.1";

               Assert.Equal(204, StatusOf(await Controller(services, address: ingress, forwarded: "1.1.1.1, 203.0.113.7").Send(Message())));
               // the same client, whatever it puts in front
               Assert.Equal(429, StatusOf(await Controller(services, address: ingress, forwarded: "2.2.2.2, 203.0.113.7").Send(Message())));
               // another client behind the same ingress
               Assert.Equal(204, StatusOf(await Controller(services, address: ingress, forwarded: "203.0.113.8").Send(Message())));
          }

          [Fact]
          public async Task Everyone_together_has_a_limit_too()
          {
               var services = Services(limiter: new FeedbackLimiter(5, 2, TimeSpan.FromMinutes(10)));

               Assert.Equal(204, StatusOf(await Controller(services, address: "198.51.100.1").Send(Message())));
               Assert.Equal(204, StatusOf(await Controller(services, address: "198.51.100.2").Send(Message())));
               Assert.Equal(429, StatusOf(await Controller(services, address: "198.51.100.3").Send(Message())));
               Assert.Equal(2, _discord.Requests.Count);
          }

          [Fact]
          public async Task A_refused_message_spends_no_turn()
          {
               var services = Services(limiter: new FeedbackLimiter(1, 100, TimeSpan.FromMinutes(10)));

               Assert.Equal(400, StatusOf(await Controller(services).Send(Message(text: ""))));
               Assert.Equal(204, StatusOf(await Controller(services).Send(Message())));
          }

          [Fact]
          public void A_long_client_key_is_cut()
          {
               var context = new DefaultHttpContext();
               context.Request.Headers["X-Forwarded-For"] = new string('1', 500);

               Assert.Equal(FeedbackLimiter.MaxClientLength, FeedbackLimiter.ClientOf(context.Request).Length);
          }

          private sealed class FakeDiscord : HttpMessageHandler
          {
               public List<(HttpMethod Method, string Url)> Requests { get; } = new List<(HttpMethod, string)>();
               public List<JsonDocument> Bodies { get; } = new List<JsonDocument>();
               public Func<HttpRequestMessage, HttpResponseMessage> Answer { get; set; } = _ => new HttpResponseMessage(HttpStatusCode.NoContent);

               protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage message, CancellationToken cancellationToken)
               {
                    lock (Requests)
                         Requests.Add((message.Method, message.RequestUri!.AbsoluteUri));
                    var body = await message.Content!.ReadAsStringAsync(cancellationToken);
                    lock (Bodies)
                         Bodies.Add(JsonDocument.Parse(body));
                    return Answer(message);
               }
          }
     }
}
