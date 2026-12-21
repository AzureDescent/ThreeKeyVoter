
const API_BASE_URL = "http://127.0.0.1:8000";
const WS_BASE_URL = "ws://127.0.0.1:8000";

async function apiRequest(endpoint, options = {}) {
    try {
        const response = await fetch(
            `${API_BASE_URL}${endpoint}`,
            {
                headers: {
                    "Content-Type": "application/json",
                    ...options.headers
                },
                ...options
            }
        );

        if (!response.ok) {
            throw new Error(`HTTP Error: ${response.status}`);
        }

        return await response.json();

    } catch (error) {
        console.error("API Request Failed:", error);
        throw error;
    }
}

async function getHealth() {
    return await apiRequest("/health");
}

async function getClassrooms() {
    return await apiRequest("/classrooms");
}

async function getDevices() {
    return await apiRequest("/devices");
}

async function getDataRecords() {
    return await apiRequest("/data");
}

// WebSocket connection
function connectWebSocket(onMessage, onStatusChange) {
    let socket = null;
    let reconnectTimer = null;
    let manuallyClosed = false;

    function connect() {
        if (manuallyClosed) return;

        socket = new WebSocket(`${WS_BASE_URL}/ws`);

        socket.onopen = () => {
            console.log("WebSocket connected");
            onStatusChange?.("connected");
        };

        socket.onmessage = (event) => {
            try {
                const message = JSON.parse(event.data);
                onMessage?.(message);
            } catch (error) {
                console.error("WebSocket message error:", error);
            }
        };

        socket.onerror = (error) => {
            console.error("WebSocket error:", error);
        };

        socket.onclose = () => {
            console.log("WebSocket disconnected");
            onStatusChange?.("disconnected");

            if (!manuallyClosed) {
                reconnectTimer = setTimeout(connect, 3000);
            }
        };
    }

    connect();

    return {
        close() {
            manuallyClosed = true;
            clearTimeout(reconnectTimer);

            if (socket) {
                socket.close();
            }
        }
    };
}
