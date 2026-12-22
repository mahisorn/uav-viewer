import json
import math
import unittest
from viewer import Receiver, mav


def heartbeat(encoder, armed=False):
    return encoder.heartbeat_encode(mav.MAV_TYPE_QUADROTOR, mav.MAV_AUTOPILOT_ARDUPILOTMEGA,
                                    1 + 128*armed, 3, 4).pack(encoder)


class ReceiverTest(unittest.TestCase):
    def setUp(self):
        self.rx = Receiver()
        self.enc = mav.MAVLink(None, srcSystem=7, srcComponent=1)

    def test_fragmented_and_corrupt(self):
        packet = heartbeat(self.enc)
        self.rx.feed(b'noise'+packet[:-1]+bytes([packet[-1]^1]), 0)
        self.assertFalse(self.rx.data)
        for b in packet:
            self.rx.feed(bytes([b]), 0)
        self.assertEqual(self.rx.data['mode'], 'AUTO')
        self.assertFalse(self.rx.data['armed'])

    def test_isolation(self):
        self.rx.feed(heartbeat(self.enc), 0)
        self.enc.srcSystem=8
        self.rx.feed(heartbeat(self.enc, True), 1)
        self.assertFalse(self.rx.data['armed'])
        self.enc.srcSystem=7
        self.enc.srcComponent=100
        self.rx.feed(heartbeat(self.enc, True), 1)
        self.assertFalse(self.rx.data['armed'])

    def test_units_timeout_and_json(self):
        e = self.enc
        self.rx.feed(heartbeat(e, True), 0)
        self.rx.feed(e.global_position_int_encode(0,10000000,-30000000,25000,4500,300,400,-100,65535).pack(e), 0)
        self.rx.feed(e.attitude_encode(0,math.pi/2,math.nan,-math.pi/2,0,0,0).pack(e), 0)
        self.rx.feed(e.gps_raw_int_encode(0,3,0,0,0,0,0,0,0,255).pack(e),0)
        packet=self.rx.snapshot(1)
        json.dumps(packet,allow_nan=False)
        d=packet['data']
        self.assertEqual([d[k] for k in ('lat','lon','speed','alt','climb','heading','sats')],
                         [1,-3,5,4.5,1,None,None])
        self.assertAlmostEqual(d['roll'],90,places=4)
        self.assertAlmostEqual(d['yaw'],270,places=4)
        self.rx.feed(heartbeat(e),2)
        self.assertNotIn('lat', self.rx.snapshot(3.1)['data'])
        self.assertFalse(self.rx.snapshot(5)['data'])

    def test_landed_state(self):
        e = self.enc
        self.rx.feed(heartbeat(e, True), 0)
        for state in (mav.MAV_LANDED_STATE_ON_GROUND, mav.MAV_LANDED_STATE_TAKEOFF,
                      mav.MAV_LANDED_STATE_IN_AIR, mav.MAV_LANDED_STATE_LANDING):
            self.rx.feed(e.extended_sys_state_encode(0, state).pack(e), 1)
            self.assertEqual(self.rx.snapshot(1)['data']['landedState'], state)
        self.rx.feed(heartbeat(e, True), 2)
        self.assertNotIn('landedState', self.rx.snapshot(4)['data'])

    def test_v1(self):
        e=self.enc
        self.rx.feed(e.heartbeat_encode(2,3,1,3,4).pack(e,force_mavlink1=True),0)
        self.assertEqual(self.rx.system,7)

    def test_analysis_channels(self):
        e = self.enc
        self.rx.feed(heartbeat(e), 0)
        self.rx.feed(e.vibration_encode(0, 1, 2, 3, 4, 5, 6).pack(e), 0)
        self.rx.feed(e.nav_controller_output_encode(1, 2, 3, 4, 5, 6, 7, 8).pack(e), 0)
        self.rx.feed(e.attitude_encode(0, 0, 0, 0, math.pi, 0, 0).pack(e), 0)
        self.rx.feed(e.gps_raw_int_encode(0, 3, 0, 0, 0, 125, 0, 0, 0, 15).pack(e), 0)
        d = self.rx.snapshot(1)['data']
        self.assertEqual([d[k] for k in ('vibeX', 'vibeY', 'vibeZ', 'clip2', 'navRoll',
                                         'navPitch', 'navXte', 'hdop')], [1, 2, 3, 6, 1, 2, 8, 1.25])
        self.assertAlmostEqual(d['rollRate'], 180, places=4)
