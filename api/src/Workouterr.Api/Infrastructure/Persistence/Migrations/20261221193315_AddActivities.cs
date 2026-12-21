using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Workouterr.Api.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddActivities : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "activities",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false),
                    user_id = table.Column<Guid>(type: "uuid", nullable: false),
                    source = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                    source_id = table.Column<string>(type: "character varying(32)", maxLength: 32, nullable: false),
                    name = table.Column<string>(type: "text", nullable: false),
                    sport = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                    sport_type = table.Column<string>(type: "character varying(32)", maxLength: 32, nullable: true),
                    started_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    time_zone = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                    local_started_at = table.Column<DateTime>(type: "timestamp without time zone", nullable: false),
                    distance_meters = table.Column<decimal>(type: "numeric", nullable: true),
                    moving_time_seconds = table.Column<int>(type: "integer", nullable: true),
                    elapsed_time_seconds = table.Column<int>(type: "integer", nullable: true),
                    elevation_gain_meters = table.Column<decimal>(type: "numeric", nullable: true),
                    average_heart_rate = table.Column<decimal>(type: "numeric", nullable: true),
                    max_heart_rate = table.Column<decimal>(type: "numeric", nullable: true),
                    calories = table.Column<decimal>(type: "numeric", nullable: true),
                    commute = table.Column<bool>(type: "boolean", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_activities", x => x.id);
                    table.ForeignKey(
                        name: "fk_activities_users_user_id",
                        column: x => x.user_id,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "strava_archive_imports",
                columns: table => new
                {
                    user_id = table.Column<Guid>(type: "uuid", nullable: false),
                    imported_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    added = table.Column<int>(type: "integer", nullable: false),
                    updated = table.Column<int>(type: "integer", nullable: false),
                    removed = table.Column<int>(type: "integer", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_strava_archive_imports", x => x.user_id);
                    table.ForeignKey(
                        name: "fk_strava_archive_imports_users_user_id",
                        column: x => x.user_id,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "ix_activities_user_id_local_started_at",
                table: "activities",
                columns: new[] { "user_id", "local_started_at" });

            migrationBuilder.CreateIndex(
                name: "ix_activities_user_id_source_source_id",
                table: "activities",
                columns: new[] { "user_id", "source", "source_id" },
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "activities");

            migrationBuilder.DropTable(
                name: "strava_archive_imports");
        }
    }
}
