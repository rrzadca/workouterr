using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Workouterr.Api.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class ReplaceNeckWithChest : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // Edited by hand: EF generated a rename, which would turn every stored neck into a chest. The neck values are
            // dropped, and an entry that held nothing else goes with them.
            migrationBuilder.Sql(
                "DELETE FROM body_measures WHERE arm_cm IS NULL AND waist_cm IS NULL AND leg_cm IS NULL;");

            migrationBuilder.DropColumn(
                name: "neck_cm",
                table: "body_measures");

            migrationBuilder.AddColumn<decimal>(
                name: "chest_cm",
                table: "body_measures",
                type: "numeric(4,1)",
                precision: 4,
                scale: 1,
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql(
                "DELETE FROM body_measures WHERE arm_cm IS NULL AND waist_cm IS NULL AND leg_cm IS NULL;");

            migrationBuilder.DropColumn(
                name: "chest_cm",
                table: "body_measures");

            migrationBuilder.AddColumn<decimal>(
                name: "neck_cm",
                table: "body_measures",
                type: "numeric(4,1)",
                precision: 4,
                scale: 1,
                nullable: true);
        }
    }
}
