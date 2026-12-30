import Toybox.Application;
import Toybox.Lang;
import Toybox.Test;

class StandInClock {
    var seconds as Number = Gym.STARTED_AT + 60;
    function initialize() {}
    function now() as Number { return seconds; }
}

// Outlives the app, as the watch's own storage does. A value is copied, so one changed after it was written isn't.
class StandInStore {
    var values as Dictionary<String, Application.PropertyValueType> = {} as Dictionary<String, Application.PropertyValueType>;
    function initialize() {}
    function read(key as String) as Application.PropertyValueType { return copyOf(values[key]); }
    function write(key as String, value as Application.PropertyValueType) as Void { values[key] = copyOf(value); }
    function remove(key as String) as Void { values.remove(key); }

    private function copyOf(value as Application.PropertyValueType) as Application.PropertyValueType {
        if (value instanceof Array) {
            var items = [] as StoredList;
            for (var i = 0; i < value.size(); i++) {
                items.add(copyOf(value[i] as Application.PropertyValueType));
            }
            return items;
        }
        return value;
    }
}

class StandInRecorder {
    var starts as Number = 0;
    var saves as Number = 0;
    function initialize() {}
    function start() as Void { starts++; }
    function save() as Void { saves++; }
}

class StandInVibration {
    var sets as Number = 0;
    var rests as Number = 0;
    function initialize() {}
    function setLogged() as Void { sets++; }
    function restOver() as Void { rests++; }
}

class SentRequest {
    // "status", "start" or "progress".
    var kind as String;
    var callback as ApiCallback;
    var sessionId as String = "";
    // "set ID@time logged", in the order sent.
    var sets as String = "";
    var finishedAt as Number?;
    // What the watch had stored when the request was made.
    var storedUnsent as Number = 0;

    function initialize(kind as String, callback as ApiCallback) {
        self.kind = kind;
        self.callback = callback;
    }
}

class StandInApi {
    var requests as Array<SentRequest> = [] as Array<SentRequest>;
    private var _store as StandInStore;

    function initialize(store as StandInStore) { _store = store; }

    function askStatus(callback as ApiCallback) as Void { requests.add(new SentRequest("status", callback)); }
    function startSession(callback as ApiCallback) as Void { requests.add(new SentRequest("start", callback)); }

    function sendProgress(sessionId as String, sets as Array<DoneSet>, finishedAt as Number?, callback as ApiCallback)
            as Void {
        var request = new SentRequest("progress", callback);
        request.sessionId = sessionId;
        for (var i = 0; i < sets.size(); i++) {
            request.sets += (i == 0 ? "" : " ") + sets[i].id + "@" + (sets[i].loggedAt - Gym.STARTED_AT);
        }
        request.finishedAt = finishedAt;
        var progress = _store.read("progress") as StoredList?;
        request.storedUnsent = progress == null ? 0 : (progress[0] as StoredList).size();
        requests.add(request);
    }

    function last() as SentRequest { return requests[requests.size() - 1]; }

    function answer(code as Number, data as Json?) as Void { last().callback.invoke(code, data); }
}

// The owner with the watch: the app, and everything around it a test moves by hand.
class Gym {
    // 2026-12-29T10:00:00Z.
    static const STARTED_AT = 1798538400;

    var clock as StandInClock = new StandInClock();
    var store as StandInStore = new StandInStore();
    var api as StandInApi;
    var recorder as StandInRecorder = new StandInRecorder();
    var vibration as StandInVibration = new StandInVibration();
    var training as Training;

    function initialize() {
        api = new StandInApi(store);
        training = new Training(clock, store, api, recorder, vibration);
    }

    // In a session, just started on the watch.
    static function inSession(session as Json) as Gym {
        var gym = new Gym();
        gym.training.open();
        gym.api.answer(200, { "status" => "IN_PROGRESS", "session" => session } as Json);
        gym.training.pressStart();
        gym.api.answer(200, session);
        return gym;
    }

    // The app closed by the watch, with no warning, and opened again.
    function reopen() as Void {
        api = new StandInApi(store);
        recorder = new StandInRecorder();
        vibration = new StandInVibration();
        training = new Training(clock, store, api, recorder, vibration);
        training.open();
    }

    function wait(seconds as Number) as Void {
        for (var i = 0; i < seconds; i++) {
            clock.seconds++;
            training.tick();
        }
    }

    function shownName() as String {
        var exercise = training.shownExercise();
        return exercise == null ? "" : exercise.name;
    }

    function nextSetId() as String {
        var set = training.nextSet();
        return set == null ? "" : set.id;
    }

    function countRequests() as Number { return api.requests.size(); }
}

// Sessions as the API answers them.
module Answers {
    // Squat: s1, s2 (rest 90). Plank: p1, p2 (rest 0). `logged` holds the IDs of the sets done.
    function session(logged as Array<String>) as Json {
        return sessionOf([
            exercise("Squat", 90, true, [weightReps("s1", logged), weightReps("s2", logged)] as Array<Json>),
            exercise("Plank", 0, true, [time("p1", logged), time("p2", logged)] as Array<Json>)
        ] as Array<Json>);
    }

    // With Curl between the two: never done before, so without a target.
    function sessionWithCurl(logged as Array<String>) as Json {
        return sessionOf([
            exercise("Squat", 90, true, [weightReps("s1", logged), weightReps("s2", logged)] as Array<Json>),
            exercise("Curl", 60, false, [{ "id" => "c1", "weight" => null, "reps" => null, "timeSeconds" => null,
                "isLogged" => false } as Json] as Array<Json>),
            exercise("Plank", 0, true, [time("p1", logged), time("p2", logged)] as Array<Json>)
        ] as Array<Json>);
    }

    function sessionOf(exercises as Array<Json>) as Json {
        return { "id" => "session-1", "routineName" => "Full body", "startedAt" => "2026-12-29T10:00:00+00:00",
            "finishedAt" => null, "exercises" => exercises } as Json;
    }

    function finished(logged as Array<String>) as Json {
        var answer = session(logged);
        answer["finishedAt"] = "2026-12-29T11:00:00+00:00";
        return answer;
    }

    function exercise(name as String, rest as Number, hasTarget as Boolean, sets as Array<Json>) as Json {
        return { "name" => name, "restSeconds" => rest, "hasTarget" => hasTarget, "sets" => sets } as Json;
    }

    // A set of an exercise never done before.
    function empty(id as String) as Json {
        return { "id" => id, "weight" => null, "reps" => null, "timeSeconds" => null, "isLogged" => false } as Json;
    }

    function weightReps(id as String, logged as Array<String>) as Json {
        return { "id" => id, "weight" => 40, "reps" => 10, "timeSeconds" => null, "isLogged" => logged.indexOf(id) >= 0 }
            as Json;
    }

    function time(id as String, logged as Array<String>) as Json {
        return { "id" => id, "weight" => null, "reps" => null, "timeSeconds" => 45, "isLogged" => logged.indexOf(id) >= 0 }
            as Json;
    }
}

// Test.assertEqual says only that two values differ; these say which.
module Expect {
    function same(actual as Object?, expected as Object?) as Void {
        var isSame = actual == null ? expected == null : actual.equals(expected);
        Test.assertMessage(isSame, "expected " + expected + ", got " + actual);
    }
}
