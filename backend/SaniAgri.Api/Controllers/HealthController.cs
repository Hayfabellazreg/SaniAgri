using Microsoft.AspNetCore.Mvc;

namespace SaniAgri.Api.Controllers;

[ApiController]
[Route("[controller]")]
public class HealthController : ControllerBase
{
    [HttpGet]
    public IActionResult Get() =>
        Ok(new { status = "healthy", service = "SaniAgri API", timestamp = DateTime.UtcNow });
}
