"""Start the local voting dashboard and open the default browser."""

import argparse
import socket
import sys
import threading
import time
import webbrowser
from pathlib import Path

import uvicorn

if not getattr(sys, "frozen", False):
    sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "backend"))

import server as backend


def open_dashboard(server: uvicorn.Server, url: str) -> None:
    while not server.started:
        if server.should_exit:
            return
        time.sleep(0.05)
    if not webbrowser.open(url):
        print(f"[launcher] 请在浏览器打开 {url}", flush=True)


def main() -> int:
    parser = argparse.ArgumentParser(description="ThreeKeyVoter Windows dashboard")
    source = parser.add_mutually_exclusive_group()
    source.add_argument("--serial", help="手动指定串口，用于排查问题")
    source.add_argument("--replay", type=Path, help="回放 JSONL，用于离线测试")
    args = parser.parse_args()
    if args.replay and not args.replay.is_file():
        parser.error(f"回放文件不存在：{args.replay}")

    with socket.socket() as listener:
        listener.bind(("127.0.0.1", 0))
        port = listener.getsockname()[1]
        url = f"http://127.0.0.1:{port}/"
        config = uvicorn.Config(backend.app, host="127.0.0.1", port=port,
                                log_level="warning", loop="asyncio",
                                http="h11", ws="none", lifespan="off")
        server = uvicorn.Server(config)
        events = (backend.sources.iter_replay(args.replay)
                  if args.replay else backend.sources.iter_serial(args.serial))
        threading.Thread(target=backend._pump, args=(events,), daemon=True).start()
        threading.Thread(target=open_dashboard, args=(server, url), daemon=True).start()
        print(f"[launcher] {url}  关闭本窗口可退出。", flush=True)
        server.run(sockets=[listener])
    return 0 if server.started else 1


if __name__ == "__main__":
    raise SystemExit(main())
