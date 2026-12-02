// 폰 「매매일지」 표기 규칙 — 이벤트 이름표·강조 갈래·필터 한 벌 (2026-09-14).
//
// ★왜 이 파일이 생겼나★ 폰에는 매매일지 화면이 **통째로 없었다**(`alpha-mobile` 전체에
// `trade-logs` 0건). 서버는 `GET /api/trade-logs` 로 이벤트와 **사유**(`message`)를 이미
// 보내고 있었는데(`app/api/routes/trade_logs.py:48`), 폰만 쓰는 고객은 자기 주문이 왜
// 거절·실패했는지는커녕 **거절됐다는 사실 자체를** 앱 안에서 볼 수 없었다.
// 폰의 「실주문 감사 로그」(`/api/audit/my-orders`)는 BUY·SELL·CANCEL 세 동작만 싣는
// 다른 기록이라 엔진이 남긴 `reject`·`fail` 갈래를 대신하지 못한다.
//
// ★PC 와 같은 표를 쓴다(지어내지 않는다)★ 이름표는 PC `alpha-desktop/src/lib/tradeLogView.ts`
// 가 실측으로 못박아 둔 것을 그대로 옮겼다 — 백엔드가 실제로 적는 값은
// reject·fail·submit·fill·split·half_sell·exit·entry·dca·cancel 이다. 두 앱이 같은
// 사건을 다른 말로 부르면 고객이 PC 와 폰을 오갈 때 같은 줄을 다른 것으로 읽는다.
//
// ★2026-09-24 — 그 표가 셋을 빼먹고 있었다(BACKLOG `ᵈʳᵛ-h⁴ᵐ⁶¹` ⑴ · 소스로 셌다)★
// PC 가 센 실측은 `event="…"` 꼴 **키워드 인자**만 걸렸는데, `order_engine._trade_log`
// 는 이벤트를 **위치 인자**로 넘긴다(`_trade_log(task, "partial_fill" …)`). 그래서
// `partial_fill`(`order_engine.py:553`) · `retry`(`:272`) · `recover`(`:684`) 셋이
// 표 밖으로 떨어져 **구분 칸에 영어 원문**이 그대로 섰다. 하필 `partial_fill` 은
// 돈이 실제로 «일부만» 움직인 줄이라 고객이 가장 알아야 하는 회다 — 강조 갈래도
// `fill` 과 같이 준다. PC 와 같은 회차에 함께 고쳤다.
// ★색은 옮기지 않는다★ PC 는 tailwind 클래스 문자열을 돌려주는데 RN 에는 그 개념이 없다.
// 대신 «어느 갈래로 강조할지» 만 돌려주고 색은 화면이 `Colors` 에서 고른다.
//
// ★2026-09-25 — 넷째가 더 있었다(BACKLOG `ᵈʳᵛ-h⁴ᵐ⁶¹` · 소스로 었다)★ 위 두 실측은
// 이벤트를 **리터럴**로 적는 자리만 었다. `scheduled_strategy_engine._maybe_recurse`
// 는 상수로 넘겨(`_trade_log(s, None, event=CYCLE_EXIT_EVENT …)` — `:4626`) 그 grep 에
// 안 걸렸다. 값은 `cycle_exit` 이다(`app/models/trade_log.py:42`). 이 줄은 **반복매매가
// 한 사이클을 끝내고 재무장할 때마다** 쓰여, 반복매매를 켜 둔 고객의 매매일지에는
// 청산 회마다 한 줄씩 쌓인다 — 그런데 표에 없어 **구분 칸에 `cycle_exit` 이 영어 그대로**
// 섬고, [구분] 칩에도 없어 **골라 볼 수도 없었다.** PC 와 같은 회차에 함께 고쳤다.
// 강조 갈래는 `exit`(청산)과 같은 `plain` 이다 — 같은 «청산» 을 색으로 갈라 말하지 않는다.
// ★§178★ 표에 없는 값을 지어내지 않는다 — 원문을 그대로 적는다.

import { brokerLabel } from './brokerLabel';
import { assetClassLabel, assetClassLabelOrNull, ASSET_CLASS_NAMES } from './assetClassLabel';
import { tradeLogsFailNote } from './recordsFailNote';

/** 이벤트 → 고객이 읽는 이름. 표에 없으면 원문(§178 — 지어내지 않는다). */
export function tradeEventLabel(ev: string): string {
  switch (ev) {
    case 'entry': return '진입';
    case 'exit': return '청산';
    case 'cycle_exit': return '반복매매 청산';
    case 'dca': return 'DCA(물타기)';
    case 'half_sell': return '절반매도';
    case 'split': return '분할';
    case 'fill': return '체결';
    case 'partial_fill': return '부분체결';
    case 'submit': return '제출';
    case 'retry': return '재시도';
    case 'recover': return '복구';
    case 'reject': return '거절';
    case 'cancel': return '취소';
    case 'fail': return '실패';
    default: return ev || '-';
  }
}

/**
 * 그 줄을 어떻게 강조할지.
 *
 * `'bad'`  — 거절·실패. **고객이 손해를 볼 수 있는 갈래**라 경고색으로 눈에 띄어야 한다.
 * `'good'` — 체결·진입. 실제로 돈이 움직인 줄이다.
 * `'plain'`— 그 외(제출·취소 등). 색을 쓰지 않는다.
 */
export type TradeEventTone = 'bad' | 'good' | 'plain';

export function tradeEventTone(ev: string): TradeEventTone {
  if (ev === 'reject' || ev === 'fail') return 'bad';
  if (ev === 'fill' || ev === 'partial_fill' || ev === 'entry') return 'good';
  return 'plain';
}

/** 매매일지 [구분] 필터 칩. `''` = 전체. PC 셀렉트와 같은 차례다. */
export const TRADE_EVENT_FILTERS: { value: string; label: string }[] = [
  { value: '', label: '전체' },
  { value: 'entry', label: '진입' },
  { value: 'exit', label: '청산' },
  { value: 'cycle_exit', label: '반복매매 청산' },
  { value: 'dca', label: 'DCA' },
  { value: 'half_sell', label: '절반매도' },
  { value: 'split', label: '분할' },
  { value: 'fill', label: '체결' },
  { value: 'partial_fill', label: '부분체결' },
  { value: 'submit', label: '제출' },
  { value: 'retry', label: '재시도' },
  { value: 'recover', label: '복구' },
  { value: 'reject', label: '거절' },
  { value: 'cancel', label: '취소' },
  { value: 'fail', label: '실패' },
];

/**
 * [구분] 줄에 **실제로 세울** 칩 — 서버가 말해 준 «이 고객의 기록에 있는 것» 만.
 *
 * ★고치기 전에 있던 것(2026-09-30 · 조각 ᵈʳᵛ-ᵗˡᵉᵛᵖʳᵉˢ¹ · 소스로 셌다 · 추측 0건)★
 * 화면(`app/trade-logs.tsx`)이 위 `TRADE_EVENT_FILTERS` **열네 갈래를 통째로 박아**
 * 세웠다. 그런데 라우트 머리의 실측(2026-09-13 · 백엔드가 실제로 적는 값)은
 * reject·fail·submit·fill·split·half_sell·exit·entry·dca·cancel 뿐이다 —
 * **예약매매를 안 쓰는 고객**(`cycle_exit`·`dca`·`half_sell`·`split` 0건)과
 * **부분체결·재시도·복구를 겪은 적 없는 고객**(`partial_fill`·`retry`·`recover`)에게
 * 그 일곱은 고를 때마다 반드시 0건이고, 수동 주문만 내는 고객이면 **열 갈래**가 0건이다.
 * ★폰은 PC 보다 더 아프다★ PC 는 접히는 셀렉트라 없는 갈래가 화면을 안 먹지만, 폰은
 * `flexWrap` 으로 접히는 **칩 줄**이라 반드시 0건인 열 칩이 줄의 폭을 먹는다
 * (이웃 [접속 기록] 에서 이미 잰 결함이다 — 한 번에 보이는 칩이 3~5개 · 368~679px ·
 *  `_measure_mobevbar.cjs`). 갈래가 줄면 그 접힘도 줄어든다.
 *
 * ★PC 와 같은 글자다★ `alpha-desktop/src/lib/tradeLogView.tradeEventFilters` 와 규칙이
 * 한 벌이다(차례·이름표·`undefined`/`[]` 갈래 전부). 다른 것은 첫 칩의 이름표뿐이다 —
 * 폰은 앞에 「구분:」 라벨이 서므로 `전체`, PC 는 라벨이 없어 `구분 전체`다.
 * 위 `tradeAssetFilters` 와도 한 벌이다(다른 것은 표와 이름표 함수뿐이다).
 *
 * ★차례는 이 파일이 쥔다★ 서버는 가나다순으로만 준다(백엔드에 구분 표가 없다 — 없는
 * 표를 거기 새로 지으면 두 곳에서 갈린다). 뜨는 차례는 위 `TRADE_EVENT_FILTERS` 표가
 * 정한다 — 서버가 주는 목록은 **있음/없음만** 쓴다.
 *
 * ★«모른다» 를 «없다» 로 읽지 않는다(§178)★ 이 칸을 안 주는 옛 백엔드면 `undefined` 가
 * 와서 열네 갈래를 **종전과 한 글자도 같게** 세운다. 빈 배열(「한 건도 없다」고 말해 준
 * 것)과는 갈라 둔다 — 그때는 [전체] 하나뿐이고, 호출부가 줄 자체를 안 그린다.
 *
 * ★고른 갈래는 반드시 남긴다★ 서버 목록은 기간·종목을 적용한 뒤 센 값이라, 30일에서
 * 「거절」을 고른 뒤 종목검색을 걸면 그 갈래가 목록에서 빠질 수 있다. 그 회에 칩을
 * 지우면 무엇으로 좁혀져 있는지도, [전체] 로 되돌아갈 길도 사라진다.
 *
 * ★표 밖의 값도 올린다(§178)★ 엔진이 새로 적기 시작한 구분이나 옛 행의 값도 **고객의
 * 기록**이라 뒤에 붙이고, 이름표는 `tradeEventLabel` 이 표에서 못 찾으면 **원문 그대로**
 * 적는다 — 지어내지 않는다.
 *
 * @param present 서버 `events`. `undefined` = 안 말해 줬다(옛 백엔드).
 * @param selected 지금 고른 값. 빈 문자열이면 전체.
 */
export function tradeEventFilters(
  present: string[] | undefined,
  selected = '',
): { value: string; label: string }[] {
  if (present === undefined) return [...TRADE_EVENT_FILTERS];
  const sel = (selected || '').trim();
  const have = new Set<string>();
  for (const e of present) {
    const v = (e || '').trim();
    if (v) have.add(v);
  }
  if (sel) have.add(sel);
  const opts: { value: string; label: string }[] = [TRADE_EVENT_FILTERS[0]];
  const placed = new Set<string>();
  // ① 위 표의 차례 그대로, 있는 것만.
  for (const f of TRADE_EVENT_FILTERS) {
    if (!f.value || !have.has(f.value)) continue;
    opts.push(f);
    placed.add(f.value);
  }
  // ② 표에 없는데 기록에는 있는 값은 뒤에 붙인다 — 원문 이름표로.
  for (const v of [...have].filter((x) => !placed.has(x)).sort()) {
    opts.push({ value: v, label: tradeEventLabel(v) });
  }
  return opts;
}

// ── 자산군으로 좁히기 ────────────────────────────────────────────────────────
// ★고치기 전에 있던 것(2026-09-28 · 조각 ᵈʳᵛ-ᵗˡˢⁱᵈᵉ²²²¹ · 소스로 셌다 · 추측 0건)★
// 라우트는 `asset_class` 를 이미 받는다(`trade_logs.py:TRADE_LOG_ASSET_CLASSES` —
// 조각 `384fe1eb8`). PC 매매 탭도 [자산군] 셀렉트로 그 칸을 보낸다. 그런데 폰
// `app/trade-logs.tsx` 는 그 칸을 **한 번도 안 보냈다**(`grep asset_class` → 0건) —
// 같은 계정을 폰으로 보는 고객은 PC 에서 되는 「코인 쪽 거절만 모아 보기」를 못 해
// 30일 수백 줄을 손가락으로 훑어야 했다.
//
// ★칩 여덟이다 — 폰 타임라인의 이모지 다섯이 아니다(오프스크린 실측)★
// 폰 타임라인은 이모지 칩 여섯(🇰🇷·🇺🇸·🪙·₿·⚡)을 쓰는데 매매일지에는 `kr_futures`·
// `kr_options` 도 실려 오고(PC 에서 만든 국내 선물옵션 계좌) 그 둘에는 이모지가 없다 —
// ₿·⚡ 만으로는 어느 것이 현물이고 어느 것이 선물인지도 **글자로** 말하지 않는다.
// 네 폰 폭(360·390·412·430)에서 재 보니(`_measure_mobassetrow.cjs`) 한국어 이름
// 여덟은 두 줄로 접혀 목록에서 보이는 줄이 **5.97 → 5.23**(360 은 5.78 → 5.05),
// 이모지 여섯은 한 줄로 5.59 였다. 0.36줄을 아끼는 대신 국내 선물옵션 고객이 제 기록을
// 좁힐 길이 0곳이 되므로 이름 여덟을 택했다.
// ★「자산군:」 라벨은 공짜다★ 이웃 [기간]·[구분]·[종목] 처럼 앞에 라벨을 세워도 줄이
// 안 늘었다(라벨 있음·없음 둘 다 두 줄 · 목록 높이 455.13px 동일) — 세 줄과 어휘를 맞췄다.
//
// ★좁히는 일은 서버가 한다★ 손에 든 1페이지 위에서 거르면 [더 보기] 뒤가 거짓이 되고
// 「없습니다」도 거짓이 된다 — 이 화면이 `search` 에서 이미 지킨 잣대다(§178).

/**
 * 매매일지 [자산군] 필터 칩. `''` = 전체. 이름은 폰이 이미 쓰는 `ASSET_CLASS_NAMES`
 * 그대로다(새 어휘 0글자 · PC 셀렉트 `TRADE_ASSET_FILTERS` 와 같은 차례·같은 글자).
 */
export const TRADE_ASSET_FILTERS: ReadonlyArray<{ value: string; label: string }> = [
  { value: '', label: '전체' },
  ...(Object.entries(ASSET_CLASS_NAMES) as [string, string][]).map(([value, label]) => ({ value, label })),
];

/**
 * [자산군] 줄에 **실제로 세울** 칩 — 서버가 말해 준 «이 고객의 기록에 있는 것» 만.
 *
 * ★고치기 전에 있던 것(2026-09-30 · 조각 ᵈʳᵛ-ᵗˡᵃᶜᵖʳᵉˢ¹ · 소스로 셌다 · 추측 0건)★
 * 화면(`app/trade-logs.tsx`)이 위 `TRADE_ASSET_FILTERS` **일곱 갈래를 통째로 박아**
 * 세웠다. 그런데 자산군은 고객이 «어떤 계좌를 붙였는지» 로 정해진다 — 코인만 돌리는
 * 고객의 매매일지에는 `crypto`(·`spot`) 밖에 안 쌓이므로 나머지 **여섯은 고를 때마다
 * 반드시 0건**이다. 이웃 [접속 기록] 화면이 `accessDeviceFilters`·`accessEventFilters`
 * 로 §178 로 막아 둔 것과 **같은 결함**이 이 화면에 남아 있었다.
 * ★폰은 PC 보다 더 아프다★ 칩은 `flexWrap` 으로 접히는 줄이라 없는 갈래가 줄의 폭을
 * 먹는다 — 여덟이 두 줄로 접혀 목록에서 보이는 줄이 5.97 → 5.23 이었다(위 실측 주석).
 *
 * ★PC 와 같은 글자다★ `alpha-desktop/src/lib/tradeLogView.tradeAssetFilters` 와 규칙이
 * 한 벌이다(차례·이름표·`undefined`/`[]` 갈래 전부). 다른 것은 첫 칩의 이름표뿐이다 —
 * 폰은 앞에 「자산군:」 라벨이 서므로 `전체`, PC 는 라벨이 없어 `자산군 전체`다.
 *
 * ★차례는 이 파일이 쥔다★ 서버도 `TRADE_LOG_ASSET_CLASSES` 차례로 주지만, 뜨는 차례는
 * 위 `TRADE_ASSET_FILTERS` 표가 정한다 — 이름표와 차례가 한 자리에 있어야 갈리지 않는다.
 * 서버가 주는 목록은 **있음/없음만** 쓴다.
 *
 * ★«모른다» 를 «없다» 로 읽지 않는다(§178)★ 이 칸을 안 주는 옛 백엔드면 `undefined` 가
 * 와서 일곱 갈래를 **종전과 한 글자도 같게** 세운다. 빈 배열(「한 건도 없다」고 말해 준
 * 것)과는 갈라 둔다 — 그때는 [전체] 하나뿐이고, 호출부가 줄 자체를 안 그린다.
 *
 * ★고른 갈래는 반드시 남긴다★ 서버 목록은 기간·종목을 적용한 뒤 센 값이라, 30일에서
 * 「코인 현물」을 고른 뒤 종목검색을 걸면 그 갈래가 목록에서 빠질 수 있다. 그 회에
 * 칩을 지우면 무엇으로 좁혀져 있는지도, [전체] 로 되돌아갈 길도 사라진다.
 *
 * ★표 밖의 값도 올린다(§178)★ 대문자로 쌓인 옛 행 등 표에 없는 값도 **고객의 기록**이라
 * 뒤에 붙이고, 이름표는 `assetClassLabelOrNull` 이 못 찾으면 **원문 그대로** 적는다.
 *
 * @param present 서버 `asset_classes`. `undefined` = 안 말해 줬다(옛 백엔드).
 * @param selected 지금 고른 값. 빈 문자열이면 전체.
 */
export function tradeAssetFilters(
  present: string[] | undefined,
  selected = '',
): { value: string; label: string }[] {
  if (present === undefined) return [...TRADE_ASSET_FILTERS];
  const sel = (selected || '').trim();
  const have = new Set<string>();
  for (const a of present) {
    const v = (a || '').trim();
    if (v) have.add(v);
  }
  if (sel) have.add(sel);
  const opts: { value: string; label: string }[] = [TRADE_ASSET_FILTERS[0]];
  const placed = new Set<string>();
  // ① 위 표의 차례 그대로, 있는 것만.
  for (const f of TRADE_ASSET_FILTERS) {
    if (!f.value || !have.has(f.value)) continue;
    opts.push(f);
    placed.add(f.value);
  }
  // ② 표에 없는데 기록에는 있는 값(대문자 옛 행 등)은 뒤에 붙인다 — 원문 이름표로.
  for (const v of [...have].filter((x) => !placed.has(x)).sort()) {
    opts.push({ value: v, label: assetClassLabelOrNull(v) || v });
  }
  return opts;
}

/**
 * 「기간」 칩이 고를 수 있는 날수.
 *
 * ★왜 90 이 늘었나(2026-09-28 · 조각 ᵈʳᵛ-ᵗˡᵈᵃʸˢ · 소스로 셌다 · 추측 0건)★ 폰은
 * `[1, 7, 30]` 셋을 손으로 적어 두고 있어 **31일 전 매매 기록에 닿을 자리가 0곳**이었다.
 * 같은 라우트를 부르는 PC 는 `[7, 30, 90]` 이고(`MyLogsPanel.tsx` `DAYS_OPTIONS`),
 * 라우트 자체는 365 까지 받는다(`trade_logs.py` `days: ge=1, le=365`). 즉 막고 있던
 * 것은 서버가 아니라 이 칩 표였다 — 폰만 쓰는 고객은 지난달 거절 사유를 보려면
 * PC 를 켜야 했다.
 * ★0건 문구가 이미 «기간을 넓혀 보세요» 라고 적고 있었다★ 30일에 서 있는 고객에게는
 * 넓힐 칩이 없는 안내였다(`tradeLogsEmptyState` — 세 갈래 중 둘이 그 말을 한다).
 * ★1 을 안 뺐다★ PC 에 없는 값이지만 폰이 이미 주던 것이라 빼면 오늘 것만 보던
 * 고객의 손잡이가 사라진다. 그래서 «합집합» 이다.
 * ★칩이 넷이어도 줄이 안 터진다★ 같은 `filterRow`(`flexWrap: 'wrap'`)에 이미
 * 자산군 칩 **여덟**이 두 줄로 접혀 서 있다.
 */
export const TRADE_LOG_DAY_OPTIONS: ReadonlyArray<number> = [1, 7, 30, 90];

/**
 * 지금 고른 기간이 **칩이 주는 가장 긴 갈래**인가 — 「기간을 넓혀 보세요」를 적어도 되는
 * 회인지 가르는 잣대. PC 의 같은 이름(`alpha-desktop/src/lib/tradeLogView.tradeDaysAtMax`)과
 * 같은 잣대다.
 *
 * ★§178 — 모르면 «아니다» 로 답한다★ `days`·`maxDays` 둘 중 하나라도 수가 아니면
 * `false` 다. 그러면 호출부는 종전 문장(「기간을 넓혀 보세요」)을 그대로 적는다 —
 * 상한을 모르는 채 「이미 가장 긴 기간입니다」라고 단정하는 것이 더 나쁜 거짓이다.
 * ★`>=` 다★ 저장된 옛 `days` 가 복원돼 상한 밖의 값이 들어오는 회에도
 * (`saveTradeLogView`) 넓힐 칩은 없다 — 그 회에도 못 지킬 말을 안 한다.
 */
export function tradeDaysAtMax(period?: { days?: number | null; maxDays?: number | null }): boolean {
  const d = period?.days;
  const m = period?.maxDays;
  if (typeof d !== 'number' || !Number.isFinite(d)) return false;
  if (typeof m !== 'number' || !Number.isFinite(m)) return false;
  return d >= m;
}

/**
 * 서버에 실어 보낼 `asset_class` — `전체`와 표 밖의 값은 **안 보낸다**(`undefined`).
 *
 * ★라우트가 pattern 으로 막는다★ 표 밖의 값을 보내면 422 가 떨어져 조회 자체가 실패하고
 * 화면은 빈다 — 그 회는 「기록이 없습니다」가 아니라 **실패**인데 고객은 0건으로 읽는다.
 * 여기서 먼저 걸러 그 길을 막는다(PC `tradeAssetParam`·폰 `timelineAssetParam` 과 같은 잣대).
 */
export function tradeAssetParam(id?: string | null): string | undefined {
  const v = (id ?? '').trim();
  if (!v || v === 'all') return undefined;
  return assetClassLabelOrNull(v) ? v.toLowerCase() : undefined;
}

/**
 * 0건일 때 적을 «이유» — 걸어 둔 검색어·자산군을 되읊는다.
 *
 * ★왜 되읊는가(§178)★ 「코인 현물」만 골라 둔 것을 잊고 0건을 보면 고객은 다시
 * '내 전략이 안 돌았다' 로 읽는다. 조회는 **성공**했고 좁힌 결과가 0건이라는 사실을
 * 말해야 한다. 종전에 화면이 손으로 적던 두 문장을 그대로 옮겨 왔고(글자 그대로),
 * 자산군 갈래만 새로 늘었다. PC 의 같은 자리(`tradeLogsEmptyState`)와 같은 뜻이다.
 * ★모르는 코드를 이름인 척 적지 않는다★ 표 밖의 값이면 되읊지 않는다
 * (`tradeAssetParam` 이 서버로 보내지도 않으므로 좁혀지지도 않았다).
 */
export function tradeLogsEmptyState(
  search: string,
  assetClass?: string | null,
  period?: { days?: number | null; maxDays?: number | null },
): { title: string; description: string } {
  const q = (search || '').trim();
  const ac = assetClassLabelOrNull(assetClass ?? '');
  // ★「넓혀 보세요」를 적어도 되는 회인가(조각 ᵈʳᵛ-ᵗˡᵈᵃʸˢ¹ ⓕ)★ 기간 칩의 가장 긴 갈래는
  //  `90일` 이다. 거기 서서 0건을 본 고객에게 「기간을 넓혀 보세요」라고 적으면 **넓힐 칩이
  //  한 개도 없는 일**을 시키는 것이다 — 그 회에는 그 말을 안 하고 사실을 적는다(§178).
  const atMax = tradeDaysAtMax(period);
  // 이미 가장 긴 기간이라는 사실은 **한 회에 한 번만** 적는다(검색어 + 자산군이 같이
  // 걸린 회에 같은 문장이 두 번 서지 않게). 되읊는 이름은 칩에 적힌 그 글자다(`90일`).
  const maxNote = atMax ? ` 기간은 이미 가장 긴 「${period!.maxDays}일」입니다.` : '';
  const acTail = ac
    ? (atMax ? ' 자산군을 [전체] 로 되돌려 보세요.' : ' 자산군을 [전체] 로 되돌리거나 기간을 넓혀 보세요.')
    : '';
  if (q) {
    const where = ac ? `「${ac}」 · 선택한 기간 · 구분` : '선택한 기간 · 구분';
    const qTail = atMax ? '검색어를 지워 보세요.' : '검색어를 지우거나 기간을 넓혀 보세요.';
    return {
      title: '기록이 없습니다',
      description: `「${q}」 로 좁힌 결과가 ${where} 안에 없습니다. ${qTail}${acTail}${maxNote}`,
    };
  }
  if (ac) {
    return {
      title: `「${ac}」 기록이 없습니다`,
      description: `자산군을 「${ac}」 로 좁힌 결과가 선택한 기간 · 구분 안에 없습니다.${acTail}${maxNote}`,
    };
  }
  return {
    title: '기록이 없습니다',
    description: '선택한 기간 · 구분에 해당하는 매매 기록이 없습니다.',
  };
}

/**
 * 그 줄이 «왜» 그렇게 됐는지 — 서버가 남긴 사유 한 줄.
 *
 * 서버는 `message` 에 원문 사유(잔고부족·권한없음·타임아웃 등)를 이미 담아 보낸다.
 * ★§178★ 사유가 없으면 지어내지 않고 빈 문자열을 돌려준다(호출부가 `-` 를 적는다).
 * `status` 는 FAILED/SUCCESS 같은 내부 값이라 사유 대신 쓰지 않는다.
 */
export function tradeLogReason(it: { message?: string | null }): string {
  return (it.message || '').trim();
}

/**
 * 그 줄을 «누가 냈는가» — 내가 손으로 낸 주문인가, 전략이 낸 주문인가.
 *
 * ★왜 필요했나(2026-09-28 · 조각 ᵈʳᵛ-ᵗˡˢʳᶜ¹ · 소스로 셌다 · 추측 0건)★
 * `GET /api/trade-logs` `_serialize` 는 `source` 를 종전부터 실어 보낸다
 * (`trade_logs.py:35`). 앞 조각(`e6a0822f9`)이 **PC 표에만** 「경로」 칼럼을 세웠고,
 * 폰(`app/trade-logs.tsx` · 이 파일)에서 `source` 를 읽는 자리는 **0곳**이었다
 * (`git grep -c -w source` — 시험 제외). 그래서 폰으로만 쓰는 고객은 제 매매일지에서
 * **수동 주문과 전략 주문을 가릴 수 없었다** — 같은 줄을 PC 에서 열면 「수동 주문」·
 * 「물타기」 라 적혀 있다.
 *
 * ★[구분](`event`)이 이것을 대신하지 못한다 — 지어낸 문제가 아닌 증거★ 고객이 가장
 * 자주 보는 회(`reject`·`fail`·`submit`·`fill`)는 경로를 한 글자도 말하지 않는다.
 * 경로를 말하는 이벤트는 `dca`·`half_sell`·`split` 셋뿐이다(위 `tradeEventLabel`).
 *
 * ★새 어휘를 0글자 지었다 — PC 와 같은 이름·같은 표★ 이 함수는 데스크톱
 * `src/lib/tradeLogView.ts` 의 `tradeSourceLabelOrNull` 과 **글자까지 같은 열 벌**이다
 * (`manual`·`scheduled`·`dca`·`half_sell`·`split`·`auto_hold`·`recursive`·`coin`·
 * `sniper`·`recover`). 두 기기가 한 말을 한다.
 *
 * ★§178 — 모르는 것을 말하지 않는다★ 표에 없는 값(`other` 등 구 기록)은 「기타」로
 * 뭉개지 않고 **원문을 그대로** 돌려준다. 값이 없는 회는 `null` 이라 부르는 쪽이
 * 낱말을 아예 안 세운다(계좌·방향 줄과 같은 규약이다).
 */
export function tradeSourceLabelOrNull(src?: string | null): string | null {
  const s = (src ?? '').trim();
  if (!s) return null;
  switch (s) {
    case 'manual': return '수동 주문';
    case 'scheduled': return '예약매매';
    case 'dca': return '물타기';
    case 'half_sell': return '절반매도';
    case 'split': return '분할';
    case 'auto_hold': return '자동보유선';
    case 'recursive': return '반복매매';
    case 'coin': return '코인 전략';
    case 'sniper': return '스나이퍼';
    case 'recover': return '복구';
    default: return s;
  }
}

/**
 * 카드에 **항상 서는** 「사유:」 줄 한 줄 — 머리에 경로를 붙인다.
 *
 * ★왜 이 자리인가(오프스크린 실측으로 골랐다 · `_mobsrc_measured.json`)★
 * 폰 카드는 칸을 «늘릴» 자리가 없어 후보 셋을 360·390·412·430 × 100%·145% 여덟
 * 자리에서 같은 잣대로 쟀다 ::
 * · ⓐ 머리 줄의 [구분] 뒤 알약 → **종목 이름이 먼저 잘린다**(360@145% 9자→**2자** ·
 *   390@145% 12→6 · 430@145% 16→8 · 360@100% 도 21→13). 탈락.
 * · ⓒ 계좌 줄에 알약 하나 더 → **계좌 줄이 늘어난다**(360@100% 1→2줄 ·
 *   360@145% 2→3줄 · 카드 129→157px · 보이는 줄 5.73→4.71). 마스킹된 계좌번호가
 *   먼저 사라지므로 탈락.
 * · ⓑ 이 자리 → **종목 이름이 여덟 자리 전부 1글자도 안 줄었다**(21→21 · 9→9 ·
 *   12→12 · 14→14 · 16→16)·계좌 줄 그대로. 서버가 흔히 주는 짧은 사유
 *   (「주문가능금액 부족」)는 **여덟 자리 전부 1줄 → 1줄**이고, 아주 긴 사유만
 *   390·412·430@100% 세 자리에서 1→2 가 된다(그 세 자리는 145% 에서 이미 2줄이다).
 *
 * ★「경로:」 라벨을 안 붙인 이유(실측)★ 라벨을 붙이면 360@145%·긴 사유에서 2→**3줄**
 * 이 된다(맨 낱말은 2줄 그대로). 그리고 낱말이 「수동 주문」·「물타기」 처럼 스스로
 * 말하는 한국어라, 카드의 다른 알약(「매수」·「모의」·「국내주식」)과 같이 라벨 없이 선다.
 *
 * ★§178★ 사유가 없으면 지어내지 않고 `-` 를 적는다(종전과 같다). 경로가 없는 회는
 * 머리를 **아예 안 붙인다** — 「수동 주문」이라고 단정하면 전략이 낸 주문을 고객이 제가
 * 낸 것으로 읽는다.
 */
export function tradeLogReasonLine(it: {
  message?: string | null;
  source?: string | null;
  instance_name?: string | null;
}): string {
  const body = `사유: ${tradeLogReason(it) || '-'}`;
  const head = [tradeSourceLabelOrNull(it.source), tradeLogInstanceName(it)]
    .filter((v): v is string => !!v)
    .join(' ');
  return head ? `${head} · ${body}` : body;
}

/**
 * 그 줄을 낸 전략이 «어느 것인가» — 고객이 인스턴스 목록에서 보는 그 이름을 「」 로 싼다.
 *
 * ★왜 필요했나(2026-09-28 · 조각 ᵈʳᵛ-ᵗˡⁱⁿˢᵗ · 소스로 셌다 · 추측 0건)★
 * 위 `tradeSourceLabelOrNull` 이 적는 「경로」는 **길의 갈래**만 말한다 —
 * `예약매매`·`코인 전략`·`물타기`·`스나이퍼`. 그래서 같은 갈래의 전략을 **둘 이상**
 * 돌리는 고객(이 제품은 멀티 인스턴스가 팔리는 값이다)은
 * 「예약매매 · 사유: 주문가능금액이 부족합니다」 한 줄을 보고 **셋 중 어느 전략을
 * 고쳐야 하는지** 가릴 수 없었다. 서버는 `instance_id` 를 종전부터 적어 두는데
 * (`scheduled_strategy_engine:316` · `wild_sniper:1197`) 그 값은 숫자이고, 응답에
 * 이름이 실려 오지 않아 두 기기 모두 그릴 수가 없었다
 * (`git grep -c -w instance_id` → 매매일지 화면 PC 0 · 폰 0).
 * 이 회차에 서버가 `instance_name` 을 같이 싣는다(`trade_logs.py:_instance_names`).
 *
 * ★이 자리를 고른 근거는 오프스크린 실측이다(`_mobinst_measured.json` · 폭 4 × 배율 2)★
 * · ⓒ 계좌 줄에 알약 하나 더 → 계좌 줄이 1→3줄(360@100%) · **2→12줄**(360@145%)로
 *   터진다(알약이 안 줄어드니 마스킹된 계좌번호가 먼저 사라진다). 탈락.
 * · ⓐ 「사유:」 줄 위에 전용 줄(`전략: <이름>`) → **여덟 자리 전부 +1줄**이고
 *   보이는 줄 5.73→4.96(360@100%)·4.08→3.53(360@145%). 이름이 짧아도 한 줄을 낸다.
 * · ⓑ 이 자리(경로 머리 뒤) → 흔한 짧은 사유에서 390·412·430@100% 는 **0줄**
 *   (5.73→5.73 · 카드 129px 그대로)이고, 360@100% 와 145% 넷에서만 +1줄이다
 *   (5.73→5.06 · 4.08→3.59). 이름이 짧으면 그 +1도 안 난다. 그래서 ⓑ 다.
 *
 * ★§178 — 모르는 것을 말하지 않는다★ 이름이 없는 줄(수동 주문, 지운 인스턴스)은
 * `null` 이라 낱말을 아예 안 세운다. 공백만 온 이름도 `null` 로 본다 — 「」 만 서면
 * 이름이 있는 줄처럼 보인다.
 */
export function tradeLogInstanceName(it: { instance_name?: string | null }): string | null {
  const s = (it.instance_name || '').trim();
  return s ? `「${s}」` : null;
}

/**
 * 수량·가격 한 줄. 주문 수량/가격과 **체결** 수량/가격이 다르면 둘 다 적는다.
 *
 * ★§178★ 서버가 안 준 값(`null`)은 `0` 으로 바꾸지 않는다 — 0주 주문과 구분되어야 한다.
 * 값이 하나도 없으면 빈 문자열(호출부가 줄을 통째로 감춘다).
 */
export function tradeLogQtyPriceLine(it: {
  qty?: number | null;
  price?: number | null;
  filled_qty?: number | null;
  filled_price?: number | null;
}): string {
  const num = (v: number | null | undefined) =>
    typeof v === 'number' && Number.isFinite(v) ? v.toLocaleString() : null;
  const parts: string[] = [];
  const q = num(it.qty);
  const p = num(it.price);
  if (q !== null) parts.push(`수량 ${q}`);
  if (p !== null) parts.push(`가격 ${p}`);
  const fq = num(it.filled_qty);
  const fp = num(it.filled_price);
  if (fq !== null && fq !== q) parts.push(`체결수량 ${fq}`);
  if (fp !== null && fp !== p) parts.push(`체결가 ${fp}`);
  return parts.join('  ');
}

/**
 * 그 줄이 «매수» 인가 «매도» 인가 — 방향 이름표.
 *
 * ★왜 필요했나(2026-09-28 · 소스로 셌다 · 추측 0건)★ `GET /api/trade-logs` 의
 * `_serialize` 는 `side` 를 이미 보낸다(`trade_logs.py:36`). 그런데 그 칸을 읽는
 * 자리를 두 기기에서 좁혀 세니 **PC 2 · 폰 0** 이었다 —
 * PC 는 `MyLogsPanel.tsx:442`·`:476` 에 「구분」 칼럼이 서서 `sideLabel(it.side)` 로
 * 매수/매도를 적는데, 폰 `app/trade-logs.tsx` 는 `side` 를 **한 글자도 그리지 않았다.**
 * 그리고 `event` 는 방향을 말하지 않는다 — `entry`·`exit`·`fill`·`submit`·`reject`
 * 열넷 중 매수·매도를 가르는 값이 **0개**다(위 `tradeEventLabel`). 그래서 폰만 쓰는
 * 고객의 매매일지는 「체결 · 삼성전자 · 수량 10 가격 70,000」 까지만 말하고
 * **그 10주를 산 것인지 판 것인지는 어디에도 없었다.** 같은 줄을 PC 에서 열면
 * 「매수」라 적혀 있다 — 한 제품이 기기에 따라 다른 것을 보여 주고 있었다.
 *
 * ★새 어휘를 0글자 지었다★ 표는 PC `MyLogsPanel.tsx:83~88` `sideLabel` 과 **같다** —
 * `buy`·`매수` → 「매수」, `sell`·`매도` → 「매도」, 그 밖은 **원문 그대로**. 색도 PC 와
 * 같은 KRX 관례(매수 빨강 · 매도 파랑)로, 화면이 `Colors.profit`·`Colors.loss` 에서
 * 고른다(`tradeEventTone` 과 같은 방식 — 이 파일은 색을 모른다).
 *
 * ★§178 — 모르는 것을 말하지 않는다★
 * ⓐ `side` 는 nullable 이다(`trade_log.py:59`). 값이 없는 회(시스템·복구 줄 등)에
 *   「매수」라고 단정하면 **반대 방향 주문을 잘못 읽힌다** — `null` 을 돌려주고
 *   호출부가 알약을 **아예 세우지 않는다**(PC 는 표 칸이라 `-` 를 채워야 했다.
 *   폰은 알약 목록이라 빈 알약이 오히려 소음이다 — 계좌·수량 줄과 같은 규약이다).
 * ⓑ 표에 없는 값(`bid`·`ask` 등)은 「매수」로 뭉개지 않고 **원문을 적는다.**
 *   `side` 는 `String(4)` 에 앞 4자만 저장되므로(`trade_log_service.py:95`) 잘린
 *   원문이 올 수도 있는데, 그것도 지어내지 않고 그대로 보인다.
 */
export type TradeLogSideTone = 'buy' | 'sell' | 'unknown';

export interface TradeLogSideView {
  /** 고객이 읽는 말. 표에 없으면 서버 원문. */
  label: string;
  /** 어느 갈래로 강조할지. 색은 화면이 고른다. */
  tone: TradeLogSideTone;
}

export function tradeLogSideLabel(side?: string | null): TradeLogSideView | null {
  const raw = typeof side === 'string' ? side.trim() : '';
  if (raw.length === 0) return null;
  const s = raw.toLowerCase();
  if (s === 'buy' || s === '매수') return { label: '매수', tone: 'buy' };
  if (s === 'sell' || s === '매도') return { label: '매도', tone: 'sell' };
  return { label: raw, tone: 'unknown' };
}

/**
 * 그 줄이 «어느 계좌» 것인지 — 증권사 · 계좌번호 한 줄.
 *
 * ★왜 필요했나(2026-09-14 실측)★ 서버는 `broker`·`account_no` 를 이미 보내는데
 * (`trade_logs.py:35-37`) 폰 매매일지는 그 둘을 **한 건도 그리지 않았다**. 계좌가
 * 둘 이상인 고객(모의 하나 + 실계좌 하나가 흔한 구성이다)은 거절된 줄이 어느 계좌
 * 것인지 모른 채, 국내 계좌의 거절을 코인 계좌 문제로 오해할 수 있었다.
 *
 * ★이름표를 새로 짓지 않는다★ 증권사 이름은 `lib/brokerLabel` 한 벌을 쓴다 —
 * 계좌 카드(`instances.tsx`)가 쓰는 `증권사 · 계좌번호` 꼴 그대로다.
 * ★계좌번호는 서버가 저장 시점에 이미 마스킹한 값이다★(`trade_log_service.mask_account_no`,
 * 앞4·뒤2만). 폰이 다시 가공하지 않고 받은 값을 그대로 적는다.
 * ★§178★ 서버가 안 준 칸은 지어내지 않는다 — 둘 다 없으면 빈 문자열(호출부가 줄을 감춘다).
 */
export function tradeLogAccountLine(it: {
  broker?: string | null;
  account_no?: string | null;
}): string {
  const broker = brokerLabel(it.broker);
  const accountNo = typeof it.account_no === 'string' ? it.account_no.trim() : '';
  return [broker, accountNo].filter((v) => v.length > 0).join(' · ');
}

/**
 * 그 줄이 «어느 시장 · 어느 계좌» 것인지 — `자산군 · 증권사 · 계좌번호` 한 줄.
 *
 * ★왜 필요했나(2026-09-28 · 소스로 셌다 · 추측 0건)★ `GET /api/trade-logs` 의
 * `_serialize` 는 `asset_class` 를 이미 보낸다(`trade_logs.py:37`). 그런데 폰
 * 화면·표기 파일에서 그 칸을 읽는 자리는 **0곳**이었다. 폰 줄에 서는 것은
 * 이벤트·종목·방향·계좌·수량뿐이라, 국내주식과 코인을 같이 돌리는 고객은 그 줄이
 * **어느 시장** 것인지를 종목 이름으로 짐작해야 했다. 계좌 줄이 증권사를 말하긴
 * 하지만 **`broker` 와 `asset_class` 는 1:1 이 아니다** — 백엔드에서 같은
 * `broker_type` 이 **두 자산군에 동시에** 속한다: `kis`·`hantu`·`korea` 는
 * `STOCK_BROKERS`(국내주식 · `unified_registry.py:94`)와
 * `DERIVATIVES_BROKERS`(국내 선물옵션 · `:169`) 에 **둘 다** 적혀 있다.
 * 즉 증권사 이름만으로는 시장이 정해지지 않는다.
 *
 * ★알약을 넷째로 더하지 않고 계좌 줄에 붙인다★ 그 줄은 이미 알약 셋(방향·계좌·모의)을
 * 한 줄에 세우고 있어, 넷째를 더하면 큰글씨(145%)에서 줄이 깨진다. 자산군은
 * «어느 시장의 어느 계좌인가» 를 한 번에 읽히는 말이므로 계좌 줄의 **머리**에 둔다 —
 * `해외주식 · 한국투자증권 · 8012**` 꼴이다.
 *
 * ★이름을 새로 짓지 않는다★ 자산군 이름은 폰이 이미 갖고 있는 한 벌
 * `lib/assetClassLabel`(조각 `ᵈʳᵛ-ᵗˡᵃᶜ` 의 일곱 이름)을 그대로 부른다 —
 * PC·폰·백엔드가 같은 자산군을 같은 말로 부른다.
 * ★§178★ 표에 없는 자산군은 「기타」로 뭉개지 않고 원문을 그대로 적고, 서버가 안 준
 * 칸은 지어내지 않는다 — 셋 다 없으면 빈 문자열이다(호출부가 줄을 감춘다).
 */
export function tradeLogMarketAccountLine(it: {
  asset_class?: string | null;
  broker?: string | null;
  account_no?: string | null;
}): string {
  const asset = assetClassLabel(it.asset_class);
  const account = tradeLogAccountLine(it);
  return [asset, account].filter((v) => v.length > 0).join(' · ');
}

// ── [더 보기] — 100건 너머 (2026-09-14, 조각 ㋐-2ᵃ⁵ᵃ′ᵃ¹ᵇ²ᵃ³ᵃ²) ──────────────
//
// ★왜 필요했나(실측)★ 화면은 `limit=100` 고정이고 `offset` 을 **안 썼다**. 라우트는
// `offset` 을 받고 `total` 도 이미 돌려준다(`trade_logs.py:57`·`:75`). 그래서 화면은
// 「기간 내 543건」이라고 말해 주기만 하고 **그 뒤 443건은 어떤 길로도 못 봤다** —
// 전략이 여럿 도는 고객은 하루치도 100건을 넘긴다. 거절된 줄이 101번째면 못 읽는다.
//
// ★규칙을 새로 짓지 않는다★ 판정 갈래(hidden·loading·failed·more·end)와 "다음
// 페이지가 막혀도 읽던 목록은 지우지 않는다" 는 형제 `communityPageState.ts`(조각 ㉞)
// 가 이미 못박은 것이다. 그 파일을 그대로 못 쓰는 것은 문구가 「개」(글)이고 실패
// 사유가 커뮤니티 라우트로 고정돼 있어서다 — 여기는 「건」이고 매매일지 라우트다.
// ★자동 무한스크롤이 아니라 버튼이다★ 저사양 기기·모바일 데이터 때문에 이 폴더가
// 계속 지켜 온 선택이다(같은 이유로 폴링도 안 쓴다).

/**
 * 한 번에 받아 오는 건수. 라우트 상한은 1000 이지만(`trade_logs.py:56` `le=1000`)
 * 종전 화면이 쓰던 수를 그대로 둔다 — 폰에서 한 번에 그리는 카드 수이기도 하다.
 */
export const TRADE_LOG_PAGE_SIZE = 100;

/** 병합에 필요한 최소한의 모양. 화면의 `TradeLogItem` 이 이걸 만족한다. */
export interface HasTradeLogId {
  id: number;
}

/**
 * 읽던 목록 뒤에 다음 페이지를 **덮지 않고 잇는다.**
 *
 * ★왜 합치기가 필요한가★ 서버는 `offset` 페이징이라, 읽는 도중 새 주문이 하나 생기면
 * 2페이지가 1페이지의 마지막 줄을 **다시 준다**. 그대로 이으면 같은 줄이 두 번 그려지고
 * `key` 도 겹친다. 이미 손에 든 `id` 는 버린다(먼저 받은 것을 남긴다 — 매매 기록은
 * 사후에 바뀌지 않는 감사 기록이라 나중 것이 이길 이유가 없다).
 * 순서는 **서버가 준 차례 그대로** 둔다(`created_at desc, id desc`).
 */
export function appendTradeLogs<T extends HasTradeLogId>(prev: T[], incoming: T[]): T[] {
  if (prev.length === 0) return [...incoming];
  if (incoming.length === 0) return [...prev];
  const seen = new Set(prev.map((r) => r.id));
  return [...prev, ...incoming.filter((r) => !seen.has(r.id))];
}

/**
 * 목록 아래에 무엇을 그릴지.
 * · `hidden`  — 그릴 줄이 없다(첫 조회 실패·빈 목록은 본문이 이미 말한다).
 * · `loading` — 다음 페이지를 불러오는 중.
 * · `failed`  — 다음 페이지가 막혔다. ★읽던 줄은 그대로 남는다★
 * · `more`    — 더 있다. 누르면 한 페이지 더.
 * · `end`     — 여기가 끝이다.
 */
export type TradeLogMoreStage = 'hidden' | 'loading' | 'failed' | 'more' | 'end';

export interface TradeLogMoreView {
  stage: TradeLogMoreStage;
  /** 버튼·문구에 그대로 쓸 한 줄. `hidden` 이면 null. */
  label: string | null;
  /** 실패 사유. `failed` 일 때만 붙는다 — 목록을 지우는 대신 이 줄로 알린다. */
  note: string | null;
}

export interface TradeLogMoreInput {
  /** 지금 화면에 그려진 줄 수 */
  shown: number;
  /** 서버가 준 기간 내 전체 건수. 못 받았으면 null — 지어내지 않는다. */
  total: number | null;
  /** 마지막으로 받은 페이지의 줄 수. 아직 없으면 null. */
  lastPageCount: number | null;
  /** 다음 페이지를 부르는 중인가 */
  loadingMore: boolean;
  /** 다음 페이지가 던진 값. 없으면 null */
  error: unknown;
}

export function tradeLogMoreView(input: TradeLogMoreInput): TradeLogMoreView {
  // 그릴 줄이 없으면 아래에 아무것도 안 붙인다 — 실패·빈 목록은 본문의 몫이다.
  if (input.shown <= 0) return { stage: 'hidden', label: null, note: null };

  if (input.loadingMore) return { stage: 'loading', label: '불러오는 중…', note: null };

  // ★목록을 지우지 않는다★ 다음 페이지가 막혀도 손에 든 줄은 그대로 두고
  // 사유만 한 줄 붙인다(§178 — 사유를 해석하지 않고 그대로 전한다).
  if (input.error) {
    return { stage: 'failed', label: '다시 시도', note: tradeLogsFailNote(input.error) };
  }

  // 방금 받은 페이지가 비었으면 더 물어봐야 소용없다 — 아무 일도 안 하는 버튼을
  // 남기지 않는다(`total` 이 뭐라 하든 실제로 못 받았다).
  if (input.lastPageCount === 0) {
    return { stage: 'end', label: `${input.shown.toLocaleString()}건을 모두 보고 있습니다`, note: null };
  }

  if (input.total !== null) {
    if (input.shown < input.total) {
      return {
        stage: 'more',
        label: `더 보기 (기간 내 ${input.total.toLocaleString()}건 중 ${input.shown.toLocaleString()}건)`,
        note: null,
      };
    }
    return { stage: 'end', label: `기간 내 ${input.total.toLocaleString()}건을 모두 보고 있습니다`, note: null };
  }

  // 서버가 `total` 을 안 줬다 — 건수를 지어내지 않고, 마지막 페이지가 가득 찼는지로만
  // 더 있는지를 가른다. 가득 찼으면 더 있을 수 있으니 물어볼 길을 남긴다.
  if (input.lastPageCount !== null && input.lastPageCount >= TRADE_LOG_PAGE_SIZE) {
    return { stage: 'more', label: '더 보기', note: null };
  }
  return { stage: 'end', label: `${input.shown.toLocaleString()}건을 모두 보고 있습니다`, note: null };
}

/** 당겨서 새로고침 한 번의 입력. */
export interface TradeLogRefreshInput<T extends HasTradeLogId> {
  /** 지금 화면이 들고 있는 줄 — [더 보기] 로 펼친 뒷페이지까지 전부. */
  prev: T[];
  /** 방금 다시 받은 **1페이지**. */
  firstPage: T[];
  /** 지금까지의 「마지막으로 받은 페이지의 줄 수」. */
  prevLastPageCount: number | null;
}

export interface TradeLogRefreshResult<T extends HasTradeLogId> {
  items: T[];
  /** 갱신 뒤의 `lastPageCount` — 「여기가 끝인가」 판정이 그대로 이어지게 한다. */
  lastPageCount: number | null;
  /** 앞이 안 이어져 뒷페이지를 버리고 1페이지로 되돌아갔는가. */
  reset: boolean;
  /** 손에 들고 있다가 사라진 줄 수. 0 이 아니면 고객에게 말해야 한다(§178). */
  dropped: number;
}

/**
 * 당겨서 새로고침 — **읽던 뒷페이지를 지우지 않는다.**
 *
 * ★왜 필요한가★ 새로고침은 1페이지만 다시 받는다. 그걸 그대로 `setItems` 하면
 * [더 보기] 로 300건까지 펼쳐 놓은 고객이 한 번 당기는 순간 100건으로 되돌아간다.
 * 형제 `communityPageState.mergeCommunityPosts` 가 같은 자리를 이미 이 꼴로 풀었다.
 *
 * ★합치는 규칙★ 목록은 `created_at desc, id desc` 라 **새 줄은 머리에 붙는다.**
 * 그래서 「다시 받은 1페이지」를 그대로 앞에 두고, 그 안에 없는 옛 줄만 뒤에 잇는다 —
 * 새 줄 · 겹치는 줄 · 뒷페이지가 순서 그대로 남는다. 겹치는 줄은 방금 받은 쪽을 쓴다.
 *
 * ★앞이 안 이어지면 버린다★ 다시 받은 1페이지가 손에 든 줄과 **하나도 안 겹치면**
 * 그 사이에 무엇이 있었는지 알 길이 없다. 구멍 난 목록을 그리는 대신 1페이지로
 * 되돌아가고 `dropped` 로 몇 줄을 버렸는지 말한다(§178 — 조용히 지우지 않는다).
 */
export function refreshTradeLogs<T extends HasTradeLogId>(
  input: TradeLogRefreshInput<T>,
): TradeLogRefreshResult<T> {
  const { prev, firstPage, prevLastPageCount } = input;

  // 1페이지가 비었다 = 지금 이 기간·구분에는 기록이 없다. 옛 줄을 남기면 거짓이 된다.
  if (firstPage.length === 0) {
    return { items: [], lastPageCount: 0, reset: prev.length > 0, dropped: prev.length };
  }
  if (prev.length === 0) {
    return { items: [...firstPage], lastPageCount: firstPage.length, reset: false, dropped: 0 };
  }

  const fresh = new Set(firstPage.map((r) => r.id));
  const tail = prev.filter((r) => !fresh.has(r.id));
  // 하나도 안 겹쳤다 — 사이가 비었으니 이어 붙이지 않는다.
  if (tail.length === prev.length) {
    return {
      items: [...firstPage],
      lastPageCount: firstPage.length,
      reset: true,
      dropped: prev.length,
    };
  }

  const items = [...firstPage, ...tail];
  // 손에 든 게 1페이지 분량뿐이었다면 방금 받은 1페이지가 곧 마지막 페이지다.
  const lastPageCount = prev.length > firstPage.length ? prevLastPageCount : firstPage.length;
  return { items, lastPageCount, reset: false, dropped: 0 };
}
