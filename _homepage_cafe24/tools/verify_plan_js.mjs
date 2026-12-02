/* verify_plan_js.mjs — 랜딩에 **실제로 실린 JS** 로 주문 계획을 계산해 대조한다.
 *
 * 왜 이렇게까지 하나
 *   Python 대조기(`verify_order_plan.py`)는 같은 산수를 **다시 적어** 맞춰 보는 것이라,
 *   내가 두 곳에 똑같이 잘못 적으면 둘 다 통과한다. 여기서는 `finqai.php` 안의
 *   그 함수들을 그대로 떼어내 돌린다 — 화면이 쓰는 코드가 답한다.
 *
 * 무엇을 하나
 *   1. finqai.php 에서 주문계획 블록(planSplits … renderPlan)만 추출
 *   2. happy-dom 으로 #rcPlan 마크업만 있는 최소 DOM 을 만들고
 *   3. 실제 시세·실제 요율(우리 공개 API)로 renderPlan 을 돌려
 *   4. 표에 찍힌 숫자를 다시 계산해 맞춰 본다.
 *
 * 사용:  node _homepage_cafe24/tools/verify_plan_js.mjs
 * 종료코드 0 = 화면 숫자와 산수가 일치, 1 = 어긋남.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, '..', '..');
const { Window } = await import(pathToFileURL(
  path.join(ROOT, 'alpha-desktop', 'node_modules', 'happy-dom', 'lib', 'index.js')
).href);

const BASE = 'https://api.krai.co.kr';
const src = fs.readFileSync(path.join(ROOT, '_homepage_cafe24', 'finqai.php'), 'utf8');

/* 1) 주문계획 블록만 떼어낸다(규칙 조달부터 renderPlan 까지) — 표식은 코드 자체다 */
const start = src.indexOf("  var RULES_API = 'https://");
const endMark = '  (function planWire() {';
const end = src.indexOf(endMark);
if (start < 0 || end < 0 || end < start) {
  console.error('✗ finqai.php 에서 주문계획 블록을 찾지 못했습니다 (함수 이름이 바뀌었나요?)');
  process.exit(1);
}
let block = src.slice(start, end);

/* 스캔 표의 '내 투자금으로' 칸도 같은 규칙·같은 투자금을 쓴다 — 함께 떼어내 대조한다 */
const cs = src.indexOf('  function scanPlanCell(r) {');
const ce = src.indexOf('  function scanRow(r, curKey) {');
if (cs < 0 || ce < 0 || ce < cs) {
  console.error('✗ finqai.php 에서 scanPlanCell 을 찾지 못했습니다');
  process.exit(1);
}
block += String.fromCharCode(10) + src.slice(cs, ce);

/* 스캔 칸이 '이 종목에 넣을 돈' 을 정하는 판정(scanAmtFor)도 배포본에서 그대로 가져온다.
   ★이게 빠져 있어 이 검증기가 통째로 죽어 있었다★ 실행하면 `scanAmtFor is not defined` 로
   멈춰서, 주문 계획 표가 한동안 회귀 감시 밖에 있었다. 새 함수를 끼워 넣을 때는
   여기 범위도 같이 넓혀야 한다. */
const asS = src.indexOf('  function scanAmtFor(rule) {');
const asE = src.indexOf('  /* 환산해서 견준 것인지 각주로 밝힌다');
if (asS < 0 || asE < 0 || asE < asS) {
  console.error('✗ finqai.php 에서 scanAmtFor 를 찾지 못했습니다');
  process.exit(1);
}
block += String.fromCharCode(10) + src.slice(asS, asE);

/* 목표·손절·추적 손절 표도 같은 기준가를 쓴다 — 함께 떼어내 대조한다.
   ★여기가 이번에 고친 곳이다★ 전에는 트레일링이면 이 표를 통째로 감췄는데,
   엔진은 트레일링을 켜도 목표·손절을 먼저 평가한다. */
/* 지정가 기준가 헬퍼가 쓰는 pxTarget 도 **배포본에서 그대로** 가져온다 —
   여기서 베껴 쓰면 화면과 검증기가 갈라진다 */
const pxS = src.indexOf('  function pxTarget(c, entry, pct) {');
const pxE = src.indexOf('  function signals(c, entry, level) {');
if (pxS < 0 || pxE < 0) { console.log('✗ pxTarget 블록을 찾지 못했습니다'); process.exit(1); }
block += String.fromCharCode(10) + src.slice(pxS, pxE);

const lvS = src.indexOf('  function renderLevels(c, hits) {');
const lvE = src.indexOf("  var RULES_API = 'https://");
if (lvS < 0 || lvE < 0 || lvE < lvS) {
  console.error('✗ finqai.php 에서 renderLevels 를 찾지 못했습니다');
  process.exit(1);
}
block += String.fromCharCode(10) + src.slice(lvS, lvE);

/* 저장 규칙의 '내 투자금으로' 칸 — 규칙마다 분할 횟수가 다르다 */
const rpS = src.indexOf('  function rulePlanCell(r, ref) {');
const rpE = src.indexOf('  function applyRule(r) {');
if (rpS < 0 || rpE < 0 || rpE < rpS) {
  console.error('✗ finqai.php 에서 rulePlanCell 을 찾지 못했습니다');
  process.exit(1);
}
block += String.fromCharCode(10) + src.slice(rpS, rpE);

/* 공유 링크 인코딩·복원 — 링크가 규칙의 숫자를 잃어버리지 않는지 왕복으로 본다 */
const wsS = src.indexOf('  var WS_WIN = { 0: 1, 3: 1, 5: 1 };');
const wsE = src.indexOf('  function wsApply(got) {');
if (wsS < 0 || wsE < 0 || wsE < wsS) {
  console.error('✗ finqai.php 에서 공유 링크 인코딩부를 찾지 못했습니다');
  process.exit(1);
}
block += String.fromCharCode(10) + src.slice(wsS, wsE);

/* 조정값 문자열 — 공유 링크가 이제 조정값도 싣는다(80회차). 인코딩부가 `tuneKey` 를,
   복원부가 `tuneFromKey`(그리고 그것이 보는 `TUNE_SPEC`)를 부르므로 함께 떼어 온다.
   ★한 벌만 둔다★ 여기서 흉내 내지 않고 랜딩의 그 함수를 그대로 가져온다. */
const tuneCuts = [
  ['  var TUNE_SPEC = {', '  /* 조건별로 어떤 칸을 보여 줄지'],
  ['  function tuneKey(t) {', '  /* ── 실제로 다르게 들어가는 조정값만'],
  ['  function tuneFromKey(tn) {', '  function restoreSearchedMarket(code, src) {'],
];
for (const [s0, s1] of tuneCuts) {
  const i = src.indexOf(s0), j = src.indexOf(s1, i);
  if (i < 0 || j < 0 || j < i) {
    console.error('✗ finqai.php 에서 조정값 함수를 찾지 못했습니다: ' + s0.trim());
    process.exit(1);
  }
  block += String.fromCharCode(10) + src.slice(i, j);
}

/* 2) 최소 DOM */
const win = new Window({ url: 'https://example.test/' });
const doc = win.document;
doc.body.innerHTML = `
  <div class="rc-plan" id="rcPlan">
    <div class="pin"><input id="rcAmt"><span id="rcAmtCur"></span><span id="rcPlanSplit"></span></div>
    <table><tbody id="rcPlanBody"></tbody></table>
    <div id="rcPlanWarn" style="display:none"></div>
    <div id="rcPlanOk" style="display:none"></div>
    <p id="rcPlanNote"></p>
    <div id="rcLevels" style="display:none"></div>
    <div id="rcAudit" style="display:none"><ul id="rcAuditList"></ul>
      <div id="rcChecked" style="display:none"><b id="rcCheckedHead"></b>
        <ul id="rcCheckedList"></ul></div></div>
    <div id="rcCross" style="display:none"><table><tbody id="rcCrossBody"></tbody></table>
      <p id="rcCrossNote"></p></div>
    <!-- 자산군 전환은 화면에 있는 종목 칩만 쓴다 — 칩이 없으면 그 줄은 누를 수 없어야 한다 -->
    <div class="rc-opt" data-opt="market">
      <button type="button" data-val="KRW-BTC" data-src="upbit">비트코인</button>
      <button type="button" data-val="005930" data-src="kr">삼성전자</button>
      <button type="button" data-val="AAPL" data-src="us">애플</button>
      <button type="button" data-val="BTCUSDT" data-src="spot">BTC 현물</button>
    </div>
    <div id="rcAuto" style="display:none">
      <table><tbody id="rcAutoBody"></tbody></table>
      <p id="rcAutoNote"></p>
    </div>
    <!-- 차수 물타기 표 — 자산군 전수 검사에서 이 자리가 없어 '표가 비었다' 로 나왔다 -->
    <div id="rcDca" style="display:none">
      <table><tbody id="rcDcaBody"></tbody></table>
      <p id="rcDcaNote"></p>
    </div>
    <div id="rcLoss" style="display:none">
      <table><tbody id="rcLossBody"></tbody></table>
      <p id="rcLossNote"></p>
    </div>
    <div id="rcSched" style="display:none">
      <table><tbody id="rcSchedBody"></tbody></table>
      <div id="rcSchedWarn" style="display:none"></div>
      <p id="rcSchedNote"></p>
    </div>
  </div>
  <a id="rcCta" href="/trial.php?asset=stock"></a>`;

/* 3) 블록이 기대는 바깥 값들 — 랜딩과 같은 구현을 준다 */
const prelude = `
  var document = __doc, localStorage = __ls, window = __win, fetch = __fetch;
  var opt = __opt;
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
  var lastLv = null;
  /* 공유 링크부가 기대는 바깥 값들 — 랜딩과 같은 뜻으로만 준다 */
  var __wsRules = [];
  function rulesLoad() { return __wsRules; }
  function watchLoad() { return []; }
  var ENTRY_LABEL_RC = { rsi: 1, golden: 1, volume: 1, volatility: 1, bollinger: 1, macd: 1,
                         px_below: 1, px_above: 1 };
  var STRICT_P = { loose: 1, base: 1, tight: 1 };
`;
const epilogue = `
  return { renderPlan: renderPlan, planSplits: planSplits, planInvBucket: planInvBucket,
           scanPlanCell: scanPlanCell, schedDur: schedDur, renderLevels: renderLevels,
           renderLoss: renderLoss, renderAuto: renderAuto, renderAudit: renderAudit,
           renderCross: renderCross, renderSched: renderSched,
           rulePlanCell: rulePlanCell,
           wsEncode: wsEncode, wsDecode: wsDecode,
           setWsRules: function (v) { __wsRules = v; },
           state: function () { return rulesState; }, setLast: function (v) { lastLv = v; } };
`;

const store = {};
const ls = {
  getItem: (k) => (k in store ? store[k] : null),
  setItem: (k, v) => { store[k] = String(v); },
};
const opt = { src: 'upbit', market: 'KRW-BTC' };
const winStub = { __finqRule: { exec: 'split', tp: '2', risk: 'both' } };

const api = new Function('__doc', '__ls', '__win', '__fetch', '__opt',
  prelude + block + epilogue)(doc, ls, winStub, fetch, opt);

/* 4) 실데이터로 돌린다 */
const get = async (u) => {
  const r = await fetch(u);
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.json();
};
const MK = { upbit: 'coin_krw', kr: 'kr_stock', us: 'us_stock', spot: 'global_spot', futures: 'global_futures' };
const rulesDoc = await get(`${BASE}/api/public/market-rules`);
const RULES = rulesDoc.rules;

const CASES = [
  { src: 'upbit', code: 'KRW-BTC', name: '비트코인', amt: 10000000, exec: 'split' },
  { src: 'upbit', code: 'KRW-BTC', name: '비트코인(소액)', amt: 12000, exec: 'split' },
  { src: 'kr', code: '005930', name: '삼성전자', amt: 10000000, exec: 'split' },
  { src: 'kr', code: '005930', name: '삼성전자(소액)', amt: 300000, exec: 'split5' },
  { src: 'futures', code: 'BTCUSDT', name: 'BTC 선물', amt: 7000, exec: 'split' },
  /* ★칩에 없는 분할 횟수★ exec 만 보면 3회로 계산돼 1회 주문금액이 두 배 넘게 틀린다 */
  { src: 'kr', code: '005930', name: '삼성전자(7분할)', amt: 10000000, exec: 'split', splits: 7 },
  { src: 'upbit', code: 'KRW-BTC', name: '비트코인(20분할)', amt: 10000000, exec: 'split', splits: 20 },
];

const fmt = (v) => Math.round(v).toLocaleString('ko-KR');
const num = (s) => Number(String(s).replace(/[^0-9.\-]/g, ''));
let bad = 0;

for (const cs of CASES) {
  const d = await get(`${BASE}/api/public/daily-candles?code=${cs.code}&days=30&market=${MK[cs.src]}`);
  const rows = d.candles;
  const c = { close: rows.map((r) => r.close), date: rows.map((r) => r.date) };

  opt.src = cs.src; opt.market = cs.code;
  winStub.__finqRule = { exec: cs.exec, tp: '2', risk: 'both' };
  if (cs.splits) winStub.__finqRule.splits = cs.splits;
  doc.getElementById('rcAmt').value = String(cs.amt);
  api.setLast({ c, hits: [] });

  await new Promise((res) => {
    const tick = () => (api.state() === 'ok' ? res() : setTimeout(tick, 200));
    api.renderPlan(c, []);
    tick();
  });
  api.renderPlan(c, []);

  const cells = {};
  for (const tr of doc.getElementById('rcPlanBody').querySelectorAll('tr')) {
    cells[tr.querySelector('td.nm').textContent] = tr.querySelector('td.n').textContent;
  }
  const warn = doc.getElementById('rcPlanWarn');
  const ok = doc.getElementById('rcPlanOk');
  const shown = warn.style.display !== 'none' ? warn.textContent : ok.textContent;

  const rule = RULES[cs.src];
  const splits = api.planSplits(cs.exec);
  if (cs.splits && splits !== cs.splits) {
    console.log(`   ✗ 분할 횟수가 ${cs.splits} 인데 ${splits} 로 계산했다`); bad++;
  }
  const ref = c.close[c.close.length - 1];
  const per = cs.amt / splits;
  const qty = rule.integer_qty ? Math.floor(per / ref) : per / ref;
  const filled = qty * ref;
  const rt = filled * (2 * rule.commission_rate + rule.sell_tax_rate);

  console.log(`[${cs.name}] 기준가 ${ref} · 투자금 ${cs.amt} · ${splits}회`);
  console.log(`   화면: 1회 ${cells['1회 주문금액']} · 수량 ${cells['살 수 있는 수량']}` +
              (cells['사고팔면 드는 비용'] ? ` · 왕복 ${cells['사고팔면 드는 비용']}` : ''));
  console.log(`   판정: ${shown.trim().slice(0, 90)}`);

  const near = (a, b, tol) => Math.abs(a - b) <= tol;
  if (!near(num(cells['1회 주문금액']), per, Math.max(1, per * 0.001))) {
    console.log(`   ✗ 1회 주문금액 어긋남 (기대 ${per})`); bad++;
  }
  if (qty > 0 && !near(num(cells['사고팔면 드는 비용']), rt, Math.max(1, rt * 0.01))) {
    console.log(`   ✗ 왕복 비용 어긋남 (기대 ${rt})`); bad++;
  }
  const blocked = (rule.integer_qty && qty <= 0) ||
                  (rule.min_order_amount > 0 && per < rule.min_order_amount);
  if (blocked && warn.style.display === 'none') {
    console.log('   ✗ 주문이 막히는 설정인데 경고가 안 떴다'); bad++;
  }
  if (!blocked && warn.style.display !== 'none') {
    console.log('   ✗ 주문이 나가는 설정인데 경고가 떴다'); bad++;
  }
  console.log();
}

/* 스캔 표의 '내 투자금으로' 칸 — 되는 경우와 막히는 두 경우를 실시세로 확인한다 */
const strip = (h) => h.replace(/<[^>]*>/g, '').trim();
{
  const kr = await get(`${BASE}/api/public/daily-candles?code=005930&days=30&market=kr_stock`);
  const krLast = kr.candles[kr.candles.length - 1].close;
  const up = await get(`${BASE}/api/public/daily-candles?code=KRW-BTC&days=30&market=coin_krw`);
  const upLast = up.candles[up.candles.length - 1].close;
  winStub.__finqRule = { exec: 'split', tp: '2', risk: 'both' };

  /* 화면에서 하는 것과 같게 — 입력칸에 적고, 원화 자산을 한 번 그려 통화를 맞춘다 */
  const krC = { close: kr.candles.map((r) => r.close), date: kr.candles.map((r) => r.date) };
  const setAmt = (v) => {
    doc.getElementById('rcAmt').value = String(v);
    opt.src = 'kr'; opt.market = '005930';
    api.setLast({ c: krC, hits: [] });
    api.renderPlan(krC, []);
  };
  /* 칸에 왕복 비용 한 줄이 함께 들어간다 — 주문 가능 여부는 **앞부분**이다.
     비용 줄이 붙었다고 판정이 흐려지면 안 되므로 둘을 나눠서 본다. */
  const cellRaw = (r) => strip(api.scanPlanCell(r));
  const cell = (r) => cellRaw(r).replace(/\s*왕복\s*[0-9.]+%\s*$/, '').trim();
  const cellCost = (r) => (cellRaw(r).match(/왕복\s*([0-9.]+)%/) || [])[1] || null;

  setAmt(10000000);
  const okKr = cell({ src: 'kr', market: '005930', last: krLast });
  const wantQty = Math.floor((10000000 / 3) / krLast);
  console.log(`스캔 칸(삼성전자 · 1천만원 3분할): ${okKr}  (기대 ${wantQty}주)`);
  if (okKr !== `${wantQty.toLocaleString('ko-KR')}주`) { console.log('   ✗ 수량이 어긋난다'); bad++; }
  /* 비용 줄은 반드시 함께 붙어야 한다 — 자산군을 섞어 훑기 때문이다 */
  const okCost = cellCost({ src: 'kr', market: '005930', last: krLast });
  const wantCost = ((2 * RULES.kr.commission_rate + RULES.kr.sell_tax_rate) * 100).toFixed(2);
  console.log(`   왕복 비용 칸: ${okCost}% (요율 계산 ${wantCost}%)`);
  if (okCost !== wantCost) { console.log('   ✗ 왕복 비용이 요율과 어긋난다'); bad++; }

  setAmt(300000);
  const smallKr = cell({ src: 'kr', market: '005930', last: krLast });
  console.log(`스캔 칸(삼성전자 · 30만원 3분할): ${smallKr}  (1주 값 ${krLast})`);
  if (((300000 / 3) < krLast) !== (smallKr === '1주 미만')) { console.log('   ✗ 1주 미만 판정이 어긋난다'); bad++; }

  setAmt(12000);
  const tinyCoin = cell({ src: 'upbit', market: 'KRW-BTC', last: upLast });
  console.log(`스캔 칸(비트코인 · 1만2천원 3분할): ${tinyCoin}`);
  if (tinyCoin !== '최소주문 미달') { console.log('   ✗ 최소주문 미달을 못 잡았다'); bad++; }

  const noPrice = cell({ src: 'kr', market: '005930' });
  console.log(`스캔 칸(종가 없음): ${noPrice}`);
  if (noPrice !== '—') { console.log('   ✗ 종가가 없으면 지어내지 말아야 한다'); bad++; }
  console.log();
}

/* 주문 시간표 — 분할이 하루 장 안에 다 나가는지. 여기가 이 표를 만든 이유다 */
{
  const kr2 = await get(`${BASE}/api/public/daily-candles?code=005930&days=30&market=kr_stock`);
  const krC = { close: kr2.candles.map((r) => r.close), date: kr2.candles.map((r) => r.date) };
  const up2 = await get(`${BASE}/api/public/daily-candles?code=KRW-BTC&days=30&market=coin_krw`);
  const upC = { close: up2.candles.map((r) => r.close), date: up2.candles.map((r) => r.date) };

  const run = (src, market, c, splits, gap, amt) => {
    opt.src = src; opt.market = market;
    winStub.__finqRule = { exec: 'split', tp: '2', risk: 'both', splits, gap: String(gap) };
    doc.getElementById('rcAmt').value = String(amt);
    api.setLast({ c, hits: [] });
    api.renderPlan(c, []);
    const box = doc.getElementById('rcSched');
    const warn = doc.getElementById('rcSchedWarn');
    return {
      shown: box.style.display === 'block',
      warned: warn.style.display !== 'none',
      warn: strip(warn.innerHTML),
      note: strip(doc.getElementById('rcSchedNote').innerHTML),
      rows: [...doc.getElementById('rcSchedBody').querySelectorAll('tr')]
        .map((t) => strip(t.innerHTML).replace(/[ \t\n]+/g, ' ')),
    };
  };

  const SESS = RULES.kr.session_seconds;
  if (!SESS) { console.log('✗ 백엔드가 정규장 길이를 주지 않는다 — 배포 전인가?'); bad++; }
  console.log(`국내주식 정규장 ${SESS}초(${api.schedDur(SESS)}) · upbit 24시간=${RULES.upbit.always_open}`);

  const a1 = run('kr', '005930', krC, 20, 3600, 10000000);
  console.log(`[삼성전자 20회 × 1시간] 경고 ${a1.warned} · 줄 ${a1.rows.length}`);
  console.log(`   ${a1.warn.slice(0, 110)}`);
  if (!a1.warned) { console.log('   ✗ 19시간인데 경고가 없다'); bad++; }
  if (a1.rows.length !== 6) { console.log(`   ✗ 줄 접기가 안 됐다(${a1.rows.length}줄)`); bad++; }

  const a2 = run('kr', '005930', krC, 3, 30, 10000000);
  console.log(`[삼성전자 3회 × 30초] 경고 ${a2.warned} · 줄 ${a2.rows.length}`);
  console.log(`   ${a2.rows.join(' / ')}`);
  if (a2.warned) { console.log('   ✗ 60초인데 경고가 떴다'); bad++; }
  if (a2.rows.length !== 4) { console.log(`   ✗ 3회면 3줄+합계여야 한다(${a2.rows.length})`); bad++; }

  const a3 = run('upbit', 'KRW-BTC', upC, 20, 3600, 10000000);
  console.log(`[비트코인 20회 × 1시간] 경고 ${a3.warned} (24시간 시장)`);
  if (a3.warned) { console.log('   ✗ 24시간 시장인데 장 시간 경고가 떴다'); bad++; }
  if (!/24시간/.test(a3.note)) { console.log('   ✗ 24시간이라는 사실이 안 적혔다'); bad++; }

  const a4 = run('kr', '005930', krC, 1, 30, 10000000);
  console.log(`[삼성전자 한 번에] 시간표 표시 ${a4.shown}`);
  if (a4.shown) { console.log('   ✗ 한 번에 매수인데 시간표를 그렸다'); bad++; }

  // 경계 — 정규장과 딱 같은 길이면 넘은 것이 아니다
  /* ★청산도 나눠 나간다★ 남은 수량 ÷ 남은 조각 수, 마지막 조각은 잔량 전부 */
  const runSell = (splits, gap, sc, sg, amt) => {
    opt.src = 'kr'; opt.market = '005930';
    winStub.__finqRule = { exec: 'split', tp: '2', risk: 'both', splits, gap: String(gap),
                           ss: String(sc), sg: String(sg) };
    doc.getElementById('rcAmt').value = String(amt);
    api.setLast({ c: krC, hits: [] });
    api.renderPlan(krC, []);
    return [...doc.getElementById('rcSchedBody').querySelectorAll('tr')]
      .map((t) => strip(t.innerHTML).replace(/\s+/g, ' '));
  };
  const sellRows = runSell(3, 30, 3, 300, 10000000);
  const sellLines = sellRows.filter((r) => /청산/.test(r));
  console.log(`[청산 3회 × 5분] ${sellLines.join(' / ')}`);
  if (!sellLines.length) { console.log('   ✗ 청산 시간표가 없다'); bad++; }
  if (!/다 팔기까지/.test(sellRows.join(' '))) { console.log('   ✗ 합계 줄이 없다'); bad++; }
  const noSell = runSell(3, 30, 1, 300, 10000000);
  if (noSell.some((r) => /청산/.test(r))) { console.log('   ✗ 한 번에인데 청산 분할이 나왔다'); bad++; }

  const a5 = run('kr', '005930', krC, 14, SESS / 13, 10000000);
  console.log(`[삼성전자 14회 × ${Math.round(SESS / 13)}초] 총 = 정규장 정확히 → 경고 ${a5.warned}`);
  if (a5.warned) { console.log('   ✗ 같은 길이는 초과가 아니다'); bad++; }
  console.log();
}

/* 목표·손절·추적 손절 표 — 트레일링에서 감추던 것을 고쳤다 */
{
  const kr3 = await get(`${BASE}/api/public/daily-candles?code=005930&days=30&market=kr_stock`);
  const c3 = { close: kr3.candles.map((r) => r.close), date: kr3.candles.map((r) => r.date) };
  const ref = c3.close[c3.close.length - 1];
  const box = doc.getElementById('rcLevels');

  const draw = (rule) => {
    opt.src = 'kr'; opt.market = '005930';
    winStub.__finqRule = rule;
    api.renderLevels(c3, []);
    const rows = {};
    for (const tr of box.querySelectorAll('tr')) {
      const td = tr.querySelectorAll('td');
      /* ★ 는 '고르신 쪽' 표시다 — 이름 비교에서는 걷어낸다 */
      if (td.length >= 2) rows[strip(td[0].innerHTML).replace(/[★☆]/g, '').trim()] = strip(td[1].innerHTML);
    }
    return { shown: box.style.display === 'block', rows, note: strip(box.innerHTML).slice(-160) };
  };

  const num = (t) => Number(String(t).replace(/[^0-9.\-]/g, ''));

  const t1 = draw({ risk: 'trailing', tp: '2', tra: '1', trd: '0.5', exec: 'split', splits: 3 });
  console.log(`[트레일링] 표 표시=${t1.shown} · 줄 ${Object.keys(t1.rows).join(' / ')}`);
  if (!t1.shown) { console.log('   ✗ 트레일링인데 목표·손절 표가 감춰졌다'); bad++; }
  if (!('목표 +2%' in t1.rows) || !('손절 -1.5%' in t1.rows)) {
    console.log('   ✗ 트레일링에서 목표·손절 줄이 사라졌다'); bad++;
  }
  const armWant = ref * 1.01, floorWant = armWant * 0.995;
  const armGot = num(t1.rows['추적 발동 +1%']), floorGot = num(t1.rows['그때 매도선 -0.5%']);
  console.log(`   발동선 ${armGot} (기대 ${Math.round(armWant)}) · 매도선 ${floorGot} (기대 ${Math.round(floorWant)})`);
  if (Math.abs(armGot - armWant) > 1) { console.log('   ✗ 발동선이 어긋난다'); bad++; }
  if (Math.abs(floorGot - floorWant) > 1) { console.log('   ✗ 매도선이 어긋난다'); bad++; }
  if (!/대체하지 않습니다/.test(t1.note)) { console.log('   ✗ 대체가 아니라는 사실이 안 적혔다'); bad++; }

  const t2 = draw({ risk: 'both', tp: '2', exec: 'split', splits: 3 });
  console.log(`[목표·손절] 줄 ${Object.keys(t2.rows).join(' / ')}`);
  if ('추적 발동 +1%' in t2.rows) { console.log('   ✗ 트레일링이 아닌데 추적 줄이 나왔다'); bad++; }

  /* ★목표·손절은 끌 수 있는 것이 아니다★ 어느 쪽을 골라도 두 줄이 다 있어야 한다 */
  for (const risk of ['target', 'stop']) {
    const tx = draw({ risk, tp: '2', exec: 'split', splits: 3 });
    const has = ('목표 +2%' in tx.rows) && ('손절 -1.5%' in tx.rows);
    console.log(`[risk=${risk}] 목표·손절 두 줄 모두 있음 = ${has}`);
    if (!has) { console.log('   ✗ 한쪽을 감췄다 — 엔진은 둘 다 평가한다'); bad++; }
    if (!/둘 다/.test(tx.note)) { console.log('   ✗ 둘 다 설정된다는 사실이 안 적혔다'); bad++; }
  }

  /* ★절반매도★ 평단 대비 +N% 줄이 실제 가격으로 들어가는지 */
  const th = draw({ risk: 'both', tp: '2', exec: 'split', splits: 3, hf: '3' });
  const wantHalf = ref * 1.03;
  const gotHalf = num(th.rows['절반매도 +3%']);
  console.log(`[절반매도 +3%] ${gotHalf} (기대 ${Math.round(wantHalf)})`);
  if (Math.abs(gotHalf - wantHalf) > 1) { console.log('   ✗ 절반매도 가격이 어긋난다'); bad++; }
  if (!/절반만/.test(th.note) && !/평단가/.test(th.note)) {
    console.log('   ✗ 평단 기준이라는 단서가 없다'); bad++;
  }
  const thOff = draw({ risk: 'both', tp: '2', exec: 'split', splits: 3 });
  if ('절반매도 +3%' in thOff.rows) { console.log('   ✗ 안 골랐는데 절반매도 줄이 나왔다'); bad++; }

  const t3 = draw({ risk: 'trailing', tp: '5', tra: '3', trd: '2', exec: 'split', splits: 3 });
  const armWant3 = ref * 1.03, floorWant3 = armWant3 * 0.98;
  console.log(`[트레일링 +3%/-2%] 발동 ${num(t3.rows['추적 발동 +3%'])} · 매도 ${num(t3.rows['그때 매도선 -2%'])}` +
              ` (기대 ${Math.round(armWant3)} / ${Math.round(floorWant3)})`);
  if (Math.abs(num(t3.rows['추적 발동 +3%']) - armWant3) > 1) { console.log('   ✗ 발동선 어긋남'); bad++; }
  if (Math.abs(num(t3.rows['그때 매도선 -2%']) - floorWant3) > 1) { console.log('   ✗ 매도선 어긋남'); bad++; }
  if (!('목표 +5%' in t3.rows)) { console.log('   ✗ 목표 +5% 줄이 없다'); bad++; }
  console.log();
}

/* 손절이 걸리면 얼마인가 — 비용까지 더한 손실 한도 */
{
  const kr4 = await get(`${BASE}/api/public/daily-candles?code=005930&days=30&market=kr_stock`);
  const c4 = { close: kr4.candles.map((r) => r.close), date: kr4.candles.map((r) => r.date) };
  const refK = c4.close[c4.close.length - 1];
  const up4 = await get(`${BASE}/api/public/daily-candles?code=KRW-BTC&days=30&market=coin_krw`);
  const c5 = { close: up4.candles.map((r) => r.close), date: up4.candles.map((r) => r.date) };
  const refU = c5.close[c5.close.length - 1];
  const numL = (t) => Number(String(t).replace(/[^0-9.]/g, ''));

  const runLoss = (src, market, c, amt, splits, tp) => {
    opt.src = src; opt.market = market;
    winStub.__finqRule = { exec: 'split', tp, risk: 'both', splits, gap: '30' };
    doc.getElementById('rcAmt').value = String(amt);
    api.setLast({ c, hits: [] });
    api.renderPlan(c, []);
    const rows = {};
    for (const tr of doc.getElementById('rcLossBody').querySelectorAll('tr')) {
      const td = tr.querySelectorAll('td');
      if (td.length >= 3) rows[strip(td[0].innerHTML)] = [strip(td[1].innerHTML), strip(td[2].innerHTML)];
    }
    return { shown: doc.getElementById('rcLoss').style.display === 'block', rows,
             note: strip(doc.getElementById('rcLossNote').innerHTML) };
  };

  // 국내주식 — 증권거래세가 붙는 쪽
  const L1 = runLoss('kr', '005930', c4, 10000000, 3, '2');
  const q1 = Math.floor((10000000 / 3) / refK), tot1 = q1 * 3;
  const buy1 = tot1 * refK, sell1 = tot1 * refK * 0.985;
  const want1 = (buy1 - sell1) + buy1 * 0.00015 + sell1 * 0.00015 + sell1 * 0.0015;
  console.log(`[손실 한도 · 삼성전자 1천만/3분할] 합계 ${L1.rows['합계'][0]} (기대 -${Math.round(want1).toLocaleString('ko-KR')}원) · ${L1.rows['합계'][1]}`);
  console.log(`   수량 ${L1.rows['전량 체결 수량'][0]} · 손절가 ${L1.rows['손절가 -1.5%'][0]}`);
  if (!L1.shown) { console.log('   ✗ 표가 안 떴다'); bad++; }
  if (Math.abs(numL(L1.rows['합계'][0]) - want1) > 2) { console.log('   ✗ 합계가 어긋난다'); bad++; }
  if (numL(L1.rows['전량 체결 수량'][0]) !== tot1) { console.log('   ✗ 전량 수량이 어긋난다'); bad++; }
  if (!/한도이지 보장이 아닙니다/.test(L1.note)) { console.log('   ✗ 한도/보장 구분이 없다'); bad++; }
  // 비용이 더해져 손절 %보다 커야 한다
  const pct1 = numL(L1.rows['합계'][1]);
  if (!(pct1 > 1.5)) { console.log(`   ✗ 비용이 반영되지 않았다(${pct1}%)`); bad++; }

  // 코인 — 증권거래세가 없는 쪽
  const L2 = runLoss('upbit', 'KRW-BTC', c5, 10000000, 3, '5');
  const per2 = 10000000 / 3, q2 = per2 / refU, tot2 = q2 * 3;
  const buy2 = tot2 * refU, sell2 = tot2 * refU * 0.97;
  const want2 = (buy2 - sell2) + buy2 * 0.0005 + sell2 * 0.0005;
  console.log(`[손실 한도 · 비트코인 1천만/3분할 · 손절 -3%] 합계 ${L2.rows['합계'][0]} (기대 -${Math.round(want2).toLocaleString('ko-KR')}원) · ${L2.rows['합계'][1]}`);
  if (Math.abs(numL(L2.rows['합계'][0]) - want2) > 2) { console.log('   ✗ 합계가 어긋난다'); bad++; }
  const pct2 = numL(L2.rows['합계'][1]);
  if (!(pct2 > 3)) { console.log(`   ✗ 비용이 반영되지 않았다(${pct2}%)`); bad++; }

  /* ★보유선은 손절을 대체한다★ 손실 한도가 보유선 기준으로 커져야 한다 */
  const Lh = runLoss('kr', '005930', c4, 10000000, 3, '2');
  winStub.__finqRule = { exec: 'split', tp: '2', risk: 'both', splits: 3, gap: '30', hl: '10' };
  api.renderPlan(c4, []);
  const hRows = {};
  for (const tr of doc.getElementById('rcLossBody').querySelectorAll('tr')) {
    const td = tr.querySelectorAll('td');
    if (td.length >= 3) hRows[strip(td[0].innerHTML)] = [strip(td[1].innerHTML), strip(td[2].innerHTML)];
  }
  const hNote = strip(doc.getElementById('rcLossNote').innerHTML);
  console.log(`[보유선 -10%] 줄 ${Object.keys(hRows).join(' / ')}`);
  console.log(`   합계 ${(hRows['합계'] || ['—'])[0]} · ${(hRows['합계'] || ['', '—'])[1]}`);
  if (!('보유선 -10%' in hRows)) { console.log('   ✗ 보유선 줄이 없다'); bad++; }
  if ('손절가 -1.5%' in hRows) { console.log('   ✗ 대체됐는데 손절가로 계산했다'); bad++; }
  if (!/보유선 대신|보유선\(-10%\)에서 끊습니다|보유선/.test(hNote)) {
    console.log('   ✗ 대체 사실이 각주에 없다'); bad++;
  }
  // 손실률이 손절(1.5%)보다 훨씬 커야 한다
  const pctH = Number(String((hRows['합계'] || ['', '0'])[1]).replace(/[^0-9.]/g, ''));
  const pctS = Number(String((L1.rows['합계'] || ['', '0'])[1]).replace(/[^0-9.]/g, ''));
  console.log(`   손실률 보유선 ${pctH}% vs 손절 ${pctS}%`);
  if (!(pctH > pctS * 3)) { console.log('   ✗ 보유선인데 손실 한도가 커지지 않았다'); bad++; }
  console.log();

  // 주문이 안 나가는 설정이면 손실 표도 없어야 한다(나가지 않는 주문의 손실은 거짓이다)
  const L3 = runLoss('kr', '005930', c4, 300000, 5, '2');
  console.log(`[1주 미만 설정] 손실 표 표시 ${L3.shown}`);
  if (L3.shown) { console.log('   ✗ 주문이 안 나가는데 손실 표를 그렸다'); bad++; }
  console.log();
}

/* 자동보유선 계단 — 레벨 목표 = 첫 목표 + 레벨 × 스텝, 매도 = 남은 보유 × 비중% */
{
  const kr6 = await get(`${BASE}/api/public/daily-candles?code=005930&days=30&market=kr_stock`);
  const c7 = { close: kr6.candles.map((r) => r.close), date: kr6.candles.map((r) => r.date) };
  const refA = c7.close[c7.close.length - 1];
  opt.src = 'kr'; opt.market = '005930';
  winStub.__finqRule = { exec: 'split', tp: '2', risk: 'both', splits: 3, gap: '30',
                         af: '3', as: '3', ac: '30' };
  doc.getElementById('rcAmt').value = '10000000';
  api.setLast({ c: c7, hits: [] });
  api.renderPlan(c7, []);

  const rows = [...doc.getElementById('rcAutoBody').querySelectorAll('tr')]
    .map((t) => [...t.querySelectorAll('td')].map((d) => strip(d.innerHTML)));
  console.log(`[자동보유선 +3% / +3%씩 / 30%] ${rows.length}단계`);
  rows.forEach((r) => console.log('   ' + r.join(' | ')));

  /* 독립 계산 — 전량 36주(1회 12주 × 3회) 기준 */
  const q1 = Math.floor((10000000 / 3) / refA), tot = q1 * 3;
  let remain = tot, lvl = 0;
  const want = [];
  while (remain > 0 && lvl < 6) {
    const tgt = refA * (1 + (3 + lvl * 3) / 100);
    let sell = Math.floor(remain * 0.3);
    if (sell <= 0) sell = remain;
    remain -= sell;
    want.push([Math.round(tgt), sell]);
    lvl++;
  }
  const dataRows = rows.filter((r) => r.length >= 4);
  for (let i = 0; i < Math.min(dataRows.length, want.length); i++) {
    const gotPx = Number(dataRows[i][1].replace(/[^0-9]/g, ''));
    const gotQ = Number(dataRows[i][2].replace(/[^0-9]/g, ''));
    if (Math.abs(gotPx - want[i][0]) > 1 || gotQ !== want[i][1]) {
      console.log(`   ✗ ${i + 1}단계 어긋남: 화면 ${gotPx}/${gotQ} vs 기대 ${want[i][0]}/${want[i][1]}`);
      bad++;
    }
  }
  const aNote = strip(doc.getElementById('rcAutoNote').innerHTML);
  if (!/쓰이지 않고/.test(aNote)) { console.log('   ✗ 대체 사실이 각주에 없다'); bad++; }
  /* 안 골랐으면 표가 없어야 한다 */
  winStub.__finqRule = { exec: 'split', tp: '2', risk: 'both', splits: 3, gap: '30' };
  api.renderPlan(c7, []);
  if (doc.getElementById('rcAuto').style.display === 'block') {
    console.log('   ✗ 안 골랐는데 계단 표가 나왔다'); bad++;
  }
  console.log();
}

/* ★레버리지 자산군의 손실★ 손익은 명목가에 붙고, 실제로 묶이는 돈은 명목 ÷ 레버리지다.
   명목 기준으로만 말하면 글로벌 선물에서 손실을 **3분의 1** 로 말하게 된다 —
   같은 화면의 자산군 비교표는 "이익도 손실도 3배" 라고 적고 있는데도. */
{
  const fut = await get(`${BASE}/api/public/daily-candles?code=BTCUSDT&days=30&market=global_futures`);
  const cF = { close: fut.candles.map((r) => r.close), date: fut.candles.map((r) => r.date) };
  const refF = cF.close[cF.close.length - 1];
  const ruleF = RULES.futures;
  const uF = { pre: '', post: ' USDT' };
  const spF = 3, invF = ruleF.seed_cash;
  const perF = invF / spF;
  const qtyF = perF / refF;                       /* 선물은 소수 수량 */

  winStub.__finqRule = { exec: 'split', tp: '3', risk: 'both', gap: '30' };
  doc.getElementById('rcAmt').value = String(invF);
  api.renderLoss(ruleF, perF, qtyF, refF, uF, 'BTC', spF);
  const rowsF = Array.from(doc.getElementById('rcLossBody').children)
    .map((tr) => Array.from(tr.children).map((td) => td.textContent.replace(/\s+/g, ' ').trim()));
  console.log(`[레버리지 손실] ${ruleF.label} · 레버리지 ${ruleF.leverage}배 · 기준가 ${Math.round(refF)}`);
  rowsF.forEach((r) => console.log('   ' + r.join(' | ')));

  /* 독립 계산 */
  const totQtyF = qtyF * spF, buyF = totQtyF * refF, sellF = buyF * 0.98;
  const costF = buyF * ruleF.commission_rate + sellF * ruleF.commission_rate + sellF * ruleF.sell_tax_rate;
  const lossF = (buyF - sellF) + costF;
  const pctNotional = lossF / buyF * 100;
  const pctMargin = pctNotional * ruleF.leverage;
  console.log(`   독립 계산: 명목 ${pctNotional.toFixed(2)}% · 증거금 ${pctMargin.toFixed(2)}%`);

  const sumRow = rowsF.find((r) => r[0] === '합계');
  if (!sumRow || !sumRow[2].includes('증거금의')) {
    console.log('   ✗ 합계에 증거금 기준이 없다(명목만 말하면 3분의 1 이다)'); bad++;
  } else {
    const shown = parseFloat(sumRow[2].match(/증거금의 ([0-9.]+)%/)?.[1] ?? 'NaN');
    if (!(Math.abs(shown - pctMargin) < 0.02)) {
      console.log(`   ✗ 증거금 기준이 어긋난다: 화면 ${shown}% vs 계산 ${pctMargin.toFixed(2)}%`); bad++;
    }
  }
  /* 묶이는 증거금 줄 — 명목 ÷ 레버리지 */
  const mRow = rowsF.find((r) => r[0] === '묶이는 증거금');
  const wantMargin = buyF / ruleF.leverage;
  if (!mRow) { console.log('   ✗ 묶이는 증거금 줄이 없다'); bad++; }
  else if (Math.abs(num(mRow[1]) - wantMargin) > Math.max(1, wantMargin * 0.001)) {
    console.log(`   ✗ 증거금이 어긋난다: 화면 ${num(mRow[1])} vs 계산 ${wantMargin.toFixed(1)}`); bad++;
  }
  /* 연속 손실도 증거금 기준이어야 한다 */
  const f3 = rowsF.find((r) => r[0] === '3번 연속');
  const want3F = (1 - Math.pow(1 - pctMargin / 100, 3)) * 100;
  const got3F = parseFloat(String(f3 ? f3[2] : '').replace(/[^0-9.]/g, ''));
  console.log(`   3번 연속: 화면 ${got3F}% vs 계산(증거금) ${want3F.toFixed(2)}%`);
  if (!f3 || !/증거금의/.test(f3[2]) || !(Math.abs(got3F - want3F) < 0.05)) {
    console.log('   ✗ 연속 손실이 증거금 기준이 아니다'); bad++;
  }
  const noteF = strip(doc.getElementById('rcLossNote').innerHTML);
  if (!/레버리지 3배/.test(noteF)) { console.log('   ✗ 각주에 레버리지 설명이 없다'); bad++; }

  /* ★레버리지가 없는 자산군은 그대로여야 한다★ 반대로 고쳐 버리는 것도 버그다 */
  const krZ = await get(`${BASE}/api/public/daily-candles?code=005930&days=30&market=kr_stock`);
  const cZ = { close: krZ.candles.map((r) => r.close), date: krZ.candles.map((r) => r.date) };
  const refZ = cZ.close[cZ.close.length - 1];
  doc.getElementById('rcAmt').value = '10000000';
  api.renderLoss(RULES.kr, 10000000 / 3, Math.floor((10000000 / 3) / refZ), refZ,
                 { pre: '', post: '원' }, '주', 3);
  const rowsZ = Array.from(doc.getElementById('rcLossBody').children)
    .map((tr) => Array.from(tr.children).map((td) => td.textContent.trim()));
  if (rowsZ.some((r) => /증거금/.test(r.join(' ')))) {
    console.log('   ✗ 레버리지가 없는 자산군에 증거금을 말했다'); bad++;
  }
  console.log(`   [국내주식] 증거금 언급 없음 확인 · 합계 ${(rowsZ.find((r) => r[0] === '합계') || [])[2]}`);
  console.log();
}

/* ★자동보유선을 켜면 '고르신 목표·손절' 표가 무엇을 말해야 하는가★
   이 표는 화면에서 가장 먼저 읽히는 결과다. 자동보유선을 켜면 목표·절반매도·추적·보유선이
   쓰이지 않는데, 전에는 그 가격들을 그대로 "여기서 팝니다" 처럼 보여 줬다. 더 나빴던 것은
   보유선을 함께 켜면 **유일하게 남는 손절 줄을 취소선으로 지웠다**는 점이다. */
{
  const krV = await get(`${BASE}/api/public/daily-candles?code=005930&days=30&market=kr_stock`);
  const cV = { close: krV.candles.map((r) => r.close), date: krV.candles.map((r) => r.date) };
  const refV = cV.close[cV.close.length - 1];
  const readLv = () => {
    const box = doc.getElementById('rcLevels');
    return Array.from(box.querySelectorAll('tr')).map((tr) => ({
      text: tr.textContent.replace(/\s+/g, ' ').trim(),
      gone: /line-through/.test(tr.innerHTML),
    }));
  };

  /* ① 자동보유선 + 보유선 + 절반매도 + 추적 — 쓰이는 것만 살아 있어야 한다 */
  winStub.__finqRule = { entry: 'rsi', exec: 'split', tp: '3', risk: 'trailing',
                         tra: '0.5', trd: '0.3', hf: '2', hl: '10',
                         af: '3', as: '3', ac: '30' };
  api.renderLevels(cV, []);
  const rowsV = readLv();
  console.log('[목표·손절 표 · 자동보유선]');
  rowsV.forEach((r) => console.log(`   ${r.gone ? '(지움) ' : '       '}${r.text}`));

  const find = (re) => rowsV.find((r) => re.test(r.text));
  const mustGone = [[/목표 \+3%/, '목표'], [/절반매도/, '절반매도'],
                    [/추적 발동/, '추적'], [/보유선 -10%/, '보유선']];
  for (const [re, name] of mustGone) {
    const row = find(re);
    if (!row) { console.log(`   ✗ ${name} 줄이 아예 없다(있어야 대체됐다고 말할 수 있다)`); bad++; }
    else if (!row.gone) { console.log(`   ✗ ${name} 이 쓰이지 않는데 살아 있는 것처럼 적혔다`); bad++; }
    else if (!/대체됨/.test(row.text)) { console.log(`   ✗ ${name} 에 대체 사유가 없다`); bad++; }
  }
  /* 손절은 유일하게 남는 선이다 — 지우면 안 되고, 급락 안전장치라고 말해야 한다 */
  const slRow = find(/손절 -2%/);
  if (!slRow || slRow.gone) { console.log('   ✗ 유일하게 남는 손절을 지웠다'); bad++; }
  else if (!/급락 안전장치/.test(slRow.text)) { console.log('   ✗ 손절이 급락 안전장치라는 말이 없다'); bad++; }
  /* 실제로 처음 파는 가격을 이 표에서 바로 보여 준다 — 독립 계산과 대조 */
  const ahRow = find(/자동보유선 첫 목표/);
  const wantFirst = refV * 1.03;
  const gotFirst = num((ahRow || { text: '' }).text.match(/([0-9,]+)원/)?.[1] ?? 'NaN');
  console.log(`   첫 목표: 화면 ${gotFirst} vs 계산 ${Math.round(wantFirst)}`);
  if (!ahRow || Math.abs(gotFirst - wantFirst) > 1.5) {
    console.log('   ✗ 자동보유선 첫 목표가가 없거나 어긋난다'); bad++;
  }

  /* ② 자동보유선을 끄면 원래대로 — 반대로 고쳐 버리는 것도 버그다 */
  winStub.__finqRule = { entry: 'rsi', exec: 'split', tp: '3', risk: 'trailing',
                         tra: '0.5', trd: '0.3', hf: '2', hl: '10' };
  api.renderLevels(cV, []);
  const rows2 = readLv();
  const hold2 = rows2.find((r) => /보유선 -10%/.test(r.text));
  const half2 = rows2.find((r) => /절반매도/.test(r.text));
  const sl2 = rows2.find((r) => /손절 -2%/.test(r.text));
  console.log(`   [자동보유선 끔] 보유선 살아있음 ${hold2 && !hold2.gone} · 절반매도 살아있음 ${half2 && !half2.gone} · 손절 지움 ${sl2 && sl2.gone}`);
  if (!hold2 || hold2.gone) { console.log('   ✗ 보유선만 켰는데 보유선이 죽었다'); bad++; }
  if (!half2 || half2.gone) { console.log('   ✗ 절반매도가 살아 있어야 한다'); bad++; }
  if (!sl2 || !sl2.gone) { console.log('   ✗ 보유선이 켜졌으면 손절은 대체됐다고 말해야 한다'); bad++; }
  if (rows2.some((r) => /자동보유선 첫 목표/.test(r.text))) {
    console.log('   ✗ 안 켰는데 자동보유선 줄을 그렸다'); bad++;
  }
  console.log();
}

/* ★지정가 진입의 기준가★ '지정가 아래로 오면' 을 고르면 엔진은 그 가격에 닿았을 때 산다.
   그런데 화면은 기준가로 '그날 종가' 를 썼다 — 종가는 닿은 뒤 도로 올라간 값이라 지정가보다
   높고, 그 차이가 수량·목표가·손절가·손실 금액까지 전부 밀고 간다. */
{
  const krP = await get(`${BASE}/api/public/daily-candles?code=005930&days=90&market=kr_stock`);
  const cP = { close: krP.candles.map((r) => r.close), date: krP.candles.map((r) => r.date),
               low: krP.candles.map((r) => r.low), high: krP.candles.map((r) => r.high) };
  const lastP = cP.close[cP.close.length - 1];

  for (const [entry, pct] of [['px_below', '5'], ['px_above', '3']]) {
    const sign = (entry === 'px_below') ? -1 : 1;
    const wantRef = lastP * (1 + sign * parseFloat(pct) / 100);   /* 독립 계산 */
    winStub.__finqRule = { entry: entry, exec: 'split', tp: '3', risk: 'both', gap: '30', pxp: pct };
    opt.src = 'kr'; opt.market = '005930';
    doc.getElementById('rcAmt').value = '10000000';
    api.setLast({ c: cP, hits: [] });
    api.renderPlan(cP, []);
    api.renderLevels(cP, []);

    const planTxt = doc.getElementById('rcPlanBody').textContent.replace(/\s+/g, ' ');
    const lvTxt = doc.getElementById('rcLevels').textContent.replace(/\s+/g, ' ');
    const gotRef = num((planTxt.match(/기준가 ([0-9,]+)원/) || [])[1] || 'NaN');
    console.log(`[지정가 ${entry === 'px_below' ? '-' : '+'}${pct}%] 화면 기준가 ${fmt(gotRef)} vs 지정가 ${fmt(wantRef)} (마지막 종가 ${fmt(lastP)})`);
    if (!(Math.abs(gotRef - wantRef) <= 1)) {
      console.log('   ✗ 기준가가 지정가가 아니다'); bad++;
    }
    if (Math.abs(gotRef - lastP) <= 1) {
      console.log('   ✗ 기준가가 그냥 마지막 종가다(지정가를 반영하지 않았다)'); bad++;
    }
    /* 수량도 지정가로 계산돼야 한다 */
    const wantQty = Math.floor((10000000 / 3) / wantRef);
    if (!planTxt.includes(`${wantQty.toLocaleString('ko-KR')} 주`) &&
        !planTxt.includes(`${wantQty.toLocaleString('ko-KR')}주`)) {
      console.log(`   ✗ 수량이 지정가 기준(${wantQty}주)이 아니다`); bad++;
    }
    /* 목표·손절 표도 같은 기준을 써야 한다 — 두 표가 다른 기준이면 화면이 갈라진다 */
    if (!/지정가/.test(lvTxt)) { console.log('   ✗ 목표·손절 표가 지정가라고 말하지 않는다'); bad++; }
    const lvRef = num((lvTxt.match(/기준가([0-9,]+)원/) || [])[1] || 'NaN');
    if (!(Math.abs(lvRef - wantRef) <= 1)) {
      console.log(`   ✗ 두 표의 기준가가 다르다(계획 ${fmt(gotRef)} · 목표손절 ${fmt(lvRef)})`); bad++;
    }
  }

  /* ★스캔 칸·저장 규칙 칸도 같은 기준을 써야 한다★ (회차 39 인계)
     한 화면 안에서 위 표는 지정가로, 아래 칸은 종가로 세면 방문자는 어느 쪽을 믿어야 할지 모른다. */
  {
    doc.getElementById('rcAmt').value = '10000000';
    opt.src = 'kr';
    winStub.__finqRule = { entry: 'px_below', exec: 'split', tp: '3', risk: 'both',
                           gap: '30', pxp: '5', splits: 3 };
    /* ★두 기준이 갈라지는 값을 고른다★ 같은 수량이 나오는 값으로 재면 검사가 아무것도
       가려내지 못한다(처음에 300,000 으로 뒀다가 11주/11주로 같아 무의미했다) */
    const fakeLast = 350000;
    const wantPx = fakeLast * 0.95;
    const cellTxt = strip(api.scanPlanCell({ src: 'kr', market: '005930', last: fakeLast }));
    const wantQ = Math.floor((10000000 / 3) / wantPx);
    const closeQ = Math.floor((10000000 / 3) / fakeLast);
    console.log(`[스캔 칸 · 지정가 -5%] ${cellTxt} (지정가 ${fmt(wantPx)} → ${wantQ}주 / 종가 ${fmt(fakeLast)} → ${closeQ}주)`);
    if (!cellTxt.includes(`${wantQ.toLocaleString('ko-KR')}주`)) {
      console.log('   ✗ 스캔 칸이 지정가 기준이 아니다'); bad++;
    }
    if (wantQ === closeQ) {
      console.log('   ✗ 두 기준이 같은 수량을 내는 값이라 이 검사가 무의미하다 — 값을 바꿔야 한다'); bad++;
    } else if (cellTxt.includes(`${closeQ.toLocaleString('ko-KR')}주`)) {
      console.log('   ✗ 스캔 칸이 아직 종가로 세고 있다'); bad++;
    }

    /* 저장 규칙 칸 — 규칙마다 자기 진입 방식을 쓴다 */
    const refClose = cP.close[cP.close.length - 1];
    const wantPx2 = refClose * 0.95;
    const cellPx = api.rulePlanCell({ entry: 'px_below', pxp: '5', splits: 3, exec: 'split' }, wantPx2);
    const cellCl = api.rulePlanCell({ entry: 'rsi', splits: 3, exec: 'split' }, refClose);
    const wq = Math.floor((10000000 / 3) / wantPx2);
    const cq = Math.floor((10000000 / 3) / refClose);
    console.log(`[저장 규칙 칸] 지정가 규칙 ${cellPx.text} (기대 ${wq}주) · 보통 규칙 ${cellCl.text} (기대 ${cq}주)`);
    if (cellPx.text !== `${wq.toLocaleString('ko-KR')}주`) { console.log('   ✗ 지정가 규칙 칸이 어긋난다'); bad++; }
    if (cellCl.text !== `${cq.toLocaleString('ko-KR')}주`) { console.log('   ✗ 보통 규칙 칸이 어긋난다'); bad++; }

    /* 지정가가 아닌 규칙에는 스캔 칸도 종가를 써야 한다 */
    winStub.__finqRule = { entry: 'rsi', exec: 'split', tp: '3', risk: 'both', gap: '30', splits: 3 };
    const cellRsi = strip(api.scanPlanCell({ src: 'kr', market: '005930', last: fakeLast }));
    console.log(`   [지정가 아님] 스캔 칸 ${cellRsi} (종가 기준 ${closeQ}주)`);
    if (!cellRsi.includes(`${closeQ.toLocaleString('ko-KR')}주`)) {
      console.log('   ✗ 지정가가 아닌데 기준이 바뀌었다'); bad++;
    }
  }

  /* ★지정가가 아니면 그대로여야 한다★ 반대로 고쳐 버리는 것도 버그다 */
  winStub.__finqRule = { entry: 'rsi', exec: 'split', tp: '3', risk: 'both', gap: '30' };
  api.renderPlan(cP, []);
  const rsiRef = num((doc.getElementById('rcPlanBody').textContent.match(/기준가 ([0-9,]+)원/) || [])[1] || 'NaN');
  console.log(`   [지정가 아님] 기준가 ${fmt(rsiRef)} (마지막 종가 ${fmt(lastP)})`);
  if (Math.abs(rsiRef - lastP) > 1) { console.log('   ✗ 지정가가 아닌데 기준가가 바뀌었다'); bad++; }
  console.log();
}

/* 손실 한도 '연달아 걸리면' — 곱셈이므로 어긋나면 그냥 틀린 것이다.
   한 번의 손실만 보면 작아 보이고, 연달아 걸릴 때 얼마가 되는지는 아무도 안 알려 줬다. */
{
  const krL = await get(`${BASE}/api/public/daily-candles?code=005930&days=30&market=kr_stock`);
  const cL = { close: krL.candles.map((r) => r.close), date: krL.candles.map((r) => r.date) };
  const refL = cL.close[cL.close.length - 1];
  const uL = { pre: '', post: '원' };
  const rule = RULES.kr;
  const splitsL = 3;
  const qty1 = Math.floor((10000000 / splitsL) / refL);

  winStub.__finqRule = { exec: 'split', tp: '3', risk: 'both', gap: '30' };   /* 손절 -2% */
  api.renderLoss(rule, 10000000 / splitsL, qty1, refL, uL, '주', splitsL);
  const rowsL = Array.from(doc.getElementById('rcLossBody').children)
    .map((tr) => Array.from(tr.children).map((td) => td.textContent.replace(/\s+/g, ' ').trim()));
  console.log('[연달아 걸리면]');
  rowsL.forEach((r) => console.log('   ' + r.join(' | ')));

  /* 독립 계산 — 1회 손실률(비용 포함) */
  const totQty = qty1 * splitsL;
  const buyAmt = totQty * refL;
  const slPrice = refL * (1 - 2 / 100);
  const sellAmt = totQty * slPrice;
  const cost = buyAmt * rule.commission_rate + sellAmt * rule.commission_rate + sellAmt * rule.sell_tax_rate;
  const r1 = ((buyAmt - sellAmt) + cost) / buyAmt;
  for (const n of [2, 3, 5]) {
    const wantPct = (1 - Math.pow(1 - r1, n)) * 100;
    const row = rowsL.find((x) => x[0] === `${n}번 연속`);
    const gotPct = parseFloat(String(row ? row[2] : '').replace(/[^0-9.]/g, ''));
    console.log(`   ${n}번 연속: 화면 ${gotPct}% vs 계산 ${wantPct.toFixed(2)}%`);
    if (!row || !(Math.abs(gotPct - wantPct) < 0.02)) {
      console.log('   ✗ 연속 손실이 곱셈과 어긋난다'); bad++;
    }
  }
  /* 본전까지 — 잃은 만큼만 오르면 된다고 읽히면 안 된다 */
  const back = (1 / Math.pow(1 - r1, 5) - 1) * 100;
  const backRow = rowsL.find((x) => x[0] === '본전까지');
  const backGot = parseFloat(String(backRow ? backRow[1] : '').replace(/[^0-9.]/g, ''));
  console.log(`   본전까지: 화면 +${backGot}% vs 계산 +${back.toFixed(2)}%`);
  if (!backRow || !(Math.abs(backGot - back) < 0.02)) { console.log('   ✗ 본전 상승률이 어긋난다'); bad++; }
  /* 5번 연속 손실률보다 본전 상승률이 커야 한다 — 이게 이 줄을 넣은 이유다 */
  const loss5 = (1 - Math.pow(1 - r1, 5)) * 100;
  if (!(back > loss5)) { console.log('   ✗ 본전 상승률이 손실률보다 작다(산수가 깨졌다)'); bad++; }

  /* 가정을 밝히지 않으면 예측으로 읽힌다 */
  const nL = strip(doc.getElementById('rcLossNote').innerHTML);
  if (!/그렇게 된다는 예측이 아니라/.test(nL)) { console.log('   ✗ 예측이 아니라는 각주가 없다'); bad++; }
  if (!/투자금을 고정해 두면/.test(nL)) { console.log('   ✗ 가정(전액 재투입)의 한계를 안 적었다'); bad++; }

  /* ★보유선을 켜면 기준이 보유선이다★ 연속 손실도 그 선으로 커져야 한다 */
  winStub.__finqRule = { exec: 'split', tp: '3', risk: 'both', gap: '30', hl: '10' };
  api.renderLoss(rule, 10000000 / splitsL, qty1, refL, uL, '주', splitsL);
  const hold3 = Array.from(doc.getElementById('rcLossBody').children)
    .map((tr) => Array.from(tr.children).map((td) => td.textContent.trim()))
    .find((x) => x[0] === '3번 연속');
  const hold3Pct = parseFloat(String(hold3 ? hold3[2] : '').replace(/[^0-9.]/g, ''));
  const base3Pct = (1 - Math.pow(1 - r1, 3)) * 100;
  console.log(`   [보유선 -10%] 3번 연속 ${hold3Pct}% (손절 기준 ${base3Pct.toFixed(2)}%)`);
  if (!(hold3Pct > base3Pct)) { console.log('   ✗ 보유선인데 손실이 커지지 않았다'); bad++; }
  console.log();
}

/* ★시간표의 두 줄이 같은 시각을 찍으면 안 된다★ 분 단위로 반올림하던 때 30초 간격 5분할이
   4회차(1분 30초)와 5회차(2분)를 **둘 다 «+2분»** 으로 찍었다(라이브 실측 2026-08-27).
   회차마다 시각이 달라야 시간표다 — 화면에 찍힌 글자로 확인한다. */
{
  /* 이 검사는 **시각 칸의 글자**만 본다 — 수량·금액은 위에서 실데이터로 이미 대조했다.
     그래서 여기서는 시세를 또 부르지 않는다(같은 API 를 반복해 부르면 429 로 막힌다). */
  const ref9 = 100000;
  const u9 = { pre: '', post: '원' };
  for (const [gap, splits] of [['30', 5], ['30', 8], ['300', 4], ['1800', 3], ['3600', 5]]) {
    winStub.__finqRule = { exec: 'split', tp: '3', risk: 'both', gap: gap, splits: splits };
    api.renderSched(RULES.kr, 10000000, Math.floor(10000000 / ref9), ref9, u9, '주', splits);
    const trs = Array.from(doc.getElementById('rcSchedBody').querySelectorAll('tr'));
    /* '회차' 줄만 본다 — 합계·청산 줄은 칸 구성이 다르다 */
    const when = trs
      .filter((tr) => tr.children.length >= 2 && /^\d+회차$/.test(tr.children[0].textContent.trim()))
      .map((tr) => tr.children[1].textContent.trim());
    const dup = when.filter((v, i) => when.indexOf(v) !== i);
    console.log(`   [시간표 ${gap}초 × ${splits}회] ${when.join(' / ')}`);
    if (dup.length) {
      console.log(`   ✗ 두 줄이 같은 시각을 찍었다: ${dup.join(', ')}`); bad++;
    }
    if (when.length < 2) {
      console.log(`   ✗ 회차 줄이 ${when.length}개뿐이라 시각을 견줄 수 없다`); bad++;
    }
  }
  console.log();
}

/* 청산 시간표는 사는 쪽과 별개다 — '한 번에 매수' 라도 분할매도를 켰으면 나와야 한다 */
{
  const kr8 = await get(`${BASE}/api/public/daily-candles?code=005930&days=30&market=kr_stock`);
  const c8 = { close: kr8.candles.map((r) => r.close), date: kr8.candles.map((r) => r.date) };
  const ref8 = c8.close[c8.close.length - 1];
  const u8 = { pre: '', post: '원' };
  const qty8 = Math.floor(10000000 / ref8);

  /* ① 한 번에 매수 + 분할매도 3조각 → 청산 줄이 나와야 한다 */
  winStub.__finqRule = { exec: 'once', tp: '3', risk: 'both', gap: '30', ss: '3', sg: '1800' };
  api.renderSched(RULES.kr, 10000000, qty8, ref8, u8, '주', 1);
  let txt = doc.getElementById('rcSchedBody').textContent.replace(/\s+/g, ' ');
  console.log(`[청산 시간표 · 한 번에 매수] 표시 ${doc.getElementById('rcSched').style.display}`);
  console.log(`   ${txt.slice(0, 120)}`);
  if (doc.getElementById('rcSched').style.display !== 'block') {
    console.log('   ✗ 분할매도를 켰는데 시간표가 안 나온다'); bad++;
  }
  if (!/청산 1조각/.test(txt)) { console.log('   ✗ 청산 조각 줄이 없다'); bad++; }
  if (!/한 번에 매수/.test(txt)) { console.log('   ✗ 사는 쪽이 한 번이라는 사실을 안 적었다'); bad++; }

  /* ② 한 번에 매수 + 분할매도도 없음 → 표가 없어야 한다(군더더기) */
  winStub.__finqRule = { exec: 'once', tp: '3', risk: 'both', gap: '30' };
  api.renderSched(RULES.kr, 10000000, qty8, ref8, u8, '주', 1);
  if (doc.getElementById('rcSched').style.display === 'block') {
    console.log('   ✗ 나눌 것이 없는데 표를 그렸다'); bad++;
  }

  /* ③ 파는 쪽이 하루 장을 넘기면 경고한다(전에는 사는 쪽만 봤다) */
  winStub.__finqRule = { exec: 'once', tp: '3', risk: 'both', gap: '30', ss: '10', sg: '3600' };
  api.renderSched(RULES.kr, 10000000, qty8, ref8, u8, '주', 1);
  const w = doc.getElementById('rcSchedWarn');
  const overWant = (10 - 1) * 3600 > Number(RULES.kr.session_seconds || 0);   /* 독립 계산 */
  console.log(`   [청산 장 초과] 독립 ${overWant} · 경고 ${w.style.display === 'block'}`);
  console.log(`   ${strip(w.innerHTML).slice(0, 90)}`);
  if (overWant !== (w.style.display === 'block' && /청산도 다 팔기까지/.test(w.innerHTML))) {
    console.log('   ✗ 파는 쪽 장 초과 경고가 어긋난다'); bad++;
  }
  /* ★"그럼 언제 다 나가요?" 까지 답한다★ 정규장 길이로 나눈 거래일 수를 독립 계산과 대조 */
  const wantDays = Math.ceil(((10 - 1) * 3600) / Number(RULES.kr.session_seconds));
  console.log(`   [거래일 환산] 독립 계산 ${wantDays}거래일`);
  if (!w.innerHTML.includes(`${wantDays}거래일`)) {
    console.log('   ✗ 거래일 수가 독립 계산과 다르다'); bad++;
  }
  /* 휴장일을 우리가 모른다는 사실도 함께 적어야 한다(백엔드가 준 문장만 쓴다) */
  if (RULES.kr.session_caveat && !w.innerHTML.includes(RULES.kr.session_caveat)) {
    console.log('   ✗ 휴장일 단서를 안 적었다'); bad++;
  }
  /* 24시간 자산군에는 거래일 환산이 없어야 한다 — 넘길 장이 없다 */
  api.renderSched(RULES.upbit, 10000000, 0.1, 95000000, { pre: '', post: '원' }, '개', 1);
  if (/거래일/.test(doc.getElementById('rcSchedWarn').innerHTML)) {
    console.log('   ✗ 24시간 자산군에 거래일 환산을 적었다'); bad++;
  }
  console.log();
}

/* 스캔 표의 '내 투자금으로 · 왕복 비용' — 자산군을 섞어 훑으므로 줄마다 비용이 다르다 */
{
  doc.getElementById('rcAmt').value = '10000000';
  winStub.__finqRule = { exec: 'split', tp: '3', risk: 'both', gap: '30' };
  opt.src = 'kr';
  const cells = [
    { src: 'kr', last: 257000, name: '국내주식 종목' },
    { src: 'upbit', last: 95000000, name: '코인 종목' },
    { src: 'us', last: 230, name: '해외주식 종목' },
  ];
  for (const c of cells) {
    const html = api.scanPlanCell({ src: c.src, last: c.last });
    const txt = html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
    const rule = RULES[c.src];
    const wantPct = ((2 * rule.commission_rate + rule.sell_tax_rate) * 100).toFixed(2);
    console.log(`[스캔 칸 · ${c.name}] ${txt} (요율 계산 왕복 ${wantPct}%)`);
    if (!txt.includes(`왕복 ${wantPct}%`)) { console.log('   ✗ 왕복 비용이 요율과 어긋난다'); bad++; }
  }
  /* 주문이 막히는 줄에도 비용은 적힌다 — 자산군을 고르는 판단에 필요한 사실이다 */
  doc.getElementById('rcAmt').value = '300000';
  const blocked = api.scanPlanCell({ src: 'kr', last: 257000 }).replace(/<[^>]*>/g, ' ');
  console.log(`[스캔 칸 · 1주 미만] ${blocked.replace(/\s+/g, ' ').trim()}`);
  if (!/1주 미만/.test(blocked) || !/왕복/.test(blocked)) {
    console.log('   ✗ 막히는 줄에서 비용이 사라졌다'); bad++;
  }
  doc.getElementById('rcAmt').value = '10000000';
  console.log();
}

/* 자산군 비교표 — 왕복 비용은 **요율에서 나온 값**이라 백엔드 숫자와 딱 맞아야 한다.
   여기가 어긋나면 방문자는 자산군을 잘못 고른다(국내주식은 매도세 때문에 코인의 두 배 가까이다). */
{
  const ORDER = ['kr', 'upbit', 'us', 'spot', 'futures'];
  winStub.__finqRule = { exec: 'split', tp: '3', risk: 'both', gap: '3600', ss: '10', sg: '3600' };
  opt.src = 'kr';
  api.renderCross(14);
  const rows = Array.from(doc.getElementById('rcCrossBody').children);
  console.log(`[자산군 비교] ${rows.length}줄`);
  if (rows.length !== ORDER.length) { console.log(`   ✗ ${ORDER.length}줄이어야 한다`); bad++; }
  rows.forEach((tr, i) => {
    const k = ORDER[i], rule = RULES[k];
    const tds = Array.from(tr.children).map((td) => td.textContent.replace(/\s+/g, ' ').trim());
    console.log(`   ${tds[0]} | ${tds[1]} | ${tds[2]} | ${tds[3]} | ${tds[4]}`);
    /* 왕복 비용률 — 백엔드 요율로 독립 계산 */
    const want = (2 * rule.commission_rate + rule.sell_tax_rate) * 100;
    const shown = parseFloat(String(tds[1]).match(/^([0-9.]+)%/)?.[1] ?? 'NaN');
    if (!(Math.abs(shown - want) < 0.005)) {
      console.log(`   ✗ 왕복 비용이 요율과 어긋난다: 화면 ${shown}% vs 요율 ${want.toFixed(4)}%`); bad++;
    }
    /* ★목표에서 차지하는 비중★ 고른 목표와 왕복 비용의 비율 — 독립 계산과 대조한다.
       예측이 아니라 두 숫자의 나눗셈이므로, 어긋나면 그냥 틀린 것이다. */
    const wantShare = want / 3 * 100;                    /* 이 회차의 목표는 +3% */
    const shownShare = parseFloat(String(tds[2]).match(/^([0-9.]+)%/)?.[1] ?? 'NaN');
    if (!(Math.abs(shownShare - wantShare) < 0.55)) {
      console.log(`   ✗ 목표 대비 비중이 어긋난다: 화면 ${shownShare}% vs 계산 ${wantShare.toFixed(2)}%`); bad++;
    }
    if (!tds[2].includes('목표 +3% 중')) { console.log('   ✗ 어느 목표 기준인지 안 적었다'); bad++; }
    /* 수량 단위 · 최소 주문 · 레버리지 — 있는 것만, 없는 걸 지어내면 안 된다 */
    const wantUnit = rule.integer_qty ? '1주 단위' : '소수점 가능';
    if (!tds[3].includes(wantUnit)) { console.log(`   ✗ 주문 단위가 다르다(${wantUnit})`); bad++; }
    if (rule.min_order_amount > 0 && !/최소/.test(tds[3])) { console.log('   ✗ 최소 주문금액이 빠졌다'); bad++; }
    if (!(rule.min_order_amount > 0) && /최소/.test(tds[3])) { console.log('   ✗ 없는 최소 주문금액을 적었다'); bad++; }
    if (rule.leverage > 1 && !/레버리지/.test(tds[3])) { console.log('   ✗ 레버리지를 안 적었다'); bad++; }
    if (!(rule.leverage > 1) && /레버리지/.test(tds[3])) { console.log('   ✗ 없는 레버리지를 적었다'); bad++; }
    /* 장 시간 초과 — 정규장 자산군만, 독립 계산과 대조 */
    const over = !rule.always_open && rule.session_seconds > 0 && 13 * 3600 > rule.session_seconds;
    if (over !== /하루 장/.test(tds[5])) { console.log('   ✗ 장 초과 판단이 다르다'); bad++; }
  });
  /* 지금 보는 자산군이 표시돼야 한다 */
  if (!/(지금)/.test(rows[0].textContent)) { console.log('   ✗ 지금 보는 자산군 표시가 없다'); bad++; }
  /* ★누르면 종목도 바뀐다★ 어디로 가는지 적지 않으면 결과가 왜 달라졌는지 알 수 없다.
     지금 보는 자산군 줄은 갈 곳이 없으므로 누를 수 없어야 한다. */
  rows.forEach((tr, i) => {
    const isMe = ORDER[i] === 'kr';
    const clickable = tr.className.indexOf('go') >= 0;
    const labeled = /누르면 .+으?로 다시 확인/.test(tr.textContent);
    if (isMe && (clickable || labeled)) { console.log('   ✗ 지금 보는 자산군인데 이동을 권했다'); bad++; }
    if (!isMe && clickable !== labeled) {
      console.log(`   ✗ ${ORDER[i]}: 누를 수 있는지와 안내가 어긋난다(누름 ${clickable} / 안내 ${labeled})`); bad++;
    }
  });
  const goN = rows.filter((tr) => tr.className.indexOf('go') >= 0).length;
  console.log(`   눌러서 전환 가능한 줄 ${goN}개 (화면에 칩이 있는 자산군만)`);
  /* 칩을 둔 자산군(upbit·us·spot) 셋은 눌러야 하고, 칩이 없는 futures 는 누를 수 없어야 한다 */
  if (goN !== 3) { console.log('   ✗ 칩이 있는 자산군만 눌리는지 확인 필요(기대 3개)'); bad++; }
  const futRow = rows[ORDER.indexOf('futures')];
  if (futRow.className.indexOf('go') >= 0) {
    console.log('   ✗ 화면에 종목 칩이 없는데 전환을 권했다'); bad++;
  }
  /* ★목표를 안 골랐으면 비중을 지어내지 않는다★ */
  winStub.__finqRule = { exec: 'split', risk: 'both', gap: '30' };
  api.renderCross(3);
  const noTp = Array.from(doc.getElementById('rcCrossBody').children)
    .map((tr) => tr.children[2].textContent.trim());
  console.log(`   [목표 미선택] 비중 칸: ${noTp.join(' / ')}`);
  if (noTp.some((v) => v !== '—')) { console.log('   ✗ 목표가 없는데 비중을 적었다'); bad++; }
  /* 원래 설정으로 되돌려 각주를 본다 */
  winStub.__finqRule = { exec: 'split', tp: '3', risk: 'both', gap: '3600', ss: '10', sg: '3600' };
  api.renderCross(14);
  const cNote = strip(doc.getElementById('rcCrossNote').innerHTML);
  if (!/환율을 지어내지 않습니다/.test(cNote)) { console.log('   ✗ 통화가 다르다는 각주가 없다'); bad++; }
  if (!/얼마를 번다는 뜻이 아닙니다/.test(cNote)) { console.log('   ✗ 비중이 수익이 아니라는 각주가 없다'); bad++; }
  console.log();
}

/* '이 설정에서 알아둘 것' — 흩어진 사실을 모은 것이므로 **원래 표와 같은 말**을 해야 한다.
   여기가 갈리면 한 화면 안에서 두 가지를 말하게 된다. */
{
  const krA = await get(`${BASE}/api/public/daily-candles?code=005930&days=30&market=kr_stock`);
  const cA = { close: krA.candles.map((r) => r.close), date: krA.candles.map((r) => r.date) };
  const refA = cA.close[cA.close.length - 1];
  const rk = RULES.kr;
  const uA = { pre: '', post: '원' };
  const items = () => Array.from(doc.getElementById('rcAuditList').children)
    .map((li) => ({ k: li.className, t: strip(li.innerHTML) }));

  /* ★안내 줄이 늘어도 안 깨지게 센다★ '필요 투자금' 같은 안내는 회차마다 늘 수 있다.
     세는 대상은 **그 경우가 말해야 하는 줄**이지 전체 줄 수가 아니다. */
  const CAP_RE = /최소 .*(이어야 합니다|이상이면 됩니다)/;
  const say = (label, n) => {
    const rows = items().filter((r) => !CAP_RE.test(r.t));
    console.log(`[알아둘 것 · ${label}] ${rows.length}줄`);
    rows.forEach((r) => console.log(`   (${r.k}) ${r.t}`));
    if (rows.length !== n) { console.log(`   ✗ ${n}줄이어야 한다`); bad++; }
    return rows;
  };

  /* (1) 자동보유선 — 네 가지가 한꺼번에 쓰이지 않는다고 말해야 한다 */
  winStub.__finqRule = { exec: 'split', tp: '3', risk: 'trailing', tra: '0.5', trd: '0.3',
                         hf: '2', hl: '10', af: '3', as: '3', ac: '30', gap: '30' };
  api.renderAudit(rk, 3333333, 12, refA, uA, '주', 3, 10000000);
  {
    /* ★기대값이 바뀐 이유★ '걸린 것이 없다' 는 이제 **경고 유무**로 판단한다.
       안내(mute) 줄이 있다고 걸린 게 아니므로, 경고가 없으면 그 문장이 함께 나온다. */
    const rowsAh = say('자동보유선 + 목표 + 절반 + 추적 + 보유선', 2);
    const [r] = rowsAh;
    if (!rowsAh.some((x) => x.k === 'ok' && /막히는 것은 없습니다/.test(x.t))) {
      console.log('   ✗ 경고가 없는데 "막히는 것은 없습니다" 를 말하지 않았다'); bad++;
    }
    for (const must of ['목표 +3%', '절반매도 +2%', '추적 손절', '보유선 -10%', '쓰이지 않습니다', '손절 -2%']) {
      if (!r || !r.t.includes(must)) { console.log(`   ✗ "${must}" 이 없다`); bad++; }
    }
  }

  /* (2) 보유선만 — 손절을 대체한다 */
  winStub.__finqRule = { exec: 'split', tp: '3', risk: 'both', hl: '10', gap: '30' };
  api.renderAudit(rk, 3333333, 12, refA, uA, '주', 3, 10000000);
  {
    const rowsHold = say('보유선만', 2);
    const [r] = rowsHold;
    if (!rowsHold.some((x) => x.k === 'ok' && /막히는 것은 없습니다/.test(x.t))) {
      console.log('   ✗ 경고가 없는데 "막히는 것은 없습니다" 를 말하지 않았다'); bad++;
    }
    if (!r || !/보유선이 손절을 대체/.test(r.t) || !r.t.includes('-10%')) {
      console.log('   ✗ 보유선이 손절을 대체한다고 말하지 않았다'); bad++;
    }
    if (r && /자동보유선/.test(r.t)) { console.log('   ✗ 안 고른 자동보유선을 말했다'); bad++; }
  }

  /* (3) 1주도 못 사는 금액 — 주문이 안 나간다 */
  winStub.__finqRule = { exec: 'split', tp: '3', risk: 'both', gap: '30' };
  api.renderAudit(rk, 60000, 0, refA, uA, '주', 5, 300000);
  {
    const [r] = say('30만원 5분할(1주 미만)', 1);
    const blocked = Math.floor(60000 / refA) <= 0;      // 독립 계산
    if (blocked && (!r || !/주문이 나가지 않습니다/.test(r.t))) {
      console.log('   ✗ 주문이 안 나간다는 말이 없다'); bad++;
    }
    if (!blocked) console.log(`   … 지금 주가(${refA})로는 1주를 살 수 있어 이 줄은 검사하지 않습니다`);
  }

  /* (4) 분할이 하루 장을 넘긴다 — 시간표 경고와 같은 말이어야 한다 */
  winStub.__finqRule = { exec: 'split', tp: '3', risk: 'both', gap: '3600' };
  api.renderAudit(rk, 700000, 3, refA, uA, '주', 14, 10000000);
  {
    const rows = items().filter((r) => !CAP_RE.test(r.t));
    const over = (14 - 1) * 3600 > Number(rk.session_seconds || 0);   // 독립 계산
    console.log(`[알아둘 것 · 14회 × 1시간] ${rows.length}줄 (넘김 기대 ${over})`);
    rows.forEach((r) => console.log(`   (${r.k}) ${r.t}`));
    if (over !== rows.some((r) => /다 나가지 못합니다/.test(r.t))) {
      console.log('   ✗ 장 시간 초과 판단이 시간표와 다르다'); bad++;
    }
  }

  /* (5) 투자금으로 차수를 못 채운다 — 몇 차까지인지 독립 계산과 맞춰 본다 */
  winStub.__finqRule = { exec: 'split', tp: '3', risk: 'both', gap: '30',
                         dct: '5', dcd: '3', dcm: '2' };
  const per5 = 10000000 / 3;
  api.renderAudit(rk, per5, Math.floor(per5 / refA), refA, uA, '주', 3, 10000000);
  {
    let px = refA, a = per5, spent = 0, want = 0;
    for (let t = 1; t <= 5; t++) {
      if (t > 1) { px *= (1 - 3 / 100); a *= 2; }
      spent += Math.floor(a / px) * px;
      if (!want && spent > 10000000) want = t - 1;
    }
    const rows = say('5차 물타기 ×2 (투자금 1천만원)',
                     items().filter((r) => !CAP_RE.test(r.t)).length);
    const line = rows.find((r) => /차수 물타기/.test(r.t));
    console.log(`   독립 계산: ${want ? want + '차까지' : '전 차수 가능'} (필요 ${Math.round(spent).toLocaleString('ko-KR')}원)`);
    if (want && (!line || !line.t.includes(`${want}차까지만`))) {
      console.log('   ✗ 몇 차까지인지가 독립 계산과 다르다'); bad++;
    }
    if (!want && line) { console.log('   ✗ 채울 수 있는데 못 채운다고 했다'); bad++; }
  }

  /* ★파는 쪽도 최소 주문금액에 걸린다★ 코인은 5,000원이라 조각이 작으면 청산이 거부된다.
     엔진의 판정은 매수·매도를 가리지 않는다(paper_account) — 화면이 이걸 모르면
     "사기는 됐는데 팔리지 않는" 설정으로 신청하게 된다. */
  {
    const cr = RULES.upbit, refC = 95000000;
    const amtC = 40000, spC = 1, scC = 10;                 /* 4만원을 10조각으로 → 4,000원(미달) */
    const qtyC = amtC / refC;
    const eachAmt = (qtyC / scC) * refC;                   /* 독립 계산 */
    winStub.__finqRule = { exec: 'once', tp: '3', risk: 'both', gap: '30', ss: String(scC), sg: '1800' };
    api.renderAudit(cr, amtC, qtyC, refC, { pre: '', post: '원' }, '개', spC, amtC);
    const got = items();
    console.log(`[매도 조각] 한 조각 ${Math.round(eachAmt).toLocaleString('ko-KR')}원 · 최소 ${cr.min_order_amount.toLocaleString('ko-KR')}원`);
    got.forEach((r) => console.log(`   (${r.k}) ${r.t}`));
    const want = eachAmt < cr.min_order_amount;
    const said = got.some((r) => /그 매도가 거부됩니다/.test(r.t));
    if (want !== said) { console.log('   ✗ 매도 조각 판정이 독립 계산과 다르다'); bad++; }

    /* 조각을 크게 하면 걸리지 않아야 한다 — 없는 경고를 만들지 않는다 */
    winStub.__finqRule = { exec: 'once', tp: '3', risk: 'both', gap: '30', ss: '3', sg: '1800' };
    api.renderAudit(cr, 10000000, 10000000 / refC, refC, { pre: '', post: '원' }, '개', 1, 10000000);
    if (items().some((r) => /그 매도가 거부됩니다/.test(r.t))) {
      console.log('   ✗ 조각이 충분한데 거부된다고 했다'); bad++;
    }

    /* 자동보유선 계단도 갈수록 작아진다 — 걸리는 단계를 짚어야 한다 */
    winStub.__finqRule = { exec: 'once', tp: '3', risk: 'both', gap: '30',
                           af: '3', as: '3', ac: '20' };
    api.renderAudit(cr, amtC, qtyC, refC, { pre: '', post: '원' }, '개', spC, amtC);
    const lad = items();
    const ladHit = lad.find((r) => /자동보유선/.test(r.t) && /거부됩니다/.test(r.t));
    console.log(`   [자동보유선 계단] ${ladHit ? ladHit.t : '(경고 없음)'}`);
    /* 독립 계산 — 6만원의 20% = 12,000원 (1단계는 통과), 이후 남은 보유가 줄며 걸린다 */
    let rem = qtyC, lv = 0, wantLv = 0;
    while (rem > 0 && lv < 6) {
      const px = refC * (1 + (3 + lv * 3) / 100);
      const sell = rem * 20 / 100;
      if (sell * px < cr.min_order_amount) { wantLv = lv + 1; break; }
      rem -= sell; lv++;
    }
    if (wantLv && (!ladHit || !ladHit.t.includes(`${wantLv}단계`))) {
      console.log(`   ✗ 걸리는 단계가 독립 계산(${wantLv}단계)과 다르다`); bad++;
    }
    if (!wantLv && ladHit) { console.log('   ✗ 안 걸리는데 걸린다고 했다'); bad++; }
    console.log();
  }

  /* ★고치기 버튼★ 진단만 하고 끝내지 않는다. 버튼이 제안하는 값이 **정말로 문제를
     해결하는 값인지** 독립 계산으로 확인한다 — 틀린 값을 권하면 진단보다 나쁘다. */
  {
    /* 1주 미만 → 분할을 몇 회로 줄여야 하나 */
    winStub.__finqRule = { exec: 'split', tp: '3', risk: 'both', gap: '30' };
    api.renderAudit(rk, 60000, 0, refA, uA, '주', 5, 300000);
    const fixes = Array.from(doc.getElementById('rcAuditList').querySelectorAll('button.fix'))
      .map((b) => ({ g: b.getAttribute('data-fixg'), v: b.getAttribute('data-fixv'), t: b.textContent.trim() }));
    console.log(`[고치기 · 1주 미만] ${fixes.map((f) => f.t).join(' / ') || '(버튼 없음)'}`);
    const wantSp = Math.floor(300000 / refA);
    const spFix = fixes.find((f) => f.g === 'splits');
    if (wantSp >= 1) {
      if (!spFix || Number(spFix.v) !== wantSp) {
        console.log(`   ✗ 제안 분할 횟수가 독립 계산(${wantSp})과 다르다`); bad++;
      } else if (Math.floor((300000 / wantSp) / refA) < 1) {
        console.log('   ✗ 제안대로 해도 1주를 못 산다'); bad++;
      }
    } else if (spFix) {
      console.log('   ✗ 투자금으로는 1주도 못 사는데 분할 줄이기를 권했다'); bad++;
    }

    /* 장 초과 → 간격을 얼마로 좁혀야 하나 */
    winStub.__finqRule = { exec: 'split', tp: '3', risk: 'both', gap: '3600' };
    api.renderAudit(rk, 700000, 3, refA, uA, '주', 14, 10000000);
    const gFix = Array.from(doc.getElementById('rcAuditList').querySelectorAll('button.fix'))
      .map((b) => ({ g: b.getAttribute('data-fixg'), v: Number(b.getAttribute('data-fixv')), t: b.textContent.trim() }))
      .find((f) => f.g === 'gap');
    console.log(`[고치기 · 장 초과] ${gFix ? gFix.t : '(버튼 없음)'}`);
    const sessS = Number(rk.session_seconds || 0);
    if (!gFix) { console.log('   ✗ 간격 좁히기 제안이 없다'); bad++; }
    else if ((14 - 1) * gFix.v > sessS) { console.log('   ✗ 제안한 간격으로도 하루 장을 넘긴다'); bad++; }

    /* 청산 조각 미달 → 조각 수를 몇으로 줄여야 하나 */
    const cr2 = RULES.upbit, refC2 = 95000000, amtC2 = 40000;
    const qtyC2 = amtC2 / refC2;
    winStub.__finqRule = { exec: 'once', tp: '3', risk: 'both', gap: '30', ss: '10', sg: '1800' };
    api.renderAudit(cr2, amtC2, qtyC2, refC2, { pre: '', post: '원' }, '개', 1, amtC2);
    const sFix = Array.from(doc.getElementById('rcAuditList').querySelectorAll('button.fix'))
      .map((b) => ({ g: b.getAttribute('data-fixg'), v: Number(b.getAttribute('data-fixv')), t: b.textContent.trim() }))
      .find((f) => f.g === 'ss');
    console.log(`[고치기 · 청산 조각] ${sFix ? sFix.t : '(버튼 없음)'}`);
    if (sFix && (qtyC2 / sFix.v) * refC2 < cr2.min_order_amount) {
      console.log('   ✗ 제안한 조각 수로도 최소 주문금액에 못 미친다'); bad++;
    }
    if (!sFix) {
      /* 어떤 조각 수로도 안 되는 경우라면 버튼이 없는 게 맞다 — 독립 계산으로 확인 */
      const anyOk = [10, 5, 3].some((n2) => (qtyC2 / n2) * refC2 >= cr2.min_order_amount);
      if (anyOk) { console.log('   ✗ 되는 조각 수가 있는데 제안하지 않았다'); bad++; }
      else console.log('   … 어떤 조각 수로도 안 되는 경우 — 버튼 없음이 맞다');
    }
    console.log();
  }

  /* ★확인한 것 목록★ 걸린 것만 보여 주면 "확인을 한 건가, 걸릴 게 없던 건가" 를 알 수 없다.
     ★'해당 없음' 을 '이상 없음' 으로 적으면 안 된다★ 안 고른 설정은 검사한 게 아니다. */
  {
    const readChk = () => Array.from(doc.getElementById('rcCheckedList').children)
      .map((li) => ({ n: li.textContent.trim(), s: li.className }));

    /* ① 아무것도 안 고른 기본 설정 — 고른 게 없는 검사는 '해당 없음' 이어야 한다 */
    winStub.__finqRule = { exec: 'split', tp: '3', risk: 'both', gap: '30' };
    api.renderAudit(rk, 3333333, 12, refA, uA, '주', 3, 10000000);
    let c1 = readChk();
    console.log(`[확인한 것 · 기본] ${doc.getElementById('rcCheckedHead').textContent}`);
    console.log('   ' + c1.map((x) => `${x.n}(${x.s})`).join(' · '));
    if (!c1.length) { console.log('   ✗ 확인 목록이 비었다'); bad++; }
    for (const name of ['대체 관계', '청산 조각', '자동보유선 계단', '물타기 예산']) {
      const it = c1.find((x) => x.n === name);
      if (!it) { console.log(`   ✗ '${name}' 검사가 목록에 없다`); bad++; }
      else if (it.s !== 'na') { console.log(`   ✗ 안 고른 '${name}' 이 '${it.s}' 로 적혔다`); bad++; }
    }
    /* 실제로 검사한 것은 '해당 없음' 이 아니어야 한다 */
    const minOrd = c1.find((x) => x.n === '최소 주문금액');
    if (!minOrd || minOrd.s !== 'na') {
      /* 국내주식은 최소 주문금액이 0 이라 na 가 맞다 — 규칙에서 확인 */
      if (rk.min_order_amount > 0 && minOrd && minOrd.s === 'na') {
        console.log('   ✗ 최소 주문금액이 있는데 해당 없음으로 적혔다'); bad++;
      }
    }

    /* ② 걸리는 설정 — 그 항목만 '걸림' 이어야 한다 */
    const cr3 = RULES.upbit, refC3 = 95000000, amtC3 = 40000;
    winStub.__finqRule = { exec: 'once', tp: '3', risk: 'both', gap: '30', ss: '10', sg: '1800' };
    api.renderAudit(cr3, amtC3, amtC3 / refC3, refC3, { pre: '', post: '원' }, '개', 1, amtC3);
    const c2 = readChk();
    console.log(`[확인한 것 · 청산 조각 걸림] ${doc.getElementById('rcCheckedHead').textContent}`);
    console.log('   ' + c2.map((x) => `${x.n}(${x.s})`).join(' · '));
    const sc = c2.find((x) => x.n === '청산 조각');
    if (!sc || sc.s !== 'hit') { console.log('   ✗ 걸린 항목이 hit 가 아니다'); bad++; }
    /* 걸린 개수와 위쪽 경고 개수가 맞아야 한다 — 두 곳이 다른 말을 하면 안 된다 */
    const warnN = Array.from(doc.getElementById('rcAuditList').children)
      .filter((li) => li.className === 'warn').length;
    const hitN = c2.filter((x) => x.s === 'hit').length;
    if (warnN !== hitN) {
      console.log(`   ✗ 경고 ${warnN}건인데 '걸림' 은 ${hitN}건이다`); bad++;
    }
    console.log();
  }

  /* ★필요 최소 투자금★ 값을 말해 놓고 그 값으로도 안 되면 진단보다 나쁘다.
     그래서 **제안한 금액을 넣고 다시 돌려** 경고가 사라지는지 확인한다. */
  {
    const cases = [
      { rule: rk, ref: refA, splits: 5, br: { exec: 'split', tp: '3', risk: 'both', gap: '30' },
        unit: uA, qu: '주', name: '국내주식 5분할' },
      { rule: RULES.upbit, ref: 95000000, splits: 1,
        br: { exec: 'once', tp: '3', risk: 'both', gap: '30', ss: '10', sg: '1800' },
        unit: { pre: '', post: '원' }, qu: '개', name: '코인 청산 10조각' }
    ];
    for (const c of cases) {
      winStub.__finqRule = c.br;
      /* 아주 작은 투자금으로 돌려 '필요 투자금' 문장을 뽑는다 */
      const tiny = 10000;
      const q0 = c.rule.integer_qty ? Math.floor((tiny / c.splits) / c.ref) : (tiny / c.splits) / c.ref;
      api.renderAudit(c.rule, tiny / c.splits, q0, c.ref, c.unit, c.qu, c.splits, tiny);
      const said = items().find((x) => /최소 .* 이어야 합니다|최소 .* 이상이면 됩니다/.test(x.t));
      const need = num((said || { t: '' }).t.match(/최소 ([0-9,]+)/)?.[1] ?? 'NaN');
      console.log(`[필요 투자금 · ${c.name}] ${said ? said.t.slice(0, 96) : '(문장 없음)'}`);
      if (!said || !isFinite(need) || need <= 0) { console.log('   ✗ 필요 금액을 말하지 않았다'); bad++; continue; }

      /* ★그 금액을 넣으면 정말 되는가★ */
      const q1 = c.rule.integer_qty ? Math.floor((need / c.splits) / c.ref) : (need / c.splits) / c.ref;
      api.renderAudit(c.rule, need / c.splits, q1, c.ref, c.unit, c.qu, c.splits, need);
      const left = items().filter((x) => x.k === 'warn');
      console.log(`   제안 ${fmt(need)} 로 다시 → 남은 경고 ${left.length}건`);
      left.forEach((x) => console.log('      ! ' + x.t.slice(0, 80)));
      if (left.length) { console.log('   ✗ 제안한 금액으로도 경고가 남는다'); bad++; }

      /* ★한 푼 모자라면 여전히 걸려야 한다★ 값이 과하게 크면 이 검사가 통과해 버린다 */
      const less = need * 0.9;
      const q2 = c.rule.integer_qty ? Math.floor((less / c.splits) / c.ref) : (less / c.splits) / c.ref;
      api.renderAudit(c.rule, less / c.splits, q2, c.ref, c.unit, c.qu, c.splits, less);
      const stillWarn = items().some((x) => x.k === 'warn');
      console.log(`   제안의 90%(${fmt(less)}) 로는 경고 ${stillWarn ? '있음(정상)' : '없음'}`);
      if (!stillWarn) { console.log('   ✗ 필요 금액이 실제보다 크게 잡혔다(과잉 요구)'); bad++; }
    }
    console.log();
  }

  /* (6) 아무것도 안 걸리면 — 없다고 말해야 한다(빈 상자 금지) */
  winStub.__finqRule = { exec: 'split', tp: '3', risk: 'both', gap: '30' };
  api.renderAudit(rk, 3333333, 12, refA, uA, '주', 3, 10000000);
  {
    const [r] = say('걸리는 것 없음', 1);
    if (!r || r.k !== 'ok' || !/없습니다/.test(r.t)) {
      console.log('   ✗ 걸리는 게 없다는 말을 안 했다'); bad++;
    }
    if (doc.getElementById('rcAudit').style.display !== 'block') {
      console.log('   ✗ 점검 상자가 안 보인다'); bad++;
    }
  }
  console.log();
}

/* 저장 규칙 표의 '내 투자금으로' — 규칙마다 자기 분할 횟수를 쓴다 */
{
  const kr5 = await get(`${BASE}/api/public/daily-candles?code=005930&days=30&market=kr_stock`);
  const c6 = { close: kr5.candles.map((r) => r.close), date: kr5.candles.map((r) => r.date) };
  const refK2 = c6.close[c6.close.length - 1];

  /* 화면과 같게 — 입력칸에 적고 원화 자산을 한 번 그려 통화를 맞춘다 */
  opt.src = 'kr'; opt.market = '005930';
  winStub.__finqRule = { exec: 'split', tp: '2', risk: 'both', splits: 3, gap: '30' };
  doc.getElementById('rcAmt').value = '10000000';
  api.setLast({ c: c6, hits: [] });
  api.renderPlan(c6, []);

  const cases = [
    { splits: 3, want: Math.floor((10000000 / 3) / refK2) },
    { splits: 7, want: Math.floor((10000000 / 7) / refK2) },
    { splits: 20, want: Math.floor((10000000 / 20) / refK2) },
    { exec: 'once', want: Math.floor(10000000 / refK2) },      // 숫자가 없는 옛 규칙
  ];
  for (const cs of cases) {
    const got = api.rulePlanCell({ splits: cs.splits, exec: cs.exec || 'split' }, refK2);
    const label = cs.splits ? `${cs.splits}분할` : `옛 규칙(exec=${cs.exec})`;
    console.log(`[저장 규칙 · ${label}] ${got.text} (기대 ${cs.want}주)`);
    if (cs.want <= 0) {
      if (got.text !== '1주 미만') { console.log('   ✗ 1주 미만이어야 한다'); bad++; }
    } else if (got.text !== `${cs.want.toLocaleString('ko-KR')}주`) {
      console.log('   ✗ 수량이 어긋난다'); bad++;
    }
  }
  /* 규칙마다 달라야 한다 — 다 같으면 자기 분할 횟수를 안 쓰고 있다는 뜻이다 */
  const a3v = api.rulePlanCell({ splits: 3, exec: 'split' }, refK2).text;
  const a20v = api.rulePlanCell({ splits: 20, exec: 'split' }, refK2).text;
  if (a3v === a20v) { console.log('   ✗ 3분할과 20분할이 같은 값을 냈다'); bad++; }
  console.log();
}

/* 공유 링크 왕복 — 담아 보낸 숫자가 그대로 도착하는가 */
{
  const mine = [
    { entry: 'macd', mode: 'single', entry2: 'golden', win: 0, strict: 'base',
      exec: 'split', risk: 'both', splits: 7, gap: '1800', tp: '5', tra: '', trd: '', pxp: '', hf: '', rc: '', ss: '', sg: '', hl: '',
      af: '3', as: '3', ac: '30', dct: '5', dcd: '3', dcm: '2' },
    { entry: 'px_below', mode: 'single', entry2: 'golden', win: 0, strict: 'base',
      exec: 'split', risk: 'both', splits: 3, gap: '30', tp: '2', tra: '', trd: '', pxp: '5',
      hf: '2', rc: '0', ss: '5', sg: '1800', hl: '10',
      af: '', as: '', ac: '', dct: '', dcd: '', dcm: '' },
    { entry: 'rsi', mode: 'and', entry2: 'volume', win: 3, strict: 'tight',
      exec: 'once', risk: 'trailing', splits: 1, gap: '', tp: '10', tra: '0.5', trd: '0.3', pxp: '', hf: '', rc: '', ss: '', sg: '', hl: '',
      af: '', as: '', ac: '', dct: '3', dcd: '1', dcm: '1.5' },
    { entry: 'bollinger', mode: 'single', entry2: 'golden', win: 0, strict: 'loose',
      exec: 'split5', risk: 'stop', splits: 5, gap: '300', tp: '2', tra: '', trd: '', pxp: '', hf: '', rc: '', ss: '', sg: '', hl: '',
      af: '2', as: '5', ac: '50', dct: '', dcd: '', dcm: '' },
  ];
  api.setWsRules(mine);
  const payload = api.wsEncode();
  console.log(`공유 페이로드(${payload.length}자): ${payload.slice(0, 96)}`);
  const back = api.wsDecode(payload).rules;
  if (back.length !== mine.length) { console.log(`   ✗ 규칙 수가 다르다(${back.length}/${mine.length})`); bad++; }

  const keys = ['entry', 'mode', 'win', 'strict', 'exec', 'risk', 'splits', 'gap', 'tp', 'tra', 'trd', 'pxp',
                'hf', 'rc', 'ss', 'sg', 'hl', 'af', 'as', 'ac', 'dct', 'dcd', 'dcm'];
  back.forEach((g, i) => {
    const w = mine[i];
    const diff = keys.filter((k) => String(g[k] === null ? '' : g[k]) !== String(w[k] === null ? '' : w[k]));
    console.log(`   [${i + 1}] ${g.entry} · ${g.splits || '-'}분할 · +${g.tp || '-'}% · 추적 ${g.tra || '-'}/${g.trd || '-'} · ${g.risk}` +
                (diff.length ? `  ✗ 어긋남: ${diff.join(',')}` : '  ✓'));
    if (diff.length) bad++;
  });

  /* 예전 링크(다섯 칸)도 그대로 열려야 한다 — 숫자는 없고, 지어내지도 않는다 */
  const oldOne = api.wsDecode('rmacd.s..0.base|m').rules;
  console.log(`   [옛 링크] ${JSON.stringify({ entry: oldOne[0].entry, splits: oldOne[0].splits, tp: oldOne[0].tp, risk: oldOne[0].risk })}`);
  if (oldOne.length !== 1 || oldOne[0].splits !== null || oldOne[0].tp !== '') {
    console.log('   ✗ 옛 링크에서 숫자를 지어냈거나 열리지 않았다'); bad++;
  }

  /* ★셋이 짝인 값은 하나만 이상해도 셋 다 버린다★ 절반만 켜진 자동보유선은 엔진에 없다 */
  const half = api.wsDecode('rmacd.s..0.base.3.30.2....b......3.99.30.....').rules;
  console.log(`   [반쪽 자동보유선] af=${half[0].af || '-'} as=${half[0].as || '-'} ac=${half[0].ac || '-'}`);
  if (half[0].af || half[0].as || half[0].ac) { console.log('   ✗ 절반만 켜진 채로 통과했다'); bad++; }

  /* 화면에 없는 값은 그 칸만 버린다 — 신뢰하지 않는 입력이다 */
  const junk = api.wsDecode('rmacd.s..0.base.99.7.4.99.99.z|m').rules;
  console.log(`   [범위 밖] splits=${junk[0].splits} gap=${junk[0].gap || '-'} tp=${junk[0].tp || '-'} tra=${junk[0].tra || '-'} risk=${junk[0].risk}`);
  if (junk[0].splits !== null || junk[0].gap !== '' || junk[0].tp !== '' || junk[0].tra !== '' || junk[0].risk !== 'both') {
    console.log('   ✗ 범위 밖 값이 통과했다'); bad++;
  }
  console.log();
}

/* ★다섯 자산군 전수★ (회차 35 인계)
   지금까지 랜딩 검증은 비교표만 다섯 자산군을 봤고, 주문 계획·시간표·차수 물타기·
   자동보유선 계단은 국내주식·코인만 봤다. 그런데 요율·수량단위·통화·정규장·레버리지가
   자산군마다 달라, 한 자산군에서 맞는 계산이 다른 자산군에서 틀릴 수 있다 —
   실제로 글로벌 선물의 손실이 3분의 1 로 나오고 있었다(회차 34).
   ★여기서 도는 것은 화면이 그리는 표 그 자체다★ */
{
  const SWEEP = [
    { src: 'kr', mk: '005930', market: 'kr_stock', name: '국내주식' },
    { src: 'upbit', mk: 'KRW-BTC', market: 'coin_krw', name: '코인(원화)' },
    { src: 'us', mk: 'AAPL', market: 'us_stock', name: '해외주식' },
    { src: 'spot', mk: 'BTCUSDT', market: 'global_spot', name: '글로벌 현물' },
    { src: 'futures', mk: 'BTCUSDT', market: 'global_futures', name: '글로벌 선물' },
  ];
  console.log('[다섯 자산군 전수 — 랜딩]');
  for (const w of SWEEP) {
    const rule = RULES[w.src];
    if (!rule) { console.log(`   ✗ ${w.name}: 규칙 없음`); bad++; continue; }
    let cw;
    try {
      const d = await get(`${BASE}/api/public/daily-candles?code=${w.mk}&days=30&market=${w.market}`);
      cw = { close: d.candles.map((r) => r.close), date: d.candles.map((r) => r.date) };
    } catch (e) {
      console.log(`   … ${w.name}: 시세를 못 가져와 건너뜁니다 (${e.message})`);
      continue;                                   /* 못 가져온 것은 실패로 세지 않는다(§178) */
    }
    const refW = cw.close[cw.close.length - 1];
    opt.src = w.src; opt.market = w.mk;
    doc.getElementById('rcAmt').value = String(rule.seed_cash);
    winStub.__finqRule = { entry: 'rsi', exec: 'split', tp: '3', risk: 'both', gap: '3600',
                           splits: 3, dct: '3', dcd: '3', dcm: '2',
                           af: '3', as: '3', ac: '30' };
    api.setLast({ c: cw, hits: [] });
    api.renderPlan(cw, []);

    const txt = (id) => (doc.getElementById(id) || { textContent: '' }).textContent.replace(/\s+/g, ' ').trim();
    const plan = txt('rcPlanBody');
    const sched = txt('rcSchedBody');
    const schedWarn = txt('rcSchedWarn');
    const dca = txt('rcDcaBody');
    const auto = txt('rcAutoBody');
    const loss = txt('rcLossBody');
    console.log(`   ${w.name} (기준가 ${fmt(refW)})`);
    console.log(`      계획: ${plan.slice(0, 90)}`);

    /* 1) 통화 표기 — 자산군마다 다르다. 섞이면 방문자가 금액을 잘못 읽는다 */
    const want = (w.src === 'us') ? '$' : ((w.src === 'spot' || w.src === 'futures') ? 'USDT' : '원');
    const others = ['$', 'USDT', '원'].filter((x) => x !== want);
    const all = plan + ' ' + loss;
    if (!all.includes(want)) { console.log(`      ✗ ${w.name}: 통화 표기(${want})가 없다`); bad++; }
    for (const o of others) {
      /* '원' 은 '원화마켓' 같은 이름에도 들어가므로 금액 뒤에 붙은 것만 본다 */
      const re = (o === '원') ? /[0-9]원/ : (o === '$' ? /\$[0-9]/ : /[0-9] ?USDT/);
      if (re.test(all)) { console.log(`      ✗ ${w.name}: 다른 통화(${o})가 섞였다`); bad++; }
    }

    /* 2) 수량 단위 — 정수 자산군에 소수가 나오면 안 된다(반대도 마찬가지) */
    const qm = plan.match(/살 수 있는 수량([0-9,.]+)/);
    if (qm) {
      const isInt = !/\./.test(qm[1]);
      if (rule.integer_qty !== isInt) {
        console.log(`      ✗ ${w.name}: 수량 단위가 규칙과 다르다(정수 ${rule.integer_qty} / 화면 ${isInt})`); bad++;
      }
    }

    /* 3) 왕복 비용률 = 2×수수료 + 매도세 */
    const cm = plan.match(/주문금액의 ([0-9.]+)%/);
    const wantCost = (2 * rule.commission_rate + rule.sell_tax_rate) * 100;
    if (!cm) { console.log(`      ✗ ${w.name}: 왕복 비용이 없다`); bad++; }
    else if (Math.abs(parseFloat(cm[1]) - wantCost) > 0.006) {
      console.log(`      ✗ ${w.name}: 왕복 비용 ${cm[1]}% vs 요율 ${wantCost.toFixed(3)}%`); bad++;
    }

    /* 4) 레버리지 — 있는 자산군만 증거금을 말한다(손실 표에도) */
    const levOn = Number(rule.leverage || 1) > 1;
    if (levOn !== /증거금/.test(loss)) {
      console.log(`      ✗ ${w.name}: 손실 표의 증거금 표기가 사실과 다르다(레버리지 ${rule.leverage})`); bad++;
    }

    /* 5) 정규장 — 24시간 자산군에 장 초과 경고가 뜨면 안 된다 */
    const overShown = /하루 장/.test(schedWarn);
    const wantOver = !rule.always_open && Number(rule.session_seconds) > 0 &&
                     (3 - 1) * 3600 > Number(rule.session_seconds);
    if (rule.always_open && overShown) {
      console.log(`      ✗ ${w.name}: 24시간인데 장 초과를 말했다`); bad++;
    }
    if (!rule.always_open && wantOver !== overShown) {
      console.log(`      ✗ ${w.name}: 장 초과 판단이 어긋난다`); bad++;
    }

    /* 6) 차수 물타기·자동보유선 계단이 그려지는지 + 수량 단위가 맞는지 */
    for (const [label, body] of [['차수 물타기', dca], ['자동보유선 계단', auto]]) {
      if (!body) { console.log(`      ✗ ${w.name}: ${label} 표가 비었다`); bad++; continue; }
      const nums = body.match(/([0-9,.]+) ?(주|개|BTC|[A-Z]{2,6})/g) || [];
      if (!nums.length) { console.log(`      ✗ ${w.name}: ${label}에 수량이 없다`); bad++; }
    }
  }
  console.log();
}

/* ★체험에서 고쳐 돌아온 안내(fixNote)★ — 네 회차 동안 "로드 시점 코드라 어렵다" 며
   미뤄 온 검사다. 어려운 게 아니라 **블록을 잘라 location 을 주입하면** 되는 일이었다.
   이 안내는 링크로 들어온 값을 화면에 그대로 적으므로, 화이트리스트가 뚫리면
   **지어낸 안내**가 나간다 — 검사가 없으면 안 되는 자리다. */
{
  const fS = src.indexOf('  (function fixNote() {');
  const fE = src.indexOf('  }());', fS);
  if (fS < 0 || fE < 0) { console.log('✗ fixNote 블록을 찾지 못했습니다'); bad++; }
  else {
    const fixCode = src.slice(fS, fE + '  }());'.length);
    const run = (search) => {
      const w2 = new Window({ url: 'https://example.test/finqai.php' });
      const d2 = w2.document;
      d2.body.innerHTML = `
        <div id="rcFixNote" style="display:none"><p id="rcFixText"></p>
          <a id="rcBackCta" href="/trial.php"></a></div>`;
      new Function('document', 'window', 'URLSearchParams', fixCode)(
        d2, { location: { search } }, URLSearchParams);
      return {
        shown: d2.getElementById('rcFixNote').style.display === 'block',
        text: d2.getElementById('rcFixText').textContent.replace(/\s+/g, ' ').trim(),
      };
    };

    const CASES = [
      { q: '?from=trialfix&fx=ss:10:5', shown: true, says: '청산 조각 수', detail: '10회 → 5회' },
      { q: '?from=trialfix&fx=gap:3600:1800', shown: true, says: '분할 간격', detail: '1시간 → 30분' },
      { q: '?from=trialfix&fx=sp:14:3', shown: true, says: '분할 횟수', detail: '14회 → 3회' },
      { q: '?from=trialfix&fx=dct:10:3', shown: true, says: '차수', detail: '10차 → 3차' },
      /* ★받은 값을 그대로 믿지 않는다★ 범위 밖·없는 키·같은 값·형식 파괴 */
      { q: '?from=trialfix&fx=ss:99:7', shown: true, says: null },
      { q: '?from=trialfix&fx=evil:1:2', shown: true, says: null },
      { q: '?from=trialfix&fx=ss:5:5', shown: true, says: null },
      { q: '?from=trialfix&fx=' + encodeURIComponent('<b>x</b>:1:2'), shown: true, says: null },
      { q: '?from=trialfix', shown: true, says: null },
      /* 돌아온 게 아니면 상자 자체가 없다 */
      { q: '?asset=stock', shown: false, says: null },
      { q: '', shown: false, says: null },
    ];

    console.log('[체험에서 고쳐 돌아온 안내]');
    for (const c of CASES) {
      const r = run(c.q);
      const label = c.q || '(빈 링크)';
      console.log(`   ${label.slice(0, 46)} → 상자 ${r.shown} · "${r.text.slice(0, 52)}"`);
      if (r.shown !== c.shown) { console.log('   ✗ 상자 표시가 기대와 다르다'); bad++; continue; }
      if (!c.shown) continue;
      if (c.says) {
        if (!r.text.includes(c.says) || !r.text.includes(c.detail)) {
          console.log(`   ✗ "${c.says} ${c.detail}" 를 말하지 않았다`); bad++;
        }
      } else {
        /* 무엇이 바뀌었는지는 **말하지 않아야** 한다 — 지어낸 안내가 가장 나쁘다 */
        if (/→/.test(r.text)) { console.log('   ✗ 믿을 수 없는 값으로 바뀐 내용을 말했다'); bad++; }
        if (!/고치신 설정으로 다시 확인했습니다/.test(r.text)) {
          console.log('   ✗ 일반 안내 문장이 없다'); bad++;
        }
      }
      /* 조사 — '수 을(를)' · '30분 로' 처럼 어색하면 사람이 먼저 알아본다 */
      if (/\s을\(를\)|[가-힣]\s로 바꿔/.test(r.text)) {
        console.log('   ✗ 조사가 어색하다'); bad++;
      }
    }
    console.log();
  }
}

/* 신청 폼으로 넘어가는 투자금 칸(원화만) */
const cta = doc.getElementById('rcCta').getAttribute('href');
if (!/[?&]inv=\d+/.test(cta)) { console.log('✗ 체험 신청 링크에 투자금이 실리지 않았다: ' + cta); bad++; }
else console.log('체험 신청 링크: ' + cta);

if (bad) { console.log(`\n✗ 어긋남 ${bad}건`); process.exit(1); }
console.log('\n✓ 랜딩에 실린 JS 가 실시세·실요율로 맞는 값을 그린다.');
