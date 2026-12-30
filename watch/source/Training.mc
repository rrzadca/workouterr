import Toybox.Application;
import Toybox.Lang;

enum Screen {
    // Before a session: what the API said is up, or why it didn't.
    SCREEN_LOADING,
    SCREEN_UPCOMING,
    SCREEN_IN_PROGRESS,
    SCREEN_NO_PLAN,
    SCREEN_NO_CONNECTION,
    SCREEN_TOKEN_REFUSED,
    SCREEN_ERROR,
    SCREEN_TOO_LARGE,
    // In one.
    SCREEN_EXERCISE,
    SCREEN_FINISH,
    SCREEN_WAITING,
    // After it.
    SCREEN_SAVED,
    SCREEN_FINISHED_ELSEWHERE,
    SCREEN_DISCARDED
}

// What the app does after BACK.
enum BackResult { BACK_HANDLED, BACK_MENU, BACK_EXIT }

// Every rule of the watch app: the order of the sets, the rest, taking a set back, what is stored and when it is sent. The
// views draw what it says and pass it the buttons. Everything outside comes in as an interface (Devices.mc).
//
// Two values are stored. "session" is the API's last answer. "progress" is what was done here since: the unsent sets, the
// rest's end, the finish time and the exercise shown. Each change writes one of them once, as the watch can close the app at
// any moment.
class Training {
    // How long BACK takes a set back. Until then it isn't sent, as the API has no way to take one back.
    static const UNDO_SECONDS = 10;
    static const RETRY_SECONDS = 30;

    private static const SESSION_KEY = "session";
    private static const PROGRESS_KEY = "progress";

    // What is up, on SCREEN_UPCOMING and SCREEN_IN_PROGRESS.
    var routineName as String = "";
    var exerciseCount as Number = 0;
    // The API refused the token during a session. The sets are kept.
    var isTokenRefused as Boolean = false;

    private var _clock as Clock;
    private var _store as Store;
    private var _api as Api;
    private var _recorder as Recorder;
    private var _vibration as Vibration;

    // The screen without a session.
    private var _idleScreen as Screen = SCREEN_LOADING;
    private var _session as WorkoutSession?;
    private var _shownIndex as Number = 0;
    private var _isAskingToFinish as Boolean = false;
    // The exercises without a target that START moved past, by their first set. Not stored: opened again, the app shows them
    // once more.
    private var _passed as Array<String> = [] as Array<String>;
    private var _isRecording as Boolean = false;

    private var _unsent as Array<DoneSet> = [] as Array<DoneSet>;
    private var _restEndsAt as Number?;
    private var _finishedAt as Number?;

    // The latest set, while BACK can take it back. Not stored: opening the app again ends its 10 seconds.
    private var _heldSetId as String?;
    private var _heldUntil as Number = 0;

    private var _isRequestOut as Boolean = false;
    private var _lastTriedAt as Number = 0;
    // The stored session may have changed since: true from the opening until the API answers.
    private var _needsRefresh as Boolean = false;
    // What the request that is out holds.
    private var _sentSets as Array<DoneSet> = [] as Array<DoneSet>;
    private var _sentFinish as Boolean = false;

    function initialize(clock as Clock, store as Store, api as Api, recorder as Recorder, vibration as Vibration) {
        _clock = clock;
        _store = store;
        _api = api;
        _recorder = recorder;
        _vibration = vibration;
    }

    // What the screens show.

    function screen() as Screen {
        var session = _session;
        if (session == null) {
            return _idleScreen;
        }
        if (_finishedAt != null || session.isFinished) {
            return SCREEN_WAITING;
        }
        return _isAskingToFinish ? SCREEN_FINISH : SCREEN_EXERCISE;
    }

    function shownExercise() as WorkoutExercise? {
        var session = _session;
        return session == null || _shownIndex >= session.exercises.size() ? null : session.exercises[_shownIndex];
    }

    // The set START logs; null when the exercise has none left, or no target.
    function nextSet() as WorkoutSet? {
        var exercise = shownExercise();
        return exercise == null ? null : nextSetOf(exercise);
    }

    function nextSetNumber() as Number {
        var exercise = shownExercise();
        var set = nextSet();
        return exercise == null || set == null ? 0 : exercise.sets.indexOf(set) + 1;
    }

    function restSecondsLeft() as Number? {
        var restEndsAt = _restEndsAt;
        return restEndsAt == null || restEndsAt <= _clock.now() ? null : restEndsAt - _clock.now();
    }

    function unsentCount() as Number {
        return _unsent.size();
    }

    // Opening and closing.

    function open() as Void {
        var stored = _store.read(SESSION_KEY) as StoredList?;
        if (stored == null) {
            ask();
            return;
        }
        _session = WorkoutSession.fromStored(stored);
        readProgress();
        if (screen() != SCREEN_WAITING) {
            startRecording();
        }
        _needsRefresh = true;
        send();
    }

    // Leaving, or closed by the watch. The session stays stored.
    function close() as Void {
        saveRecording();
    }

    // Once a second.
    function tick() as Void {
        if (_session == null) {
            return;
        }
        var now = _clock.now();
        var restEndsAt = _restEndsAt;
        if (restEndsAt != null && restEndsAt <= now) {
            _restEndsAt = null;
            writeProgress();
            _vibration.restOver();
        }
        if (_heldSetId != null && _heldUntil <= now) {
            _heldSetId = null;
            send();
        } else if (now - _lastTriedAt >= RETRY_SECONDS) {
            send();
        }
    }

    // The buttons.

    function pressStart() as Void {
        switch (screen()) {
            case SCREEN_UPCOMING:
            case SCREEN_IN_PROGRESS:
                start();
                break;
            case SCREEN_EXERCISE:
                logNextSet();
                break;
            case SCREEN_FINISH:
                confirmFinish();
                break;
            case SCREEN_WAITING:
                send();
                break;
            default:
                ask();
                break;
        }
    }

    function pressBack() as BackResult {
        var current = screen();
        if (current != SCREEN_EXERCISE && current != SCREEN_FINISH) {
            return BACK_EXIT;
        }
        if (_heldSetId != null) {
            takeBack();
            return BACK_HANDLED;
        }
        // Asked for in the menu, with sets still to do: back to them.
        if (current == SCREEN_FINISH && firstExerciseToDo() != null) {
            _isAskingToFinish = false;
            return BACK_HANDLED;
        }
        return BACK_MENU;
    }

    // The next exercise (1) or the previous one (-1), around the ends.
    function showExercise(step as Number) as Void {
        var session = _session;
        var current = screen();
        if (session == null || (current != SCREEN_EXERCISE && current != SCREEN_FINISH)) {
            return;
        }
        var count = session.exercises.size();
        if (count == 0) {
            return;
        }
        // From the finish question, the exercise it hides comes first.
        if (current == SCREEN_FINISH) {
            _isAskingToFinish = false;
        } else {
            _shownIndex = (_shownIndex + step + count) % count;
        }
        writeProgress();
    }

    // From the menu.
    function askToFinish() as Void {
        if (screen() == SCREEN_EXERCISE) {
            _isAskingToFinish = true;
        }
    }

    // Before a session.

    private function ask() as Void {
        if (_isRequestOut) {
            return;
        }
        _idleScreen = SCREEN_LOADING;
        _isRequestOut = true;
        _api.askStatus(method(:onStatus));
    }

    function onStatus(code as Number, data as Json?) as Void {
        _isRequestOut = false;
        if (code != 200 || data == null) {
            _idleScreen = screenOfError(code);
            return;
        }
        var session = data["session"] as Json?;
        var upcoming = data["upcoming"] as Json?;
        if (session != null) {
            showWhatIsUp(SCREEN_IN_PROGRESS, session);
        } else if (upcoming != null) {
            showWhatIsUp(SCREEN_UPCOMING, upcoming);
        } else {
            _idleScreen = SCREEN_NO_PLAN;
        }
    }

    private function showWhatIsUp(screenOfIt as Screen, routine as Json) as Void {
        var exercises = routine["exercises"] as Array<Json>;
        var sets = 0;
        for (var i = 0; i < exercises.size(); i++) {
            // A number for an upcoming routine, a list for a session.
            var setsOfExercise = exercises[i]["sets"];
            sets += setsOfExercise instanceof Array ? setsOfExercise.size() : setsOfExercise as Number;
        }
        routineName = routine["routineName"] as String;
        exerciseCount = exercises.size();
        _idleScreen = sets > WorkoutSession.MAX_SETS ? SCREEN_TOO_LARGE : screenOfIt;
    }

    // The API starts the upcoming session, or answers with the one in progress.
    private function start() as Void {
        if (_isRequestOut) {
            return;
        }
        _idleScreen = SCREEN_LOADING;
        _isRequestOut = true;
        _api.startSession(method(:onStarted));
    }

    function onStarted(code as Number, data as Json?) as Void {
        _isRequestOut = false;
        if (code == 409) {
            // The plan was made inactive meanwhile.
            ask();
            return;
        }
        if (code != 200 || data == null) {
            _idleScreen = screenOfError(code);
            return;
        }
        var session = WorkoutSession.fromJson(data);
        if (session.countSets() > WorkoutSession.MAX_SETS) {
            _idleScreen = SCREEN_TOO_LARGE;
            return;
        }
        forgetProgress();
        _store.remove(PROGRESS_KEY);
        _session = session;
        writeSession(session);
        isTokenRefused = false;
        goOn();
        startRecording();
    }

    private function screenOfError(code as Number) as Screen {
        if (code == 401) {
            return SCREEN_TOKEN_REFUSED;
        }
        return code <= 0 ? SCREEN_NO_CONNECTION : SCREEN_ERROR;
    }

    // The sets.

    private function logNextSet() as Void {
        var exercise = shownExercise();
        if (exercise == null) {
            return;
        }
        if (!exercise.hasTarget) {
            // Nothing to log here, only on the iPad: on to the next one.
            if (exercise.sets.size() > 0) {
                _passed.add(exercise.sets[0].id);
            }
            goOn();
            writeProgress();
            return;
        }
        var set = nextSetOf(exercise);
        if (set == null) {
            goOn();
            return;
        }
        var now = _clock.now();
        _unsent.add(new DoneSet(set.id, now));
        _heldSetId = set.id;
        _heldUntil = now + UNDO_SECONDS;
        var isLast = firstExerciseToDo() == null;
        _restEndsAt = isLast || exercise.restSeconds == 0 ? null : now + exercise.restSeconds;
        if (nextSetOf(exercise) == null) {
            goOn();
        }
        writeProgress();
        _vibration.setLogged();
        sendIfAnySet();
    }

    private function takeBack() as Void {
        var session = _session;
        var heldSetId = _heldSetId;
        if (session == null || heldSetId == null) {
            return;
        }
        // The latest set is the last in the list.
        _unsent = _unsent.slice(0, -1);
        _heldSetId = null;
        _restEndsAt = null;
        _isAskingToFinish = false;
        _shownIndex = indexOfExerciseWith(session, heldSetId);
        writeProgress();
    }

    // Shows the first exercise to do, in the session's order; with none left, asks to finish. A session where
    // nothing can be logged on the watch and nothing is done has nothing to finish.
    private function goOn() as Void {
        var toDo = firstExerciseToDo();
        if (toDo != null) {
            _shownIndex = toDo;
            _isAskingToFinish = false;
        } else {
            _isAskingToFinish = isAnySetDone();
        }
    }

    private function firstExerciseToDo() as Number? {
        var session = _session;
        if (session != null) {
            for (var i = 0; i < session.exercises.size(); i++) {
                if (isToDo(session.exercises[i])) {
                    return i;
                }
            }
        }
        return null;
    }

    // It has a set to log, here or, without a target, on the iPad: that one is shown in its turn too, until START moves on.
    private function isToDo(exercise as WorkoutExercise) as Boolean {
        if (exercise.hasTarget) {
            return nextSetOf(exercise) != null;
        }
        if (exercise.sets.size() == 0 || _passed.indexOf(exercise.sets[0].id) >= 0) {
            return false;
        }
        for (var i = 0; i < exercise.sets.size(); i++) {
            if (!isDone(exercise.sets[i])) {
                return true;
            }
        }
        return false;
    }

    private function isShownToDo() as Boolean {
        var exercise = shownExercise();
        return exercise != null && isToDo(exercise);
    }

    // The iPad gives the shown exercise its target with the first set logged there, so the watch keeps asking.
    private function isWaitingForIpad() as Boolean {
        var exercise = shownExercise();
        return screen() == SCREEN_EXERCISE && exercise != null && !exercise.hasTarget;
    }

    private function nextSetOf(exercise as WorkoutExercise) as WorkoutSet? {
        if (!exercise.hasTarget) {
            return null;
        }
        for (var i = 0; i < exercise.sets.size(); i++) {
            var set = exercise.sets[i];
            if (set.hasValues() && !isDone(set)) {
                return set;
            }
        }
        return null;
    }

    private function isAnySetDone() as Boolean {
        var session = _session;
        if (session != null) {
            for (var i = 0; i < session.exercises.size(); i++) {
                var sets = session.exercises[i].sets;
                for (var j = 0; j < sets.size(); j++) {
                    if (isDone(sets[j])) {
                        return true;
                    }
                }
            }
        }
        return false;
    }

    private function isDone(set as WorkoutSet) as Boolean {
        return set.isLogged || containsSet(_unsent, set.id);
    }

    private function containsSet(sets as Array<DoneSet>, id as String) as Boolean {
        for (var i = 0; i < sets.size(); i++) {
            if (sets[i].id.equals(id)) {
                return true;
            }
        }
        return false;
    }

    // The first exercise when none has the set.
    private function indexOfExerciseWith(session as WorkoutSession, setId as String) as Number {
        for (var i = 0; i < session.exercises.size(); i++) {
            var sets = session.exercises[i].sets;
            for (var j = 0; j < sets.size(); j++) {
                if (sets[j].id.equals(setId)) {
                    return i;
                }
            }
        }
        return 0;
    }

    private function confirmFinish() as Void {
        var session = _session;
        if (session == null) {
            return;
        }
        // The watch's clock may be behind the server's, and a session can't finish before it starts.
        var now = _clock.now();
        _finishedAt = now < session.startedAt ? session.startedAt : now;
        _heldSetId = null;
        _restEndsAt = null;
        writeProgress();
        saveRecording();
        send();
    }

    // Sending. One request at a time, so the answers come in order.

    // Everything that waits: the sets that can't be taken back any more, in the order logged, and the finish. With neither, it
    // asks for the session as it is now: the API changes nothing.
    private function send() as Void {
        var session = _session;
        if (session == null || _isRequestOut) {
            return;
        }
        var sets = setsToSend();
        if (sets.size() == 0 && _finishedAt == null && !_needsRefresh && !session.isFinished
                && !isWaitingForIpad()) {
            return;
        }
        _sentSets = sets;
        _sentFinish = _finishedAt != null;
        _isRequestOut = true;
        _lastTriedAt = _clock.now();
        _api.sendProgress(session.id, sets, _finishedAt, method(:onProgress));
    }

    private function sendIfAnySet() as Void {
        if (setsToSend().size() > 0) {
            send();
        }
    }

    private function setsToSend() as Array<DoneSet> {
        return _heldSetId == null ? _unsent.slice(0, null) : _unsent.slice(0, -1);
    }

    function onProgress(code as Number, data as Json?) as Void {
        _isRequestOut = false;
        _lastTriedAt = _clock.now();
        isTokenRefused = code == 401;
        if (code == 404) {
            end(SCREEN_DISCARDED);
            return;
        }
        if (code != 200 || data == null) {
            return;
        }
        var session = WorkoutSession.fromJson(data);
        if (session.countSets() > WorkoutSession.MAX_SETS) {
            return;
        }
        _needsRefresh = false;
        applyAnswer(session);
    }

    private function applyAnswer(session as WorkoutSession) as Void {
        // Where the owner is, before the iPad's changes move things around.
        var shown = shownExercise();
        var wasToDo = isShownToDo();
        var wasAllDone = firstExerciseToDo() == null;

        var unsent = [] as Array<DoneSet>;
        for (var i = 0; i < _unsent.size(); i++) {
            if (!containsSet(_sentSets, _unsent[i].id)) {
                unsent.add(_unsent[i]);
            }
        }
        _unsent = unsent;
        if (session.isFinished && _unsent.size() == 0) {
            end(_finishedAt != null ? SCREEN_SAVED : SCREEN_FINISHED_ELSEWHERE);
            return;
        }

        _session = session;
        if (session.isFinished) {
            // Finished on the iPad: the sets done meanwhile are still sent.
            _heldSetId = null;
            _restEndsAt = null;
            saveRecording();
        } else {
            _shownIndex = shown == null || shown.sets.size() == 0 ? 0 : indexOfExerciseWith(session, shown.sets[0].id);
            if (_isAskingToFinish) {
                // The iPad may have added a set after the last one.
                if (wasAllDone) {
                    goOn();
                }
            } else if (wasToDo && !isShownToDo()) {
                // Its last set was logged on the iPad.
                goOn();
            }
        }
        // The session first: closed between the two, the sets are only sent again.
        writeSession(session);
        writeProgress();
        if (setsToSend().size() > 0 || (_finishedAt != null && !_sentFinish)) {
            send();
        }
    }

    private function end(screenAfter as Screen) as Void {
        saveRecording();
        // The session first: progress without one is ignored.
        _store.remove(SESSION_KEY);
        _store.remove(PROGRESS_KEY);
        _session = null;
        forgetProgress();
        _idleScreen = screenAfter;
    }

    // The recording.

    private function startRecording() as Void {
        if (!_isRecording) {
            _isRecording = true;
            _recorder.start();
        }
    }

    private function saveRecording() as Void {
        if (_isRecording) {
            _isRecording = false;
            _recorder.save();
        }
    }

    // The storage.

    private function writeSession(session as WorkoutSession) as Void {
        _store.write(SESSION_KEY, session.toStored() as Application.PropertyValueType);
    }

    private function writeProgress() as Void {
        var unsent = [] as Array<StoredList>;
        for (var i = 0; i < _unsent.size(); i++) {
            unsent.add([_unsent[i].id, _unsent[i].loggedAt] as StoredList);
        }
        // The exercise shown, by its first set: its place may change on the iPad.
        var shown = shownExercise();
        var shownSetId = shown == null || shown.sets.size() == 0 ? null : shown.sets[0].id;
        _store.write(PROGRESS_KEY, [unsent, _restEndsAt, _finishedAt, shownSetId] as StoredList);
    }

    private function readProgress() as Void {
        var session = _session;
        var stored = _store.read(PROGRESS_KEY) as StoredList?;
        if (session == null || stored == null) {
            goOn();
            return;
        }
        var unsent = stored[0] as Array<StoredList>;
        for (var i = 0; i < unsent.size(); i++) {
            _unsent.add(new DoneSet(unsent[i][0] as String, unsent[i][1] as Number));
        }
        // A rest that ended while the app was closed is over, with no vibration.
        var restEndsAt = stored[1] as Number?;
        _restEndsAt = restEndsAt != null && restEndsAt > _clock.now() ? restEndsAt : null;
        _finishedAt = stored[2] as Number?;
        var shownSetId = stored[3] as String?;
        _shownIndex = shownSetId == null ? 0 : indexOfExerciseWith(session, shownSetId);
        if (!isShownToDo()) {
            goOn();
        }
    }

    private function forgetProgress() as Void {
        _unsent = [] as Array<DoneSet>;
        _restEndsAt = null;
        _finishedAt = null;
        _heldSetId = null;
        _shownIndex = 0;
        _isAskingToFinish = false;
        _passed = [] as Array<String>;
    }
}
