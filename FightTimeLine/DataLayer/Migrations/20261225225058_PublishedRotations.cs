using System;
using Microsoft.EntityFrameworkCore.Migrations;
using MySql.EntityFrameworkCore.Metadata;

#nullable disable

namespace FightTimeLine.DataLayer.Migrations;

/// <inheritdoc />
public partial class _20261225225058_PublishedRotations : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.CreateTable(
            name: "PublishedRotations",
            columns: table => new
            {
                Id = table.Column<int>(type: "int", nullable: false)
                    .Annotation("MySQL:ValueGenerationStrategy", MySQLValueGenerationStrategy.IdentityColumn),
                Identifier = table.Column<Guid>(type: "char(36)", nullable: false),
                UserName = table.Column<string>(type: "varchar(255)", maxLength: 255, nullable: false),
                Title = table.Column<string>(type: "varchar(80)", maxLength: 80, nullable: false),
                Description = table.Column<string>(type: "varchar(500)", maxLength: 500, nullable: true),
                Job = table.Column<string>(type: "varchar(8)", maxLength: 8, nullable: false),
                Level = table.Column<int>(type: "int", nullable: false),
                Data = table.Column<string>(type: "longtext", nullable: false),
                Preview = table.Column<string>(type: "longtext", nullable: false),
                Pps = table.Column<double>(type: "double", nullable: false),
                Gcd = table.Column<int>(type: "int", nullable: false),
                Opener = table.Column<int>(type: "int", nullable: false),
                Loop = table.Column<int>(type: "int", nullable: false),
                Buffs = table.Column<bool>(type: "tinyint(1)", nullable: false),
                Likes = table.Column<int>(type: "int", nullable: false),
                CreateDate = table.Column<DateTime>(type: "datetime(6)", precision: 6, nullable: false),
                ModifiedDate = table.Column<DateTime>(type: "datetime(6)", precision: 6, nullable: false),
                RemovedReason = table.Column<string>(type: "varchar(500)", maxLength: 500, nullable: true),
                RemovedDate = table.Column<DateTime>(type: "datetime(6)", precision: 6, nullable: true)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_PublishedRotations", x => x.Id);
            })
            .Annotation("MySQL:Charset", "utf8mb4");

        migrationBuilder.CreateTable(
            name: "RotationBookmarks",
            columns: table => new
            {
                Id = table.Column<int>(type: "int", nullable: false)
                    .Annotation("MySQL:ValueGenerationStrategy", MySQLValueGenerationStrategy.IdentityColumn),
                Rotation = table.Column<Guid>(type: "char(36)", nullable: false),
                UserName = table.Column<string>(type: "varchar(255)", maxLength: 255, nullable: false),
                CreateDate = table.Column<DateTime>(type: "datetime(6)", precision: 6, nullable: false),
                SeenDate = table.Column<DateTime>(type: "datetime(6)", precision: 6, nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_RotationBookmarks", x => x.Id);
            })
            .Annotation("MySQL:Charset", "utf8mb4");

        migrationBuilder.CreateTable(
            name: "RotationLikes",
            columns: table => new
            {
                Id = table.Column<int>(type: "int", nullable: false)
                    .Annotation("MySQL:ValueGenerationStrategy", MySQLValueGenerationStrategy.IdentityColumn),
                Rotation = table.Column<Guid>(type: "char(36)", nullable: false),
                UserName = table.Column<string>(type: "varchar(255)", maxLength: 255, nullable: false),
                CreateDate = table.Column<DateTime>(type: "datetime(6)", precision: 6, nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_RotationLikes", x => x.Id);
            })
            .Annotation("MySQL:Charset", "utf8mb4");

        migrationBuilder.CreateIndex(
            name: "IX_PublishedRotations_Identifier",
            table: "PublishedRotations",
            column: "Identifier",
            unique: true);

        migrationBuilder.CreateIndex(
            name: "IX_PublishedRotations_Job",
            table: "PublishedRotations",
            column: "Job");

        migrationBuilder.CreateIndex(
            name: "IX_PublishedRotations_UserName",
            table: "PublishedRotations",
            column: "UserName");

        migrationBuilder.CreateIndex(
            name: "IX_RotationBookmarks_Rotation_UserName",
            table: "RotationBookmarks",
            columns: new[] { "Rotation", "UserName" },
            unique: true);

        migrationBuilder.CreateIndex(
            name: "IX_RotationBookmarks_UserName",
            table: "RotationBookmarks",
            column: "UserName");

        migrationBuilder.CreateIndex(
            name: "IX_RotationLikes_Rotation_UserName",
            table: "RotationLikes",
            columns: new[] { "Rotation", "UserName" },
            unique: true);

        migrationBuilder.CreateIndex(
            name: "IX_RotationLikes_UserName",
            table: "RotationLikes",
            column: "UserName");
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropTable(
            name: "PublishedRotations");

        migrationBuilder.DropTable(
            name: "RotationBookmarks");

        migrationBuilder.DropTable(
            name: "RotationLikes");
    }
}
