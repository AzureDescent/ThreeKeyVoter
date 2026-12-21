import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from state import SessionState


class TeacherControlTests(unittest.TestCase):
    def test_physical_start_and_end_share_the_existing_voting_session(self):
        state = SessionState()
        start = {"t": "control", "action": "start"}
        end = {"t": "control", "action": "end"}
        vote = {"t": "vote", "node": 1, "vote": "UNDERSTAND", "seq": 1}
        state.apply(end, now=9)
        self.assertEqual(state.snapshot(now=9)["state"], "idle")
        state.apply(start, now=10)
        state.apply(vote, now=11)
        state.apply(start, now=12)
        self.assertEqual(state.snapshot(now=12)["total"], 1)
        self.assertEqual(state.snapshot(now=12)["session_id"], 1)
        state.apply(end, now=13)
        state.apply(end, now=14)
        state.apply(vote, now=15)
        self.assertEqual(state.snapshot(now=15)["state"], "ended")
        self.assertEqual(state.snapshot(now=15)["total"], 1)
        self.assertEqual(len(state.history_snapshot()), 1)
        state.apply(start, now=16)
        self.assertEqual(state.snapshot(now=16)["state"], "voting")
        self.assertEqual(state.snapshot(now=16)["session_id"], 2)
        self.assertEqual(state.snapshot(now=16)["total"], 0)


if __name__ == "__main__":
    unittest.main()
