using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Workouterr.Api.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddAuthAttempts : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "auth_attempts",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false),
                    action = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                    email_hash = table.Column<byte[]>(type: "bytea", maxLength: 32, nullable: false),
                    network_hash = table.Column<byte[]>(type: "bytea", maxLength: 32, nullable: true),
                    attempted_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_auth_attempts", x => x.id);
                });

            migrationBuilder.CreateIndex(
                name: "ix_auth_attempts_action_email_hash_attempted_at",
                table: "auth_attempts",
                columns: new[] { "action", "email_hash", "attempted_at" });

            migrationBuilder.CreateIndex(
                name: "ix_auth_attempts_action_network_hash_attempted_at",
                table: "auth_attempts",
                columns: new[] { "action", "network_hash", "attempted_at" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "auth_attempts");
        }
    }
}
