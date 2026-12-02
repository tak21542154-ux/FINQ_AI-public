// PC — 이 자산군이 **과거 성과 미리보기를 낼 수 있는가** (2026-08-28)
//
// 쓰는 곳 둘: 전략매매 등록 폼(`StrategyForm`)과 전략마켓 상세(`TemplateDetailModal`).
// 폰 사본은 `alpha-mobile/src/lib/backtestPreviewScope.ts` — 문구가 같아야 한다.
//
// ★국내 선물·국내 옵션은 일봉 소스가 아예 없다★ 그런데 미리보기 버튼은 눌린다.
// 눌리면 모달이 '데이터 부족' 이라고만 말하고, 고객은 **그 종목의 데이터가 얇은 것**
// 으로 읽는다 — 다른 월물, 다른 행사가로 몇 번씩 다시 눌러 본다. 사실은 어떤 코드를
// 넣어도 같은 결과다. 사유가 엉뚱한 데로 옮겨 가는 것이 문제다(§178: 조용한 실패 금지).
//
// ★실측(2026-08-28)★ 두 소스 다 국내 선물·옵션 코드를 받지 못한다.
//  - `StrategyForm.backtestAssetClass`(`:50`)가 `kr_futures`·`kr_options` 를
//    `futures` 로 접는다 → `backtest_engine._fetch_futures`(`:107`)의 기본 거래소가
//    `binance` → ccxt 가 `101W9000` 같은 코드를 모른다 → `candles=[]`.
//  - 나머지 갈래인 `_fetch_stock` 은 FDR `_load_real_prices`(`backtester.py:52`)인데,
//    `fdr.DataReader('101W9000')` 는 야후로 떨어져 **404** 를 낸다(직접 실행 확인:
//    `101W9000`·`101S3000` 404 / `005930`·`KS11` 은 61봉 정상). 즉 대안 소스도 없다.
//
// 그래서 '언젠가 되는데 지금 데이터가 없다' 가 아니라 **이 자산군은 아직 못 낸다** 를
// 그대로 말한다. 등록은 막지 않는다 — 국내선물 가격 진입 전략은 **실제로 등록되고
// 실제로 돌아간다**(시세는 KIS 로 받는다). 못 하는 것은 과거 성과 미리보기뿐이다.
//
// ★조건검색식 갈래와는 다른 사실이다★ `finqConditionPreviewBlockNote` 는 '등록 자체가
// 안 되는 조합' 을 말한다. 여기는 '등록은 되는데 과거 성과만 못 낸다' 이다. 두 사유가
// 겹치면(예: 국내선물 + 조건검색식) **등록이 막힌다는 쪽**이 더 큰 사실이라 그쪽을 쓴다.

import type { AssetClass } from '../types'
import { isLiveOrderBlockedAssetClass } from './liveOrderBlockedNotice'

/** 일봉 소스가 없어 백테스트를 낼 수 없는 자산군. */
export const BACKTEST_UNSUPPORTED_ASSET_CLASSES = ['kr_futures', 'kr_options'] as const

/** 자산군 라벨 — `finqConditionEntryScope` · 폰과 같은 말. */
const ASSET_CLASS_LABEL: Record<string, string> = {
  kr_futures: '국내 선물',
  kr_options: '국내 옵션',
}

/**
 * 이 자산군에서 과거 성과 미리보기를 낼 수 있는가.
 *
 * ★모르는 자산군은 **되는 쪽**으로 둔다★ 조건검색식 가드(`finqConditionEntryAvailable`)
 * 와 기본값이 반대인 데는 이유가 있다. 거기서 되는 쪽으로 넘기면 '등록만 되고 영영 안
 * 사는 전략' 이 생긴다 — 되돌릴 수 없는 손해다. 여기서 막는 쪽으로 넘기면 **멀쩡히
 * 돌아가던 미리보기가 사라진다** — 읽기 전용 기능을 근거 없이 뺏는 것이다.
 * 나중에 자산군이 늘면 `backtestAssetClass` 가 stock/crypto/futures 중 하나로 접으므로
 * 대개는 그대로 돈다. 안 되면 그때 이 목록에 **실측과 함께** 추가한다.
 */
export function backtestPreviewAvailable(assetClass: string | undefined): boolean {
  // 마켓 상세는 열리자마자 `detail` 이 없어 `undefined` 로 물어 온다 — 그때도 되는 쪽.
  if (!assetClass) return true
  return !(BACKTEST_UNSUPPORTED_ASSET_CLASSES as readonly string[]).includes(assetClass)
}

/**
 * 이 자산군이라 과거 성과 미리보기를 낼 수 없는 사유. 낼 수 있으면 `null`.
 *
 * ★'데이터 부족' 이라고 하지 않는다★ 그 말은 종목을 바꾸면 될 것처럼 들린다.
 * 바꿔도 안 된다는 것, 그리고 **등록·조건 감시는 된다**는 것을 같이 말해야 고객이
 * 헛수고를 하지 않고 다음 칸으로 넘어간다. 주문 전송까지 된다고는 말하지 않는다(아래).
 */
export function backtestPreviewBlockNote(assetClass: string | undefined): string | null {
  if (backtestPreviewAvailable(assetClass)) return null
  const ac = assetClass as string
  const label = ASSET_CLASS_LABEL[ac] ?? ac
  // ★2026-09-07 — 「등록과 **운용**은 정상적으로 됩니다」를 고쳤다(§178)★
  // 이 사유가 뜨는 자산군은 `kr_futures`·`kr_options` 둘뿐이고, 그 둘은 지금
  // 주문이 증권사로 전송되지 않는다(`kis_derivatives_broker._LIVE_ORDER_ENABLED=False`).
  // 즉 '운용은 정상' 은 **주문까지 나간다**로 읽히는 말이었다 — 조건이 맞아도 주문은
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
  const noOrder = isLiveOrderBlockedAssetClass(ac as AssetClass)
  return (
    `${label}은 과거 성과 미리보기를 아직 지원하지 않습니다 — 과거 일봉을 받아올 곳이 ` +
    '없어 어떤 종목코드를 넣어도 결과가 나오지 않습니다. 종목 문제가 아니니 다른 월물로 ' +
    '다시 눌러 보지 않으셔도 됩니다. 가격이하·가격이상·즉시 진입은 등록과 조건 감시·' +
    '기록이 정상적으로 되고, 지표 진입(RSI·MACD·이동평균·볼린저)은 같은 까닭으로 ' +
    '등록되지 않습니다' +
    (noOrder
      ? ' — 다만 이 자산군은 지금 주문이 증권사로 전송되지 않습니다(모의투자로 켜셔도 같습니다).'
      : '.')
  )
}
