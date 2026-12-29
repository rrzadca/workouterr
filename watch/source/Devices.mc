import Toybox.Application;
import Toybox.Lang;

// What Training needs from the watch. The app gives it the real ones, the tests their stand-ins.

typedef Clock as interface {
    // Seconds since 1970, in UTC.
    function now() as Number;
};

typedef Store as interface {
    function read(key as String) as Application.PropertyValueType;
    function write(key as String, value as Application.PropertyValueType) as Void;
    function remove(key as String) as Void;
};

typedef Recorder as interface {
    function start() as Void;
    function save() as Void;
};

typedef Vibration as interface {
    function setLogged() as Void;
    function restOver() as Void;
};

// The code is the HTTP status, or one of Garmin's below 0 when no answer came.
typedef ApiCallback as Method(code as Number, data as Json?) as Void;

typedef Api as interface {
    function askStatus(callback as ApiCallback) as Void;
    function startSession(callback as ApiCallback) as Void;
    function sendProgress(sessionId as String, sets as Array<DoneSet>, finishedAt as Number?, callback as ApiCallback)
        as Void;
};

class DoneSet {
    var id as String;
    var loggedAt as Number;

    function initialize(id as String, loggedAt as Number) {
        self.id = id;
        self.loggedAt = loggedAt;
    }
}
