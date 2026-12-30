# Watch

The owner's epix 2 app (Connect IQ, Monkey C), copied over USB. Product rules: `project-scope.md`, Garmin watch. Its API is
`api/src/Workouterr.Api/Features/Watch/`. Building for the watch and copying: `docs/server-setup.md`, section 15.

## Commands

Run from `watch/`. They need Java and the Connect IQ SDK with the epix 2 profile (Garmin's SDK Manager). Not part of CI or
`deploy.sh`: run the tests by hand after any change here, or to the API's watch endpoints.

- `scripts/test.sh [test name]`: the unit tests, in the simulator (it opens a window). `monkeydo` exits with 1 even when all
  pass, so the script reads its result line.
- `scripts/build.sh simulator`: the app for the local API (`http://localhost:5080`), with a token of its own in
  `build/simulator-token`. Give it to a local account from `api/`:
  `dotnet run --project src/Workouterr.Api -- watch token <email> < ../watch/build/simulator-token`. Then open the simulator
  (`connectiq`), untick Settings → Use Device HTTPS Requirements (else every request is -1001), and
  `monkeydo build/simulator/workouterr.prg epix2`. Both commands are in the SDK's `bin/`.
- `scripts/build.sh watch`: the app for the watch, with production's address and the real token.

## Conventions

- **`Training` holds every rule** and knows nothing of the watch: clock, storage, API, recorder and vibration come in through
  the interfaces in `Devices.mc` (real ones in `WatchDevices.mc`, stand-ins in `test/StandIns.mc`). Views draw what it says
  each second and hold no state. A new rule goes there, test first.
- **Stored** (`Application.Storage`): `session`, the API's last answer, and `progress`, what was done since. A change writes
  one of them once, and before any request: the watch can close the app at any moment. Stored lists have no field names, so
  the order of the fields is the format; changing it breaks a session stored by the older app.
- **One request at a time**, and only the sets it held are removed when it succeeds. Progress without sets asks for the
  session as it is now.
- **Buttons only**: `TrainingButtons` is an `InputDelegate`, as a `BehaviorDelegate` turns a tap into START.
- **The recording's name and sport** (`ActivityRecorder`) are how the API knows not to import it (`RecordedGymTrainings`, task
  119): change them there first.
- **Texts** in `resources/` (English) and `resources-pol/`, the same IDs in both. A text on two lines needs more than twice the
  font's height, or `fitTextToArea` cuts it to one.
- **Secrets**: the token is compiled in, so everything built is in `build/`, which git ignores.
- Types are checked at the strictest level. No formatter: four spaces, lines up to about 120 characters.
