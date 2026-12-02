// PC 전략매매 등록 폼 — 조건검색식 진입을 **이 자산군에서 쓸 수 있는가** (2026-08-27)
//
// ★PC 는 막지 않았다★ 진입신호 드롭다운의 '조건검색식 (핀큐AI)' 는 어떤 인스턴스에서도
// 고를 수 있었다. 국내선물·국내옵션·글로벌 현물/선물 인스턴스에서 고르면 조건식 목록도
// 뜨고, [지금 이 종목으로 확인] 도 눌리고, 다 채운 뒤 [등록] 을 눌러야 비로소 서버가
// 400 을 낸다 — 고객은 폼을 전부 채운 다음에야 "여기서는 안 된다" 를 듣는다.
// 폰은 이미 등록 전에 같은 말을 한다(`alpha-mobile/src/lib/finqConditionEntry.ts`,
// `0ebdb215`) — 한 벌이 갈라져 있었다.
//
// ★서버 가드와 같은 잣대다★ `_finq_condition_guard`
// (`app/api/routes/scheduled_strategy.py:717`)는 `_FINQ_CONDITION_ASSET_CLASSES`
// (`:714` = `stock`·`us_stock`·`crypto`) 가 아니면 400 을 낸다. 여기서 갈라지면
// 화면이 서버보다 헐거워지거나(누른 뒤 400) 빡빡해진다(되는 걸 막는다).
//
// ★왜 그 세 자산군뿐인가★ 엔진 `_s9_symbol_candles` 가 나머지 자산군의 일봉을 못 받는다.
// 그대로 등록되면 `_finq_condition_met` 이 매번 `if not candles: return False` 로
// 진입을 보류하고, 화면에는 '감시중' 만 뜬 채 **영원히 매수되지 않는다**(§178: 조용한
// 무동작 금지). 그래서 '되긴 하는데 안 될 수도 있다' 가 아니라 **막아야 하는** 조합이다.
//
// ★문구는 폰·서버와 같은 말을 쓴다★ 같은 제품을 두 기기로 쓰는 고객이 다른 말을
// 읽으면 안 된다. 한쪽을 고치면 다른 쪽도 같이 고친다.

/** 조건검색식 진입을 **실제로 평가할 수 있는** 자산군. 서버 `_FINQ_CONDITION_ASSET_CLASSES`. */
export const FINQ_CONDITION_ASSET_CLASSES = ['stock', 'us_stock', 'crypto'] as const

/** 자산군 라벨 — PC 대시보드(`UnifiedDashboard`)·폰과 같은 말. */
const ASSET_CLASS_LABEL: Record<string, string> = {
  stock: '국내주식',
  us_stock: '해외주식',
  crypto: '코인',
  spot: '글로벌 현물',
  futures: '글로벌 선물',
  kr_futures: '국내 선물',
  kr_options: '국내 옵션',
}

/** 이 자산군에서 조건검색식 진입을 고를 수 있는가. */
export function finqConditionEntryAvailable(assetClass: string): boolean {
  return (FINQ_CONDITION_ASSET_CLASSES as readonly string[]).includes(assetClass)
}

/**
 * 이 자산군이라 조건검색식 진입을 쓸 수 없는 사유. 쓸 수 있으면 `null`.
 *
 * ★서버가 낼 400 을 **누르기 전에** 같은 말로 낸다★ 폰 `finqConditionEntryBlockNote`
 * 의 자산군 갈래와 같은 문장이다.
 */
export function finqConditionAssetBlockNote(assetClass: string): string | null {
  if (finqConditionEntryAvailable(assetClass)) return null
  const label = ASSET_CLASS_LABEL[assetClass] ?? assetClass
  return (
    `조건검색식 진입은 ${label} 자산군에서는 아직 지원하지 않습니다 ` +
    '(국내주식·해외주식·코인만 가능). 그대로 등록하면 시세를 못 받아 조건이 ' +
    '영원히 발동하지 않습니다 — 다른 진입 조건을 고르거나 인스턴스를 바꿔 주세요.'
  )
}

/**
 * 진입신호 드롭다운에 적을 '조건검색식' 항목 이름.
 *
 * ★고르지 못하게 하되 **왜** 인지 그 자리에서 말한다★ 항목을 통째로 감추면(폰이 그렇게
 * 한다) PC 고객은 '조건검색식 진입이 없는 제품' 으로 읽는다 — 다른 인스턴스에서는
 * 보이던 것이 사라지니 더 헷갈린다. 옆에 있는 '영웅문 조건식 (키움) — 연동 준비중' 과
 * 같은 방식으로, 비활성 항목에 사유를 붙인다.
 */
export function finqConditionEntryOptionLabel(assetClass: string): string {
  const base = '조건검색식 (핀큐AI)'
  return finqConditionEntryAvailable(assetClass)
    ? base
    : `${base} — 국내주식·해외주식·코인만`
}

/**
 * 과거 성과 미리보기(백테스트)를 막아야 하는 사유. 쓸 수 있는 자산군이면 `null`.
 *
 * ★등록은 막았는데 미리보기는 그대로 갔다★ `StrategyForm.buildBacktestRequest` 는
 * `entrySource==='finq_condition'` 이면 자산군을 **한 번도 보지 않고**
 * `rule.type:'condition'` 으로 만들어 `/api/backtest/simulate` 로 보낸다.
 * 실측(2026-08-28 코드 경로):
 *  - `국내 선물`·`국내 옵션` → `backtestAssetClass` 가 `futures` 로 접고
 *    `_fetch_futures` 가 **바이낸스**에 그 코드를 묻는다 → 실패 → `candles=[]` →
 *    `status:'insufficient_data'` → 모달은 '데이터 부족' 이라고만 한다.
 *    고객은 **종목 데이터가 모자란 것**으로 읽는다 — 애초에 등록도 안 되는 조합인데.
 *  - `글로벌 선물`(바이낸스 심볼)·`글로벌 현물` 은 캔들이 **실제로 온다** →
 *    `status:'ok'` → 승률·수익률·거래내역이 **정상적으로 찍힌다**. 서버
 *    `_finq_condition_guard` 가 400 으로 거절할 조합의 성과표를 보여 주는 것이다.
 *    §178 위반 — 제품이 만들어 주지 않을 전략의 숫자를 보여 주면 안 된다.
 *
 * 그래서 미리보기도 **등록과 같은 잣대**로 막는다. 같은 사유를 앞세우되, 다음에
 * 무엇을 할지는 미리보기에 맞게 적는다.
 */
export function finqConditionPreviewBlockNote(assetClass: string): string | null {
  if (finqConditionEntryAvailable(assetClass)) return null
  const label = ASSET_CLASS_LABEL[assetClass] ?? assetClass
  return (
    `조건검색식 진입은 ${label} 자산군에서는 아직 지원하지 않습니다 ` +
    '(국내주식·해외주식·코인만 가능). 등록할 수 없는 조합이라 과거 성과도 내지 않습니다 — ' +
    '진입 조건이나 인스턴스를 바꾼 뒤 다시 눌러 주세요.'
  )
}
