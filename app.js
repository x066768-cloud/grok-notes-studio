const noteInput = document.querySelector('#noteInput');
const organizeButton = document.querySelector('#organizeButton');
const charCount = document.querySelector('#charCount');
const apiStatus = document.querySelector('#apiStatus');
const emptyState = document.querySelector('#emptyState');
const loadingState = document.querySelector('#loadingState');
const resultText = document.querySelector('#resultText');
const resultActions = document.querySelector('#resultActions');
const resultFooter = document.querySelector('#resultFooter');
const errorBox = document.querySelector('#errorBox');
const toast = document.querySelector('#toast');
const modelLabel = document.querySelector('#modelLabel');
let selectedMode = 'meeting';
let lastResult = '';
let lastModel = '';
let toastTimer;

const exampleNote = '周三跟设计开会，首页先改导航，Lina 周五前出稿。定价页还要等销售确认套餐。下周一看第一轮结果。\n\n另外想加一个新用户引导，但这次先别做，等首页方案定了再排。';

document.querySelector('#year').textContent = new Date().getFullYear();

function showToast(message) {
  toast.textContent = message;
  toast.classList.add('is-visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('is-visible'), 2200);
}

function updateCount() {
  charCount.textContent = `${noteInput.value.length.toLocaleString('zh-CN')} / 15,000`;
}

function setBusy(isBusy) {
  organizeButton.disabled = isBusy;
  organizeButton.classList.toggle('is-loading', isBusy);
  organizeButton.querySelector('.button-label').textContent = isBusy ? '正在整理…' : '整理我的笔记';
  loadingState.hidden = !isBusy;
  if (isBusy) {
    emptyState.hidden = true;
    resultText.hidden = true;
    errorBox.hidden = true;
    resultActions.hidden = true;
    resultFooter.hidden = true;
  }
}

async function checkStatus() {
  try {
    const response = await fetch('/api/status');
    const status = await response.json();
    apiStatus.classList.toggle('is-ready', status.configured);
    apiStatus.classList.toggle('is-unconfigured', !status.configured);
    apiStatus.innerHTML = `<span class="status-dot"></span><span>${status.configured ? `Grok 已就绪 · ${escapeHtml(status.model)}` : '需要配置 xAI API Key'}</span>`;
  } catch {
    apiStatus.classList.add('is-unconfigured');
    apiStatus.innerHTML = '<span class="status-dot"></span><span>本地服务连接中断</span>';
  }
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[char]);
}

for (const button of document.querySelectorAll('.mode-chip')) {
  button.addEventListener('click', () => {
    for (const chip of document.querySelectorAll('.mode-chip')) {
      const active = chip === button;
      chip.classList.toggle('is-active', active);
      chip.setAttribute('aria-pressed', String(active));
    }
    selectedMode = button.dataset.mode;
  });
}

noteInput.addEventListener('input', updateCount);
document.querySelector('#exampleButton').addEventListener('click', () => {
  noteInput.value = exampleNote;
  updateCount();
  noteInput.focus();
});

organizeButton.addEventListener('click', async () => {
  if (!noteInput.value.trim()) {
    noteInput.focus();
    showToast('先粘贴一段笔记吧');
    return;
  }

  setBusy(true);
  try {
    const response = await fetch('/api/organize', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: noteInput.value, mode: selectedMode }),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || '整理失败，请稍后重试。');

    lastResult = data.result;
    lastModel = data.model || '';
    resultText.textContent = lastResult;
    modelLabel.textContent = lastModel;
    resultText.hidden = false;
    resultActions.hidden = false;
    resultFooter.hidden = false;
    emptyState.hidden = true;
    errorBox.hidden = true;
  } catch (error) {
    errorBox.textContent = error.message || '连接失败，请检查本地服务后重试。';
    errorBox.hidden = false;
    emptyState.hidden = true;
    resultText.hidden = true;
    resultActions.hidden = true;
    resultFooter.hidden = true;
  } finally {
    setBusy(false);
  }
});

document.querySelector('#copyButton').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(lastResult);
    showToast('已复制到剪贴板');
  } catch {
    showToast('复制失败，请手动选择文字');
  }
});

document.querySelector('#downloadButton').addEventListener('click', () => {
  const blob = new Blob([`# 片刻 · 笔记整理结果\n\n> 模型：${lastModel}\n\n${lastResult}\n`], { type: 'text/markdown;charset=utf-8' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = `片刻整理-${new Date().toISOString().slice(0, 10)}.md`;
  link.click();
  URL.revokeObjectURL(link.href);
  showToast('Markdown 文件已下载');
});

checkStatus();
updateCount();
