import Toybox.Application;
import Toybox.Lang;
import Toybox.System;
import Toybox.Timer;
import Toybox.WatchUi;

class WatchApp extends Application.AppBase {
    private var _training as Training;
    private var _timer as Timer.Timer = new Timer.Timer();

    function initialize() {
        AppBase.initialize();
        _training = new Training(new WatchClock(), new WatchStore(), new ApiClient(), new ActivityRecorder(),
            new WatchVibration());
    }

    function getInitialView() as [Views] or [Views, InputDelegates] {
        _training.open();
        restartTimer();
        return [new TrainingView(_training), new TrainingButtons(_training, method(:restartTimer), method(:leave))];
    }

    // Also when the watch closes the app: the recording is saved.
    function onStop(state as Dictionary?) as Void {
        _timer.stop();
        _training.close();
    }

    // Restarted when a set is logged, so a tick comes right when its rest is over and not up to a second later.
    function restartTimer() as Void {
        _timer.stop();
        _timer.start(method(:onSecond), 1000, true);
    }

    function onSecond() as Void {
        _training.tick();
        WatchUi.requestUpdate();
    }

    function leave() as Void {
        _training.close();
        System.exit();
    }
}
