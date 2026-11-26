#!/bin/bash

set -u

# Project root
PROJECT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd "$PROJECT_DIR"

APP_URL="http://127.0.0.1:8000"
VENV_DIR="$PROJECT_DIR/.venv"
LOG_FILE="$PROJECT_DIR/launcher/backend.log"
PID_FILE="$PROJECT_DIR/launcher/backend.pid"

echo "=================================="
echo "       ThreeKeyVoter Launcher"
echo "=================================="

# Check Python
if ! command -v python3 >/dev/null 2>&1; then
    echo "[ERROR] Python 3 not found."
    read -p "Press Enter to exit..."
    exit 1
fi

# Create virtual environment if needed
if [ ! -x "$VENV_DIR/bin/python" ]; then
    echo "[Setup] Creating Python environment..."
    python3 -m venv "$VENV_DIR"
fi

PYTHON="$VENV_DIR/bin/python"

# Install dependencies
echo "[Setup] Checking dependencies..."
"$PYTHON" -m pip install -r backend/requirements.txt

if [ $? -ne 0 ]; then
    echo "[ERROR] Failed to install dependencies."
    read -p "Press Enter to exit..."
    exit 1
fi

# Check whether backend is already running
if curl -fsS "$APP_URL/health" >/dev/null 2>&1; then
    echo "[Launcher] Backend is already running."
else
    echo "[Launcher] Starting Backend..."
    nohup "$PYTHON" backend/server.py > "$LOG_FILE" 2>&1 &
    echo $! > "$PID_FILE"

    # Wait for backend
    READY=0
    for i in {1..30}; do
        if curl -fsS "$APP_URL/health" >/dev/null 2>&1; then
            READY=1
            break
        fi
        sleep 1
    done

    if [ "$READY" -ne 1 ]; then
        echo "[ERROR] Backend did not start."
        echo "Check log: $LOG_FILE"
        read -p "Press Enter to exit..."
        exit 1
    fi
fi

echo "[Launcher] Opening Dashboard..."
open "$APP_URL"

echo "[Launcher] ThreeKeyVoter is running."
