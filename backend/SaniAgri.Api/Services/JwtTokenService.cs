using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Text;
using Microsoft.IdentityModel.Tokens;
using SaniAgri.Api.Models;

namespace SaniAgri.Api.Services;

public class JwtTokenService : IJwtTokenService
{
    private readonly IConfiguration _config;

    public JwtTokenService(IConfiguration config)
    {
        _config = config;
    }

    public string GenerateToken(User user)
    {
        var secret = _config["JWT:Secret"]
            ?? throw new InvalidOperationException("JWT:Secret is not configured.");
        var issuer = _config["JWT:Issuer"] ?? "SaniAgri";
        var audience = _config["JWT:Audience"] ?? "SaniAgriUsers";
        var expirationMinutes = int.TryParse(_config["JWT:ExpirationMinutes"], out var mins) ? mins : 1440; // 24h par défaut

        var role = user is Admin ? "Admin" : "Farmer";

        var claims = new List<Claim>
        {
            new(ClaimTypes.NameIdentifier, user.Id.ToString()),
            new(ClaimTypes.Email, user.Email),
            new(ClaimTypes.GivenName, user.FirstName),
            new(ClaimTypes.Surname, user.LastName),
            new(ClaimTypes.Role, role),
            new("user_type", role)
        };

        var key = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(secret));
        var creds = new SigningCredentials(key, SecurityAlgorithms.HmacSha256);

        var token = new JwtSecurityToken(
            issuer: issuer,
            audience: audience,
            claims: claims,
            expires: DateTime.UtcNow.AddMinutes(expirationMinutes),
            signingCredentials: creds
        );

        return new JwtSecurityTokenHandler().WriteToken(token);
    }
}
