import Toybox.Lang;
import Toybox.WatchUi;

typedef Action as Method() as Void;

// The five buttons. An InputDelegate and not a BehaviorDelegate, which would also turn a tap into START and a swipe into
// BACK: a sleeve must not log a set.
class TrainingButtons extends WatchUi.InputDelegate {
    private var _training as Training;
    private var _restartTimer as Action;
    private var _leave as Action;

    function initialize(training as Training, restartTimer as Action, leave as Action) {
        InputDelegate.initialize();
        _training = training;
        _restartTimer = restartTimer;
        _leave = leave;
    }

    function onKey(event as KeyEvent) as Boolean {
        switch (event.getKey()) {
            case WatchUi.KEY_ENTER:
                _training.pressStart();
                _restartTimer.invoke();
                break;
            case WatchUi.KEY_ESC:
                goBack();
                break;
            case WatchUi.KEY_UP:
                _training.showExercise(-1);
                break;
            case WatchUi.KEY_DOWN:
                _training.showExercise(1);
                break;
            default:
                break;
        }
        WatchUi.requestUpdate();
        return true;
    }

    // Used up here, so the watch does nothing with them either.
    function onTap(event as ClickEvent) as Boolean {
        return true;
    }

    function onHold(event as ClickEvent) as Boolean {
        return true;
    }

    function onSwipe(event as SwipeEvent) as Boolean {
        return true;
    }

    private function goBack() as Void {
        var result = _training.pressBack();
        if (result == BACK_EXIT) {
            _leave.invoke();
        } else if (result == BACK_MENU) {
            var menu = new WatchUi.Menu2({ :title => Rez.Strings.AppName });
            menu.addItem(new WatchUi.MenuItem(Rez.Strings.MenuContinue, null, :continueSession, null));
            menu.addItem(new WatchUi.MenuItem(Rez.Strings.MenuFinish, null, :finishSession, null));
            menu.addItem(new WatchUi.MenuItem(Rez.Strings.MenuLeave, null, :leaveSession, null));
            WatchUi.pushView(menu, new SessionMenu(_training, _leave), WatchUi.SLIDE_UP);
        }
    }
}

class SessionMenu extends WatchUi.Menu2InputDelegate {
    private var _training as Training;
    private var _leave as Action;

    function initialize(training as Training, leave as Action) {
        Menu2InputDelegate.initialize();
        _training = training;
        _leave = leave;
    }

    function onSelect(item as MenuItem) as Void {
        var id = item.getId();
        if (id == :leaveSession) {
            _leave.invoke();
            return;
        }
        if (id == :finishSession) {
            _training.askToFinish();
        }
        WatchUi.popView(WatchUi.SLIDE_DOWN);
    }
}
