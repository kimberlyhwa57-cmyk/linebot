const express = require('express');
const line = require('@line/bot-sdk');
const cron = require('node-cron');
const fs = require('fs');
const path = require('path');

// ========== 設定 LINE Bot ==========
const config = {
  channelAccessToken: process.env.LINE_CHANNEL_ACCESS_TOKEN || 'YOUR_CHANNEL_ACCESS_TOKEN',
  channelSecret: process.env.LINE_CHANNEL_SECRET || 'YOUR_CHANNEL_SECRET',
};

const client = new line.Client(config);
const app = express();

// ========== 儲存行程（JSON 檔案）==========
const DATA_FILE = path.join(__dirname, 'schedules.json');

function loadSchedules() {
  if (!fs.existsSync(DATA_FILE)) return {};
  return JSON.parse(fs.readFileSync(DATA_FILE, 'utf-8'));
}

function saveSchedules(data) {
  fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2), 'utf-8');
}

// ========== 使用者姓名管理 ==========
function setCustomName(userId, name) {
  const all = loadSchedules();
  if (!all[userId]) all[userId] = {};
  all[userId]._customName = name;
  saveSchedules(all);
}

async function getDisplayName(userId) {
  const all = loadSchedules();
  const userData = all[userId] || {};

  if (userData._customName) return userData._customName;

  try {
    const profile = await client.getProfile(userId);
    const lineName = profile.displayName;
    if (!all[userId]) all[userId] = {};
    all[userId]._lineName = lineName;
    saveSchedules(all);
    return lineName;
  } catch (err) {
    console.error(`[Name] 無法取得 ${userId} 的 LINE 名稱:`, err.message);
    return '你';
  }
}

// ========== 日期解析工具 ==========
function parseDate(input) {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  if (input === '今天') return formatDate(today);
  if (input === '明天') {
    const d = new Date(today); d.setDate(d.getDate() + 1);
    return formatDate(d);
  }
  if (input === '後天') {
    const d = new Date(today); d.setDate(d.getDate() + 2);
    return formatDate(d);
  }

  const patterns = [
    /^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})$/,
    /^(\d{1,2})[\/\-](\d{1,2})$/,
  ];

  for (const p of patterns) {
    const m = input.match(p);
    if (m) {
      if (m.length === 4) {
        return `${m[1]}/${m[2].padStart(2,'0')}/${m[3].padStart(2,'0')}`;
      } else {
        const year = now.getFullYear();
        return `${year}/${m[1].padStart(2,'0')}/${m[2].padStart(2,'0')}`;
      }
    }
  }
  return null;
}

function formatDate(d) {
  return `${d.getFullYear()}/${String(d.getMonth()+1).padStart(2,'0')}/${String(d.getDate()).padStart(2,'0')}`;
}

function getTomorrow() {
  const d = new Date(); d.setDate(d.getDate() + 1);
  return formatDate(d);
}

function getToday() {
  return formatDate(new Date());
}

// ========== 解析使用者輸入 ==========
function parseMessage(text) {
  text = text.trim();

  const nameMatch = text.match(/^(我叫|叫我|設定名稱|設定姓名)\s*(.+)$/);
  if (nameMatch) return { action: 'setName', name: nameMatch[2].trim() };

  if (text === '我叫什麼' || text === '我的名字' || text === '我的名稱') {
    return { action: 'getName' };
  }

  if (text.startsWith('查詢') || text.startsWith('查看')) {
    const rest = text.replace(/^(查詢|查看)\s*/, '');
    const date = rest ? parseDate(rest) : getToday();
    return { action: 'query', date };
  }

  const delMatch = text.match(/^刪除\s+(.+?)\s+(\d+)$/);
  if (delMatch) {
    const date = parseDate(delMatch[1]);
    const index = parseInt(delMatch[2]) - 1;
    return { action: 'delete', date, index };
  }

  const dateKeywords = ['今天','明天','後天'];
  const dateNumPattern = /^\d{1,4}[\/\-]\d{1,2}([\/\-]\d{1,2})?/;

  let date = null;
  let time = null;

  for (const kw of dateKeywords) {
    if (text.startsWith(kw)) {
      date = parseDate(kw);
      text = text.slice(kw.length).trim();
      break;
    }
  }
  if (!date) {
    const m = text.match(dateNumPattern);
    if (m) {
      date = parseDate(m[0]);
      text = text.slice(m[0].length).trim();
    }
  }

  const timePatterns = [
    /^(\d{1,2}):(\d{2})/,
    /^(\d{1,2})點(\d{2}分)?/,
    /^(早上|上午|下午|晚上|凌晨)\s*(\d{1,2})[點::](\d{2})?/,
    /^(\d{1,2})[點::](\d{2})?/,
  ];
  for (const tp of timePatterns) {
    const m = text.match(tp);
    if (m) {
      time = m[0];
      text = text.slice(m[0].length).trim();
      break;
    }
  }

  const task = text;
  if (!task) return { action: 'unknown' };
  if (!date) date = getTomorrow();

  return { action: 'add', date, time, task };
}

// ========== 行程 CRUD ==========
function addSchedule(userId, date, time, task) {
  const all = loadSchedules();
  if (!all[userId]) all[userId] = {};
  if (!all[userId][date]) all[userId][date] = [];
  // 記錄新增時間，用於 24 小時自動刪除
  all[userId][date].push({ time: time || null, task, addedAt: Date.now() });
  saveSchedules(all);
}

function getSchedules(userId, date) {
  const all = loadSchedules();
  return (all[userId] && all[userId][date]) || [];
}

function deleteSchedule(userId, date, index) {
  const all = loadSchedules();
  if (!all[userId] || !all[userId][date]) return false;
  if (index < 0 || index >= all[userId][date].length) return false;
  all[userId][date].splice(index, 1);
  saveSchedules(all);
  return true;
}

// ========== 格式化行程訊息 ==========
function formatScheduleList(date, items) {
  if (!items || items.length === 0) {
    return `📅 ${date} 沒有任何行程喔！`;
  }
  const lines = items.map((item, i) => {
    const timeStr = item.time ? `⏰ ${item.time}  ` : '';
    return `${i+1}. ${timeStr}${item.task}`;
  });
  return `📅 ${date} 的行程：\n\n${lines.join('\n')}`;
}

// ========== 說明文字 ==========
const HELP_TEXT = `🤖 行程助理使用說明：

➕ 新增行程（有日期）：
  明天 14:00 開會
  6/25 09:30 牙醫
  2026/07/01 下午3點 出差

➕ 新增待辦（無日期，預設明天）：
  買牛奶
  回覆客戶郵件

🔍 查詢行程：
  查詢 今天
  查詢 明天
  查詢 6/25

🗑️ 刪除行程：
  刪除 明天 1
  刪除 6/25 2

👤 設定你的暱稱（早安問候用）：
  我叫 小明
  叫我 阿花
  設定名稱 Jason`;

// ========== 處理 LINE 訊息事件 ==========
async function handleEvent(event) {
  const userId = event.source.userId;

  // ========== 加好友歡迎訊息 ==========
  if (event.type === 'follow') {
    let name = '你';
    try {
      const profile = await client.getProfile(userId);
      name = profile.displayName;
      const all = loadSchedules();
      if (!all[userId]) all[userId] = {};
      all[userId]._lineName = name;
      saveSchedules(all);
    } catch (err) {
      console.error('[Follow] 無法取得名稱:', err.message);
    }

    const welcomeText = `哇！${name} 你來啦！👋🎉
我是你的隨身行程小助理，叫我小幫手就好 😄

從今天起，再也不怕忘東忘西啦！
把行程和代辦事項丟給我，每天早上 8:00 我會準時叫你起床（不是啦）提醒你今天要做什麼 ☀️

✨ 超簡單！直接傳訊息給我就好 ✨

📅 有日期的行程這樣傳：
  明天 14:00 開會
  6/25 09:30 看牙醫
  下午3點 出發去機場
  → 當天早上 8:00 我會提醒你！

📝 今天的瑣事這樣傳：
  買牛奶
  回覆老闆訊息
  → 不用加日期，24小時後自動刪除，清爽不囤積 🧹

🔍 想查行程？這樣問我：
  查詢 今天
  查詢 明天
  查詢 6/25

🗑️ 想刪掉某筆？這樣說：
  刪除 明天 1

👤 想讓我叫你的名字？
  我叫 小明  或  叫我 阿花
  這樣早安訊息就會專屬於你 💌

────────────────
好了不廢話了 😂
快把你的第一個行程傳給我試試看吧！`;

    return client.replyMessage(event.replyToken, { type: 'text', text: welcomeText });
  }

  // ========== 一般訊息處理 ==========
  if (event.type !== 'message' || event.message.type !== 'text') return;

  const text = event.message.text;
  const parsed = parseMessage(text);

  let replyText = '';

  if (parsed.action === 'setName') {
    setCustomName(userId, parsed.name);
    replyText = `收到！以後早安問候會叫你「${parsed.name}」😊`;

  } else if (parsed.action === 'getName') {
    const name = await getDisplayName(userId);
    const all = loadSchedules();
    const hasCustom = !!(all[userId] && all[userId]._customName);
    replyText = `👤 目前叫你「${name}」${hasCustom ? '（自訂）' : '（LINE 顯示名稱）'}\n\n想改名字的話輸入：我叫 [名字]`;

  } else if (parsed.action === 'add') {
    addSchedule(userId, parsed.date, parsed.time, parsed.task);
    // 判斷使用者是否有輸入日期（有日期=行事曆，無日期=代辦事項）
    const hasDate = parsed.date !== getTomorrow() || /今天|明天|後天/.test(event.message.text.trim()) || /\d{1,4}[\/\-]\d{1,2}/.test(event.message.text.trim());
    if (hasDate) {
      replyText = `收到！📅\n將會在當日早上 8:00 提醒您！⏰`;
    } else {
      replyText = `收到！📝\n代辦事項將在 24 小時內刪除\n記得執行唷～ 💪`;
    }

  } else if (parsed.action === 'query') {
    if (!parsed.date) {
      replyText = '⚠️ 日期格式不正確，請輸入如：查詢 明天 或 查詢 6/25';
    } else {
      const items = getSchedules(userId, parsed.date);
      replyText = formatScheduleList(parsed.date, items);
    }

  } else if (parsed.action === 'delete') {
    if (!parsed.date) {
      replyText = '⚠️ 日期格式不正確';
    } else {
      const success = deleteSchedule(userId, parsed.date, parsed.index);
      replyText = success
        ? `🗑️ 已刪除 ${parsed.date} 的第 ${parsed.index+1} 筆行程！`
        : '⚠️ 找不到該筆行程，請確認編號是否正確';
    }

  } else {
    replyText = HELP_TEXT;
  }

  return client.replyMessage(event.replyToken, {
    type: 'text',
    text: replyText,
  });
}

// ========== 每天早上 8:00 提醒（含早安問候＋姓名）==========
cron.schedule('0 8 * * *', async () => {
  console.log('[Cron] 早上 8:00 提醒任務執行中...');
  const today = getToday();
  const all = loadSchedules();

  for (const [userId, userData] of Object.entries(all)) {
    const items = userData[today];
    if (!items || items.length === 0) continue;

    let name = userData._customName || userData._lineName;
    if (!name) {
      try {
        const profile = await client.getProfile(userId);
        name = profile.displayName;
        all[userId]._lineName = name;
        saveSchedules(all);
      } catch {
        name = '你';
      }
    }

    const scheduleText = formatScheduleList(today, items);
    const scheduleLines = scheduleText.split('\n').slice(2).join('\n');
    const msg = `早安！${name} 今天又是美好的一天 ☀️\n\n一起來看看今天的活動內容與代辦事項吧！\n\n${scheduleLines}`;

    try {
      await client.pushMessage(userId, { type: 'text', text: msg });
      console.log(`[Cron] 已推送提醒給 ${userId}（${name}）`);
    } catch (err) {
      console.error(`[Cron] 推送失敗 ${userId}:`, err.message);
    }
  }
}, {
  timezone: 'Asia/Taipei'
});

// ========== 每小時掃描，刪除超過 24 小時的代辦事項 ==========
cron.schedule('0 * * * *', () => {
  console.log('[Cron] 掃描過期代辦事項...');
  const now = Date.now();
  const TWENTY_FOUR_HOURS = 24 * 60 * 60 * 1000;
  const all = loadSchedules();
  let changed = false;

  for (const userId of Object.keys(all)) {
    const userData = all[userId];
    for (const key of Object.keys(userData)) {
      // 跳過非日期欄位（_customName、_lineName 等）
      if (key.startsWith('_')) continue;

      const items = userData[key];
      if (!Array.isArray(items)) continue;

      const before = items.length;
      // 過濾掉超過 24 小時的項目
      userData[key] = items.filter(item => {
        if (!item.addedAt) return true; // 舊資料沒有 addedAt，保留
        return (now - item.addedAt) < TWENTY_FOUR_HOURS;
      });

      if (userData[key].length === 0) {
        delete userData[key]; // 該日期已無行程，刪除整個 key
      }

      if (userData[key] === undefined || userData[key].length !== before) {
        changed = true;
      }
    }
  }

  if (changed) {
    saveSchedules(all);
    console.log('[Cron] 已清除過期代辦事項');
  }
}, {
  timezone: 'Asia/Taipei'
});

// ========== Webhook 路由 ==========
app.post('/webhook', line.middleware(config), (req, res) => {
  Promise.all(req.body.events.map(handleEvent))
    .then(() => res.json({ status: 'ok' }))
    .catch((err) => {
      console.error(err);
      res.status(500).end();
    });
});

app.get('/', (req, res) => res.send('LINE 行程提醒機器人運作中 ✅'));

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
