import Toybox.Lang;
import Toybox.Test;

(:test) function restCountsFromItsStoredEnd(logger as Logger) as Boolean {
    var gym = Gym.inSession(Answers.session([]));
    gym.training.pressStart();
    Expect.same(gym.vibration.sets, 1);
    Expect.same(gym.training.restSecondsLeft(), 90);
    // The timer didn't tick for a while: the clock decides.
    gym.clock.seconds += 80;
    gym.training.tick();
    Expect.same(gym.training.restSecondsLeft(), 10);
    Expect.same(gym.vibration.rests, 0);
    gym.wait(10);
    Expect.same(gym.training.restSecondsLeft(), null);
    Expect.same(gym.vibration.rests, 1);
    gym.wait(5);
    Expect.same(gym.vibration.rests, 1);
    Expect.same(gym.nextSetId(), "s2");
    return true;
}

(:test) function restOfTheExerciseJustDone(logger as Logger) as Boolean {
    var gym = Gym.inSession(Answers.session(["s1"]));
    gym.training.pressStart();
    Expect.same(gym.shownName(), "Plank");
    Expect.same(gym.training.restSecondsLeft(), 90);
    return true;
}

(:test) function startDuringRestStartsTheNextRest(logger as Logger) as Boolean {
    var gym = Gym.inSession(Answers.session([]));
    gym.training.pressStart();
    gym.wait(30);
    gym.training.pressStart();
    Expect.same(gym.training.restSecondsLeft(), 90);
    Expect.same(gym.training.unsentCount(), 2);
    return true;
}

(:test) function noRestWithoutRestTimeOrAfterTheLastSet(logger as Logger) as Boolean {
    var gym = Gym.inSession(Answers.session(["s1", "s2"]));
    gym.training.pressStart();
    Expect.same(gym.training.restSecondsLeft(), null);

    var last = Gym.inSession(Answers.session(["s1", "p1", "p2"]));
    last.training.pressStart();
    Expect.same(last.training.restSecondsLeft(), null);
    Expect.same(last.training.screen(), SCREEN_FINISH);
    return true;
}

(:test) function restGoesOnWhileAnotherExerciseIsShown(logger as Logger) as Boolean {
    var gym = Gym.inSession(Answers.session([]));
    gym.training.pressStart();
    gym.training.showExercise(-1);
    gym.wait(5);
    Expect.same(gym.shownName(), "Plank");
    Expect.same(gym.training.restSecondsLeft(), 85);
    return true;
}

(:test) function reopenedDuringRest(logger as Logger) as Boolean {
    var gym = Gym.inSession(Answers.session([]));
    gym.training.pressStart();
    gym.clock.seconds += 40;
    gym.reopen();
    Expect.same(gym.training.restSecondsLeft(), 50);
    Expect.same(gym.nextSetId(), "s2");
    return true;
}

(:test) function reopenedAfterRest(logger as Logger) as Boolean {
    var gym = Gym.inSession(Answers.session([]));
    gym.training.pressStart();
    gym.clock.seconds += 200;
    gym.reopen();
    gym.wait(1);
    Expect.same(gym.training.restSecondsLeft(), null);
    Expect.same(gym.vibration.rests, 0);
    return true;
}
