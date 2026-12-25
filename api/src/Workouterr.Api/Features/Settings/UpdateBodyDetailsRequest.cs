using System.ComponentModel.DataAnnotations;
using System.Text.Json.Serialization;
using Workouterr.Api.Features.Users;
using Workouterr.Api.Infrastructure.Validation;
using Workouterr.Domain.Body;

namespace Workouterr.Api.Features.Settings;

/// <summary>
/// The details about the user's body. A field left out stays as it is; null clears it. So each is a property, not
/// a constructor parameter: the JSON reader calls its setter only when the body has the field, and the <c>Has…</c> flag
/// beside it tells "left out" from null (as on <c>ExerciseRequest.StravaExerciseType</c>).
/// </summary>
public record UpdateBodyDetailsRequest : IValidatableObject
{
    // Doubles: with whole-number limits, Range would round the height to a whole number before comparing it (99.9
    // would pass as 100).
    public const double MinHeightCm = 100;
    public const double MaxHeightCm = 250;
    public const int EarliestBirthYear = 1900;

    // Whole numbers, so whole limits are enough. The two ranges don't meet, so the resting heart rate is always the lower.
    public const int MinRestingHeartRate = 30;
    public const int MaxRestingHeartRate = 100;
    public const int MinMaxHeartRate = 120;
    public const int MaxMaxHeartRate = 230;

    /// <summary>The age the terms ask for.</summary>
    public const int MinAge = 16;

    // The latest year moves with the date, so Validate checks it and the document can't say it. This one only fills
    // Range's second limit.
    private const int LastYear = 9999;

    [Range(MinHeightCm, MaxHeightCm)]
    [DecimalPlaces(User.HeightScale)]
    public decimal? HeightCm
    {
        get;
        init
        {
            field = value;
            HasHeightCm = true;
        }
    }

    public Gender? Gender
    {
        get;
        init
        {
            field = value;
            HasGender = true;
        }
    }

    /// <summary>From 1900 to the current year minus 16.</summary>
    [Range(EarliestBirthYear, LastYear)]
    public int? BirthYear
    {
        get;
        init
        {
            field = value;
            HasBirthYear = true;
        }
    }

    /// <summary>In beats per minute, like the maximum.</summary>
    [Range(MinRestingHeartRate, MaxRestingHeartRate)]
    public int? RestingHeartRate
    {
        get;
        init
        {
            field = value;
            HasRestingHeartRate = true;
        }
    }

    [Range(MinMaxHeartRate, MaxMaxHeartRate)]
    public int? MaxHeartRate
    {
        get;
        init
        {
            field = value;
            HasMaxHeartRate = true;
        }
    }

    /// <summary>Whether the body had <see cref="HeightCm"/>, null included.</summary>
    [JsonIgnore]
    public bool HasHeightCm { get; private init; }

    /// <summary>As <see cref="HasHeightCm"/>.</summary>
    [JsonIgnore]
    public bool HasGender { get; private init; }

    /// <summary>As <see cref="HasHeightCm"/>.</summary>
    [JsonIgnore]
    public bool HasBirthYear { get; private init; }

    /// <summary>As <see cref="HasHeightCm"/>.</summary>
    [JsonIgnore]
    public bool HasRestingHeartRate { get; private init; }

    /// <summary>As <see cref="HasHeightCm"/>.</summary>
    [JsonIgnore]
    public bool HasMaxHeartRate { get; private init; }

    // Someone turns 16 at some time in the year, and only the year is known: the whole year counts.
    public IEnumerable<ValidationResult> Validate(ValidationContext validationContext)
    {
        var now = validationContext.GetRequiredService<TimeProvider>().GetUtcNow();
        if (BirthYear > LatestDate.OnEarth(now).Year - MinAge)
        {
            yield return new ValidationResult(
                $"The user must be at least {MinAge} years old.", [nameof(BirthYear)]);
        }
    }

    public void ApplyTo(User user)
    {
        if (HasHeightCm)
        {
            user.HeightCm = HeightCm;
        }
        if (HasGender)
        {
            user.Gender = Gender;
        }
        if (HasBirthYear)
        {
            user.BirthYear = BirthYear;
        }
        if (HasRestingHeartRate)
        {
            user.RestingHeartRate = RestingHeartRate;
        }
        if (HasMaxHeartRate)
        {
            user.MaxHeartRate = MaxHeartRate;
        }
    }
}
