const API_URL = window.location.protocol === 'file:' ? 'http://127.0.0.1:8000' : '';

const voteTypes = [
    { key: 'understand', id: 'yes', label: '理解', tone: 'yes' },
    { key: 'unsure', id: 'notsure', label: '不确定', tone: 'unsure' },
    { key: 'not_understand', id: 'no', label: '未理解', tone: 'no' },
];
const roundLabels = { idle: '等待开始', voting: '收集中', ended: '已结束' };
const dateFormat = new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit',
});

const element = id => document.getElementById(id);
const startButton = element('start-btn');
const endButton = element('end-btn');
const historyPanel = element('history-panel');
const historyList = element('history-list');
const actionError = element('action-error');
let actionPending = false;
let latestState = null;
let refreshId = 0;

function setText(node, value) {
    const text = String(value);
    if (node.textContent !== text) {
        node.textContent = text;
    }
}

async function request(path, method = 'GET') {
    const response = await fetch(API_URL + path, { method });
    if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
    }
    return response.json();
}

function updateControls() {
    startButton.disabled = actionPending || !latestState || latestState.state === 'voting';
    endButton.disabled = actionPending || latestState?.state !== 'voting';
}

function showConnection(status, text) {
    element('gateway-status').dataset.status = status;
    setText(element('gateway-text'), text);
}

function renderState(data) {
    latestState = data;
    const total = data.total ?? 0;
    for (const { key, id } of voteTypes) {
        const count = data.responses?.[key] ?? 0;
        const share = total ? count / total * 100 : 0;
        setText(element(id + '-count'), count);
        setText(element(id + '-percent'), Math.round(share) + '%');
        element(id + '-segment').style.width = share + '%';
    }

    setText(element('vote-total'), total);
    setText(element('device-count'), data.devices_online ?? 0);
    setText(element('session-number'), `第 ${data.session_id} 轮`);
    const live = element('live-text');
    live.dataset.state = data.state;
    setText(live, roundLabels[data.state] ?? roundLabels.idle);
    if (data.gateway_online) {
        showConnection('online', '网关已连接');
    } else {
        showConnection('offline', '请连接网关');
    }
    updateControls();
}

async function pollState() {
    const id = ++refreshId;
    try {
        const data = await request('/state');
        if (id === refreshId && !actionPending) {
            renderState(data);
        }
    } catch (error) {
        if (id === refreshId && !actionPending) {
            latestState = null;
            showConnection('error', '服务未连接');
            setText(element('device-count'), '—');
            updateControls();
        }
    } finally {
        window.setTimeout(pollState, 1000);
    }
}

async function changeRound(path, failureMessage) {
    actionPending = true;
    ++refreshId;
    actionError.hidden = true;
    updateControls();
    try {
        renderState(await request(path, 'POST'));
        if (historyPanel.open) {
            await loadHistory();
        }
    } catch (error) {
        setText(actionError, failureMessage);
        actionError.hidden = false;
    } finally {
        actionPending = false;
        updateControls();
    }
}

function showHistoryMessage(message) {
    const paragraph = document.createElement('p');
    paragraph.className = 'history-message';
    paragraph.textContent = message;
    historyList.replaceChildren(paragraph);
}

async function loadHistory() {
    try {
        const history = await request('/history');
        if (!history.length) {
            showHistoryMessage('完成一轮反馈后，结果会显示在这里。');
            return;
        }

        const list = document.createElement('ul');
        list.className = 'history-list';
        for (const item of [...history].reverse()) {
            const row = document.createElement('li');
            row.className = 'history-item';
            const title = document.createElement('strong');
            title.textContent = `第 ${item.session_id} 轮 · ${item.total ?? 0} 票`;
            row.appendChild(title);
            if (item.ended_at) {
                const time = document.createElement('time');
                time.dateTime = item.ended_at;
                time.textContent = dateFormat.format(new Date(item.ended_at));
                row.appendChild(time);
            }
            const counts = document.createElement('p');
            for (const { key, label, tone } of voteTypes) {
                const count = document.createElement('span');
                count.className = 'tone-' + tone;
                count.textContent = `${label} ${item.responses?.[key] ?? 0}`;
                counts.appendChild(count);
            }
            row.appendChild(counts);
            list.appendChild(row);
        }
        historyList.replaceChildren(list);
    } catch (error) {
        showHistoryMessage('无法加载历史记录，请检查服务连接后重试。');
    }
}

startButton.addEventListener('click', () => changeRound('/start', '未能开始反馈，请重试。'));
endButton.addEventListener('click', () => changeRound('/end', '未能结束反馈，请重试。'));
historyPanel.addEventListener('toggle', () => {
    if (historyPanel.open) {
        loadHistory();
    }
});
element('export-csv-btn').href = API_URL + '/history.csv';

pollState();
