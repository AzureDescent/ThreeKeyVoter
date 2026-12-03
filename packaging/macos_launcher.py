
import sys
import threading
import webbrowser
from pathlib import Path
import tkinter as tk

import uvicorn

# Project paths
if getattr(sys, "frozen", False):
    BASE_DIR = Path(sys._MEIPASS)
else:
    BASE_DIR = Path(__file__).resolve().parent.parent
    sys.path.insert(0, str(BASE_DIR / "backend"))

import server as backend


class ThreeKeyVoterLauncher:

    def __init__(self, root):
        self.root = root
        self.root.title("ThreeKeyVoter")
        self.root.geometry("360x220")
        self.root.resizable(False, False)

        self.server = None
        self.server_thread = None
        self.serial_started = False

        tk.Label(
            root,
            text="ThreeKeyVoter",
            font=("Arial", 20, "bold")
        ).pack(pady=20)

        self.status = tk.Label(
            root,
            text="Server stopped",
            fg="gray"
        )
        self.status.pack(pady=5)

        tk.Button(
            root,
            text="Start Dashboard",
            width=22,
            command=self.start
        ).pack(pady=8)

        tk.Button(
            root,
            text="Stop Server",
            width=22,
            command=self.stop
        ).pack(pady=5)

        root.protocol("WM_DELETE_WINDOW", self.close)

    def start(self):
        if self.server_thread and self.server_thread.is_alive():
            webbrowser.open("http://127.0.0.1:8000")
            return

        if not self.serial_started:
            events = backend.sources.iter_serial(None, 115200)
            threading.Thread(
                target=backend._pump,
                args=(events,),
                daemon=True
            ).start()
            self.serial_started = True

        config = uvicorn.Config(
            backend.app,
            host="127.0.0.1",
            port=8000,
            log_level="warning"
        )

        self.server = uvicorn.Server(config)

        self.server_thread = threading.Thread(
            target=self.server.run,
            daemon=True
        )
        self.server_thread.start()

        self.status.config(text="Starting server...", fg="orange")
        self.root.after(1500, self.open_dashboard)

    def open_dashboard(self):
        if self.server_thread and self.server_thread.is_alive():
            self.status.config(text="Server running", fg="green")
            webbrowser.open("http://127.0.0.1:8000")
        else:
            self.status.config(text="Server failed to start", fg="red")

    def stop(self):
        if self.server:
            self.server.should_exit = True
            self.status.config(text="Server stopping...", fg="orange")
            self.root.after(1000, self.check_stopped)

    def check_stopped(self):
        if self.server_thread and self.server_thread.is_alive():
            self.root.after(500, self.check_stopped)
        else:
            self.status.config(text="Server stopped", fg="gray")
            self.server = None
            self.server_thread = None
    def close(self):
        self.stop()
        self.root.destroy()


if __name__ == "__main__":
    root = tk.Tk()
    app = ThreeKeyVoterLauncher(root)
    root.mainloop()
