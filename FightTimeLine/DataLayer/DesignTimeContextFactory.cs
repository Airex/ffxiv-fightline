using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;

namespace FightTimeLine.DataLayer
{
     /// <summary>
     /// The context as the EF tools make it (<c>dotnet ef migrations add</c>): with the MySQL
     /// provider and no database behind it. A migration is written from the model alone, so the
     /// tools need no connection string, no secrets and no server running.
     /// </summary>
     public sealed class DesignTimeContextFactory : IDesignTimeDbContextFactory<FightTimelineDataContext>
     {
          public FightTimelineDataContext CreateDbContext(string[] args)
          {
               var options = new DbContextOptionsBuilder<FightTimelineDataContext>()
                    .UseMySQL("server=localhost;database=ftl")
                    .Options;
               return new FightTimelineDataContext(options);
          }
     }
}
