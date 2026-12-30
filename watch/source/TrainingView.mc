import Toybox.Graphics;
import Toybox.Lang;
import Toybox.WatchUi;

// Every screen but the menu. It holds no state: each second it draws what Training says.
class TrainingView extends WatchUi.View {
    // The app's dark theme (docs/design/tokens.css).
    private static const TEXT = 0xF2F7F8;
    private static const TEXT_MUTED = 0x93A6AE;
    private static const ACCENT = 0x5AA1A8;
    private static const WARNING = 0xF2AE2E;

    private var _training as Training;
    private var _decimalMark as String;
    private var _repsPattern as String;

    function initialize(training as Training) {
        View.initialize();
        _training = training;
        _decimalMark = textOf(Rez.Strings.DecimalMark);
        _repsPattern = textOf(Rez.Strings.Reps);
    }

    function onUpdate(dc as Dc) as Void {
        dc.setAntiAlias(true);
        dc.setColor(TEXT, Graphics.COLOR_BLACK);
        dc.clear();
        switch (_training.screen()) {
            case SCREEN_EXERCISE:
                drawExercise(dc);
                break;
            case SCREEN_FINISH:
                drawMessage(dc, Rez.Strings.FinishQuestion, Rez.Strings.FinishHint);
                break;
            case SCREEN_WAITING:
                drawMessage(dc, Rez.Strings.Waiting, null);
                break;
            case SCREEN_UPCOMING:
                drawWhatIsUp(dc, Rez.Strings.StartHint);
                break;
            case SCREEN_IN_PROGRESS:
                drawWhatIsUp(dc, Rez.Strings.ContinueHint);
                break;
            case SCREEN_LOADING:
                drawMessage(dc, Rez.Strings.Loading, null);
                break;
            case SCREEN_NO_PLAN:
                drawMessage(dc, Rez.Strings.NoActivePlan, Rez.Strings.RetryHint);
                break;
            case SCREEN_NO_CONNECTION:
                drawMessage(dc, Rez.Strings.NoConnection, Rez.Strings.RetryHint);
                break;
            case SCREEN_TOKEN_REFUSED:
                drawMessage(dc, Rez.Strings.TokenRefused, Rez.Strings.RetryHint);
                break;
            case SCREEN_TOO_LARGE:
                drawMessage(dc, Rez.Strings.TooLarge, Rez.Strings.RetryHint);
                break;
            case SCREEN_SAVED:
                drawMessage(dc, Rez.Strings.Saved, Rez.Strings.NextHint);
                break;
            case SCREEN_FINISHED_ELSEWHERE:
                drawMessage(dc, Rez.Strings.FinishedElsewhere, Rez.Strings.NextHint);
                break;
            case SCREEN_DISCARDED:
                drawMessage(dc, Rez.Strings.Discarded, Rez.Strings.NextHint);
                break;
            default:
                drawMessage(dc, Rez.Strings.SomethingWrong, Rez.Strings.RetryHint);
                break;
        }
        drawUnsent(dc);
    }

    // The exercise and its next set, with the rest's countdown between them while one runs.
    private function drawExercise(dc as Dc) as Void {
        var exercise = _training.shownExercise();
        if (exercise == null) {
            return;
        }
        var set = _training.nextSet();
        var values = set != null
            ? SetText.values(set, _decimalMark, _repsPattern)
            : textOf(exercise.hasTarget ? Rez.Strings.Done : Rez.Strings.LogOnIpad);
        var number = set == null ? "" : _training.nextSetNumber() + " / " + exercise.sets.size();
        var rest = _training.restSecondsLeft();

        drawText(dc, 0.25, Graphics.FONT_SMALL, TEXT, exercise.name, 0.72);
        if (rest == null) {
            drawText(dc, 0.51, Graphics.FONT_LARGE, TEXT, values, 0.92);
            drawText(dc, 0.70, Graphics.FONT_MEDIUM, TEXT_MUTED, number, 0.7);
        } else {
            drawText(dc, 0.50, Graphics.FONT_NUMBER_HOT, ACCENT, SetText.clock(rest), 0.9);
            drawText(dc, 0.71, Graphics.FONT_SMALL, TEXT, values, 0.82);
            drawText(dc, 0.82, Graphics.FONT_TINY, TEXT_MUTED, number, 0.6);
        }
        if (!exercise.hasTarget) {
            drawText(dc, rest == null ? 0.70 : 0.83, Graphics.FONT_TINY, ACCENT, textOf(Rez.Strings.OtherExerciseHint), 0.7);
        }
    }

    private function drawWhatIsUp(dc as Dc, hint as ResourceId) as Void {
        drawText(dc, 0.38, Graphics.FONT_LARGE, TEXT, _training.routineName, 0.84);
        drawText(dc, 0.58, Graphics.FONT_SMALL, TEXT_MUTED,
            Lang.format(textOf(Rez.Strings.Exercises), [_training.exerciseCount]), 0.8);
        drawText(dc, 0.75, Graphics.FONT_TINY, ACCENT, textOf(hint), 0.7);
    }

    private function drawMessage(dc as Dc, message as ResourceId, hint as ResourceId?) as Void {
        drawLines(dc, 0.44, Graphics.FONT_MEDIUM, TEXT, textOf(message), 0.84, 3);
        if (hint != null) {
            drawText(dc, 0.72, Graphics.FONT_TINY, ACCENT, textOf(hint), 0.74);
        }
    }

    // At the top: how many sets the API doesn't have yet, and a refused token, which only the owner can mend.
    private function drawUnsent(dc as Dc) as Void {
        var count = _training.unsentCount();
        if (count > 0) {
            var middle = dc.getWidth() / 2;
            var y = (dc.getHeight() * 0.08).toNumber();
            dc.setColor(WARNING, Graphics.COLOR_TRANSPARENT);
            // An arrow up, drawn: the watch's fonts may not have one.
            dc.fillPolygon([[middle - 24, y + 1], [middle - 14, y - 10], [middle - 4, y + 1]] as Array<Graphics.Point2D>);
            dc.fillRectangle(middle - 17, y + 1, 6, 9);
            dc.drawText(middle + 2, y, Graphics.FONT_TINY, count.toString(),
                Graphics.TEXT_JUSTIFY_LEFT | Graphics.TEXT_JUSTIFY_VCENTER);
        }
        if (_training.isTokenRefused) {
            drawText(dc, 0.91, Graphics.FONT_XTINY, WARNING, textOf(Rez.Strings.TokenRefused), 0.5);
        }
    }

    private function drawText(dc as Dc, height as Float, font as Graphics.FontDefinition, color as Number, text as String,
            width as Float) as Void {
        drawLines(dc, height, font, color, text, width, 2);
    }

    // Centred on a height, both as a part of the screen. Up to so many lines in that width, then cut.
    private function drawLines(dc as Dc, height as Float, font as Graphics.FontDefinition, color as Number, text as String,
            width as Float, maxLines as Number) as Void {
        // The space between lines counts too: twice the font's height holds only one.
        var area = dc.getFontHeight(font) * 1.1 * maxLines;
        var lines = Graphics.fitTextToArea(text, font, dc.getWidth() * width, area, true);
        dc.setColor(color, Graphics.COLOR_TRANSPARENT);
        dc.drawText(dc.getWidth() / 2, dc.getHeight() * height, font, lines == null ? text : lines,
            Graphics.TEXT_JUSTIFY_CENTER | Graphics.TEXT_JUSTIFY_VCENTER);
    }

    private function textOf(id as ResourceId) as String {
        return WatchUi.loadResource(id) as String;
    }
}
