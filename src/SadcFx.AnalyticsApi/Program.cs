using Microsoft.Data.SqlClient;
using SadcFx.AnalyticsApi.Endpoints;
using Scalar.AspNetCore;

var builder=WebApplication.CreateBuilder(args);
builder.Services.AddOpenApi();
builder.Services.AddScoped(_=>
{
 var value=builder.Configuration.GetConnectionString("Warehouse");
 return new SqlConnection(string.IsNullOrWhiteSpace(value) ? throw new InvalidOperationException("ConnectionStrings:Warehouse is required.") : value);
});
var app=builder.Build();
app.UseDefaultFiles();
app.UseStaticFiles();
app.UseExceptionHandler(handler => handler.Run(async context =>
{
    context.Response.StatusCode = StatusCodes.Status503ServiceUnavailable;
    await context.Response.WriteAsJsonAsync(new { error = "Warehouse unavailable. Check the SQL connection and ETL bootstrap." });
}));
app.MapOpenApi(); app.MapScalarApiReference(); app.MapTreasuryEndpoints();
app.MapGet("/health",()=>Results.Ok(new{status="healthy"}));
await app.RunAsync();
