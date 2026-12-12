using System;
using System.Collections.Generic;
using System.IdentityModel.Tokens.Jwt;
using System.Linq;
using System.Security.Claims;
using System.Threading.Tasks;
using FightTimeLine.Controllers;
using FightTimeLine.DataLayer;
using FightTimeLine.DataModels;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Logging.Abstractions;
using Newtonsoft.Json;
using Xunit;

namespace FightTimeLine.Tests
{
     public class CatalogsControllerTests
     {
          private const long Boss = 93;

          private static CatalogsController Controller(LogFixture fixture, string signedInAs)
          {
               var httpContext = new DefaultHttpContext();
               if (signedInAs != null)
               {
                    httpContext.User = new ClaimsPrincipal(new ClaimsIdentity(
                         new[] { new Claim(JwtRegisteredClaimNames.Sub, signedInAs) }, "test"));
               }

               return new CatalogsController(fixture.NewContext(), NullLogger<CatalogsController>.Instance)
               {
                    ControllerContext = new ControllerContext { HttpContext = httpContext }
               };
          }

          private static CatalogAttack AkhMorn() => new CatalogAttack
          {
               Name = "Akh Morn",
               Type = 2,
               HitPattern = "stack",
               HitTargets = new List<string> { "@tanks" },
               RawDamage = 320000,
               Tags = new List<string> { "Share Damage" }
          };

          private static AttackCatalogData Catalog(string name = "Bahamut", bool isPrivate = false, string id = null,
               long reference = Boss, string game = "ffxiv", params CatalogAttack[] attacks)
          {
               return new AttackCatalogData
               {
                    Id = id,
                    Name = name,
                    IsPrivate = isPrivate,
                    Game = game,
                    Reference = reference,
                    Attacks = (attacks.Length > 0 ? attacks : new[] { AkhMorn() }).ToList()
               };
          }

          private static async Task<AttackCatalogData> SaveAsync(LogFixture fixture, string signedInAs, AttackCatalogData catalog)
          {
               var result = await Controller(fixture, signedInAs).Save(catalog);
               return Assert.IsType<AttackCatalogData>(Assert.IsType<JsonResult>(result).Value);
          }

          private static async Task<string> ProblemAsync(LogFixture fixture, AttackCatalogData catalog)
          {
               var result = await Controller(fixture, "Alice").Save(catalog);
               return Assert.IsType<AttackCatalogProblem>(Assert.IsType<BadRequestObjectResult>(result).Value).Problem;
          }

          private static async Task<AttackCatalogSummary[]> ListAsync(LogFixture fixture, string signedInAs,
               bool mineOnly = false, long reference = Boss, string game = "ffxiv")
          {
               return (await Controller(fixture, signedInAs).List(game, reference, mineOnly)).ToArray();
          }

          private static void AddAdmin(LogFixture fixture, string name)
          {
               using var context = fixture.NewContext();
               context.Users.Add(new UserEntity { Name = name, IsAdmin = true });
               context.SaveChanges();
          }

          // ---------------------------------------------------------------- saving

          [Fact]
          public async Task A_new_catalog_belongs_to_whoever_is_signed_in()
          {
               var fixture = new LogFixture();
               var sent = Catalog();
               sent.Owner = "Mallory";

               var saved = await SaveAsync(fixture, "Alice", sent);

               Assert.Equal("Alice", saved.Owner);
               Assert.True(saved.Mine);
               Assert.Equal(32, saved.Id.Length);
               using var context = fixture.NewContext();
               var stored = context.AttackCatalogs.Single();
               Assert.Equal("Alice", stored.UserName);
               Assert.Equal("Bahamut", stored.Name);
               Assert.Equal(Boss, stored.Reference);
               Assert.Equal("ffxiv", stored.Game);
               Assert.Equal(1, stored.AttackCount);
               Assert.Equal(stored.CreateDate, stored.ModifiedDate);
          }

          [Fact]
          public async Task Nobody_saves_a_catalog_without_signing_in()
          {
               var fixture = new LogFixture();

               var result = await Controller(fixture, null).Save(Catalog());

               Assert.IsType<UnauthorizedResult>(result);
               using var context = fixture.NewContext();
               Assert.Empty(context.AttackCatalogs);
          }

          // A public catalog is shown to everyone: what a plan knows of its players and of an
          // FFLogs report must not get into one, whatever a client sends.
          [Fact]
          public async Task Only_what_an_attack_is_is_kept()
          {
               var fixture = new LogFixture();
               var sent = JsonConvert.DeserializeObject<AttackCatalogData>(@"{
                    ""name"": ""  Bahamut  "", ""game"": ""ffxiv"", ""ref"": 93,
                    ""attacks"": [{
                         ""name"": "" Akh Morn "", ""type"": 2, ""offset"": ""01:30"",
                         ""hitPattern"": ""targeted"", ""hitTargets"": [""@target"", ""job-7"", ""@target""],
                         ""tags"": [""Tank Buster"", "" "", ""Tank Buster""],
                         ""rawDamage"": 210000, ""untargetable"": false, ""color"": ""red"", ""description"": "" "",
                         ""fflogsData"": { ""job-7"": { ""amount"": 1 } }, ""notHealed"": [""job-7""],
                         ""syncSettings"": ""{}"", ""pinned"": true
                    }]
               }");

               var saved = await SaveAsync(fixture, "Alice", sent);

               Assert.Equal("Bahamut", saved.Name);
               var attack = Assert.Single(saved.Attacks);
               Assert.Equal("Akh Morn", attack.Name);
               Assert.Equal(new[] { "@target" }, attack.HitTargets);
               Assert.Equal(new[] { "Tank Buster" }, attack.Tags);
               Assert.Null(attack.Untargetable);
               Assert.Null(attack.Description);
               using var context = fixture.NewContext();
               var data = context.AttackCatalogs.Single().Data;
               Assert.Equal(
                    @"[{""name"":""Akh Morn"",""type"":2,""tags"":[""Tank Buster""],""hitPattern"":""targeted"",""hitTargets"":[""@target""],""rawDamage"":210000,""color"":""red""}]",
                    data);
          }

          [Fact]
          public async Task What_is_not_a_damage_type_a_hit_a_damage_or_a_colour_is_left_out()
          {
               var fixture = new LogFixture();
               var odd = new CatalogAttack
               {
                    Name = "Odd",
                    Type = 9,
                    HitPattern = "everyone",
                    HitTargets = new List<string> { "@tanks" },
                    RawDamage = -5,
                    Color = "red; background: url(x)"
               };

               var saved = await SaveAsync(fixture, "Alice", Catalog(attacks: odd));

               var attack = Assert.Single(saved.Attacks);
               Assert.Null(attack.Type);
               Assert.Null(attack.HitPattern);
               Assert.Null(attack.HitTargets);
               Assert.Null(attack.RawDamage);
               Assert.Null(attack.Color);
          }

          [Fact]
          public async Task A_raidwide_keeps_no_groups()
          {
               var fixture = new LogFixture();
               var wide = new CatalogAttack { Name = "Gigaflare", HitPattern = "raidwide", HitTargets = new List<string> { "@tanks" } };

               var saved = await SaveAsync(fixture, "Alice", Catalog(attacks: wide));

               Assert.Null(saved.Attacks.Single().HitTargets);
          }

          public static IEnumerable<object[]> Refused()
          {
               yield return new object[] { "nameRequired", Catalog(name: "   ") };
               yield return new object[] { "nameTooLong", Catalog(name: new string('a', AttackCatalogEntity.MaxNameLength + 1)) };
               yield return new object[] { "gameRequired", Catalog(game: "") };
               yield return new object[] { "gameRequired", Catalog(game: new string('g', AttackCatalogEntity.MaxGameLength + 1)) };
               yield return new object[] { "bossRequired", Catalog(reference: 0) };
               yield return new object[] { "attacksRequired", new AttackCatalogData { Name = "Bahamut", Game = "ffxiv", Reference = Boss } };
               yield return new object[]
               {
                    "tooManyAttacks",
                    Catalog(attacks: Enumerable.Range(0, AttackCatalogRules.MaxAttacks + 1)
                         .Select(i => new CatalogAttack { Name = "Attack " + i }).ToArray())
               };
               yield return new object[] { "attackNameRequired", Catalog(attacks: new[] { AkhMorn(), new CatalogAttack { Name = " " } }) };
               yield return new object[]
               {
                    "attackTooLong",
                    Catalog(attacks: new CatalogAttack { Name = new string('a', AttackCatalogRules.MaxAttackNameLength + 1) })
               };
               yield return new object[]
               {
                    "attackTooLong",
                    Catalog(attacks: new CatalogAttack { Name = "Long", Description = new string('d', AttackCatalogRules.MaxDescriptionLength + 1) })
               };
               yield return new object[]
               {
                    "attackTooLong",
                    Catalog(attacks: new CatalogAttack { Name = "Long", Tags = new List<string> { new string('t', AttackCatalogRules.MaxTagLength + 1) } })
               };
               yield return new object[]
               {
                    "tooManyTags",
                    Catalog(attacks: new CatalogAttack
                    {
                         Name = "Tagged",
                         Tags = Enumerable.Range(0, AttackCatalogRules.MaxTags + 1).Select(i => "tag" + i).ToList()
                    })
               };
          }

          [Theory]
          [MemberData(nameof(Refused))]
          public async Task A_catalog_that_breaks_a_rule_is_not_saved(string problem, AttackCatalogData catalog)
          {
               var fixture = new LogFixture();

               Assert.Equal(problem, await ProblemAsync(fixture, catalog));

               using var context = fixture.NewContext();
               Assert.Empty(context.AttackCatalogs);
          }

          [Fact]
          public async Task The_problem_names_the_attack_it_is_about()
          {
               var fixture = new LogFixture();

               var result = await Controller(fixture, "Alice").Save(Catalog(attacks: new[] { AkhMorn(), new CatalogAttack() }));

               var problem = Assert.IsType<AttackCatalogProblem>(Assert.IsType<BadRequestObjectResult>(result).Value);
               Assert.Equal("attackNameRequired", problem.Problem);
               Assert.Equal(1, problem.Attack);
          }

          [Fact]
          public async Task An_account_has_a_limit_of_catalogs()
          {
               var fixture = new LogFixture();
               using (var context = fixture.NewContext())
               {
                    for (var i = 0; i < AttackCatalogRules.MaxCatalogsPerUser; i++)
                    {
                         context.AttackCatalogs.Add(new AttackCatalogEntity
                         {
                              Identifier = Guid.NewGuid(), Name = "c" + i, UserName = "Alice", Game = "ffxiv",
                              Reference = Boss, Data = "[]"
                         });
                    }
                    context.SaveChanges();
               }

               Assert.Equal("tooManyCatalogs", await ProblemAsync(fixture, Catalog()));
               // the limit is of the account: another one still saves
               Assert.Equal("Bob", (await SaveAsync(fixture, "Bob", Catalog())).Owner);
          }

          [Fact]
          public async Task Its_owner_changes_a_catalog_but_not_its_boss()
          {
               var fixture = new LogFixture();
               var made = await SaveAsync(fixture, "Alice", Catalog());
               var change = Catalog(name: "Bahamut Prime", isPrivate: true, id: made.Id, reference: 94, game: "other",
                    attacks: new[] { AkhMorn(), new CatalogAttack { Name = "Gigaflare" } });

               var saved = await SaveAsync(fixture, "Alice", change);

               Assert.Equal(made.Id, saved.Id);
               Assert.Equal("Bahamut Prime", saved.Name);
               Assert.True(saved.IsPrivate);
               Assert.Equal(Boss, saved.Reference);
               Assert.Equal("ffxiv", saved.Game);
               Assert.Equal(made.CreateDate, saved.CreateDate);
               Assert.True(saved.ModifiedDate >= made.ModifiedDate);
               using var context = fixture.NewContext();
               var stored = context.AttackCatalogs.Single();
               Assert.Equal(2, stored.AttackCount);
               Assert.Contains("Gigaflare", stored.Data);
          }

          [Fact]
          public async Task Nobody_else_changes_a_catalog()
          {
               var fixture = new LogFixture();
               var made = await SaveAsync(fixture, "Alice", Catalog());
               AddAdmin(fixture, "Admin");

               var byBob = await Controller(fixture, "Bob").Save(Catalog(name: "Mine now", id: made.Id));
               var byAdmin = await Controller(fixture, "Admin").Save(Catalog(name: "Mine now", id: made.Id));

               Assert.IsType<ForbidResult>(byBob);
               Assert.IsType<ForbidResult>(byAdmin);
               using var context = fixture.NewContext();
               Assert.Equal("Bahamut", context.AttackCatalogs.Single().Name);
          }

          [Fact]
          public async Task A_catalog_that_is_not_there_is_not_made_under_the_id_sent()
          {
               var fixture = new LogFixture();

               var unknown = await Controller(fixture, "Alice").Save(Catalog(id: Guid.NewGuid().ToString("N")));
               var notAnId = await Controller(fixture, "Alice").Save(Catalog(id: "nonsense"));

               Assert.IsType<NotFoundResult>(unknown);
               Assert.IsType<BadRequestObjectResult>(notAnId);
               using var context = fixture.NewContext();
               Assert.Empty(context.AttackCatalogs);
          }

          // ---------------------------------------------------------------- listing

          [Fact]
          public async Task The_list_of_a_boss_has_the_public_catalogs_and_the_callers_own()
          {
               var fixture = new LogFixture();
               await SaveAsync(fixture, "Alice", Catalog(name: "Alice public"));
               await SaveAsync(fixture, "Alice", Catalog(name: "Alice private", isPrivate: true));
               await SaveAsync(fixture, "Bob", Catalog(name: "Bob private", isPrivate: true));
               await SaveAsync(fixture, "Bob", Catalog(name: "Other boss", reference: 94));
               await SaveAsync(fixture, "Bob", Catalog(name: "Other game", game: "other"));

               Assert.Equal(new[] { "Alice public" }, (await ListAsync(fixture, null)).Select(c => c.Name));
               Assert.Equal(new[] { "Alice private", "Alice public" }, (await ListAsync(fixture, "Alice")).Select(c => c.Name));
               Assert.Equal(new[] { "Alice public", "Bob private" }, (await ListAsync(fixture, "Bob")).Select(c => c.Name));
               Assert.Equal(new[] { "Other boss" }, (await ListAsync(fixture, null, reference: 94)).Select(c => c.Name));
          }

          [Fact]
          public async Task The_list_says_whose_a_catalog_is_and_who_may_remove_it()
          {
               var fixture = new LogFixture();
               await SaveAsync(fixture, "Alice", Catalog(attacks: new[] { AkhMorn(), new CatalogAttack { Name = "Gigaflare" } }));
               AddAdmin(fixture, "Admin");

               var forAlice = Assert.Single(await ListAsync(fixture, "Alice"));
               var forBob = Assert.Single(await ListAsync(fixture, "Bob"));
               var forAdmin = Assert.Single(await ListAsync(fixture, "Admin"));
               var forVisitor = Assert.Single(await ListAsync(fixture, null));

               Assert.Equal("Alice", forBob.Owner);
               Assert.Equal(2, forBob.AttackCount);
               Assert.Equal(Boss, forBob.Reference);
               Assert.Equal((true, true), (forAlice.Mine, forAlice.CanRemove));
               Assert.Equal((false, false), (forBob.Mine, forBob.CanRemove));
               Assert.Equal((false, true), (forAdmin.Mine, forAdmin.CanRemove));
               Assert.Equal((false, false), (forVisitor.Mine, forVisitor.CanRemove));
          }

          [Fact]
          public async Task The_callers_own_only_leaves_out_the_public_ones_of_others()
          {
               var fixture = new LogFixture();
               await SaveAsync(fixture, "Alice", Catalog(name: "Alice public"));
               await SaveAsync(fixture, "Bob", Catalog(name: "Bob public"));
               await SaveAsync(fixture, "Bob", Catalog(name: "Bob private", isPrivate: true));

               Assert.Equal(new[] { "Bob private", "Bob public" }, (await ListAsync(fixture, "Bob", mineOnly: true)).Select(c => c.Name));
               Assert.Empty(await ListAsync(fixture, null, mineOnly: true));
          }

          [Fact]
          public async Task An_account_lists_its_catalogs_of_every_boss_of_a_game()
          {
               var fixture = new LogFixture();
               await SaveAsync(fixture, "Alice", Catalog(name: "First boss"));
               await SaveAsync(fixture, "Alice", Catalog(name: "Second boss", reference: 94, isPrivate: true));
               await SaveAsync(fixture, "Alice", Catalog(name: "Other game", game: "other"));
               await SaveAsync(fixture, "Bob", Catalog(name: "Bob's"));

               var mine = Assert.IsType<AttackCatalogSummary[]>(
                    Assert.IsType<JsonResult>(await Controller(fixture, "Alice").Mine("ffxiv")).Value);
               var visitor = await Controller(fixture, null).Mine("ffxiv");

               Assert.Equal(new[] { "First boss", "Second boss" }, mine.Select(c => c.Name));
               Assert.All(mine, c => Assert.True(c.Mine && c.CanRemove));
               Assert.IsType<UnauthorizedResult>(visitor);
          }

          // ---------------------------------------------------------------- reading

          [Fact]
          public async Task Everyone_reads_a_public_catalog_with_its_attacks()
          {
               var fixture = new LogFixture();
               var made = await SaveAsync(fixture, "Alice", Catalog());

               var read = Assert.IsType<AttackCatalogData>(
                    Assert.IsType<JsonResult>(await Controller(fixture, null).Get(made.Id)).Value);

               Assert.Equal("Bahamut", read.Name);
               Assert.Equal("Alice", read.Owner);
               Assert.False(read.Mine);
               var attack = Assert.Single(read.Attacks);
               Assert.Equal("Akh Morn", attack.Name);
               Assert.Equal(320000, attack.RawDamage);
               Assert.Equal(new[] { "@tanks" }, attack.HitTargets);
          }

          [Fact]
          public async Task Only_its_owner_reads_a_private_catalog()
          {
               var fixture = new LogFixture();
               var made = await SaveAsync(fixture, "Alice", Catalog(isPrivate: true));
               AddAdmin(fixture, "Admin");

               Assert.IsType<UnauthorizedResult>(await Controller(fixture, null).Get(made.Id));
               Assert.IsType<ForbidResult>(await Controller(fixture, "Bob").Get(made.Id));
               Assert.IsType<ForbidResult>(await Controller(fixture, "Admin").Get(made.Id));
               var own = Assert.IsType<AttackCatalogData>(
                    Assert.IsType<JsonResult>(await Controller(fixture, "Alice").Get(made.Id)).Value);
               Assert.True(own.Mine);
          }

          [Fact]
          public async Task Reading_tells_a_catalog_that_is_not_there_from_an_id_that_is_none()
          {
               var fixture = new LogFixture();

               Assert.IsType<NotFoundResult>(await Controller(fixture, null).Get(Guid.NewGuid().ToString("N")));
               Assert.IsType<BadRequestObjectResult>(await Controller(fixture, null).Get("nonsense"));
          }

          // ---------------------------------------------------------------- removing

          [Fact]
          public async Task An_account_removes_its_own_catalogs_only()
          {
               var fixture = new LogFixture();
               var alices = await SaveAsync(fixture, "Alice", Catalog(name: "Alice's"));
               var bobs = await SaveAsync(fixture, "Bob", Catalog(name: "Bob's"));

               var result = await Controller(fixture, "Bob").Remove(new[] { alices.Id, bobs.Id, "nonsense" });

               Assert.Equal(1, Assert.IsType<OkObjectResult>(result).Value);
               using var context = fixture.NewContext();
               Assert.Equal(new[] { "Alice's" }, context.AttackCatalogs.Select(c => c.Name).ToArray());
          }

          [Fact]
          public async Task An_administrator_removes_any_catalog_and_a_visitor_none()
          {
               var fixture = new LogFixture();
               var alices = await SaveAsync(fixture, "Alice", Catalog());
               AddAdmin(fixture, "Admin");

               var byVisitor = await Controller(fixture, null).Remove(new[] { alices.Id });
               Assert.IsType<UnauthorizedResult>(byVisitor);
               using (var context = fixture.NewContext())
                    Assert.Single(context.AttackCatalogs);

               var byAdmin = await Controller(fixture, "Admin").Remove(new[] { alices.Id });
               Assert.Equal(1, Assert.IsType<OkObjectResult>(byAdmin).Value);
               using (var context = fixture.NewContext())
                    Assert.Empty(context.AttackCatalogs);
          }
     }
}
