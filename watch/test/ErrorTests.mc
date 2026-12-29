import Toybox.Lang;
import Toybox.Test;

(:test) function discardedSessionIsDropped(logger as Logger) as Boolean {
    var gym = Gym.inSession(Answers.session([]));
    gym.training.pressStart();
    gym.wait(10);
    gym.api.answer(404, null);
    Expect.same(gym.training.screen(), SCREEN_DISCARDED);
    Expect.same(gym.store.values.size(), 0);
    return true;
}

(:test) function otherErrorsKeepTheSession(logger as Logger) as Boolean {
    var codes = [401, 400, 409, 500, 502, -104, -300, 0] as Array<Number>;
    for (var i = 0; i < codes.size(); i++) {
        var gym = Gym.inSession(Answers.session([]));
        gym.training.pressStart();
        gym.wait(10);
        gym.api.answer(codes[i], null);
        Expect.same(gym.training.screen(), SCREEN_EXERCISE);
        Expect.same(gym.training.unsentCount(), 1);
        Expect.same(gym.training.isTokenRefused, codes[i] == 401);
        gym.reopen();
        Expect.same(gym.training.unsentCount(), 1);
    }
    return true;
}

// A 200 that isn't the API's answer, such as an empty one.
(:test) function unreadableAnswerKeepsTheSets(logger as Logger) as Boolean {
    var gym = Gym.inSession(Answers.session([]));
    gym.training.pressStart();
    gym.wait(10);
    gym.api.answer(200, null);
    Expect.same(gym.training.unsentCount(), 1);
    return true;
}

(:test) function openingShowsWhatIsUp(logger as Logger) as Boolean {
    var gym = new Gym();
    gym.training.open();
    Expect.same(gym.training.screen(), SCREEN_LOADING);
    gym.api.answer(200, { "status" => "UPCOMING", "session" => null, "upcoming" => { "routineName" => "Full body",
        "exercises" => [{ "name" => "Squat", "sets" => 3 } as Json, { "name" => "Curl", "sets" => 2 } as Json]
        as Array<Json> } as Json } as Json);
    Expect.same(gym.training.screen(), SCREEN_UPCOMING);
    Expect.same(gym.training.routineName, "Full body");
    Expect.same(gym.training.exerciseCount, 2);
    gym.training.pressStart();
    Expect.same(gym.api.last().kind, "start");
    gym.api.answer(200, Answers.session([]));
    Expect.same(gym.training.screen(), SCREEN_EXERCISE);
    return true;
}

(:test) function openingWithoutAnAnswerCanBeTriedAgain(logger as Logger) as Boolean {
    var codes = [-104, 401, 500] as Array<Number>;
    var screens = [SCREEN_NO_CONNECTION, SCREEN_TOKEN_REFUSED, SCREEN_ERROR] as Array<Screen>;
    for (var i = 0; i < codes.size(); i++) {
        var gym = new Gym();
        gym.training.open();
        gym.api.answer(codes[i], null);
        Expect.same(gym.training.screen(), screens[i]);
        gym.training.pressStart();
        Expect.same(gym.countRequests(), 2);
        Expect.same(gym.api.last().kind, "status");
        gym.api.answer(200, { "status" => "NO_ACTIVE_PLAN" } as Json);
        Expect.same(gym.training.screen(), SCREEN_NO_PLAN);
    }
    return true;
}

(:test) function sessionTooLargeForTheWatchIsNotOpened(logger as Logger) as Boolean {
    var exercises = [] as Array<Json>;
    for (var i = 0; i < 21; i++) {
        exercises.add({ "name" => "Squat", "sets" => 20 } as Json);
    }
    var gym = new Gym();
    gym.training.open();
    gym.api.answer(200, { "status" => "UPCOMING",
        "upcoming" => { "routineName" => "Full body", "exercises" => exercises } as Json } as Json);
    Expect.same(gym.training.screen(), SCREEN_TOO_LARGE);
    return true;
}
