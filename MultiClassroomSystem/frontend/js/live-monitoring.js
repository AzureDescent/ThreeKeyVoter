
const searchInput = document.getElementById("monitorSearch");
const statusFilter = document.getElementById("monitorFilter");
const tableBody = document.getElementById("monitorTableBody");

let classrooms = [];
let devices = [];
let records = [];

let refreshTimer = null;
let isLoading = false;
let monitoringSocket = null;

// HTML хамгаалалт
function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[char]);
}

// 时间格式化
function formatTime(value) {
    if (!value) return "暂无记录";

    let timeValue = value;

    // 时区信息缺失时，按 UTC 时间解析
    if (
        typeof timeValue === "string" &&
        !timeValue.endsWith("Z") &&
        !/[+-]\d{2}:\d{2}$/.test(timeValue)
    ) {
        timeValue += "Z";
    }

    const date = new Date(timeValue);

    if (isNaN(date.getTime())) return "暂无记录";

    return date.toLocaleString("zh-CN", {
        timeZone: "Asia/Shanghai"
    });
}
// 更新统计数据
function updateStatistics() {
    const total = classrooms.length;

    const online = classrooms.filter(
        item => item.status === "online"
    ).length;

    const offline = total - online;

    document.getElementById("totalClassrooms").textContent = total;
    document.getElementById("onlineClassrooms").textContent = online;
    document.getElementById("offlineClassrooms").textContent = offline;
    document.getElementById("syncRate").textContent = "—";
}

// 获取设备最新记录
function getLatestRecord(deviceId) {
    if (!deviceId) return null;

    return records
        .filter(record =>
            Number(record.device_id) === Number(deviceId)
        )
        .sort((a, b) => {
            return new Date(b.created_at) - new Date(a.created_at);
        })[0] || null;
}

// 获取数据内容，用于搜索
function getRecordSearchText(record) {
    if (!record) return "";

    return [
        record.data_type || "",
        JSON.stringify(record.data_content || {})
    ].join(" ").toLowerCase();
}

// 生成实时监控数据
function renderMonitoring() {
    const keyword = searchInput.value.trim().toLowerCase();
    const selectedStatus = statusFilter.value;

    const rows = [];

    classrooms.forEach(classroom => {
        const classroomDevices = devices.filter(
            device => Number(device.classroom_id) === Number(classroom.id)
        );

        if (classroomDevices.length === 0) {
            rows.push({
                classroom,
                device: null,
                record: null
            });
        } else {
            classroomDevices.forEach(device => {
                rows.push({
                    classroom,
                    device,
                    record: getLatestRecord(device.id)
                });
            });
        }
    });

    const filteredRows = rows.filter(item => {
        const classroomName = (
            item.classroom.name || ""
        ).toLowerCase();

        const classroomCode = (
            item.classroom.classroom_code || ""
        ).toLowerCase();

        const deviceCode = (
            item.device?.device_code || ""
        ).toLowerCase();

        const recordText = getRecordSearchText(item.record);

        const matchesSearch =
            classroomName.includes(keyword) ||
            classroomCode.includes(keyword) ||
            deviceCode.includes(keyword) ||
            recordText.includes(keyword);

        const matchesStatus =
            selectedStatus === "all" ||
            item.classroom.status === selectedStatus;

        return matchesSearch && matchesStatus;
    });

    tableBody.innerHTML = "";

    if (filteredRows.length === 0) {
        tableBody.innerHTML = `
            <tr>
                <td colspan="5" style="text-align:center; padding:30px;">
                    没有找到符合条件的数据
                </td>
            </tr>
        `;
    } else {
        filteredRows.forEach(item => {
            const classroom = item.classroom;
            const device = item.device;
            const record = item.record;

            const isOnline = classroom.status === "online";

            const statusText = isOnline ? "在线" : "离线";
            const statusClass = isOnline ? "online" : "offline";

            let syncText = "等待数据";

            if (record) {
                syncText = `已接收：${record.data_type || "未知类型"}`;
            }

            const lastUpdated = record
                ? formatTime(record.created_at)
                : "暂无记录";

            const row = document.createElement("tr");

            row.dataset.status = statusClass;

            row.innerHTML = `
                <td>${escapeHTML(classroom.name || "未命名教室")}</td>
                <td>${device ? escapeHTML(device.device_code) : "暂无设备"}</td>
                <td>
                    <span class="status ${statusClass}">
                        ${statusText}
                    </span>
                </td>
                <td>${escapeHTML(syncText)}</td>
                <td>${escapeHTML(lastUpdated)}</td>
            `;

            tableBody.appendChild(row);
        });
    }

    document.getElementById("monitorCount").textContent =
        `共 ${filteredRows.length} 条设备与教室信息`;
}

// 搜索和筛选
searchInput.addEventListener("input", renderMonitoring);
statusFilter.addEventListener("change", renderMonitoring);

// 从服务器加载初始数据
async function loadMonitoringData() {
    if (isLoading) return;

    isLoading = true;

    try {
        const results = await Promise.all([
            getClassrooms(),
            getDevices(),
            getDataRecords()
        ]);

        classrooms = results[0] || [];
        devices = results[1] || [];

        records = (results[2] || []).sort(
            (a, b) => b.id - a.id
        );

        updateStatistics();
        renderMonitoring();

    } catch (error) {
        console.error("加载实时监控数据失败:", error);

        tableBody.innerHTML = `
            <tr>
                <td colspan="5" style="text-align:center; padding:30px;">
                    无法连接服务器，请检查后端服务。
                </td>
            </tr>
        `;

        document.getElementById("monitorCount").textContent =
            "数据加载失败";

    } finally {
        isLoading = false;
    }
}

// 接收 WebSocket 实时数据
function handleRealtimeMessage(message) {
    if (message.event !== "new_data") return;

    // 更新最新记录
    records = records.filter(
        record => Number(record.id) !== Number(message.id)
    );

    records.unshift({
        id: message.id,
        device_id: message.device_id,
        data_type: message.data_type,
        data_content: message.data_content,
        created_at: message.created_at
    });

    // 更新设备状态
    const device = devices.find(
        item => Number(item.id) === Number(message.device_id)
    );

    if (device) {
        device.status = "online";
    }

    // 更新所属教室状态
    const classroom = classrooms.find(
        item => Number(item.id) === Number(message.classroom_id)
    );

    if (classroom) {
        classroom.status = "online";
    }

    updateStatistics();
    renderMonitoring();

    console.log("收到实时数据:", message);
}

// 初始化
async function initializeMonitoring() {
    await loadMonitoringData();

    // 建立 WebSocket 连接
    monitoringSocket = connectWebSocket(
        handleRealtimeMessage,
        status => {
            console.log("实时监控连接状态:", status);
        }
    );

    // 每 30 秒重新同步一次，作为备用检查
    if (!refreshTimer) {
        refreshTimer = setInterval(loadMonitoringData, 30000);
    }
}

initializeMonitoring();
