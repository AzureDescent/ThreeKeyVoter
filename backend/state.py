
#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
ThreeKeyVoter - PC Backend - State Aggregation

串口事件（vote / node / gw）聚合成前端需要的状态。
"""

from __future__ import annotations

import time
from datetime import datetime, timedelta, timezone


# 串口层使用大写枚举，HTTP 层使用小写
VOTE_KEYS = {
    "UNDERSTAND": "understand",
    "UNSURE": "unsure",
    "NOT_UNDERSTAND": "not_understand",
}

# 超过 3 秒没有收到 Gateway 心跳，认为 Gateway 离线
GATEWAY_TIMEOUT_S = 3.0
TIMELINE_WINDOW_S = 60
SMART_GAP_S = 15

TZ = timezone(timedelta(hours=8))


class SessionState:
    """一次课堂反馈的完整状态。"""

    def __init__(self) -> None:
        self.session_id = 1
        self.status = "idle"  # idle | voting | ended

        self._nodes: dict[int, dict] = {}

        self._responses = {
            key: 0 for key in VOTE_KEYS.values()
        }

        self._gateway_last_seen = 0.0
        self._updated_at = 0.0
        self._segmentation_mode = "manual"
        self._sections: list[dict] = []
        self._vote_seconds: dict[int, dict[str, int]] = {}
        self._last_vote_at: float | None = None
        self._ended_at: float | None = None

        # 当前程序运行期间的历史记录
        self._history = []

        self._dropped = {
            "bad": 0,
            "unknown": 0,
            "after_end": 0,
        }

    # -------------------------
    # Event processing
    # -------------------------

    def apply(self, event: dict, now: float | None = None) -> None:
        """Process one serial event."""

        now = time.time() if now is None else now
        kind = event.get("t")

        if kind == "vote":
            self._apply_vote(event, now)

        elif kind == "control":
            action = event.get("action")
            if action == "start":
                if self.status != "voting":
                    self.start_session(now)
            elif action == "end":
                self.end_session(now)
            else:
                self._dropped["bad"] += 1

        elif kind == "node":
            self._apply_node(event, now)

        elif kind == "gw":
            if self._gateway_timed_out(now):
                self._last_vote_at = None
            self._gateway_last_seen = now
            online = event.get("online")
            if isinstance(online, list):
                online_ids = {node for node in online if type(node) is int and node > 0}
                for node_id in online_ids:
                    self._node(node_id)
                for node_id, record in self._nodes.items():
                    record["online"] = node_id in online_ids
            self._updated_at = now

        else:
            self._dropped["unknown"] += 1

    def _node(self, node_id: int) -> dict:
        return self._nodes.setdefault(
            node_id,
            {
                "online": False,
                "count": 0,
            }
        )

    def _apply_vote(self, event: dict, now: float) -> None:

        key = VOTE_KEYS.get(event.get("vote"))

        if key is None:
            self._dropped["bad"] += 1
            return

        if self.status == "ended":
            self._dropped["after_end"] += 1
            return

        if self.status == "idle":
            self.status = "voting"
            self._open_section(now)

        node_id = event.get("node")

        if node_id is not None:
            rec = self._node(int(node_id))
            rec["online"] = True
            rec["count"] += 1

        self._responses[key] += 1
        if (
            self._segmentation_mode == "smart"
            and self._last_vote_at is not None
            and now - self._last_vote_at >= SMART_GAP_S
            and not self._gateway_timed_out(now)
        ):
            self._open_section(now)
        self._sections[-1]["responses"][key] += 1
        self._last_vote_at = now

        second = int(now)
        for expired in [at for at in self._vote_seconds if at <= second - TIMELINE_WINDOW_S]:
            del self._vote_seconds[expired]
        bucket = self._vote_seconds.setdefault(second, {})
        bucket[key] = bucket.get(key, 0) + 1
        self._updated_at = now

    def _apply_node(self, event: dict, now: float) -> None:

        node_id = event.get("node")

        if node_id is None:
            self._dropped["bad"] += 1
            return

        rec = self._node(int(node_id))

        rec["online"] = bool(event.get("online"))

        if event.get("count") is not None:
            rec["count"] = int(event["count"])

        self._updated_at = now

    # -------------------------
    # Session control
    # -------------------------

    def _gateway_timed_out(self, now: float) -> bool:
        return self._gateway_last_seen > 0 and now - self._gateway_last_seen >= GATEWAY_TIMEOUT_S

    def _open_section(self, now: float) -> None:
        if self._sections:
            self._sections[-1]["ended_at"] = now
        self._sections.append({
            "number": len(self._sections) + 1,
            "started_at": now,
            "ended_at": None,
            "responses": dict.fromkeys(VOTE_KEYS.values(), 0),
        })

    def _section_summaries(self) -> list[dict]:
        return [
            {**section, "responses": dict(section["responses"]),
             "total": sum(section["responses"].values())}
            for section in self._sections
        ]

    def set_segmentation_mode(self, mode: str) -> None:
        if self._segmentation_mode != mode:
            self._segmentation_mode = mode
            self._last_vote_at = None

    def next_section(self, now: float | None = None) -> bool:
        if self.status != "voting" or self._segmentation_mode != "manual":
            return False
        self._open_section(time.time() if now is None else now)
        return True

    def start_session(self, now: float | None = None) -> None:

        now = time.time() if now is None else now

        if self.status != "idle":
            self.session_id += 1

        self.status = "voting"

        self._responses = {
            key: 0 for key in VOTE_KEYS.values()
        }
        self._sections.clear()
        self._vote_seconds.clear()
        self._last_vote_at = None
        self._ended_at = None
        self._open_section(now)

        for rec in self._nodes.values():
            rec["count"] = 0

        self._updated_at = now

    def end_session(self, now: float | None = None) -> None:

        # Зөвхөн идэвхтэй санал хураалтыг History-д хадгална
        if self.status != "voting":
            return

        now = time.time() if now is None else now

        responses = dict(self._responses)
        self._sections[-1]["ended_at"] = now
        self._ended_at = now

        # Дууссан санал хураалтын мэдээллийг хадгалах
        self._history.append({
            "session_id": self.session_id,
            "ended_at": datetime.fromtimestamp(
                now,
                tz=TZ
            ).isoformat(timespec="seconds"),
            "total": sum(responses.values()),
            "responses": responses,
            "sections": self._section_summaries(),
        })

        self.status = "ended"
        self._updated_at = now

    def history_snapshot(self) -> list:
        """Return current runtime history."""
        return list(self._history)

    # -------------------------
    # State snapshot
    # -------------------------

    def snapshot(self, now: float | None = None) -> dict:

        now = time.time() if now is None else now

        # Check Gateway heartbeat
        gateway_online = (
            self._gateway_last_seen > 0
            and not self._gateway_timed_out(now)
        )

        # Gateway offline means all nodes are offline
        gateway_available = (
            self._gateway_last_seen == 0 or gateway_online
        )

        online = sum(
            1
            for rec in self._nodes.values()
            if rec["online"] and gateway_available
        )

        ts = self._updated_at or now
        cursor = self._ended_at if self._ended_at is not None else now

        return {
            "session_id": self.session_id,
            "state": self.status,

            "devices_online": online,

            "responses": dict(self._responses),

            "total": sum(self._responses.values()),

            "gateway_online": gateway_online,
            "timeline": {
                "mode": self._segmentation_mode,
                "smart_gap": SMART_GAP_S,
                "window": TIMELINE_WINDOW_S,
                "cursor_at": cursor,
                "points": [
                    {"at": second, **bucket}
                    for second, bucket in self._vote_seconds.items()
                    if int(cursor) - TIMELINE_WINDOW_S < second <= int(cursor)
                ],
                "sections": self._section_summaries(),
            },

            "nodes": [
                {
                    "node": node_id,
                    "online": rec["online"] and gateway_available,
                    "count": rec["count"],
                }
                for node_id, rec in sorted(self._nodes.items())
            ],

            "dropped": dict(self._dropped),

            "updated_at": datetime.fromtimestamp(
                ts,
                tz=TZ
            ).isoformat(timespec="seconds"),
        }
