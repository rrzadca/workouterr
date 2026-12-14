using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Workouterr.Api.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddExerciseStravaExerciseType : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "strava_exercise_type",
                table: "exercises",
                type: "character varying(64)",
                maxLength: 64,
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "strava_exercise_type",
                table: "exercises");
        }
    }
}
