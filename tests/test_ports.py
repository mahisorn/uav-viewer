import socket
import time
import unittest
from types import SimpleNamespace

from viewer import Listener, bind_udp, mav


def unused_port():
    with bind_udp('127.0.0.1', 0) as sock:
        return sock.getsockname()[1]


class PortTest(unittest.TestCase):
    def test_rebind(self):
        old = unused_port()
        listener = Listener(SimpleNamespace(source=f'udp:127.0.0.1:{old}', system=None, baud=57600))
        def heartbeat(port, system):
            encoder = mav.MAVLink(None, srcSystem=system, srcComponent=1)
            packet = encoder.heartbeat_encode(1,3,1,10,4).pack(encoder)
            with socket.socket(socket.AF_INET,socket.SOCK_DGRAM) as sender:
                for _ in range(50):
                    sender.sendto(packet, ('127.0.0.1', port))
                    time.sleep(.02)
                    snapshot = listener.snapshot(None)
                    if snapshot['data']:
                        self.assertEqual(snapshot['system'], system)
                        return snapshot['session']
            self.fail('No heartbeat')
        try:
            session = heartbeat(old, 7)
            with self.assertRaises(ValueError):
                listener.change_port(session, 65536)
            with self.assertRaises(ValueError):
                listener.change_port('stale', 12345)
            with bind_udp('127.0.0.1', 0) as taken:
                with self.assertRaises(OSError):
                    listener.change_port(session, taken.getsockname()[1])
            self.assertEqual(listener.snapshot(None)['session'], session)
            self.assertEqual(listener.snapshot(None)['udpPort'], old)
            new = unused_port()
            listener.change_port(session, new)
            self.assertEqual(listener.snapshot(None)['udpPort'], new)
            self.assertFalse(listener.snapshot(None)['data'])
            with bind_udp('127.0.0.1', old):
                self.assertNotEqual(heartbeat(new, 8), session)
        finally:
            listener.stop.set()
            listener.worker.join(2)
