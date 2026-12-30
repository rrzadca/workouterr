import Toybox.Lang;
import Toybox.Time;

// The API's times, as seconds since 1970 in UTC.
module IsoTime {
    // "2026-12-29T10:00:00.1234567+00:00". The API always answers in UTC. Rounded up to a whole second: the watch's clock
    // has no fractions, and a session can't finish before it starts.
    function parseRoundedUp(text as String) as Number {
        var seconds = Gregorian.moment({
            :year => numberAt(text, 0, 4),
            :month => numberAt(text, 5, 7),
            :day => numberAt(text, 8, 10),
            :hour => numberAt(text, 11, 13),
            :minute => numberAt(text, 14, 16),
            :second => numberAt(text, 17, 19)
        }).value();
        var hasFraction = ".".equals(text.substring(19, 20));
        return hasFraction ? seconds + 1 : seconds;
    }

    function format(seconds as Number) as String {
        var time = Gregorian.utcInfo(new Time.Moment(seconds), Time.FORMAT_SHORT);
        return Lang.format("$1$-$2$-$3$T$4$:$5$:$6$Z", [
            time.year.format("%04d"),
            (time.month as Number).format("%02d"),
            time.day.format("%02d"),
            time.hour.format("%02d"),
            time.min.format("%02d"),
            time.sec.format("%02d")
        ]);
    }

    function numberAt(text as String, start as Number, end as Number) as Number {
        var digits = text.substring(start, end);
        var number = digits == null ? null : digits.toNumber();
        return number == null ? 0 : number;
    }
}
