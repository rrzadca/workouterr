import Toybox.Lang;
import Toybox.Test;

function textOf(weight as Float?, reps as Number?, timeSeconds as Number?, decimalMark as String) as String {
    return SetText.values(new WorkoutSet("s1", weight, reps, timeSeconds, false), decimalMark, "$1$ reps");
}

(:test) function eachKindOfSetShowsItsValues(logger as Logger) as Boolean {
    Expect.same(textOf(40.0f, 10, null, "."), "10 × 40 kg");
    Expect.same(textOf(null, 12, null, "."), "12 reps");
    Expect.same(textOf(null, null, 45, "."), "45 s");
    Expect.same(textOf(null, null, 90, "."), "1:30");
    Expect.same(textOf(null, null, 600, "."), "10:00");
    Expect.same(textOf(32.0f, null, 45, "."), "45 s × 32 kg");
    return true;
}

(:test) function weightsAreWrittenExactly(logger as Logger) as Boolean {
    Expect.same(textOf(1.25f, 10, null, "."), "10 × 1.25 kg");
    Expect.same(textOf(62.5f, 10, null, ","), "10 × 62,5 kg");
    Expect.same(textOf(22.7f, 10, null, ","), "10 × 22,7 kg");
    Expect.same(textOf(999.99f, 10, null, "."), "10 × 999.99 kg");
    Expect.same(textOf(1000.0f, 10, null, "."), "10 × 1000 kg");
    Expect.same(textOf(100.05f, 10, null, "."), "10 × 100.05 kg");
    Expect.same(textOf(0.0f, 10, null, "."), "10 × 0 kg");
    return true;
}

(:test) function timesAreReadAndWritten(logger as Logger) as Boolean {
    Expect.same(IsoTime.parseRoundedUp("2026-12-29T10:00:00+00:00"), Gym.STARTED_AT);
    Expect.same(IsoTime.parseRoundedUp("2026-12-29T10:00:00.1234567+00:00"), Gym.STARTED_AT + 1);
    Expect.same(IsoTime.parseRoundedUp("2026-12-29T10:00:00Z"), Gym.STARTED_AT);
    Expect.same(IsoTime.format(Gym.STARTED_AT), "2026-12-29T10:00:00Z");
    return true;
}

(:test) function sessionIsStoredWhole(logger as Logger) as Boolean {
    var session = WorkoutSession.fromJson(Answers.sessionWithCurl(["s1"]));
    var stored = WorkoutSession.fromStored(session.toStored());
    Expect.same(stored.id, "session-1");
    Expect.same(stored.routineName, "Full body");
    Expect.same(stored.startedAt, Gym.STARTED_AT);
    Expect.same(stored.isFinished, false);
    Expect.same(stored.exercises.size(), 3);
    Expect.same(stored.exercises[0].restSeconds, 90);
    Expect.same(stored.exercises[1].hasTarget, false);
    Expect.same(stored.exercises[0].sets[0].isLogged, true);
    Expect.same(stored.exercises[0].sets[1].weight, 40.0f);
    Expect.same(stored.exercises[2].sets[0].timeSeconds, 45);
    return true;
}
