using System.Text;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using Microsoft.OpenApi.Models;
using SaniAgri.Api.Data;
using SaniAgri.Api.Hubs;
using SaniAgri.Api.Middlewares;
using SaniAgri.Api.Models;
using SaniAgri.Api.Services;

LoadDotEnvIfPresent();

var builder = WebApplication.CreateBuilder(args);

// ── QuestPDF Community License ────────────────────────────────
QuestPDF.Settings.License = QuestPDF.Infrastructure.LicenseType.Community;

var rawConnectionString = builder.Configuration.GetConnectionString("DefaultConnection");
var connectionString = NormalizePostgresConnectionString(rawConnectionString);

// ── Database ─────────────────────────────────────────────────
builder.Services.AddDbContext<AppDbContext>(options =>
    options.UseNpgsql(connectionString));

// ── Application Services ──────────────────────────────────────
builder.Services.AddHttpClient();
builder.Services.AddScoped<IJwtTokenService, JwtTokenService>();
builder.Services.AddScoped<IEmailService, EmailService>();
builder.Services.AddScoped<ISensorProvisioningService, SensorProvisioningService>();
builder.Services.AddScoped<IFirebaseSyncService, FirebaseSyncService>();
builder.Services.AddHostedService<FirebasePollingBackgroundService>();

// ── Authentication (JWT + HttpOnly Cookie) ────────────────────
var jwtSecret = builder.Configuration["JWT:Secret"]
    ?? throw new InvalidOperationException("JWT:Secret is not configured.");

builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(options =>
    {
        options.TokenValidationParameters = new TokenValidationParameters
        {
            ValidateIssuer           = true,
            ValidateAudience         = true,
            ValidateLifetime         = true,
            ValidateIssuerSigningKey = true,
            ValidIssuer   = builder.Configuration["JWT:Issuer"] ?? "SaniAgri",
            ValidAudience = builder.Configuration["JWT:Audience"] ?? "SaniAgriUsers",
            IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwtSecret))
        };

        // Support de l'authentification par Cookie HttpOnly transparent
        options.Events = new JwtBearerEvents
        {
            OnMessageReceived = context =>
            {
                // Priorité au cookie saniagri_token envoyé par le navigateur
                if (context.Request.Cookies.TryGetValue("saniagri_token", out var cookieToken))
                {
                    context.Token = cookieToken;
                }
                // Fallback automatique sur Authorization: Bearer <token> (pour Swagger et Postman)
                return Task.CompletedTask;
            }
        };
    });

builder.Services.AddAuthorization();

// ── Rate Limiting (Protection Anti-Brute-Force & DoS) ─────────
builder.Services.AddRateLimiter(options =>
{
    options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    options.OnRejected = async (context, cancellationToken) =>
    {
        context.HttpContext.Response.ContentType = "application/json";
        await context.HttpContext.Response.WriteAsync(
            "{\"message\":\"Trop de requêtes. Veuillez patienter 1 minute avant de réessayer.\",\"statusCode\":429}",
            cancellationToken);
    };

    // 1. Politique stricte d'authentification (5 requêtes / minute par IP)
    options.AddPolicy("AuthPolicy", httpContext =>
    {
        var clientIp = httpContext.Connection.RemoteIpAddress?.ToString() ?? "unknown_client";
        return RateLimitPartition.GetFixedWindowLimiter(clientIp, _ => new FixedWindowRateLimiterOptions
        {
            PermitLimit = 5,
            Window = TimeSpan.FromMinutes(1),
            QueueProcessingOrder = QueueProcessingOrder.OldestFirst,
            QueueLimit = 0
        });
    });

    // 2. Limite globale pour l'ensemble des APIs (100 requêtes / minute par IP)
    options.GlobalLimiter = PartitionedRateLimiter.Create<HttpContext, string>(httpContext =>
    {
        var clientIp = httpContext.Connection.RemoteIpAddress?.ToString() ?? "unknown_client";
        return RateLimitPartition.GetFixedWindowLimiter(clientIp, _ => new FixedWindowRateLimiterOptions
        {
            PermitLimit = 100,
            Window = TimeSpan.FromMinutes(1),
            QueueProcessingOrder = QueueProcessingOrder.OldestFirst,
            QueueLimit = 0
        });
    });
});

// ── CORS (Avec support des Credentials / Cookies) ──────────────
var allowedOrigins = builder.Configuration["CORS:AllowedOrigins"]
    ?.Split(',', StringSplitOptions.RemoveEmptyEntries)
    .Select(o => o.Trim().TrimEnd('/'))
    .Where(o => !string.IsNullOrEmpty(o))
    .ToArray()
    ?? ["http://localhost:5173"];

builder.Services.AddCors(options =>
{
    options.AddPolicy("SaniAgriPolicy", policy =>
        policy.WithOrigins(allowedOrigins)
              .AllowAnyHeader()
              .AllowAnyMethod()
              .AllowCredentials()); // Obligatoire pour autoriser l'envoi des cookies HttpOnly
});

// ── Controllers ───────────────────────────────────────────────
builder.Services.AddControllers();

// ── SignalR (chat support temps réel) ─────────────────────────
builder.Services.AddSignalR();

// ── Swagger / OpenAPI ─────────────────────────────────────────
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen(c =>
{
    c.SwaggerDoc("v1", new OpenApiInfo
    {
        Title   = "SaniAgri API",
        Version = "v1",
        Description = "API de la plateforme agricole intelligente SaniAgri (Espace Administrateur & IoT)"
    });

    c.AddSecurityDefinition("Bearer", new OpenApiSecurityScheme
    {
        Name         = "Authorization",
        Type         = SecuritySchemeType.Http,
        Scheme       = "Bearer",
        BearerFormat = "JWT",
        In           = ParameterLocation.Header,
        Description  = "Entrez votre token JWT généré lors du login : Bearer {token}"
    });
    c.AddSecurityRequirement(new OpenApiSecurityRequirement
    {
        {
            new OpenApiSecurityScheme
            {
                Reference = new OpenApiReference
                    { Type = ReferenceType.SecurityScheme, Id = "Bearer" }
            },
            []
        }
    });
});

// ── Health Checks ─────────────────────────────────────────────
builder.Services.AddHealthChecks()
    .AddNpgSql(
        connectionString!,
        name: "postgresql",
        tags: ["database"]);

var app = builder.Build();

// ── Pipeline HTTP de Sécurité ─────────────────────────────────
// 1. En-têtes HTTP de sécurité (X-Frame-Options, nosniff, etc.)
app.UseMiddleware<SecurityHeadersMiddleware>();

// 2. Gestion centralisée des exceptions non gérées (RFC 7807 ProblemDetails)
app.UseMiddleware<GlobalExceptionHandlerMiddleware>();

// 3. Documentation Swagger
app.UseSwagger();
app.UseSwaggerUI(c =>
{
    c.SwaggerEndpoint("/swagger/v1/swagger.json", "SaniAgri API v1");
    c.RoutePrefix = "swagger";
});

// 4. CORS
app.UseCors("SaniAgriPolicy");

// 5. Rate Limiting (anti brute-force / DoS)
app.UseRateLimiter();

// 6. Authentification & Autorisation
app.UseAuthentication();
app.UseAuthorization();

app.MapControllers();
app.MapHub<SupportHub>("/hubs/support");

// Redirection de la racine vers Swagger
app.MapGet("/", () => Results.Redirect("/swagger"));

// Health check endpoint
app.MapHealthChecks("/health");

// ── Migration & Initial Admin Seeding on Startup ─────────────
{
    using var scope = app.Services.CreateScope();
    var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
    var logger = scope.ServiceProvider.GetRequiredService<ILogger<Program>>();

    var maxRetries = 10;
    for (var attempt = 1; attempt <= maxRetries; attempt++)
    {
        try
        {
            logger.LogInformation("Tentative d'application des migrations (tentative {Attempt}/{MaxRetries})...", attempt, maxRetries);
            db.Database.Migrate();
            logger.LogInformation("Migrations appliquées avec succès.");

            // Identifiants configurés dans l'environnement (.env / variables d'environnement)
            var defaultAdminEmail = (builder.Configuration["Admin:DefaultEmail"] ?? "hayfabellazreg555@gmail.com").Trim().ToLower();
            var defaultAdminPassword = builder.Configuration["Admin:DefaultPassword"] ?? "AdminPassword123!";

            // Seeding automatique du compte administrateur initial (Dev & Production)
            var existingAdmin = db.Admins.FirstOrDefault();
            if (existingAdmin == null)
            {
                var initialAdmin = new Admin
                {
                    FirstName = "Hayfa",
                    LastName = "Bellazreg",
                    Email = defaultAdminEmail,
                    PasswordHash = BCrypt.Net.BCrypt.HashPassword(defaultAdminPassword),
                    Department = "Direction & Administration",
                    IsActive = true,
                    CreatedAt = DateTime.UtcNow,
                    UpdatedAt = DateTime.UtcNow
                };
                db.Admins.Add(initialAdmin);
                db.SaveChanges();
                logger.LogInformation("""
                    ====================================================================
                    🎉 [SaniAgri Seeding] Administrateur initial créé automatiquement :
                       Email : {Email}
                    ====================================================================
                    """, initialAdmin.Email);
            }
            else if (app.Environment.IsDevelopment() && existingAdmin.Email != defaultAdminEmail)
            {
                existingAdmin.Email = defaultAdminEmail;
                existingAdmin.UpdatedAt = DateTime.UtcNow;
                db.SaveChanges();
                logger.LogInformation("Compte administrateur synchronisé vers : {Email}", existingAdmin.Email);
            }

            if (existingAdmin != null && (string.IsNullOrEmpty(existingAdmin.PasswordHash) || existingAdmin.PasswordHash.Length < 20))
            {
                existingAdmin.PasswordHash = BCrypt.Net.BCrypt.HashPassword(defaultAdminPassword);
                db.SaveChanges();
            }

            // Seeding initial des fermiers et de leurs exploitations (Dev uniquement)
            if (app.Environment.IsDevelopment() && !db.Farmers.Any())
            {
                var admin = db.Admins.FirstOrDefault();
                var f1 = new Farmer
                {
                    FirstName = "Mohamed",
                    LastName = "Ben Salem",
                    Email = "mohamed.bensalem@agri.tn",
                    PhoneNumber = "+216 98 123 456",
                    PasswordHash = BCrypt.Net.BCrypt.HashPassword("Farmer2026!"),
                    IsActive = true,
                    CreatedAt = DateTime.UtcNow.AddDays(-30),
                    UpdatedAt = DateTime.UtcNow
                };
                f1.Farms.Add(new Farm
                {
                    Name = "Domaine El Zaytouna",
                    Location = "Kairouan",
                    AreaHectares = 25.5,
                    IsActive = true,
                    AdminId = admin?.Id
                });
                f1.Farms.Add(new Farm
                {
                    Name = "Verger Bou Hajla",
                    Location = "Kairouan",
                    AreaHectares = 14.0,
                    IsActive = true,
                    AdminId = admin?.Id
                });

                var f2 = new Farmer
                {
                    FirstName = "Ahmed",
                    LastName = "Trabelsi",
                    Email = "ahmed.trabelsi@agri.tn",
                    PhoneNumber = "+216 55 987 654",
                    PasswordHash = BCrypt.Net.BCrypt.HashPassword("Farmer2026!"),
                    IsActive = true,
                    CreatedAt = DateTime.UtcNow.AddDays(-28),
                    UpdatedAt = DateTime.UtcNow
                };
                f2.Farms.Add(new Farm
                {
                    Name = "Ferme Verte du Nord",
                    Location = "Béja",
                    AreaHectares = 40.0,
                    IsActive = true,
                    AdminId = admin?.Id
                });

                var f3 = new Farmer
                {
                    FirstName = "Fatma",
                    LastName = "Gharbi",
                    Email = "fatma.gharbi@agri.tn",
                    PhoneNumber = "+216 22 345 678",
                    PasswordHash = BCrypt.Net.BCrypt.HashPassword("Farmer2026!"),
                    IsActive = false,
                    CreatedAt = DateTime.UtcNow.AddDays(-25),
                    UpdatedAt = DateTime.UtcNow
                };
                f3.Farms.Add(new Farm
                {
                    Name = "Oasis El Baraka",
                    Location = "Tozeur",
                    AreaHectares = 12.0,
                    IsActive = true,
                    AdminId = admin?.Id
                });

                var f4 = new Farmer
                {
                    FirstName = "Khaled",
                    LastName = "Mansour",
                    Email = "khaled.mansour@agri.tn",
                    PhoneNumber = "+216 29 456 789",
                    PasswordHash = BCrypt.Net.BCrypt.HashPassword("Farmer2026!"),
                    IsActive = true,
                    CreatedAt = DateTime.UtcNow.AddDays(-20),
                    UpdatedAt = DateTime.UtcNow
                };
                f4.Farms.Add(new Farm
                {
                    Name = "Domaine Sidi Thabet",
                    Location = "Ariana",
                    AreaHectares = 18.2,
                    IsActive = true,
                    AdminId = admin?.Id
                });

                db.Farmers.AddRange(f1, f2, f3, f4);
                db.SaveChanges();
                logger.LogInformation("🎉 [SaniAgri Seeding] 4 fermiers et 5 exploitations créés dans PostgreSQL.");
            }

            // Seeding initial des zones agricoles, capteurs et mesures (Dev uniquement)
            if (app.Environment.IsDevelopment() && !db.Zones.Any() && db.Farms.Any())
            {
                var firstFarm = db.Farms.OrderBy(f => f.CreatedAt).First();
                var secondFarm = db.Farms.OrderBy(f => f.CreatedAt).Skip(1).FirstOrDefault() ?? firstFarm;
                var now = DateTime.UtcNow;

                var zoneA = new Zone { Name = "Zone A – Tomates", Culture = "Tomates maraîchères", ValeurMin = 30, Superficie = 3.2, FarmId = firstFarm.Id };
                var zoneB = new Zone { Name = "Zone B – Oliviers", Culture = "Oliviers Chemlali", ValeurMin = 25, Superficie = 8.5, FarmId = firstFarm.Id };
                var zoneC = new Zone { Name = "Zone C – Agrumes", Culture = "Grenadiers & Agrumes", ValeurMin = 35, Superficie = 4.0, FarmId = secondFarm.Id };
                var zoneD = new Zone { Name = "Zone D – Station Centrale", Culture = "Météo & Pompage", ValeurMin = 0, Superficie = 1.0, FarmId = firstFarm.Id };

                db.Zones.AddRange(zoneA, zoneB, zoneC, zoneD);
                db.SaveChanges();

                var seededSensors = new List<(Sensor Sensor, double? Val, string Unit)>
                {
                    (new Sensor { SensorKey = "soil_A1", Name = "Humidité du sol A1", Reference = "HW-080-A1", Type = SensorType.SoilMoisture, Etat = "connected", PositionX = 120, PositionY = 85, BatteryAvailable = true, Batterie = 85, LastSeen = now.AddSeconds(-30), ZoneId = zoneA.Id }, 42, "%"),
                    (new Sensor { SensorKey = "soil_A2", Name = "Humidité du sol A2", Reference = "HW-080-A2", Type = SensorType.SoilMoisture, Etat = "connected", PositionX = 150, PositionY = 95, BatteryAvailable = true, Batterie = 72, LastSeen = now.AddSeconds(-70), ZoneId = zoneA.Id }, 25, "%"),
                    (new Sensor { SensorKey = "soil_A3", Name = "Humidité du sol A3", Reference = "HW-080-A3", Type = SensorType.SoilMoisture, Etat = "disconnected", PositionX = 180, PositionY = 110, BatteryAvailable = false, Batterie = null, LastSeen = now.AddMinutes(-100), ZoneId = zoneA.Id }, null, "%"),
                    (new Sensor { SensorKey = "temp_A1", Name = "Température A1", Reference = "DHT11-A1", Type = SensorType.Temperature, Etat = "connected", PositionX = 135, PositionY = 70, BatteryAvailable = false, Batterie = null, LastSeen = now.AddSeconds(-20), ZoneId = zoneA.Id }, 24.4, "°C"),

                    (new Sensor { SensorKey = "soil_B1", Name = "Humidité du sol B1", Reference = "HW-080-B1", Type = SensorType.SoilMoisture, Etat = "connected", PositionX = 280, PositionY = 140, BatteryAvailable = true, Batterie = 64, LastSeen = now.AddSeconds(-45), ZoneId = zoneB.Id }, 38, "%"),
                    (new Sensor { SensorKey = "temp_B1", Name = "Température B1", Reference = "DHT22-B1", Type = SensorType.Temperature, Etat = "connected", PositionX = 310, PositionY = 165, BatteryAvailable = true, Batterie = 18, LastSeen = now.AddSeconds(-25), ZoneId = zoneB.Id }, 21, "°C"),
                    (new Sensor { SensorKey = "air_B1", Name = "Humidité de l'air B1", Reference = "DHT22-B1-H", Type = SensorType.Humidity, Etat = "connected", PositionX = 325, PositionY = 150, BatteryAvailable = true, Batterie = 91, LastSeen = now.AddSeconds(-25), ZoneId = zoneB.Id }, 63, "%"),

                    (new Sensor { SensorKey = "soil_C1", Name = "Humidité du sol C1", Reference = "HW-080-C1", Type = SensorType.SoilMoisture, Etat = "connected", PositionX = 95, PositionY = 230, BatteryAvailable = true, Batterie = 79, LastSeen = now.AddMinutes(-2), ZoneId = zoneC.Id }, 34, "%"),
                    (new Sensor { SensorKey = "flow_C1", Name = "Débit d'irrigation C1", Reference = "YF-S201-C1", Type = SensorType.Flow, Etat = "connected", PositionX = 140, PositionY = 255, BatteryAvailable = false, Batterie = null, LastSeen = now.AddSeconds(-15), ZoneId = zoneC.Id }, 14.5, "L/min"),
                    (new Sensor { SensorKey = "ph_C1", Name = "pH du sol C1", Reference = "PH-PROBE-C1", Type = SensorType.Ph, Etat = "disconnected", PositionX = 175, PositionY = 240, BatteryAvailable = false, Batterie = null, LastSeen = now.AddHours(-3), ZoneId = zoneC.Id }, null, "pH"),

                    (new Sensor { SensorKey = "rain_D1", Name = "Pluviomètre D1", Reference = "RAIN-PIN16", Type = SensorType.Rain, Etat = "connected", PositionX = 250, PositionY = 245, BatteryAvailable = false, Batterie = null, LastSeen = now.AddSeconds(-10), ZoneId = zoneD.Id }, 0.0, "mm"),
                    (new Sensor { SensorKey = "flame_D1", Name = "Détecteur Flamme IR D1", Reference = "IR-PIN13", Type = SensorType.Flame, Etat = "connected", PositionX = 275, PositionY = 260, BatteryAvailable = false, Batterie = null, LastSeen = now.AddSeconds(-10), ZoneId = zoneD.Id }, 0, "état")
                };

                foreach (var (sensor, val, unit) in seededSensors)
                {
                    db.Sensors.Add(sensor);
                    if (val.HasValue)
                    {
                        for (int i = 5; i >= 0; i--)
                        {
                            var delta = (i % 2 == 0 ? 1 : -1) * (i * 0.6);
                            db.Measures.Add(new Measure
                            {
                                SensorId = sensor.Id,
                                Valeur = Math.Round(Math.Max(0, val.Value + delta), 1),
                                Unite = unit,
                                Horodatage = now.AddHours(-i * 2)
                            });
                        }
                    }
                }
                db.SaveChanges();
                logger.LogInformation("🎉 [SaniAgri Seeding] 4 zones et 12 capteurs IoT créés dans PostgreSQL.");
            }

            // Standardisation des capteurs & pompes pour tous les fermiers et leurs zones
            var provisioning = scope.ServiceProvider.GetRequiredService<ISensorProvisioningService>();
            provisioning.EnsureAllFarmersProvisionedAsync().GetAwaiter().GetResult();

            break;
        }
        catch (Exception ex) when (attempt < maxRetries)
        {
            logger.LogWarning(ex, "Échec lors de la tentative {Attempt}. Nouvelle tentative dans 3s...", attempt);
            Thread.Sleep(3000);
        }
    }
}

app.Run();

static string? NormalizePostgresConnectionString(string? raw)
{
    if (string.IsNullOrWhiteSpace(raw) ||
        (!raw.StartsWith("postgres://", StringComparison.OrdinalIgnoreCase) &&
         !raw.StartsWith("postgresql://", StringComparison.OrdinalIgnoreCase)))
    {
        return raw;
    }

    var uri = new Uri(raw);
    var userInfo = uri.UserInfo.Split(':', 2);
    var username = Uri.UnescapeDataString(userInfo[0]);
    var password = userInfo.Length > 1 ? Uri.UnescapeDataString(userInfo[1]) : string.Empty;
    var database = uri.AbsolutePath.TrimStart('/');
    var port = uri.Port > 0 ? uri.Port : 5432;

    return $"Host={uri.Host};Port={port};Database={database};Username={username};Password={password};SSL Mode=Require;Trust Server Certificate=true";
}

static void LoadDotEnvIfPresent()
{
    var dir = new DirectoryInfo(Directory.GetCurrentDirectory());
    for (var i = 0; i < 4 && dir != null; i++, dir = dir.Parent)
    {
        var envPath = Path.Combine(dir.FullName, ".env");
        if (!File.Exists(envPath)) continue;

        foreach (var rawLine in File.ReadAllLines(envPath))
        {
            var line = rawLine.Trim();
            if (string.IsNullOrEmpty(line) || line.StartsWith('#')) continue;
            var sepIndex = line.IndexOf('=');
            if (sepIndex <= 0) continue;

            var key = line[..sepIndex].Trim();
            var value = line[(sepIndex + 1)..].Trim();
            if (value.Length >= 2 &&
                ((value.StartsWith('"') && value.EndsWith('"')) ||
                 (value.StartsWith('\'') && value.EndsWith('\''))))
            {
                value = value[1..^1];
            }

            if (string.IsNullOrEmpty(Environment.GetEnvironmentVariable(key)))
            {
                Environment.SetEnvironmentVariable(key, value);
            }
        }
        break;
    }
}
