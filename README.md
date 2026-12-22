# Vector UAV Viewer

Follow one or more ArduPilot aircraft in 3D, compare live MAVLink telemetry with controller targets, and replay high-resolution onboard logs after landing.

**[Open the live demo](https://mahisorn.github.io/uav-viewer/)** · **[Open a flight log](https://mahisorn.github.io/uav-viewer/?review)** · [Connect telemetry](#connect-telemetry) · [Run locally](#run-the-python-viewer) · [Troubleshooting](#troubleshooting)

[![Vector in Demo flight showing a quadcopter over simulated terrain, its flight path, attitude, telemetry, live plots and messages](docs/images/dashboard.png)](https://mahisorn.github.io/uav-viewer/)

The demo runs in your browser without an aircraft or installation. Try **Overview** to see the full figure eight, **Live plots → Analyze** to inspect a turn, or **Accuracy → Fit** to compare the track with a reference route. All screenshots in this guide use simulated data.

| I want to… | Where to start |
| --- | --- |
| Connect QGroundControl, a simulator, or a serial radio | [Connect a telemetry source](#connect-telemetry) |
| Compare actual and desired attitude in flight | [Analyze live telemetry](#analyze-live-telemetry) |
| Investigate a specific moment after landing | [Replay a DataFlash log](#replay-a-dataflash-log) |
| Watch several aircraft or use a second screen | [Multiple aircraft](#monitor-multiple-aircraft) · [Separate windows](#use-multiple-monitors) |
| Measure how closely the aircraft followed a route | [Manual passes](#measure-waypoint-accuracy) · [Automatic waypoint results](#read-the-aircraft-mission) |
| Prepare for a long flight with limited connectivity | [Maps, terrain and offline tiles](#maps-and-terrain) |

> [!IMPORTANT]
> Use Vector as a secondary display alongside your ground station. Both simulators and real aircraft appear as **Live MAVLink**. Verify the source and system ID. The browser only reads telemetry. The Python viewer sends MAVLink messages only when you start a mission download with **Read waypoints**. Vector cannot upload a mission, arm an aircraft, or change flight modes.

## Analyze live telemetry

Select an aircraft, open **Live plots → Analyze**, then choose **Navigation**. The example below compares roll and pitch with the angles requested by the controller. Look at the separation between each pair of lines as the aircraft enters and exits a turn.

![Live analysis showing measured and desired roll and pitch, with a statistics row for each field](docs/images/analysis.png)

1. **Choose an interval.** Select 30, 60, or 120 seconds. Hover over a trace to inspect the values at that time.
2. **Compare fields.** Select a colored field name to remove it, then search and use **Add field**. Up to four traces share a vertical axis. Choose similar units and ranges so smaller changes stay visible.
3. **Inspect a change.** Drag across the plot to pause and zoom. **Reset zoom** restores the held interval. Press play to catch up with live data. Telemetry collection and flight timers continue throughout.
4. **Save the samples.** The table shows minimum, mean, maximum, root mean square (RMS), and count for the visible interval. **CSV** exports the finite samples by field, with live timestamps in Unix seconds.

| Question | Fields to compare |
| --- | --- |
| Did the aircraft follow the controller's attitude targets? | **Navigation** pairs roll and pitch with their desired angles from `NAV_CONTROLLER_OUTPUT`. |
| Did the aircraft shake during the turn? | **Vibration** shows the three axes. Search for **Clipping** to inspect the accelerometer counters separately. |
| Did GPS quality change? | **GPS** shows fix type, satellite count, and horizontal dilution of precision (HDOP). |
| How did the battery respond under load? | **Power** shows voltage and current. Add **Power** from the field list for watts calculated from both readings. |
| Did the aircraft stay on the planned path? | **Accuracy** shows target distance and path errors against the [selected reference](#measure-waypoint-accuracy). |

The dashboard samples the latest available telemetry about ten times per second. A slow message can appear in several samples, and a brief peak between samples can be missed. For higher time resolution, use the onboard log.

## Replay a DataFlash log

[Open the log viewer](https://mahisorn.github.io/uav-viewer/?review) or select **Flight logs** from the dashboard. Drop an ArduPilot **`.BIN`** file into the new tab or click **Choose log**. Replay opens no telemetry connection, so a live monitoring session can continue in the original tab.

![Log replay paused at 1 minute 15 seconds with a figure-eight track, roll traces, a playback slider, and a list of flight events](docs/images/replay.png)

1. Choose **Overview** to see the full recorded track in blue and the recent path in mint. Select **3D View** to follow the aircraft.
2. Click a **Flight events** entry, click the plot, or scrub the slider. The aircraft, instruments, and plot cursor move together. Playback speeds range from ¼× to 30×.
3. Search for `ATT.Roll` and `ATT.DesRoll` to revisit the turn. The example above shows 6,001 samples per trace over two minutes at 50 Hz. Zoom in to inspect individual peaks. Where available, compare sensors such as `IMU[0].GyrX` and `IMU[1].GyrX`.
4. Open **Parameters** to search the last recorded value for each parameter. Use **Accuracy → Edit route** to compare the replay with a temporary reference. Opening another log clears that reference and leaves your live pass history intact.

**CSV** and statistics use all finite samples in the visible interval at the recorded timestamps, even when the plot combines points for display. Log time starts at the earliest indexed message. Files stay on your device. Replay starts on the offline grid.

<details>
<summary>Supported fields, file limits, and missing data</summary>

- The importer reads timestamped numeric fields from DataFlash format definitions and uses recorded units and multipliers where available. The file limit is 512 MiB, subject to browser memory.
- Packed arrays such as batch IMU data, text logs, and ground-station `.tlog` files are unsupported. The event list shows up to 20,000 entries. Skipped bytes can indicate padding, incomplete packets, or unsupported records.
- Replay uses `POS` for the track, falling back to `GPS` when `POS` latitude is absent. Missing positions can leave gaps. If relative altitude is unavailable, the instrument shows a dash and the track is drawn at zero.

</details>

## Connect telemetry

Open **Connection** in the [hosted viewer](https://mahisorn.github.io/uav-viewer/). Leave **System ID** blank for all autopilots on a trusted stream, or enter an ID from 1 to 255. Choose the source that matches your setup.

| Source | Connection method | What runs locally |
| --- | --- | --- |
| [QGroundControl, UDP, or TCP](#qgroundcontrol-udp-or-tcp) | Read-only HTTP stream | Node.js bridge |
| [SITL with MAVProxy](#sitl-with-mavproxy) | WebSocket | MAVProxy with `wsserver` support |
| [Mission Planner or custom WebSocket](#mission-planner-or-custom-websocket) | Binary MAVLink WebSocket | A compatible WebSocket server |
| [USB serial](#usb-serial) | Browser device picker | A browser with Web Serial |
| [Mission download and automatic results](#run-the-python-viewer) | Local dashboard | Python viewer and a two-way MAVLink link |

### QGroundControl, UDP, or TCP

Use the bridge when the ground station forwards telemetry over UDP or a server provides a TCP stream. Set the sender’s destination to the **UDP input port** on the bridge. Enter the separate HTTP **Bridge port** in the browser.

| Connection | Example address | Configure it in |
| --- | --- | --- |
| QGroundControl → bridge | UDP `127.0.0.1:14551` | QGroundControl forwarding and the `udp:` argument |
| Bridge → browser | HTTP `127.0.0.1:8765` | Bridge `--port` and the dashboard **Bridge port** field |

1. On the browser computer, install Node.js 22 or newer. Select **Connection → QGroundControl / UDP or TCP** and download [bridge.js](https://mahisorn.github.io/uav-viewer/bridge.js). No npm packages are needed.
2. In the download directory, run the command below. From a repository checkout, replace `bridge.js` with `static/bridge.js`.

   ```sh
   node bridge.js udp:127.0.0.1:14551
   ```

3. In QGroundControl, open **Application Settings → MAVLink** and enable forwarding to `127.0.0.1:14551`.
4. Leave **Bridge port** at `8765`, select **Connect bridge**, and allow local network access if prompted. Keep the terminal open. Use **Disconnect** to stop viewing and Ctrl+C in the terminal to stop the bridge.

![QGroundControl connection dialog with System ID set to All, bridge port 8765, and UDP and TCP examples](docs/images/bridge.png)

<details>
<summary>Another UDP port, a network sender, TCP, or a self-hosted site</summary>

If a trusted sender on the network already transmits to UDP `14445` on this computer, use the following command. It accepts datagrams on all interfaces. Keep **Bridge port** at `8765`.

```sh
node bridge.js udp:0.0.0.0:14445
```

For a running MAVLink TCP server, supply its address instead.

```sh
node bridge.js tcp:127.0.0.1:5762
```

The bridge serves HTTP on loopback and allows the origin `https://mahisorn.github.io` by default. For a fork or custom domain, copy the command in **Connection**. It adds the site's origin after the source. Only allow an origin you trust, including all projects hosted on that origin.

The UDP bridge accepts the first sender and ignores others. Restart it if the sender changes or a TCP connection closes.

</details>

### SITL with MAVProxy

In a dedicated software-in-the-loop (SITL) session, use a version of pymavlink with `wsserver` support. Install `wsproto` in the MAVProxy environment if needed with `python3 -m pip install wsproto`. Run this in the MAVProxy console.

```text
output add wsserver:127.0.0.1:8766
```

Select **SITL / MAVProxy → Connect WebSocket**. This output supports one client at a time. Other MAVProxy clients may be able to send commands. For a read-only connection shared across tabs, use UDP forwarding to the bridge.

### Mission Planner or custom WebSocket

- **Mission Planner** — Connect Mission Planner to the aircraft or simulator first. Select **Mission Planner → Connect WebSocket**. Compatible versions expose `ws://127.0.0.1:56781/websocket/raw`. Keep the endpoint private. If unavailable, use UDP forwarding.
- **Custom WebSocket** — Enter a trusted binary MAVLink 1 or 2 endpoint. Use `wss://` for remote hosts. Plain `ws://` is accepted only on loopback. JSON streams are unsupported.

### USB serial

Choose **USB serial**, set the baud rate, select **Connect serial**, and pick the device. Opening a serial port can reset some hardware. Test on the bench first. If a ground station already owns the port, forward its telemetry instead.

## Monitor multiple aircraft

The hosted viewer can display several aircraft together. Use **Fit all** to keep every current position in frame. Select a colored system button to follow one aircraft and switch its instruments, plots, messages, and accuracy data together.

![Three simulated aircraft sharing one 3D view, with SYS 1 selected and distinct mint, blue, and orange tracks](docs/images/fleet.png)

**One combined stream.** Connect once and leave **System ID** blank. Each aircraft on that stream needs a unique MAVLink system ID. One ground station can forward several systems from the same UDP sender.

**Separate senders.** Give each sender its own UDP listener and each bridge its own HTTP port. From the repository root, run each command in a separate terminal.

```sh
node static/bridge.js udp:127.0.0.1:14551 --port 8765
node static/bridge.js udp:127.0.0.1:14552 --port 8767
```

1. Connect the first bridge on port `8765`. Reopen **Connection → Add source** and connect the second on `8767`.
2. Check the system labels. Vector adds the source to distinguish matching IDs on separate feeds. Connecting the same feed twice can duplicate aircraft.
3. Use **Connection** to disconnect one feed or all of them. An aircraft that loses its heartbeat keeps its track until cleared or disconnected.

Panning or zooming exits **Fit all**. Selecting another aircraft ends an active manual pass. If the aircraft are too far apart to fit in 3D, Vector switches to the map.

### Time in air

**Flight telemetry → Time in air** tracks each aircraft independently, including while plots are paused. With `EXTENDED_SYS_STATE`, it counts observed takeoff, flight, and landing time while armed. It holds the result after landing or disarming and resets on the next takeoff.

**Estimated** indicates a mid-flight connection, a telemetry gap, or altitude-based timing. Without a landing state, timing starts at 2 m above home while armed. It stops on disarm or at 1 m or lower with ground speed at most 2 m/s and vertical speed within ±0.5 m/s. Gaps are skipped. Reloading or changing sources starts a new session.

## Use multiple monitors

Select the **↗** button on the display, **Flight telemetry**, **Flight accuracy**, or **Live plots**. Open **Accuracy** in the header to find its panel. Move the new window to another monitor. To see telemetry and accuracy together, detach one side panel and the other becomes available on the dashboard.

<p>
  <img src="docs/images/telemetry-window.png" width="48%" alt="Detached telemetry window with the attitude indicator, flight timer and Dock button">
  <img src="docs/images/accuracy-window.png" width="48%" alt="Detached accuracy window showing the same aircraft approaching waypoint 8">
</p>

- **Same aircraft, several panels.** Keep the main dashboard open. Each window shares its selected aircraft or replay cursor. Select **Dock** in the pop-out, use the matching dashboard button, or close the pop-out to return the panel.
- **Different aircraft, independent views.** Open a dashboard tab per aircraft. Connect each tab to the same bridge with a different **System ID** filter, or use separate bridges. Tabs using the same source and ID share saved accuracy data.

Allow pop-ups for the viewer. Reloading the main dashboard ends the session. Background tabs may update more slowly.

## Run the Python viewer

Use the local server for **Read waypoints** and automatic reached-waypoint measurements. It monitors one aircraft per process. For an offline demo or log replay without Python, open [static/index.html](static/index.html) from a local checkout. No build step is required.

From the repository root, use Python 3.10 or newer.

```sh
python3 -m venv .venv
source .venv/bin/activate
python3 -m pip install -r requirements.txt
python3 viewer.py --source udp:127.0.0.1:14551
```

Open <http://127.0.0.1:8080>. This command waits for a local MAVLink heartbeat on UDP `14551`. With MAVProxy, run `output add 127.0.0.1:14551` in its console.

Running `python3 viewer.py` without arguments listens on **all network interfaces** on UDP `14551` and shows a demo until an autopilot heartbeat arrives. Use an explicit source for field work. Choosing a mode in **Connection** overrides automatic switching for that tab. Link loss keeps the viewer in MAVLink mode.

<details>
<summary>Change the UDP listener, use TCP or serial, or monitor several systems</summary>

In **Connection → UDP listening port**, enter a port from 1 to 65535 and select **Apply port**. Update the sender to match. The HTTP dashboard port and bind address stay the same. A failed bind preserves the existing listener.

![Python connection settings with the UDP listening port and the matching MAVProxy command](docs/images/port.png)

**Export first.** A successful change clears the track, downloaded mission, and receiver results for every tab on this server. The port change lasts until restart.

For TCP or serial, start the viewer with the appropriate source. Replace the device path and baud rate with your own.

```sh
python3 viewer.py --source tcp:127.0.0.1:5762 --system 1
python3 viewer.py --source /dev/cu.usbserial-EXAMPLE --baud 57600 --system 1
```

For two Python dashboards, use separate terminals, telemetry outputs, and dashboard ports.

```sh
python3 viewer.py --source udp:127.0.0.1:14551 --system 1 --port 8080
python3 viewer.py --source udp:127.0.0.1:14552 --system 2 --port 8081
```

To start a simulator with a dedicated output, run this from an ArduPilot checkout.

```sh
Tools/autotest/sim_vehicle.py -v ArduCopter --out=127.0.0.1:14551
```

</details>

## Measure waypoint accuracy

**Target distance** measures how far the aircraft is from a point. **Path error** measures how far it is from the route. In the example, the aircraft is still **3.48 m from WP 8** but only **0.07 m from the path**.

![Demo map with gold waypoints on a mint flight track and the accuracy panel showing target distance and path error for WP 8](docs/images/route.png)

1. Open **Accuracy**. The demo includes a reference. Use **Edit route** to paste coordinates, import CSV or QGroundControl WPL 110, add the current position, or copy the recent track. **Draw on map** appends points without height. **Fit** frames the aircraft and route.
2. Select a target and horizontal tolerance. **Nearest segment** searches the whole route. At a crossing, choose **Leg to target** to measure only the inbound leg. The first point has no inbound leg.
3. For a live or demo pass, select **Start pass** before the approach and **Stop pass** after passing the target. Position loss or a source change ends recording. The north-up target plot shows the tolerance in gold, aircraft in mint, and previous closest approaches in blue.
4. Repeat the approach with similar speed and direction. A large mean miss with a small RMS spread indicates a consistent offset. Inspect the mean east and north offsets for direction. Select **Export CSV** before replacing the route.

### Import a reference route

Use decimal degrees for latitude and longitude. The optional third column is altitude in metres relative to home.

```csv
lat,lon,alt
-35.363261,149.165230,60
-35.362200,149.166000,70
```

Import supports up to 2,000 positional points. WPL import skips home, non-positional commands, and zero-coordinate placeholders. It renumbers the remaining points in order. Only relative-altitude frames 3 and 6 supply vertical references.

<details>
<summary>How to interpret pass statistics and saved results</summary>

- Horizontal measurements use a local WGS84 approximation. The route joins waypoints with straight segments. Outside a leg, the nearest endpoint determines the distance. The reference does not model curved turns, loiters, or terrain following.
- Vertical error is the aircraft's relative altitude minus the reference height interpolated at the horizontal projection. Use a consistent home altitude. A dash means a height is unavailable.
- Manual passes sample the latest positions at up to 10 Hz, counting each position update at most once. The closest sample can miss the true closest approach. RMS, nearest-rank P95, maximum, and percentage within tolerance use horizontal path errors. With a single target, the percentage uses target distance.
- The browser stores editable routes and pass summaries locally, separately for demo and live use. Browser connections separate records by source and system ID. Python dashboards share live records across IDs. Clear old results when reusing an ID for a different aircraft.

These statistics describe reported positions. GNSS bias, estimator drift, and sampling gaps can affect them. Use independent ground truth to assess absolute accuracy.

</details>

### Read the aircraft mission

This workflow requires the [Python viewer](#run-the-python-viewer) and a two-way MAVLink connection. For a one-way feed, [import a reference route](#import-a-reference-route).

1. Wait for a heartbeat, verify the aircraft, and select **Read waypoints**. The viewer downloads the mission, opens **Accuracy**, and fits the route. The first waypoint anchors the preview if the aircraft has no position yet.
2. **Show aircraft mission** switches between the downloaded plan and your editable reference. **Follow active waypoint** tracks `MISSION_CURRENT`. Selecting a target manually turns it off. Read again after a mission change. A failed download preserves the previous plan.
3. When the autopilot reports `MISSION_ITEM_REACHED`, select the waypoint notice or expand **Reached waypoints**. The example below shows two distances for each event.

![Three simulated reached-waypoint events with their UTC times, trigger distance, closest approach and Export results button](docs/images/mission.png)

For WP 3, **At trigger** was 3.16 m when the event arrived. **Closest** was 1.05 m along the estimated flight path. The receiver refines the closest value for five seconds after the event. Wait for the ellipsis to disappear, then choose **Export results** before changing plans, vehicles, ports, or restarting.

<details>
<summary>Mission protocol, numbering, and measurement limits</summary>

Vector uses the [MAVLink mission download protocol](https://mavlink.io/en/services/mission.html) as system 253, component 190. It requests the item count and items from component 1 and acknowledges the transfer. UDP replies return to the heartbeat sender. Finish other transfers first. Links requiring authenticated requests may time out.

Downloaded plans retain mission sequence numbers, so skipping home and non-positional commands can leave gaps. Expand **Aircraft mission items** to see how each command was handled. A download supports up to 2,000 items.

**At trigger** uses the latest position no more than two seconds old. **Closest** uses receiver-rate `GLOBAL_POSITION_INT` fixes since the previous positional event, including the straight segments between them. Gaps over two seconds and jumps of 500 m or more are excluded from interpolation. The five-second refinement uses receiver time, including during accelerated SITL.

The receiver keeps up to 30,000 recent positions per leg and 2,000 results. Automatic results and manual passes against the downloaded plan are temporary. Your editable reference and its saved passes remain separate.

</details>

## Maps and terrain

Use **3D View** to orbit the aircraft, **Map** for a north-up view, and **Overview** for the full recorded flight and any visible reference route. Drag to orbit in 3D or pan on the map. Shift-drag pans in 3D. Scroll to zoom and select the crosshair to resume following.

Open the **aircraft icon** on the right to change the marker, size, fog, contours, and tile settings. The trash button clears the selected track in this tab while keeping plots, missions, and pass results.

![Display options on the simulated landscape with contours enabled, Data saver selected, and the Open tile folder button](docs/images/display.png)

| Layer | What you see |
| --- | --- |
| **Offline** | The default metric grid for telemetry or replay, and simulated terrain in the demo. No tile requests. |
| **Satellite** | Esri imagery on the map or draped over [Mapzen elevation](https://registry.opendata.aws/terrain-tiles/) in 3D. Close views can enlarge coarser imagery when detailed tiles are unavailable. |
| **Streets · 2D** | An OpenStreetMap street map. Switching back to 3D selects Satellite. |
| **Local tiles** | Your own XYZ imagery and optional elevation, available after opening a folder. |

For a slow link, choose **Map detail → Data saver**. It lowers tile resolution, reduces terrain detail, and limits simultaneous loads to four. **Full** allows eight. **Auto** reduces detail when the browser requests data savings or tile loads exceed 1.5 seconds. **Tile cache** targets 96, 128, or 256 entries in memory. Visible tiles can exceed the target. The browser may cache downloaded tiles separately. For predictable offline coverage, [prepare a local folder](#prepare-offline-tiles).

Online requests reveal the approximate viewed area and client IP to the tile providers. Vector does not send them route files or MAVLink messages. Respect the [OpenStreetMap tile policy](https://operations.osmfoundation.org/policies/tiles/), [Esri imagery credits](https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer), and [terrain attribution](https://github.com/tilezen/joerd/blob/master/docs/attribution.md).

### Prepare offline tiles

Keep a local copy of the viewer and use a browser with folder selection. Choose **Aircraft icon → Open tile folder** and select the parent folder. Use 256 × 256 XYZ Web Mercator tiles you have permission to store.

```text
flight-area/
├── imagery/{z}/{x}/{y}.jpg
└── terrarium/{z}/{x}/{y}.png
```

Imagery can also sit directly under `flight-area/{z}/{x}/{y}`. Include low zoom levels for **Overview**. Terrarium elevation is optional. Use lossless PNG tiles at zoom 13 and lower levels for wider views. Without elevation, the terrain is flat. Missing tiles stay blank. Reselect the folder after a reload.

<details>
<summary>Long flights, altitude references, and display limits</summary>

- **Overview** includes all connected tracks and can span up to 1,500 km vertically. The 3D trail keeps the most recent 1,500 detailed points, roughly ten minutes. The live map retains up to 4,096 simplified older points per aircraft. Save an onboard log for full-resolution history.
- A gap longer than 2.5 seconds or a position jump of at least 10 km starts a new segment. A large jump during initial GPS acquisition can reset the origin. The map wraps at the date line and fixes its east-west scale at the starting latitude. Distortion increases far from that latitude. Online maps cover latitudes up to 85°.
- The first valid position sets the shared origin. Where reported, mean sea level (MSL) altitudes align aircraft in 3D. Each aircraft's instruments and accuracy measurements keep its own home reference.
- Near the ground, terrain at the first fix sets the visual zero. For airborne starts the viewer infers home elevation from MSL minus relative altitude. Contours are spaced 20 m apart, with stronger lines every 100 m. **Set ground at aircraft** moves the drawn ground in this tab. **Reset** restores it. Neither changes measured altitude.
- Aircraft symbols are scaled for visibility. Imagery and elevation can be offset or outdated. Never infer terrain clearance or aircraft separation from the display.

</details>

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| **Waiting** or **Link lost** | Verify the sender, address, port, and system ID. The viewer expects an autopilot heartbeat from component 1. Without `--system`, Python selects the first autopilot. After three seconds without one, readings clear. |
| The bridge fails to connect | Check that Node.js is running, the browser's **Bridge port** matches `--port`, and local network access is allowed. Try desktop Chrome or Edge. Restart the bridge if the UDP sender changed. |
| **Live MAVLink** appears but the map or horizon is blank | Check for `GLOBAL_POSITION_INT` and `ATTITUDE`. Use **Map** if WebGL 2 is unavailable. The viewer does not request stream rates. |
| A chart has no samples | Check that the source sends that message. Motion readings expire after three seconds, GPS and battery after five. A heartbeat alone cannot populate these fields. |
| **Read waypoints** is missing or times out | Use the Python dashboard with a two-way link. For one-way forwarding, import a CSV or WPL route. |
| A parked aircraft shows a below-home warning | Check the reported home altitude and possible barometer drift in your ground station. The display can warn below −3 m at low ground speed. |
| An instrument will not open separately | Allow pop-ups for the viewer and keep the original dashboard open. |

Configure message rates at the source. Use trusted feeds. The viewer does not authenticate MAVLink signatures. Keep local listeners on `127.0.0.1` unless the sender needs network access.

## Development

The browser app lives in [static/](static/) and needs no build step. [viewer.py](viewer.py) serves the local dashboard and telemetry stream. [mission.py](mission.py) handles mission downloads and automatic waypoint measurements. See [AGENTS.md](AGENTS.md) for repository conventions.

After [installing the Python dependencies](#run-the-python-viewer), run the standard checks with Python 3.10+ and Node.js 22+.

```sh
python3 -m unittest discover -s tests
node tests/dashboard.js
node tests/analysis.js
node tests/bridge.js
```

<details>
<summary>Optional browser, serial replay, and simulator checks</summary>

For Chrome checks, install Google Chrome and Playwright Core. The first test uses simulated telemetry and an in-memory log. The second requires the local viewer on port 8080 with a valid default Canberra SITL position and internet access for map tiles.

```sh
npm install --prefix .test-sitl/ui playwright-core
node tests/monitor.js
node tests/maps.js
```

Serial replay requires a POSIX pseudo-terminal and a SITL telemetry log containing `SIMSTATE`. The simulator smoke test requires a built `build/sitl/bin/arducopter` in the supplied ArduPilot checkout and available local sockets. It starts a disarmed simulator on instance 78 in a temporary directory.

```sh
python3 tests/replay_serial.py /path/to/sitl/mav.tlog
python3 tests/sitl.py ../ardupilot-4.4.4
```

Keep local screenshots, logs, and simulator output under `.test-sitl/`. The README's published images live in [docs/images/](docs/images/).

</details>

<details>
<summary>Publish a fork on GitHub Pages</summary>

Select **Settings → Pages → Build and deployment → GitHub Actions**. Run [Deploy viewer to GitHub Pages](.github/workflows/pages.yml) on `main`. The workflow runs the Node.js checks and publishes `static/` with the license. Changes to the static site, JavaScript tests, license, or workflow on `main` trigger another deployment.

</details>

## Credits and license

The flight replay and analysis tools take inspiration from [ArduPilot UAV Log Viewer](https://github.com/ArduPilot/UAVLogViewer). Vector is available under the [MIT License](LICENSE). The bundled Three.js r169 library includes its [own MIT notice](static/vendor/LICENSE.txt).
