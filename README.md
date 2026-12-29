# 訂閱管家 — Chrome plugin（一鍵取消廣告 email）

唔使再複製清單、唔使再俾指令任何人。裝好之後，撳 Chrome 工具列個圖示，
逐個寄件者撳「一鍵取消」，或者勾選晒撳「全部取消已選」，plugin 自己搞掂。

## 檔案

- `chrome-extension/` — plugin 本體（Manifest V3，load unpacked 即用）
- `subscription-manager-extension.zip` — 同一份嘢打包好，下載解壓用

## 第一步：裝 plugin（1 分鐘）

1. 解壓 zip，將 `chrome-extension` 資料夾放喺一個唔會搬嘅位置
   （例如「文件」入面）。**之後唔好搬佢**——搬咗 Google 授權要重新對一次。
2. Chrome 開 `chrome://extensions`
3. 右上角開「Developer mode／開發人員模式」
4. 撳「Load unpacked／載入未封裝項目」，揀 `chrome-extension` 資料夾
5. 工具列出現訂閱管家圖示（可能要撳拼圖圖示將佢 pin 出嚟）

Edge／Brave／Arc 等 Chromium 瀏覽器都裝到，步驟一樣。
手機 Chrome 唔支援 extension，要用電腦。

## 第二步：一次性 Google 設定（約 5 分鐘，只做一次）

### 點解要做呢步？

讀 Gmail 係敏感權限，Google 唔俾 plugin 預先夾帶一個已授權身份俾所有人用
（咁等於任何人裝咗都可以讀你 email）。所以要用你自己帳戶開一個專屬
OAuth Client ID，授權只屬於你，唔經任何伺服器。呢個係 Google 規矩，
冇得繞過，但只做一次，之後永遠一鍵。

### 步驟

1. 撳 plugin 圖示 →「設定」，嗰頁會顯示你專屬嘅 **Redirect URI**，撳「複製」。
2. 開 https://console.cloud.google.com/ ，用你 Gmail 帳戶登入。
   頂部「Select a project」→「New Project」，名隨意
   （例如 `subscription-manager`）→「Create」，建好後揀返呢個 project。
3. 左邊選單「APIs & Services」→「Library」，搜尋 **Gmail API** →「Enable」。
4. 「APIs & Services」→「OAuth consent screen」：
   - User Type 揀 **External** →「Create」
   - App name 填「訂閱管家」，support email 同 developer email 填你自己
   - 一路「Save and Continue」
   - 「Test users」撳「Add users」，加返你自己嘅 Gmail（唔加會登入唔到）
5. 「APIs & Services」→「Credentials」→「Create credentials」→
   「OAuth client ID」：
   - Application type 揀 **Web application**，名隨意
   - 「Authorized redirect URIs」撳「Add URI」，貼第 1 步複製嗰串
   - 「Create」
6. 彈窗俾你 **Client ID**（Client secret 唔使理，呢度唔用）。
   複製佢，貼返 plugin 設定頁個格 →「儲存 Client ID」。
7. 撳 plugin 圖示 →「連接 Gmail」→ 揀你帳戶。Google 會話個 app 未驗證
   （因為係你自己開俾自己用）→「Advanced」→「Go to 訂閱管家 (unsafe)」
   → 允許。完成，之後唔使再做。

## 點用

- 清單預載咗 2026 年 12 月 24 日掃描到嘅 26 個寄件者（Smartlog 16 封、
  COHO 11、HSBC 8、TryHackMe 7……封數由 2026 年 9 月起計）。
- **一鍵取消**：plugin 經 Gmail API 搵嗰個寄件者最近嘅 email，讀
  `List-Unsubscribe` header：
  - 有 RFC 8058 one-click 支援 → 直接 POST 取消，唔使開任何頁面
  - 只有取消連結 → 背景開取消頁，自動撳確認掣；頁面要人手確認嘅話
    會將個分頁彈出嚟俾你撳
  - 只有 mailto → 用你 Gmail 寄一封 unsubscribe 電郵
  - 乜都冇 → 標「不支援一鍵取消」
- **保留**開關：想留嘅寄件者開咗佢，批量取消會跳過。
- **全部取消已選**：勾選咗嘅逐個順序處理（有節流，唔會狂打 API），
  每個即時顯示狀態：未處理／處理中／已送出／要喺頁面確認／不支援。
- **重新掃描**：再掃一次 Gmail 近 180 日有取消連結嘅寄件者，
  合併入清單並更新封數。

## 講明先（老實版）

- 「已送出」= 取消請求已交到寄件者手上，**唔係保證即時停寄**。
  寄件者處理需時（通常幾日），有啲衰嘅寄件者會唔理 unsubscribe。
- 取消廣告 email 唔會影響帳戶、訂單、保安通知嗰啲交易 email。
- Plugin 只讀寄件者同取消連結嗰啲 header，唔讀信件內容；
  權限只有 `gmail.readonly`（讀）同 `gmail.send`（寄取消電郵），
  冇刪除／修改郵件權限。所有嘢本機做，冇伺服器，Client ID 同狀態
  只存喺你部電腦嘅 Chrome。
- 登入 token 只存喺瀏覽器 session，閂咗 Chrome 就冇，下次開 plugin
  可能要再撳一次「連接 Gmail」（唔使再入 Client ID）。

## 疑難排解

- **redirect_uri_mismatch**：Google 度填嘅 Redirect URI 同設定頁嗰串
  唔完全一致，或你搬過 plugin 資料夾。去設定頁複製最新嗰串，
  去 Credentials 度更新。
- **access_denied／測試模式**：你嘅 Gmail 未加做 Test user，
  返 OAuth consent screen 加返。
- **搵唔到寄件者**：嗰個寄件者啲 email 可能已經刪晒／封存到搵唔到，
  或者顯示名同實際寄件名唔同。撳「重新掃描」用真實地址再試。
- **撤銷授權**：去 https://myaccount.google.com/permissions 移除
  「訂閱管家」；或者直接喺 `chrome://extensions` 移除 plugin。
