/* verify_trial_audit.mjs — 체험 신청서의 '신청 전 알아둘 것' 이 **랜딩과 같은 말**을 하는가.
 *
 * 왜 필요한가
 *   같은 사실을 두 화면에서 각자 계산한다. 한쪽만 고치면 한 사람이 랜딩에서 듣는 말과
 *   신청서에서 듣는 말이 달라진다 — 그때 방문자는 어느 쪽을 믿어야 할지 알 수 없다.
 *   그래서 **실제로 배포되는 코드 두 벌을 나란히 돌려** 문장이 같은지 본다.
 *
 * 어떻게
 *   · 랜딩 finqai.php 에서 renderAudit 이 든 블록을, 체험 trial.php 에서 점검 IIFE 를
 *     각각 **그대로 잘라** happy-dom 에서 실행한다(복사본이 아니라 배포본이다).
 *   · 시세·요율은 실제 공개 API 를 쓴다. 못 가져오면 그 경우는 건너뛰고 사유를 적는다(§178).
 *
 * 사용:  node _homepage_cafe24/tools/verify_trial_audit.mjs
 * 종료코드 0 = 두 화면이 같은 말을 한다, 1 = 갈라졌다.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, '..', '..');
const { Window } = await import(pathToFileURL(
  path.join(ROOT, 'alpha-desktop', 'node_modules', 'happy-dom', 'lib', 'index.js')).href);

const BASE = 'https://api.krai.co.kr';
/* ★줄바꿈을 맞춰 둔다★ 두 파일은 CRLF 다. 앵커를 
 으로 찾으면 조용히 못 찾는다. */
const rd = (f) => fs.readFileSync(path.join(ROOT, '_homepage_cafe24', f), 'utf8')
  .split('\r\n').join('\n');
const landing = rd('finqai.php');
const trial = rd('trial.php');

/* ── 1) 배포본에서 두 구현을 잘라 온다 ─────────────────────────────────── */
const lS = landing.indexOf("  var RULES_API = 'https://");
const lE = landing.indexOf('  (function planWire() {');
if (lS < 0 || lE < 0) { console.log('✗ 랜딩 블록을 찾지 못했습니다'); process.exit(1); }
const landingCode = landing.slice(lS, lE);

const tS = trial.indexOf("(function () {\n  var RULES_API = 'https://");
const tEnd = '  } catch (e) { /* 점검 실패가 신청을 막지 않는다 */ }\n}());';
const tE = trial.indexOf(tEnd);
if (tS < 0 || tE < 0) { console.log('✗ 체험 블록을 찾지 못했습니다'); process.exit(1); }
const trialCode = trial.slice(tS, tE + tEnd.length);

/* ★검증기가 5분을 넘겨 중단됐다★ 케이스마다 페이지가 `market-rules` 와 `daily-candles` 를
   **다시** 부른다. 20여 케이스면 40여 요청이고, 백엔드가 자고 있으면 첫 요청만 100초를 넘긴다
   (회차 8 실측: 일봉 1건 127초). 그동안 도구가 멈춰 있으면 **버그를 못 잡는다** —
   실제로 14회차의 `src` 누락은 이 도구가 돌지 못해 놓친 자리였다.
   ★가짜로 바꾸지 않는다★ 첫 응답은 진짜 라이브에서 받고, **같은 URL 만** 그 응답을 재사용한다. */
const _fcache = new Map();
/* ★기다림을 '짐작' 하지 않는다★ 전에는 '사유 줄이 채워졌는가' 로 끝을 짐작했는데,
   **걸리는 게 하나도 없는 경우 사유는 끝까지 빈다**. 그러면 매 케이스가 상한(25초)을
   그대로 쓴다 — 케이스 20여 개면 8분이다(이번에 6분 40초를 넘겨 중단됐다).
   페이지가 부른 요청이 **몇 개 남았는지 직접 세면** 짐작할 필요가 없다. */
let _pending = 0;
const cachedFetch = (u, o) => {
  const k = String(u);
  if (!_fcache.has(k)) {
    _fcache.set(k, fetch(k, o).then((r) => r.text().then((t) => ({ t, ok: r.ok, status: r.status }))));
  }
  _pending++;
  return _fcache.get(k).then(({ t, ok, status }) => {
    _pending--;
    return ({
    ok, status,
    json: () => Promise.resolve(JSON.parse(t)),
    text: () => Promise.resolve(t)
    });
  }, (e) => { _pending--; throw e; });
};

/* ── 2) 실데이터 ───────────────────────────────────────────────────────── */
const get = async (u) => {
  const r = await fetch(u, { headers: { 'User-Agent': 'Mozilla/5.0' } });
  if (!r.ok) throw new Error(`HTTP ${r.status} ${u}`);
  return r.json();
};
let RULES, KRC;
try {
  RULES = (await get(`${BASE}/api/public/market-rules`)).rules;
  KRC = await get(`${BASE}/api/public/daily-candles?code=005930&days=20&market=kr_stock`);
} catch (e) {
  console.log(`✗ 실데이터를 못 가져와 대조할 수 없습니다 — ${e.message}`);
  process.exit(1);
}
const REF = Number(KRC.candles[KRC.candles.length - 1].close);
console.log(`기준: 삼성전자 ${REF.toLocaleString('ko-KR')}원 · 규칙 ${Object.keys(RULES).join(',')}\n`);

/* ── 3) 랜딩 쪽 실행기 ─────────────────────────────────────────────────── */
const lWin = new Window({ url: 'https://example.test/' });
const lDoc = lWin.document;
lDoc.body.innerHTML = `
  <input id="rcAmt" value=""><span id="rcAmtCur"></span>
  <div id="rcPlan" style="display:none"><table><tbody id="rcPlanBody"></tbody></table></div>
  <div id="rcPlanOk" style="display:none"></div><p id="rcPlanNote"></p>
  <div id="rcLevels" style="display:none"></div>
  <div id="rcAudit" style="display:none"><ul id="rcAuditList"></ul></div>
  <div id="rcAuto" style="display:none"><table><tbody id="rcAutoBody"></tbody></table><p id="rcAutoNote"></p></div>
  <div id="rcLoss" style="display:none"><table><tbody id="rcLossBody"></tbody></table><p id="rcLossNote"></p></div>
  <div id="rcSched" style="display:none"><table><tbody id="rcSchedBody"></tbody></table>
    <div id="rcSchedWarn" style="display:none"></div><p id="rcSchedNote"></p></div>
  <a id="rcCta" href="/trial.php?asset=stock"></a>`;
const store = {};
const ls = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } };
const lWinStub = { __finqRule: {} };
const prelude = `
  var document = __doc, localStorage = __ls, window = __win, fetch = __fetch;
  var opt = { src: 'kr', market: '005930' };
  function fmtNum(v) {
    if (v === null || v === undefined || !isFinite(v)) return '—';
    var a = Math.abs(v);
    if (a >= 1000) return Math.round(v).toLocaleString('ko-KR');
    if (a >= 10) return v.toFixed(1);
    if (a >= 1) return v.toFixed(2);
    return v.toFixed(4);
  }
  function priceUnit(s) {
    if (s === 'us') return { pre: '$', post: '' };
    if (s === 'spot' || s === 'futures') return { pre: '', post: ' USDT' };
    return { pre: '', post: '원' };
  }
  function money(v, u) { return u.pre + fmtNum(v) + u.post; }
  var lastLv = null; var __wsRules = [];
  function rulesLoad() { return __wsRules; }
  function watchLoad() { return []; }
  var ENTRY_LABEL_RC = { rsi: 1, golden: 1, volume: 1, volatility: 1, bollinger: 1, macd: 1,
                         px_below: 1, px_above: 1 };
  var STRICT_P = { loose: 1, base: 1, tight: 1 };
`;
const lApi = new Function('__doc', '__ls', '__win', '__fetch',
  prelude + landingCode + '\n  return { renderAudit: renderAudit, renderLoss: renderLoss };')(lDoc, ls, lWinStub, fetch);

const landingSay = (rule, per, qty, ref, splits, amt) => {
  lApi.renderAudit(rule, per, qty, ref, { pre: '', post: '원' }, '주', splits, amt);
  return Array.from(lDoc.getElementById('rcAuditList').children)
    .map((li) => li.textContent.replace(/\s+/g, ' ').trim());
};

/* ── 4) 체험 쪽 실행기 — 쿼리를 바꿔 가며 새 창에서 돌린다 ───────────────── */
/* ★검증기가 네 번이나 '한 경우만' 실패했다★ 매번 다른 자산군이었고, 다시 돌리면 통과했다.
   원인은 코드가 아니라 **라이브 API 호출 실패**다(회차 30의 429 와 같은 계열).
   그때 화면은 스스로 "주문 규칙을 불러오지 못해…" 라고 정직하게 말하므로, **그 사유가
   보이면 한 번만 다시** 부른다. 두 번째도 실패하면 그대로 실패로 보고한다 —
   제품 결함을 가리지 않기 위해서다. 재시도했다는 사실도 화면에 적는다. */
async function trialSay(query) {
  const first = await trialSayOnce(query);
  if (!/불러오지 못해/.test(first.note)) return first;
  console.log(`   … 라이브 호출이 한 번 실패해 다시 부릅니다 (${query.slice(0, 40)}…)`);
  return trialSayOnce(query);
}

let _cases = 0, _slow = [];
async function trialSayOnce(query) {
  const _t0 = Date.now();
  _cases++;
  const w = new Window({ url: 'https://example.test/trial.php' });
  const d = w.document;
  d.body.innerHTML = `
    <div id="finq-audit" style="display:none">
      <ul id="finq-audit-list"></ul><div id="finq-audit-note"></div>
      <div id="finq-checked" style="display:none"><b id="finq-checked-head"></b>
        <ul id="finq-checked-list"></ul></div></div>`;
  new Function('document', 'location', 'fetch', 'URLSearchParams', 'Promise',
    trialCode)(d, { search: query }, cachedFetch, URLSearchParams, Promise);
  /* ★여기가 네 번의 '한 경우만 실패' 의 진짜 원인이었다★
     전에는 목록 innerHTML 이 3번 같으면 '다 왔다' 로 봤다. 그런데 시세·요율이 오기 전
     목록은 **비었거나(달러 자산군) 첫 줄 하나뿐(원화 자산군)** 이고, 그 상태가 그대로
     세 번 같으니 **fetch 가 끝나기도 전에 빠져나왔다.** 그래서 매번 다른 자산군이
     '왕복 비용을 말하지 않았다' 로 실패했고, 다시 돌리면(타이밍이 달라져) 통과했다.
     라이브 API 탓으로 봤던 것을 여기 바로잡는다.

     고친 방식: **비동기 그리기가 끝났다는 신호**(상자가 보이거나 사유가 적힘)를 먼저
     기다리고, 그다음에야 안정될 때까지 기다린다. 신호가 끝내 안 오면 그대로 보고한다. */
  const _mark = () => {
    const ms = Date.now() - _t0;
    if (ms > 3000) _slow.push(`${ms}ms ${query.slice(0, 46)}`);
    return ms;
  };
  const box = d.getElementById('finq-audit');
  const noteEl = d.getElementById('finq-audit-note');
  const settled = () => (box.style.display === 'block' && noteEl.textContent.trim() !== '') ||
                        /불러오지 못해|생략했습니다/.test(noteEl.textContent);
  let done = false;
  /* 남은 요청이 없어질 때까지(최대 40초) — 그다음 그리기는 마이크로태스크라 곧 끝난다 */
  for (let i = 0; i < 800; i++) {
    await new Promise((r) => setTimeout(r, 50));
    if (_pending === 0 && (settled() || i > 4)) { done = true; break; }
  }
  if (!done) {
    /* 사유 줄이 비는 경우도 있다(걸리는 게 하나도 없을 때) — 그때는 안정될 때까지만 본다 */
    let prev = '', stable = 0;
    for (let i = 0; i < 20 && stable < 3; i++) {
      await new Promise((r) => setTimeout(r, 250));
      const now = d.getElementById('finq-audit-list').innerHTML;
      if (now === prev) stable++; else { stable = 0; prev = now; }
    }
  } else {
    /* 신호가 온 뒤 한 번 더 안정시킨다 */
    let prev = '', stable = 0;
    for (let i = 0; i < 12 && stable < 2; i++) {
      await new Promise((r) => setTimeout(r, 200));
      const now = d.getElementById('finq-audit-list').innerHTML;
      if (now === prev) stable++; else { stable = 0; prev = now; }
    }
  }
  return {
    items: Array.from(d.getElementById('finq-audit-list').children)
      .map((li) => li.textContent.replace(/\s+/g, ' ').trim().replace(/^[!·]\s*/, '')),
    /* ★문구를 열거해 세지 않는다★ 새 경고가 생길 때마다 목록을 고쳐야 하고,
       빠뜨리면 검사가 조용히 헐거워진다. 화면이 붙인 표시(!)로 센다. */
    warnCount: Array.from(d.getElementById('finq-audit-list').children)
      .filter((li) => li.textContent.replace(/\s+/g, ' ').trim().charAt(0) === '!').length,
    note: d.getElementById('finq-audit-note').textContent.trim(),
    checkedHead: d.getElementById('finq-checked-head').textContent.trim(),
    checked: Array.from(d.getElementById('finq-checked-list').children)
      .map((li) => li.textContent.trim()),
    shown: d.getElementById('finq-audit').style.display === 'block',
  };
}

let bad = 0;
const AMT = 10000000;

/* ① 자동보유선 — 두 화면이 같은 문장을 말해야 한다 */
{
  lWinStub.__finqRule = { exec: 'split', tp: '3', risk: 'trailing', tra: '0.5', trd: '0.3',
                          hf: '2', hl: '10', af: '3', as: '3', ac: '30', gap: '30' };
  const L = landingSay(RULES.kr, AMT / 3, Math.floor((AMT / 3) / REF), REF, 3, AMT);
  const T = await trialSay('?src=kr&mk=005930&sp=3&gap=30&tp=3&tra=0.5&trd=0.3&hf=2&hl=10'
                           + `&af=3&as=3&ac=30&inv=500&invk=${AMT}`);
  const lLine = L.find((t) => /자동보유선이 매도를 전담/.test(t));
  const tLine = T.items.find((t) => /자동보유선이 매도를 전담/.test(t));
  console.log('[자동보유선]');
  console.log('  랜딩: ' + lLine);
  console.log('  체험: ' + tLine);
  if (!lLine || !tLine || lLine !== tLine) { console.log('  ✗ 두 화면의 문장이 다르다'); bad++; }
  if (!T.shown) { console.log('  ✗ 체험 화면에 상자가 안 나왔다'); bad++; }
  console.log();
}

/* ② 보유선만 — 같은 문장 */
{
  lWinStub.__finqRule = { exec: 'split', tp: '3', risk: 'both', hl: '10', gap: '30' };
  const L = landingSay(RULES.kr, AMT / 3, Math.floor((AMT / 3) / REF), REF, 3, AMT);
  const T = await trialSay(`?src=kr&mk=005930&sp=3&gap=30&tp=3&hl=10&inv=500&invk=${AMT}`);
  const lLine = L.find((t) => /보유선이 손절을 대체/.test(t));
  const tLine = T.items.find((t) => /보유선이 손절을 대체/.test(t));
  console.log('[보유선]');
  console.log('  랜딩: ' + lLine);
  console.log('  체험: ' + tLine);
  if (!lLine || !tLine || lLine !== tLine) { console.log('  ✗ 두 화면의 문장이 다르다'); bad++; }
  if (T.items.some((t) => /자동보유선/.test(t))) { console.log('  ✗ 안 고른 자동보유선을 말했다'); bad++; }
  console.log();
}

/* ③ 1주 미만 — 두 화면이 같은 판단을 해야 한다(실시세로 독립 계산) */
{
  const inv = 300000, sp = 5, per = inv / sp;
  const blocked = Math.floor(per / REF) <= 0;
  lWinStub.__finqRule = { exec: 'split', tp: '3', risk: 'both', gap: '30' };
  const L = landingSay(RULES.kr, per, Math.floor(per / REF), REF, sp, inv);
  const T = await trialSay(`?src=kr&mk=005930&sp=${sp}&gap=30&tp=3&inv=500&invk=${inv}`);
  const lHit = L.some((t) => /주문이 나가지 않습니다/.test(t));
  const tHit = T.items.some((t) => /주문이 나가지 않습니다/.test(t));
  console.log(`[1주 미만] 독립 계산 ${blocked} · 랜딩 ${lHit} · 체험 ${tHit}`);
  T.items.forEach((t) => console.log('  체험: ' + t));
  if (blocked !== lHit || blocked !== tHit) { console.log('  ✗ 판단이 갈렸다'); bad++; }
  console.log();
}

/* ④ 장 시간 초과 — 같은 경계 */
{
  const sess = Number(RULES.kr.session_seconds || 0);
  const over = 13 * 3600 > sess;
  lWinStub.__finqRule = { exec: 'split', tp: '3', risk: 'both', gap: '3600' };
  const L = landingSay(RULES.kr, AMT / 14, Math.floor((AMT / 14) / REF), REF, 14, AMT);
  const T = await trialSay(`?src=kr&mk=005930&sp=14&gap=3600&tp=3&inv=500&invk=${AMT}`);
  const lHit = L.some((t) => /다 나가지 못합니다/.test(t));
  const tHit = T.items.some((t) => /다 나가지 못합니다/.test(t));
  console.log(`[14회 × 1시간] 정규장 ${sess}초 · 독립 ${over} · 랜딩 ${lHit} · 체험 ${tHit}`);
  const tLine = T.items.find((t) => /다 나가지 못합니다/.test(t));
  if (tLine) console.log('  체험: ' + tLine);
  if (over !== lHit || over !== tHit) { console.log('  ✗ 판단이 갈렸다'); bad++; }
  console.log();
}

/* ⑤ 차수 물타기 예산 — 몇 차까지인지가 같아야 한다(독립 계산과도 대조) */
{
  const per = AMT / 3;
  let px = REF, a = per, spent = 0, want = 0;
  for (let t = 1; t <= 5; t++) {
    if (t > 1) { px *= (1 - 3 / 100); a *= 2; }
    spent += Math.floor(a / px) * px;
    if (!want && spent > AMT) want = t - 1;
  }
  lWinStub.__finqRule = { exec: 'split', tp: '3', risk: 'both', gap: '30', dct: '5', dcd: '3', dcm: '2' };
  const L = landingSay(RULES.kr, per, Math.floor(per / REF), REF, 3, AMT);
  const T = await trialSay(`?src=kr&mk=005930&sp=3&gap=30&tp=3&dct=5&dcd=3&dcm=2&inv=500&invk=${AMT}`);
  const lLine = L.find((t) => /차수 물타기/.test(t));
  const tLine = T.items.find((t) => /차수 물타기/.test(t));
  console.log(`[5차 물타기 ×2] 독립 계산 ${want ? want + '차까지' : '전 차수 가능'} (필요 ${Math.round(spent).toLocaleString('ko-KR')}원)`);
  console.log('  랜딩: ' + lLine);
  console.log('  체험: ' + tLine);
  if (want) {
    if (!lLine || !lLine.includes(`${want}차까지만`)) { console.log('  ✗ 랜딩이 독립 계산과 다르다'); bad++; }
    if (!tLine || !tLine.includes(`${want}차까지만`)) { console.log('  ✗ 체험이 독립 계산과 다르다'); bad++; }
  } else if (lLine || tLine) { console.log('  ✗ 채울 수 있는데 못 채운다고 했다'); bad++; }
  console.log();
}

/* ⑥ 왕복 비용 — 백엔드 요율로 독립 계산해 대조한다(자산군마다 두 배 넘게 차이 난다) */
{
  const T = await trialSay(`?src=kr&mk=005930&sp=3&gap=30&tp=3&inv=500&invk=${AMT}`);
  const line = T.items.find((t) => /왕복/.test(t));
  const want = (2 * RULES.kr.commission_rate + RULES.kr.sell_tax_rate) * 100;
  const shown = parseFloat((line || '').match(/왕복 ([0-9.]+)%/)?.[1] ?? 'NaN');
  console.log(`[왕복 비용] 요율 계산 ${want.toFixed(4)}% · 화면 ${shown}%`);
  console.log('  체험: ' + line);
  if (!(Math.abs(shown - want) < 0.0005)) { console.log('  ✗ 요율과 어긋난다'); bad++; }
  if (!/매도세/.test(line || '')) { console.log('  ✗ 국내주식인데 매도세를 안 적었다'); bad++; }
  console.log();
}

/* ⑦ 손실 — 두 화면이 **같은 금액**을 말해야 한다. 체험 화면은 지금까지 손실을
   한 번도 말한 적이 없었다(규칙 문장에 '손절 -2%' 라고만 적혀 있었다). */
{
  const sp = 3, inv = AMT;
  const per = inv / sp;
  const qty1 = Math.floor(per / REF);
  const uK = { pre: '', post: '원' };
  const readLoss = () => Array.from(lDoc.getElementById('rcLossBody').children)
    .map((tr) => Array.from(tr.children).map((td) => td.textContent.replace(/\s+/g, ' ').trim()));

  lWinStub.__finqRule = { exec: 'split', tp: '3', risk: 'both', gap: '30' };
  lApi.renderLoss(RULES.kr, per, qty1, REF, uK, '주', sp);
  const lRows = readLoss();
  const lSum = lRows.find((r) => r[0] === '합계');
  const l3 = lRows.find((r) => r[0] === '3번 연속');

  const T = await trialSay(`?src=kr&mk=005930&sp=${sp}&gap=30&tp=3&inv=500&invk=${inv}`);
  const tLoss = T.items.find((x) => /에 걸리면/.test(x));
  const t3 = T.items.find((x) => /3번 연속/.test(x));
  console.log('[손실 — 두 화면 대조]');
  console.log('  랜딩 합계 : ' + (lSum ? lSum.join(' / ') : '(없음)'));
  console.log('  체험       : ' + tLoss);
  console.log('  랜딩 3연속: ' + (l3 ? l3.join(' / ') : '(없음)'));
  console.log('  체험 3연속: ' + t3);

  /* 독립 계산 */
  const totQty = qty1 * sp, buyAmt = totQty * REF;
  const sellAmt = totQty * REF * 0.98;
  const lossAll = (buyAmt - sellAmt) + buyAmt * RULES.kr.commission_rate +
                  sellAmt * RULES.kr.commission_rate + sellAmt * RULES.kr.sell_tax_rate;
  const wantWon = Math.round(lossAll).toLocaleString('ko-KR');
  console.log(`  독립 계산  : ${wantWon}원`);
  if (!tLoss || !tLoss.includes(wantWon)) { console.log('  ✗ 체험 손실 금액이 독립 계산과 다르다'); bad++; }
  if (!lSum || !lSum[1].includes(wantWon)) { console.log('  ✗ 랜딩 손실 금액이 독립 계산과 다르다'); bad++; }

  const r1 = lossAll / buyAmt;
  const want3 = Math.round(buyAmt * (1 - Math.pow(1 - r1, 3))).toLocaleString('ko-KR');
  console.log(`  독립 3연속: ${want3}원`);
  if (!t3 || !t3.includes(want3)) { console.log('  ✗ 체험 3연속이 독립 계산과 다르다'); bad++; }
  if (!l3 || !l3[1].includes(want3)) { console.log('  ✗ 랜딩 3연속이 독립 계산과 다르다'); bad++; }
  if (!/예측이 아니라/.test(t3 || '')) { console.log('  ✗ 체험에 예측이 아니라는 단서가 없다'); bad++; }

  /* ★자동보유선을 켜면 보유선이 아니라 손절이 남는다★ 두 화면 모두 그래야 한다 */
  lWinStub.__finqRule = { exec: 'split', tp: '3', risk: 'both', gap: '30',
                          hl: '10', af: '3', as: '3', ac: '30' };
  lApi.renderLoss(RULES.kr, per, qty1, REF, uK, '주', sp);
  const ahLine = readLoss().find((r) => /손절가|보유선/.test(r[0]));
  const T2 = await trialSay(`?src=kr&mk=005930&sp=${sp}&gap=30&tp=3&hl=10&af=3&as=3&ac=30&inv=500&invk=${inv}`);
  const t2Loss = T2.items.find((x) => /에 걸리면/.test(x));
  console.log(`  [자동보유선+보유선] 랜딩 기준선: ${ahLine ? ahLine[0] : '(없음)'}`);
  console.log(`                      체험: ${t2Loss}`);
  if (!ahLine || !/손절가/.test(ahLine[0])) {
    console.log('  ✗ 랜딩이 쓰이지 않는 보유선으로 손실을 계산했다'); bad++;
  }
  if (!t2Loss || !/손절 -2%/.test(t2Loss)) {
    console.log('  ✗ 체험이 쓰이지 않는 보유선으로 손실을 계산했다'); bad++;
  }

  /* 보유선만 켜면 보유선이 기준이어야 한다 — 반대 방향도 막는다 */
  lWinStub.__finqRule = { exec: 'split', tp: '3', risk: 'both', gap: '30', hl: '10' };
  lApi.renderLoss(RULES.kr, per, qty1, REF, uK, '주', sp);
  if (!readLoss().some((r) => /보유선/.test(r[0]))) {
    console.log('  ✗ 보유선만 켰는데 보유선이 기준이 아니다'); bad++;
  }
  const T3 = await trialSay(`?src=kr&mk=005930&sp=${sp}&gap=30&tp=3&hl=10&inv=500&invk=${inv}`);
  const t3Loss = T3.items.find((x) => /에 걸리면/.test(x));
  console.log(`  [보유선만] 체험: ${t3Loss}`);
  if (!t3Loss || !/보유선 -10%/.test(t3Loss)) {
    console.log('  ✗ 체험이 보유선을 기준으로 삼지 않았다'); bad++;
  }
  console.log();
}

/* ★필요 최소 투자금 — 두 화면이 같은 금액을 말해야 한다★
   같은 식을 두 파일에 복제했으므로, 갈라지면 방문자는 어느 쪽을 믿어야 할지 모른다.
   그리고 말한 금액이 **정말로 문제를 푸는 값인지** 도 랜딩 쪽에서 확인한다. */
{
  const CASES = [
    { sp: 5, inv: 300000, extra: '', name: '국내주식 5분할' },
    { sp: 3, inv: 300000, extra: '&ss=10&sg=1800', name: '국내주식 3분할 + 청산 10조각' }
  ];
  const uK = { pre: '', post: '원' };
  console.log('[필요 최소 투자금 — 두 화면 대조]');
  for (const c of CASES) {
    const T = await trialSay(`?src=kr&mk=005930&sp=${c.sp}&gap=30&tp=3&inv=500&invk=${c.inv}${c.extra}`);
    const tLine = T.items.find((x) => /최소 .*(이어야 합니다|이상이면 됩니다)/.test(x));
    const tNum = parseFloat((tLine || '').match(/최소 ([0-9,]+)/)?.[1]?.replace(/,/g, '') ?? 'NaN');

    const br = { exec: 'split', tp: '3', risk: 'both', gap: '30', splits: c.sp };
    if (c.extra.includes('ss=10')) { br.ss = '10'; br.sg = '1800'; }
    lWinStub.__finqRule = br;
    const per = c.inv / c.sp;
    const q1 = Math.floor(per / REF);
    lApi.renderAudit(RULES.kr, per, q1, REF, uK, '주', c.sp, c.inv);
    const lLine = Array.from(lDoc.getElementById('rcAuditList').children)
      .map((li) => li.textContent.replace(/\s+/g, ' ').trim())
      .find((x) => /최소 .*(이어야 합니다|이상이면 됩니다)/.test(x));
    const lNum = parseFloat((lLine || '').match(/최소 ([0-9,]+)/)?.[1]?.replace(/,/g, '') ?? 'NaN');

    console.log(`   ${c.name}`);
    console.log(`      랜딩: ${lLine ? lLine.slice(0, 84) : '(없음)'}`);
    console.log(`      체험: ${tLine ? tLine.slice(0, 84) : '(없음)'}`);
    if (!isFinite(lNum) || !isFinite(tNum)) { console.log('      ✗ 한쪽이 금액을 말하지 않았다'); bad++; continue; }
    if (Math.abs(lNum - tNum) > 1) {
      console.log(`      ✗ 두 화면의 금액이 다르다(랜딩 ${lNum} · 체험 ${tNum})`); bad++;
    }
    /* 그 금액이 정말 문제를 푸는가 — 랜딩 쪽에서 넣어 본다 */
    const q2 = Math.floor((lNum / c.sp) / REF);
    lApi.renderAudit(RULES.kr, lNum / c.sp, q2, REF, uK, '주', c.sp, lNum);
    const left = Array.from(lDoc.getElementById('rcAuditList').children)
      .filter((li) => li.className === 'warn').length;
    console.log(`      제안 금액으로 다시 → 남은 경고 ${left}건`);
    if (left) { console.log('      ✗ 제안한 금액으로도 경고가 남는다'); bad++; }
  }
  console.log();
}

/* ⑧ ★확인한 것 목록★ 랜딩과 같은 이름·같은 세 상태여야 한다.
   걸린 것만 보여 주면 "확인을 한 건가, 걸릴 게 없던 건가" 를 알 수 없다(회차 43과 같은 이유). */
{
  const T = await trialSay(`?src=kr&mk=005930&sp=3&gap=30&tp=3&inv=500&invk=${AMT}`);
  console.log('[체험 · 확인한 것] ' + (T.checkedHead || '(없음)'));
  console.log('   ' + T.checked.join(' · '));
  if (!T.checked.length) { console.log('   ✗ 확인 목록이 비었다'); bad++; }
  /* 랜딩과 같은 이름을 쓰는가 — 두 화면이 다른 말을 하면 안 된다 */
  for (const name of ['대체 관계', '최소 주문금액', '분할 매수 시간', '청산 조각', '물타기 예산', '레버리지']) {
    if (!T.checked.some((x) => x.includes(name))) {
      console.log(`   ✗ '${name}' 검사가 목록에 없다`); bad++;
    }
  }
  /* 안 고른 설정은 '해당 없음(–)' 이어야 한다 */
  const na = T.checked.filter((x) => x.startsWith('–'));
  if (!na.some((x) => x.includes('물타기 예산'))) {
    console.log('   ✗ 안 고른 물타기가 해당 없음으로 안 적혔다'); bad++;
  }
  /* 걸린 것이 있으면 '걸림(!)' 개수와 위쪽 경고 수가 맞아야 한다 */
  const T2 = await trialSay('?src=upbit&mk=KRW-BTC&sp=1&gap=30&tp=3&ss=10&sg=1800&inv=500&invk=40000');
  const hit = T2.checked.filter((x) => x.startsWith('!')).length;
  const warn = T2.warnCount;
  console.log(`[체험 · 걸림 대조] 확인목록 걸림 ${hit}건 · 경고 문장 ${warn}건`);
  T2.checked.forEach((x) => console.log('   ' + x));
  if (hit !== warn) { console.log('   ✗ 두 곳이 다른 말을 한다'); bad++; }
  console.log();
}

/* ⑨ ★다섯 자산군을 한 번씩 돌린다★
   회차 34에서 배운 것 — 요율·수량단위·통화·정규장·레버리지가 자산군마다 달라서,
   한 자산군에서 맞는 화면이 다른 자산군에서 틀릴 수 있다. 실제로 글로벌 선물의 손실이
   3분의 1 로 나오고 있었다. 그 교훈을 검증기에 박아 둔다. */
{
  const CASES = [
    { src: 'kr', mk: '005930', name: '국내주식' },
    { src: 'upbit', mk: 'KRW-BTC', name: '코인(원화)' },
    { src: 'us', mk: 'AAPL', name: '해외주식' },
    { src: 'spot', mk: 'BTCUSDT', name: '글로벌 현물' },
    { src: 'futures', mk: 'BTCUSDT', name: '글로벌 선물' },
  ];
  console.log('[다섯 자산군]');
  for (const c of CASES) {
    const rule = RULES[c.src];
    if (!rule) { console.log(`   ✗ ${c.name}: 규칙이 없다`); bad++; continue; }
    const krw = (rule.currency === 'KRW');
    const q = `?src=${c.src}&mk=${c.mk}&sp=3&gap=30&tp=3` + (krw ? `&inv=500&invk=${AMT}` : '');
    const R = await trialSay(q);
    const joined = R.items.join(' | ');
    console.log(`   ${c.name}: ${R.items.length}줄`);
    R.items.forEach((x) => console.log(`      - ${x}`));

    /* 왕복 비용은 어느 자산군에서도 그 자산군의 요율이어야 한다 */
    const wantPct = ((2 * rule.commission_rate + rule.sell_tax_rate) * 100);
    const m = joined.match(/왕복 ([0-9.]+)%/);
    if (!m) { console.log(`      ✗ ${c.name}: 왕복 비용을 말하지 않았다`); bad++; }
    else if (Math.abs(parseFloat(m[1]) - wantPct) > 0.005) {
      console.log(`      ✗ ${c.name}: 왕복 비용이 요율과 다르다(${m[1]}% vs ${wantPct.toFixed(2)}%)`); bad++;
    }
    /* 매도세가 있는 자산군만 매도세를 말한다 */
    if ((rule.sell_tax_rate > 0) !== /매도세/.test(joined)) {
      console.log(`      ✗ ${c.name}: 매도세 표기가 사실과 다르다`); bad++;
    }
    /* ★레버리지★ 있는 자산군만, 그리고 반드시 말해야 한다 */
    const levOn = Number(rule.leverage || 1) > 1;
    if (levOn !== /레버리지/.test(joined)) {
      console.log(`      ✗ ${c.name}: 레버리지 표기가 사실과 다르다(실제 ${rule.leverage}배)`); bad++;
    }
    /* ★통화가 다르면 금액 점검을 건너뛴 사유를 말한다★ 조용한 것과 괜찮은 것은 다르다 */
    if (!krw && !/금액·수량 점검은 하지 않았습니다/.test(joined)) {
      console.log(`      ✗ ${c.name}: 금액 점검을 건너뛴 사유가 없다`); bad++;
    }
    if (krw && /금액·수량 점검은 하지 않았습니다/.test(joined)) {
      console.log(`      ✗ ${c.name}: 원화인데 통화가 다르다고 했다`); bad++;
    }
    /* 원화 자산군은 금액을 말해야 한다 */
    if (krw && !/1회/.test(joined)) {
      console.log(`      ✗ ${c.name}: 원화인데 1회 주문금액을 말하지 않았다`); bad++;
    }
    /* 없는 최소 주문금액을 지어내지 않는다 */
    if (!krw && rule.min_order_amount <= 0 && /최소 주문금액/.test(joined)) {
      console.log(`      ✗ ${c.name}: 없는 최소 주문금액을 적었다`); bad++;
    }
  }
  console.log();
}

/* ⑦ 확인을 안 하고 온 사람 — 없는 값을 지어내지 않는다.
   ★두 경우를 갈라 본다★ 전에는 하나로 묶어 '줄이 있으면 실패' 로 봤는데, 그 쿼리에는
   `entry=rsi` 가 실려 있어 사실은 **빌더에서 규칙만 들고 온 사람**이었다. 그 사람에게는
   "종목이 없어 무엇을 점검하지 못했는지" 를 말해야 한다 — 조용한 것과 괜찮은 것은 다르다.
   금액·수량을 지어내면 안 된다는 원래 뜻은 그대로 지킨다(아래에서 그것만 따로 본다). */
{
  const T = await trialSay('?asset=stock&entry=rsi&exec=split&risk=both');
  const joined = T.items.join(' ');
  console.log(`[규칙만 들고 온 경우] 줄 ${T.items.length}개 · 사유 "${T.note}"`);
  T.items.forEach((x) => console.log(`      - ${x.slice(0, 100)}`));
  if (!/점검하지 못했습니다/.test(joined)) {
    console.log('  ✗ 무엇을 점검하지 못했는지 말하지 않았다'); bad++;
  }
  /* ★없는 값을 지어내지 않는다★ 시세가 없으니 금액·수량은 한 마디도 나오면 안 된다 */
  if (/원 이|주\(개\)를|1회 주문금액/.test(joined) || /[0-9]{1,3}(,[0-9]{3})+원/.test(joined)) {
    console.log('  ✗ 시세가 없는데 금액·수량을 적었다'); bad++;
  }
  console.log();
}

/* ⑦-2 진짜 맨손 — 규칙조차 없으면 할 말이 없다 */
{
  const T = await trialSay('?from=nav');
  console.log(`[맨손으로 온 경우] 상자 표시 ${T.shown} · 줄 ${T.items.length}개`);
  if (T.items.length) { console.log('  ✗ 아무 정보도 없는데 뭔가를 적었다'); bad++; }
  console.log();
}

/* ⑦-3 ★`inv` 는 «칸» 이지 금액이 아니다★ 랜딩은 `inv` 에 **구간**(500 = 500만원 이하)을
   담고, 점검용 정확한 금액은 `invk` 로 보낸다. 예전에는 체험 화면이 `inv` 를 원으로 읽어
   「투자금 500원 … 주문이 거부됩니다」 라는 **없는 경고**를 신청 화면에 띄웠다(60회차 실측).
   ★이 검사기가 그 버그를 놓쳤던 이유★ 픽스처가 `inv` 에 정확한 금액을 넣고 있었다 —
   랜딩이 실제로 보내는 모양이 아니었다. 그래서 **랜딩이 무엇을 보내는지**를 직접 읽어 확인한다. */
{
  const land = fs.readFileSync(path.join(ROOT, '_homepage_cafe24', 'finqai.php'), 'utf8');
  const i = land.indexOf('var bucket = planInvBucket(amt);');
  const blk = i >= 0 ? land.slice(i, i + 1200) : '';
  const hasInv = blk.includes("'inv=' + encodeURIComponent(bucket)");
  const hasAmt = blk.includes("'&invk=' + encodeURIComponent(Math.round(amt))");
  console.log(`[투자금 파라미터] 구간(inv) ${hasInv} · 점검용 정확한 금액(invk) ${hasAmt}`);
  if (!hasInv || !hasAmt) {
    console.log('  ✗ 랜딩이 inv(구간)와 invk(정확한 금액)를 함께 보내지 않는다 — 체험 화면이 구간을 금액으로 읽게 된다');
    bad++;
  }
  /* 체험 화면이 구간을 금액 계산에 쓰지 않는지도 본다 */
  if (/\(\s*invV\s*\/\s*splits\s*\)/.test(trial)) {
    console.log('  ✗ 체험 화면이 구간(inv)을 분할 계산에 쓰고 있다'); bad++;
  }
  console.log();
}

/* ⑧ ★링크가 체험 화면이 요구하는 것을 싣는가★ (14회차에 실제로 터진 자리)
   체험 화면은 `if (!MK[src] || !mk) return;` 로 시작한다 — `src` 하나가 빠지면
   「신청 전 알아둘 것」이 **통째로 침묵**한다. 화면에는 아무 표시도 안 나므로 눈으로는
   "원래 조용한 화면" 과 구별되지 않는다. 그래서 **링크를 만드는 코드**를 직접 읽어 확인한다.
   ★조건도 배포본에서 읽는다★ 필수 파라미터 목록을 여기 베껴 두면 체험 화면이 바뀔 때 갈라진다. */
{
  /* ★`return;` 까지 요구하지 않는다★ 그 자리를 블록 `{ … }` 으로 바꾸자마자 검사가
     '검사문을 못 찾았다' 로 죽었다(이 회차에 실제로 그랬다). 조건부만 본다. */
  const guard = trial.match(/if\s*\(!MK\[(\w+)\]\s*\|\|\s*!(\w+)\)/);
  if (!guard) {
    console.log('[CTA 파라미터] ✗ 체험 화면에서 필수 파라미터 검사문을 찾지 못했습니다'); bad++;
  } else {
    /* 검사문이 쓰는 변수(src, mk)가 어느 쿼리 키에서 왔는지 배포본에서 되짚는다.
       ★정규식을 문자열로 조립하지 않는다★ 템플릿 문자열이 백슬래시를 한 번 먹어
       `\s` 가 `s` 로 바뀐다(이 회차에 실제로 그렇게 어긋났다). 리터럴 정규식만 쓴다. */
    const need = [guard[1], guard[2]].map((v) => {
      const i = trial.indexOf('var ' + v + ' = q.get(');
      if (i < 0) return v;
      const m = trial.slice(i, i + 80).match(/q\.get\('([^']+)'\)/);
      return m ? m[1] : v;
    });
    /* ★범위를 좁혀 잡는다★ 처음엔 첫 `cta.href = '/trial.php...'` 부터 잘랐는데, 그건
       **빌더 CTA** 였고 끝을 `&hits=` 로 잡는 바람에 블록이 그 사이의 **공유 링크**까지
       삼켰다. 공유 링크에는 `&src=` 가 있어서, 결과 CTA 에서 `src` 를 지워도 검사가
       그대로 통과했다 — 실제로 지워 보고서야 알았다(통과만 보고 믿지 않는다). */
    const landingSrc = landing;
    const a0 = landingSrc.indexOf("var cta = document.getElementById('rcCta');");
    const s0 = a0 >= 0 ? landingSrc.indexOf("cta.href = '/trial.php?asset='", a0) : -1;
    const s1 = s0 >= 0 ? landingSrc.indexOf('planCtaApply', s0) : -1;
    const block = (s0 >= 0 && s1 > s0) ? landingSrc.slice(s0, s1) : '';
    if (!block) {
      console.log('[CTA 파라미터] ✗ 랜딩에서 결과 CTA 링크를 만드는 곳을 찾지 못했습니다'); bad++;
    } else {
      /* ★따옴표 바로 뒤라고 가정하지 않는다★ 실제 코드는 `'&from=check&mk='` 처럼
         한 리터럴에 두 키를 붙여 쓴다 — 그 가정 때문에 `mk` 를 없다고 잘못 말했다.
         주석에 적힌 예시를 세지 않도록 주석은 걷어낸 뒤 본다. */
      const code = block.replace(/\/\*[\s\S]*?\*\//g, '');
      const missing = need.filter((k) => code.indexOf('&' + k + '=') < 0);
      console.log(`[CTA 파라미터] 체험이 요구: ${need.join(', ')} · 결과 CTA 가 빠뜨린 것: ` +
                  (missing.length ? missing.join(', ') : '없음'));
      if (missing.length) {
        console.log(`  ✗ 결과 CTA 에 ${missing.join(', ')} 이(가) 없어 체험 화면이 점검을 통째로 건너뛴다`);
        bad++;
      }
    }
  }
  console.log();
}

if (bad) { console.log(`✗ 어긋남 ${bad}건`); process.exit(1); }
console.log('✓ 랜딩과 체험 신청서가 같은 말을 합니다.');
