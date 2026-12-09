
#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
三键投票器 · PC 后端

职责：从网关串口读事件 → 聚合成状态 → 用 HTTP 提供给前端。
"""

from __future__ import annotations

import argparse
import csv
import io
import sys
import threading
import time
from pathlib import Path
from typing import Literal

import uvicorn
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response
from fastapi.staticfiles import StaticFiles

import sources
from state import SessionState


# Windows 控制台默认可能不是 UTF-8，中文日志会乱码
if sys.platform == "win32":
    try:
        sys.stdout.reconfigure(encoding="utf-8")
        sys.stderr.reconfigure(encoding="utf-8")
    except Exception:
        pass


STATE = SessionState()
_STATE_LOCK = threading.Lock()
_STARTED_AT = time.time()

app = FastAPI(title="ThreeKeyVoter Backend", version="0.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)


@app.get("/state")
def get_state() -> dict:
    """当前状态快照。"""
    with _STATE_LOCK:
        return STATE.snapshot()


@app.post("/start")
def start_session() -> dict:
    """开始新一轮投票。"""
    with _STATE_LOCK:
        STATE.start_session()
        return STATE.snapshot()


@app.post("/end")
def end_session() -> dict:
    """结束当前投票并保存历史记录。"""
    with _STATE_LOCK:
        STATE.end_session()
        return STATE.snapshot()


@app.post("/timeline/mode")
def set_segmentation_mode(mode: Literal["manual", "smart"]) -> dict:
    with _STATE_LOCK:
        STATE.set_segmentation_mode(mode)
        return STATE.snapshot()


@app.post("/timeline/next")
def next_section() -> dict:
    with _STATE_LOCK:
        if not STATE.next_section():
            raise HTTPException(status_code=409, detail="Manual segmentation requires an active round")
        return STATE.snapshot()


@app.get("/history")
def get_history() -> list:
    """返回当前程序运行期间的历史记录。"""
    with _STATE_LOCK:
        return STATE.history_snapshot()


@app.get("/history.csv")
def export_history_csv() -> Response:
    """导出历史记录为 CSV 文件。"""

    history = get_history()

    output = io.StringIO()
    writer = csv.writer(output)

    writer.writerow([
        "Session ID",
        "End Time",
        "Total Votes",
        "Understand",
        "Unsure",
        "Not Understand",
    ])

    for item in history:
        responses = item.get("responses", {})

        writer.writerow([
            item.get("session_id", ""),
            item.get("ended_at", ""),
            item.get("total", 0),
            responses.get("understand", 0),
            responses.get("unsure", 0),
            responses.get("not_understand", 0),
        ])

    # UTF-8 BOM：让 Excel 正确识别编码
    csv_content = "\ufeff" + output.getvalue()

    return Response(
        content=csv_content,
        media_type="text/csv",
        headers={
            "Content-Disposition": 'attachment; filename="history.csv"'
        },
    )


@app.get("/health")
def health() -> dict:
    """检查服务器是否正常运行。"""
    return {
        "ok": True,
        "uptime": int(time.time() - _STARTED_AT),
    }


# 前端页面
if getattr(sys, "frozen", False):
    BASE_DIR = Path(sys._MEIPASS)
else:
    BASE_DIR = Path(__file__).resolve().parent.parent

FRONTEND_DIR = BASE_DIR / "frontend"

app.mount(
    "/",
    StaticFiles(directory=str(FRONTEND_DIR), html=True),
    name="frontend",
)


def _pump(events) -> None:
    """后台线程：把数据来源的事件持续喂给状态机。"""
    for event in events:
        with _STATE_LOCK:
            STATE.apply(event)


def main() -> int:
    ap = argparse.ArgumentParser(
        description="三键投票器 PC 后端"
    )

    ap.add_argument(
        "--serial",
        help="串口号，例如 COM5；不填则按心跳自动识别网关",
    )
    ap.add_argument("--baud", type=int, default=115200)
    ap.add_argument(
        "--replay",
        help="回放录制文件（没有硬件时用）",
    )
    ap.add_argument(
        "--replay-interval",
        type=float,
        default=0.05,
        help="回放时每条事件之间的间隔（秒）",
    )
    ap.add_argument(
        "--host",
        default="127.0.0.1",
        help="监听地址；要让别的机器访问就用 0.0.0.0",
    )
    ap.add_argument("--port", type=int, default=8000)

    args = ap.parse_args()

    if args.replay:
        events = sources.iter_replay(
            args.replay,
            args.replay_interval,
        )
    else:
        events = sources.iter_serial(
            args.serial,
            args.baud,
        )

    threading.Thread(
        target=_pump,
        args=(events,),
        daemon=True,
    ).start()

    print(
        f"[server] http://{args.host}:{args.port}/state",
        flush=True,
    )

    uvicorn.run(
        app,
        host=args.host,
        port=args.port,
        log_level="warning",
    )

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
