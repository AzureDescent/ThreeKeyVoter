#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
三键投票器 · PC 后端 · 数据来源
================================

两种来源，产出同一种东西：串口事件 dict。

- 串口：真实网关板（需要硬件）
- 回放：录好的 JSON Lines 文件（没有硬件时也能开发和演示）

回放文件格式就是串口原始输出里以 '{' 开头的行，一行一条，例如
backend/tests/sample-40s.jsonl。
"""

from __future__ import annotations

import json
import time
from collections import deque

ESPRESSIF_VID = 0x303A
CH343_USB_ID = (0x1A86, 0x55D3)
RECONNECT_DELAY = 2.0
HEARTBEAT_DEADLINE = 3.0
MAX_LINE_BYTES = 4096


def parse_line(text: str) -> dict | None:
    """把一行文本解析成事件；不是数据行则返回 None。"""
    text = text.strip()
    if not text.startswith("{"):
        return None
    try:
        event = json.loads(text)
        return event if isinstance(event, dict) else {"t": "__bad_json__"}
    except json.JSONDecodeError:
        return {"t": "__bad_json__"}


def gateway_candidates() -> list[str]:
    """原生 USB 和板载 CH343 都可能是学生端，必须继续等网关心跳。"""
    from serial.tools import list_ports

    return [p.device for p in sorted(list_ports.comports())
            if p.vid == ESPRESSIF_VID or (p.vid, p.pid) == CH343_USB_ID]


def is_gateway_heartbeat(event: dict) -> bool:
    return (
        event.get("t") == "gw"
        and type(event.get("uptime")) is int
        and type(event.get("rx")) is int
        and type(event.get("ch")) is int
        and isinstance(event.get("online"), list)
        and all(type(node) is int and 1 <= node <= 255 for node in event["online"])
    )


def _read_port(port: str, baud: int, probe: bool):
    import serial

    ser = serial.Serial(baudrate=baud, timeout=0.2)
    ser.port = port
    ser.dtr = ser.rts = False
    with ser:
        confirmed = not probe
        deadline = time.monotonic() + HEARTBEAT_DEADLINE
        pending = deque(maxlen=64)
        buf = b""
        discard_line = False
        while not probe or time.monotonic() < deadline:
            chunk = ser.read(ser.in_waiting or 1)
            if not chunk:
                continue
            *lines, tail = (buf + chunk).split(b"\n")
            if len(tail) > MAX_LINE_BYTES:
                buf = b""
                discard_tail = True
            else:
                buf = tail
                discard_tail = discard_line and not lines

            for index, line in enumerate(lines):
                if len(line) > MAX_LINE_BYTES or (index == 0 and discard_line):
                    continue
                event = parse_line(line.decode("utf-8", "replace"))
                if event is None:
                    continue
                if is_gateway_heartbeat(event):
                    deadline = time.monotonic() + HEARTBEAT_DEADLINE
                    if not confirmed:
                        confirmed = True
                        print(f"[source] 网关已连接 {port} @ {baud}", flush=True)
                        yield from pending
                        pending.clear()
                if confirmed:
                    yield event
                elif event.get("t") in ("node", "vote", "control"):
                    pending.append(event)
            discard_line = discard_tail


def iter_serial(port: str | None = None, baud: int = 115200):
    """持续寻找并读取网关串口；断线或心跳中断后重新扫描。"""
    import serial

    while True:
        for candidate in ([port] if port else gateway_candidates()):
            try:
                yield from _read_port(candidate, baud, probe=port is None)
            except (OSError, serial.SerialException) as exc:
                print(f"[source] {candidate}: {exc}", flush=True)
        time.sleep(RECONNECT_DELAY)

def iter_replay(path: str, interval: float = 0.05):
    """按固定间隔回放录制文件，跑完即结束（服务继续用最后的状态对外提供）。"""
    print(f"[source] 回放 {path}（间隔 {interval * 1000:.0f} ms）", flush=True)
    with open(path, encoding="utf-8") as f:
        for line in f:
            event = parse_line(line)
            if event is not None:
                yield event
                time.sleep(interval)
    print("[source] 回放结束", flush=True)
