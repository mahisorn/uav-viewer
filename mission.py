"""Download flight plans and measure waypoint passes using receiver-rate positions."""
import math
import time
from collections import deque

from pymavlink.dialects.v20 import ardupilotmega as mav

GCS = (253, mav.MAV_COMP_ID_MISSIONPLANNER)
POSITIONAL = {16, 17, 18, 19, 21, 22, 31, 82, 84, 85}


def waypoint(item, ardupilot):
    if (ardupilot and item.seq == 0) or item.command not in POSITIONAL:
        return None
    if item.frame not in (0, 3, 5, 6, 10, 11) or not (item.x or item.y):
        return None
    scale = 1e7 if item.get_type() == 'MISSION_ITEM_INT' else 1
    lat, lon = item.x/scale, item.y/scale
    if not (-90 <= lat <= 90 and -180 <= lon <= 180):
        return None
    alt = item.z if item.frame in (3, 6) and math.isfinite(item.z) else None
    return dict(seq=item.seq, lat=lat, lon=lon, alt=alt, command=item.command)


class Download:
    """One outstanding request. Publish the route only after the complete transfer."""
    def __init__(self):
        self.tx = mav.MAVLink(None, srcSystem=GCS[0], srcComponent=GCS[1])
        self.busy = False
        self.status = ''
        self.route = {}
        self.items = []
        self.revision = self.completed = 0
        self.success = False

    def start(self, system, ardupilot, v1):
        self.system, self.ardupilot, self.v1 = system, ardupilot, v1
        self.count = None
        self.index = self.attempts = self.deadline = 0
        self.points = {}
        self.received = []
        self.busy = True
        self.status = 'Requesting mission…'

    def fail(self, reason):
        self.busy = False
        self.status = reason
        self.completed += 1
        self.success = False

    def next_packet(self, now):
        if not self.busy or now < self.deadline:
            return None
        if self.attempts >= 4:
            self.fail('No mission reply. Check the return link or import a waypoint file.')
            return None
        if self.count is None:
            msg = self.tx.mission_request_list_encode(self.system, 1)
        elif self.index < self.count:
            request = self.tx.mission_request_int_encode if self.attempts < 2 else self.tx.mission_request_encode
            msg = request(self.system, 1, self.index)
        else:
            msg = self.tx.mission_ack_encode(self.system, 1, mav.MAV_MISSION_ACCEPTED)
            if self.points != self.route or not self.revision:
                self.revision += 1
            self.route = self.points
            self.items = self.received
            self.completed += 1
            self.success = True
            self.busy = False
            if not self.items:
                self.status = 'Aircraft returned 0 mission items. No route to display.'
            elif len(self.items) == 1 and self.items[0]['reason'] == 'Home':
                self.status = 'Aircraft returned home only (1 item). No flight waypoints.'
            elif not self.route:
                self.status = f'Received {self.count} items, none with a plottable route position.'
            else:
                self.status = f'{len(self.route)} waypoints loaded from {self.count} mission items.'
        self.attempts += 1
        self.deadline = now+1.5
        packet = msg.pack(self.tx, force_mavlink1=self.v1)
        self.tx.seq = (self.tx.seq+1) % 256
        return packet

    def consume(self, m):
        if not self.busy or not self.attempts or getattr(m, 'mission_type', 0) != 0:
            return
        if m.target_system != GCS[0] or m.target_component not in (0, GCS[1]):
            return
        kind = m.get_type()
        if kind == 'MISSION_ACK':
            if m.type:
                self.fail(f'Autopilot rejected mission read (code {m.type}).')
            return
        if kind == 'MISSION_COUNT' and self.count is None:
            if m.count > 2000:
                self.fail('Mission exceeds 2,000 items.')
                return
            self.count = m.count
        elif kind in ('MISSION_ITEM_INT','MISSION_ITEM') and self.count is not None and m.seq == self.index:
            point = waypoint(m, self.ardupilot)
            if point:
                self.points[m.seq] = point
            if point:
                reason = 'On map'
            elif self.ardupilot and m.seq == 0:
                reason = 'Home'
            elif m.command not in POSITIONAL:
                reason = 'Other command'
            elif m.frame not in (0, 3, 5, 6, 10, 11):
                reason = 'Unsupported frame'
            else:
                reason = 'No valid location'
            command = mav.enums['MAV_CMD'].get(m.command)
            name = command.name.removeprefix('MAV_CMD_') if command else str(m.command)
            self.received.append(dict(seq=m.seq, command=name, frame=m.frame, reason=reason))
            self.index += 1
        else:
            return
        self.attempts = self.deadline = 0
        self.status = f'Reading {self.index} / {self.count}…'


def offset_scale(lat):
    r = math.radians(lat)
    f = 1 - .00669437999 * math.sin(r)**2
    return (math.radians(6378137)*math.cos(r)/math.sqrt(f),
            math.radians(6335439.327)/f**1.5)


def approach(point, samples):
    """Minimum horizontal offset to a time-ordered polyline, including its endpoints."""
    east, north = offset_scale(point['lat'])
    best = previous = latest = None
    for t, lat, lon in samples:
        x = ((lon-point['lon']+180)%360-180)*east
        y = (lat-point['lat'])*north
        latest = dist = math.hypot(x, y)
        if previous:
            stamp, a, b = previous
            dx, dy = x-a, y-b
            if 0 <= t-stamp <= 2 and math.hypot(dx, dy) < 500:
                u = max(0, min(1, -(a*dx+b*dy)/(dx*dx+dy*dy or 1)))
                dist = math.hypot(a+u*dx, b+u*dy)
        best = dist if best is None else min(best, dist)
        previous = t, x, y
    return best, latest


class Passes:
    def __init__(self):
        self.track = deque(maxlen=30000)
        self.rows = deque(maxlen=2000)
        self.pending = []
        self.last = None
        self.version = 0

    def position(self, now, lat, lon):
        if abs(lat) < .001 and abs(lon) < .001:
            return
        if not (-90 <= lat <= 90 and -180 <= lon <= 180):
            return
        self.track.append((now, lat, lon))
        if self.pending:
            pair = [self.track[-2], self.track[-1]] if len(self.track)>1 else [self.track[-1]]
            for _, point, row in self.pending:
                best, _ = approach(point, pair)
                if row['closest'] is None or best < row['closest']:
                    row['closest'] = best
                    self.version += 1

    def expire(self, now, interrupt=False):
        for deadline, point, row in self.pending[:]:
            if interrupt or now >= deadline:
                row['updating'] = False
                self.pending.remove((deadline, point, row))
                self.version += 1
        if interrupt:
            self.track.clear()
            self.last = None

    def reached(self, now, seq, route):
        if self.last and self.last[0] == seq and now-self.last[1] < 2:
            return
        point = route.get(seq)
        if not point:
            return
        self.last = seq, now
        best, latest = approach(point, self.track)
        if self.track and now-self.track[-1][0] > 2:
            latest = None
        row = dict(seq=seq, time=round(time.time()*1000), trigger=latest,
                   closest=best, updating=True)
        self.rows.append(row)
        self.pending.append((now+5,point,row))
        self.version += 1
        if self.track:
            last = self.track[-1]
            self.track.clear()
            self.track.append(last)
