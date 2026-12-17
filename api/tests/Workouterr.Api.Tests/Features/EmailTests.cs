using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Testing;
using Workouterr.Api.Features.Email;
using Workouterr.Api.Features.Users;
using Workouterr.Api.Infrastructure.Cli;

namespace Workouterr.Api.Tests.Features;

/// <summary>Emails go out over SMTP and arrive in Mailpit as sent: sender, recipient, subject and text in the
/// recipient's language.</summary>
public class EmailTests(ApiFactory factory)
{
    [Theory]
    [InlineData(Language.English, "Workouterr test email", "Hello,\n\nthis is a test email")]
    [InlineData(Language.Polish, "Testowa wiadomość z Workouterr", "Cześć,\n\nto testowa wiadomość")]
    public async Task SendAsync_DeliversTheComposedEmail(Language language, string subject, string bodyStart)
    {
        var address = $"send-{language}@example.com";
        var message = factory.Services.GetRequiredService<EmailTemplates>()
            .Compose(EmailTemplate.Test, language, address);

        await factory.Services.GetRequiredService<IEmailSender>()
            .SendAsync(message, TestContext.Current.CancellationToken);

        var received = Assert.Single(await factory.Mailpit.MessagesToAsync(address));
        Assert.Equal(new MailpitAddress("Workouterr", "noreply@workouterr.app"), received.From);
        Assert.Equal(address, Assert.Single(received.To).Address);
        Assert.Equal(subject, received.Subject);
        Assert.Equal(message.Body, received.Body);
        Assert.StartsWith(bodyStart, received.Body);
        // Plain text only, and a Message-ID on the sender's domain, not the container's name.
        Assert.Equal("", received.Html);
        Assert.EndsWith("@workouterr.app", received.MessageId);
    }

    [Fact]
    public async Task SendAsync_SkipsADemoAccountsAddress()
    {
        // Mailpit refuses every domain but example.com, so a send that got as far as SMTP would throw.
        var address = $"demo-skipped@{UserCreationService.DemoAddressDomain}";
        var message = factory.Services.GetRequiredService<EmailTemplates>()
            .Compose(EmailTemplate.Test, Language.English, address);

        await factory.Services.GetRequiredService<IEmailSender>()
            .SendAsync(message, TestContext.Current.CancellationToken);

        Assert.Contains(factory.Services.GetFakeLogCollector().GetSnapshot(), record =>
            record.Category == typeof(SmtpEmailSender).FullName
            && record.Message == "Email Test skipped: the address can't receive email");
    }

    [Fact]
    public async Task SendAsync_LogsTheTemplate_NotTheAddress()
    {
        var address = "logged-email@example.com";
        var message = factory.Services.GetRequiredService<EmailTemplates>()
            .Compose(EmailTemplate.Test, Language.English, address);

        await factory.Services.GetRequiredService<IEmailSender>()
            .SendAsync(message, TestContext.Current.CancellationToken);

        var logs = factory.Services.GetFakeLogCollector().GetSnapshot()
            .Where(record => record.Category == typeof(SmtpEmailSender).FullName)
            .ToList();
        Assert.Contains(logs, record => record.Message == "Email Test sent");
        Assert.DoesNotContain(logs, record => record.Message.Contains(address));
    }

    [Fact]
    public async Task SendAsync_WhenTheServerRefusesTheRecipient_ThrowsWithoutTheAddressOrTheOriginal()
    {
        var message = factory.Services.GetRequiredService<EmailTemplates>()
            .Compose(EmailTemplate.Test, Language.English, Mailpit.RefusedAddress);

        var exception = await Assert.ThrowsAsync<EmailNotSentException>(() => factory.Services
            .GetRequiredService<IEmailSender>().SendAsync(message, TestContext.Current.CancellationToken));

        // Logging an exception writes out its inner ones, so the original (which carries the mailbox) isn't kept.
        Assert.Null(exception.InnerException);
        Assert.StartsWith("Email Test not sent: SmtpCommandException:", exception.Message);
        Assert.DoesNotContain(Mailpit.RefusedAddress, exception.ToString());
    }

    [Fact]
    public void EmailNotSentException_RedactsAnAddressTheServerQuoted()
    {
        // Mailpit's refusal doesn't quote the address, but other servers' do.
        var cause = new InvalidOperationException("5.1.1 <quoted@example.com>: Recipient address rejected");

        var exception = new EmailNotSentException(EmailTemplate.Test, cause);

        Assert.Equal(
            "Email Test not sent: InvalidOperationException: 5.1.1 <[email]>: Recipient address rejected",
            exception.Message);
    }

    [Fact]
    public async Task TheEmailTestCommand_SendsTheTestEmail_InTheChosenLanguage()
    {
        var address = "command@example.com";

        var exitCode = await CommandLineInterface.InvokeAsync(
            factory.Services, ["email", "test", address, "--language", "pl"]);

        Assert.Equal(0, exitCode);
        var received = Assert.Single(await factory.Mailpit.MessagesToAsync(address));
        Assert.Equal("Testowa wiadomość z Workouterr", received.Subject);
    }

    [Fact]
    public async Task TheEmailTestCommand_FailsWithExitCode1_WhenTheServerIsUnreachable()
    {
        // Port 1: nothing listens there, so the connection is refused at once.
        await using var unreachable = factory.WithWebHostBuilder(builder => builder.UseSetting("Email:Port", "1"));

        var exitCode = await CommandLineInterface.InvokeAsync(
            unreachable.Services, ["email", "test", "unreachable@example.com"]);

        Assert.Equal(1, exitCode);
    }
}
