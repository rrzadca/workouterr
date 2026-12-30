import Toybox.Lang;
import Toybox.Test;

(:test) function firstSetNotLoggedIsNext(logger as Logger) as Boolean {
    var gym = Gym.inSession(Answers.session(["s1"]));
    Expect.same(gym.training.screen(), SCREEN_EXERCISE);
    Expect.same(gym.nextSetId(), "s2");
    Expect.same(gym.training.nextSetNumber(), 2);
    return true;
}

(:test) function exerciseWithoutTargetIsShownInItsTurn(logger as Logger) as Boolean {
    var gym = Gym.inSession(Answers.sessionWithCurl(["s1"]));
    gym.training.pressStart();
    Expect.same(gym.training.screen(), SCREEN_EXERCISE);
    Expect.same(gym.shownName(), "Curl");
    gym.training.showExercise(1);
    Expect.same(gym.nextSetId(), "p1");
    gym.training.pressStart();
    gym.training.pressStart();
    // Back to it once the others are done.
    Expect.same(gym.shownName(), "Curl");
    Expect.same(gym.training.screen(), SCREEN_EXERCISE);
    return true;
}

// The owner's first routine on the watch: the last exercise was never done before.
(:test) function lastExerciseWithoutTargetComesBeforeTheFinish(logger as Logger) as Boolean {
    var gym = Gym.inSession(Answers.sessionWithCurl(["s1", "p1", "p2"]));
    gym.training.pressStart();
    Expect.same(gym.shownName(), "Curl");
    Expect.same(gym.training.screen(), SCREEN_EXERCISE);
    Expect.same(gym.training.restSecondsLeft(), 90);
    return true;
}

// Its first set, logged on the iPad, gives it a target: the rest of it can be done on the watch.
(:test) function targetFromTheIpadIsPickedUp(logger as Logger) as Boolean {
    var gym = Gym.inSession(Answers.sessionWithCurl(["s1", "s2", "p1", "p2"]));
    Expect.same(gym.shownName(), "Curl");
    gym.wait(30);
    Expect.same(gym.api.last().kind, "progress");
    Expect.same(gym.api.last().sets, "");
    gym.api.answer(200, Answers.sessionOf([Answers.exercise("Curl", 60, true,
        [Answers.weightReps("c1", ["c1"]), Answers.weightReps("c2", [])] as Array<Json>)] as Array<Json>));
    Expect.same(gym.nextSetId(), "c2");
    return true;
}

(:test) function reopenedOnAnExerciseWithoutTarget(logger as Logger) as Boolean {
    var gym = Gym.inSession(Answers.sessionWithCurl([]));
    gym.training.showExercise(1);
    gym.reopen();
    Expect.same(gym.shownName(), "Curl");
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

// The owner's "Test B": three sets, then an exercise never done before. A START too many must not skip it.
(:test) function startNeverSkipsAnExerciseWithoutTarget(logger as Logger) as Boolean {
    var none = [] as Array<String>;
    var curls = [Answers.weightReps("a1", none), Answers.weightReps("a2", none), Answers.weightReps("a3", none)]
        as Array<Json>;
    var raises = [Answers.empty("b1"), Answers.empty("b2"), Answers.empty("b3")] as Array<Json>;
    var gym = Gym.inSession(Answers.sessionOf([Answers.exercise("Biceps curl", 60, true, curls),
        Answers.exercise("Calf raise", 60, false, raises)] as Array<Json>));
    for (var i = 0; i < 3; i++) {
        gym.training.pressStart();
        gym.wait(5);
    }
    Expect.same(gym.shownName(), "Calf raise");
    Expect.same(gym.training.screen(), SCREEN_EXERCISE);
    gym.training.pressStart();
    gym.training.pressStart();
    Expect.same(gym.training.screen(), SCREEN_EXERCISE);
    Expect.same(gym.shownName(), "Calf raise");
    Expect.same(gym.training.unsentCount(), 3);
    // Finishing without it is a choice, in the menu.
    gym.wait(10);
    Expect.same(gym.training.pressBack(), BACK_MENU);
    gym.training.askToFinish();
    Expect.same(gym.training.screen(), SCREEN_FINISH);
    return true;
}
