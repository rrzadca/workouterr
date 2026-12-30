import Toybox.Application;
import Toybox.Lang;

typedef Json as Dictionary<String, Object?>;
typedef StoredList as Array<Application.PropertyValueType>;

// The session as the API answered it. It is stored as lists without names, in the order of the fields: the watch keeps at
// most 32 KB in one value.
class WorkoutSession {
    // 500 sets still fit in the storage, 600 don't, and running out of memory can't be caught.
    static const MAX_SETS = 400;

    var id as String;
    var routineName as String;
    // Rounded up to a whole second (IsoTime).
    var startedAt as Number;
    var isFinished as Boolean;
    var exercises as Array<WorkoutExercise>;

    function initialize(id as String, routineName as String, startedAt as Number, isFinished as Boolean,
            exercises as Array<WorkoutExercise>) {
        self.id = id;
        self.routineName = routineName;
        self.startedAt = startedAt;
        self.isFinished = isFinished;
        self.exercises = exercises;
    }

    static function fromJson(json as Json) as WorkoutSession {
        var exercises = [] as Array<WorkoutExercise>;
        var items = json["exercises"] as Array<Json>;
        for (var i = 0; i < items.size(); i++) {
            exercises.add(WorkoutExercise.fromJson(items[i]));
        }
        return new WorkoutSession(json["id"] as String, json["routineName"] as String,
            IsoTime.parseRoundedUp(json["startedAt"] as String), json["finishedAt"] != null, exercises);
    }

    static function fromStored(stored as StoredList) as WorkoutSession {
        var exercises = [] as Array<WorkoutExercise>;
        var items = stored[4] as Array<StoredList>;
        for (var i = 0; i < items.size(); i++) {
            exercises.add(WorkoutExercise.fromStored(items[i]));
        }
        return new WorkoutSession(stored[0] as String, stored[1] as String, stored[2] as Number, stored[3] as Boolean,
            exercises);
    }

    function toStored() as StoredList {
        var items = [] as Array<StoredList>;
        for (var i = 0; i < exercises.size(); i++) {
            items.add(exercises[i].toStored());
        }
        return [id, routineName, startedAt, isFinished, items] as StoredList;
    }

    function countSets() as Number {
        var count = 0;
        for (var i = 0; i < exercises.size(); i++) {
            count += exercises[i].sets.size();
        }
        return count;
    }
}

class WorkoutExercise {
    var name as String;
    var restSeconds as Number;
    // Without one (never done before), its sets are logged only on the iPad.
    var hasTarget as Boolean;
    var sets as Array<WorkoutSet>;

    function initialize(name as String, restSeconds as Number, hasTarget as Boolean, sets as Array<WorkoutSet>) {
        self.name = name;
        self.restSeconds = restSeconds;
        self.hasTarget = hasTarget;
        self.sets = sets;
    }

    static function fromJson(json as Json) as WorkoutExercise {
        var sets = [] as Array<WorkoutSet>;
        var items = json["sets"] as Array<Json>;
        for (var i = 0; i < items.size(); i++) {
            sets.add(WorkoutSet.fromJson(items[i]));
        }
        return new WorkoutExercise(json["name"] as String, json["restSeconds"] as Number, json["hasTarget"] as Boolean,
            sets);
    }

    static function fromStored(stored as StoredList) as WorkoutExercise {
        var sets = [] as Array<WorkoutSet>;
        var items = stored[3] as Array<StoredList>;
        for (var i = 0; i < items.size(); i++) {
            sets.add(WorkoutSet.fromStored(items[i]));
        }
        return new WorkoutExercise(stored[0] as String, stored[1] as Number, stored[2] as Boolean, sets);
    }

    function toStored() as StoredList {
        var items = [] as Array<StoredList>;
        for (var i = 0; i < sets.size(); i++) {
            items.add(sets[i].toStored());
        }
        return [name, restSeconds, hasTarget, items] as StoredList;
    }
}

class WorkoutSet {
    var id as String;
    // Shown and never computed with, so a Float is exact enough: up to 1000 kg with two decimals.
    var weight as Float?;
    var reps as Number?;
    var timeSeconds as Number?;
    var isLogged as Boolean;

    function initialize(id as String, weight as Float?, reps as Number?, timeSeconds as Number?, isLogged as Boolean) {
        self.id = id;
        self.weight = weight;
        self.reps = reps;
        self.timeSeconds = timeSeconds;
        self.isLogged = isLogged;
    }

    static function fromJson(json as Json) as WorkoutSet {
        // 40 arrives as a Number, 62.5 as a Float or a Double.
        var weight = json["weight"] as Numeric?;
        return new WorkoutSet(json["id"] as String, weight == null ? null : weight.toFloat(), json["reps"] as Number?,
            json["timeSeconds"] as Number?, json["isLogged"] as Boolean);
    }

    static function fromStored(stored as StoredList) as WorkoutSet {
        return new WorkoutSet(stored[0] as String, stored[1] as Float?, stored[2] as Number?, stored[3] as Number?,
            stored[4] as Boolean);
    }

    function toStored() as StoredList {
        return [id, weight, reps, timeSeconds, isLogged] as StoredList;
    }

    // The API logs no set without values, so neither does the watch.
    function hasValues() as Boolean {
        return weight != null || reps != null || timeSeconds != null;
    }
}
