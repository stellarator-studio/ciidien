/** 關於 (/about): sources, licences, using the site offline, the version and what each version changed. */
import { RELEASES, type Release } from "../changelog.ts";
import { DOWNLOAD_PAGE, idx, pastYears, yearRange } from "../data.ts";
import { BASE, esc } from "../html.ts";
import { RAOPING_SANDHI_SOURCE } from "../sounds.ts";
import { app } from "../ui.ts";
import { showView } from "../views.ts";

/** 「v0.1.2（abc1234）」 */
export const versionText = () => `v${__APP_VERSION__}${__APP_COMMIT__ ? `（${__APP_COMMIT__}）` : ""}`;

/** Releases shown one by one before the rest are folded together. */
const RECENT = 10;

const releaseHtml = (r: Release, open = false) =>
  `<details${open ? " open" : ""}><summary><b>v${esc(r.v)}</b><span class="rel-date">${esc(r.date)}</span></summary><ul>${r.items
    .map((t) => `<li>${esc(t)}</li>`)
    .join("")}</ul></details>`;

/** 更新紀錄: the newest open, the next ones folded, and past ten the rest in one fold. */
function releasesHtml(): string {
  const recent = RELEASES.slice(0, RECENT).map((r, i) => releaseHtml(r, i === 0));
  const older = RELEASES.slice(RECENT);
  if (!older.length) return recent.join("");
  return `${recent.join("")}<details class="rel-older"><summary><b>更早的版本</b><span class="rel-date">v${esc(older.at(-1)!.v)}–v${esc(older[0]!.v)}，${older.length} 版</span></summary>${older.map((r) => releaseHtml(r)).join("")}</details>`;
}

export function renderAbout() {
  document.title = "關於｜植碘 ciidien";
  app().innerHTML = `
    <article class="about">
      <h1>關於</h1>
      <p>本站整理客家委員會公布的「客語能力認證基本詞彙」，提供四縣、海陸、大埔、饒平、詔安各腔的詞彙查詢與對照。查詢以 ${idx.year} 年度版本為準${
        pastYears().length ? `，另收 ${pastYears().join("、")} 年度的詞表，用來對照歷年的異動` : ""
      }。</p>
      <p>同一詞義（同級別、同編號）在各腔用同樣漢字書寫時合併為一個詞，各腔的讀音與編號都保留。</p>
      <h2>標示說明</h2>
      <dl>
        <dt>又</dt><dd>同義的其他說法</dd>
        <dt>異寫</dt><dd>詞表在（）裡並列、讀音相同的另一種寫法，例如「否性地（歹性地）」；算同一個詞</dd>
        <dt>六堆</dt><dd>南四縣：四縣腔南部六堆地區的用字及讀音</dd>
        <dt>美濃</dt><dd>四縣腔美濃地區的用語及讀音</dd>
        <dt>卓蘭・平鎮</dt><dd>饒平腔苗栗卓蘭、桃園平鎮地區的用字及讀音（基準為新竹）</dd>
        <dt>新竹</dt><dd>饒平腔有卓蘭、平鎮的說法時，標示原本的新竹說法</dd>
        <dt>a/b</dt><dd>同一詞彙各地不同的讀音</dd>
        <dt>未分級</dt><dd>不在認證詞彙表上的其他說法：同義說法、地方說法、詞義說明裡提到的說法</dd>
        <dt>本站補充</dt><dd>例句用到、詞表沒有收的詞，本站補上；原資料沒有讀音和詞義</dd>
        <dt>相關詞</dt><dd>詞義說明裡提到的另一個客語說法，例如「上想」的「下想」；另立詞條，原資料沒有讀音。詞條頁上方和詞表的詞義那一行都會列出</dd>
        <dt>灰字說明</dt><dd>詞義下方較小的灰字：從詞義說明拆出來的補充，例如其他說法、反義詞、來源，以及「歇後語」「諺語」「閩南語借詞」等標記；搜尋也找得到</dd>
        <dt>舊用字</dt><dd>以前的詞表用過、後來改掉的字</dd>
      </dl>
      <h2>離線使用</h2>
      <p>本站可以在沒有網路的時候使用，分兩種程度：</p>
      <ul>
        <li><b>自動保存</b>：開過一次本站，瀏覽器就會存下網站本身和搜尋用的資料，之後沒有網路也能開啟本站、搜尋詞彙；看過的詞條、詞表等頁面也會留著，離線時可以再看。</li>
        <li><b>下載全部資料</b>：到<a href="${BASE}settings">設定</a>按「下載全部資料」（約 8 MB，實際大小寫在按鈕上），所有詞條、例句、例句搜尋、詞表、異動紀錄、勘誤表、單字、用字、音韻和文章分析就都能離線使用。</li>
      </ul>
      <p>錄音不在離線資料裡，播放 ▶ 需要網路。</p>
      <p>下載到一半斷線，已下載的部分會保留，連上網路後再按一次就會接著下載。選過下載全部之後，本站更新時會自動換成新的資料，只下載改過的檔案；新版的檔案全部到齊才換掉舊的，更新中斷也不影響使用。不需要時可以在設定刪除離線資料，只留下自動保存的部分。</p>
      <p>資料存在這台裝置的這個瀏覽器裡，換瀏覽器或裝置要另外下載；清除瀏覽器的網站資料會一起清掉，連同設定和學習紀錄。無痕（私密）視窗和部分瀏覽器不支援離線使用，設定頁會說明。</p>
      <p>iPhone、iPad 請先用 Safari 的「分享 → 加入主畫面」把本站加到主畫面，從主畫面開啟後再下載；只在 Safari 裡開的話，一段時間沒有使用，系統可能會清掉存的資料。</p>
      <h2>資料來源與授權</h2>
      <p class="attribution">客家委員會　${esc(yearRange())} 年度客語能力認證基本詞彙<br>
      此開放資料依政府資料開放授權條款（Open Government Data License）進行公眾釋出，使用者於遵守本條款各項規定之前提下，得利用之。<br>
      政府資料開放授權條款：<a href="https://data.gov.tw/license">https://data.gov.tw/license</a></p>
      <p>資料集：<a href="https://data.gov.tw/dataset/176002">客家委員會各年度認證教材詞彙及音檔</a>；原始檔案下載：<a href="${DOWNLOAD_PAGE}">哈客網路學院</a>。哈客網路學院已經沒有的檔案（107、108 年度，和 109 年度的中級、中高級）取自 <a href="https://web.archive.org/">Wayback Machine</a> 保存的舊檔；107 年度詔安腔初級的檔案沒有找到。</p>
      <p>詞條頁的錄音取自上述資料集（${idx.year} 年度）。原始音檔每個檔依序念約十個詞，本站依停頓與詞表自動切成每個讀音、每個例句各一段，少數可能切錯。四縣腔、饒平腔的例句有時依地方各念一遍，播放鈕會依序播出。切好的音檔放在 <a href="https://github.com/stellarator-studio?q=ciidien-audio">ciidien-audio</a> 各腔的儲存庫。</p>
      <p>音韻頁的聲母、韻母、聲調和變調規則，依客家委員會《115年基礎級暨初級詞彙》書前的說明；饒平腔卓蘭、平鎮的變調規則書中沒有，依<a href="${esc(RAOPING_SANDHI_SOURCE.url)}">${esc(RAOPING_SANDHI_SOURCE.text)}</a>。</p>
      <p>本站資料經程式整理（拆分欄位、解析標示符號、配對例句與翻譯、跨腔合併），內容可能與原始檔案有出入，亦不代表客家委員會立場。請以原始檔案為準。${
        idx.errataYears.length ? `本站對原始檔所做的更正列在<a href="${BASE}errata">勘誤表</a>。` : ""
      }</p>
      <h2>字型</h2>
      <p>罕用漢字（如「𠊎」）在裝置缺字時，以全字庫正宋體顯示。</p>
      <p class="attribution">全字庫正宋體　國家發展委員會<br>
      此開放資料依政府資料開放授權條款（Open Government Data License）進行公眾釋出，使用者於遵守本條款各項規定之前提下，得利用之。<br>
      來源：<a href="https://www.cns11643.gov.tw/">CNS11643 中文標準交換碼全字庫</a></p>
      <h2>版本</h2>
      <p>${esc(versionText())}・資料建置日期 ${esc(idx.built)}<br>
      原始碼：<a href="https://github.com/stellarator-studio/ciidien">GitHub</a></p>
      <h2>更新紀錄</h2>
      <div class="releases">${releasesHtml()}</div>
    </article>`;
  void showView();
}
