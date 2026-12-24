
document.addEventListener("DOMContentLoaded", () => {
    const testButton = document.getElementById("testConnection");
    const table = document.getElementById("transmissionTable");

    const lastUpdate = document.getElementById("lastUpdate");
    const acknowledgement = document.getElementById("serverAcknowledgement");

    const totalDataCount = document.getElementById("totalDataCount");
    const todayDataCount = document.getElementById("todayDataCount");
    const deviceCountElement = document.getElementById("deviceCount");

    const serverEndpoint = document.getElementById("serverEndpoint");
    const serverStatus = document.getElementById("serverStatus");
    const connectionStatus = document.getElementById("connectionStatus");
    const sendingStatus = document.getElementById("sendingStatus");
    const syncStatus = document.getElementById("syncStatus");

    const params = new URLSearchParams(window.location.search);

    const requestedClassroomCode = params.get("classroom");
    const requestedDeviceCode = params.get("device");

    let classroom = null;
    let device = null;
    let transmissionTimer = null;
    let deviceSocket = null;
    let sending = false;

    function getCurrentTime() {
        return new Date().toLocaleTimeString("zh-CN", {
            hour12: false
        });
    }

    function formatTime(value) {
        if (!value) return "--:--:--";

        const date = new Date(value);

        if (Number.isNaN(date.getTime())) return value;

        return date.toLocaleTimeString("zh-CN", {
            hour12: false
        });
    }

    function setServerStatus(online) {
        serverStatus.innerHTML = online
            ? '<span class="status-dot"></span> 服务器在线'
            : '<span class="status-dot"></span> 服务器连接失败';

        connectionStatus.textContent = online
            ? "连接成功"
            : "连接失败";
    }

    function renderRecords(records) {
        table.innerHTML = "";

        const deviceRecords = records
            .filter(record =>
                Number(record.device_id) === Number(device.id)
            )
            .sort((a, b) => b.id - a.id);

        if (deviceRecords.length === 0) {
            table.innerHTML = `
                <tr>
                    <td colspan="5">暂无传输记录</td>
                </tr>
            `;
            return;
        }

        deviceRecords.slice(0, 10).forEach(record => {
            const row = document.createElement("tr");

            const values = [
                formatTime(record.created_at),
                device.device_code,
                record.data_type || "--",
                JSON.stringify(record.data_content || {}),
                "已送达"
            ];

            values.forEach((value, index) => {
                const cell = document.createElement("td");
                cell.textContent = value;

                if (index === 4) {
                    const status = document.createElement("span");
                    status.className = "delivery-success";
                    status.textContent = value;
                    cell.textContent = "";
                    cell.appendChild(status);
                }

                row.appendChild(cell);
            });

            table.appendChild(row);
        });
    }

    function updateOverview(records, devices) {
        const deviceRecords = records.filter(
            record =>
                Number(record.device_id) === Number(device.id)
        );

        const today = new Date().toLocaleDateString("en-CA", {
            timeZone: "Asia/Shanghai"
        });

        const todayRecords = deviceRecords.filter(record => {
            if (!record.created_at) return false;

            return new Date(
                record.created_at.endsWith("Z")
                    ? record.created_at
                    : record.created_at + "Z"
            ).toLocaleDateString("en-CA", {
                timeZone: "Asia/Shanghai"
            }) === today;
        });

        totalDataCount.textContent = deviceRecords.length;
        todayDataCount.textContent = todayRecords.length;

        const classroomDevices = devices.filter(
            item =>
                Number(item.classroom_id) === Number(classroom.id)
        );

        deviceCountElement.textContent = classroomDevices.length;

        if (deviceRecords.length > 0) {
            const latest = deviceRecords.reduce((a, b) =>
                a.id > b.id ? a : b
            );

            lastUpdate.textContent = formatTime(latest.created_at);
            acknowledgement.textContent = formatTime(latest.created_at);
        }
    }

    async function loadTerminalData() {
        const [records, devices] = await Promise.all([
            getDataRecords(),
            getDevices()
        ]);

        updateOverview(records, devices);
        renderRecords(records);
    }

    async function sendData() {
        if (!device || sending) return;

        sending = true;
        sendingStatus.textContent = "正在发送数据";

        try {
            await apiRequest("/data", {
                method: "POST",
                body: JSON.stringify({
                    device_code: device.device_code,
                    data_type: "test",
                    data_content: {
                        message: "教室终端测试数据",
                        value: 100,
                        unit: "count"
                    }
                })
            });

            const time = getCurrentTime();

            lastUpdate.textContent = time;
            acknowledgement.textContent = time;

            sendingStatus.innerHTML =
                '<span class="status-dot"></span> 数据发送成功';

            syncStatus.textContent = "· 数据已同步至中央服务器";

            await loadTerminalData();

            console.log("数据发送成功");

        } catch (error) {
            console.error("数据发送失败:", error);

            sendingStatus.textContent = "数据发送失败";
            syncStatus.textContent = "· 同步失败，请检查服务器";
        } finally {
            sending = false;
        }
    }

    // 接收其他设备发уулсан шинэ өгөгдөл
    function handleWebSocketMessage(message) {
        if (message.event !== "new_data") return;

        console.log("收到实时数据:", message);

        loadTerminalData().catch(error => {
            console.error("实时数据刷新失败:", error);
        });
    }

    async function initializeTerminal() {
        try {
            const [health, classrooms, devices] = await Promise.all([
                getHealth(),
                getClassrooms(),
                getDevices()
            ]);

            if (health.status !== "online") {
                throw new Error("服务器不可用");
            }

            classroom = requestedClassroomCode
                ? classrooms.find(
                item => item.classroom_code === requestedClassroomCode
            )
            : classrooms[0];

            if (!classroom) {
                throw new Error("未找到对应教室");
            }

            device = requestedDeviceCode
                ? devices.find(
                    item =>
                        item.device_code === requestedDeviceCode &&
                        Number(item.classroom_id) === Number(classroom.id)
                )
                : devices.find(
                    item => Number(item.classroom_id) === Number(classroom.id)
                );

            if (!device) {
                throw new Error("未找到对应设备");
            }

            serverEndpoint.textContent =
                API_BASE_URL.replace(/^https?:\/\//, "");

            setServerStatus(true);

            // 建立实时连接
            deviceSocket = connectWebSocket(
                handleWebSocketMessage,
                status => {
                    console.log("终端 WebSocket 状态:", status);
                }
            );

            await loadTerminalData();
            await sendData();

            // 每20秒发送一次数据，避免设备被误判为离线
            if (!transmissionTimer) {
                transmissionTimer = setInterval(sendData, 20000);
            }

        } catch (error) {
            console.error("终端初始化失败:", error);

            setServerStatus(false);

            table.innerHTML = `
                <tr>
                    <td colspan="5">无法连接服务器，请检查设备和教室配置。</td>
                </tr>
            `;
        }
    }

    testButton.addEventListener("click", async () => {
        testButton.disabled = true;
        testButton.textContent = "正在测试...";

        try {
            const result = await getHealth();

            if (result.status !== "online") {
                throw new Error("服务器状态异常");
            }

            setServerStatus(true);
            testButton.textContent = "✓ 连接成功";

        } catch (error) {
            setServerStatus(false);
            testButton.textContent = "连接失败";
        }

        testButton.disabled = false;

        setTimeout(() => {
            testButton.textContent = "↻ 测试连接";
        }, 2000);
    });

    initializeTerminal();
});
