using System;
using Microsoft.EntityFrameworkCore.Migrations;
using MySql.EntityFrameworkCore.Metadata;

#nullable disable

namespace FightTimeLine.DataLayer.Migrations;

/// <inheritdoc />
public partial class _20261212085748_Initial : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AlterDatabase()
            .Annotation("MySQL:Charset", "utf8mb4");

        migrationBuilder.CreateTable(
            name: "Bosses",
            columns: table => new
            {
                Id = table.Column<int>(type: "int", nullable: false)
                    .Annotation("MySQL:ValueGenerationStrategy", MySQLValueGenerationStrategy.IdentityColumn),
                Identifier = table.Column<Guid>(type: "char(36)", nullable: false),
                Name = table.Column<string>(type: "longtext", nullable: true),
                UserName = table.Column<string>(type: "longtext", nullable: true),
                IsPrivate = table.Column<bool>(type: "tinyint(1)", nullable: false),
                Data = table.Column<string>(type: "longtext", nullable: true),
                Reference = table.Column<long>(type: "bigint", nullable: true),
                Game = table.Column<string>(type: "longtext", nullable: true),
                CreateDate = table.Column<DateTime>(type: "datetime(6)", precision: 6, nullable: true),
                ModifiedDate = table.Column<DateTime>(type: "datetime(6)", precision: 6, nullable: true)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_Bosses", x => x.Id);
            })
            .Annotation("MySQL:Charset", "utf8mb4");

        migrationBuilder.CreateTable(
            name: "Commands",
            columns: table => new
            {
                Id = table.Column<int>(type: "int", nullable: false)
                    .Annotation("MySQL:ValueGenerationStrategy", MySQLValueGenerationStrategy.IdentityColumn),
                Fight = table.Column<Guid>(type: "char(36)", nullable: false),
                UserName = table.Column<string>(type: "longtext", nullable: true),
                DateCreated = table.Column<DateTime>(type: "datetime(6)", precision: 6, nullable: false),
                Body = table.Column<string>(type: "longtext", nullable: true),
                Origin = table.Column<string>(type: "varchar(64)", maxLength: 64, nullable: true),
                Number = table.Column<int>(type: "int", nullable: true)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_Commands", x => x.Id);
            })
            .Annotation("MySQL:Charset", "utf8mb4");

        migrationBuilder.CreateTable(
            name: "DataProtectionKeys",
            columns: table => new
            {
                Id = table.Column<int>(type: "int", nullable: false)
                    .Annotation("MySQL:ValueGenerationStrategy", MySQLValueGenerationStrategy.IdentityColumn),
                FriendlyName = table.Column<string>(type: "longtext", nullable: true),
                Xml = table.Column<string>(type: "longtext", nullable: true)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_DataProtectionKeys", x => x.Id);
            })
            .Annotation("MySQL:Charset", "utf8mb4");

        migrationBuilder.CreateTable(
            name: "Fights",
            columns: table => new
            {
                Id = table.Column<int>(type: "int", nullable: false)
                    .Annotation("MySQL:ValueGenerationStrategy", MySQLValueGenerationStrategy.IdentityColumn),
                Identifier = table.Column<Guid>(type: "char(36)", nullable: false),
                Name = table.Column<string>(type: "longtext", nullable: true),
                UserName = table.Column<string>(type: "longtext", nullable: true),
                Data = table.Column<string>(type: "longtext", nullable: true),
                Game = table.Column<string>(type: "longtext", nullable: true),
                IsDraft = table.Column<bool>(type: "tinyint(1)", nullable: true),
                CreateDate = table.Column<DateTime>(type: "datetime(6)", precision: 6, nullable: true),
                ModifiedDate = table.Column<DateTime>(type: "datetime(6)", precision: 6, nullable: true)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_Fights", x => x.Id);
            })
            .Annotation("MySQL:Charset", "utf8mb4");

        migrationBuilder.CreateTable(
            name: "Sessions",
            columns: table => new
            {
                Id = table.Column<int>(type: "int", nullable: false)
                    .Annotation("MySQL:ValueGenerationStrategy", MySQLValueGenerationStrategy.IdentityColumn),
                Fight = table.Column<Guid>(type: "char(36)", nullable: false),
                UserName = table.Column<string>(type: "longtext", nullable: true),
                UserId = table.Column<string>(type: "longtext", nullable: true),
                LastTouched = table.Column<DateTime>(type: "datetime(6)", precision: 6, nullable: true)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_Sessions", x => x.Id);
            })
            .Annotation("MySQL:Charset", "utf8mb4");

        migrationBuilder.CreateTable(
            name: "Users",
            columns: table => new
            {
                Id = table.Column<int>(type: "int", nullable: false)
                    .Annotation("MySQL:ValueGenerationStrategy", MySQLValueGenerationStrategy.IdentityColumn),
                Name = table.Column<string>(type: "varchar(255)", maxLength: 255, nullable: true),
                PasswordHash = table.Column<string>(type: "varchar(255)", maxLength: 255, nullable: true),
                IsAdmin = table.Column<bool>(type: "tinyint(1)", nullable: false),
                GoogleSubject = table.Column<string>(type: "varchar(255)", maxLength: 255, nullable: true)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_Users", x => x.Id);
            })
            .Annotation("MySQL:Charset", "utf8mb4");

        migrationBuilder.CreateIndex(
            name: "IX_Commands_Fight_Id",
            table: "Commands",
            columns: new[] { "Fight", "Id" });

        migrationBuilder.CreateIndex(
            name: "IX_Commands_Fight_Origin_Number",
            table: "Commands",
            columns: new[] { "Fight", "Origin", "Number" },
            unique: true);

        migrationBuilder.CreateIndex(
            name: "IX_Fights_Identifier",
            table: "Fights",
            column: "Identifier");

        migrationBuilder.CreateIndex(
            name: "IX_Users_GoogleSubject",
            table: "Users",
            column: "GoogleSubject",
            unique: true);

        migrationBuilder.CreateIndex(
            name: "IX_Users_Name",
            table: "Users",
            column: "Name",
            unique: true);
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropTable(
            name: "Bosses");

        migrationBuilder.DropTable(
            name: "Commands");

        migrationBuilder.DropTable(
            name: "DataProtectionKeys");

        migrationBuilder.DropTable(
            name: "Fights");

        migrationBuilder.DropTable(
            name: "Sessions");

        migrationBuilder.DropTable(
            name: "Users");
    }
}
