import Toybox.Activity;
import Toybox.ActivityRecording;
import Toybox.Application;
import Toybox.Attention;
import Toybox.Communications;
import Toybox.Lang;
import Toybox.Sensor;
import Toybox.Time;

// The real clock, storage, recorder, vibration and API behind the interfaces of Devices.mc.

class WatchClock {
    function initialize() {}

    function now() as Number {
        return Time.now().value();
    }
}

class WatchStore {
    function initialize() {}

    function read(key as String) as Application.PropertyValueType {
        return Application.Storage.getValue(key) as Application.PropertyValueType;
    }

    function write(key as String, value as Application.PropertyValueType) as Void {
        Application.Storage.setValue(key, value as Application.Storage.ValueType);
    }

    function remove(key as String) as Void {
        Application.Storage.deleteValue(key);
    }
}

// A Garmin strength activity with heart rate, named after the app. The API leaves the activity out of its import by this name
// and sport (RecordedGymTrainings.cs): change them there first.
class ActivityRecorder {
    private var _session as ActivityRecording.Session?;

    function initialize() {}

    function start() as Void {
        Sensor.setEnabledSensors([Sensor.SENSOR_HEARTRATE] as Array<Sensor.SensorType>);
        var session = ActivityRecording.createSession({
            :name => "Workouterr",
            :sport => Activity.SPORT_TRAINING,
            :subSport => Activity.SUB_SPORT_STRENGTH_TRAINING
        });
        session.start();
        _session = session;
    }

    function save() as Void {
        var session = _session;
        if (session != null) {
            session.stop();
            session.save();
            _session = null;
        }
        Sensor.setEnabledSensors([] as Array<Sensor.SensorType>);
    }
}

class WatchVibration {
    function initialize() {}

    function setLogged() as Void {
        Attention.vibrate([new Attention.VibeProfile(50, 150)] as Array<Attention.VibeProfile>);
    }

    function restOver() as Void {
        Attention.vibrate([
            new Attention.VibeProfile(100, 600),
            new Attention.VibeProfile(0, 200),
            new Attention.VibeProfile(100, 600),
            new Attention.VibeProfile(0, 200),
            new Attention.VibeProfile(100, 600)
        ] as Array<Attention.VibeProfile>);
    }
}

// The watch endpoints (contracts/openapi/workouterr.json). Every request goes through Garmin Connect on the phone.
class ApiClient {
    // Training has one request out at a time, so one callback is enough.
    private var _callback as ApiCallback?;

    function initialize() {}

    function askStatus(callback as ApiCallback) as Void {
        request("/api/watch/session", Communications.HTTP_REQUEST_METHOD_GET, null, callback);
    }

    function startSession(callback as ApiCallback) as Void {
        request("/api/watch/session", Communications.HTTP_REQUEST_METHOD_POST, {} as Dictionary<Object, Object>, callback);
    }

    function sendProgress(sessionId as String, sets as Array<DoneSet>, finishedAt as Number?, callback as ApiCallback)
            as Void {
        var doneSets = [] as Array<Dictionary<String, String>>;
        for (var i = 0; i < sets.size(); i++) {
            doneSets.add({ "id" => sets[i].id, "loggedAt" => IsoTime.format(sets[i].loggedAt) }
                as Dictionary<String, String>);
        }
        var body = { "sets" => doneSets } as Dictionary<Object, Object>;
        if (finishedAt != null) {
            body["finishedAt"] = IsoTime.format(finishedAt);
        }
        request("/api/watch/sessions/" + sessionId + "/progress", Communications.HTTP_REQUEST_METHOD_POST, body, callback);
    }

    private function request(path as String, httpMethod as Communications.HttpRequestMethod,
            body as Dictionary<Object, Object>?, callback as ApiCallback) as Void {
        _callback = callback;
        Communications.makeWebRequest(WatchConfig.API_ADDRESS + path, body, {
            :method => httpMethod,
            :headers => {
                "Authorization" => "Bearer " + WatchConfig.TOKEN,
                "Content-Type" => Communications.REQUEST_CONTENT_TYPE_JSON
            },
            :responseType => Communications.HTTP_RESPONSE_CONTENT_TYPE_JSON
        }, method(:onAnswer));
    }

    // An error's body may be anything: only a dictionary is passed on.
    function onAnswer(code as Number, data as Dictionary or String or Null) as Void {
        var callback = _callback;
        _callback = null;
        if (callback != null) {
            callback.invoke(code, data instanceof Dictionary ? data as Json : null);
        }
    }
}
