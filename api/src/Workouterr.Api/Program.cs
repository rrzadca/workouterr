using System.Text.Json.Serialization;
using Microsoft.EntityFrameworkCore;
using Workouterr.Api.Features.Account;
using Workouterr.Api.Features.Activities;
using Workouterr.Api.Features.Auth;
using Workouterr.Api.Features.Body;
using Workouterr.Api.Features.Demo;
using Workouterr.Api.Features.Email;
using Workouterr.Api.Features.Export;
using Workouterr.Api.Features.Exercises;
using Workouterr.Api.Features.Garmin;
using Workouterr.Api.Features.Health;
using Workouterr.Api.Features.Plans;
using Workouterr.Api.Features.Progress;
using Workouterr.Api.Features.Routines;
using Workouterr.Api.Features.Sessions;
using Workouterr.Api.Features.Settings;
using Workouterr.Api.Features.Strava;
using Workouterr.Api.Features.Users;
using Workouterr.Api.Features.Watch;
using Workouterr.Api.Infrastructure.Cli;
using Workouterr.Api.Infrastructure.Compatibility;
using Workouterr.Api.Infrastructure.Diagnostics;
using Workouterr.Api.Infrastructure.Jobs;
using Workouterr.Api.Infrastructure.OpenApi;
using Workouterr.Api.Infrastructure.Persistence;
using Workouterr.Api.Infrastructure.Validation;

var builder = WebApplication.CreateBuilder(args);

// A command's output is for the person at the terminal; the SQL EF Core logs for each query would bury it.
if (CommandLineInterface.IsCommand(args))
{
    builder.Logging.AddFilter("Microsoft.EntityFrameworkCore.Database.Command", LogLevel.Warning);
}

// Read when the first DbContext is created, not at startup: build-time OpenAPI generation starts the app without one.
builder.Services.AddDbContext<AppDbContext>((services, options) => options
    .UseNpgsql(services.GetRequiredService<IConfiguration>().GetConnectionString("Workouterr")
        ?? throw new InvalidOperationException("Connection string 'Workouterr' is missing."))
    .UseSnakeCaseNamingConvention());

builder.Services.ConfigureHttpJsonOptions(options =>
{
    // Enums travel as their names, so the OpenAPI document lists them and the client gets a closed set of strings.
    options.SerializerOptions.Converters.Add(new JsonStringEnumConverter());
    // Numbers are JSON numbers only. The web default also reads them from strings, which the document then types
    // as `number | string` (and the generated client with it).
    options.SerializerOptions.NumberHandling = JsonNumberHandling.Strict;
    // A request record's constructor parameter without a default must be in the body: a missing `metrics` is a 400,
    // not a silent WEIGHT_REPS. Parameters with a default stay optional.
    options.SerializerOptions.RespectRequiredConstructorParameters = true;
});
builder.Services.AddOpenApi(options => options
    .AddDocumentTransformer<DataExportSchemaTransformer>()
    .AddDocumentTransformer<MiddlewareResponsesTransformer>()
    .AddDocumentTransformer<NonNullEnumsTransformer>()
    .AddSchemaTransformer<DecimalPlacesTransformer>()
    .AddSchemaTransformer<EachInRangeTransformer>()
    .AddSchemaTransformer<EmailAddressTransformer>());
builder.Services.AddProblemDetails();
// Exception handlers run in the order they're added, until one handles the exception.
builder.Services.AddExceptionHandler<BadRequestExceptionHandler>();
builder.Services.AddExceptionHandler<UnhandledExceptionLogger>();
builder.Services.AddClientErrorRateLimit();
// Checks the data annotations on request types (LoginRequest, …) and answers 400 with a validation problem.
builder.Services.AddValidation();
builder.Services.AddHealthChecks()
    .AddDbContextCheck<AppDbContext>("database");

builder.Services.AddAuth();
builder.Services.AddAccount();
builder.Services.AddDemo();
builder.Services.AddScoped<UserCreationService>();
builder.Services.AddSingleton<StarterExercises>();
builder.Services.AddScoped<SessionSaver>();
builder.Services.AddStrava();
builder.Services.AddActivities();
builder.Services.AddGarmin();
builder.Services.AddWatch();
builder.Services.AddEmail();
builder.Services.AddScheduledJobs();

var application = builder.Build();

if (CommandLineInterface.IsCommand(args))
{
    return await CommandLineInterface.InvokeAsync(application.Services, args);
}

// First, so everything after it sees the client's address, not Caddy's (see AddAuth).
application.UseForwardedHeaders();
application.UseExceptionHandler();
application.UseStatusCodePages();
// Both answer before authentication, so a rejected request never touches the login store.
application.UseClientVersionCheck();
application.UseCsrfGuard();
application.UseAuthentication();
application.UseUserLogScope();
application.UseRateLimiter();
application.UseAuthorization();

// Swagger UI on /api/doc, reading the same document the build writes to contracts/. Development only.
if (application.Environment.IsDevelopment())
{
    application.MapOpenApi("/api/openapi/{documentName}.json");
    application.UseSwaggerUI(options =>
    {
        options.RoutePrefix = "api/doc";
        options.SwaggerEndpoint("/api/openapi/v1.json", "Workouterr API");
    });
}

application.MapHealthEndpoints();
application.MapAuthEndpoints();
application.MapAccountEndpoints();
application.MapDemoEndpoints();
application.MapSettingsEndpoints();
application.MapExerciseEndpoints();
application.MapRoutineEndpoints();
application.MapPlanEndpoints();
application.MapSessionEndpoints();
application.MapSessionStartEndpoint();
application.MapSessionPreloadEndpoint();
application.MapSessionHistoryEndpoint();
application.MapProgressEndpoints();
application.MapBodyEndpoints();
application.MapExportEndpoints();
application.MapStravaEndpoints();
application.MapActivityEndpoints();
application.MapStravaArchiveEndpoints();
application.MapGarminEndpoints();
application.MapWatchEndpoints();
application.MapClientErrorEndpoints();

application.Run();
return 0;
