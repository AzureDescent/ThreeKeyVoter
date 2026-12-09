"""Exercise question boundaries independently of the wall clock and serial port."""

import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from state import SMART_GAP_S, SessionState


class TimelineTests(unittest.TestCase):
    def setUp(self):
        self.state = SessionState()

    def vote(self, now, vote="UNDERSTAND"):
        self.state.apply({"t": "vote", "node": 1, "vote": vote}, now)

    def timeline(self, now):
        return self.state.snapshot(now)["timeline"]

    def test_manual_boundary_can_split_votes_in_the_same_second(self):
        self.assertFalse(self.state.next_section(100))
        self.vote(101.1)
        self.assertTrue(self.state.next_section(101.4))
        self.vote(101.8, "UNSURE")
        timeline = self.timeline(102)
        self.assertEqual(timeline["points"], [{"at": 101, "understand": 1, "unsure": 1}])
        self.assertEqual([s["total"] for s in timeline["sections"]], [1, 1])
        self.assertEqual(timeline["sections"][0]["ended_at"], 101.4)
        self.assertEqual(timeline["sections"][1]["responses"]["unsure"], 1)

    def test_smart_waits_for_a_new_vote_after_the_gap(self):
        self.state.set_segmentation_mode("smart")
        self.state.start_session(100)
        self.vote(100 + SMART_GAP_S + 1)
        self.assertEqual(len(self.timeline(200)["sections"]), 1)
        self.assertFalse(self.state.next_section(130))
        self.vote(100 + 2 * SMART_GAP_S)
        self.assertEqual(len(self.timeline(150)["sections"]), 1)
        self.vote(100 + 3 * SMART_GAP_S, "NOT_UNDERSTAND")
        self.assertEqual([s["total"] for s in self.timeline(150)["sections"]], [2, 1])

    def test_gateway_reconnect_does_not_create_a_question(self):
        self.state.set_segmentation_mode("smart")
        heartbeat = {"t": "gw", "online": [1]}
        self.state.apply(heartbeat, 100)
        self.vote(101)
        self.state.apply(heartbeat, 125)
        self.vote(126, "UNSURE")
        self.assertEqual(len(self.timeline(126)["sections"]), 1)

    def test_end_freezes_recent_window_and_keeps_history(self):
        self.vote(100)
        self.assertEqual(self.timeline(160)["points"], [])
        self.state.next_section(161)
        self.vote(162)
        self.state.end_session(163)
        self.vote(164, "UNSURE")
        self.assertEqual(self.timeline(220)["cursor_at"], 163)
        self.assertEqual(self.timeline(220)["points"], [{"at": 162, "understand": 1}])
        self.state.start_session(221)
        self.assertEqual(self.timeline(221)["points"], [])
        history = self.state.history_snapshot()[0]
        self.assertEqual([s["total"] for s in history["sections"]], [1, 1])
        self.assertEqual(history["total"], 2)


if __name__ == "__main__":
    unittest.main()
