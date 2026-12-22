"""MAVLink viewer with on-demand waypoint reads. Run python3 viewer.py --help."""
import argparse
import io
import json
import math
import socket
import threading
import time
from collections import deque
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from mission import Download, Passes

import serial
from pymavlink import mavutil
from pymavlink.dialects.v20 import ardupilotmega as mav


class Receiver:
    def __init__(self, system=None):
        self.system = system
        self.lock = threading.Lock()
        self.reset()

    def reset(self):
        self.parser = mav.MAVLink(None)
        self.parser.robust_parsing = True
        self.data = {}
        self.position_id = 0
        self.download = Download()
        self.passes = Passes()
        self.peer = None
        self.v1 = False
        self.ardupilot = True
        self.times = {}
        self.events = deque(maxlen=60)
        self.error = None
        self.session = str(time.time_ns())

    def request_mission(self, session, now):
        with self.lock:
            if session != self.session or now-self.times.get('armed', -10) >= 3 or self.error:
                return False
            if not self.download.busy:
                self.download.start(self.system, self.ardupilot, self.v1)
            return True

    def outgoing(self, now):
        with self.lock:
            self.passes.expire(now)
            if self.download.busy and now-self.times.get('armed', -10) >= 3:
                self.download.fail('Heartbeat lost during mission read.')
            old = self.download.revision
            packet = self.download.next_packet(now)
            if old != self.download.revision:
                self.passes = Passes()
            return packet, self.peer

    def feed(self, chunk, now, peer=None):
        with self.lock:
            if self.peer is not None and self.peer != peer and now-self.times.get('armed', -10) < 3:
                return
            self.passes.expire(now)
            for m in self.parser.parse_buffer(chunk) or ():
                if m.get_srcComponent() != 1 or not m.get_srcSystem():
                    continue
                if self.system and m.get_srcSystem() != self.system:
                    continue
                kind = m.get_type()
                if kind == 'HEARTBEAT':
                    if m.autopilot == mav.MAV_AUTOPILOT_INVALID or m.type == mav.MAV_TYPE_GCS:
                        continue
                    if self.peer is not None and self.peer != peer:
                        self.reset()
                    self.peer = peer
                    self.ardupilot = m.autopilot == mav.MAV_AUTOPILOT_ARDUPILOTMEGA
                    self.v1 = m.get_msgbuf()[0] == 0xfe
                    if self.data.get('armed') != bool(m.base_mode & mav.MAV_MODE_FLAG_SAFETY_ARMED):
                        self.passes.expire(now, interrupt=True)
                    self.system = m.get_srcSystem()
                    self.update(now, mode=mavutil.mode_string_v10(m),
                                armed=bool(m.base_mode & mav.MAV_MODE_FLAG_SAFETY_ARMED),
                                vehicle=m.type)
                elif now-self.times.get('armed', -10) >= 3 or self.peer != peer:
                    continue
                elif kind in ('MISSION_COUNT','MISSION_ITEM_INT','MISSION_ITEM','MISSION_ACK'):
                    self.download.consume(m)
                elif kind == 'MISSION_CURRENT':
                    state = mav.enums['MISSION_STATE'].get(m.mission_state)
                    self.update(now, mission=m.seq,
                                missionTotal=m.total if 0 < m.total < 65535 else None,
                                missionState=state.name.removeprefix('MISSION_STATE_') if state and m.mission_state else None)
                elif kind == 'MISSION_ITEM_REACHED':
                    if m.seq in self.download.route:
                        self.passes.reached(now, m.seq, self.download.route)
                    elif not self.download.revision:
                        self.events.append([time.time()*1000, 5, f'WP {m.seq} reached · Read waypoints to measure passes'])
                elif kind == 'EXTENDED_SYS_STATE':
                    self.update(now, landedState=m.landed_state)
                elif kind == 'GLOBAL_POSITION_INT':
                    if m.lat or m.lon:
                        self.passes.position(now, m.lat/1e7, m.lon/1e7)
                        self.position_id += 1
                        self.update(now, positionId=self.position_id, lat=m.lat/1e7, lon=m.lon/1e7,
                                    alt=m.relative_alt/1000, msl=m.alt/1000,
                                    speed=math.hypot(m.vx, m.vy)/100, climb=-m.vz/100,
                                    heading=m.hdg/100 if m.hdg != 65535 else None)
                elif kind == 'ATTITUDE':
                    self.update(now, roll=math.degrees(m.roll), pitch=math.degrees(m.pitch),
                                yaw=math.degrees(m.yaw) % 360, rollRate=math.degrees(m.rollspeed),
                                pitchRate=math.degrees(m.pitchspeed), yawRate=math.degrees(m.yawspeed))
                elif kind == 'NAV_CONTROLLER_OUTPUT':
                    self.update(now, navRoll=m.nav_roll, navPitch=m.nav_pitch,
                                navXte=m.xtrack_error, navAlt=m.alt_error, wpDist=m.wp_dist)
                elif kind == 'VIBRATION':
                    self.update(now, vibeX=m.vibration_x, vibeY=m.vibration_y, vibeZ=m.vibration_z,
                                clip0=m.clipping_0, clip1=m.clipping_1, clip2=m.clipping_2)
                elif kind == 'GPS_RAW_INT':
                    self.update(now, fix=m.fix_type, hdop=None if m.eph == 65535 else m.eph/100,
                                sats=None if m.satellites_visible == 255 else m.satellites_visible)
                elif kind == 'VFR_HUD':
                    self.update(now, air=m.airspeed, throttle=m.throttle)
                elif kind == 'SYS_STATUS' or (kind == 'BATTERY_STATUS' and m.id == 0):
                    v = (m.voltage_battery if kind == 'SYS_STATUS' else
                         sum(x for x in m.voltages if x != 65535))
                    for key, value in [('volts', v/1000 if 0 < v != 65535 else None),
                                       ('amps', m.current_battery/100 if m.current_battery != -1 else None),
                                       ('battery', m.battery_remaining if m.battery_remaining >= 0 else None)]:
                        if value is not None:
                            self.update(now, **{key: value})
                elif kind == 'STATUSTEXT':
                    self.events.append([time.time()*1000, m.severity, m.text])

    def update(self, now, **fields):
        for key, value in fields.items():
            self.data[key] = value
            self.times[key] = now

    def snapshot(self, now, previous=None):
        with self.lock:
            values = {k: v for k, v in self.data.items()
                      if now-self.times[k] < (5 if k in ('volts','battery','amps','fix','sats','hdop') else 3)
                      and (not isinstance(v, float) or math.isfinite(v))}
            if 'armed' not in values:
                values.clear()
            revision = (self.session, self.download.revision, self.passes.version)
            plan = dict(completed=self.download.completed, success=self.download.success,
                        busy=self.download.busy, status=self.download.status,
                        revision=self.download.revision, version=self.passes.version)
            if not previous or previous[0] != self.session or len(previous)<4 or previous[3] != self.download.completed:
                plan['items'] = self.download.items
            if not previous or previous[:3] != revision:
                plan['results'] = [row.copy() for row in self.passes.rows]
                if not previous or previous[:2] != revision[:2]:
                    plan['route'] = list(self.download.route.values())
            return dict(data=values, system=self.system, session=self.session,
                        peer=f'{self.peer[0]}:{self.peer[1]}' if self.peer else None, plan=plan,
                        events=list(self.events), error=self.error)


def receive(rx, source, baud, udp_socket=None, stop=None):
    udp = source.startswith('udp:')
    while not stop or not stop.is_set():
        try:
            if udp:
                if udp_socket is None:
                    _, host, port = source.split(':')
                    udp_socket = bind_udp(host, int(port))
                stream, udp_socket = udp_socket, None
            elif source.startswith('tcp:'):
                _, host, port = source.split(':')
                stream = socket.create_connection((host, int(port)), timeout=4)
                stream.settimeout(.15)
            else:
                stream = serial.Serial(source, baud, timeout=0.05, write_timeout=1)
            with stream:
                with rx.lock:
                    rx.reset()
                while not stop or not stop.is_set():
                    peer = None
                    try:
                        if udp:
                            chunk, peer = stream.recvfrom(65535)
                        elif isinstance(stream, socket.socket):
                            chunk = stream.recv(65535)
                            if not chunk:
                                raise ConnectionError("TCP disconnected")
                        else:
                            chunk = stream.read(stream.in_waiting or 1)
                    except socket.timeout:
                        chunk = None
                    if stop and stop.is_set():
                        return
                    if chunk:
                        rx.feed(chunk, time.monotonic(), peer)
                    outgoing, destination = rx.outgoing(time.monotonic())
                    if outgoing:
                        if udp:
                            stream.sendto(outgoing, destination)
                        elif isinstance(stream, socket.socket):
                            stream.sendall(outgoing)
                        else:
                            stream.write(outgoing)
        except (OSError, serial.SerialException, mav.MAVError, ValueError) as exc:
            with rx.lock:
                rx.error = str(exc)
                if rx.download.busy:
                    rx.download.fail('Receiver disconnected.')
                rx.times.clear()
            if stop:
                stop.wait(2)
            else:
                time.sleep(2)


def bind_udp(host, port):
    stream = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        stream.bind((host, port))
        stream.settimeout(.15)
        return stream
    except Exception:
        stream.close()
        raise


class Listener:
    """One active telemetry source shared by all tabs on this HTTP server."""
    def __init__(self, args):
        self.lock = threading.Lock()
        self.args = args
        self.explicit = bool(args.source)
        self.start(args.source or 'udp:0.0.0.0:14551')

    def start(self, source, sock=None):
        self.source = source
        self.rx = Receiver(self.args.system)
        self.stop = threading.Event()
        self.worker = threading.Thread(target=receive, daemon=True,
            args=(self.rx, source, self.args.baud, sock, self.stop))
        self.worker.start()

    def snapshot(self, previous):
        with self.lock:
            packet = self.rx.snapshot(time.monotonic(), previous)
            packet.update(source=self.source, explicit=self.explicit,
                          udpPort=int(self.source.rsplit(':',1)[1]) if self.source.startswith('udp:') else None)
            return packet

    def change_port(self, session, port):
        if not 1 <= port <= 65535:
            raise ValueError('Choose a port between 1 and 65535.')
        with self.lock:
            if not self.source.startswith('udp:') or session != self.rx.session:
                raise ValueError('Connection changed. Reopen Connection and try again.')
            prefix, old = self.source.rsplit(':', 1)
            if int(old) == port:
                return
            if self.rx.download.busy:
                raise ValueError('Wait for the mission download to finish.')
            # Reserve the new port first. A failed bind leaves all telemetry intact.
            sock = bind_udp(prefix[4:], port)
            self.stop.set()
            self.worker.join()
            self.explicit = True
            self.start(f'{prefix}:{port}', sock)


class DashboardHandler(SimpleHTTPRequestHandler):
    def __init__(self, *params):
        super().__init__(*params, directory=str(Path(__file__).parent / 'static'))

    def send_head(self):
        # Only pages served here have the local telemetry and mission APIs.
        if self.path.split('?', 1)[0] not in ('/', '/index.html'):
            return super().send_head()
        page = (Path(self.directory) / 'index.html').read_bytes()
        page = page.replace(b'<html ', b'<html data-viewer-server ', 1)
        self.send_response(200)
        self.send_header('Content-Type', 'text/html; charset=utf-8')
        self.send_header('Content-Length', str(len(page)))
        self.send_header('Cache-Control', 'no-store')
        self.end_headers()
        return io.BytesIO(page)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source', help='udp:0.0.0.0:14551 (default, any interface), udp:127.0.0.1:14551 (local only), tcp:127.0.0.1:5762 or serial device')
    parser.add_argument('--baud', type=int, default=57600)
    parser.add_argument('--system', type=int, choices=range(1,256), metavar='ID')
    parser.add_argument('--port', type=int, default=8080)
    args = parser.parse_args()
    if args.source and args.source.startswith('udp:'):
        parts = args.source.split(':')
        if len(parts) != 3 or not parts[2].isdecimal() or not 1 <= int(parts[2]) <= 65535:
            parser.error('UDP source must be udp:HOST:PORT with a port between 1 and 65535')

    class Handler(DashboardHandler):
        def do_POST(self):
            host = self.headers.get('Host')
            if (self.path not in ('/mission/read','/connection/udp')
                    or host not in (f'127.0.0.1:{args.port}', f'localhost:{args.port}')
                    or self.headers.get('Origin') != f'http://{host}'):
                return self.send_error(403)
            session = self.headers.get('X-Viewer-Session')
            if self.path == '/connection/udp':
                port = self.headers.get('X-UDP-Port', '')
                if not port.isascii() or not port.isdecimal() or len(port)>5:
                    return self.send_error(400, 'Invalid port')
                try:
                    listener.change_port(session, int(port))
                except (ValueError, OSError) as exc:
                    self.send_response(409)
                    self.send_header('Content-Type','text/plain')
                    self.end_headers()
                    self.wfile.write(str(exc).encode())
                    return
            else:
                with listener.lock:
                    if not listener.rx.request_mission(session, time.monotonic()):
                        return self.send_error(409, 'No current heartbeat')
            self.send_response(202)
            self.end_headers()

        def do_GET(self):
            if self.path != '/events':
                return super().do_GET()
            if self.headers.get('Host') not in (f'127.0.0.1:{args.port}', f'localhost:{args.port}'):
                return self.send_error(403)
            self.send_response(200)
            self.send_header('Content-Type', 'text/event-stream')
            self.send_header('Cache-Control', 'no-store')
            self.end_headers()
            previous = None
            try:
                while True:
                    packet = listener.snapshot(previous)
                    previous = packet['session'], packet['plan']['revision'], packet['plan']['version'], packet['plan']['completed']
                    self.wfile.write(('data: '+json.dumps(packet)+'\n\n').encode())
                    self.wfile.flush()
                    time.sleep(.1)
            except OSError:
                pass

    server = ThreadingHTTPServer(('127.0.0.1', args.port), Handler)
    listener = Listener(args)
    print(f'Open http://127.0.0.1:{args.port} • Listening on {listener.source}', flush=True)
    server.serve_forever()


if __name__ == '__main__':
    main()
