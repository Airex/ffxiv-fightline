using FightTimeLine;
using Microsoft.AspNetCore.Http;
using Xunit;

namespace FightTimeLine.Tests
{
     public class ResponseCompressionTests
     {
          [Theory]
          [InlineData("/")]
          [InlineData("/main-F63XMMMA.js")]
          [InlineData("/ng-zorro-antd.dark.css")]
          [InlineData("/assets/i18n/lang_en.json")]
          [InlineData("/robots.txt")]
          [InlineData("/boss/123")]
          [InlineData("/apidocs")]
          public void The_site_files_are_compressed(string path)
          {
               Assert.True(Startup.IsCompressible(new PathString(path)));
          }

          [Theory]
          [InlineData("/api")]
          [InlineData("/api/token/login")]
          [InlineData("/API/Fights/Search")]
          [InlineData("/api/google/config")]
          [InlineData("/fighthub")]
          [InlineData("/fighthub/negotiate")]
          public void The_api_and_the_hub_are_not_compressed(string path)
          {
               Assert.False(Startup.IsCompressible(new PathString(path)));
          }
     }
}
