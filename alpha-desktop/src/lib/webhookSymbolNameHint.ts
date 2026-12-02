/**
 * webhookSymbolNameHint — PC 「새 웹훅 만들기」 ‹종목명 (표시용, 선택)› 칸의 **예시 글자**.
 *
 * ★고객이 읽던 것(2026-10-02 · 소스로 셌다 · 추측 0건)★
 *   `WebhookPanel.tsx:395` 의 placeholder 는 자산군을 **0번** 보는 상수였다 ::
 *     `placeholder="예: 삼성전자"`
 *   즉 일곱 자산군 전부가 ★국내주식 종목명★ 을 예시로 받았다.
 *
 * ★한 줄 안에서 서로 어긋났다★ 바로 왼쪽 ‹종목 코드› 칸은 이제 자산군마다 갈린다
 *   (`webhookSymbolHint` — `us_stock` 이면 「예: AAPL」). 그래서 해외주식 계좌를 고른
 *   고객은 ★「예: AAPL」 바로 옆에서 「예: 삼성전자」★ 를 읽었다. 같은 한 줄이
 *   종목 하나를 가리키는 두 칸인데 예시가 서로 다른 나라 것이었다.
 *
 * ★이 칸은 주문을 못 바꾼다 — 그래도 고객 눈에 남는다★
 *   `symbol_name` 은 **표시용**이고(`:172`) 선택칸이라, 틀리게 적어도 주문 판정은
 *   0줄 바뀐다(수량·가격·종목은 `symbol` 이 정한다). 다만 ★사라지지 않는다★ ::
 *   백엔드 화이트리스트에 들어 있어(`marketplace.py:113` `STRATEGY_SETTING_FIELDS`)
 *   발화 때 ScheduledStrategy 로 그대로 넘어가고, PC 는 그 값을 **코드보다 앞세워**
 *   읽는다 — 체결 토스트 `symbol_name || symbol`(`FillToast.tsx:154`) ·
 *   예약매매 목록 `symbolLabel`(`ScheduledStrategyPanel.tsx:858`) ·
 *   「내 기록」(`MyLogsPanel.tsx:583`) · 포트폴리오(`PortfolioPanel.tsx:316`) ·
 *   ★이 패널의 웹훅 목록 자신★(`:764` `cfg.symbol_name || cfg.symbol`).
 *   즉 예시를 믿고 적은 고객은 ★AAPL 체결을 「삼성전자」라고 부르는 토스트★ 를 받았다.
 *
 * ★새 이름을 지어내지 않았다 — 글자 전부 저장소가 이미 쓰는 말이다★
 *   · `stock` 「예: 삼성전자」 — ★종전 글자 그대로★ (국내주식 고객 화면은 불변).
 *   · `us_stock` 「예: Apple」 — `api/backend.ts:4454` 모의투자 검색창이
 *     「티커 또는 회사명으로 검색 (예: AAPL, Apple)」 로 ★AAPL 과 짝지어★ 적어 둔 이름.
 *     왼쪽 칸 예시가 바로 그 `AAPL` 이다.
 *   · `crypto`·`spot`·`futures` 「예: 비트코인」 — `api/coinmarket.ts:166` 응답 예시가
 *     `{ symbol:'BTC', name:'비트코인', market:'KRW-BTC' }` 로 ★BTC 의 이름★ 을
 *     못박아 두었다(`StockInfoBar.tsx:22` 도 `'삼성전자' | '비트코인'`). 왼쪽 칸
 *     예시가 셋 다 BTC 다(`KRW-BTC 또는 BTC` · `BTC/USDT`).
 *   · `kr_futures` 「예: KOSPI200 선물」 · `kr_options` 「예: KOSPI200 옵션」 —
 *     `lib/brokerCatalog.ts:127` 이 이 두 자산군을 「국내 선물·옵션 (KOSPI200 등)」
 *     이라 적고 `DerivativesOrderPanel.tsx:243` 도 「국내 · KOSPI200 등」 이다.
 *     ★콜/풋·행사가·만기를 지어내지 않았다★ 그것은 종목코드가 품고 있고
 *     (`derivativesOrderTarget.ts:99`) 저장소에 `201S3320` 의 이름은 0건이다.
 *
 * ★판정·전송값 0줄★ placeholder 글자 하나다. 고객이 타자한 `symbol_name` ·
 *   `validate()`(이 칸은 검사 자체가 없다 — 선택칸) · 서버로 가는 본문 0줄.
 */
import type { AssetClass } from '../types'

/**
 * 자산군별 ‹종목명› 예시. ★전 자산군을 적는다★ — 기본값 하나로 떨어지면
 * 새 자산군이 늘 때 또 국내주식 종목명을 받는다.
 */
export const WEBHOOK_SYMBOL_NAME_HINT: Record<AssetClass, string> = {
  stock: '예: 삼성전자',
  crypto: '예: 비트코인',
  us_stock: '예: Apple',
  spot: '예: 비트코인',
  futures: '예: 비트코인',
  kr_futures: '예: KOSPI200 선물',
  kr_options: '예: KOSPI200 옵션',
}

/**
 * ‹종목명 (표시용, 선택)› 칸에 적을 예시.
 *
 * ★모르는 자산군은 종전 그대로다(§178)★ 자산군을 못 읽은 회(`null`·빈 값·새 값)에
 * 해외 회사명이라고 단정하지 않고 종전 글자(`예: 삼성전자`)를 그대로 돌려준다 —
 * `WebhookPanel` 자신이 `activeAssetClassOf(inst) ?? 'stock'` 로 국내주식을 기본값에
 * 두는 그 판정과 같은 쪽이고, 형제 한 벌(`webhookSymbolHint`)의 기본값과도 같은 쪽이다.
 */
export function webhookSymbolNameHint(assetClass?: string | null): string {
  const ac = (assetClass || '').toLowerCase()
  return WEBHOOK_SYMBOL_NAME_HINT[ac as AssetClass] ?? WEBHOOK_SYMBOL_NAME_HINT.stock
}
