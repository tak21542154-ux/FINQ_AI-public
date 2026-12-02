/* 신호 뒤에 무슨 일이 있었나 — 화면의 셈을 독립으로 다시 세어 대조한다.
 *
 * ★같은 코드를 두 번 부르는 것은 검증이 아니다★ 랜딩의 함수를 불러오지 않고,
 * 같은 공개 시세로 **여기서 처음부터** 신호와 결말을 센 뒤 화면 값과 맞춰 본다.
 * 화면 값은 인자로 받는다(라이브에서 읽어 온 숫자) — 없으면 독립 계산만 출력한다.
 *
 * 사용: node tools/verify_outcome.mjs [--live "nT,nS,nB,nO"]
 */
const API = 'https://api.krai.co.kr/api/public/daily-candles';

const CASES = [
  { name: '삼성전자 · RSI 과매도 반등 · 90일 · 목표+3/손절-2', code: '005930', market: 'kr_stock', days: 90, entry: 'rsi', tp: 3, sl: 2 },
  { name: '비트코인 · RSI 과매도 반등 · 90일 · 목표+3/손절-2', code: 'KRW-BTC', market: 'coin_krw', days: 90, entry: 'rsi', tp: 3, sl: 2 },
  { name: '비트코인 · 골든크로스 · 365일 · 목표+5/손절-3', code: 'KRW-BTC', market: 'coin_krw', days: 365, entry: 'golden', tp: 5, sl: 3 },
  { name: '비트코인 · 골든크로스 · 365일 · 목표+2/손절-1.5', code: 'KRW-BTC', market: 'coin_krw', days: 365, entry: 'golden', tp: 2, sl: 1.5 },
  { name: '비트코인 · 골든크로스 · 365일 · 목표+2/보유선-10', code: 'KRW-BTC', market: 'coin_krw', days: 365, entry: 'golden', tp: 2, sl: 10 },
  /* 「기간을 넓히면」 표와 대조하는 줄 — 같은 종목·같은 규칙을 세 창으로 */
  { name: '비트코인 · 골든크로스 · 90일 · 목표+5/손절-3', code: 'KRW-BTC', market: 'coin_krw', days: 90, entry: 'golden', tp: 5, sl: 3 },
  { name: '비트코인 · 골든크로스 · 180일 · 목표+5/손절-3', code: 'KRW-BTC', market: 'coin_krw', days: 180, entry: 'golden', tp: 5, sl: 3 },
  /* 매트릭스 밑줄(조건별 결말)과 대조하는 줄 — 같은 두 선으로 RSI 조건을 여러 종목에 */
  { name: '비트코인 · RSI 과매도 반등 · 365일 · 목표+5/손절-3', code: 'KRW-BTC', market: 'coin_krw', days: 365, entry: 'rsi', tp: 5, sl: 3 },
  { name: '삼성전자 · RSI 과매도 반등 · 365일 · 목표+5/손절-3', code: '005930', market: 'kr_stock', days: 365, entry: 'rsi', tp: 5, sl: 3 },
  { name: '애플 · RSI 과매도 반등 · 365일 · 목표+5/손절-3', code: 'AAPL', market: 'us_stock', days: 365, entry: 'rsi', tp: 5, sl: 3 },
  /* 스캔 표(여러 종목)와 대조하는 줄 — 같은 규칙을 다른 종목에 놓았을 때 */
  { name: '삼성전자 · 골든크로스 · 365일 · 목표+5/손절-3', code: '005930', market: 'kr_stock', days: 365, entry: 'golden', tp: 5, sl: 3 },
  { name: '애플 · 골든크로스 · 365일 · 목표+5/손절-3', code: 'AAPL', market: 'us_stock', days: 365, entry: 'golden', tp: 5, sl: 3 },
];

/* 랜딩 STRICT_P.base 와 같은 기본값 — 여기서 다시 적어 둔다(두 벌인 것이 요점이다) */
const P = { rsi: 30, ma: [5, 20] };
const WARMUP = 40;

function rsiSeries(close, n) {
  const out = new Array(close.length).fill(null);
  let g = 0, l = 0;
  for (let i = 1; i <= n && i < close.length; i++) {
    const d = close[i] - close[i - 1];
    if (d >= 0) g += d; else l -= d;
  }
  let ag = g / n, al = l / n;
  if (close.length > n) out[n] = al === 0 ? 100 : 100 - 100 / (1 + ag / al);
  for (let i = n + 1; i < close.length; i++) {
    const d = close[i] - close[i - 1];
    ag = (ag * (n - 1) + (d > 0 ? d : 0)) / n;
    al = (al * (n - 1) + (d < 0 ? -d : 0)) / n;
    out[i] = al === 0 ? 100 : 100 - 100 / (1 + ag / al);
  }
  return out;
}
function sma(a, n, i) {
  if (i < n - 1) return null;
  let s = 0;
  for (let k = i - n + 1; k <= i; k++) s += a[k];
  return s / n;
}
function signals(c, entry) {
  const close = c.close, hits = [];
  if (entry === 'rsi') {
    const r = rsiSeries(close, 14);
    for (let i = 1; i < close.length; i++)
      if (r[i - 1] !== null && r[i - 1] < P.rsi && r[i] >= P.rsi) hits.push(i);
    return hits;
  }
  if (entry === 'golden') {
    for (let i = 1; i < close.length; i++) {
      const s0 = sma(close, P.ma[0], i - 1), l0 = sma(close, P.ma[1], i - 1);
      const s1 = sma(close, P.ma[0], i), l1 = sma(close, P.ma[1], i);
      if (s0 !== null && l0 !== null && s1 !== null && l1 !== null && s0 <= l0 && s1 > l1) hits.push(i);
    }
    return hits;
  }
  throw new Error('unsupported entry: ' + entry);
}

function outcome(c, hits, tp, sl) {
  let nT = 0, nS = 0, nB = 0, nO = 0;
  for (const i of hits) {
    const ref = c.close[i];
    if (!isFinite(ref) || ref <= 0) continue;
    const tgt = ref * (1 + tp / 100), stp = ref * (1 - sl / 100);
    let done = false;
    for (let j = i + 1; j < c.close.length; j++) {
      const hi = c.high[j], lo = c.low[j];
      if (!isFinite(hi) || !isFinite(lo)) continue;
      const a = hi >= tgt, b = lo <= stp;
      if (a && b) { nB++; done = true; break; }
      if (a) { nT++; done = true; break; }
      if (b) { nS++; done = true; break; }
    }
    if (!done) nO++;
  }
  return { nT, nS, nB, nO };
}

async function candles(code, market, days) {
  const url = `${API}?code=${encodeURIComponent(code)}&days=${days + WARMUP}&market=${market}`;
  const r = await fetch(url);
  if (!r.ok) throw new Error('HTTP ' + r.status + ' ' + url);
  const j = await r.json();
  const rows = j.candles || j.data || j;
  const c = { date: [], open: [], high: [], low: [], close: [] };
  for (const x of rows) {
    c.date.push(x.date || x.candle_date_time_kst || x.t);
    c.open.push(Number(x.open ?? x.opening_price));
    c.high.push(Number(x.high ?? x.high_price));
    c.low.push(Number(x.low ?? x.low_price));
    c.close.push(Number(x.close ?? x.trade_price));
  }
  return c;
}

const liveArg = (() => {
  const i = process.argv.indexOf('--live');
  return i > 0 ? String(process.argv[i + 1] || '').split(',').map(Number) : null;
})();

let bad = 0;
for (const t of CASES) {
  const c = await candles(t.code, t.market, t.days);
  /* ★'365일' 은 봉 365개가 아니라 «달력 365일» 이다★ 주식은 장이 열린 날만 봉이 있어
     봉 수로 자르면 1.6년치를 보게 된다 — 코인(매일 거래)에서는 우연히 같아 안 드러난다.
     랜딩의 calWindow 와 같은 기준으로, 마지막 날짜에서 달력 N일 안쪽만 본다. */
  const lastD = new Date(String(c.date[c.date.length - 1]).slice(0, 10));
  const cut = new Date(lastD.getTime() - (t.days - 1) * 86400000);
  let from = c.date.length;
  for (let i = 0; i < c.date.length; i++) {
    if (new Date(String(c.date[i]).slice(0, 10)) >= cut) { from = i; break; }
  }
  from = Math.max(0, Math.min(from, c.close.length));
  const hits = signals(c, t.entry).filter((i) => i >= from);
  const o = outcome(c, hits, t.tp, t.sl);
  const sum = o.nT + o.nS + o.nB + o.nO;
  console.log(`[${t.name}]`);
  console.log(`   봉 ${c.close.length}개(표시 ${c.close.length - from}) · 신호 ${hits.length}건`);
  console.log(`   목표 먼저 ${o.nT} · 손절 먼저 ${o.nS} · 같은 봉 둘 다 ${o.nB} · 안 닿음 ${o.nO} (합계 ${sum})`);
  if (sum !== hits.length) { console.log('   ✗ 합계가 신호 수와 다릅니다'); bad++; }
  if (liveArg && t === CASES[0]) {
    const [a, b, d, e] = liveArg;
    const ok = a === o.nT && b === o.nS && d === o.nB && e === o.nO;
    console.log(`   화면값 ${liveArg.join(',')} → ${ok ? '✓ 일치' : '✗ 불일치'}`);
    if (!ok) bad++;
  }
}
console.log(bad ? `\n✗ ${bad}건 어긋납니다.` : '\n✓ 독립 계산이 스스로 맞습니다(합계 = 신호 수).');
process.exit(bad ? 1 : 0);
