using System.Net;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.Hosting;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;
using Workouterr.Api.Features.Auth;
using Workouterr.Api.Infrastructure.Cli;
using Workouterr.Api.Infrastructure.Persistence;

namespace Workouterr.Api.Tests.Infrastructure;

/// <summary>
/// Task 60's migration on a database that still holds what registration left (AC-6): an open invite, and rate-limit
/// rows under the removed actions, which no longer map to an <see cref="AuthAction"/>. A database of its own in the
/// test container, migrated step by step. Deleted once task 60 is deployed (task 60a).
/// </summary>
public class RemoveRegistrationMigrationTests(ApiFactory factory)
{
    private const string MigrationBeforeTheRemoval = "20261221052936_AddRoutineEntryTimeLadder";
    private const string Email = "migration-user@example.com";

    [Fact]
    public async Task TheMigration_DropsInvites_AndLeftoverAttemptsDontGetInTheWay()
    {
        var cancellationToken = TestContext.Current.CancellationToken;
        var connectionString = await CreateDatabaseAsync(cancellationToken);
        await using var application = factory.WithWebHostBuilder(builder =>
            builder.UseSetting("ConnectionStrings:Workouterr", connectionString));
        using (var scope = application.Services.CreateScope())
        {
            var database = scope.ServiceProvider.GetRequiredService<AppDbContext>().Database;
            await database.GetService<IMigrator>().MigrateAsync(MigrationBeforeTheRemoval, cancellationToken);
            await InsertWhatRegistrationLeftAsync(database, cancellationToken);

            await database.MigrateAsync(cancellationToken);

            Assert.False(await TableExistsAsync(database, "invites", cancellationToken));
        }

        // Five recent Register attempts for this email would block its login if they counted as Login's.
        await application.CreateUserAsync(Email);
        using var client = application.CreateClient();
        client.DefaultRequestHeaders.Add("X-Forwarded-For", "203.0.113.60");
        Assert.Equal(HttpStatusCode.OK, await LoginStatusAsync(client, TestUsers.Password));
        for (var attempt = 0; attempt < AuthRateLimiter.EmailLimit; attempt++)
        {
            Assert.Equal(HttpStatusCode.Unauthorized, await LoginStatusAsync(client, "Wrong-horse-12"));
        }

        Assert.Equal(HttpStatusCode.TooManyRequests, await LoginStatusAsync(client, "Wrong-horse-12"));

        // The job deletes the leftover rows once they are old, like any other.
        Assert.Equal(0, await CommandLineInterface.InvokeAsync(
            application.Services, ["job", "run", OldAuthAttemptsJob.Name]));
        using (var scope = application.Services.CreateScope())
        {
            var database = scope.ServiceProvider.GetRequiredService<AppDbContext>().Database;
            Assert.Equal(5, await CountAsync(database,
                "SELECT count(*) AS \"Value\" FROM auth_attempts WHERE action IN ('Register', 'ResendVerification')",
                cancellationToken));
        }
    }

    // An empty database beside the shared one, in the same container.
    private async Task<string> CreateDatabaseAsync(CancellationToken cancellationToken)
    {
        var shared = factory.Services.GetRequiredService<IConfiguration>().GetConnectionString("Workouterr")!;
        var name = $"migration_{Guid.NewGuid():N}";
        await using (var connection = new NpgsqlConnection(shared))
        {
            await connection.OpenAsync(cancellationToken);
            await using var create = new NpgsqlCommand($"CREATE DATABASE {name}", connection);
            await create.ExecuteNonQueryAsync(cancellationToken);
        }

        return new NpgsqlConnectionStringBuilder(shared) { Database = name }.ConnectionString;
    }

    // Plain SQL: the model no longer knows the table or the actions. Five recent attempts for the user's email (they
    // stay, being in the window), and one old one (the job deletes it).
    private static async Task InsertWhatRegistrationLeftAsync(DatabaseFacade database, CancellationToken cancellationToken)
    {
        var emailHash = SHA256.HashData(Encoding.UTF8.GetBytes(Email.ToUpperInvariant()));
        var now = DateTimeOffset.UtcNow;
        await database.ExecuteSqlAsync($"""
            INSERT INTO invites (id, email, normalized_email, token_hash, language, created_at, expires_at)
            VALUES ({Guid.NewGuid()}, {Email}, {Email.ToUpperInvariant()}, {RandomNumberGenerator.GetBytes(32)},
                    'English', {now}, {now + TimeSpan.FromDays(7)})
            """, cancellationToken);
        for (var attempt = 0; attempt < 5; attempt++)
        {
            var action = attempt % 2 == 0 ? "Register" : "ResendVerification";
            await database.ExecuteSqlAsync($"""
                INSERT INTO auth_attempts (id, action, email_hash, network_hash, attempted_at)
                VALUES ({Guid.NewGuid()}, {action}, {emailHash}, NULL, {now})
                """, cancellationToken);
        }

        await database.ExecuteSqlAsync($"""
            INSERT INTO auth_attempts (id, action, email_hash, network_hash, attempted_at)
            VALUES ({Guid.NewGuid()}, 'Register', {emailHash}, NULL, {now - TimeSpan.FromDays(1)})
            """, cancellationToken);
    }

    private static async Task<bool> TableExistsAsync(
        DatabaseFacade database, string table, CancellationToken cancellationToken) =>
        await CountAsync(database,
            $"SELECT count(*) AS \"Value\" FROM information_schema.tables WHERE table_name = '{table}'",
            cancellationToken) > 0;

    private static Task<int> CountAsync(DatabaseFacade database, string sql, CancellationToken cancellationToken) =>
        database.SqlQueryRaw<int>(sql).SingleAsync(cancellationToken);

    private static async Task<HttpStatusCode> LoginStatusAsync(HttpClient client, string password)
    {
        using var response = await client.PostAsJsonAsync(
            "/api/auth/login", new LoginRequest(Email, password), TestContext.Current.CancellationToken);
        return response.StatusCode;
    }
}
