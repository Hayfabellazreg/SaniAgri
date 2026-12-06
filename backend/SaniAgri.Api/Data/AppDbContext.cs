using Microsoft.EntityFrameworkCore;
using SaniAgri.Api.Models;

namespace SaniAgri.Api.Data;

public class AppDbContext : DbContext
{
    public AppDbContext(DbContextOptions<AppDbContext> options) : base(options) { }

    // ── DbSets ────────────────────────────────────────────────
    public DbSet<User>               Users               => Set<User>();
    public DbSet<Admin>              Admins              => Set<Admin>();
    public DbSet<Farmer>             Farmers             => Set<Farmer>();
    public DbSet<Farm>               Farms               => Set<Farm>();
    public DbSet<Zone>               Zones               => Set<Zone>();
    public DbSet<Sensor>             Sensors             => Set<Sensor>();
    public DbSet<Threshold>          Thresholds          => Set<Threshold>();
    public DbSet<Pump>               Pumps               => Set<Pump>();
    public DbSet<IrrigationSession>  IrrigationSessions  => Set<IrrigationSession>();
    public DbSet<Measure>            Measures            => Set<Measure>();
    public DbSet<Alert>              Alerts              => Set<Alert>();
    public DbSet<Diagnostic>         Diagnostics         => Set<Diagnostic>();
    public DbSet<AgricultureTask>    AgricultureTasks    => Set<AgricultureTask>();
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
            e.Property(f => f.Adresse).HasMaxLength(500);

            // Relation Farmer -> Farms (1 à N, obligatoire)
            e.HasMany(f => f.Farms)
             .WithOne(farm => farm.Farmer)
             .HasForeignKey(farm => farm.FarmerId)
             .OnDelete(DeleteBehavior.Cascade);

            // Relation Farmer -> Diagnostics (1 à N)
            e.HasMany(f => f.Diagnostics)
             .WithOne(d => d.Farmer)
             .HasForeignKey(d => d.FarmerId)
             .OnDelete(DeleteBehavior.Cascade);

            // Relation Farmer -> AgricultureTasks (1 à N)
            e.HasMany(f => f.AgricultureTasks)
             .WithOne(t => t.Farmer)
             .HasForeignKey(t => t.FarmerId)
             .OnDelete(DeleteBehavior.Cascade);
        });

        // ── Farm ──────────────────────────────────────────────
        modelBuilder.Entity<Farm>(e =>
        {
            e.ToTable("Farms");
            e.HasKey(f => f.Id);
            e.Property(f => f.Name).IsRequired().HasMaxLength(200);
            e.Property(f => f.Location).HasMaxLength(300);

            // Relation Farm -> Zones (1 à N)
            e.HasMany(f => f.Zones)
             .WithOne(z => z.Farm)
             .HasForeignKey(z => z.FarmId)
             .OnDelete(DeleteBehavior.Cascade);
        });

        // ── Zone ──────────────────────────────────────────────
        modelBuilder.Entity<Zone>(e =>
        {
            e.ToTable("Zones");
            e.HasKey(z => z.Id);
            e.Property(z => z.Name).IsRequired().HasMaxLength(200);
            e.Property(z => z.Culture).HasMaxLength(200);
            e.Property(z => z.Coordonnees).HasColumnType("text");

            // Relation Zone -> Sensors (1 à N)
            e.HasMany(z => z.Sensors)
             .WithOne(s => s.Zone)
             .HasForeignKey(s => s.ZoneId)
             .OnDelete(DeleteBehavior.Cascade);

            // Relation Zone -> Thresholds (1 à N)
            e.HasMany(z => z.Thresholds)
             .WithOne(t => t.Zone)
             .HasForeignKey(t => t.ZoneId)
             .OnDelete(DeleteBehavior.Cascade);

            // Relation Zone -> Pumps (1 à N)
            e.HasMany(z => z.Pumps)
             .WithOne(p => p.Zone)
             .HasForeignKey(p => p.ZoneId)
             .OnDelete(DeleteBehavior.Cascade);

            // Relation Zone -> IrrigationSessions (1 à N)
            e.HasMany(z => z.IrrigationSessions)
             .WithOne(i => i.Zone)
             .HasForeignKey(i => i.ZoneId)
             .OnDelete(DeleteBehavior.Cascade);
        });

        // ── Sensor ────────────────────────────────────────────
        modelBuilder.Entity<Sensor>(e =>
        {
            e.ToTable("Sensors");
            e.HasKey(s => s.Id);
            e.Property(s => s.SensorKey).IsRequired().HasMaxLength(100);
            e.Property(s => s.Name).IsRequired().HasMaxLength(200);
            e.Property(s => s.Reference).IsRequired().HasMaxLength(100);
            e.Property(s => s.Etat).HasMaxLength(50);
            e.Property(s => s.Type).HasConversion<string>().HasMaxLength(50);
            e.Property(s => s.Batterie).IsRequired(false);
            e.HasIndex(s => s.SensorKey).IsUnique();
            e.HasIndex(s => new { s.ZoneId, s.Reference });

            // Relation Sensor -> Measures (1 à N)
            e.HasMany(s => s.Measures)
             .WithOne(m => m.Sensor)
             .HasForeignKey(m => m.SensorId)
             .OnDelete(DeleteBehavior.Cascade);

            // Relation Sensor -> Alerts (1 à N)
            e.HasMany(s => s.Alerts)
             .WithOne(a => a.Sensor)
             .HasForeignKey(a => a.SensorId)
             .OnDelete(DeleteBehavior.Cascade);
        });

        // ── Threshold ─────────────────────────────────────────
        modelBuilder.Entity<Threshold>(e =>
        {
            e.ToTable("Thresholds");
            e.HasKey(t => t.Id);
            e.Property(t => t.TypeMesure).IsRequired().HasMaxLength(100);
            e.Property(t => t.Niveau).HasMaxLength(50);
        });

        // ── Pump ──────────────────────────────────────────────
        modelBuilder.Entity<Pump>(e =>
        {
            e.ToTable("Pumps");
            e.HasKey(p => p.Id);
            e.Property(p => p.Mode).HasMaxLength(50);

            // Relation Pump -> IrrigationSessions (1 à N)
            e.HasMany(p => p.IrrigationSessions)
             .WithOne(i => i.Pump)
             .HasForeignKey(i => i.PumpId)
             .OnDelete(DeleteBehavior.SetNull);
        });

        // ── IrrigationSession ─────────────────────────────────
        modelBuilder.Entity<IrrigationSession>(e =>
        {
            e.ToTable("IrrigationSessions");
            e.HasKey(i => i.Id);
            e.Property(i => i.DebitEau).HasMaxLength(50);
            e.HasIndex(i => i.Debut);
        });

        // ── Measure ───────────────────────────────────────────
        modelBuilder.Entity<Measure>(e =>
        {
            e.ToTable("Measures");
            e.HasKey(m => m.Id);
            e.Property(m => m.Unite).HasMaxLength(50);
            e.HasIndex(m => new { m.SensorId, m.Horodatage });
        });

        // ── Alert ─────────────────────────────────────────────
        modelBuilder.Entity<Alert>(e =>
        {
            e.ToTable("Alerts");
            e.HasKey(a => a.Id);
            e.Property(a => a.Type).HasMaxLength(100);
            e.Property(a => a.Niveau).HasMaxLength(50);
            e.Property(a => a.Message).IsRequired();
            e.HasIndex(a => new { a.SensorId, a.DateCreation });
            e.HasOne(a => a.Diagnostic)
             .WithMany()
             .HasForeignKey(a => a.DiagnosticId)
             .OnDelete(DeleteBehavior.SetNull);
        });

        // ── Diagnostic ────────────────────────────────────────
        modelBuilder.Entity<Diagnostic>(e =>
        {
            e.ToTable("Diagnostics");
            e.HasKey(d => d.Id);
            e.Property(d => d.ImageUrl).IsRequired();
            e.Property(d => d.Maladie).HasMaxLength(200);
            e.Property(d => d.PlantName).HasMaxLength(200);
            e.Property(d => d.DiseaseName).HasMaxLength(200);
            e.Property(d => d.Severity).HasMaxLength(50);
            e.Property(d => d.Traitement).HasColumnType("text");
            e.Property(d => d.SymptomsJson).HasColumnType("text");
            e.Property(d => d.TreatmentPlanJson).HasColumnType("text");
            e.Property(d => d.RecommendationsJson).HasColumnType("text");
            e.Property(d => d.CandidatesJson).HasColumnType("text");
            e.Property(d => d.ImageBase64).HasColumnType("text");

            e.HasOne(d => d.Zone)
             .WithMany()
             .HasForeignKey(d => d.ZoneId)
             .OnDelete(DeleteBehavior.SetNull);

            // Relation Diagnostic -> AgricultureTasks (1 à N)
            e.HasMany(d => d.Tasks)
             .WithOne(t => t.Diagnostic)
             .HasForeignKey(t => t.DiagnosticId)
             .OnDelete(DeleteBehavior.SetNull);
        });

        // ── AgricultureTask ───────────────────────────────────
        modelBuilder.Entity<AgricultureTask>(e =>
        {
            e.ToTable("AgricultureTasks");
            e.HasKey(t => t.Id);
            e.Property(t => t.Titre).IsRequired().HasMaxLength(300);
            e.Property(t => t.Description).HasMaxLength(1000);
            e.Property(t => t.Statut).HasMaxLength(50);
            e.HasIndex(t => new { t.FarmerId, t.Statut });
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
