import Toybox.Lang;
import Toybox.Test;

(:test) function backTakesTheSetBackWithinTenSeconds(logger as Logger) as Boolean {
    var gym = Gym.inSession(Answers.session(["s1"]));
    var before = gym.countRequests();
    gym.training.pressStart();
    gym.wait(9);
    Expect.same(gym.training.pressBack(), BACK_HANDLED);
    Expect.same(gym.nextSetId(), "s2");
    Expect.same(gym.training.restSecondsLeft(), null);
    Expect.same(gym.training.unsentCount(), 0);
    gym.wait(60);
    Expect.same(gym.countRequests(), before);
    Expect.same(gym.vibration.rests, 0);
    gym.reopen();
    Expect.same(gym.training.unsentCount(), 0);
    return true;
}

(:test) function backOpensTheMenuAfterTenSeconds(logger as Logger) as Boolean {
    var gym = Gym.inSession(Answers.session([]));
    gym.training.pressStart();
    gym.wait(10);
    Expect.same(gym.training.pressBack(), BACK_MENU);
    Expect.same(gym.training.unsentCount(), 1);
    return true;
}

(:test) function onlyTheLatestSetIsTakenBack(logger as Logger) as Boolean {
    var gym = Gym.inSession(Answers.session([]));
    gym.training.pressStart();
    gym.wait(2);
    gym.training.pressStart();
    Expect.same(gym.training.pressBack(), BACK_HANDLED);
    Expect.same(gym.nextSetId(), "s2");
    Expect.same(gym.training.pressBack(), BACK_MENU);
    Expect.same(gym.training.unsentCount(), 1);
    return true;
}

(:test) function lastSetIsTakenBackFromTheFinishQuestion(logger as Logger) as Boolean {
    var gym = gymAskingToFinish();
    Expect.same(gym.training.pressBack(), BACK_HANDLED);
    Expect.same(gym.training.screen(), SCREEN_EXERCISE);
    Expect.same(gym.nextSetId(), "p2");
    return true;
}

(:test) function finishQuestionOpensTheMenuAfterTenSeconds(logger as Logger) as Boolean {
    var gym = gymAskingToFinish();
    gym.wait(10);
    Expect.same(gym.training.pressBack(), BACK_MENU);
    return true;
}

(:test) function reopeningEndsTheTenSeconds(logger as Logger) as Boolean {
    var gym = Gym.inSession(Answers.session([]));
    gym.training.pressStart();
    gym.reopen();
    Expect.same(gym.training.pressBack(), BACK_MENU);
    return true;
}
