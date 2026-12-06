using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace SaniAgri.Api.Migrations
{
    /// <inheritdoc />
    public partial class AddDiagnosticIdToAlert : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<Guid>(
                name: "DiagnosticId",
                table: "Alerts",
                type: "uuid",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_Alerts_DiagnosticId",
                table: "Alerts",
                column: "DiagnosticId");

            migrationBuilder.AddForeignKey(
                name: "FK_Alerts_Diagnostics_DiagnosticId",
                table: "Alerts",
                column: "DiagnosticId",
                principalTable: "Diagnostics",
                principalColumn: "Id",
                onDelete: ReferentialAction.SetNull);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_Alerts_Diagnostics_DiagnosticId",
                table: "Alerts");

            migrationBuilder.DropIndex(
                name: "IX_Alerts_DiagnosticId",
                table: "Alerts");

            migrationBuilder.DropColumn(
                name: "DiagnosticId",
                table: "Alerts");
        }
    }
}
