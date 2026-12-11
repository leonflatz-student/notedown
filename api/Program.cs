
using Microsoft.EntityFrameworkCore;
using Notedown.Api.Data;
using Notedown.Api.Hubs;
using Notedown.Api.Http;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddDbContext<AppDbContext>(options =>
    options.UseSqlite(builder.Configuration.GetConnectionString("Default")));

builder.Services.AddControllers()
    .AddJsonOptions(options => options.JsonSerializerOptions.AddCamelCaseEnums());
builder.Services.AddSignalR()
    .AddJsonProtocol(options => options.PayloadSerializerOptions.AddCamelCaseEnums());
builder.Services.AddScoped<NoteBroadcaster>();

// Learn more about configuring OpenAPI at https://aka.ms/aspnet/openapi
builder.Services.AddOpenApi();

// Allow the Vite dev server to call the API directly (the dev proxy covers most cases).
builder.Services.AddCors(options =>
    options.AddPolicy("Frontend", policy =>
        policy.WithOrigins("http://localhost:5173").AllowAnyHeader().AllowAnyMethod()));

var app = builder.Build();

if (app.Environment.IsDevelopment())
{
    app.MapOpenApi();

    // Apply pending EF Core migrations automatically during development.
    using var scope = app.Services.CreateScope();
    scope.ServiceProvider.GetRequiredService<AppDbContext>().Database.Migrate();
}

app.UseHttpsRedirection();
app.UseCors("Frontend");
app.UseWhen(
    context => context.Request.Path.StartsWithSegments("/api/admin"),
    admin => admin.UseMiddleware<AdminBasicAuthMiddleware>());
app.UseAuthorization();
app.MapControllers();
app.MapHub<NotesHub>("/hubs/notes");

app.Run();

public partial class Program;
