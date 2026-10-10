using Microsoft.EntityFrameworkCore;
using SaniAgri.Api.Models;

namespace SaniAgri.Api.Data;

public class AppDbContext : DbContext
{
    public AppDbContext(DbContextOptions<AppDbContext> options) : base(options) { }

    // ── DbSets ────────────────────────────────────────────────
    public DbSet<User>             Users             => Set<User>();
    public DbSet<Farm>             Farms             => Set<Farm>();
    public DbSet<AgriculturalZone> AgriculturalZones => Set<AgriculturalZone>();
    public DbSet<Sensor>           Sensors           => Set<Sensor>();
    public DbSet<SensorMeasurement> SensorMeasurements => Set<SensorMeasurement>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        base.OnModelCreating(modelBuilder);

        // User
        modelBuilder.Entity<User>(e =>
        {
            e.HasKey(u => u.Id);
            e.HasIndex(u => u.Email).IsUnique();
            e.Property(u => u.Email).IsRequired().HasMaxLength(256);
            e.Property(u => u.PasswordHash).IsRequired();
            e.Property(u => u.Role).IsRequired().HasMaxLength(50);
        });

        // Farm
        modelBuilder.Entity<Farm>(e =>
        {
            e.HasKey(f => f.Id);
            e.HasOne(f => f.Owner)
             .WithMany(u => u.Farms)
             .HasForeignKey(f => f.OwnerId)
             .OnDelete(DeleteBehavior.Cascade);
        });

        // AgriculturalZone
        modelBuilder.Entity<AgriculturalZone>(e =>
        {
            e.HasKey(z => z.Id);
            e.HasOne(z => z.Farm)
             .WithMany(f => f.Zones)
             .HasForeignKey(z => z.FarmId)
             .OnDelete(DeleteBehavior.Cascade);
        });

        // Sensor
        modelBuilder.Entity<Sensor>(e =>
        {
            e.HasKey(s => s.Id);
            e.HasIndex(s => s.DeviceId).IsUnique();
            e.HasOne(s => s.Zone)
             .WithMany(z => z.Sensors)
             .HasForeignKey(s => s.ZoneId)
             .OnDelete(DeleteBehavior.Cascade);
        });

        // SensorMeasurement
        modelBuilder.Entity<SensorMeasurement>(e =>
        {
            e.HasKey(m => m.Id);
            e.HasOne(m => m.Sensor)
             .WithMany(s => s.Measurements)
             .HasForeignKey(m => m.SensorId)
             .OnDelete(DeleteBehavior.Cascade);
            e.HasIndex(m => new { m.SensorId, m.RecordedAt });
        });
    }
}
