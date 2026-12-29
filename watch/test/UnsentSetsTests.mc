import Toybox.Lang;
import Toybox.Test;

(:test) function setIsStoredBeforeAnyRequest(logger as Logger) as Boolean {
    var gym = Gym.inSession(Answers.session([]));
    var before = gym.countRequests();
    gym.training.pressStart();
    Expect.same(gym.countRequests(), before);
    Expect.same(((gym.store.read("progress") as StoredList)[0] as StoredList).size(), 1);
    gym.wait(10);
    Expect.same(gym.api.last().sets, "s1@60");
    Expect.same(gym.api.last().storedUnsent, 1);
    return true;
}

(:test) function heldSetIsSentAfterTenSeconds(logger as Logger) as Boolean {
    var gym = Gym.inSession(Answers.session([]));
    var before = gym.countRequests();
    gym.training.pressStart();
    gym.wait(9);
    Expect.same(gym.countRequests(), before);
    gym.wait(1);
    Expect.same(gym.countRequests(), before + 1);
    Expect.same(gym.api.last().sessionId, "session-1");
    return true;
}

(:test) function anotherSetReleasesTheHeldOne(logger as Logger) as Boolean {
    var gym = Gym.inSession(Answers.session([]));
    gym.training.pressStart();
    gym.wait(5);
    gym.training.pressStart();
    Expect.same(gym.api.last().sets, "s1@60");
    return true;
}

(:test) function failedSetsAreSentInOrderWithTheNextOnes(logger as Logger) as Boolean {
    var gym = Gym.inSession(Answers.session([]));
    gym.training.pressStart();
    gym.wait(10);
    gym.api.answer(-104, null);
    Expect.same(gym.training.unsentCount(), 1);
    gym.training.pressStart();
    Expect.same(gym.api.last().sets, "s1@60");
    gym.api.answer(500, null);
    gym.wait(10);
    Expect.same(gym.api.last().sets, "s1@60 s2@70");
    return true;
}

(:test) function failedSetsAreSentAgainEveryThirtySeconds(logger as Logger) as Boolean {
    var gym = Gym.inSession(Answers.session([]));
    gym.training.pressStart();
    gym.wait(10);
    var before = gym.countRequests();
    gym.api.answer(-104, null);
    gym.wait(29);
    Expect.same(gym.countRequests(), before);
    gym.wait(1);
    Expect.same(gym.countRequests(), before + 1);
    // One request at a time.
    gym.wait(60);
    Expect.same(gym.countRequests(), before + 1);
    gym.api.answer(200, Answers.session(["s1"]));
    gym.wait(60);
    Expect.same(gym.countRequests(), before + 1);
    Expect.same(gym.training.unsentCount(), 0);
    return true;
}

(:test) function onlySentSetsAreRemoved(logger as Logger) as Boolean {
    var gym = Gym.inSession(Answers.session([]));
    gym.training.pressStart();
    gym.wait(10);
    gym.training.pressStart();
    gym.api.answer(200, Answers.session(["s1"]));
    Expect.same(gym.training.unsentCount(), 1);
    Expect.same(gym.nextSetId(), "p1");
    gym.wait(10);
    Expect.same(gym.api.last().sets, "s2@70");
    return true;
}

(:test) function setReleasedDuringARequestIsSentAfterIt(logger as Logger) as Boolean {
    var gym = Gym.inSession(Answers.session([]));
    gym.training.pressStart();
    gym.wait(10);
    gym.training.pressStart();
    gym.wait(15);
    gym.api.answer(200, Answers.session(["s1"]));
    Expect.same(gym.api.last().sets, "s2@70");
    return true;
}

(:test) function reopenedAppSendsBeforeItAsks(logger as Logger) as Boolean {
    var gym = Gym.inSession(Answers.session([]));
    gym.training.pressStart();
    gym.reopen();
    Expect.same(gym.training.screen(), SCREEN_EXERCISE);
    Expect.same(gym.countRequests(), 1);
    Expect.same(gym.api.last().kind, "progress");
    Expect.same(gym.api.last().sets, "s1@60");
    return true;
}

(:test) function reopenedAppRefreshesUntilItSucceeds(logger as Logger) as Boolean {
    var gym = Gym.inSession(Answers.session([]));
    gym.reopen();
    Expect.same(gym.api.last().kind, "progress");
    Expect.same(gym.api.last().sets, "");
    gym.api.answer(-104, null);
    gym.wait(30);
    Expect.same(gym.countRequests(), 2);
    gym.api.answer(200, Answers.session(["s1"]));
    Expect.same(gym.nextSetId(), "s2");
    gym.wait(60);
    Expect.same(gym.countRequests(), 2);
    return true;
}

(:test) function changesFromTheIpadAreShown(logger as Logger) as Boolean {
    var gym = Gym.inSession(Answers.session([]));
    gym.training.pressStart();
    gym.wait(10);
    gym.training.pressStart();
    // On the iPad: another exercise first, and Plank at 60 s.
    var plank = { "id" => "p1", "weight" => null, "reps" => null, "timeSeconds" => 60, "isLogged" => false } as Json;
    gym.api.answer(200, Answers.sessionOf([
        Answers.exercise("Row", 60, true, [Answers.weightReps("r1", [])] as Array<Json>),
        Answers.exercise("Squat", 90, true,
            [Answers.weightReps("s1", ["s1"]), Answers.weightReps("s2", [])] as Array<Json>),
        Answers.exercise("Plank", 0, true, [plank] as Array<Json>)] as Array<Json>));
    // Still on the exercise that was on the screen, with s2 done though not sent.
    Expect.same(gym.shownName(), "Plank");
    Expect.same((gym.training.nextSet() as WorkoutSet).timeSeconds, 60);
    gym.training.showExercise(-1);
    Expect.same(gym.shownName(), "Squat");
    Expect.same(gym.training.nextSet(), null);
    return true;
}

(:test) function setAddedOnTheIpadReplacesTheFinishQuestion(logger as Logger) as Boolean {
    var gym = Gym.inSession(Answers.session(["s1", "p1", "p2"]));
    gym.training.pressStart();
    Expect.same(gym.training.screen(), SCREEN_FINISH);
    gym.wait(10);
    gym.api.answer(200, Answers.sessionOf([Answers.exercise("Squat", 90, true,
        [Answers.weightReps("s2", ["s2"]), Answers.weightReps("s3", [])] as Array<Json>)] as Array<Json>));
    Expect.same(gym.training.screen(), SCREEN_EXERCISE);
    Expect.same(gym.nextSetId(), "s3");
    return true;
}

(:test) function shownExerciseSurvivesReopening(logger as Logger) as Boolean {
    var gym = Gym.inSession(Answers.session([]));
    gym.training.showExercise(-1);
    gym.reopen();
    Expect.same(gym.shownName(), "Plank");
    return true;
}
