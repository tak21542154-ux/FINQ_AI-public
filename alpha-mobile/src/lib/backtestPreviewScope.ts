// 폰 전략마켓 상세 — 이 자산군이 **과거 성과 미리보기를 낼 수 있는가** (2026-08-28)
//
// ★PC 와 같은 사실, 같은 문구다★ 원본은 `alpha-desktop/src/lib/backtestPreviewScope.ts`
// (등록 폼 `StrategyForm`). 폰에는 등록 폼이 없고 **전략마켓 상세**(`marketplace-detail`)
// 의 [📊 과거 성과 미리보기]가 같은 요청을 만든다 — `marketplace.backtestAssetOf`(`:140`)
// 가 `kr_futures`·`kr_options` 를 `futures` 로 접는 것도 PC 와 똑같다. 그래서 PC 만
// 고치면 폰 고객은 여전히 '데이터 부족' 만 보고 종목 탓인 줄 안다.
//
// ★실측(2026-08-28 · PC 회차 `b2b7158e` 에서 확인)★ 두 소스 다 국내 선물·옵션 코드를
// 받지 못한다.
//  - `futures` 갈래 → `backtest_engine._fetch_futures`(`:107`)의 기본 거래소가
//    `binance` → ccxt 가 `101W9000` 같은 코드를 모른다 → `candles=[]` →
//    `status='insufficient_data'`.
//  - 나머지 갈래인 `_fetch_stock` 은 FDR `_load_real_prices`(`backtester.py:52`)인데,
//    `fdr.DataReader('101W9000')` 는 야후로 떨어져 **404** 다(`005930`·`KS11` 은 정상).
//    즉 대안 소스도 없다.
//
// 그래서 '언젠가 되는데 지금 데이터가 없다' 가 아니라 **이 자산군은 아직 못 낸다** 를
// 그대로 말한다. 복제·등록은 막지 않는다 — 국내선물 전략은 실제로 등록되고 조건 감시도
// 돈다(시세는 KIS 로 받는다). 못 하는 것은 과거 성과 미리보기다(§178: 조용한 실패 금지).
// ★다만 '운용' 을 뭉뚱그려 말하지 않는다★ 이 두 자산군은 지금 주문이 증권사로
// 전송되지 않는다 — 아래 `backtestPreviewBlockNote` 주석 참조.

import { isLiveOrderBlockedAssetClass } from './liveOrderBlockedNotice';

/** 일봉 소스가 없어 백테스트를 낼 수 없는 자산군. PC 목록과 같아야 한다. */
export const BACKTEST_UNSUPPORTED_ASSET_CLASSES = ['kr_futures', 'kr_options'] as const;

/** 자산군 라벨 — `finqConditionEntry` · PC 와 같은 말. */
const ASSET_CLASS_LABEL: Record<string, string> = {
  kr_futures: '국내 선물',
  kr_options: '국내 옵션',
};

/**
 * 이 자산군에서 과거 성과 미리보기를 낼 수 있는가.
 *
 * ★모르는 자산군은 **되는 쪽**으로 둔다★ 조건검색식 가드(`finqConditionEntryAvailable`)
 * 와 기본값이 반대인 데는 이유가 있다. 거기서 되는 쪽으로 넘기면 '등록만 되고 영영 안
 * 사는 전략' 이 생긴다 — 되돌릴 수 없는 손해다. 여기서 막는 쪽으로 넘기면 **멀쩡히
 * 돌아가던 미리보기가 사라진다** — 읽기 전용 기능을 근거 없이 뺏는 것이다.
 * 나중에 자산군이 늘면 `backtestAssetOf` 가 stock/crypto/futures 중 하나로 접으므로
 * 대개는 그대로 돈다. 안 되면 그때 이 목록에 **실측과 함께** 추가한다.
 */
export function backtestPreviewAvailable(assetClass: string | undefined): boolean {
  if (!assetClass) return true;
  return !(BACKTEST_UNSUPPORTED_ASSET_CLASSES as readonly string[]).includes(assetClass);
}

/**
 * 이 자산군이라 과거 성과 미리보기를 낼 수 없는 사유. 낼 수 있으면 `null`.
 *
 * ★'데이터 부족' 이라고 하지 않는다★ 그 말은 종목을 바꾸면 될 것처럼 들린다.
 * 바꿔도 안 된다는 것, 그리고 **등록·조건 감시는 된다**는 것을 같이 말해야 고객이
 * 헛수고를 하지 않고 다음 칸으로 넘어간다. 주문 전송까지 된다고는 말하지 않는다(아래).
 * ★PC 문구와 한 글자도 다르면 안 된다★ 같은 고객이 폰과 PC 에서 다른 말을 들으면
 * 어느 쪽이 맞는지 다시 눌러 보게 된다.
 */
export function backtestPreviewBlockNote(assetClass: string | undefined): string | null {
  if (backtestPreviewAvailable(assetClass)) return null;
  const ac = assetClass as string;
  const label = ASSET_CLASS_LABEL[ac] ?? ac;
  // ★2026-09-07 — 「등록과 **운용**은 정상적으로 됩니다」를 고쳤다(§178)★ PC 사본과 같다.
  // 이 사유가 뜨는 자산군은 `kr_futures`·`kr_options` 둘뿐이고, 그 둘은 지금
  // 주문이 증권사로 전송되지 않는다(`kis_derivatives_broker._LIVE_ORDER_ENABLED=False`).
  // 즉 '운용은 정상' 은 **주문까지 나간다**로 읽힌다 — 조건이 맞아도 주문은
  // 나가지 않는다. 되는 것(등록·조건 감시·기록)과 안 되는 것(주문 전송)을 갈라 적는다.
  // 판정은 한 벌(`liveOrderBlockedNotice.isLiveOrderBlockedAssetClass`)을 그대로 쓴다 —
  // 백엔드에서 `_LIVE_ORDER_ENABLED` 가 열리면 이 문장도 같이 조용해진다.
  // ★2026-10-03 — 「등록과 조건 감시·기록은 정상적으로 됩니다」도 절반만 참이었다(§178)★
  // `986f6ccf2` 뒤로 **지표 진입 넷**(RSI·MACD·이동평균·볼린저)은 바로 이 자산군에서
  // 서버가 등록을 거절한다 — 일봉을 받아올 곳이 없다는 **이 사유와 같은 까닭**이다
  // (`scheduled_indicator_no_candles_reason`). 그래서 '등록은 정상' 은 가격 진입에만
  // 참이다. 되는 것(가격 진입의 등록·감시·기록)과 안 되는 것(지표 진입 등록·주문 전송)을
  // 갈라 적는다. 낱말은 새로 짓지 않았다 — 「가격이하·가격이상·즉시 진입」 은 그 서버
  // 사유문이 고객에게 권하는 그 말이다. 서버 한 벌(`backtest_engine.py`)·폰 사본과
  // 한 글자도 같아야 하고, `alpha-backend/tests/test_kr_derivative_note_parity.py` 가 센다.
  const noOrder = isLiveOrderBlockedAssetClass(ac);
  return (
    `${label}은 과거 성과 미리보기를 아직 지원하지 않습니다 — 과거 일봉을 받아올 곳이 ` +
    '없어 어떤 종목코드를 넣어도 결과가 나오지 않습니다. 종목 문제가 아니니 다른 월물로 ' +
    '다시 눌러 보지 않으셔도 됩니다. 가격이하·가격이상·즉시 진입은 등록과 조건 감시·' +
    '기록이 정상적으로 되고, 지표 진입(RSI·MACD·이동평균·볼린저)은 같은 까닭으로 ' +
    '등록되지 않습니다' +
    (noOrder
      ? ' — 다만 이 자산군은 지금 주문이 증권사로 전송되지 않습니다(모의투자로 켜셔도 같습니다).'
      : '.')
  );
}
