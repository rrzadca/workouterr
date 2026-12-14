using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Workouterr.Api.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddStravaConnections : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "strava_connections",
                columns: table => new
                {
                    user_id = table.Column<Guid>(type: "uuid", nullable: false),
                    athlete_id = table.Column<long>(type: "bigint", nullable: false),
                    athlete_name = table.Column<string>(type: "character varying(100)", maxLength: 100, nullable: false),
                    encrypted_access_token = table.Column<string>(type: "text", nullable: false),
                    encrypted_refresh_token = table.Column<string>(type: "text", nullable: false),
                    access_token_expires_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    auto_upload = table.Column<bool>(type: "boolean", nullable: false),
                    connected_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_strava_connections", x => x.user_id);
                    table.ForeignKey(
                        name: "fk_strava_connections_users_user_id",
                        column: x => x.user_id,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "ix_strava_connections_athlete_id",
                table: "strava_connections",
                column: "athlete_id",
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "strava_connections");
        }
    }
}
