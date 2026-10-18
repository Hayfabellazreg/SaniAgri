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
    public DbSet<SupportConversation> SupportConversations => Set<SupportConversation>();
    public DbSet<SupportMessage>      SupportMessages      => Set<SupportMessage>();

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

        // ── Support (chat fermier ↔ administration) ───────────
        modelBuilder.Entity<SupportConversation>(e =>
        {
            e.ToTable("SupportConversations");
            e.HasKey(c => c.Id);
            e.HasIndex(c => c.FarmerId).IsUnique(); // un seul fil par fermier
            e.HasOne(c => c.Farmer)
             .WithMany()
             .HasForeignKey(c => c.FarmerId)
             .OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<SupportMessage>(e =>
        {
            e.ToTable("SupportMessages");
            e.HasKey(m => m.Id);
            e.Property(m => m.Content).IsRequired().HasMaxLength(2000);
            e.HasIndex(m => new { m.ConversationId, m.SentAt });
            e.HasOne(m => m.Conversation)
             .WithMany(c => c.Messages)
             .HasForeignKey(m => m.ConversationId)
             .OnDelete(DeleteBehavior.Cascade);
            e.HasOne(m => m.Sender)
             .WithMany()
             .HasForeignKey(m => m.SenderId)
             .OnDelete(DeleteBehavior.Cascade);
        });
    }
}
