namespace Workouterr.Api.Features.Body;

/// <summary>One FTP (functional threshold power) result: the power in watts a rider can hold for about an hour. Never
/// changed once added, only deleted. Two on one day are two entries.</summary>
public class FtpResult
{
    /// <summary>Made by the API.</summary>
    public Guid Id { get; set; }

    public Guid UserId { get; set; }

    /// <summary>As <see cref="BodyWeight.Date"/>.</summary>
    public DateOnly Date { get; set; }

    public int Watts { get; set; }

    /// <summary>As <see cref="BodyWeight.AddedAt"/>; it also decides between two results of the same date.</summary>
    public DateTimeOffset AddedAt { get; set; }
}
