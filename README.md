# kids-gym

A small, technique-first workout app for kids, made for a home gym and run on the home LAN. Kids pick their name and choose a mission in the clubhouse. Each mission shows the equipment, time and adult help needed before the warm-up.

**Customise athlete** previews skin tone, hairstyle, hair and eye colours, jersey and shorts colours, glasses and a headband. All options are available from the start. **Save** updates just that profile in the picker, clubhouse and exercise demos, including stills. **Cancel** keeps the previous look. Existing profiles keep their original look and saved jersey until edited. Parent emojis, printed plans and rewards are separate.

- **Learn:** choose a version and watch an illustrated athlete. Pause, replay, slow down or switch to still poses. Devices set to reduce motion start with stills. Playback never changes the exercise timer.
- **Do:** follow one cue and the set target. Count reps away from the screen, put the equipment down, then confirm the whole set once. Timed moves run hands-free, including left, changeover, right and rest when needed.
- **Check in:** pick an effort face and reflect on the cue. "Got it", "Still practising" and "Show me again" all earn the same credit.
- **Finish:** cool down, see the skills practised and collect patches. Stop early at any time and save partial practice without marking the workout finished.

**Timer sounds:** Turn up the device's media volume and tap **Start mission** or **Resume**. Warm-ups, timed sets, side changes, rests and cool-downs play three rising notes at 3, 2 and 1 seconds, then a longer chime at zero. Skipping doesn't play the chime. The sounds are generated on the device. If audio is muted or blocked, the visual timers still work.

**Screen wake:** Kids Gym asks the browser to keep the screen on during warm-ups, sets (including reps), rests, side changes and cool-downs. Pausing, hiding the page, finishing or leaving releases the request. Switching away pauses practice; tap **Resume** when you return. Screen Wake Lock needs a supported browser and **trusted HTTPS** on the LAN. Plain `http://<host>:8080` still works without it; `localhost` is a development exception. Power-saving settings can also let the screen sleep.

Patches recognise practice, not verified form. Neither speed, weight nor the difficulty chosen earns extra points.

Parents get a PIN-protected area to manage kids, edit plans and exercises, and see each kid's history. Every plan has a printable A4 sheet with a 4-week tick tracker.

> **Grown-ups, please review the exercise content before the kids use it.** The starter plans are general guidance written for roughly 8-12 year olds, focused on control and technique with light loads. They aren't medical or coaching advice. Check each move suits your kids, set up the equipment safely, and supervise, especially the kettlebell, bench and rowing moves. Change anything you like in the parent area.

## What's inside

- **6 starter plans** (~20-25 min each): Gym Basics, Row & Core, Bike & Balance, Light Weights Form, Kettlebell Skills and Power Play.
- **30 exercises**, each with steps, cues, common mistakes, an easier and a harder version, and local SVG demonstrations.
- **Equipment used:** rowing machine, stationary bike, resistance bands, flat bench, 2kg dumbbells, 1kg hand weights, 4kg kettlebell, push-up handles, battle rope, a low step (such as the bottom stair) and bodyweight. No weight plates or plate-loaded bars.
- **Gamification:**
  - **XP** for completed main exercises, their effort and cue check-ins, warm-up and cool-down with practice, and finishing all main exercises. Doing or skipping a bonus makes no difference to points or badges. Empty sessions earn nothing.
  - **10 levels**, from "Warm-Up Rookie" up to "Gym Legend".
  - **Weekly streaks** count different days of practice from Monday to Sunday, including saved partial practice. Two sessions on one day count as one day.
  - **6 skill patches** and **14 badges**. Only earned awards appear in the clubhouse.
- **Printing:** each plan has a black-and-white-friendly A4 page (`/#/print/<plan-id>`, or `/#/print/all` for every plan). It covers warm-up and cool-down, exercises with cues, sets/reps/time, easier and harder versions, and a 4-week tracker. Print it from the browser.

## Run it with Docker

```sh
docker run -d --name kids-gym \
  -p 8080:8080 \
  -e KIDS="Alex:11,Sam:8" \
  -e PARENT_PIN=change-me \
  -e TZ=Australia/Sydney \
  -v kids-gym-data:/data \
  ghcr.io/aaronpowell/kids-gym:latest
```

Then open `http://<host>:8080` on the tablet. Add it to the home screen for a full-screen app feel.

### Docker Compose

An example is in [`compose.yaml`](compose.yaml):

```yaml
services:
  kids-gym:
    image: ghcr.io/aaronpowell/kids-gym:latest
    restart: unless-stopped
    ports:
      - "8080:8080"
    environment:
      KIDS: "Alex:11,Sam:8"
      PARENT_PIN: "change-me"
      TZ: "Australia/Sydney"
    volumes:
      - kids-gym-data:/data
volumes:
  kids-gym-data:
```

### Environment variables

| Variable | Default | Description |
| --- | --- | --- |
| `PORT` | `8080` | Port the web UI and API listen on. |
| `HOST` | `0.0.0.0` | Interface to bind to. |
| `DATA_DIR` | `/data` in the image (`./data` locally) | Where the SQLite database (`kids-gym.sqlite`) lives. |
| `KIDS` | _(none)_ | Kid profiles to create on start-up, as `Name:age,Name:age` (age optional). Existing kids are kept; ages are updated. You can also add kids in the parent area. |
| `PARENT_PIN` | `1234` | PIN for the parent area. **Set this.** A warning is logged and shown in the parent area while the default is used. |
| `WEEKLY_GOAL` | `2` | Distinct practice days per week needed to keep a weekly streak going (1-7). |
| `TZ` | `UTC` | Time zone used to decide which day and week a workout belongs to, e.g. `Australia/Sydney`. |

### Data

Profiles, content and saved practice live in SQLite in `/data`. Mount a volume there and back it up before upgrading. Version 0.2 upgrades a 0.1 database on first start, retaining profiles, history, XP, badges and parent edits. Nonempty v0.1 workouts still count as finished, even if a move was skipped. The new scoring rules don't change past XP.

The upgrade fills in missing targets for unchanged starter variations (shorter row intervals, seated band rows and the mini circuit). In Parents → Exercises, **Version targets** can override the plan's seconds, reps or side setting; keep the written instructions in sync.

In-progress workouts and pending saves are stored separately for each athlete and plan **in the browser on that device**. Leaving the workout pauses the clock. Return to the same mission in the same browser to resume or retry a save. A retry uses the same attempt ID, so losing the reply after a successful save won't give double credit. Don't clear site data until practice is saved.

The starter plans and exercises come from [`content/`](content) and are loaded into the database on first start. After that:

- Edits made in the parent area are kept across upgrades.
- New starter content in a future version is added automatically.
- "Reset to starter" in the parent area restores the original version of a plan or exercise.

The parent PIN only keeps curious kids out of edit mode on a trusted home network. It isn't strong authentication, so don't expose the app to the internet.

## Development

Requires Node.js 24+. There are no runtime dependencies: the server is TypeScript run directly by Node (type stripping) and uses the built-in `node:sqlite` module. The frontend is plain JavaScript modules, HTML and CSS with no build step.

```sh
npm install          # dev tools only (TypeScript for type-checking)
npm run dev          # http://localhost:8080, data in ./data
npm test             # unit + API tests (node:test)
npm run typecheck
npm run check        # type-check and run all tests
```

Container smoke test (runs the image and checks it serves the UI and API and writes to the data volume):

```sh
docker build -t kids-gym:test .
sh scripts/smoke-test.sh kids-gym:test
```

### Project layout

```
content/              starter exercises and plans (JSON, version controlled)
public/               web UI (index.html, styles, print styles, JS modules)
public/js/figures.js  movement playback, illustrated stills and monochrome print poses
public/js/workout-state.js  variation targets, set transitions and resumable clocks
src/                  server: config, content validation, gamification rules, SQLite store, HTTP API
test/                 tests
scripts/              container smoke test
```

## Releases

Pushing a `v*` tag (e.g. `v1.2.3`) runs `.github/workflows/release.yml`. It builds a multi-arch image (`linux/amd64`, `linux/arm64`) and publishes it to `ghcr.io/aaronpowell/kids-gym` tagged with the version (`1.2.3`) and `latest`. CI (`.github/workflows/ci.yml`) runs type-checks, tests and the container smoke test on every pull request.

## License

[MIT](LICENSE). The bundled Nunito font is licensed under the [SIL Open Font License](public/fonts/LICENSE).
