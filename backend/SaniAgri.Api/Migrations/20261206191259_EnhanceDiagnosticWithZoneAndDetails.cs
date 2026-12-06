using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace SaniAgri.Api.Migrations
{
    /// <inheritdoc />
    public partial class EnhanceDiagnosticWithZoneAndDetails : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AlterColumn<string>(
                name: "Traitement",
                table: "Diagnostics",
                type: "text",
                nullable: true,
                oldClrType: typeof(string),
                oldType: "character varying(1000)",
                oldMaxLength: 1000,
                oldNullable: true);

            migrationBuilder.AddColumn<string>(
                name: "CandidatesJson",
                table: "Diagnostics",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "DiseaseName",
                table: "Diagnostics",
                type: "character varying(200)",
                maxLength: 200,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "ImageBase64",
                table: "Diagnostics",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<bool>(
                name: "IsHealthy",
                table: "Diagnostics",
                type: "boolean",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<string>(
                name: "PlantName",
                table: "Diagnostics",
                type: "character varying(200)",
                maxLength: 200,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "RecommendationsJson",
                table: "Diagnostics",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Severity",
                table: "Diagnostics",
                type: "character varying(50)",
                maxLength: 50,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "SymptomsJson",
                table: "Diagnostics",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "TreatmentPlanJson",
                table: "Diagnostics",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "ZoneId",
                table: "Diagnostics",
                type: "uuid",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_Diagnostics_ZoneId",
                table: "Diagnostics",
                column: "ZoneId");

            migrationBuilder.AddForeignKey(
                name: "FK_Diagnostics_Zones_ZoneId",
                table: "Diagnostics",
                column: "ZoneId",
                principalTable: "Zones",
                principalColumn: "Id",
                onDelete: ReferentialAction.SetNull);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_Diagnostics_Zones_ZoneId",
                table: "Diagnostics");

            migrationBuilder.DropIndex(
                name: "IX_Diagnostics_ZoneId",
                table: "Diagnostics");

            migrationBuilder.DropColumn(
                name: "CandidatesJson",
                table: "Diagnostics");

            migrationBuilder.DropColumn(
                name: "DiseaseName",
                table: "Diagnostics");

            migrationBuilder.DropColumn(
                name: "ImageBase64",
                table: "Diagnostics");

            migrationBuilder.DropColumn(
                name: "IsHealthy",
                table: "Diagnostics");

            migrationBuilder.DropColumn(
                name: "PlantName",
                table: "Diagnostics");

            migrationBuilder.DropColumn(
                name: "RecommendationsJson",
                table: "Diagnostics");

            migrationBuilder.DropColumn(
                name: "Severity",
                table: "Diagnostics");

            migrationBuilder.DropColumn(
                name: "SymptomsJson",
                table: "Diagnostics");

            migrationBuilder.DropColumn(
                name: "TreatmentPlanJson",
                table: "Diagnostics");

            migrationBuilder.DropColumn(
                name: "ZoneId",
                table: "Diagnostics");

            migrationBuilder.AlterColumn<string>(
                name: "Traitement",
                table: "Diagnostics",
                type: "character varying(1000)",
                maxLength: 1000,
                nullable: true,
                oldClrType: typeof(string),
                oldType: "text",
                oldNullable: true);
        }
    }
}
