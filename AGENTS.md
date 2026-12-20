# Repository Guidelines

## Project Structure

- `viewer.py` receives MAVLink telemetry and serves the dashboard and its `/events` stream. `mission.py` handles mission downloads and waypoint measurements.
- `static/` contains HTML, CSS, and JavaScript. Three.js and its license live in `static/vendor/`. The scripts share globals, so register new scripts in the same order in `static/index.html` and `tests/dashboard.js`.
- `tests/` contains automated checks and simulation tools. Keep local logs, screenshots, and simulator output in the ignored `.test-sitl/` directory.

## Local Development

Use Python 3.10+ and run these commands from the repository root.

```sh
python3 -m venv .venv
source .venv/bin/activate
python3 -m pip install -r requirements.txt
python3 viewer.py
```

Open <http://127.0.0.1:8080>. The demo runs until an autopilot heartbeat arrives on UDP port 14551. To accept only local telemetry, run `python3 viewer.py --source udp:127.0.0.1:14551`. For a standalone demo, open `static/index.html` directly. No build step is required.

## Coding Style and Naming

Use four spaces, `snake_case` functions, and `PascalCase` classes in Python. Follow the JavaScript files’ one-space indentation, `camelCase` names, and single quotes. No formatter or linter is configured.

Keep WGS84 distance calculations consistent across `mission.py` and `static/accuracy.js`.

## Testing

- Run `python3 -m unittest discover -s tests` for receiver, port, and mission tests. Name files `tests/test_*.py` and methods `test_*`.
- Run `node tests/dashboard.js` to exercise the dashboard with a mock browser and renderer.
- See `README.md` for serial replay, ArduCopter SITL, and online map test prerequisites.

Add regression tests for changed behavior. No coverage threshold is configured.

## MAVLink Safety

Keep the viewer passive until the user selects **Read waypoints**. Only transmit the mission download handshake. Never upload missions, arm the aircraft, or change flight modes.

## Commits and Pull Requests

The history contains only the initial commit. Use short, imperative subjects such as `Preserve the previous plan after a download timeout`.

Describe the change, link relevant issues, and list the checks you ran. Include screenshots for visible dashboard changes. Update `README.md` when user-facing behavior changes.
