using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace SaniAgri.Api.Migrations
{
    /// <inheritdoc />
    public partial class EnhanceSensorPositionAndBattery : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AlterColumn<int>(
                name: "Batterie",
                table: "Sensors",
                type: "integer",
                nullable: true,
                oldClrType: typeof(int),
                oldType: "integer");

            migrationBuilder.AddColumn<bool>(
                name: "BatteryAvailable",
                table: "Sensors",
                type: "boolean",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<DateTime>(
                name: "LastSeen",
                table: "Sensors",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Name",
                table: "Sensors",
                type: "character varying(200)",
                maxLength: 200,
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<double>(
                name: "PositionX",
                table: "Sensors",
                type: "double precision",
                nullable: false,
                defaultValue: 0.0);

            migrationBuilder.AddColumn<double>(
                name: "PositionY",
                table: "Sensors",
                type: "double precision",
                nullable: false,
                defaultValue: 0.0);

            migrationBuilder.AddColumn<string>(
                name: "SensorKey",
                table: "Sensors",
                type: "character varying(100)",
                maxLength: 100,
                nullable: false,
                defaultValue: "");

            // Ensure existing rows have unique SensorKey if any exist
            migrationBuilder.Sql("UPDATE \"Sensors\" SET \"SensorKey\" = COALESCE(NULLIF(\"Reference\", ''), \"Id\"::text) WHERE \"SensorKey\" = '';");

            migrationBuilder.CreateIndex(
                name: "IX_Sensors_SensorKey",
                table: "Sensors",
                column: "SensorKey",
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_Sensors_SensorKey",
                table: "Sensors");

            migrationBuilder.DropColumn(
                name: "BatteryAvailable",
                table: "Sensors");

            migrationBuilder.DropColumn(
                name: "LastSeen",
                table: "Sensors");

            migrationBuilder.DropColumn(
                name: "Name",
                table: "Sensors");

            migrationBuilder.DropColumn(
                name: "PositionX",
                table: "Sensors");

            migrationBuilder.DropColumn(
                name: "PositionY",
                table: "Sensors");

            migrationBuilder.DropColumn(
                name: "SensorKey",
                table: "Sensors");

            migrationBuilder.AlterColumn<int>(
                name: "Batterie",
                table: "Sensors",
                type: "integer",
                nullable: false,
                defaultValue: 100,
                oldClrType: typeof(int),
                oldType: "integer",
                oldNullable: true);
        }
    }
}
