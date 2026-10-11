using System.Text;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using Microsoft.OpenApi.Models;
using SaniAgri.Api.Data;
using SaniAgri.Api.Models;
using SaniAgri.Api.Services;

var builder = WebApplication.CreateBuilder(args);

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

// ── Middleware pipeline ───────────────────────────────────────
app.UseSwagger();
app.UseSwaggerUI(c =>
{
    c.SwaggerEndpoint("/swagger/v1/swagger.json", "SaniAgri API v1");
    c.RoutePrefix = "swagger";
});

app.UseCors("SaniAgriPolicy");
app.UseAuthentication();
app.UseAuthorization();

app.MapControllers();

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

            // Seeding ou mise à jour du compte administrateur
            var existingAdmin = db.Admins.FirstOrDefault();
            if (existingAdmin == null)
            {
                var initialAdmin = new Admin
                {
                    FirstName = "Hayfa",
                    LastName = "Bellazreg",
                    Email = "hayfabellazreg555@gmail.com",
                    PasswordHash = BCrypt.Net.BCrypt.HashPassword("AdminPassword123!"),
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
                       Email        : hayfabellazreg555@gmail.com
                       Mot de passe : AdminPassword123!
                    ====================================================================
                    """);
            }
            else if (existingAdmin.Email != "hayfabellazreg555@gmail.com")
            {
                existingAdmin.Email = "hayfabellazreg555@gmail.com";
                existingAdmin.FirstName = "Hayfa";
                existingAdmin.LastName = "Bellazreg";
                existingAdmin.Department = "Direction & Administration";
                existingAdmin.UpdatedAt = DateTime.UtcNow;
                db.SaveChanges();
                logger.LogInformation("Compte administrateur mis à jour vers : hayfabellazreg555@gmail.com");
            }

            if (existingAdmin != null && (string.IsNullOrEmpty(existingAdmin.PasswordHash) || existingAdmin.PasswordHash.Length < 20))
            {
                existingAdmin.PasswordHash = BCrypt.Net.BCrypt.HashPassword("AdminPassword123!");
                db.SaveChanges();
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
