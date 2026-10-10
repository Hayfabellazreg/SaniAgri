using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;
using SaniAgri.Api.Data;

#nullable disable

namespace SaniAgri.Api.Migrations
{
    [DbContext(typeof(AppDbContext))]
    partial class AppDbContextModelSnapshot : ModelSnapshot
    {
        protected override void BuildModel(ModelBuilder modelBuilder)
        {
#pragma warning disable 612, 618
            modelBuilder
                .HasAnnotation("ProductVersion", "8.0.10")
                .HasAnnotation("Relational:MaxIdentifierLength", 63);

            NpgsqlModelBuilderExtensions.UseIdentityByDefaultColumns(modelBuilder);

            modelBuilder.Entity("SaniAgri.Api.Models.AgriculturalZone", b =>
            {
                b.Property<Guid>("Id").HasColumnType("uuid");
                b.Property<DateTime>("CreatedAt").HasColumnType("timestamp with time zone");
                b.Property<string>("CropType").HasColumnType("text");
                b.Property<string>("Description").HasColumnType("text");
                b.Property<Guid>("FarmId").HasColumnType("uuid");
                b.Property<string>("Name").IsRequired().HasColumnType("text");
                b.Property<double?>("AreaHectares").HasColumnType("double precision");
                b.Property<DateTime>("UpdatedAt").HasColumnType("timestamp with time zone");
                b.HasKey("Id");
                b.HasIndex("FarmId");
                b.ToTable("AgriculturalZones");
            });

            modelBuilder.Entity("SaniAgri.Api.Models.Farm", b =>
            {
                b.Property<Guid>("Id").HasColumnType("uuid");
                b.Property<DateTime>("CreatedAt").HasColumnType("timestamp with time zone");
                b.Property<string>("Description").HasColumnType("text");
                b.Property<bool>("IsActive").HasColumnType("boolean");
                b.Property<double?>("Latitude").HasColumnType("double precision");
                b.Property<string>("Location").HasColumnType("text");
                b.Property<double?>("Longitude").HasColumnType("double precision");
                b.Property<string>("Name").IsRequired().HasColumnType("text");
                b.Property<Guid>("OwnerId").HasColumnType("uuid");
                b.Property<double?>("AreaHectares").HasColumnType("double precision");
                b.Property<DateTime>("UpdatedAt").HasColumnType("timestamp with time zone");
                b.HasKey("Id");
                b.HasIndex("OwnerId");
                b.ToTable("Farms");
            });

            modelBuilder.Entity("SaniAgri.Api.Models.Sensor", b =>
            {
                b.Property<Guid>("Id").HasColumnType("uuid");
                b.Property<double?>("BatteryLevel").HasColumnType("double precision");
                b.Property<DateTime>("CreatedAt").HasColumnType("timestamp with time zone");
                b.Property<string>("DeviceId").IsRequired().HasColumnType("text");
                b.Property<bool>("IsActive").HasColumnType("boolean");
                b.Property<DateTime?>("LastSeenAt").HasColumnType("timestamp with time zone");
                b.Property<string>("Model").HasColumnType("text");
                b.Property<string>("Name").IsRequired().HasColumnType("text");
                b.Property<int>("Status").HasColumnType("integer");
                b.Property<int>("Type").HasColumnType("integer");
                b.Property<DateTime>("UpdatedAt").HasColumnType("timestamp with time zone");
                b.Property<Guid>("ZoneId").HasColumnType("uuid");
                b.HasKey("Id");
                b.HasIndex("DeviceId").IsUnique();
                b.HasIndex("ZoneId");
                b.ToTable("Sensors");
            });

            modelBuilder.Entity("SaniAgri.Api.Models.SensorMeasurement", b =>
            {
                b.Property<Guid>("Id").HasColumnType("uuid");
                b.Property<string>("MetricName").IsRequired().HasColumnType("text");
                b.Property<DateTime>("RecordedAt").HasColumnType("timestamp with time zone");
                b.Property<Guid>("SensorId").HasColumnType("uuid");
                b.Property<string>("Unit").HasColumnType("text");
                b.Property<double>("Value").HasColumnType("double precision");
                b.HasKey("Id");
                b.HasIndex("SensorId", "RecordedAt");
                b.ToTable("SensorMeasurements");
            });

            modelBuilder.Entity("SaniAgri.Api.Models.User", b =>
            {
                b.Property<Guid>("Id").HasColumnType("uuid");
                b.Property<DateTime>("CreatedAt").HasColumnType("timestamp with time zone");
                b.Property<string>("Email").IsRequired().HasMaxLength(256).HasColumnType("character varying(256)");
                b.Property<string>("FirstName").IsRequired().HasColumnType("text");
                b.Property<bool>("IsActive").HasColumnType("boolean");
                b.Property<string>("LastName").IsRequired().HasColumnType("text");
                b.Property<string>("PasswordHash").IsRequired().HasColumnType("text");
                b.Property<string>("PhoneNumber").HasColumnType("text");
                b.Property<string>("Role").IsRequired().HasMaxLength(50).HasColumnType("character varying(50)");
                b.Property<DateTime>("UpdatedAt").HasColumnType("timestamp with time zone");
                b.HasKey("Id");
                b.HasIndex("Email").IsUnique();
                b.ToTable("Users");
            });

            // Relationships
            modelBuilder.Entity("SaniAgri.Api.Models.AgriculturalZone", b =>
            {
                b.HasOne("SaniAgri.Api.Models.Farm", "Farm")
                    .WithMany("Zones")
                    .HasForeignKey("FarmId")
                    .OnDelete(DeleteBehavior.Cascade)
                    .IsRequired();
                b.Navigation("Farm");
            });

            modelBuilder.Entity("SaniAgri.Api.Models.Farm", b =>
            {
                b.HasOne("SaniAgri.Api.Models.User", "Owner")
                    .WithMany("Farms")
                    .HasForeignKey("OwnerId")
                    .OnDelete(DeleteBehavior.Cascade)
                    .IsRequired();
                b.Navigation("Owner");
            });

            modelBuilder.Entity("SaniAgri.Api.Models.Sensor", b =>
            {
                b.HasOne("SaniAgri.Api.Models.AgriculturalZone", "Zone")
                    .WithMany("Sensors")
                    .HasForeignKey("ZoneId")
                    .OnDelete(DeleteBehavior.Cascade)
                    .IsRequired();
                b.Navigation("Zone");
            });

            modelBuilder.Entity("SaniAgri.Api.Models.SensorMeasurement", b =>
            {
                b.HasOne("SaniAgri.Api.Models.Sensor", "Sensor")
                    .WithMany("Measurements")
                    .HasForeignKey("SensorId")
                    .OnDelete(DeleteBehavior.Cascade)
                    .IsRequired();
                b.Navigation("Sensor");
            });

            modelBuilder.Entity("SaniAgri.Api.Models.Farm", b => { b.Navigation("Zones"); });
            modelBuilder.Entity("SaniAgri.Api.Models.AgriculturalZone", b => { b.Navigation("Sensors"); });
            modelBuilder.Entity("SaniAgri.Api.Models.Sensor", b => { b.Navigation("Measurements"); });
            modelBuilder.Entity("SaniAgri.Api.Models.User", b => { b.Navigation("Farms"); });
#pragma warning restore 612, 618
        }
    }
}
