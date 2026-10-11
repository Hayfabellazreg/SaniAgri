using SaniAgri.Api.Models;

namespace SaniAgri.Api.Services;

public interface IJwtTokenService
{
    string GenerateToken(User user);
}
