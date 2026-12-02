using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace SaniAgri.Api.Migrations
{
    /// <inheritdoc />
    public partial class AddDescriptionToTask : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "Description",
                table: "AgricultureTasks",
                type: "character varying(1000)",
                maxLength: 1000,
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "Description",
                table: "AgricultureTasks");
        }
    }
}
