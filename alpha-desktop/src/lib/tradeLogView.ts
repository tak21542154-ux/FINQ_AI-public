/**
 * 매매일지(내 로그 › 매매) 표기 규칙 — 이벤트 이름표·색 한 벌.
 *
 * ★왜 여기로 뺐나★ 서버가 남기는 이벤트 값은 `app/services/*` 여러 곳이 적는다.
 * 화면이 모르는 값이 오면 «fail» 같은 영어 낱말이 그대로 고객에게 나갔다 —
 * 실측(2026-09-13): 백엔드가 실제로 적는 값은 reject(14)·fail(10)·submit(9)·
 * fill(5)·split(2)·half_sell(2)·exit(2)·entry(1)·dca(1)·cancel(1) 인데
 * 화면 표에는 fail·cancel 두 개가 **없었다**. 표를 한 자리에 두고 테스트로 못박는다.
 *
 * ★2026-09-24 — 그 표가 아직 셋을 빼먹고 있었다(BACKLOG `ᵈʳᵛ-h⁴ᵐ⁶¹` ⑴)★
 * 위 실측은 `event="…"` 꼴의 **키워드 인자**만 셌다. `order_engine._trade_log` 는
 * 이벤트를 **위치 인자**로 넘겨서(`_trade_log(task, "partial_fill" …)`) 그 grep 에
 * 안 걸렸다. 소스로 다시 세니 셋이 더 있었다 — 전부 «수동·전략 실주문» 경로다 ::
 *   · `partial_fill` (`order_engine.py:553` — `filled_qty < order_quantity` 인 회)
 *   · `retry`        (`:272` — 「시도 N/3 실패」)
 *   · `recover`      (`:684` — 서버 재시작 뒤 미체결 주문 복구)
 * 셋 다 표에 없어 default 로 떨어져 **구분 칸에 영어 원문**이 그대로 섰다.
 * 하필 `partial_fill` 은 **돈이 실제로 일부만 움직인 줄**이라 고객이 가장 알아야
 * 하는 회인데, 색도 중립이라 체결 줄과 나란히 있으면 눈에 걸리지도 않았다.
 * 폰(`alpha-mobile/src/lib/tradeLogView.ts`)도 이 표를 그대로 옮겨 써서 같이 빠져
 * 있었다 — 같은 회차에 함께 고쳤다.
 *
 * ★2026-09-25 — 넷째가 더 있었다(BACKLOG `ᵈʳᵛ-h⁴ᵐ⁶¹`)★ 위 두 실측은 이벤트를
 * **리터럴**로 적는 자리만 셌다. `scheduled_strategy_engine._maybe_recurse` 는
 * 상수로 넘긴다(`_trade_log(s, None, event=CYCLE_EXIT_EVENT …)` — `:4626`)라
 * 그 grep 에 안 걸렸다. 값은 `cycle_exit` 이다(`app/models/trade_log.py:42`).
 * 이 줄은 **반복매매가 한 사이클을 끝내고 재무장할 때마다** 쓰인다 — 즉 반복매매를
 * 켜 둔 고객의 매매일지에는 청산 회마다 한 줄씩 쌓인다. 그런데 표에 없어
 * default 로 떨어져 **구분 칸에 `cycle_exit` 이 영어 그대로** 섰고,
 * [구분] 셀렉트에도 그 갈래가 없어 **골라 볼 수도 없었다.**
 * (`GET /api/trade-logs` 의 `event` 는 화이트리스트가 아니라 그대로 같음비교라
 *  값만 더하면 바로 좁혀진다 — `trade_logs.py:90`.)
 * 색은 `exit`(청산)과 같은 중립이다 — 같은 «청산» 갈래를 색으로 갈라 말하지 않는다.
 *
 * ★§178★ 모르는 값을 지어내지 않는다 — 표에 없으면 원문을 그대로 적는다.
 */

import { brokerLabel } from './brokerBrand'
import { ASSET_CLASS_NAMES, assetClassLabelOrNull } from './assetClassLabel'

/** 이벤트 → 고객이 읽는 이름. 표에 없으면 원문(§178 — 지어내지 않는다). */
export function tradeEventLabel(ev: string): string {
  switch (ev) {
    case 'entry': return '진입'
    case 'exit': return '청산'
    case 'cycle_exit': return '반복매매 청산'
    case 'dca': return 'DCA(물타기)'
    case 'half_sell': return '절반매도'
    case 'split': return '분할'
    case 'fill': return '체결'
    case 'partial_fill': return '부분체결'
    case 'submit': return '제출'
    case 'retry': return '재시도'
    case 'recover': return '복구'
    case 'reject': return '거절'
    case 'cancel': return '취소'
    case 'fail': return '실패'
    default: return ev || '-'
  }
}

/**
 * 이벤트 뱃지 색.
 * 거절·실패는 **고객이 손해를 볼 수 있는 갈래**라 경고색, 체결·진입은 강조, 그 외 중립.
 */
export function tradeEventCls(ev: string): string {
  if (ev === 'reject' || ev === 'fail') return 'border-warn/40 bg-warn/10 text-warn'
  if (ev === 'fill' || ev === 'partial_fill' || ev === 'entry') return 'border-alpha-500/40 bg-alpha-500/10 text-alpha-300'
  return 'border-navy-600 bg-navy-800 text-slate-400'
}

/**
 * 그 줄을 **누가 냈는가** — 실행 경로(`source`) → 고객이 읽는 이름.
 *
 * ★왜 생겼나(2026-09-28 · 조각 ᵈʳᵛ-ᵗˡˢʳᶜ · 소스로 셌다)★ `/api/trade-logs` `_serialize`
 * 는 `source` 를 종전부터 실어 보내는데(`trade_logs.py:35`), 두 기기의 매매일지 화면·
 * 표기 파일에서 그 칸을 읽는 자리가 **PC 0곳 · 폰 0곳**이었다. 그래서 고객은
 * 「거절 · 삼성전자 · 매수」 한 줄을 보고 **그것이 제가 손으로 낸 주문인지, 전략이
 * 물타기로 낸 주문인지**를 가릴 수 없었다.
 *
 * ★[구분](`event`)이 이것을 대신하지 못한다 — 지어낸 문제가 아닌 증거★ 백엔드가
 * 실제로 적는 이벤트를 소스로 세면 `reject`(14)·`fail`(11)·`submit`(9)·`fill`(5) 가
 * 대부분이고 **그 값들은 경로를 한 글자도 말하지 않는다**. 경로를 말하는 이벤트
 * (`dca`·`half_sell`·`split`)는 다섯 자리뿐이다. 즉 거절·실패·제출·체결 줄 — 고객이
 * 가장 자주 보고 가장 알고 싶은 회 — 에서는 경로를 볼 곳이 0곳이었다.
 *
 * ★표는 실제로 쓰이는 값만 적었다(추측 0건)★ `record_trade` 를 부르는 자리를 전부 열어
 * 셌다 :: `manual`·`recover`(`order_engine._trade_log` — 고객이 손으로 낸 주문 경로 ·
 * `create_and_enqueue` 를 부르는 곳은 수동 주문 라우트 `routes/order.py:86` **한 곳**
 * 이다) · `scheduled`·`dca`·`half_sell`·`split`·`auto_hold`·`recursive`
 * (`scheduled_strategy_engine._trade_log`) · `coin`(`coin_strategy_engine.py:385`) ·
 * `sniper`(`wild_sniper.py:1197`). 열이다.
 *
 * ★새 어휘를 0글자 지었다★ 낱말은 전부 이 저장소가 이미 고객에게 쓰는 것이다 —
 * 「수동 주문」·「예약매매」·「물타기」·「절반매도」·「분할」·「자동보유선」·「반복매매」·
 * 「코인 전략」·「스나이퍼」·「복구」.
 *
 * ★§178★ 표에 없는 값(`other` 등 구 기록)은 「기타」로 뭉개지 않고 **원문을 그대로**
 * 돌려준다. 값이 없는 회는 `null` 이라 부르는 쪽이 줄을 안 세운다(지어내지 않는다).
 */
export function tradeSourceLabelOrNull(src?: string | null): string | null {
  const s = (src ?? '').trim()
  if (!s) return null
  switch (s) {
    case 'manual': return '수동 주문'
    case 'scheduled': return '예약매매'
    case 'dca': return '물타기'
    case 'half_sell': return '절반매도'
    case 'split': return '분할'
    case 'auto_hold': return '자동보유선'
    case 'recursive': return '반복매매'
    case 'coin': return '코인 전략'
    case 'sniper': return '스나이퍼'
    case 'recover': return '복구'
    default: return s
  }
}

/** 표 칸에 그대로 쓰는 꼴 — 값이 없으면 `-`(칸을 비워 두면 줄이 어긋난다). */
export function tradeSourceLabel(src?: string | null): string {
  return tradeSourceLabelOrNull(src) ?? '-'
}

/**
 * 그 줄을 낸 전략이 «어느 것인가» — 고객이 인스턴스 목록에서 보는 그 이름을 「」 로 싼다.
 *
 * ★왜 필요했나(2026-09-28 · 조각 ᵈʳᵛ-ᵗˡⁱⁿˢᵗ¹ · 소스로 셌다 · 추측 0건)★ 서버는 이제
 * `instance_name` 을 싣는데(`trade_logs.py:_instance_names`) PC 매매일지 표에서 그 칸을
 * 읽는 자리가 **0곳**이었다 — 폰만 볼 수 있었다(`0a832ad16`). 한 제품이 기기에 따라
 * 다른 것을 말했다. 위 `tradeSourceLabelOrNull` 이 적는 「경로」가 이것을 대신하지
 * 못한다 :: 「예약매매」·「코인 전략」·「물타기」는 **길의 갈래**만 말하므로 같은 갈래의
 * 인스턴스 둘은 같은 낱말이 된다(멀티 인스턴스는 이 제품이 돈을 받고 파는 값이다).
 *
 * ★이름은 폰과 **같은 함수 이름·같은 꼴**이다★ 폰 `src/lib/tradeLogView.
 * tradeLogInstanceName` 과 글자까지 같다 — 새 어휘 0글자.
 *
 * ★§178★ 이름이 없는 줄(수동 주문, 지운 인스턴스)은 `null` 이라 부르는 쪽이 낱말을
 * 아예 안 세운다. 공백만 온 이름도 `null` 로 본다 — 「」 만 서면 이름이 있는 줄처럼 보인다.
 */
export function tradeLogInstanceName(it: { instance_name?: string | null }): string | null {
  const s = (it.instance_name || '').trim()
  return s ? `「${s}」` : null
}

/**
 * [구분] 알약에 마우스를 올렸을 때 뜨는 전문.
 *
 * ★왜 알약에도 붙이나★ 「경로」 칸은 표의 **맨 끝**이라 가로로 밀어야 보인다(560px
 * 서랍 · 실측 `_tlsrc_measured.json`: 네 배율 전부 0px). 그런데 고객이 경로를 가장
 * 알고 싶은 순간은 「거절」 알약을 **본 그 자리**다. 알약을 「구분」 뒤로 옮기면
 * 「계좌」가 가려지므로(실측: 130% 102.11→30.33px · 145% 50.81→0px) 칸은 끝에 두고,
 * 그 자리에서는 **가로 0px 을 더 쓰는 tooltip** 으로 같은 말을 한다.
 *
 * ★전략 이름도 여기서 한 번 더 말한다(조각 ᵈʳᵛ-ᵗˡⁱⁿˢᵗ¹)★ 「경로」 칸에 세운 이름도
 * 같은 이유로 가로로 밀어야 보이므로, 마우스 한 번이면 그 자리에서 읽히게 한다
 * (가로 0px · 실측 `_tlinstpc_measured.json` 의 `tooltip` 변종 — 여덟 자리 전부
 * 줄 높이·보이는 줄·사유 글자가 **한 글자도** 안 바뀐다).
 */
export function tradeEventTitle(it: {
  event?: string | null
  source?: string | null
  instance_name?: string | null
}): string {
  const ev = tradeEventLabel(it.event ?? '')
  const tail = [tradeSourceLabelOrNull(it.source), tradeLogInstanceName(it)]
    .filter((v): v is string => !!v)
    .join(' ')
  return tail ? `${ev} · ${tail}` : ev
}

/**
 * 매매일지 [기간] 셀렉트에 뜨는 글자. `7` → 「최근 7일」.
 *
 * ★칩 넷이 아니라 셀렉트 하나다(조각 ᵈʳᵛ-ᵗˡᵈᵃʸˢ²)★ 필터 바가 560px 서랍에서 네 배율
 * 전부 **2줄**이라 표에서 보이는 줄을 한 줄 넘게 먹고 있었다. 오프스크린 실측
 * (`_measure_tlbar2.cjs` · 100/115/130/145%)으로 후보를 전부 재 보니 칩을 남기는
 * 길은 하나도 1줄에 닿지 않았다 — 라벨 글자를 빼도(`aBoth`) · [적용]을 아이콘으로
 * 바꿔도(`f`) · 「총 N건」을 줄여도(`g`) 전부 2줄이었다. 칩을 뺀 줄의 남는 폭은
 * 12.6~18.4px 뿐인데 「총 N건」은 34.2~47.7px 이 필요하다 — 둘은 같이 못 선다.
 * 셀렉트로 접으니 바가 **1줄**(44→19px)이 되고 보이는 줄이 7.98→9.11 · 7.65→8.77 ·
 * 8.11→9.23 · 7.85→8.97 로 **네 배율 전부 한 줄 넘게** 늘었다.
 *
 * ★「지금 무엇으로 보고 있나」는 안 잃는다★ 고른 갈래가 셀렉트에 그대로 적힌다
 * (「최근 7일」). 앞에 라벨 글자를 안 세우는 것도 이웃 [자산군] 셀렉트와 같은 수다 —
 * 고른 글자가 스스로 이름표 노릇을 하고, 보조기기용 `aria-label` 은 따로 둔다.
 */
export function tradeDaysLabel(days: number): string {
  return `최근 ${days}일`
}

/**
 * 지금 고른 기간이 **셀렉트가 주는 가장 긴 갈래**인가 — 「기간을 넓혀 보세요」를
 * 적어도 되는 회인지 가르는 잣대.
 *
 * ★§178 — 모르면 «아니다» 로 답한다★ `days`·`maxDays` 둘 중 하나라도 수가 아니면
 * `false` 다. 그러면 호출부는 종전 문장(「기간을 넓혀 보세요」)을 그대로 적는다 —
 * 상한을 모르는 채 「이미 가장 긴 기간입니다」라고 단정하는 것이 더 나쁜 거짓이다.
 * ★`>=` 다★ 셀렉트 밖의 값이 복원돼 들어오는 회(저장된 옛 `days`)도 상한 이상이면
 * 넓힐 칩이 없다 — 그 회에도 못 지킬 말을 안 한다.
 */
export function tradeDaysAtMax(period?: { days?: number | null; maxDays?: number | null }): boolean {
  const d = period?.days
  const m = period?.maxDays
  if (typeof d !== 'number' || !Number.isFinite(d)) return false
  if (typeof m !== 'number' || !Number.isFinite(m)) return false
  return d >= m
}

/**
 * 매매일지 [구분] 셀렉트에 뜨는 갈래. `''` = 전체.
 *
 * ★첫 갈래가 이 셀렉트의 «이름표» 다★ 앞에 세워 두던 「구분」 글자를 뗐다(위와 같은
 * 조각 · 같은 이유). 이웃 [자산군] 셀렉트가 이미 「자산군 전체」로 쓰던 수다.
 */
export const TRADE_EVENT_FILTERS: { value: string; label: string }[] = [
  { value: '', label: '구분 전체' },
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
]

/**
 * [구분] 셀렉트에 **실제로 세울** 갈래 — 서버가 말해 준 «이 고객의 기록에 있는 것» 만.
 *
 * ★고치기 전에 있던 것(2026-09-30 · 조각 ᵈʳᵛ-ᵗˡᵉᵛᵖʳᵉˢ · 소스·실측으로 셌다 · 추측 0건)★
 * 화면이 위 `TRADE_EVENT_FILTERS` **열네 갈래를 통째로 박아** 세웠다. 그런데 라우트 머리의
 * 실측(2026-09-13 · 백엔드가 실제로 적는 값)은 reject·fail·submit·fill·split·half_sell·
 * exit·entry·dca·cancel 뿐이다 — **예약매매를 안 쓰는 고객**(`cycle_exit`·`dca`·
 * `half_sell`·`split` 0건)과 **부분체결·재시도·복구를 겪은 적 없는 고객**(`partial_fill`·
 * `retry`·`recover`)에게 그 일곱은 고를 때마다 반드시 0건이고, 수동 주문만 내는 고객이면
 * **열 갈래**가 0건이다. 이웃 [자산군]·[🔐 접속] 탭이 §178 로 막아 둔 것과 같은 결함이다.
 *
 * ★`tradeAssetFilters` 와 한 벌이다★ 규칙(차례·`undefined`/`[]` 가르기·고른 값 남기기·
 * 표 밖의 값)이 글자 하나까지 같다. 다른 것은 표와 이름표 함수뿐이다.
 *
 * ★차례는 이 파일이 쥔다★ 서버는 가나다순으로만 준다(백엔드에 구분 표가 없다 — 없는 표를
 * 거기 새로 지으면 두 곳에서 갈린다). 뜨는 차례는 위 `TRADE_EVENT_FILTERS` 표가 정한다 —
 * 서버가 주는 목록은 **있음/없음만** 쓴다.
 *
 * ★«모른다» 를 «없다» 로 읽지 않는다(§178)★ 이 칸을 안 주는 옛 백엔드면 `undefined` 가
 * 와서 열네 갈래를 **종전과 한 글자도 같게** 세운다. 빈 배열(「한 건도 없다」고 말해 준
 * 것)과는 갈라 둔다 — 그때는 [전체] 하나뿐이고, 호출부가 칸 자체를 안 그린다.
 *
 * ★고른 갈래는 반드시 남긴다★ 서버 목록은 기간·종목을 적용한 뒤 센 값이라, 30일에서
 * 「거절」을 고른 뒤 종목검색을 걸면 그 갈래가 목록에서 빠질 수 있다. 그 회에 갈래를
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
  if (present === undefined) return [...TRADE_EVENT_FILTERS]
  const sel = (selected || '').trim()
  const have = new Set<string>()
  for (const e of present) {
    const v = (e || '').trim()
    if (v) have.add(v)
  }
  if (sel) have.add(sel)
  const opts: { value: string; label: string }[] = [TRADE_EVENT_FILTERS[0]]
  const placed = new Set<string>()
  // ① 위 표의 차례 그대로, 있는 것만.
  for (const f of TRADE_EVENT_FILTERS) {
    if (!f.value || !have.has(f.value)) continue
    opts.push(f)
    placed.add(f.value)
  }
  // ② 표에 없는데 기록에는 있는 값은 뒤에 붙인다 — 원문 이름표로.
  for (const v of [...have].filter((v) => !placed.has(v)).sort()) {
    opts.push({ value: v, label: tradeEventLabel(v) })
  }
  return opts
}

// ── 자산군으로 좁히기 ────────────────────────────────────────────────────────
// ★고치기 전에 있던 것(2026-09-28 · 조각 ᵈʳᵛ-ᵗˡˢⁱᵈᵉ²²² · 소스로 셌다 · 추측 0건)★
// 매매 탭의 필터 바는 셋뿐이었다(기간 · 구분 · 종목 검색). 두 기기가 자산군을
// «말하게는» 됐는데(`57352d74c`·`1cb599708`) 그것으로 «좁힐» 칸은 0개였다.
// 반면 **같은 패널의 타임라인 탭**은 자산군 칩 여섯이 이미 서서 서버로 보낸다
// (`timelineListState.TIMELINE_ASSET_FILTERS`). 코인·국내주식·국내선물옵션을 같이
// 돌리는 고객은 「코인 쪽 거절만 모아 보기」를 못 해 30일 수백 줄을 훑어야 했다.
//
// ★새 어휘를 0글자 지었다★ 이름은 PC 가 이미 쓰는 `ASSET_CLASS_NAMES` 그대로다.
// ★칩이 아니라 셀렉트다★ 매매 탭 필터 바에는 이미 컨트롤이 다섯 있어(기간 셋 ·
// 구분 · 검색칸 · [적용] · 해제) 칩 일곱을 더하면 줄이 접힌다 — 이웃의 [구분]
// 셀렉트와 같은 꼴로 세웠다.
// ★거르는 일은 서버가 한다★ 손에 든 1페이지 위에서 걸러 「없습니다」를 그리면
// [더 보기] 뒤가 거짓이 된다 — 이 폴더가 `search` 에서 이미 겪은 갈래다(§178).

/**
 * [자산군] 셀렉트의 갈래 — `전체` + 코드 일곱.
 *
 * ★일곱이다(타임라인의 다섯이 아니다)★ 매매일지에는 `kr_futures`·`kr_options` 도
 * 실려 온다(PC 에서 만든 국내 선물옵션 계좌). 라우트도 일곱을 받는다
 * (`app/api/routes/trade_logs.py:TRADE_LOG_ASSET_CLASSES`).
 */
export const TRADE_ASSET_FILTERS: ReadonlyArray<{ value: string; label: string }> = [
  // ★첫 갈래가 이 셀렉트의 «이름표» 다★ 이웃 [구분] 처럼 앞에 라벨 글자를 세우면
  //  필터 바가 두 줄로 접혀 표에서 보이는 줄이 **8.77 → 7.65** 로 줄었다
  //  (오프스크린 실측 네 배율 100·115·130·145% 전부 · `_measure_tradeassetbar.cjs`).
  //  라벨을 떼고 이 글자로 스스로를 말하게 하니 접힘이 0줄이다(보이는 줄 8.77 그대로).
  //  ★보조기기에는 이름표가 있다★ 셀렉트에 `aria-label` 을 둔다(글자만 없앤 것이다).
  { value: '', label: '자산군 전체' },
  ...(Object.entries(ASSET_CLASS_NAMES) as [string, string][]).map(([value, label]) => ({ value, label })),
]

/**
 * [자산군] 셀렉트에 **실제로 세울** 갈래 — 서버가 말해 준 «이 고객의 기록에 있는 것» 만.
 *
 * ★고치기 전에 있던 것(2026-09-30 · 조각 ᵈʳᵛ-ᵗˡᵃᶜᵖʳᵉˢ · 소스로 셌다 · 추측 0건)★
 * 화면이 위 `TRADE_ASSET_FILTERS` **일곱 갈래를 통째로 박아** 세웠다. 그런데 자산군은
 * 고객이 «어떤 계좌를 붙였는지» 로 정해진다 — 코인만 돌리는 고객의 매매일지에는
 * `crypto`(·`spot`) 밖에 안 쌓이므로 나머지 **여섯은 고를 때마다 반드시 0건**이다.
 * 이웃 [🔐 접속] 탭이 `accessDeviceFilters`·`accessEventFilters` 로 §178 로 막아 둔 것과
 * **같은 결함**이 이 탭에 남아 있었다.
 *
 * ★차례는 이 파일이 쥔다★ 서버도 `TRADE_LOG_ASSET_CLASSES` 차례로 주지만, 뜨는 차례는
 * 위 `TRADE_ASSET_FILTERS` 표가 정한다 — 이름표와 차례가 한 자리에 있어야 갈리지 않는다.
 * 서버가 주는 목록은 **있음/없음만** 쓴다.
 *
 * ★«모른다» 를 «없다» 로 읽지 않는다(§178)★ 이 칸을 안 주는 옛 백엔드면 `undefined` 가
 * 와서 일곱 갈래를 **종전과 한 글자도 같게** 세운다. 빈 배열(「한 건도 없다」고 말해 준
 * 것)과는 갈라 둔다 — 그때는 [전체] 하나뿐이고, 호출부가 칸 자체를 안 그린다.
 *
 * ★고른 갈래는 반드시 남긴다★ 서버 목록은 기간·종목을 적용한 뒤 센 값이라, 30일에서
 * 「코인 현물」을 고른 뒤 종목검색을 걸면 그 갈래가 목록에서 빠질 수 있다. 그 회에
 * 갈래를 지우면 무엇으로 좁혀져 있는지도, [전체] 로 되돌아갈 길도 사라진다
 * (PC [기기] 셀렉트가 정확히 그 구멍이었다 — `accessFilterVisible` 주석).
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
  if (present === undefined) return [...TRADE_ASSET_FILTERS]
  const sel = (selected || '').trim()
  const have = new Set<string>()
  for (const a of present) {
    const v = (a || '').trim()
    if (v) have.add(v)
  }
  if (sel) have.add(sel)
  const opts: { value: string; label: string }[] = [TRADE_ASSET_FILTERS[0]]
  const placed = new Set<string>()
  // ① 위 표의 차례 그대로, 있는 것만.
  for (const f of TRADE_ASSET_FILTERS) {
    if (!f.value || !have.has(f.value)) continue
    opts.push(f)
    placed.add(f.value)
  }
  // ② 표에 없는데 기록에는 있는 값(대문자 옛 행 등)은 뒤에 붙인다 — 원문 이름표로.
  for (const v of [...have].filter((v) => !placed.has(v)).sort()) {
    opts.push({ value: v, label: assetClassLabelOrNull(v) || v })
  }
  return opts
}

/**
 * 서버에 실어 보낼 `asset_class` — `전체`와 표 밖의 값은 **안 보낸다**(`undefined`).
 *
 * ★라우트가 pattern 으로 막는다★ 표 밖의 값을 보내면 422 가 떨어지고 표가 빈다 —
 * 그 회는 「기록이 없습니다」가 아니라 **조회 실패**인데 고객은 0건으로 읽는다.
 * 여기서 먼저 걸러 그 길을 막는다(폰 타임라인 `timelineAssetParam` 과 같은 잣대).
 */
export function tradeAssetParam(id?: string | null): string | undefined {
  const v = (id ?? '').trim()
  if (!v || v === 'all') return undefined
  return assetClassLabelOrNull(v) ? v.toLowerCase() : undefined
}

/**
 * 그 줄이 «왜» 그렇게 됐는지 — 서버가 남긴 사유 한 줄.
 *
 * 서버는 `message` 에 원문 사유(잔고부족·권한없음·타임아웃 등)를 이미 담아 보내는데
 * (`GET /api/trade-logs` → `message`), 표가 그 칸을 **한 번도 안 그렸다**. 고객은
 * 「거절」만 보고 왜 거절인지 몰라 같은 주문을 또 냈다.
 *
 * ★§178★ 사유가 없으면 지어내지 않고 빈 문자열을 돌려준다(호출부가 `-` 를 적는다).
 * `status` 는 FAILED/SUCCESS 같은 내부 값이라 사유 대신 쓰지 않는다.
 */
export function tradeLogReason(it: { message?: string | null }): string {
  return (it.message || '').trim()
}

/**
 * 매매일지가 «0건» 일 때 화면이 할 말 — 검색어 때문인지 아닌지를 가른다.
 *
 * 왜 필요한가(2026-09-14 실측, 수정 전 `MyLogsPanel.tsx` `TradeLogsTab`):
 * 빈 상태 문구가 「선택한 기간·조건에 … 0건입니다」 **한 벌**이라, 「삼성전자」를
 * 치다 오타 한 글자로 0건이 돼도, 기간이 짧아 0건이어도 **같은 문장**이 나왔다.
 * 고객은 무엇을 바꿔야 기록을 볼 수 있는지 알 수 없었다(§178 — 0건의 «이유» 를
 * 말하지 않으면 고객은 '내 전략이 안 돌았다' 로 읽는다).
 *
 * 폰(`alpha-mobile/app/trade-logs.tsx`)은 이미 검색어를 되읊어 준다 — 그 문장과
 * 같은 뜻으로 맞춘다. 서버 조회 «성공» 을 먼저 말하는 PC 쪽 어투는 지킨다.
 *
 * ★2026-09-28 — 자산군으로도 좁힐 수 있게 됐다(조각 ᵈʳᵛ-ᵗˡˢⁱᵈᵉ²²²)★ 그래서
 * 0건의 «이유» 가 하나 더 늘었다. 「코인 현물」만 골라 둔 것을 잊고 0건을 보면
 * 고객은 다시 '내 전략이 안 돌았다' 로 읽는다 — 걸어 둔 자산군을 되읊는다.
 *
 * ★2026-09-28 — 「기간을 넓혀 보세요」가 못 지킬 말이 되는 회가 있다(조각 ᵈʳᵛ-ᵗˡᵈᵃʸˢ¹ ⓕ)★
 * 기간 셀렉트의 가장 긴 갈래는 `최근 90일` 이다(`TRADE_DAYS_OPTIONS` 의 최댓값).
 * 거기 서서 0건을 본 고객에게 「기간을 넓혀 보세요」라고 적으면, **넓힐 칩이 한 개도
 * 없는 일**을 시키는 것이다 — 고객은 넓힐 곳을 찾다 못 찾고 화면을 고장으로 읽는다.
 * 그래서 `period` 를 받아, 이미 가장 긴 기간이면 그 말을 **적지 않고** 대신 그 사실을
 * 적는다(§178 — 지킬 수 있는 것만 시킨다).
 *
 * @param search 실제 적용된(서버로 나간) 검색어. 빈 문자열이면 검색 안 건 상태.
 * @param assetClass 실제 적용된(서버로 나간) 자산군 코드. 빈 문자열이면 전체.
 * @param period 실제 적용된 `days` 와 셀렉트가 주는 최댓값. **안 주면 종전과 똑같이
 *   동작한다**(모르는 것을 «가장 긴 기간이다» 로 단정하지 않는다).
 */
export function tradeLogsEmptyState(
  search: string,
  assetClass?: string | null,
  period?: { days?: number | null; maxDays?: number | null },
): { text: string; hint: string } {
  const q = (search || '').trim()
  // ★모르는 코드를 이름인 척 적지 않는다(§178)★ 표 밖의 값이면 되읊지 않는다
  //  (`tradeAssetParam` 이 그 값을 서버로 보내지도 않으므로 좁혀지지도 않았다).
  const ac = assetClassLabelOrNull(assetClass ?? '')
  const acWhere = ac ? `「${ac}」 · 선택한 기간·구분` : '선택한 기간·구분'
  // ★「넓혀 보세요」를 적어도 되는 회인가★ 둘 중 하나라도 수가 아니면 **모르는 것**이라
  //  종전 문장을 그대로 둔다(없는 상한을 지어내 「이미 가장 길다」고 적지 않는다).
  const atMax = tradeDaysAtMax(period)
  // 이미 가장 긴 기간이라는 사실은 **한 회에 한 번만** 적는다(검색어 + 자산군이 같이
  // 걸린 회에 같은 문장이 두 번 서지 않게).
  const maxNote = atMax ? ` 기간은 이미 가장 긴 「${tradeDaysLabel(period!.maxDays as number)}」입니다.` : ''
  const acTail = ac
    ? (atMax
      ? ' 자산군을 「자산군 전체」로 되돌려 보세요.'
      : ' 자산군을 「자산군 전체」로 되돌리거나 기간을 넓혀 보세요.')
    : ''
  if (q) {
    const qTail = atMax ? '검색어를 지워 보세요.' : '검색어를 지우거나 기간을 넓혀 보세요.'
    return {
      text: `「${q}」 에 해당하는 기록이 없습니다`,
      hint: `서버 조회에 성공했고, 「${q}」 로 좁힌 결과가 ${acWhere} 안에 0건입니다. ${qTail}${acTail}${maxNote}`,
    }
  }
  if (ac) {
    return {
      text: `「${ac}」 기록이 없습니다`,
      hint: `서버 조회에 성공했고, 자산군을 「${ac}」 로 좁힌 결과가 선택한 기간·구분 안에 0건입니다.${acTail}${maxNote}`,
    }
  }
  return {
    text: '매매 로그가 없습니다',
    hint: '서버 조회에 성공했고, 선택한 기간·조건에 시스템 트레이딩 기록이 0건입니다. 예약/전략 매매가 체결되면 여기에 기록됩니다.',
  }
}

/**
 * 부분체결 줄의 **실제로 체결된 수량** 한 조각.
 *
 * ★왜 필요했나(2026-09-24 · 소스로 셌다 · 추측 0건)★ PC 표의 칸은
 * `시각·구분·종목·계좌·방향·수량·가격·체결가·주문번호·사유` 열이고 **체결수량 칸이
 * 0곳**이다. `수량` 은 «주문» 수량이라, 100주 중 30주만 체결된 줄도 「수량 100」으로
 * 선다. 고객은 그 줄만 보고 100주가 다 나간 줄 안다 — 나머지 70주가 아직 걸려 있는지
 * 취소됐는지 판단할 근거가 화면에 없었다.
 * 폰은 이미 적는다(`alpha-mobile/src/lib/tradeLogView.tradeLogQtyPriceLine` —
 * 「체결수량 30」). 잣대도 그쪽과 같다 — **주문 수량과 다를 때만** 적는다.
 *
 * ★§178★ 서버가 안 준 값(`null`)을 `0` 으로 바꾸지 않는다. 잴 수 없으면 빈 문자열을
 * 돌려주고, 호출부는 그 줄을 통째로 안 그린다(없는 것을 「0 주 체결」로 말하지 않는다).
 */
export function tradeLogPartialFilledText(it: {
  qty?: number | null
  filled_qty?: number | null
}): string {
  const fq = it?.filled_qty
  if (typeof fq !== 'number' || !Number.isFinite(fq) || fq <= 0) return ''
  const q = it?.qty
  const ordered = typeof q === 'number' && Number.isFinite(q) ? q : null
  if (ordered !== null && ordered === fq) return ''   // 전량 체결 — `수량` 칸이 이미 그 값이다
  return `체결 ${fq.toLocaleString('ko-KR')}`
}

// ── [더 보기] 합치기 — 같은 체결을 두 번 그리지 않는다 (2026-09-14, 조각 ㋐-2ᵃ⁵ᵃ′ᵃ¹ᵇ²ᵃ³ᵃ³ᵃ²ᵃ²ᵃ¹ᵃ¹) ──
//
// ★왜 필요했나(실측)★ `MyLogsPanel.tsx` 의 매매 탭은 다음 페이지를
// `[...s.items, ...resp.items]` 로 **그냥 이었다**. 이 라우트도 `offset` 페이징이고
// (`fetchMyTradeLogs`) 전략이 도는 동안 새 체결이 목록 **머리에** 붙으므로, 한 줄이
// 끼어들면 2페이지가 1페이지의 마지막 줄을 다시 준다. 그대로 이으면 같은 체결이 두 줄이
// 되고, 행 `key` 가 `it.id` 라 React 가 「같은 key 두 개」 경고까지 낸다.
// 고객 쪽에서는 「거절 2건」과 「같은 거절이 두 번 그려진 것」이 다른 말이다(§178).
//
// ★접속 탭과 열쇠가 다르다★ 저쪽은 `_serialize_self` 가 `id` 를 안 줘서 네 칸을 이어
// 붙였지만(`accessLogView.accessLogKey`), 매매 로그는 줄마다 `id` 가 온다
// (`TradeLogItem.id`) — 열쇠 한 칸이면 된다. 그래서 그 한 벌을 그대로 못 쓴다.
// ★폰과 같은 규칙이다★ `alpha-mobile/src/lib/tradeLogView.ts` 의 `appendTradeLogs` 와
// 값·판정이 같아야 한다 — 두 앱은 소스를 공유하지 않는 별개 패키지다.

/** 합치는 데 필요한 최소한의 모양. 화면의 `TradeLogItem` 이 이걸 만족한다. */
export interface HasTradeLogId {
  id: number
}

/**
 * 읽던 목록 뒤에 다음 페이지를 잇되 **이미 손에 든 줄은 빼고** 잇는다.
 *
 * 먼저 받은 것을 남긴다 — 매매 기록은 사후에 바뀌지 않는 감사 기록이라 나중 것이
 * 이길 이유가 없다. 순서는 서버가 준 차례 그대로 둔다(`created_at desc, id desc`).
 */
export function appendTradeLogs<T extends HasTradeLogId>(prev: T[], incoming: T[]): T[] {
  if (prev.length === 0) return [...incoming]
  if (incoming.length === 0) return [...prev]
  const seen = new Set(prev.map((r) => r.id))
  return [...prev, ...incoming.filter((r) => !seen.has(r.id))]
}

// ── 그 줄이 «어느 계좌» 것인가 (2026-09-20, 조각 ᵈʳᵛ-a⁹) ─────────────────────
//
// ★왜 필요했나(실측 · 소스로 셌다)★ 서버는 `broker`·`account_no` 를 이미 보내고
// (`app/api/routes/trade_logs.py:_serialize` — `account_no` 는 저장 시점에 이미
// 마스킹된 값이다), PC 의 `TradeLogItem` 타입에도 그 두 칸이 **이미 있다**
// (`api/backend.ts:3316`·`:3317`). 그런데 매매 로그 표는 그 둘을 **한 건도 안 그렸다**
// (`MyLogsPanel.tsx` 에 `broker`·`account_no` 0건). 표가 계좌에 대해 말하던 것은
// 「모의」 배지 하나뿐이라, **실계좌를 둘 이상 붙인 고객**(키움 + 한국투자 같은
// 구성)은 거절된 줄이 어느 계좌 것인지 알 수 없었다 — 국내 계좌의 거절을 코인
// 계좌 문제로 오해하고 엉뚱한 계좌를 껐다 켜던 자리다.
//
// ★폰은 이 자리를 2026-09-14 에 이미 메웠다★(`alpha-mobile/src/lib/tradeLogView.ts`
// `tradeLogAccountLine`). PC 만 안 고쳐져 있었다.
// ★문구도 표도 폰에서 옮겨 오지 않는다★ 증권사 이름은 PC 가 이미 가진 한 벌
// (`brokerBrand.brokerLabel`)을 쓴다 — 계좌 배지 hover 가 쓰는 그 이름이다.
// 폰의 `brokerLabel.ts` 를 옮겨 왔다면 PC 에 없던 두 번째 표가 생겼을 것이다.
// ★계좌번호는 다시 가공하지 않는다★ 서버가 마스킹한 값을 그대로 적는다.
// ★§178★ 서버가 안 준 칸은 지어내지 않는다 — 둘 다 없으면 빈 문자열이고,
// 그때 표는 '-' 를 그린다(없는 계좌 이름을 대신 말해 주지 않는다).

/** 매매 로그 한 줄의 계좌 표기 — `증권사 · 계좌번호`. 둘 다 없으면 빈 문자열. */
export function tradeLogAccountLine(it: {
  broker?: string | null
  account_no?: string | null
}): string {
  const broker = brokerLabel(typeof it.broker === 'string' ? it.broker.trim() : '')
  const accountNo = typeof it.account_no === 'string' ? it.account_no.trim() : ''
  return [broker, accountNo].filter((v) => v.length > 0).join(' · ')
}
