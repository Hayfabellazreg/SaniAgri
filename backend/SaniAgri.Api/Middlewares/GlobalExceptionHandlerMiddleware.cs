using System.Net;
using System.Text.Json;
using Microsoft.AspNetCore.Mvc;

namespace SaniAgri.Api.Middlewares;

/// <summary>
/// Middleware centralisé de capture des exceptions non gérées.
/// Masque les détails techniques internes (schémas SQL, mots de passe, traces de pile)
/// et retourne une réponse standardisée conforme à la RFC 7807 (ProblemDetails).
/// </summary>
public class GlobalExceptionHandlerMiddleware
{
    private readonly RequestDelegate _next;
    private readonly ILogger<GlobalExceptionHandlerMiddleware> _logger;
    private readonly IHostEnvironment _env;

    public GlobalExceptionHandlerMiddleware(
        RequestDelegate next,
        ILogger<GlobalExceptionHandlerMiddleware> logger,
        IHostEnvironment env)
    {
        _next = next;
        _logger = logger;
        _env = env;
    }

    public async Task InvokeAsync(HttpContext context)
    {
        try
        {
            await _next(context);
        }
        catch (Exception ex)
        {
            var traceId = context.TraceIdentifier;
            _logger.LogError(ex, "Erreur non gérée capturée par GlobalExceptionHandlerMiddleware. TraceId: {TraceId}", traceId);

            if (context.Response.HasStarted)
            {
                _logger.LogWarning("La réponse HTTP avait déjà débuté. Impossible d'écrire le ProblemDetails.");
                throw;
            }

            context.Response.StatusCode = (int)HttpStatusCode.InternalServerError;
            context.Response.ContentType = "application/problem+json";

            var problem = new ProblemDetails
            {
                Status = (int)HttpStatusCode.InternalServerError,
                Title = "Une erreur interne est survenue sur le serveur.",
                Instance = context.Request.Path,
                Detail = _env.IsDevelopment()
                    ? ex.Message
                    : $"Un problème inattendu s'est produit. Référence d'incident : {traceId}"
            };

            problem.Extensions["traceId"] = traceId;

            var json = JsonSerializer.Serialize(problem, new JsonSerializerOptions
            {
                PropertyNamingPolicy = JsonNamingPolicy.CamelCase
            });

            await context.Response.WriteAsync(json);
        }
    }
}
