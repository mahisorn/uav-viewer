"""Replay an existing SITL .tlog over a POSIX pseudo-terminal, at accelerated speed."""
import json
import os
import pty
import sys
import threading
import time
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from viewer import Receiver, mavutil, receive

rx = Receiver()
master, slave = pty.openpty()
before = rx.session
worker = threading.Thread(target=receive, args=(rx, os.ttyname(slave), 57600), daemon=True)
worker.start()
deadline = time.monotonic()+3
while before == rx.session:
    if time.monotonic() > deadline:
        raise RuntimeError(rx.error or 'serial open timeout')
    time.sleep(.01)
recording = mavutil.mavlink_connection(sys.argv[1])
seen=set()
sim_count=0
peak=0
while True:
    packet=recording.recv_match()
    if not packet:
        break
    if packet.get_type() == 'SIMSTATE':
        sim_count+=1
    if packet.get_type() == 'BAD_DATA':
        continue
    buf=packet.get_msgbuf()
    while buf:
        buf=buf[os.write(master, buf):]
    if packet.get_type()=='HEARTBEAT':
        snapshot=rx.snapshot(time.monotonic())
        json.dumps(snapshot,allow_nan=False)
        d=snapshot['data']
        if 'mode' in d:
            seen.add(d['mode'])
        peak=max(peak,d.get('alt',0))
        if len(sys.argv)>2 and d.get('armed') and d.get('alt',0)>5:
            Path(sys.argv[2]).write_text(json.dumps(snapshot))
time.sleep(.2)
end=rx.snapshot(time.monotonic())
assert sim_count and seen and 'roll' in end['data'] and 'lat' in end['data'], end['error']
assert not rx.snapshot(time.monotonic()+4)['data']
print('PASS',sim_count,'SIMSTATE messages, modes',sorted(seen),'max sampled relative altitude',peak)
