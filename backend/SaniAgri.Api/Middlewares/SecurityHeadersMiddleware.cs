namespace SaniAgri.Api.Middlewares;

/// <summary>
/// Middleware ajoutant les en-têtes HTTP de sécurité recommandés (OWASP) à chaque réponse.
/// Protège contre le Clickjacking, le reniflage de type MIME et restreint les fonctionnalités sensibles.
/// </summary>
public class SecurityHeadersMiddleware
{
    private readonly RequestDelegate _next;

    public SecurityHeadersMiddleware(RequestDelegate next)
    {
        _next = next;
    }

    public async Task InvokeAsync(HttpContext context)
    {
        // Empêche l'affichage dans une iframe (Protection anti-Clickjacking)
        context.Response.Headers.Append("X-Frame-Options", "DENY");

        // Empêche le navigateur de deviner le type MIME (anti MIME-sniffing)
        context.Response.Headers.Append("X-Content-Type-Options", "nosniff");

        // Limite la transmission du Referrer aux contextes sécurisés
        context.Response.Headers.Append("Referrer-Policy", "strict-origin-when-cross-origin");

        // Interdit les fichiers de politique inter-domaines (Flash/Silverlight/PDF)
        context.Response.Headers.Append("X-Permitted-Cross-Domain-Policies", "none");

        // Désactive les fonctionnalités matérielles non requises pour une API
        context.Response.Headers.Append("Permissions-Policy", "accelerometer=(), camera=(), microphone=(), geolocation=()");

        // Protection Content-Security-Policy pour les réponses API
        if (!context.Response.Headers.ContainsKey("Content-Security-Policy"))
        {
            context.Response.Headers.Append("Content-Security-Policy", "frame-ancestors 'none';");
        }

        await _next(context);
    }
}
