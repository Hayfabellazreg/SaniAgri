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

var builder = WebApplication.CreateBuilder(args);

// ── QuestPDF Community License ────────────────────────────────
QuestPDF.Settings.License = QuestPDF.Infrastructure.LicenseType.Community;

// ── Database ─────────────────────────────────────────────────
builder.Services.AddDbContext<AppDbContext>(options =>
    options.UseNpgsql(builder.Configuration.GetConnectionString("DefaultConnection")));

// ── Application Services ──────────────────────────────────────
builder.Services.AddScoped<IJwtTokenService, JwtTokenService>();
builder.Services.AddScoped<IEmailService, EmailService>();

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
        builder.Configuration.GetConnectionString("DefaultConnection")!,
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
if (app.Environment.IsDevelopment())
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

            // Identifiants configurés dans l'environnement (.env)
            var defaultAdminEmail = builder.Configuration["Admin:DefaultEmail"] ?? "hayfabellazreg555@gmail.com";
            var defaultAdminPassword = builder.Configuration["Admin:DefaultPassword"] ?? "AdminPassword123!";

            // Seeding ou mise à jour du compte administrateur
            var existingAdmin = db.Admins.FirstOrDefault();
            if (existingAdmin == null)
            {
                var initialAdmin = new Admin
                {
                    FirstName = "Hayfa",
                    LastName = "Bellazreg",
                    Email = defaultAdminEmail.Trim().ToLower(),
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
            else if (existingAdmin.Email != defaultAdminEmail)
            {
                existingAdmin.Email = defaultAdminEmail.Trim().ToLower();
                existingAdmin.UpdatedAt = DateTime.UtcNow;
                db.SaveChanges();
                logger.LogInformation("Compte administrateur synchronisé vers : {Email}", existingAdmin.Email);
            }

            if (existingAdmin != null && (string.IsNullOrEmpty(existingAdmin.PasswordHash) || existingAdmin.PasswordHash.Length < 20))
            {
                existingAdmin.PasswordHash = BCrypt.Net.BCrypt.HashPassword(defaultAdminPassword);
                db.SaveChanges();
            }

            // Seeding initial des fermiers et de leurs exploitations
            if (!db.Farmers.Any())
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
