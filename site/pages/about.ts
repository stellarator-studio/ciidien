/** 關於 (/about): sources, licences and the version. */
import { DOWNLOAD_PAGE, idx, pastYears } from "../data.ts";
import { BASE, esc } from "../html.ts";
import { app } from "../ui.ts";
import { showView } from "../views.ts";
import { RECORDINGS_SHOWN } from "../audio.ts";

/** 「v0.1.2（abc1234）」 */
export const versionText = () => `v${__APP_VERSION__}${__APP_COMMIT__ ? `（${__APP_COMMIT__}）` : ""}`;

/** Years of the data on the site: 「115」, 「113–115」 or 「111、113–115」. */
function yearRange(): string {
  const ys = [...pastYears(), idx.year];
  const runs: number[][] = [];
  for (const y of ys) {
    const last = runs.at(-1);
    if (last && y === last.at(-1)! + 1) last.push(y);
    else runs.push([y]);
  }
  return runs.map((r) => (r.length > 1 ? `${r[0]}–${r.at(-1)}` : `${r[0]}`)).join("、");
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
        <dt>六堆</dt><dd>南四縣：四縣腔南部六堆地區的用字及讀音</dd>
        <dt>美濃</dt><dd>四縣腔美濃地區的用語及讀音</dd>
        <dt>卓蘭・平鎮</dt><dd>饒平腔苗栗卓蘭、桃園平鎮地區的用字及讀音（基準為新竹）</dd>
        <dt>新竹</dt><dd>饒平腔有卓蘭、平鎮的說法時，標示原本的新竹說法</dd>
        <dt>a/b</dt><dd>同一詞彙各地不同的讀音</dd>
      </dl>
      <h2>資料來源與授權</h2>
      <p class="attribution">客家委員會　${esc(yearRange())} 年度客語能力認證基本詞彙<br>
      此開放資料依政府資料開放授權條款（Open Government Data License）進行公眾釋出，使用者於遵守本條款各項規定之前提下，得利用之。<br>
      政府資料開放授權條款：<a href="https://data.gov.tw/license">https://data.gov.tw/license</a></p>
      <p>資料集：<a href="https://data.gov.tw/dataset/176002">客家委員會各年度認證教材詞彙及音檔</a>；原始檔案下載：<a href="${DOWNLOAD_PAGE}">哈客網路學院</a>。</p>
${RECORDINGS_SHOWN ? `      <p>詞條頁的錄音是客家委員會的音檔，直接從<a href="https://elearning.hakka.gov.tw/hakka/cert/vocabulary">哈客網路學院</a>播放，本站不收錄。錄音依序念出詞條的所有讀音，每個讀音的播放鈕只播本站找出的那一段，可能切得不準。</p>` : ""}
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
    </article>`;
  void showView();
}
