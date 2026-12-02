/**
 * scheduledSymbolHint — 폰 「예약 매매 등록」 ‹종목 *› 칸의 **예시 글자**.
 *
 * ★고객이 읽던 것(2026-10-02 · 폰 소스로 셌다 · 추측 0건)★
 *   `app/scheduled-new.tsx` 종목칸 placeholder 는 자산군을 넷만 보고 **나머지
 *   전부를 기본값 하나로** 떨어뜨렸다 ::
 *     stock → `예: 005930 (삼성전자)` · us_stock → `예: AAPL (Apple)` ·
 *     crypto → `예: KRW-BTC (비트코인)` · spot → `예: BTC/USDT` ·
 *     ★그 밖 전부★ → `예: BTC/USDT (Perpetual)`
 *   백엔드가 돌려주는 자산군은 **일곱**이고(`adapters/unified_registry.py`
 *   `DERIVATIVES_ASSET_CLASSES` · 폰 `assetClassLabel.ts` 의 표가 같은 일곱이다)
 *   그중 ★국내 선물(`kr_futures`)·국내 옵션(`kr_options`)★ 이 그 기본값에 걸렸다 —
 *   KRX 파생 계좌를 고른 고객이 종목칸에서 읽은 유일한 예시가
 *   ★코인 무기한 선물 심볼★ 이다.
 *
 * ★그 두 계좌는 폰 목록에 실제로 뜬다★ 폰이 만들지는 못해도 PC 에서 만든 계좌가
 *   같은 `GET /api/instances` 로 내려오고 이 폼이 그대로 고르게 한다
 *   (`assetClassLabel.ts:26`·`marketplaceSizePrefill.ts` 가 같은 사실을 적어 뒀다).
 *   폼의 `assetClass` 상수는 다섯 값 union 으로 캐스팅돼 있어 그 두 값을 표현조차
 *   하지 못한다 — 그래서 ternary 사슬의 마지막 갈래로 조용히 떨어졌다.
 *
 * ★틀린 코드는 조용히 실패한다★ 종목은 필수칸이고(`validate()` — 비면
 *   「종목을 입력하세요.」) 등록은 그대로 된다. `kr_futures` 계좌에 `BTC/USDT` 를
 *   적어 등록하면 엔진이 그 심볼의 시세를 영영 못 받아 **조건이 한 번도 걸리지
 *   않는다.** 고객은 전략이나 조건을 의심한다 — 사유가 엉뚱한 데로 옮겨 간다(§178).
 *   (국내 파생은 주문 전송이 막혀 있지만 등록·조건 감시·기록은 실제로 도는 일이다 —
 *    `scheduledFormLiveOrderBlockedNotice` 가 그 사실만 따로 적는다.)
 *
 * ★새 예시를 지어내지 않았다(§178)★
 *   · 다섯 자산군은 ★종전 글자 그대로★ — 그 고객들 화면은 한 글자도 안 바뀐다.
 *   · `kr_futures` 「예: 101S3000」 · `kr_options` 「예: 201S3320」 —
 *     ★PC 가 이미 쓰는 글자 그대로★ 옮겼다
 *     (`alpha-desktop/src/lib/webhookSymbolHint.ts WEBHOOK_SYMBOL_HINT`). 그 출처는
 *     `alpha-backend/app/adapters/kis_derivatives_broker.py` 가 제 입으로 적어 둔
 *     「예: 선물 101S3000, 옵션 201S3320 등 9자리 계열」 이다.
 *   · ★괄호 종목명을 붙이지 않았다★ 폰의 앞 세 갈래는 `(삼성전자)`처럼 이름을
 *     달지만 KRX 파생 단축코드의 종목명은 월물마다 바뀌어 저장소에 근거가 0건이다 —
 *     지어내면 없는 종목을 가리키게 된다(`spot` 갈래도 이미 괄호가 없다).
 */

/** 자산군 → ‹종목› 칸 예시. ★일곱 전부 적는다★ 기본값 하나로 떨어지면 자산군이
 *  늘 때 또 엉뚱한 시장의 심볼을 받는다. */
export const SCHEDULED_SYMBOL_HINT: Record<string, string> = {
  stock: '예: 005930 (삼성전자)',
  us_stock: '예: AAPL (Apple)',
  crypto: '예: KRW-BTC (비트코인)',
  spot: '예: BTC/USDT',
  futures: '예: BTC/USDT (Perpetual)',
  kr_futures: '예: 101S3000',
  kr_options: '예: 201S3320',
};

/**
 * ‹종목 *› 칸에 적을 예시.
 *
 * ★모르는 자산군은 국내주식이다(§178)★ 자산군을 못 읽은 회(`null`·빈 값·새 값)에
 * 코인 무기한이라고 단정하지 않는다 — 폼 자신이 `selected?.asset_class ?? 'stock'`
 * 로 국내주식을 기본값에 두고 있고, PC `webhookSymbolHint` 도 같은 쪽이다.
 */
export function scheduledSymbolHint(assetClass?: string | null): string {
  const ac = (assetClass || '').toLowerCase();
  return SCHEDULED_SYMBOL_HINT[ac] ?? SCHEDULED_SYMBOL_HINT.stock;
}
