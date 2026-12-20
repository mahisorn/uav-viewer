import unittest
from mission import GCS, Passes, approach, mav
from viewer import Receiver


class MissionReadTest(unittest.TestCase):
    def setUp(self):
        self.rx = Receiver()
        self.plane = mav.MAVLink(None, srcSystem=12, srcComponent=1)
        self.reader = mav.MAVLink(None)
        self.peer = ('127.0.0.1', 19001)
        self.send(self.plane.heartbeat_encode(1, 3, 1, 10, 4))

    def send(self, msg, t=0):
        self.rx.feed(msg.pack(self.plane), t, self.peer)

    def read(self, kind, now=0):
        buf, address = self.rx.outgoing(now)
        self.assertEqual(address, self.peer)
        msg = self.reader.parse_char(buf)
        self.assertEqual(msg.get_type(), kind)
        self.assertEqual((msg.target_system, msg.target_component), (12, 1))
        return msg

    def begin(self):
        self.assertTrue(self.rx.request_mission(self.rx.session, 0))
        self.read('MISSION_REQUEST_LIST')

    def test_atomic_read_and_sequence_numbers(self):
        self.assertIsNone(self.rx.outgoing(0)[0])
        self.assertFalse(self.rx.request_mission('different session', 0))
        self.begin()
        self.send(self.plane.mission_count_encode(42, 0, 5))
        self.assertIsNone(self.rx.outgoing(.2)[0])
        self.send(self.plane.mission_count_encode(*GCS, 5))
        for seq, command in enumerate([16,22,16,178,16]):
            self.assertEqual(self.read('MISSION_REQUEST_INT').seq, seq)
            self.send(self.plane.mission_item_int_encode(
                *GCS, seq, 3, command, 0, 1, 0, 0, 0, 0,
                0 if seq==1 else 143000000, 0 if seq==1 else -104000000, 71))
            self.assertEqual(self.rx.download.route, {})
        self.read('MISSION_ACK')
        plan=self.rx.snapshot(.3)['plan']
        self.assertEqual([p['seq'] for p in plan['route']],[2,4])
        self.assertEqual(plan['route'][0]['lat'],14.3)
        self.assertFalse(plan['busy'])
        self.send(self.plane.mission_current_encode(2))
        self.send(self.plane.global_position_int_encode(0,143000000,-104000000,0,0,0,0,0,0))
        self.send(self.plane.mission_item_reached_encode(2))
        state=self.rx.snapshot(.3, (self.rx.session,1,0))
        self.assertNotIn('route',state['plan'])
        self.assertEqual(state['data']['mission'],2)
        self.assertEqual(state['plan']['results'][0]['closest'],0)

    def test_empty(self):
        self.begin()
        self.send(self.plane.mission_count_encode(*GCS,0))
        self.read('MISSION_ACK')
        self.assertTrue(self.rx.download.success)
        self.assertFalse(self.rx.download.route)
        self.assertIn('0 mission items', self.rx.download.status)

    def test_home_only(self):
        self.begin()
        self.send(self.plane.mission_count_encode(*GCS,1))
        self.read('MISSION_REQUEST_INT')
        self.send(self.plane.mission_item_int_encode(*GCS,0,0,16,0,1,0,0,0,0,133000000,995000000,32))
        self.read('MISSION_ACK')
        plan=self.rx.snapshot(.3)['plan']
        self.assertIn('home only',plan['status'])
        self.assertEqual(plan['items'][0]['reason'],'Home')
        self.assertFalse(plan['route'])

    def test_timeout_preserves_previous_route(self):
        self.rx.download.route={2:dict(lat=1,lon=2)}
        self.begin()
        for now in (1.6,3.2,4.8,6.4):
            self.send(self.plane.heartbeat_encode(1,3,1,10,4),now)
            self.rx.outgoing(now)
        self.assertFalse(self.rx.download.busy)
        self.assertIn('No mission reply',self.rx.download.status)
        self.assertIn(2,self.rx.download.route)

    def test_stale_heartbeat(self):
        self.assertFalse(self.rx.request_mission(self.rx.session, 4))

    def test_wrong_peer_does_not_redirect_read(self):
        self.rx.feed(self.plane.heartbeat_encode(1,3,1,10,4).pack(self.plane),
                     .1, ('127.0.0.1',19002))
        self.begin()


class PassTest(unittest.TestCase):
    def test_interpolation_and_gaps(self):
        wp=dict(lat=1,lon=1)
        best,latest=approach(wp,[(0,1,.9999),(1,1,1.0001)])
        self.assertAlmostEqual(best,0)
        self.assertGreater(latest,11)
        best,_=approach(wp,[(0,1,.9999),(5,1,1.0001)])
        self.assertGreater(best,11)

    def test_reached_before_closest_and_duplicate(self):
        passes=Passes()
        route={7:dict(lat=1,lon=1)}
        passes.position(0,1,.9999)
        passes.reached(.1,7,route)
        passes.reached(.2,7,route)
        self.assertEqual(len(passes.rows),1)
        row=passes.rows[0]
        self.assertEqual(row['trigger'],row['closest'])
        passes.position(1,1,.99999)
        self.assertLess(row['closest'],2)
        self.assertGreater(row['trigger'],11)
        passes.expire(5.2)
        passes.position(6,1,1)
        self.assertGreater(row['closest'],1)
        self.assertFalse(row['updating'])

    def test_no_fix(self):
        passes=Passes()
        passes.reached(0,3,{3:dict(lat=1,lon=1)})
        self.assertIsNone(passes.rows[0]['closest'])
        self.assertIsNone(passes.rows[0]['trigger'])
