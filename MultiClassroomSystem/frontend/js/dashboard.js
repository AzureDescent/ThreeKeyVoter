
document.addEventListener("DOMContentLoaded", async () => {
    const totalClassroomsEl = document.getElementById("total-classrooms");
    const onlineClassroomsEl = document.getElementById("online-classrooms");
    const offlineClassroomsEl = document.getElementById("offline-classrooms");
    const totalDevicesEl = document.getElementById("total-devices");
    const classroomTable = document.getElementById("classroom-table");

    const serverStatus = document.querySelector(".server-status");
    const networkStatus = document.querySelector(".server-reachable");
    const networkAddress = document.querySelector(".server-address strong");
    const dateLabel = document.getElementById("date-label");
    const currentDate = document.getElementById("current-date");
    const tableFooter = document.querySelector(".table-footer");

    let isLoading = false;

    function updateDate() {
        const now = new Date();

        const date = now.toLocaleDateString("zh-CN", {
            year: "numeric",
            month: "long",
            day: "numeric",
            timeZone: "Asia/Shanghai"
        });

        const weekday = now.toLocaleDateString("zh-CN", {
            weekday: "long",
            timeZone: "Asia/Shanghai"
        });

        if (dateLabel) dateLabel.textContent = date;
        if (currentDate) currentDate.textContent = `${date} ${weekday}`;
    }

    // 统一处理服务器时间
    function parseServerTime(value) {
        if (!value) return null;

        let normalized = String(value).trim();

        if (
            !normalized.endsWith("Z") &&
            !/[+-]\d{2}:\d{2}$/.test(normalized)
        ) {
            normalized += "Z";
        }

        const date = new Date(normalized);

        return Number.isNaN(date.getTime()) ? null : date;
    }

    // 显示上海时间
    function formatTime(value) {
        const date = parseServerTime(value);

        if (!date) return "暂无记录";

        return date.toLocaleTimeString("zh-CN", {
            timeZone: "Asia/Shanghai",
            hour12: false
        });
    }

    // 计算距离现在的时间
    function timeAgo(value) {
        const date = parseServerTime(value);

        if (!date) return "暂无记录";

        const seconds = Math.max(
            0,
            Math.floor((Date.now() - date.getTime()) / 1000)
        );

        if (seconds < 60) return "刚刚";
        if (seconds < 3600) {
            return `${Math.floor(seconds / 60)} 分钟前`;
        }
        if (seconds < 86400) {
            return `${Math.floor(seconds / 3600)} 小时前`;
        }

        return `${Math.floor(seconds / 86400)} 天前`;
    }

    // 比较两条记录的时间
    function compareRecordTime(a, b) {
        const timeA = parseServerTime(a.created_at)?.getTime() ?? 0;
        const timeB = parseServerTime(b.created_at)?.getTime() ?? 0;

        return timeB - timeA;
    }

    // 更新实时数据图表
    function updateDataChart(records) {
        const line = document.getElementById("chart-line");
        const area = document.getElementById("chart-area");
        const labels = document.getElementById("chart-labels");

        if (!line || !area || !labels) return;

        const now = Date.now();
        const points = 7;
        const interval = 10 * 60 * 1000;
        const counts = Array(points).fill(0);

        records.forEach(record => {
            const time = parseServerTime(record.created_at);
            if (!time) return;

            const diff = now - time.getTime();

            if (diff < 0 || diff >= points * interval) return;

            const index = points - 1 - Math.floor(diff / interval);
            counts[index]++;
        });

        const maxValue = Math.max(...counts, 1);

        const coordinates = counts.map((count, index) => ({
            x: index * (700 / (points - 1)),
            y: 125 - (count / maxValue) * 100
        }));

        const linePath = coordinates
            .map((point, index) =>
                `${index === 0 ? "M" : "L"}${point.x},${point.y}`
            )
            .join(" ");

        line.setAttribute("d", linePath);

        area.setAttribute(
            "d",
            `${linePath} L700,150 L0,150 Z`
        );

        labels.innerHTML = "";

        coordinates.forEach((point, index) => {
            const time = new Date(
                now - (points - 1 - index) * interval
            );

            const label = document.createElement("span");

            label.textContent = time.toLocaleTimeString("zh-CN", {
                hour: "2-digit",
                minute: "2-digit",
                timeZone: "Asia/Shanghai"
            });

            labels.appendChild(label);
        });
    }

    function setServerStatus(online) {
        if (serverStatus) {
            serverStatus.innerHTML = online
                ? '<span class="status-dot"></span>服务器运行正常'
                : '<span class="status-dot"></span>服务器连接失败';
        }

        if (networkStatus) {
            networkStatus.innerHTML = online
                ? '<span class="status-dot"></span>服务器连接正常'
                : '<span class="status-dot"></span>服务器连接失败';
        }
    }

    function showError(message) {
        classroomTable.innerHTML = "";

        const row = document.createElement("tr");
        const cell = document.createElement("td");

        cell.colSpan = 6;
        cell.textContent = message;

        row.appendChild(cell);
        classroomTable.appendChild(row);
    }

    // 通用 JSON 数据显示
    function formatRecordData(record) {
        if (!record) return "暂无数据";

        let content = record.data_content;

        if (typeof content === "string") {
            try {
                content = JSON.parse(content);
            } catch {
                return content || "暂无数据";
            }
        }

        if (content && typeof content === "object") {
            return JSON.stringify(content);
        }

        return String(content ?? "暂无数据");
    }

    // 创建安全的表格单元格
    function createCell(value) {
        const cell = document.createElement("td");
        cell.textContent = value;
        return cell;
    }

    async function loadDashboard() {
        if (isLoading) return;

        isLoading = true;

        try {
            const [health, classrooms, devices, records] =
                await Promise.all([
                    getHealth(),
                    getClassrooms(),
                    getDevices(),
                    getDataRecords()
                ]);

            setServerStatus(health.status === "online");

            // 更新实时数据图表
            updateDataChart(records);

            // 更新基础统计
            const onlineCount = classrooms.filter(
                classroom => classroom.status === "online"
            ).length;

            const offlineCount = classrooms.length - onlineCount;

            totalClassroomsEl.textContent = classrooms.length;
            onlineClassroomsEl.textContent = onlineCount;
            offlineClassroomsEl.textContent = offlineCount;
            totalDevicesEl.textContent = devices.length;

            // 在线教室百分比
            const percentage = classrooms.length
                ? Math.round((onlineCount / classrooms.length) * 100)
                : 0;

            const onlineDescription = document.querySelector(
                "#online-classrooms + small"
            );

            if (onlineDescription) {
                onlineDescription.textContent =
                    `占教室总数的 ${percentage}%`;
            }

            const deviceDescription = document.querySelector(
                "#total-devices + small"
            );

            if (deviceDescription) {
                deviceDescription.textContent =
                    `已登记设备共 ${devices.length} 台`;
            }

            if (networkAddress) {
                networkAddress.textContent = "127.0.0.1:8000";
            }

            // 每台设备找到最新一条数据
            const latestByDevice = {};

            records.forEach(record => {
                const deviceId = Number(record.device_id);

                if (!latestByDevice[deviceId]) {
                    latestByDevice[deviceId] = record;
                    return;
                }

                const currentTime =
                    parseServerTime(record.created_at)?.getTime() ?? 0;

                const previousTime =
                    parseServerTime(
                        latestByDevice[deviceId].created_at
                    )?.getTime() ?? 0;

                if (currentTime > previousTime) {
                    latestByDevice[deviceId] = record;
                }
            });

            // 更新教室列表
            classroomTable.innerHTML = "";

            if (classrooms.length === 0) {
                showError("暂无已注册的教室");
            } else {
                classrooms.forEach(classroom => {
                    const classroomDevices = devices.filter(
                        device =>
                            Number(device.classroom_id) ===
                            Number(classroom.id)
                    );

                    const classroomRecords = classroomDevices
                        .map(device => ({
                            device,
                            record: latestByDevice[Number(device.id)]
                        }))
                        .filter(item => item.record)
                        .sort((a, b) =>
                            compareRecordTime(
                                a.record,
                                b.record
                            )
                        );

                    const latest = classroomRecords[0]?.record;

                    const isOnline = classroom.status === "online";

                    const row = document.createElement("tr");

                    // 教室名称
                    const nameCell = document.createElement("td");

                    const name = document.createElement("strong");
                    name.textContent = classroom.name;

                    const code = document.createElement("small");
                    code.textContent = classroom.classroom_code;

                    nameCell.appendChild(name);
                    nameCell.appendChild(document.createElement("br"));
                    nameCell.appendChild(code);

                    row.appendChild(nameCell);

                    // 教室状态
                    const statusCell = document.createElement("td");

                    const status = document.createElement("span");
                    status.className = `status ${
                        isOnline ? "online" : "offline"
                    }`;

                    status.textContent = isOnline ? "● 在线" : "● 离线";

                    statusCell.appendChild(status);
                    row.appendChild(statusCell);

                    // 设备数量
                    row.appendChild(
                        createCell(`${classroomDevices.length} 台设备`)
                    );

                    // 最近更新时间
                    row.appendChild(
                        createCell(
                            latest
                                ? timeAgo(latest.created_at)
                                : "暂无记录"
                        )
                    );

                    // 最新通用数据
                    row.appendChild(
                        createCell(formatRecordData(latest))
                    );

                    // 操作
                    row.appendChild(createCell("›"));

                    classroomTable.appendChild(row);
                });
            }

            // 最近同步时间
            const latestRecord = records
                .filter(record => record.created_at)
                .sort(compareRecordTime)[0];

            if (tableFooter) {
                tableFooter.textContent = latestRecord
                    ? `最近同步时间：${formatTime(latestRecord.created_at)} · 数据来自中央服务器`
                    : "暂无数据同步记录";
            }

            updateDate();

        } catch (error) {
            console.error("Dashboard loading error:", error);

            setServerStatus(false);
            showError("无法获取服务器数据，请检查服务器连接。");

        } finally {
            isLoading = false;
        }
    }

    updateDate();

    await loadDashboard();

    // 每5秒同步一次中央服务器数据
    setInterval(loadDashboard, 5000);
});
