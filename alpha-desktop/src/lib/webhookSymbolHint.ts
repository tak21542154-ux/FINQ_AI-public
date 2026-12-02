/**
 * webhookSymbolHint — PC 「새 웹훅 만들기」 ‹종목 코드 *› 칸의 **예시 글자**.
 *
 * ★고객이 읽던 것(2026-10-02 · 소스로 셌다 · 추측 0건)★
 *   `WebhookPanel.tsx:388` 의 placeholder 는 갈래가 **둘뿐**이었다 ::
 *     `assetClass === 'crypto' ? '예: KRW-BTC 또는 BTC' : '예: 005930'`
 *   즉 `crypto` 가 아닌 **여섯 자산군 전부**가 ★국내주식 6자리 코드★ 를 예시로
 *   받았다 — 해외주식·글로벌 현물·글로벌 선물·국내 선물·국내 옵션 계좌를 고른
 *   고객이 그 칸에서 읽은 유일한 예시가 `005930` 이다.
 *
 * ★독자는 웹훅을 만드는 고객 **전원**이다★ 종목 코드는 필수칸이고
 *   (`validate()`:140 — 비면 「종목 코드를 입력하세요.」) 조건부로 숨지 않는다.
 *   바로 위 라벨이 자산군을 괄호로 적어 주는데(`종목 코드 * (해외주식)`) 그 밑의
 *   예시는 국내주식이었다 — ★한 줄 안에서 서로 어긋났다★.
 *
 * ★틀린 코드는 조용히 실패한다★ `us_stock` 계좌에 `005930` 을 적어 웹훅을 만들면
 *   등록은 되고 **발화 때 비로소** 종목을 못 찾는다. 고객은 트레이딩뷰 얼럿을
 *   의심한다 — 사유가 엉뚱한 데로 옮겨 간다(§178).
 *
 * ★새 예시를 지어내지 않았다 — 여섯 글자 전부 저장소가 이미 쓰는 말이다★
 *   · `us_stock` 「예: AAPL」 — `lib/backtestRun.ts:608` 「해외 종목은 티커로 적어
 *     주세요 (예: AAPL).」 · `api/backend.ts:4454` 모의투자 검색창도 같은 티커다.
 *   · `spot`·`futures` 「예: BTC/USDT」 — 형제 경로인 PC 예약매매 등록 폼의
 *     종목칸 placeholder **그대로**다(`ScheduledStrategyPanel.tsx:1054`).
 *   · `kr_futures` 「예: 101S3000」 · `kr_options` 「예: 201S3320」 —
 *     `alpha-backend/app/adapters/kis_derivatives_broker.py:58` 이 제 입으로
 *     「예: 선물 101S3000, 옵션 201S3320 등 9자리 계열」 이라고 적어 두었고
 *     `backtest_engine.py:63` 의 KRX 파생 단축코드 정규식(`^\d{3}[A-Z]\d{4}$`)에
 *     둘 다 맞는다.
 *   · `stock`·`crypto` 는 ★종전 글자 그대로★ — 이 두 자산군 고객의 화면은 한 글자도
 *     바뀌지 않는다.
 *
 * ★판정·전송값 0줄★ 이것은 placeholder 글자 하나이고, 고객이 실제로 타자한
 *   `symbol` 값·`validate()` 의 빈칸 판정·서버로 가는 본문은 한 글자도 바뀌지 않는다.
 */
import type { AssetClass } from '../types'

/**
 * 자산군별 ‹종목 코드› 예시. ★전 자산군을 적는다★ — 종전처럼 기본값 하나로
 * 떨어지면 새 자산군이 늘 때 또 국내주식 코드를 받는다.
 */
export const WEBHOOK_SYMBOL_HINT: Record<AssetClass, string> = {
  stock: '예: 005930',
  crypto: '예: KRW-BTC 또는 BTC',
  us_stock: '예: AAPL',
  spot: '예: BTC/USDT',
  futures: '예: BTC/USDT',
  kr_futures: '예: 101S3000',
  kr_options: '예: 201S3320',
}

/**
 * ‹종목 코드 *› 칸에 적을 예시.
 *
 * ★모르는 자산군은 종전 그대로다(§178)★ 자산군을 못 읽은 회(`null`·빈 값·새 값)에
 * 해외 티커라고 단정하지 않고 종전 기본값(`예: 005930`)을 그대로 돌려준다 —
 * `WebhookPanel` 자신이 `activeAssetClassOf(inst) ?? 'stock'` 로 국내주식을 기본값에
 * 두는 그 판정과 같은 쪽이다.
 */
export function webhookSymbolHint(assetClass?: string | null): string {
  const ac = (assetClass || '').toLowerCase()
  return WEBHOOK_SYMBOL_HINT[ac as AssetClass] ?? WEBHOOK_SYMBOL_HINT.stock
}
