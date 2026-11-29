using System.Collections;
using System.ComponentModel.DataAnnotations;

namespace Workouterr.Api.Infrastructure.Validation;

/// <summary>Every number in the list lies in [minimum, maximum] (a rep ladder's rungs: 1–100). <see cref="RangeAttribute"/>
/// checks a single value only.</summary>
[AttributeUsage(AttributeTargets.Property | AttributeTargets.Field | AttributeTargets.Parameter)]
public class EachInRangeAttribute(int minimum, int maximum) : ValidationAttribute(
    $"Every value of {{0}} must be between {minimum} and {maximum}.")
{
    public int Minimum { get; } = minimum;

    public int Maximum { get; } = maximum;

    public override bool IsValid(object? value) =>
        value is not IEnumerable values || values.OfType<int>().All(number => number >= Minimum && number <= Maximum);
}
