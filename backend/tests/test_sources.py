"""Regression coverage for automatic discovery and attaching to a live gateway."""

import sys
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import sources
from state import SessionState


class SerialStream:
    def __init__(self, chunks):
        self.chunks = iter(chunks)
        self.in_waiting = 128

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        pass

    def read(self, size):
        return next(self.chunks, b"")


class GatewayDiscoveryTests(unittest.TestCase):
    def test_no_gateway_releases_student_port_without_passing_events(self):
        student = SerialStream([b'I student: send vote=3\n{"t":"gw","online":[]}\n'])
        with patch("serial.Serial", return_value=student), patch(
            "sources.time.monotonic", side_effect=[0, 0, sources.HEARTBEAT_DEADLINE]
        ):
            self.assertEqual(list(sources._read_port("COM42", 115200, probe=True)), [])

    def test_gateway_heartbeat_confirms_port_and_preserves_first_vote(self):
        gateway = SerialStream([
            b'{"t":"vote","node":2,"vote":"UNSURE"}\n{"t":"gw","up',
            b'time":1000,"rx":1,"ch":1,"online":[1,2,3,4]}\n',
        ])
        with patch("serial.Serial", return_value=gateway), patch(
            "sources.time.monotonic", side_effect=[0, 0, 1, 1, 4]
        ):
            state = SessionState()
            for event in sources._read_port("COM43", 115200, probe=True):
                state.apply(event, now=1)

        snap = state.snapshot(now=1)
        self.assertEqual(snap["responses"]["unsure"], 1)
        self.assertEqual(snap["devices_online"], 4)
        self.assertTrue(snap["gateway_online"])
        state.apply({"t": "gw", "online": [1, 3, 4]}, now=5)
        self.assertEqual(state.snapshot(now=5)["devices_online"], 3)


if __name__ == "__main__":
    unittest.main()
