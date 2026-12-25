using System;
using Microsoft.EntityFrameworkCore.Migrations;
using MySql.EntityFrameworkCore.Metadata;

#nullable disable

namespace FightTimeLine.DataLayer.Migrations;

/// <inheritdoc />
public partial class _20261225151542_PublishedPlans : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.CreateTable(
            name: "PlanBookmarks",
            columns: table => new
            {
                Id = table.Column<int>(type: "int", nullable: false)
                    .Annotation("MySQL:ValueGenerationStrategy", MySQLValueGenerationStrategy.IdentityColumn),
                Plan = table.Column<Guid>(type: "char(36)", nullable: false),
                UserName = table.Column<string>(type: "varchar(255)", maxLength: 255, nullable: false),
                CreateDate = table.Column<DateTime>(type: "datetime(6)", precision: 6, nullable: false),
                SeenDate = table.Column<DateTime>(type: "datetime(6)", precision: 6, nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_PlanBookmarks", x => x.Id);
            })
            .Annotation("MySQL:Charset", "utf8mb4");

        migrationBuilder.CreateTable(
            name: "PlanLikes",
            columns: table => new
            {
                Id = table.Column<int>(type: "int", nullable: false)
                    .Annotation("MySQL:ValueGenerationStrategy", MySQLValueGenerationStrategy.IdentityColumn),
                Plan = table.Column<Guid>(type: "char(36)", nullable: false),
                UserName = table.Column<string>(type: "varchar(255)", maxLength: 255, nullable: false),
                CreateDate = table.Column<DateTime>(type: "datetime(6)", precision: 6, nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_PlanLikes", x => x.Id);
            })
            .Annotation("MySQL:Charset", "utf8mb4");

        migrationBuilder.CreateTable(
            name: "PublishedPlans",
            columns: table => new
            {
                Id = table.Column<int>(type: "int", nullable: false)
                    .Annotation("MySQL:ValueGenerationStrategy", MySQLValueGenerationStrategy.IdentityColumn),
                Identifier = table.Column<Guid>(type: "char(36)", nullable: false),
                Source = table.Column<Guid>(type: "char(36)", nullable: false),
                UserName = table.Column<string>(type: "varchar(255)", maxLength: 255, nullable: false),
                Title = table.Column<string>(type: "varchar(100)", maxLength: 100, nullable: false),
                Description = table.Column<string>(type: "varchar(500)", maxLength: 500, nullable: true),
                Game = table.Column<string>(type: "varchar(32)", maxLength: 32, nullable: false),
                Reference = table.Column<long>(type: "bigint", nullable: false),
                FightName = table.Column<string>(type: "varchar(100)", maxLength: 100, nullable: false),
                Jobs = table.Column<string>(type: "varchar(255)", maxLength: 255, nullable: false),
                Level = table.Column<int>(type: "int", nullable: false),
                Attacks = table.Column<int>(type: "int", nullable: false),
                Length = table.Column<int>(type: "int", nullable: false),
                Data = table.Column<string>(type: "longtext", nullable: false),
                Likes = table.Column<int>(type: "int", nullable: false),
                CreateDate = table.Column<DateTime>(type: "datetime(6)", precision: 6, nullable: false),
                ModifiedDate = table.Column<DateTime>(type: "datetime(6)", precision: 6, nullable: false),
                RemovedReason = table.Column<string>(type: "varchar(500)", maxLength: 500, nullable: true),
                RemovedDate = table.Column<DateTime>(type: "datetime(6)", precision: 6, nullable: true)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_PublishedPlans", x => x.Id);
            })
            .Annotation("MySQL:Charset", "utf8mb4");

        migrationBuilder.CreateIndex(
            name: "IX_PlanBookmarks_Plan_UserName",
            table: "PlanBookmarks",
            columns: new[] { "Plan", "UserName" },
            unique: true);

        migrationBuilder.CreateIndex(
            name: "IX_PlanBookmarks_UserName",
            table: "PlanBookmarks",
            column: "UserName");

        migrationBuilder.CreateIndex(
            name: "IX_PlanLikes_Plan_UserName",
            table: "PlanLikes",
            columns: new[] { "Plan", "UserName" },
            unique: true);

        migrationBuilder.CreateIndex(
            name: "IX_PlanLikes_UserName",
            table: "PlanLikes",
            column: "UserName");

        migrationBuilder.CreateIndex(
            name: "IX_PublishedPlans_Game_Reference",
            table: "PublishedPlans",
            columns: new[] { "Game", "Reference" });

        migrationBuilder.CreateIndex(
            name: "IX_PublishedPlans_Identifier",
            table: "PublishedPlans",
            column: "Identifier",
            unique: true);

        migrationBuilder.CreateIndex(
            name: "IX_PublishedPlans_Source",
            table: "PublishedPlans",
            column: "Source",
            unique: true);

        migrationBuilder.CreateIndex(
            name: "IX_PublishedPlans_UserName",
            table: "PublishedPlans",
            column: "UserName");
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropTable(
            name: "PlanBookmarks");

        migrationBuilder.DropTable(
            name: "PlanLikes");

        migrationBuilder.DropTable(
            name: "PublishedPlans");
    }
}
