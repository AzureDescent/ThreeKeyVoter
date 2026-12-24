
const searchInput = document.getElementById("deviceSearch");
const statusFilter = document.getElementById("deviceFilter");
const tableBody = document.getElementById("deviceTableBody");
const deviceCount = document.getElementById("deviceCount");

const totalDevices = document.getElementById("totalDevices");
const onlineDevices = document.getElementById("onlineDevices");
const offlineDevices = document.getElementById("offlineDevices");
const deviceTypes = document.getElementById("deviceTypes");

const modal = document.getElementById("deviceModal");
const addBtn = document.getElementById("addDeviceBtn");
const closeBtn = document.getElementById("closeModalBtn");
const cancelBtn = document.getElementById("cancelDeviceBtn");
const form = document.getElementById("deviceForm");

const nameInput = document.getElementById("newDeviceName");
const idInput = document.getElementById("newDeviceId");
const roomSelect = document.getElementById("newDeviceRoom");

let devices = [];
let classrooms = [];
let records = [];
let isLoading = false;
let refreshTimer = null;
let deviceSocket = null;

// HTML 安全处理
function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[char]);
}

// 获取教室名称
function getClassroomName(classroomId) {
    const classroom = classrooms.find(
        item => Number(item.id) === Number(classroomId)
    );

    return classroom ? classroom.name : "未分配教室";
}

// 获取设备类型
function getDeviceType(deviceCode) {
    const code = String(deviceCode || "").toUpperCase();

    return code.startsWith("GW-")
        ? "网络网关"
        : "通用设备";
}
// 统一解析服务器时间（按 UTC 处理无时区时间）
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
// 获取设备最后更新时间
function getLastUpdate(device) {
    let date = parseServerTime(device.last_seen_at);

    if (!date) {
        const latestRecord = records
            .filter(item =>
                Number(item.device_id) === Number(device.id)
            )
            .sort((a, b) => {
                return (
                    (parseServerTime(b.created_at)?.getTime() || 0) -
                    (parseServerTime(a.created_at)?.getTime() || 0)
                );
            })[0];

        date = parseServerTime(latestRecord?.created_at);
    }

    if (!date) return "暂无数据";

    return date.toLocaleString("zh-CN", {
        timeZone: "Asia/Shanghai",
        hour12: false
    });
}

// 更新统计数据
function updateStatistics() {
    const online = devices.filter(
        device => device.status === "online"
    ).length;

    const offline = devices.length - online;

    const types = new Set(
        devices.map(device => getDeviceType(device.device_code))
    );

    totalDevices.textContent = devices.length;
    onlineDevices.textContent = online;
    offlineDevices.textContent = offline;
    deviceTypes.textContent = types.size;
}

// 显示设备列表
function renderDevices() {
    tableBody.innerHTML = "";

    if (devices.length === 0) {
        tableBody.innerHTML = `
            <tr>
                <td colspan="7" style="text-align:center; padding:30px;">
                    暂无设备数据
                </td>
            </tr>
        `;

        updateStatistics();
        deviceCount.textContent = "共 0 台设备";
        return;
    }

    devices.forEach(device => {
        const status = device.status === "online"
            ? "online"
            : "offline";

        const classroomName = getClassroomName(
            device.classroom_id
        );

        const type = getDeviceType(device.device_code);
        const lastUpdate = getLastUpdate(device);

        const row = document.createElement("tr");

        row.dataset.status = status;

        row.innerHTML = `
            <td>${escapeHTML(device.name || "未命名设备")}</td>
            <td>${escapeHTML(device.device_code)}</td>
            <td>${escapeHTML(classroomName)}</td>
            <td>${escapeHTML(type)}</td>
            <td>
                <span class="status ${status}">
                    ${status === "online" ? "在线" : "离线"}
                </span>
            </td>
            <td>${escapeHTML(lastUpdate)}</td>
            <td>
                <button
                    class="table-action"
                    data-device-id="${Number(device.id)}"
                >
                    查看
                </button>
            </td>
        `;

        tableBody.appendChild(row);
    });

    updateStatistics();
    filterDevices();
}

// 搜索和筛选设备
function filterDevices() {
    const keyword = searchInput.value.toLowerCase().trim();
    const selectedStatus = statusFilter.value;

    const rows = tableBody.querySelectorAll("tr");
    let count = 0;

    rows.forEach(row => {
        const text = row.textContent.toLowerCase();

        const matchesKeyword = text.includes(keyword);

        const matchesStatus =
            selectedStatus === "all" ||
            row.dataset.status === selectedStatus;

        const visible = matchesKeyword && matchesStatus;

        row.style.display = visible ? "" : "none";

        if (visible) count++;
    });

    deviceCount.textContent = `共 ${count} 台设备`;
}

// 显示教室选择列表
function renderClassrooms() {
    roomSelect.innerHTML = `
        <option value="">请选择所属教室</option>
    `;

    classrooms.forEach(classroom => {
        const option = document.createElement("option");

        option.value = classroom.id;
        option.textContent = classroom.name;

        roomSelect.appendChild(option);
    });
}

// 从服务器加载设备数据
async function loadDevices() {
    if (isLoading) return;

    isLoading = true;

    try {
        const results = await Promise.all([
            getDevices(),
            getClassrooms(),
            getDataRecords()
        ]);

        devices = results[0] || [];
        classrooms = results[1] || [];

        records = (results[2] || []).sort(
            (a, b) => b.id - a.id
        );

        renderClassrooms();
        renderDevices();

    } catch (error) {
        console.error("加载设备失败:", error);

        tableBody.innerHTML = `
            <tr>
                <td colspan="7" style="text-align:center; padding:30px;">
                    数据加载失败，请检查服务器连接。
                </td>
            </tr>
        `;

        deviceCount.textContent = "数据加载失败";

    } finally {
        isLoading = false;
    }
}

// WebSocket 实时数据处理
function handleDeviceMessage(message) {
    if (message.event !== "new_data") return;

    const device = devices.find(
        item => Number(item.id) === Number(message.device_id)
    );

    if (device) {
        device.status = "online";
        device.last_seen_at = message.created_at;
    }

    const exists = records.some(
        item => Number(item.id) === Number(message.id)
    );

    if (!exists) {
        records.unshift({
            id: message.id,
            device_id: message.device_id,
            data_type: message.data_type,
            data_content: message.data_content,
            created_at: message.created_at
        });
    }

    renderDevices();

    console.log("设备实时状态已更新:", message.device_code);
}

// 打开添加设备窗口
function openModal() {
    modal.classList.add("show");
}

// 关闭添加设备窗口
function closeModal() {
    modal.classList.remove("show");
    form.reset();
}

addBtn.addEventListener("click", openModal);
closeBtn.addEventListener("click", closeModal);
cancelBtn.addEventListener("click", closeModal);

modal.addEventListener("click", event => {
    if (event.target === modal) {
        closeModal();
    }
});

// 搜索和筛选事件
searchInput.addEventListener("input", filterDevices);
statusFilter.addEventListener("change", filterDevices);

// 添加新设备
form.addEventListener("submit", async event => {
    event.preventDefault();

    const name = nameInput.value.trim();
    const deviceCode = idInput.value.trim();
    const classroomId = Number(roomSelect.value);

    if (!name || !deviceCode || !classroomId) {
        alert("请完整填写设备信息。");
        return;
    }

    const existing = devices.some(
        device =>
            String(device.device_code).toLowerCase() ===
            deviceCode.toLowerCase()
    );

    if (existing) {
        alert("设备编号已存在，请使用其他编号。");
        return;
    }

    try {
        await apiRequest("/devices", {
            method: "POST",
            body: JSON.stringify({
                name: name,
                device_code: deviceCode,
                classroom_id: classroomId
            })
        });

        alert("设备添加成功！");

        closeModal();
        await loadDevices();

    } catch (error) {
        console.error("添加设备失败:", error);
        alert("设备添加失败，请检查设备编号和所属教室。");
    }
});

// 查看设备详情
tableBody.addEventListener("click", event => {
    const button = event.target.closest("[data-device-id]");

    if (!button) return;

    const deviceId = Number(button.dataset.deviceId);

    const device = devices.find(
        item => Number(item.id) === deviceId
    );

    if (!device) return;

    const statusText = device.status === "online"
        ? "在线"
        : "离线";

    alert(
        `设备名称：${device.name}\n` +
        `设备编号：${device.device_code}\n` +
        `所属教室：${getClassroomName(device.classroom_id)}\n` +
        `设备类型：${getDeviceType(device.device_code)}\n` +
        `连接状态：${statusText}\n` +
        `最后更新时间：${getLastUpdate(device)}`
    );
});

// 页面初始化
async function initializeDeviceManagement() {
    await loadDevices();

    deviceSocket = connectWebSocket(
        handleDeviceMessage,
        status => console.log("设备管理 WebSocket 状态:", status)
    );

    // 每5秒从服务器同步一次设备状态
    if (!refreshTimer) {
        refreshTimer = setInterval(loadDevices, 5000);
    }
}

initializeDeviceManagement();
