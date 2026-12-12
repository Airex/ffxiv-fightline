using System;
using Microsoft.EntityFrameworkCore.Migrations;
using MySql.EntityFrameworkCore.Metadata;

#nullable disable

namespace FightTimeLine.DataLayer.Migrations;

/// <inheritdoc />
public partial class _20261212090209_AttackCatalogs : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.CreateTable(
            name: "AttackCatalogs",
            columns: table => new
            {
                Id = table.Column<int>(type: "int", nullable: false)
                    .Annotation("MySQL:ValueGenerationStrategy", MySQLValueGenerationStrategy.IdentityColumn),
                Identifier = table.Column<Guid>(type: "char(36)", nullable: false),
                Name = table.Column<string>(type: "varchar(100)", maxLength: 100, nullable: false),
                UserName = table.Column<string>(type: "varchar(255)", maxLength: 255, nullable: false),
                IsPrivate = table.Column<bool>(type: "tinyint(1)", nullable: false),
                Game = table.Column<string>(type: "varchar(32)", maxLength: 32, nullable: false),
                Reference = table.Column<long>(type: "bigint", nullable: false),
                Data = table.Column<string>(type: "longtext", nullable: false),
                AttackCount = table.Column<int>(type: "int", nullable: false),
                CreateDate = table.Column<DateTime>(type: "datetime(6)", precision: 6, nullable: false),
                ModifiedDate = table.Column<DateTime>(type: "datetime(6)", precision: 6, nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_AttackCatalogs", x => x.Id);
            })
            .Annotation("MySQL:Charset", "utf8mb4");

        migrationBuilder.CreateIndex(
            name: "IX_AttackCatalogs_Game_Reference",
            table: "AttackCatalogs",
            columns: new[] { "Game", "Reference" });

        migrationBuilder.CreateIndex(
            name: "IX_AttackCatalogs_Identifier",
            table: "AttackCatalogs",
            column: "Identifier",
            unique: true);

        migrationBuilder.CreateIndex(
            name: "IX_AttackCatalogs_UserName",
            table: "AttackCatalogs",
            column: "UserName");
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropTable(
            name: "AttackCatalogs");
    }
}
