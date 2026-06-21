# 📱 LINE 行程提醒機器人 — 完整架設教學

## 🎯 功能說明

| 輸入範例 | 功能 |
|---------|------|
| `明天 14:00 開會` | 新增明天下午2點的行程 |
| `6/25 09:30 牙醫` | 新增6/25的行程 |
| `買牛奶` （無日期）| 預設新增為**明天**的待辦 |
| `查詢 明天` | 查詢明天的行程 |
| `刪除 明天 1` | 刪除明天第1筆行程 |
| 每天早上 8:00 | **自動推送今日行程提醒** |

---

## 🚀 第一步：建立 LINE Bot

1. 前往 [LINE Developers Console](https://developers.line.biz/)
2. 登入後點「**建立新的服務提供者**」（Create a new provider）
3. 輸入名稱後，點「**建立**」
4. 選擇「**Messaging API**」頻道類型
5. 填寫頻道資料後建立，進入頻道設定頁面，取得：
   - **頻道密鑰**（Channel Secret）→ 在「**基本設定**」頁籤下方
   - **頻道存取權杖**（Channel Access Token）→ 在「**Messaging API**」頁籤 → 點「**發行**」
6. 在「**Messaging API**」頁籤中：
   - ✅ 開啟「**使用 Webhook**」
   - ❌ 關閉「**自動回應訊息**」→ 點旁邊的「編輯」進入 LINE Official Account Manager 關閉
   - ❌ 關閉「**加入好友的歡迎訊息**」→ 同上，在 LINE Official Account Manager 關閉

---

## 💻 第二步：部署伺服器

### 方法 A：使用 Railway（免費、最簡單）

1. 前往 [railway.app](https://railway.app) 並登入
2. 點「**新增專案**」→「**從 GitHub 儲存庫部署**」
3. 先將這個資料夾上傳到你的 GitHub（可用 GitHub Desktop）
4. 選擇對應的儲存庫後，進入專案設定 → 點「**變數**」頁籤，新增以下三個環境變數：
   ```
   LINE_CHANNEL_ACCESS_TOKEN = 貼上你的頻道存取權杖
   LINE_CHANNEL_SECRET = 貼上你的頻道密鑰
   PORT = 3000
   ```
5. 部署完成後，點「**設定**」→「**網域**」→「**產生網域**」，取得你的網址
   例如：`https://your-app.railway.app`

### 方法 B：使用 Render（免費方案）

1. 前往 [render.com](https://render.com) 並登入
2. 點「**新增**」→「**網路服務**」→「**連結 GitHub**」
3. 選擇你的儲存庫
4. 設定如下：
   - 建置指令：`npm install`
   - 啟動指令：`node index.js`
5. 點「**進階**」→「**新增環境變數**」，填入 Token 和 Secret
6. 點「**建立網路服務**」開始部署

### 方法 C：本機測試用（使用 ngrok）

```bash
# 安裝 ngrok
npm install -g ngrok

# 啟動 Bot
npm install
node index.js

# 另開一個終端機視窗
ngrok http 3000
# 畫面會出現 https://xxxx.ngrok.io 這樣的公開網址，複製備用
```

---

## 🔗 第三步：設定 Webhook

1. 回到 LINE Developers Console，進入你的頻道
2. 點「**Messaging API**」頁籤
3. 找到「**Webhook 網址**」欄位，點「**編輯**」
4. 填入：`https://你的網址/webhook`
5. 點「**更新**」儲存，再點「**驗證**」確認連線成功 ✅

---

## 📂 專案結構

```
line-reminder-bot/
├── index.js          # 主程式
├── package.json      # 套件設定
├── .env.example      # 環境變數範本
├── .env              # 實際環境變數（請勿上傳 GitHub！）
└── schedules.json    # 行程資料（自動產生）
```

---

## 🗓️ 支援的日期格式

- `今天` / `明天` / `後天`
- `6/25` → 今年 6 月 25 日
- `06/25` → 今年 6 月 25 日
- `2026/07/01` → 完整日期

## ⏰ 支援的時間格式

- `14:00`
- `下午3點`
- `早上9:30`
- `09:30`

---

## ⚡ 快速啟動（本機）

```bash
# 1. 安裝套件
npm install

# 2. 複製環境變數設定檔
cp .env.example .env
# 用文字編輯器打開 .env，填入你的 Token 和 Secret

# 3. 啟動機器人
npm start
```

---

## 🔧 進階：使用資料庫

目前行程儲存在 `schedules.json` 檔案中，如果要多人使用或長期部署到雲端：
- 推薦改用 **SQLite**（單一檔案資料庫，輕量好用）
- 或 **Firebase Firestore**（免費雲端資料庫，不需自己管伺服器）
- 有需要的話告訴我，我幫你改寫成資料庫版本！
