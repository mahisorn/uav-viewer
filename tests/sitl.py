"""Run a local, disarmed ArduCopter SITL to viewer smoke test."""
import json
import socket
import subprocess
import sys
import tempfile
import time
import urllib.request
from pathlib import Path

project = Path(__file__).resolve().parents[1]
ardupilot = Path(sys.argv[1] if len(sys.argv)>1 else '../ardupilot-4.4.4').resolve()
binary = ardupilot/'build/sitl/bin/arducopter'
params = ardupilot/'Tools/autotest/default_params/copter.parm'


def available_port(kind):
    with socket.socket(socket.AF_INET,kind) as sock:
        sock.bind(('127.0.0.1',0))
        return sock.getsockname()[1]


def stop(process):
    process.terminate()
    try:
        process.wait(timeout=4)
    except subprocess.TimeoutExpired:
        process.kill()
        process.wait()


def test():
    udp = available_port(socket.SOCK_DGRAM)
    http = available_port(socket.SOCK_STREAM)
    with tempfile.TemporaryDirectory() as folder:
        config = Path(folder)/'streams.parm'
        config.write_text('SR0_POSITION 5\nSR0_EXTRA1 10\nSR0_EXT_STAT 2\nSR0_EXTRA2 5\nLOG_BACKEND_TYPE 0\n')
        cmd = [str(binary), '-I','78','-M','quad','--disable-fgview',
               '--defaults',f'{params},{config}', '--serial1=none','--serial2=none',
               f'--serial0=udpclient:127.0.0.1:{udp}']
        sim = subprocess.Popen(cmd,cwd=folder)
        try:
            viewer = subprocess.Popen([sys.executable,str(project/'viewer.py'),'--port',str(http),
                                       '--source',f'udp:127.0.0.1:{udp}'])
            try:
                url=f'http://127.0.0.1:{http}'
                for attempt in range(50):
                    if sim.poll() is not None or viewer.poll() is not None:
                        raise RuntimeError('SITL or viewer exited during startup')
                    try:
                        stream=urllib.request.urlopen(url+'/events',timeout=5)
                        break
                    except OSError:
                        time.sleep(.1)
                else:
                    raise TimeoutError('Viewer failed to start')
                with stream:
                    deadline=time.monotonic()+60
                    for line in stream:
                        if time.monotonic()>deadline:
                            raise TimeoutError('Missing SITL position or attitude')
                        if not line.startswith(b'data: '):
                            continue
                        packet=json.loads(line[6:])
                        if packet['error']:
                            raise RuntimeError(packet['error'])
                        d=packet['data']
                        if {'armed','mode','roll','pitch','lat','lon','alt'}<=d.keys():
                            print('PASS · live ArduCopter → UDP → viewer → HTTP', d)
                            return
                    raise RuntimeError('Viewer closed the stream')
            finally:
                stop(viewer)
        finally:
            stop(sim)


if __name__=='__main__':
    test()
