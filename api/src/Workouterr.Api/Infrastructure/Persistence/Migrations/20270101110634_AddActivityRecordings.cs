using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Workouterr.Api.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddActivityRecordings : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "activity_recordings",
                columns: table => new
                {
                    activity_id = table.Column<Guid>(type: "uuid", nullable: false),
                    started_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    seconds = table.Column<int[]>(type: "integer[]", nullable: false),
                    latitudes = table.Column<int?[]>(type: "integer[]", nullable: true),
                    longitudes = table.Column<int?[]>(type: "integer[]", nullable: true),
                    heart_rates = table.Column<short?[]>(type: "smallint[]", nullable: true),
                    powers = table.Column<short?[]>(type: "smallint[]", nullable: true),
                    cadences = table.Column<short?[]>(type: "smallint[]", nullable: true),
                    speeds = table.Column<int?[]>(type: "integer[]", nullable: true),
                    pause_starts = table.Column<int[]>(type: "integer[]", nullable: false),
                    pause_ends = table.Column<int[]>(type: "integer[]", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_activity_recordings", x => x.activity_id);
                    table.ForeignKey(
                        name: "fk_activity_recordings_activities_activity_id",
                        column: x => x.activity_id,
                        principalTable: "activities",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "garmin_recording_failures",
                columns: table => new
                {
                    activity_id = table.Column<Guid>(type: "uuid", nullable: false),
                    tries = table.Column<int>(type: "integer", nullable: false),
                    next_try_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_garmin_recording_failures", x => x.activity_id);
                    table.ForeignKey(
                        name: "fk_garmin_recording_failures_activities_activity_id",
                        column: x => x.activity_id,
                        principalTable: "activities",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "activity_recordings");

            migrationBuilder.DropTable(
                name: "garmin_recording_failures");
        }
    }
}
