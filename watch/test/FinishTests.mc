import Toybox.Lang;
import Toybox.Test;

function gymAskingToFinish() as Gym {
    var gym = Gym.inSession(Answers.session(["s1", "s2", "p1"]));
    gym.training.pressStart();
    return gym;
}

(:test) function finishGoesWithEveryUnsentSet(logger as Logger) as Boolean {
    var gym = gymAskingToFinish();
    gym.wait(3);
    gym.training.pressStart();
    Expect.same(gym.training.screen(), SCREEN_WAITING);
    Expect.same(gym.api.last().sets, "p2@60");
    Expect.same(gym.api.last().finishedAt, Gym.STARTED_AT + 63);
    gym.api.answer(200, Answers.finished(["s1", "s2", "p1", "p2"]));
    Expect.same(gym.training.screen(), SCREEN_SAVED);
    Expect.same(gym.store.values.size(), 0);
    return true;
}

(:test) function finishWaitsForTheConnection(logger as Logger) as Boolean {
    var gym = gymAskingToFinish();
    gym.training.pressStart();
    gym.api.answer(-104, null);
    Expect.same(gym.training.screen(), SCREEN_WAITING);
    gym.clock.seconds += 500;
    gym.reopen();
    Expect.same(gym.training.screen(), SCREEN_WAITING);
    Expect.same(gym.countRequests(), 1);
    Expect.same(gym.api.last().kind, "progress");
    Expect.same(gym.api.last().sets, "p2@60");
    Expect.same(gym.api.last().finishedAt, Gym.STARTED_AT + 60);
    return true;
}

(:test) function finishConfirmedDuringARequestFollowsIt(logger as Logger) as Boolean {
    var gym = gymAskingToFinish();
    gym.wait(10);
    var before = gym.countRequests();
    gym.training.pressStart();
    Expect.same(gym.countRequests(), before);
    gym.api.answer(200, Answers.session(["s1", "s2", "p1", "p2"]));
    Expect.same(gym.countRequests(), before + 1);
    Expect.same(gym.api.last().finishedAt, Gym.STARTED_AT + 70);
    Expect.same(gym.training.screen(), SCREEN_WAITING);
    return true;
}

(:test) function finishIsNeverBeforeTheStart(logger as Logger) as Boolean {
    var gym = gymAskingToFinish();
    gym.clock.seconds = Gym.STARTED_AT - 300;
    gym.training.pressStart();
    Expect.same(gym.api.last().finishedAt, Gym.STARTED_AT);
    return true;
}

(:test) function sessionFinishedOnTheIpad(logger as Logger) as Boolean {
    var gym = Gym.inSession(Answers.session([]));
    gym.training.pressStart();
    gym.wait(10);
    gym.training.pressStart();
    gym.api.answer(200, Answers.finished(["s1"]));
    Expect.same(gym.training.screen(), SCREEN_WAITING);
    Expect.same(gym.api.last().sets, "s2@70");
    Expect.same(gym.api.last().finishedAt, null);
    gym.api.answer(200, Answers.finished(["s1", "s2"]));
    Expect.same(gym.training.screen(), SCREEN_FINISHED_ELSEWHERE);
    Expect.same(gym.store.values.size(), 0);
    return true;
}

(:test) function nextSessionCanStartAfterTheFinish(logger as Logger) as Boolean {
    var gym = gymAskingToFinish();
    gym.training.pressStart();
    gym.api.answer(200, Answers.finished(["s1", "s2", "p1", "p2"]));
    gym.training.pressStart();
    Expect.same(gym.api.last().kind, "status");
    return true;
}
