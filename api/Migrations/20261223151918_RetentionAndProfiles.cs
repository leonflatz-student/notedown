using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Notedown.Api.Migrations
{
    /// <inheritdoc />
    public partial class RetentionAndProfiles : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "RetentionDays",
                table: "Notes",
                type: "INTEGER",
                nullable: false,
                defaultValue: 30); // NoteLimits.DefaultRetentionDays; 0 would let the cleanup delete every existing note

            migrationBuilder.CreateTable(
                name: "Profiles",
                columns: table => new
                {
                    ClientId = table.Column<Guid>(type: "TEXT", nullable: false),
                    Email = table.Column<string>(type: "TEXT", maxLength: 320, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Profiles", x => x.ClientId);
                });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "Profiles");

            migrationBuilder.DropColumn(
                name: "RetentionDays",
                table: "Notes");
        }
    }
}
