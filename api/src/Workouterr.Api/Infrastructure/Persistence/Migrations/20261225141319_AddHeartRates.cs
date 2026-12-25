using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Workouterr.Api.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddHeartRates : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "max_heart_rate",
                table: "users",
                type: "integer",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "resting_heart_rate",
                table: "users",
                type: "integer",
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "max_heart_rate",
                table: "users");

            migrationBuilder.DropColumn(
                name: "resting_heart_rate",
                table: "users");
        }
    }
}
