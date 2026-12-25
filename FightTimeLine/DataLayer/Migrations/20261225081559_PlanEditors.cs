using System;
using Microsoft.EntityFrameworkCore.Migrations;
using MySql.EntityFrameworkCore.Metadata;

#nullable disable

namespace FightTimeLine.DataLayer.Migrations;

/// <inheritdoc />
public partial class _20261225081559_PlanEditors : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<bool>(
            name: "EditorsOnly",
            table: "Fights",
            type: "tinyint(1)",
            nullable: true);

        migrationBuilder.CreateTable(
            name: "PlanEditors",
            columns: table => new
            {
                Id = table.Column<int>(type: "int", nullable: false)
                    .Annotation("MySQL:ValueGenerationStrategy", MySQLValueGenerationStrategy.IdentityColumn),
                Fight = table.Column<Guid>(type: "char(36)", nullable: false),
                UserName = table.Column<string>(type: "varchar(255)", maxLength: 255, nullable: false),
                AddedDate = table.Column<DateTime>(type: "datetime(6)", precision: 6, nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_PlanEditors", x => x.Id);
            })
            .Annotation("MySQL:Charset", "utf8mb4");

        migrationBuilder.CreateTable(
            name: "PlanInvites",
            columns: table => new
            {
                Id = table.Column<int>(type: "int", nullable: false)
                    .Annotation("MySQL:ValueGenerationStrategy", MySQLValueGenerationStrategy.IdentityColumn),
                Identifier = table.Column<Guid>(type: "char(36)", nullable: false),
                Fight = table.Column<Guid>(type: "char(36)", nullable: false),
                TokenHash = table.Column<string>(type: "varchar(64)", maxLength: 64, nullable: false),
                CreateDate = table.Column<DateTime>(type: "datetime(6)", precision: 6, nullable: false),
                ExpireDate = table.Column<DateTime>(type: "datetime(6)", precision: 6, nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_PlanInvites", x => x.Id);
            })
            .Annotation("MySQL:Charset", "utf8mb4");

        migrationBuilder.CreateIndex(
            name: "IX_PlanEditors_Fight_UserName",
            table: "PlanEditors",
            columns: new[] { "Fight", "UserName" },
            unique: true);

        migrationBuilder.CreateIndex(
            name: "IX_PlanEditors_UserName",
            table: "PlanEditors",
            column: "UserName");

        migrationBuilder.CreateIndex(
            name: "IX_PlanInvites_Fight",
            table: "PlanInvites",
            column: "Fight");

        migrationBuilder.CreateIndex(
            name: "IX_PlanInvites_Identifier",
            table: "PlanInvites",
            column: "Identifier",
            unique: true);

        migrationBuilder.CreateIndex(
            name: "IX_PlanInvites_TokenHash",
            table: "PlanInvites",
            column: "TokenHash",
            unique: true);
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropTable(
            name: "PlanEditors");

        migrationBuilder.DropTable(
            name: "PlanInvites");

        migrationBuilder.DropColumn(
            name: "EditorsOnly",
            table: "Fights");
    }
}
