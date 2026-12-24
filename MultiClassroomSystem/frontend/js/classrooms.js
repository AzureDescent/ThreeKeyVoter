let classrooms = [];
let devices = [];
let records = [];

const tableBody = document.getElementById("classroomTableBody");
const searchInput = document.getElementById("searchClassroom");
const statusFilter = document.getElementById("statusFilter");

// HTML-д харуулах текстийг аюулгүй болгох
function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[char]);
}

// Backend-ээс мэдээлэл авах
async function loadClassrooms() {
    try {
        const results = await Promise.all([
            getClassrooms(),
            getDevices(),
            getDataRecords()
        ]);

        classrooms = results[0];
        devices = results[1];
        records = results[2];

        updateStatistics();
        renderClassrooms();

    } catch (error) {
        console.error("加载教室数据失败:", error);

        tableBody.innerHTML = `
            <tr>
                <td colspan="6" style="text-align:center; padding:30px;">
                    无法连接服务器，请检查后端服务是否启动。
                </td>
            </tr>
        `;
    }
}

// 统计数据更新
function updateStatistics() {
    const total = classrooms.length;

    const online = classrooms.filter(
        item => item.status === "online"
    ).length;

    const offline = total - online;

    const connectedDevices = devices.filter(
        item => item.status === "online"
    ).length;

    document.getElementById("totalClassrooms").textContent = total;
    document.getElementById("onlineClassrooms").textContent = online;
    document.getElementById("offlineClassrooms").textContent = offline;
    document.getElementById("connectedDevices").textContent = connectedDevices;
}

// Ангийн төхөөрөмжийн тоог олох
function getDeviceCount(classroomId) {
    return devices.filter(
        device => device.classroom_id === classroomId
    ).length;
}

// Ангийн хамгийн сүүлийн өгөгдөл ирсэн цагийг олох
function getLastConnected(classroomId) {
    const classroomDevices = devices.filter(
        device => device.classroom_id === classroomId
    );

    const deviceIds = classroomDevices.map(device => device.id);

    const latestRecord = records
        .filter(record =>
            deviceIds.includes(record.device_id) &&
            record.created_at
        )
        .sort((a, b) =>
            new Date(b.created_at) - new Date(a.created_at)
        )[0];

    if (!latestRecord) {
        return "暂无记录";
    }

    const date = new Date(latestRecord.created_at);

    if (isNaN(date.getTime())) {
        return "暂无记录";
    }

    return date.toLocaleString("zh-CN", {
        timeZone: "Asia/Shanghai"
    });
}

// 教室列表显示
function renderClassrooms() {
    const keyword = searchInput.value.trim().toLowerCase();
    const selectedStatus = statusFilter.value;

    const filteredClassrooms = classrooms.filter(item => {
        const name = (item.name || "").toLowerCase();
        const code = (item.classroom_code || "").toLowerCase();

        const matchesSearch =
            name.includes(keyword) || code.includes(keyword);

        const matchesStatus =
            selectedStatus === "all" ||
            item.status === selectedStatus;

        return matchesSearch && matchesStatus;
    });

    tableBody.innerHTML = "";

    if (filteredClassrooms.length === 0) {
        tableBody.innerHTML = `
            <tr>
                <td colspan="6" style="text-align:center; padding:30px;">
                    没有找到符合条件的教室
                </td>
            </tr>
        `;
    } else {
        filteredClassrooms.forEach(item => {
            const statusText =
                item.status === "online" ? "在线" : "离线";

            const deviceCount = getDeviceCount(item.id);
            const lastConnected = getLastConnected(item.id);

            const row = document.createElement("tr");

            row.innerHTML = `
                <td>${escapeHTML(item.classroom_code)}</td>

                <td>
                    <strong>${escapeHTML(item.name)}</strong>
                </td>

                <td>
                    <span class="connection-badge ${item.status === "online" ? "online" : "offline"}">
                        ${statusText}
                    </span>
                </td>

                <td>${deviceCount} 台</td>

                <td>${escapeHTML(lastConnected)}</td>

                <td>
                    <button class="table-action"
                        data-id="${item.id}">
                        查看详情
                    </button>
                </td>
            `;

            tableBody.appendChild(row);
        });
    }

    document.getElementById("classroomCount").textContent =
        `共 ${filteredClassrooms.length} 间教室`;
}

// 搜索
searchInput.addEventListener("input", renderClassrooms);

// 状态筛选
statusFilter.addEventListener("change", renderClassrooms);

// 添加教室
document.getElementById("addClassroomBtn").addEventListener("click", async () => {

    const classroomCode = prompt("请输入教室编号：");

    if (!classroomCode || !classroomCode.trim()) {
        return;
    }

    const classroomName = prompt("请输入教室名称：");

    if (!classroomName || !classroomName.trim()) {
        return;
    }

    const location = prompt("请输入教室位置：") || "";

    try {
        await apiRequest("/classrooms", {
            method: "POST",
            body: JSON.stringify({
                classroom_code: classroomCode.trim(),
                name: classroomName.trim(),
                location: location.trim() || null
            })
        });

        alert("教室添加成功！");

        await loadClassrooms();

    } catch (error) {
        alert("添加失败，请检查教室编号是否重复，或服务器是否正常运行。");
        console.error(error);
    }
});

// 查看详情
tableBody.addEventListener("click", event => {
    const button = event.target.closest(".table-action");

    if (!button) return;

    const classroomId = Number(button.dataset.id);

    const classroom = classrooms.find(
        item => item.id === classroomId
    );

    if (!classroom) return;

    const deviceCount = getDeviceCount(classroom.id);

    const statusText =
        classroom.status === "online" ? "在线" : "离线";

    alert(
        `教室编号：${classroom.classroom_code}\n` +
        `教室名称：${classroom.name}\n` +
        `教室位置：${classroom.location || "未设置"}\n` +
        `连接状态：${statusText}\n` +
        `设备数量：${deviceCount} 台`
    );
});

// 页面初始化
loadClassrooms();

// 每 5 秒更新一次数据
setInterval(loadClassrooms, 5000);
