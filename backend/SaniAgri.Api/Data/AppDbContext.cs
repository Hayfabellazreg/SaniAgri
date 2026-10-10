using Microsoft.EntityFrameworkCore;
using SaniAgri.Api.Models;

namespace SaniAgri.Api.Data;

public class AppDbContext : DbContext
{
    public AppDbContext(DbContextOptions<AppDbContext> options) : base(options) { }

    // ── DbSets ────────────────────────────────────────────────
    public DbSet<User>   Users   => Set<User>();
    public DbSet<Admin>  Admins  => Set<Admin>();
    public DbSet<Farmer> Farmers => Set<Farmer>();
    public DbSet<Farm>   Farms   => Set<Farm>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        base.OnModelCreating(modelBuilder);

        // ── Hiérarchie d'héritage TPH (Table-Per-Hierarchy) ───
        modelBuilder.Entity<User>(e =>
        {
            e.ToTable("Users");
            e.HasKey(u => u.Id);
            e.HasIndex(u => u.Email).IsUnique();
            e.Property(u => u.Email).IsRequired().HasMaxLength(256);
            e.Property(u => u.FirstName).IsRequired().HasMaxLength(100);
            e.Property(u => u.LastName).IsRequired().HasMaxLength(100);
            e.Property(u => u.PasswordHash).IsRequired();

            // Discriminateur TPH dans la table Users
            e.HasDiscriminator<string>("UserType")
             .HasValue<Admin>("Admin")
             .HasValue<Farmer>("Farmer");
        });

        // ── Admin ─────────────────────────────────────────────
        modelBuilder.Entity<Admin>(e =>
        {
            e.Property(a => a.Department).HasMaxLength(100);

            // Relation Admin -> ManagedFarms (1 à N, Admin optionnel)
            e.HasMany(a => a.ManagedFarms)
             .WithOne(f => f.Admin)
             .HasForeignKey(f => f.AdminId)
             .OnDelete(DeleteBehavior.SetNull);
        });

        // ── Farmer ────────────────────────────────────────────
        modelBuilder.Entity<Farmer>(e =>
        {
            // Relation Farmer -> Farms (1 à N, obligatoire)
            e.HasMany(f => f.Farms)
             .WithOne(farm => farm.Farmer)
             .HasForeignKey(farm => farm.FarmerId)
             .OnDelete(DeleteBehavior.Cascade);
        });

        // ── Farm ──────────────────────────────────────────────
        modelBuilder.Entity<Farm>(e =>
        {
            e.ToTable("Farms");
            e.HasKey(f => f.Id);
            e.Property(f => f.Name).IsRequired().HasMaxLength(200);
            e.Property(f => f.Location).HasMaxLength(300);
        });
    }
}
