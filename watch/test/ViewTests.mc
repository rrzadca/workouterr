import Toybox.Graphics;
import Toybox.Lang;
import Toybox.Test;

function draw(gym as Gym) as Void {
    var bitmap = Graphics.createBufferedBitmap({ :width => 416, :height => 416 }).get() as BufferedBitmap;
    new TrainingView(gym.training).onUpdate(bitmap.getDc());
}

// What the screens look like is checked by eye; here, that each can be drawn.
(:test) function everyScreenIsDrawn(logger as Logger) as Boolean {
    var codes = [-104, 401, 500] as Array<Number>;
    for (var i = 0; i < codes.size(); i++) {
        var gym = new Gym();
        gym.training.open();
        draw(gym);
        gym.api.answer(codes[i], null);
        draw(gym);
    }
    var session = Gym.inSession(Answers.sessionWithCurl([]));
    draw(session);
    session.training.showExercise(1);
    draw(session);
    session.training.showExercise(-1);
    session.training.pressStart();
    draw(session);
    session.wait(10);
    session.api.answer(401, null);
    draw(session);
    session.training.askToFinish();
    draw(session);
    session.training.pressStart();
    draw(session);
    session.api.answer(200, Answers.finished(["s1"]));
    Expect.same(session.training.screen(), SCREEN_SAVED);
    draw(session);
    return true;
}
