
const searchInput = document.getElementById("recordSearch");
const statusFilter = document.getElementById("recordStatus");
const dateFilter = document.getElementById("recordDate");
const tableBody = document.getElementById("recordsTableBody");
const recordCount = document.getElementById("recordCount");
const exportBtn = document.getElementById("exportBtn");

let records = [];
let devices = [];
let classrooms = [];

let refreshTimer = null;
let recordsSocket = null;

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

// Огноо форматлах
// 统一解析服务器时间
function parseServerTime(value) {
    if (!value) return null;

    let timeValue = value;

    if (
        typeof timeValue === "string" &&
        !timeValue.endsWith("Z") &&
        !/[+-]\d{2}:\d{2}$/.test(timeValue)
    ) {
        timeValue += "Z";
    }

    const date = new Date(timeValue);

    return isNaN(date.getTime()) ? null : date;
}

// 日期格式化
function formatDate(value) {
    const date = parseServerTime(value);

    if (!date) return "暂无记录";

    return date.toLocaleString("zh-CN", {
        timeZone: "Asia/Shanghai",
        hour12: false
    });
}

// 获取上海时区的日期
function getDateKey(value) {
    const date = value instanceof Date
        ? value
        : parseServerTime(value);

    if (!date) return "";

    const parts = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Shanghai",
        year: "numeric",
        month: "2-digit",
        day: "2-digit"
    }).formatToParts(date);

    const year = parts.find(p => p.type === "year").value;
    const month = parts.find(p => p.type === "month").value;
    const day = parts.find(p => p.type === "day").value;

    return `${year}-${month}-${day}`;
}
// Төхөөрөмж хайх
function getDevice(deviceId) {
    return devices.find(
        device => Number(device.id) === Number(deviceId)
    );
}

// 教室 хайх
function getClassroom(classroomId) {
    return classrooms.find(
        classroom => Number(classroom.id) === Number(classroomId)
    );
}

// JSON өгөгдөл форматлах
function formatDataContent(content) {
    if (!content) return "{}";

    try {
        return typeof content === "string"
            ? content
            : JSON.stringify(content);
    } catch {
        return String(content);
    }
}

// Статистик шинэчлэх
function updateStatistics() {
    const total = records.length;
    const today = getDateKey(new Date());

    const todayTotal = records.filter(
        record => getDateKey(record.created_at) === today
    ).length;

    document.getElementById("totalRecords").textContent = total;
    document.getElementById("todayRecords").textContent = todayTotal;
    document.getElementById("successRecords").textContent = total;
    document.getElementById("failedRecords").textContent = "—";
}

// Шүүлтүүр
function getFilteredRecords() {
    const keyword = searchInput.value.trim().toLowerCase();
    const selectedStatus = statusFilter.value;
    const selectedDate = dateFilter.value;

    return records.filter(record => {
        const device = getDevice(record.device_id);

        const classroom = device
            ? getClassroom(device.classroom_id)
            : null;

        const classroomName = classroom?.name || "未知教室";
        const deviceCode = device?.device_code || "未知设备";

        const dataType = record.data_type || "未知类型";
        const dataContent = formatDataContent(record.data_content);

        const searchText = [
            `REC-${record.id}`,
            classroomName,
            deviceCode,
            dataType,
            dataContent
        ].join(" ").toLowerCase();

        const matchesKeyword = searchText.includes(keyword);

        const matchesStatus =
            selectedStatus === "all" ||
            selectedStatus === "success";

        const matchesDate =
            !selectedDate ||
            getDateKey(record.created_at) === selectedDate;

        return matchesKeyword && matchesStatus && matchesDate;
    });
}

// Хүснэгт харуулах
function renderRecords() {
    const filteredRecords = getFilteredRecords();

    tableBody.innerHTML = "";

    if (filteredRecords.length === 0) {
        tableBody.innerHTML = `
            <tr>
                <td colspan="6" style="text-align:center; padding:30px;">
                    没有找到符合条件的数据
                </td>
            </tr>
        `;
    } else {
        filteredRecords.forEach(record => {
            const device = getDevice(record.device_id);

            const classroom = device
                ? getClassroom(device.classroom_id)
                : null;

            const classroomName = classroom?.name || "未知教室";
            const deviceCode = device?.device_code || "未知设备";

            const dataType = record.data_type || "未知类型";
            const dataContent = formatDataContent(record.data_content);

            const row = document.createElement("tr");

            row.innerHTML = `
                <td>REC-${record.id}</td>
                <td>${escapeHTML(classroomName)}</td>
                <td>${escapeHTML(deviceCode)}</td>
                <td>
                    <div class="record-data-content"
                         title="${escapeHTML(dataContent)}">
                        <strong>${escapeHTML(dataType)}</strong>
                        <small>${escapeHTML(dataContent)}</small>
                    </div>
                </td>
                <td>${escapeHTML(formatDate(record.created_at))}</td>
                <td>
                    <span class="status online">同步成功</span>
                </td>
            `;

            tableBody.appendChild(row);
        });
    }

    recordCount.textContent = `共 ${filteredRecords.length} 条记录`;
}

// Backend-ээс мэдээлэл татах
async function loadRecords() {
    try {
        const results = await Promise.all([
            getDataRecords(),
            getDevices(),
            getClassrooms()
        ]);

        records = results[0].sort((a, b) => b.id - a.id);
        devices = results[1];
        classrooms = results[2];

        updateStatistics();
        renderRecords();

    } catch (error) {
        console.error("加载数据记录失败:", error);

        tableBody.innerHTML = `
            <tr>
                <td colspan="6" style="text-align:center; padding:30px;">
                    无法连接服务器，请检查后端服务。
                </td>
            </tr>
        `;

        recordCount.textContent = "数据加载失败";
    }
}

// WebSocket-оор ирсэн шинэ өгөгдөл
function handleRecordsMessage(message) {
    if (message.event !== "new_data") return;

    // Давхар бүртгэлээс хамгаалах
    if (records.some(
        record => Number(record.id) === Number(message.id)
    )) {
        return;
    }

    records.unshift({
        id: message.id,
        device_id: message.device_id,
        data_type: message.data_type,
        data_content: message.data_content,
        created_at: message.created_at
    });

    // Шинэ төхөөрөмжийн төлөв
    const device = devices.find(
        item => Number(item.id) === Number(message.device_id)
    );

    if (device) {
        device.status = "online";
    }

    updateStatistics();
    renderRecords();

    console.log("收到实时数据:", message);
}

// CSV экспорт
function exportCSV() {
    const filteredRecords = getFilteredRecords();

    if (filteredRecords.length === 0) {
        alert("没有可导出的数据。");
        return;
    }

    const headers = [
        "记录编号",
        "教室名称",
        "设备编号",
        "数据类型",
        "数据内容",
        "接收时间",
        "同步状态"
    ];

    const csvRows = [headers];

    filteredRecords.forEach(record => {
        const device = getDevice(record.device_id);

        const classroom = device
            ? getClassroom(device.classroom_id)
            : null;

        csvRows.push([
            `REC-${record.id}`,
            classroom?.name || "未知教室",
            device?.device_code || "未知设备",
            record.data_type || "未知类型",
            formatDataContent(record.data_content),
            formatDate(record.created_at),
            "同步成功"
        ]);
    });

    const csvContent = "\uFEFF" + csvRows
        .map(row => row.map(value =>
            `"${String(value).replace(/"/g, '""')}"`
        ).join(","))
        .join("\n");

    const blob = new Blob([csvContent], {
        type: "text/csv;charset=utf-8;"
    });

    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");

    link.href = url;
    link.download = "data-records.csv";

    document.body.appendChild(link);
    link.click();
    link.remove();

    URL.revokeObjectURL(url);
}

// Хайлт ба шүүлтүүр
searchInput.addEventListener("input", renderRecords);
statusFilter.addEventListener("change", renderRecords);
dateFilter.addEventListener("change", renderRecords);

exportBtn.addEventListener("click", exportCSV);

// Эхлүүлэх
async function initializeRecords() {
    await loadRecords();

    recordsSocket = connectWebSocket(
        handleRecordsMessage,
        status => console.log("数据记录 WebSocket 状态:", status)
    );

    // 30 секунд тутам нөөц шинэчлэлт
    if (!refreshTimer) {
        refreshTimer = setInterval(loadRecords, 30000);
    }
}

initializeRecords();
