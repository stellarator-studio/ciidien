# 植碘 ciidien

客語能力認證基本詞彙查詢網站。整理客家委員會公布的認證詞彙，提供四縣、海陸、大埔、饒平、詔安五腔的詞彙搜尋與對照。

網站：<https://stellarator-studio.github.io/ciidien/>

## 功能

- **搜尋**：可以用漢字、不帶聲調的拼音（例如 `fad seu`）或華語詞義查詢，並依腔調、級別篩選
- **跨腔合併**：同一詞義（同級別、同編號）在各腔用同樣漢字書寫時合併為一個詞，各腔的讀音與編號都保留
- **詞條頁**：各腔對照（含同義說法，以及六堆、美濃、饒平卓蘭和桃園等地方說法）、華語詞義、各腔例句與翻譯

規劃中：歷年版本的修改歷史、逐年異動清單、例句斷詞、離線使用。

## 資料來源與授權

### 顯名聲明

客家委員會　115 年度客語能力認證基本詞彙<br>
此開放資料依政府資料開放授權條款（Open Government Data License）進行公眾釋出，使用者於遵守本條款各項規定之前提下，得利用之。<br>
政府資料開放授權條款：<https://data.gov.tw/license>

- 資料集：[客家委員會各年度認證教材詞彙及音檔](https://data.gov.tw/dataset/176002)（政府資料開放平臺）
- 原始檔案：[哈客網路學院 下載專區](https://elearning.hakka.gov.tw/hakka/mooc/download.php)

`data/` 內的資料由本專案以程式從原始檔案整理而成，包括拆分欄位、解析標示符號、配對例句與翻譯。整理後的內容可能與原始檔案有出入，也不代表客家委員會的立場，請以原始檔案為準。本專案不收錄、不散布音檔。

### 授權範圍

- **程式碼**：[MIT License](LICENSE)
- **`data/` 內的詞彙資料**：依政府資料開放授權條款第 1 版利用。再利用時請保留上方的顯名聲明。

## 開發

需要 Node.js 22（見 `.nvmrc`）。

```sh
npm install
npm run dev        # 由 data/ 產生網站資料並啟動開發伺服器
npm test
npm run typecheck
```

### 資料處理流程

```
客委會原始檔（.work/raw，不進 git）
  └─ npm run fetch-raw   下載詞表文件（用 HTTP Range 只取 ods/xlsx/pdf，不下載音檔）
  └─ npm run extract     試算表 → data/snapshots/<年度>/<腔>.jsonl，並為合併後的詞配發 data/ids.tsv
  └─ npm run build       data/ → site/public/data → site/dist
```

- `data/snapshots/<年度>/<腔>.jsonl`：各腔詞條，一行一筆，保留原始的詞條和標音欄位文字；同一年度內以「腔＋級別＋編號」唯一識別
- `data/snapshots/<年度>/sources.json`：各腔、各級別資料取自哪個原始檔案與工作表
- `data/ids.tsv`：合併後的詞的 ID（`年度:級別:編號:漢字` → 編號），一經配發不再更動，網址 `#/w/<id>` 可以長期引用
- 標示符號的解析規則依各年度〈編輯說明〉的「標示體例」，見 `src/notation.ts`

GitHub Pages 由 `.github/workflows/pages.yml` 在推送到 `main` 時自動建置，只使用已提交的 `data/`。
