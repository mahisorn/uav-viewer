# Vector UAV Viewer

[Open the viewer](https://mahisorn.github.io/uav-viewer/) · [MIT license](LICENSE)

A MAVLink monitor and onboard log viewer for ArduPilot with on-demand mission downloads. The 3D track, time plots and status messages take inspiration from [UAV Log Viewer](https://ardupilot.org/copter/docs/common-uavlogviewer.html). The browser can show several aircraft on one map. Each local Python server monitors one aircraft and supports mission downloads. Optional online maps request tiles directly from the browser. Listening is passive until you click **Read waypoints**. The viewer never uploads a mission, arms, or changes modes.

## In-flight analysis

Select the aircraft, then choose **Live plots → Analyze**. Try **Navigation** to compare reported roll and pitch with the controller targets. **Rates**, **Vibration** and **GPS** provide other starting points. Search for a field and choose it under **Add field**. Select a colored field name in the table to remove it. Up to four fields share one vertical axis. Compare similar units and magnitudes for the clearest results.

- Choose a 30, 60 or 120 second window. The dashboard samples the latest telemetry about ten times per second. Slow messages may repeat and faster changes can be missed. A missing field means the source has no fresh value. The viewer never requests higher stream rates.
- Hover to inspect values. Drag across a time interval to hold and zoom the plot. **Reset zoom** returns to the full held interval. Press play to return to live updates. Navigation, flight timers and telemetry collection continue while the chart is held.
- The table reports minimum, arithmetic mean, maximum, root mean square and sample count for each visible interval. **CSV** exports the finite samples grouped by field. Live times are Unix seconds in UTC. Power is the product of reported voltage and current. Navigation errors and desired attitude come from MAVLink NAV_CONTROLLER_OUTPUT. Accuracy errors compare positions with your selected reference route.

## Post-flight analysis

Select **Flight logs** to open a separate replay tab. Choose or drop an ArduPilot DataFlash `.BIN` file (up to 512 MiB, subject to browser memory). This works on the static site, from `static/index.html` and on the Python dashboard. The replay tab opens no telemetry connection and starts on the offline grid. Files stay local. Online map layers, if enabled, request tiles for the displayed area.

1. Use **Overview** for the recorded track in blue and the recent track in mint. Choose **3D View** to follow the aircraft. Play at ¼× to 30×, scrub the slider, click the plot or select a flight event to seek. Missing positions leave gaps. Replay uses POS, falling back to GPS if POS is absent. Missing relative altitude appears as a dash and the track is drawn at zero when unavailable.
2. Compare `ATT.Roll` with `ATT.DesRoll`, or search for any available timestamped numeric field. Sensor indices distinguish channels such as `IMU[0].GyrX` and `IMU[1].GyrX`. Drag to zoom and inspect brief peaks. The graph reduces dense traces for display while retaining extrema. Statistics and CSV use all finite samples in the interval at the recorded timestamps. Log time is in seconds from the earliest indexed message.
3. **Parameters** searches the last logged value for each parameter. **Accuracy → Edit route** lets you import a temporary CSV or WPL reference and inspect errors at the playback cursor. Loading another log clears the replay reference. Your live routes and pass history are separate.

This implementation takes inspiration from [ArduPilot UAV Log Viewer](https://github.com/ArduPilot/UAVLogViewer). It reads scalar fields from the log's format definitions, with units and multipliers when recorded. Packed array data such as batch IMU samples, text logs and ground-station `.tlog` files are outside this importer. A skipped-byte count can indicate padding, incomplete packets or unsupported records. The event list is limited to 20,000 entries.

## Multiple monitors

Use the diagonal arrow on **Display**, **Flight telemetry**, **Flight accuracy** or **Live plots** to move that panel into a separate browser window. Open **Accuracy** in the header to find its panel. Detaching either side panel makes the other available at the same time. Move and resize the windows on your monitors. All panels follow the dashboard's selected aircraft or replay cursor and share one session.

Allow pop-ups if prompted. **Dock** in a window, its matching dashboard button, or closing the window returns the panel. Keep the dashboard open. Reloading it ends the session. Browser background throttling can reduce update rates.

## GitHub Pages without Python

The hosted viewer starts in **Demo flight**. Maps, plots, CSV and WPL route imports, manual accuracy passes and CSV exports run in the browser. Open **Connection** for live telemetry. Browser inputs are read-only. Use the local Python viewer below for **Read waypoints** and automatic reached-waypoint results.

Choose a source on the computer running your browser. Allow local network access if prompted. Leave **System ID** blank to show every autopilot on that stream, or enter an ID from 1 to 255 to monitor only that aircraft. Verify the source and system ID. The viewer cannot distinguish a simulator from a real aircraft.

### SITL / MAVProxy

Use a dedicated SITL session with MAVProxy and a version of pymavlink that supports `wsserver`. Install `wsproto` in the MAVProxy environment if needed (`python3 -m pip install wsproto`). In the MAVProxy console run

```text
output add wsserver:127.0.0.1:8766
```

Select **SITL / MAVProxy → Connect WebSocket**. Only one client can use this output at a time. No separate bridge is needed. The browser sends no MAVLink messages. Other clients may be able to forward commands through MAVProxy. Use the read-only bridge below if you need to isolate the source.

### Mission Planner

Connect Mission Planner to the vehicle or simulator, then select **Mission Planner → Connect WebSocket**. Compatible versions stream binary MAVLink on `ws://127.0.0.1:56781/websocket/raw`. Keep that service private. Some versions allow other clients to send commands. If the endpoint is unavailable or blocked by the browser, use UDP forwarding with the bridge below.

### Custom WebSocket

Choose **Custom WebSocket** and enter the address of a trusted endpoint that sends binary MAVLink 1 or 2 frames. Use `wss://` for remote hosts. Plain `ws://` is accepted only on loopback. JSON streams are unsupported.

### QGroundControl / UDP or TCP

Ordinary web pages cannot open raw UDP or TCP sockets. Install Node.js 22+ on the computer running the browser, download `bridge.js` from **Connection**, and run one of these commands in the download directory. From a checkout, use `node static/bridge.js` with the same arguments.

```sh
node bridge.js udp:127.0.0.1:14551
node bridge.js tcp:127.0.0.1:5762
```

For UDP, forward the ground station output to `127.0.0.1:14551`. In QGroundControl, open **Application Settings → MAVLink** and enable MAVLink forwarding to this address. For TCP, supply the address of a running MAVLink server. Choose **QGroundControl / UDP or TCP → Connect bridge**. Try desktop Chrome or Edge if your browser blocks loopback requests. Keep the terminal open. Use **Disconnect** to stop viewing and Ctrl+C to stop the bridge.

The bridge needs no npm packages. By default it serves telemetry on loopback port 8765 and accepts requests from `https://mahisorn.github.io`. For a fork or custom domain, use the command shown in **Connection**, which adds the site's origin after the source. Only allow an origin you trust, including other projects on the same origin. The UDP bridge locks to the first sender. Restart it when the sender changes or the TCP connection closes.

### Multiple aircraft and viewers

For **one combined stream**, connect once and leave **System ID** blank. Each aircraft on that stream needs a different MAVLink system ID. One ground station can forward several systems through the same UDP sender. Two separate UDP senders need separate listeners.

For **separate feeds**, run a bridge for each one in its own terminal. Give each bridge a different HTTP port (`--port`, 1–65535) and match its UDP input to the corresponding sender. For example, from the repository root run

```sh
node static/bridge.js udp:127.0.0.1:14551 --port 8765
node static/bridge.js udp:127.0.0.1:14552 --port 8767
```

1. In **Connection → QGroundControl / UDP or TCP**, set **Bridge port** to `8765` and click **Connect bridge**.
2. Reopen **Connection → Add source**, set **Bridge port** to `8767` and connect. The two aircraft can share a system ID across separate bridges. The viewer adds the port to duplicate labels. Connecting the same feed twice will show duplicate aircraft.
3. Use **Fit all** to keep aircraft with live positions in view on **3D View** or **Map**. Click a colored system button to follow that aircraft and inspect its telemetry, plots, messages and accuracy. Panning or zooming leaves **Fit all**. Clearing the path affects the selected aircraft only. Switching aircraft ends an active accuracy pass.
4. Open **Connection** to disconnect one source or all of them. A missing heartbeat marks that aircraft lost after three seconds and hides its marker. Its track remains until cleared or disconnected.

For **independent dashboards**, open a tab or window per viewer. Each can connect to its own bridge or share a bridge with different **System ID** filters. The browser remembers accuracy data by source and ID, so tabs monitoring the same aircraft share saved results.

All aircraft share a local coordinate frame. The first valid position sets the origin. The 3D view aligns reported mean sea level (MSL) altitudes to that aircraft's inferred home elevation. Instruments and accuracy calculations use each aircraft's own relative altitude. For widely separated aircraft, **Fit all** switches to the 2D map when the 3D camera cannot frame them. Use the ground station to verify separation.

### USB serial

In a browser with Web Serial support, choose the baud rate, select **Connect serial** and pick the device. No bridge is needed. Opening a serial port can reset hardware. Test on the bench first. Use trusted streams only. The browser checks MAVLink frame checksums but does not authenticate signatures.

## Run the local Python viewer

Open `static/index.html` in a browser for a self-contained synthetic flight. For the optional local server, use Python 3.10+.

```sh
python3 -m venv .venv
source .venv/bin/activate
python3 -m pip install -r requirements.txt
python3 viewer.py --source udp:0.0.0.0:14551
```

Open http://127.0.0.1:8080 in a modern browser. With an explicit source the viewer waits for a heartbeat. Without arguments it previews a **Demo flight** until the default UDP listener receives an autopilot heartbeat. Choosing a source in Connection overrides automatic switching for that page. After link loss the viewer stays on MAVLink. Use an explicit source for field work.

For multiple local Python viewers, run one process per aircraft and give each process its own dashboard and UDP ports. Forward the appropriate stream to each UDP port. For example, these two commands serve dashboards on ports 8080 and 8081.

```sh
python3 viewer.py --source udp:127.0.0.1:14551 --system 1 --port 8080
python3 viewer.py --source udp:127.0.0.1:14552 --system 2 --port 8081
```

### Changing the UDP listening port

With a UDP source, open **Connection → UDP listening port**, enter a port from 1 to 65535 and click **Apply port**. Change the output on SITL or the ground station to the same port. This affects every tab connected to that viewer server. A successful change starts a new telemetry session and clears the in-memory track, downloaded plan and waypoint results. Export results first. A failed bind keeps the previous listener. The bind address and explicit system ID are unchanged.

To set the port on startup, use `python3 viewer.py --source udp:0.0.0.0:14560`. The default is UDP 14551 on all interfaces. Use `udp:127.0.0.1:PORT` to accept only local traffic. The separate `--port 8080` flag sets the HTTP port for the dashboard. The UDP field is hidden for TCP, serial and standalone demo pages.

### SITL or a ground station

Add an output in the running MAVProxy console with `output add 127.0.0.1:14551`. Alternatively start SITL from the ArduPilot checkout with `Tools/autotest/sim_vehicle.py -v ArduCopter --out=127.0.0.1:14551`. Use a separate port for each consumer. A simulator and a real flight both appear as **Live MAVLink**. Verify the source and system ID before monitoring.

### TCP or serial

```sh
python3 viewer.py --source tcp:127.0.0.1:5762 --system 1
python3 viewer.py --source /dev/cu.usbserial-EXAMPLE --baud 57600 --system 1
```

Use the actual TCP server address or serial device. Prefer forwarding from the ground station when a port is already in use. Serial opening can toggle modem control lines, so check the setup on the bench first. Only connect trusted feeds. MAVLink signatures are not authenticated. The HTTP server listens on loopback. The default UDP listener accepts traffic from any interface, so any host that can reach this machine can feed it; use `--source udp:127.0.0.1:14551` on untrusted networks.

The source must already stream HEARTBEAT, ATTITUDE, GLOBAL_POSITION_INT and optionally VFR_HUD, GPS_RAW_INT, SYS_STATUS, BATTERY_STATUS (battery 0) and STATUSTEXT. Use the ground station to configure rates. The viewer locks onto component 1 of the first autopilot or the requested system. Restart to change IDs. No heartbeat for 3 seconds clears the readings. Individual kinematics expire after 3 seconds, GPS and battery after 5 seconds. The browser also detects a stopped event stream. Use as a secondary display alongside your primary ground station.

## Time in air

**Flight telemetry → Time in air** shows hours, minutes and seconds observed in this tab for the selected aircraft. Each aircraft keeps its own timer while you switch views or pause plots. With MAVLink `EXTENDED_SYS_STATE`, the timer includes takeoff, flight and landing while armed. It holds the final time on touchdown or disarm and resets at the next takeoff.

**Estimated** marks a mid-flight connection, a gap during flight or a flight timed using relative altitude. Without a reported landing state, the timer starts at 2 m above home while armed. It stops at 1 m or lower when ground speed is at most 2 m/s and vertical speed is within ±0.5 m/s, or on disarm. Height drift, low flights and landing away from home can affect this estimate. A dash means telemetry is unavailable. The viewer skips gaps and starts a new timer after a reload or source change.

## Read the aircraft mission before takeoff

1. Connect a two-way MAVLink stream. Wait for the heartbeat and select **Read waypoints**. The viewer downloads the mission from the connected autopilot, opens Accuracy and fits the route on the map. If the aircraft has no fix yet, the first waypoint anchors the preview. Select the crosshair to resume aircraft follow after fitting.
2. The viewer uses the [MAVLink mission download protocol](https://mavlink.io/en/services/mission.html) with system ID 253 and component 190. It requests the item count, then each item and acknowledges the transfer. It only addresses component 1 of the selected vehicle. UDP replies go to the sender of the accepted heartbeat. The viewer must be able to write back on that same connection. A one-way forwarder or a link requiring authenticated commands may time out. Use file import for these links. Close other mission transfers before reading.
3. **Show aircraft mission** switches between the downloaded plan and your separate editable route. Aircraft mission numbers are preserved, so numbers can skip non-positional commands and ArduPilot home. Only relative heights are shown in 3D. **Follow active waypoint** uses MISSION_CURRENT. Selecting a target manually turns that off. Re-read after changing the mission. A failed read leaves the previous plan in place.
4. On MISSION_ITEM_REACHED, the latest waypoint appears over the view. Click it for **Reached waypoints** and **Export results** in Accuracy. **At trigger** uses the latest reported position at receipt, at most two seconds old. **Closest** is the minimum horizontal distance to the flown path since the previous positional waypoint event, refined for five seconds of receiver time after the trigger. The ellipsis marks a provisional result. In accelerated SITL this window spans more simulated time. A dash means no usable position.
5. Distances use GLOBAL_POSITION_INT at the receiver rate and project the target onto each straight segment between consecutive fixes. Gaps over two seconds and jumps of 500 m or more are not interpolated. Up to 30,000 recent positions per leg and 2,000 results are retained. The first leg starts at mission load or arming. Results are estimates and the mission acceptance radius may be much larger than the measured miss. This automatic measurement requires a downloaded mission and explicit reached messages. Manual pass recording works independently.
6. Export results before switching vehicles, changing the downloaded route or restarting the server. Mission results are held in the local receiver session. Manual pass history for the downloaded route is temporary. Saved local references and their pass history are preserved separately.

Use the **aircraft icon** on the right edge of the view to choose a 3D model, heading arrow or dot. The size slider runs from 15% to 150% and is stored locally. The same panel turns 3D fog on or off and shows **20 m contours** on 3D terrain (the demo landscape or Satellite), with a stronger line every 100 m. Contour heights are metres relative to the 3D zero, the same reference as relative altitude, so they shift with the inferred home height and are visual context only. Contours do not appear on the flat offline grid or in Map view. Both switches are stored locally.

If a stationary aircraft reports a relative altitude more than 3 m below home, an amber line at the bottom of the view says so. This usually means home was set elsewhere or the barometer has drifted, so check the ground station. Re-arming on the ground resets home. Live sources also get **Set ground at aircraft** in the same panel. It draws the terrain, grid and track curtain at the aircraft's current reported height, for display only, and **Reset** puts the ground back at home height. Readouts, plots, contour heights and accuracy results keep the reported altitude. The shift applies to the current tab and clears on reload or a source change. In Map view the model is represented by an arrow. Use a dot or small arrow for close inspection.

## Accuracy and repeatability

1. Open **Accuracy**. A gold route is included for the demo. For your own reference use **Edit route** to paste coordinates, load CSV or QGC WPL 110, capture the aircraft position, or copy the recent track (up to two minutes). To start blank, clear the editor and save. **Draw on map** appends horizontal points. **Fit** frames the route and aircraft.
2. Select the target waypoint and tolerance. Use **Nearest segment** for the whole polyline, or **Leg to target** to avoid matching another leg at a crossing. The first waypoint has no inbound leg. Local reference targets are selected manually.
3. The target plot shows north up, a gold tolerance ring, blue closest approaches and the aircraft in mint. An arrow on the edge points to an off-plot aircraft. Select **Start pass** before approaching, then **Stop pass** after passing the target. Use comparable start and stop locations, flight direction and sample rates each time. Position loss or a source change ends recording. The plot pause button affects plots only.
4. Compare the closest approaches for the selected target. Mean miss is the average horizontal distance at closest approach. Mean east and north offsets show directional bias. RMS spread is the root mean squared distance of those points from their centroid. A small spread with a large miss means a repeatable offset. Export pass summaries as CSV. Routes and summaries persist in browser local storage, separately for demo and MAVLink. Replacing a route clears its summaries. The browser-only viewer saves each source and system ID separately. Existing live routes and passes for the matching ID are used as initial values. The Python dashboard groups live results across IDs. Clear results when reusing a source and ID for a different vehicle.

CSV example, with optional altitude in metres relative to home:

```csv
lat,lon,alt
-35.363261,149.165230,60
-35.362200,149.166000,70
```

WPL import skips home, non-positional commands and zero coordinate placeholders. Positional points are renumbered in route order. Only relative-altitude frames 3 and 6 supply vertical references. Other heights and map-drawn heights are unknown, rendered at the reference plane in 3D. The reference joins points with straight lines. There is no turn anticipation, spline, loiter or terrain model.

Horizontal distances use a local WGS84 approximation for nearby flights. Path error is the shortest horizontal distance to the selected finite segment or polyline, including endpoint distance outside a leg. Vertical error is aircraft relative altitude minus linearly interpolated reference height at the horizontal projection. Keep the same home altitude across runs. RMS, nearest-rank P95, maximum and percentage inside tolerance use horizontal path errors. With no segment, the percentage uses target distance and path statistics are blank.

The browser samples the latest position at up to 10 Hz and counts each received position update at most once per pass. Miss distance is the smallest sampled value. Sampling can miss the true closest approach. A stationary vehicle contributes samples. These measures describe the autopilot's reported position, not independently surveyed accuracy. GNSS bias, estimator drift, telemetry gaps and latency can affect them. Use independent ground truth for absolute accuracy checks.

## Long flights

Click **Overview** (the route icon on a narrow screen) to keep the entire recorded flight in view. It includes the tracks of all connected aircraft and the visible reference route or mission. **Map** and **3D View** return to aircraft follow from Overview. Dragging or zooming the map leaves automatic framing. **Accuracy → Fit** frames the route and current aircraft. The 2D map can display up to 1,500 km vertically. Actual width depends on the window.

Each aircraft keeps the latest 1,500 detailed points (roughly 10 minutes) for the 3D curtain. The 2D map also retains a simplified history of up to 4,096 older points. It preserves endpoints, simplifies bends with a 3 m tolerance and thins very complex paths further when necessary. This is a visual record for the current tab. Save a separate telemetry log for complete flight data. Clearing the path, disconnecting the source or reloading the page removes this history. The plot window stays at two minutes.

Gaps over 2.5 seconds and position jumps of 10 km or more start new segments. A large jump during initial GPS acquisition can reset the origin and track. The map uses WGS84 meridian distances, a fixed east-west scale at the initial latitude and longitude wrapping at the date line. Distortion increases far from the starting latitude. Treat the overview as a display, especially near the poles. Waypoint measurements use the reported coordinates independently of track simplification.

## Maps and terrain

Use the **Offline** dropdown beside **3D View** and **Map**.

- **Satellite** in 3D drapes Esri World Imagery over [Mapzen terrain tiles](https://registry.opendata.aws/terrain-tiles/). Rotate by dragging, zoom with the wheel and Shift-drag to pan.
- In both **3D View** and **Map**, zooming past the available satellite detail enlarges lower-resolution imagery for the same area. It may look softer at close range. The viewer checks progressively coarser tiles down to zoom level 13 for close views and up to two levels below the requested zoom for regional views.
- **Map** with Satellite gives a north-up overhead view. **Streets · 2D** opens OpenStreetMap. Switching back to 3D from Streets selects Satellite.
- **Offline** keeps the local metric grid for MAVLink or the simulated landscape for the demo. Select this to stop requesting tiles. Unavailable tiles can leave gaps. The grid remains available if the entire basemap cannot load.
- **Accuracy → Draw on map** uses the same coordinates on each basemap. Use **Fit** to frame a route. Online layers need an initial position and cover Web Mercator latitudes up to 85°.

The default is offline. Online tile requests reveal the approximate viewed area and client IP to the selected providers (Esri, AWS and/or OpenStreetMap). No MAVLink messages or route files are uploaded. The selection applies to the current tab, including source changes. Observe [OpenStreetMap's tile policy](https://operations.osmfoundation.org/policies/tiles/), [Esri imagery credits](https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer) and [terrain credits](https://github.com/tilezen/joerd/blob/master/docs/attribution.md).

For near-ground starts (within 3 m relative altitude), the terrain elevation at the first fix sets the visual zero. For airborne starts the viewer infers home MSL as reported MSL minus relative altitude. The demo uses its synthetic origin. Aircraft symbols are raised slightly near the ground for visibility. Imagery and elevation can be outdated, offset or coarse. Terrain is for visual context only. Never infer clearance or obstacle separation from this view. Accuracy calculations continue using the original telemetry and waypoint coordinates.

### Data use and caching

Open the **aircraft icon → Map detail** to adjust tile loading. **Full** prioritizes detail with up to eight simultaneous loads. **Data saver** uses one lower zoom level, skips extra 3D imagery refinement, reduces terrain mesh detail and starts up to four loads at once. **Auto** switches to Data saver when the browser signals reduced data use or a tile takes over 1.5 seconds, then reevaluates after 30 seconds. Center tiles load first. Requests outside the current view are dropped and stalled requests time out after 15 seconds.

**Tile cache** sets the in-memory target to 96, 128 (default) or 256 entries. The panel shows current loads and cached images. Visible tiles can exceed the target. Older off-screen entries are evicted first. The viewer reuses completed images between online layer changes and releases unused 3D resources. Changing the map origin, opening a local tile set or reloading resets the viewer cache. The browser may separately cache responses according to HTTP headers. Online imagery requires connectivity for uncached areas. The viewer does not bulk-download routes from the [public street](https://operations.osmfoundation.org/policies/tiles/) or [satellite](https://www.arcgis.com/home/item.html?id=10df2279f9684e4a9f6a7f08febac2a9) services.

### Local maps without internet

For offline use, keep a copy of the viewer on the computer and open `static/index.html` or run the local Python server. In browsers with folder selection, open the **aircraft icon → Open tile folder**. Choose a folder of 256 × 256 XYZ Web Mercator tiles you have permission to store. The browser reads files locally and selects **Local tiles**. Reselect the folder after a reload.

- Store imagery as `z/x/y.png`, `z/x/y.jpg` or `z/x/y.webp` directly inside the folder or under `imagery/`. Include overview zoom levels as well as close detail. Coarser imagery can fill missing higher zoom levels.
- Optionally include lossless elevation tiles in Terrarium format at `terrarium/z/x/y.png`. Normal 3D views use elevation zoom 13. Wider 3D views may need lower levels.
- With no elevation folder the viewer shows imagery on flat ground. Missing coverage can leave gaps. The local layer never fetches missing tiles from the internet.

## Display and tests

Drag to orbit, Shift-drag to pan, scroll to zoom and use the crosshair to toggle follow. The trash icon below it clears the drawn flight path in this tab only. Plots, the downloaded mission, waypoint results and pass history are kept, and the button is disabled while a pass is recording. Offline live 3D uses a local grid at relative altitude zero. The map is a north-up metric plot centered initially on the first position. Neither provides terrain clearance. Aircraft models are symbolic and scaled for visibility. The synthetic landscape appears only in the demo. WebGL 2 is required for 3D. Three.js r169 is bundled as a classic script under its MIT license.

```sh
python3 -m unittest discover -s tests
node tests/dashboard.js
node tests/analysis.js
node tests/bridge.js
python3 tests/replay_serial.py /path/to/sitl/mav.tlog
python3 tests/sitl.py ../ardupilot-4.4.4
```

The dashboard test uses a mock browser and renderer. The analysis test generates binary fixtures to check decoding, statistics and seeking. The bridge test runs two bridges concurrently on temporary loopback ports. The serial replay test needs a POSIX pseudo-terminal and a SITL log containing SIMSTATE. The live smoke test requires local sockets and a built ArduCopter binary. It starts a disarmed quad in a temporary directory on instance 78 with simulator file logging disabled, checks position and attitude through UDP and the HTTP event stream, then stops both processes.


For an optional offline Chrome test, install Playwright Core with `npm install --prefix .test-sitl/ui playwright-core` and run `node tests/monitor.js`. It uses simulated telemetry and an in-memory log to exercise pop-outs, docking, replay isolation, zoom and export.

For an optional online browser test, run the viewer against the default Canberra SITL with a valid fix, install Playwright Core with `npm install --prefix .test-sitl/ui playwright-core` and run `node tests/maps.js` with Google Chrome installed. The test uses a fresh browser profile, downloads tiles for the test location and writes screenshots under `.test-sitl/ui`.

## Publishing a fork

In **Settings → Pages → Build and deployment**, choose **GitHub Actions**. Run **Deploy viewer to GitHub Pages** from Actions on `main`. The workflow tests the dashboard and bridge and publishes only `static/`. Subsequent changes to that directory on `main` redeploy automatically.

## License

Vector UAV Viewer is available under the [MIT License](LICENSE). The bundled Three.js library retains its [own MIT notice](static/vendor/LICENSE.txt).
