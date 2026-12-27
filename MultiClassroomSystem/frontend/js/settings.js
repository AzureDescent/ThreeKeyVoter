
const basicForm = document.getElementById("basicSettingsForm");
const networkForm = document.getElementById("networkSettingsForm");
const saveSyncBtn = document.getElementById("saveSyncSettings");

const systemName = document.getElementById("systemName");
const adminName = document.getElementById("adminName");
const language = document.getElementById("language");
const timeZone = document.getElementById("timeZone");

const serverAddress = document.getElementById("serverAddress");
const serverPort = document.getElementById("serverPort");
const connectionMode = document.getElementById("connectionMode");

const autoSync = document.getElementById("autoSync");
const connectionAlert = document.getElementById("connectionAlert");
const autoSave = document.getElementById("autoSave");

let isSaving = false;

// 更新系统信息
function updateSystemInfo() {
    const infoItems = document.querySelectorAll(
        ".system-info-list > div"
    );

    if (infoItems.length > 0) {
        infoItems[0].querySelector("strong").textContent =
            systemName.value.trim() || "多教室管理系统";
    }
}

// 从服务器加载设置
async function loadSettings() {
    try {
        const settings = await apiRequest("/settings");

        systemName.value = settings.system_name || "";
        adminName.value = settings.admin_name || "";
        language.value = settings.language || "zh-CN";
        timeZone.value = settings.time_zone || "Asia/Shanghai";

        serverAddress.value = settings.server_address || "";
        serverPort.value = settings.server_port || 8000;
        connectionMode.value = settings.connection_mode || "lan";

        autoSync.checked = Number(settings.auto_sync) === 1;
        connectionAlert.checked = Number(settings.connection_alert) === 1;
        autoSave.checked = Number(settings.auto_save) === 1;

        updateSystemInfo();

    } catch (error) {
        console.error("加载设置失败:", error);
        alert("无法加载系统设置，请检查服务器连接。");
    }
}

// 收集设置
function getSettings() {
    return {
        system_name: systemName.value.trim(),
        admin_name: adminName.value.trim(),
        language: language.value,
        time_zone: timeZone.value,

        server_address: serverAddress.value.trim(),
        server_port: Number(serverPort.value),
        connection_mode: connectionMode.value,

        auto_sync: autoSync.checked,
        connection_alert: connectionAlert.checked,
        auto_save: autoSave.checked
    };
}

// 保存设置
async function saveSettings() {
    if (isSaving) return false;

    const settings = getSettings();

    if (!settings.system_name || !settings.admin_name) {
        alert("请填写系统名称和管理员名称。");
        return false;
    }

    if (
        !settings.server_address ||
        !Number.isInteger(settings.server_port) ||
        settings.server_port < 1 ||
        settings.server_port > 65535
    ) {
        alert("请输入有效的服务器地址和端口。");
        return false;
    }

    isSaving = true;

    const buttons = [
        basicForm.querySelector('button[type="submit"]'),
        networkForm.querySelector('button[type="submit"]'),
        saveSyncBtn
    ];

    buttons.forEach(button => {
        button.disabled = true;
    });

    try {
        await apiRequest("/settings", {
            method: "PUT",
            body: JSON.stringify(settings)
        });

        // 从服务器重新读取最新设置
        await loadSettings();

        return true;

    } catch (error) {
        console.error("保存设置失败:", error);
        alert("设置保存失败，请检查服务器连接。");
        return false;

    } finally {
        isSaving = false;

        buttons.forEach(button => {
            button.disabled = false;
        });
    }
}

// 保存基本设置
basicForm.addEventListener("submit", async event => {
    event.preventDefault();

    if (await saveSettings()) {
        alert("基本设置已保存！");
    }
});

// 保存网络配置
networkForm.addEventListener("submit", async event => {
    event.preventDefault();

    if (await saveSettings()) {
        alert("网络配置已保存！");
    }
});

// 保存数据同步设置
saveSyncBtn.addEventListener("click", async () => {
    if (await saveSettings()) {
        alert("数据同步设置已保存！");
    }
});

// 系统名称变化时更新系统信息
systemName.addEventListener("input", updateSystemInfo);

// 初始化
loadSettings();
