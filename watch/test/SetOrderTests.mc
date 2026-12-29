import Toybox.Lang;
import Toybox.Test;

(:test) function firstSetNotLoggedIsNext(logger as Logger) as Boolean {
    var gym = Gym.inSession(Answers.session(["s1"]));
    Expect.same(gym.training.screen(), SCREEN_EXERCISE);
    Expect.same(gym.nextSetId(), "s2");
    Expect.same(gym.training.nextSetNumber(), 2);
    return true;
}

(:test) function exerciseWithoutTargetIsPassedOver(logger as Logger) as Boolean {
    var gym = Gym.inSession(Answers.session(["s1"]));
    gym.training.pressStart();
    Expect.same(gym.shownName(), "Plank");
    Expect.same(gym.nextSetId(), "p1");
    return true;
}

(:test) function skippedExerciseComesBackInSessionOrder(logger as Logger) as Boolean {
    var gym = Gym.inSession(Answers.session([]));
    gym.training.showExercise(-1);
    Expect.same(gym.shownName(), "Plank");
    gym.training.pressStart();
    Expect.same(gym.nextSetId(), "p2");
    gym.training.pressStart();
    Expect.same(gym.nextSetId(), "s1");
    return true;
}

(:test) function noSetLeftAsksToFinish(logger as Logger) as Boolean {
    var gym = Gym.inSession(Answers.session(["s1", "s2", "p1"]));
    Expect.same(gym.nextSetId(), "p2");
    gym.training.pressStart();
    Expect.same(gym.training.screen(), SCREEN_FINISH);
    return true;
}

(:test) function startLogsNothingWithoutTarget(logger as Logger) as Boolean {
    var gym = Gym.inSession(Answers.session([]));
    gym.training.showExercise(1);
    Expect.same(gym.shownName(), "Curl");
    Expect.same(gym.training.nextSet(), null);
    gym.training.pressStart();
    Expect.same(gym.training.unsentCount(), 0);
    Expect.same(gym.shownName(), "Curl");
    return true;
}

// The iPad may have emptied it: the API would log nothing.
(:test) function setWithoutValuesIsPassedOver(logger as Logger) as Boolean {
    var empty = { "id" => "s1", "weight" => null, "reps" => null, "timeSeconds" => null, "isLogged" => false } as Json;
    var gym = Gym.inSession(Answers.sessionOf([
        Answers.exercise("Squat", 90, true, [empty, Answers.weightReps("s2", [])] as Array<Json>)] as Array<Json>));
    Expect.same(gym.nextSetId(), "s2");
    return true;
}

(:test) function sessionWithoutAnyTargetDoesNotAskToFinish(logger as Logger) as Boolean {
    var gym = Gym.inSession(Answers.sessionOf([
        Answers.exercise("Curl", 60, false, [Answers.weightReps("c1", [])] as Array<Json>)] as Array<Json>));
    Expect.same(gym.training.screen(), SCREEN_EXERCISE);
    Expect.same(gym.shownName(), "Curl");
    return true;
}

(:test) function menuAsksToFinishAndBackReturns(logger as Logger) as Boolean {
    var gym = Gym.inSession(Answers.session([]));
    Expect.same(gym.training.pressBack(), BACK_MENU);
    gym.training.askToFinish();
    Expect.same(gym.training.screen(), SCREEN_FINISH);
    Expect.same(gym.training.pressBack(), BACK_HANDLED);
    Expect.same(gym.training.screen(), SCREEN_EXERCISE);
    return true;
}

(:test) function startOnDoneExerciseMovesOn(logger as Logger) as Boolean {
    var gym = Gym.inSession(Answers.session(["s1", "s2"]));
    gym.training.showExercise(1);
    Expect.same(gym.shownName(), "Squat");
    gym.training.pressStart();
    Expect.same(gym.nextSetId(), "p1");
    Expect.same(gym.training.unsentCount(), 0);
    return true;
}
