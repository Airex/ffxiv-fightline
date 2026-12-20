using System;
using Microsoft.EntityFrameworkCore.Migrations;
using MySql.EntityFrameworkCore.Metadata;

#nullable disable

namespace FightTimeLine.DataLayer.Migrations;

/// <inheritdoc />
public partial class _20261220002607_PlanVersions : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.CreateTable(
            name: "PlanVersions",
            columns: table => new
            {
                Id = table.Column<int>(type: "int", nullable: false)
                    .Annotation("MySQL:ValueGenerationStrategy", MySQLValueGenerationStrategy.IdentityColumn),
                Identifier = table.Column<Guid>(type: "char(36)", nullable: false),
                Fight = table.Column<Guid>(type: "char(36)", nullable: false),
                Name = table.Column<string>(type: "varchar(100)", maxLength: 100, nullable: false),
                UserName = table.Column<string>(type: "varchar(255)", maxLength: 255, nullable: false),
                Data = table.Column<string>(type: "longtext", nullable: false),
                Automatic = table.Column<bool>(type: "tinyint(1)", nullable: false),
                CreateDate = table.Column<DateTime>(type: "datetime(6)", precision: 6, nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_PlanVersions", x => x.Id);
            })
            .Annotation("MySQL:Charset", "utf8mb4");

        migrationBuilder.CreateIndex(
            name: "IX_PlanVersions_Fight",
            table: "PlanVersions",
            column: "Fight");

        migrationBuilder.CreateIndex(
            name: "IX_PlanVersions_Identifier",
            table: "PlanVersions",
            column: "Identifier",
            unique: true);
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropTable(
            name: "PlanVersions");
    }
}
