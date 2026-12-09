
const API_URL = window.location.protocol === 'file:' ? 'http://127.0.0.1:8000' : '';

const startBtn = document.getElementById('start-btn');
const endBtn = document.getElementById('end-btn');

const historyToggle = document.getElementById('history-toggle');
const historyContent = document.getElementById('history-content');
const historyArrow = document.getElementById('history-arrow');
const historyList = document.getElementById('history-list');
const exportBtn = document.getElementById('export-csv-btn');


// =========================
// Update voting statistics
// =========================

async function fetchVoteData() {
    try {
        const response = await fetch(`${API_URL}/state`);

        if (!response.ok) {
            throw new Error('Server error');
        }

        const data = await response.json();

        const total = data.total || 0;
        const responses = data.responses || {};

        const yesVotes = responses.understand || 0;
        const notSureVotes = responses.unsure || 0;
        const noVotes = responses.not_understand || 0;

        // Total votes
        document.getElementById('donut-total').textContent = total;

        // Device count
        document.getElementById('device-count').textContent =
            data.devices_online || 0;

        // Vote counts
        document.getElementById('yes-count').textContent = yesVotes;
        document.getElementById('notsure-count').textContent = notSureVotes;
        document.getElementById('no-count').textContent = noVotes;

        // Percentages
        const yesPercent = total ? Math.round(yesVotes / total * 100) : 0;
        const notSurePercent = total ? Math.round(notSureVotes / total * 100) : 0;
        const noPercent = total ? Math.round(noVotes / total * 100) : 0;

        document.getElementById('yes-percent').textContent = yesPercent + '%';
        document.getElementById('notsure-percent').textContent = notSurePercent + '%';
        document.getElementById('no-percent').textContent = noPercent + '%';

        document.getElementById('legend-yes').textContent = yesPercent + '%';
        document.getElementById('legend-notsure').textContent = notSurePercent + '%';
        document.getElementById('legend-no').textContent = noPercent + '%';

        // Progress bars
        document.getElementById('yes-bar').style.width = yesPercent + '%';
        document.getElementById('notsure-bar').style.width = notSurePercent + '%';
        document.getElementById('no-bar').style.width = noPercent + '%';

        // Donut chart
        document.getElementById('donut-chart').style.background =
            total === 0
                ? '#f0f0f0'
                : `conic-gradient(
                    #22c55e 0% ${yesPercent}%,
                    #d97706 ${yesPercent}% ${yesPercent + notSurePercent}%,
                    #ef4444 ${yesPercent + notSurePercent}% 100%
                )`;

        // Controls
        updateControls(data.state);

        // Device status
        updateDeviceStatus(data);

    } catch (error) {
        console.error('Server connection error:', error);

        document.getElementById('live-badge').classList.add('offline');
        document.getElementById('live-text').textContent = '服务器未连接';

        const deviceStatus = document.getElementById('device-status');
        deviceStatus.classList.add('offline');

        document.getElementById('gateway-status').textContent =
            '服务器未连接，请检查后端服务。';

        document.getElementById('gateway-status').className = 'offline';
    }
}


// =========================
// Device status
// =========================

function updateDeviceStatus(data) {
    const liveBadge = document.getElementById('live-badge');
    const liveText = document.getElementById('live-text');

    const deviceStatus = document.getElementById('device-status');
    const gatewayStatus = document.getElementById('gateway-status');

    const online = Boolean(data.gateway_online);

    deviceStatus.classList.toggle('offline', !online);
    liveBadge.classList.toggle('offline', !online);

    if (online) {
        gatewayStatus.textContent =
            `Gateway 已连接，${data.devices_online || 0} 台设备在线`;
        gatewayStatus.className = 'online';

        if (data.state === 'voting') {
            liveText.textContent = '实时投票中';
        } else if (data.state === 'ended') {
            liveText.textContent = '投票已结束';
        } else {
            liveText.textContent = '等待开始';
        }
    } else {
        gatewayStatus.textContent = 'Gateway 未连接，请检查 USB 连接。';
        gatewayStatus.className = 'offline';
        liveText.textContent = '网关未连接';
    }
}


// =========================
// Start / End controls
// =========================

function updateControls(state) {
    if (state === 'voting') {
        startBtn.disabled = true;
        endBtn.disabled = false;
    } else {
        startBtn.disabled = false;
        endBtn.disabled = true;
    }
}

async function startVoting() {
    try {
        const response = await fetch(`${API_URL}/start`, {
            method: 'POST'
        });

        if (!response.ok) {
            throw new Error('Start failed');
        }

        await fetchVoteData();

    } catch (error) {
        console.error('Start error:', error);
        alert('开始投票失败，请检查服务器连接。');
    }
}

async function endVoting() {
    try {
        const response = await fetch(`${API_URL}/end`, {
            method: 'POST'
        });

        if (!response.ok) {
            throw new Error('End failed');
        }

        await fetchVoteData();
        await fetchHistory();

    } catch (error) {
        console.error('End error:', error);
        alert('结束投票失败，请检查服务器连接。');
    }
}

startBtn.addEventListener('click', startVoting);
endBtn.addEventListener('click', endVoting);


// =========================
// History
// =========================

historyToggle.addEventListener('click', async () => {
    const isOpening = historyContent.hidden;

    historyContent.hidden = !isOpening;
    historyToggle.setAttribute('aria-expanded', String(isOpening));
    historyArrow.textContent = isOpening ? '▲' : '▼';

    if (isOpening) {
        await fetchHistory();
    }
});

async function fetchHistory() {
    try {
        const response = await fetch(`${API_URL}/history`);

        if (!response.ok) {
            throw new Error('History loading failed');
        }

        const history = await response.json();

        renderHistory(history);

    } catch (error) {
        console.error('History error:', error);
        historyList.textContent = '暂时无法加载历史记录。';
    }
}

function renderHistory(history) {
    historyList.replaceChildren();

    if (!history || history.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'history-empty';
        empty.textContent = '暂无历史记录';
        historyList.appendChild(empty);
        return;
    }

    [...history].reverse().forEach(item => {
        const responses = item.responses || {};

        const card = document.createElement('div');
        card.className = 'history-item';

        const header = document.createElement('div');
        header.className = 'history-item-header';

        const title = document.createElement('span');
        title.className = 'history-item-title';
        title.textContent = `第 ${item.session_id} 次投票`;

        const time = document.createElement('span');
        time.className = 'history-item-time';
        time.textContent = item.ended_at || '';

        header.append(title, time);

        const total = document.createElement('div');
        total.className = 'history-item-total';
        total.textContent = `总票数：${item.total || 0}`;

        const stats = document.createElement('div');
        stats.className = 'history-item-stats';

        const yes = document.createElement('span');
        yes.className = 'history-yes';
        yes.textContent = `理解：${responses.understand || 0}`;

        const unsure = document.createElement('span');
        unsure.className = 'history-unsure';
        unsure.textContent = `不确定：${responses.unsure || 0}`;

        const no = document.createElement('span');
        no.className = 'history-no';
        no.textContent = `未理解：${responses.not_understand || 0}`;

        stats.append(yes, unsure, no);
        card.append(header, total, stats);
        historyList.appendChild(card);
    });
}


// =========================
// CSV export
// =========================

exportBtn.addEventListener('click', () => {
    window.location.href = `${API_URL}/history.csv`;
});


// =========================
// Initial loading
// =========================

fetchVoteData();

setInterval(fetchVoteData, 1000);
