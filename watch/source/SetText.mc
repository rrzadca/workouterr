import Toybox.Lang;
import Toybox.Math;

// How a set's values are written: "10 × 40 kg", "12 reps", "1:30", "45 s × 32 kg".
module SetText {
    // The decimal mark and the reps' text ("$1$ reps") are the language's (resources).
    function values(set as WorkoutSet, decimalMark as String, repsPattern as String) as String {
        var reps = set.reps;
        var timeSeconds = set.timeSeconds;
        var weight = set.weight;
        var amount = "";
        if (reps != null) {
            amount = weight == null ? Lang.format(repsPattern, [reps]) : reps.toString();
        } else if (timeSeconds != null) {
            amount = duration(timeSeconds);
        }
        return weight == null ? amount : amount + " × " + kilograms(weight, decimalMark);
    }

    // As in the browser: seconds alone up to a minute, then "1:30".
    function duration(seconds as Number) as String {
        return seconds < 60 ? seconds + " s" : clock(seconds);
    }

    function clock(seconds as Number) as String {
        return (seconds / 60) + ":" + (seconds % 60).format("%02d");
    }

    // Two decimals are the most a weight has; the zeros at the end are left out.
    function kilograms(weight as Float, decimalMark as String) as String {
        var hundredths = (weight * 100).toDouble();
        var rounded = Math.round(hundredths).toNumber();
        var decimals = rounded % 100;
        var text = (rounded / 100).toString();
        if (decimals % 10 != 0) {
            text += decimalMark + decimals.format("%02d");
        } else if (decimals != 0) {
            text += decimalMark + (decimals / 10);
        }
        return text + " kg";
    }
}
