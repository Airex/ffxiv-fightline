using System;
using FightTimeLine;
using Microsoft.AspNetCore.Http;
using Xunit;

namespace FightTimeLine.Tests
{
     public class StaticFileCachingTests
     {
          // their names stay the same from release to release: kept for 30 days, a release's new
          // texts did not show without a hard refresh
          [Theory]
          [InlineData("/assets/docs/en/tables.md")]
          [InlineData("/assets/changelog/8.12.2026.md")]
          [InlineData("/assets/i18n/lang_en.json")]
          [InlineData("/Assets/Docs/de/fflogs.md")]
          [InlineData("/index.html")]
          public void The_texts_and_the_page_are_asked_for_each_time(string path)
          {
               var cache = Startup.CacheControlFor(new PathString(path));

               Assert.True(cache.NoCache);
               Assert.Null(cache.MaxAge);
          }

          [Theory]
          [InlineData("/main-AB12CD34.js")]
          [InlineData("/chunk-ZX98YW76.js")]
          [InlineData("/assets/images/ffhqicons/000000/000001.png")]
          [InlineData("/assets/outline/menu.svg")]
          [InlineData("/assets/docsx/a.md")]
          public void Bundles_and_pictures_are_kept_for_30_days(string path)
          {
               var cache = Startup.CacheControlFor(new PathString(path));

               Assert.False(cache.NoCache);
               Assert.True(cache.Public);
               Assert.Equal(TimeSpan.FromDays(30), cache.MaxAge);
          }
     }
}
