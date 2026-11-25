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

ESPRESSIF_VID = 0x303A
RECONNECT_DELAY = 2.0


def parse_line(text: str) -> dict | None:
    """把一行文本解析成事件；不是数据行则返回 None。"""
    text = text.strip()
    if not text.startswith("{"):
        return None
    try:
        return json.loads(text)
    except json.JSONDecodeError:
        return {"t": "__bad_json__"}


def find_espressif_port() -> str | None:
    """按 Espressif 的 USB VID 找串口；找不到返回 None。"""
    from serial.tools import list_ports

    candidates = [
        p for p in list_ports.comports()
        if p.vid == ESPRESSIF_VID
    ]

    if len(candidates) == 1:
        return candidates[0].device

    if not candidates:
        return None

    devices = ", ".join(p.device for p in candidates)
    print(f"[source] 检测到多个 ESP32 串口：{devices}，请只保留一个 Gateway", flush=True)
    return None


def iter_serial(port: str | None = None, baud: int = 115200):
    """持续寻找并读取串口；断线或未插入时自动重试。"""
    import serial

    while True:
        current_port = port or find_espressif_port()

        if current_port is None:
            print("[source] 未检测到 ESP32，2 秒后重新搜索...", flush=True)
            time.sleep(RECONNECT_DELAY)
            continue

        try:
            with serial.Serial(current_port, baud, timeout=1) as ser:
                print(f"[source] 已连接 {current_port} @ {baud}", flush=True)
                buf = b""

                while True:
                    chunk = ser.read(4096)
                    if not chunk:
                        continue

                    buf += chunk
                    while b"\n" in buf:
                        line, buf = buf.split(b"\n", 1)
                        event = parse_line(line.decode("utf-8", "replace"))
                        if event is not None:
                            yield event

        except KeyboardInterrupt:
            return

        except Exception as exc:
            print(
                f"[source] 串口断开：{exc}，{RECONNECT_DELAY:.0f} 秒后重新搜索",
                flush=True
            )
            time.sleep(RECONNECT_DELAY)

            # 手动指定端口时继续尝试该端口；
            # 自动检测模式则重新扫描所有 ESP32。
            if port is not None:
                continue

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
