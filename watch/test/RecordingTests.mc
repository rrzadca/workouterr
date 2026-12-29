import Toybox.Lang;
import Toybox.Test;

function expectRecording(gym as Gym, starts as Number, saves as Number) as Void {
    Expect.same(gym.recorder.starts, starts);
    Expect.same(gym.recorder.saves, saves);
}

(:test) function recordingRunsFromTheStartAndIsSavedAtTheFinish(logger as Logger) as Boolean {
    var gym = new Gym();
    gym.training.open();
    gym.api.answer(200, { "status" => "IN_PROGRESS", "session" => Answers.session(["s1", "s2", "p1"]) } as Json);
    expectRecording(gym, 0, 0);
    gym.training.pressStart();
    gym.api.answer(200, Answers.session(["s1", "s2", "p1"]));
    expectRecording(gym, 1, 0);
    gym.training.pressStart();
    gym.training.pressStart();
    expectRecording(gym, 1, 1);
    gym.api.answer(200, Answers.finished([]));
    gym.training.close();
    expectRecording(gym, 1, 1);
    return true;
}

(:test) function leavingSavesTheRecordingOnce(logger as Logger) as Boolean {
    var gym = Gym.inSession(Answers.session([]));
    gym.training.close();
    gym.training.close();
    expectRecording(gym, 1, 1);
    gym.reopen();
    expectRecording(gym, 1, 0);
    return true;
}

(:test) function endOnTheIpadSavesTheRecording(logger as Logger) as Boolean {
    var discarded = Gym.inSession(Answers.session([]));
    discarded.reopen();
    discarded.api.answer(404, null);
    expectRecording(discarded, 1, 1);

    var finished = Gym.inSession(Answers.session([]));
    finished.reopen();
    finished.api.answer(200, Answers.finished([]));
    Expect.same(finished.training.screen(), SCREEN_FINISHED_ELSEWHERE);
    expectRecording(finished, 1, 1);
    return true;
}

(:test) function nothingIsRecordedWhileTheFinishWaits(logger as Logger) as Boolean {
    var gym = gymAskingToFinish();
    gym.training.pressStart();
    gym.reopen();
    expectRecording(gym, 0, 0);
    return true;
}
