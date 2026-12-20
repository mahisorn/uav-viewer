# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

A passive MAVLink monitor for ArduPilot: a stdlib Python HTTP server (`viewer.py`) streams telemetry to a no-build browser dashboard (`static/`) with a Three.js 3D view, map, plots, and waypoint-accuracy tools. `README.md` is the user manual and documents behaviour precisely (timeouts, limits, measurement definitions) — keep it in sync when behaviour changes.

**Hard safety boundary:** the viewer never uploads a mission, arms, or changes modes. The only thing it ever transmits is the MAVLink mission *download* handshake (REQUEST_LIST / REQUEST_INT / ACK), and only after the user clicks **Read waypoints**. Do not add any other outgoing message.

## Commands

```sh
python3 -m venv .venv && source .venv/bin/activate && pip install -r requirements.txt   # pymavlink, pyserial
python3 viewer.py                                   # demo flight until a heartbeat arrives on udp:0.0.0.0:14551 (any interface)
python3 viewer.py --source udp:127.0.0.1:14560      # also tcp:HOST:PORT or a serial device (+ --baud, --system)
                                                    # --port sets the HTTP port (default 8080)

python3 -m unittest discover -s tests               # run from repo root (tests import viewer/mission from cwd)
python3 -m unittest tests.test_mission.MissionReadTest.test_empty   # single test
node tests/dashboard.js                             # frontend test in Node with a mock DOM/renderer; run from repo root
python3 tests/replay_serial.py /path/to/mav.tlog    # needs a POSIX pty and a SITL tlog with SIMSTATE
python3 tests/sitl.py ../ardupilot-4.4.4            # live smoke test; needs a built arducopter SITL binary
node tests/maps.js                                  # optional online browser test, see README (needs Chrome + playwright-core in .test-sitl/ui)
```

No build step, linter, or package.json for the app. `static/index.html` also opens directly from disk as a self-contained synthetic demo.

## Architecture

**Backend (`viewer.py`, `mission.py`)**
- `Receiver` is the per-session state machine: parses MAVLink bytes in `feed()`, locks onto component 1 of the first autopilot heartbeat (or `--system`), and the UDP peer that sent it. All non-heartbeat messages are ignored unless a heartbeat was seen within 3 s. `snapshot()` applies per-field expiry (3 s; 5 s for GPS/battery) and drops everything if the heartbeat is stale.
- `receive()` is the I/O loop thread for UDP/TCP/serial. Each iteration feeds incoming bytes, then calls `rx.outgoing()` to get the next mission-download packet to send back on the *same* connection (UDP replies go to the heartbeat's sender).
- `Listener` owns the single active source shared by all browser tabs. `change_port()` binds the new UDP socket *before* stopping the old worker so a failed bind leaves telemetry intact; any source change creates a new `Receiver` and thus a new `session` id.
- `mission.Download` implements the mission download protocol as a polled state machine (`start` → `next_packet`/`consume` → retries with 1.5 s deadlines, falling back from MISSION_REQUEST_INT to MISSION_REQUEST). The route is published atomically only on full completion; a failed read keeps the previous plan. GCS identity is sysid 253 / comp 190.
- `mission.Passes` measures waypoint misses on MISSION_ITEM_REACHED: trigger distance plus a "closest" value refined for 5 s afterwards, using segment projection between fixes (`approach()`, skipping gaps > 2 s or jumps ≥ 500 m).
- HTTP: `GET /events` is an SSE stream of `snapshot()` every 100 ms. Large fields (`plan.items`, `plan.results`, `plan.route`) are sent only when the `(session, revision, version, completed)` tuple changes — preserve this delta logic when adding plan fields. `POST /mission/read` and `POST /connection/udp` require a loopback `Host`, matching `Origin`, and the `X-Viewer-Session` header (stale sessions get 409). The server binds 127.0.0.1 only.

**Frontend (`static/`)** — plain classic scripts loaded with `defer` in a fixed order, sharing globals (no modules, no bundler): `vendor/three.js` (r169) → `scene.js` (defines `T`, `$`, `scene`, `camera`, `projection()`; world frame is east / relative altitude / south in metres) → `accuracy.js` (WGS84 local-tangent-plane error math, reference routes, passes) → `geography.js` (online tile basemaps/terrain transformed into the same local frame) → `mission.js` (aircraft marker prefs, downloaded-plan UI, `/mission/read`) → `app.js` (UI wiring, `EventSource('/events')`, demo flight). Load order matters because later files use earlier globals; `tests/dashboard.js` loads them in the same order via `vm`, so a new file must be added in both places.

Distance math is duplicated on purpose in Python (`mission.offset_scale`/`approach`) and JS (`accuracy.js` `errors`) with the same WGS84 constants; change both together.

## Repo notes

- Not a git repository. `.test-sitl/` (gitignored) holds scratch SITL runs, logs, screenshots and frozen copies of `viewer.py`/`static/` for specific flight tests (e.g. `fw31/`); it is not the source of truth — edit the root files.
- Persistence is browser `localStorage` only (routes, pass summaries, aircraft prefs, separated for demo vs MAVLink). Mission results live in the server's in-memory `Receiver` and are lost on source/port change or restart.
- Online map tiles are fetched directly by the browser (Esri, AWS terrain, OSM); default is Offline.
