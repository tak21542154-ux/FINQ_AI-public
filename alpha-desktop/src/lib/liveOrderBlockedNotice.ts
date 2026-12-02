/**
 * liveOrderBlockedNotice — **이미 만들어 둔** 계좌가 주문이 아예 전송되지 않는
 * 자산군이면, 날마다 보는 화면(탭줄·계좌 표)이 그 사실을 말하게 한다 (순수)
 *
 * ★2026-09-07 실측(BACKLOG P00 「실계좌 매매 최종 검증」 ⓐ-3ᵖ¹). 추측 0건, 소스로 셌다★
 * 국내 선물·옵션(`kr_futures`·`kr_options`)은 주문이 증권사까지 **나가지 않는다** —
 * `app/adapters/kis_derivatives_broker.py:42` 의 `_LIVE_ORDER_ENABLED = False` 때문에
 * `_place()` 가 POST 전에 막고 `success=False, "…(주문 미전송)"` 을 돌려준다.
 * ★모의도 같다★ `is_mock` 은 TR id 만 고르고(`_order_tr_id`), 그 뒤 `_place()` 의
 * 차단문은 `is_mock` 을 보지 않는다.
 *
 * 이 사실이 PC 에서 닿는 자리를 전수로 셌다:
 *   · 계좌를 **만드는** 자리   → `brokerCatalog.deriv_kr` + `BrokerPicker`(조각 1).
 *   · 자산군 지원 표          → `assetSupportMatrix` 의 실전 칸(`LIVE_BLOCKED`).
 *   · 모의 토글 아래          → `paperMode` 의 `no-order`.
 *   · 수동 주문 화면          → `DerivativesOrderPanel:176` 배너.
 *   · 주문이 실패해 돌아왔을 때 → `backendOrderFailText`.
 *   · ★인스턴스 탭줄·통합 대시보드 계좌 표 → **한 곳도 없었다**(grep 0건).★
 * 즉 PC 는 **만들 때와 주문할 때만** 말하고, 만들어 둔 계좌를 날마다 훑는 자리에서는
 * 초록 「실행중」 배지와 평가금액만 보였다. 폰은 직전 조각(`fc5c2581b`)에서 닫았고
 * PC 탭줄·표가 그대로 남아 있었다 — 목록은 PC·폰이 같은 `GET /api/instances` 한 벌이다.
 *
 * ★`deadInstanceNotice`(⛔) 와 다른 사실이다 — 같은 말을 하지 않는다★
 *   · `dead`(유안타·KB·nxt) = broker 가 아예 안 붙는다 → 시세도 잔고도 0건, [시작] 을 막는다.
 *   · 여기(국내 선물·옵션)  = **붙는다.** 시세·잔고 조회와 전략 가동은 실제로 된다.
 *     막히는 것은 주문 전송 하나뿐이다 → ★[시작] 을 막지 않는다.★ 막으면 되는 일까지
 *     못 하게 하는 것이고, 화면이 사실보다 넓게 말하는 것이 된다(§178).
 *   · 표식도 색도 가른다 — `dead` 는 빨강 ⛔, 여기는 노랑 `⊘`.
 *
 * ★판정을 두 벌로 만들지 않는다★ 「주문이 전송되지 않는 자산군」은 이 파일의
 * `isLiveOrderBlockedAssetClass` 한 벌이고, `paperMode`·`assetSupportMatrix` 가
 * 그것을 부른다. 백엔드에서 `_LIVE_ORDER_ENABLED` 가 열리면 한 곳만 고치면 된다.
 * (폰 쪽 같은 규약: `alpha-mobile/src/lib/liveOrderBlockedNotice.ts`)
 */

import type { AssetClass } from '../types'

/** 실전·모의를 가리지 않고 주문이 전송되지 않는 자산군(`_LIVE_ORDER_ENABLED=False`). */
const LIVE_ORDER_BLOCKED = new Set(['kr_futures', 'kr_options'])

/** 목록을 훑을 때 눈에 걸리는 표식. `⛔`(시작 불가)·`⚠`(서버 정정) 와 겹치지 않게 갈랐다. */
export const LIVE_ORDER_BLOCKED_MARK = '⊘'

export interface LiveOrderBlockedNotice {
  mark: string
  /** 표 아래 한 줄로 펼치는 전문 — 마우스를 올려야만 보이면 못 본다. */
  text: string
}

function norm(v?: string | null): string {
  return typeof v === 'string' ? v.trim().toLowerCase() : ''
}

/** 이 자산군은 주문이 전송되지 않는가. 모르면 `false`(넓혀 말하지 않는다). */
export function isLiveOrderBlockedAssetClass(assetClass?: AssetClass | '' | null): boolean {
  return LIVE_ORDER_BLOCKED.has(norm(assetClass))
}

/**
 * 계좌 하나의 고지. 주문이 나가는 자산군이면 **아무 말도 하지 않는다**(null).
 *
 * @param assetClass 이미 풀린 자산군(`activeAssetClassOf` 한 벌). 상태(실행중/중지)도
 *                   모의 여부도 결과를 바꾸지 않는다 — 이건 그 계좌의 **성질**이다.
 */
export function liveOrderBlockedNotice(
  assetClass?: AssetClass | '' | null,
): LiveOrderBlockedNotice | null {
  if (!isLiveOrderBlockedAssetClass(assetClass)) return null
  return {
    mark: LIVE_ORDER_BLOCKED_MARK,
    text:
      '국내 선물·옵션은 지금 주문이 증권사로 전송되지 않습니다 — 모의투자로 켜셔도 같습니다. ' +
      '시세·잔고 조회와 전략 가동(조건 감시·기록)은 되지만, 조건이 맞아도 주문은 나가지 않고 ' +
      '체결내역에도 아무것도 남지 않습니다. 검증이 끝나면 알려 드립니다.',
  }
}

/**
 * 표 아래에 한 줄로 묶어 적기 위한 계좌 이름 목록.
 * 하나도 없으면 빈 배열이라 문단이 아예 안 그려진다(없는 경고를 만들지 않는다).
 */
export function liveOrderBlockedNames(
  rows: ReadonlyArray<{ name?: string | null; assetClass?: AssetClass | '' | null }>,
): string[] {
  const names: string[] = []
  for (const r of rows) {
    if (!isLiveOrderBlockedAssetClass(r.assetClass)) continue
    names.push((r.name || '').trim() || '이름 없는 계좌')
  }
  return names
}

/* ──────────────────────────────────────────────────────────────────────────
   전략마켓(템플릿)에서 «담기 전» 에 하는 말

   ★2026-09-07 실측(BACKLOG P00 「실계좌 매매 최종 검증」 ⓐ-3ᵖ³). 추측 0건, 소스로 셌다★
   PC 전략마켓에서 국내 선물·옵션 템플릿을 보고 복제해 등록 폼까지 가는 동안
   「주문이 전송되지 않는다」가 닿는 자리가 **0곳**이었다 —
   `MarketplacePanel.tsx`·`TemplateDetailModal.tsx` 에 이 파일 import 0건이고,
   두 화면이 자산군으로 하는 말은 `marketAssetLabel`(이름표)뿐이었다.
   고객이 그 사실을 처음 보는 것은 복제한 뒤 등록 폼(`paperMode` 의 `no-order`)이나
   등록을 끝낸 뒤 예약매매 목록이다. 폰은 직전 조각(`a9c52059a`)에서 닫았고 PC 만
   남아 있었다 — 목록은 PC·폰이 같은 `GET /api/marketplace/templates` 한 벌이다.

   ★넓혀 말하지 않는다★ 담는 것도 복제도 등록도 실제로 된다 — 막히는 것은 주문 전송
   하나뿐이다. 그래서 버튼을 막지 않고 사실만 먼저 적는다(막으면 되는 일까지 못 하게
   하는 것이고, 화면이 사실보다 넓게 말하는 것이 된다 · §178).
   ★판정은 한 벌이다★ 자산군 판정은 위 `isLiveOrderBlockedAssetClass` 그대로다.
   ★문구는 폰과 같은 말이다★ `alpha-mobile/src/lib/liveOrderBlockedNotice.ts` 의
   `marketplaceLiveOrderBlockedBadge`·`marketplaceLiveOrderBlockedNotice` 와 같아야 한다.
   ────────────────────────────────────────────────────────────────────────── */

/**
 * 마켓 목록 카드에 배지로 붙일 짧은 말. 아니면 `null` — 없는 경고를 만들지 않는다.
 *
 * 템플릿의 `asset_class` 는 서버가 주는 문자열이라 `AssetClass` 로 좁혀지지 않는다.
 * 판정은 그대로 한 벌을 쓰고(모르는 값이면 `false`), 여기서만 받아 준다.
 */
export function marketplaceLiveOrderBlockedBadge(assetClass?: string | null): string | null {
  return isLiveOrderBlockedAssetClass(assetClass as AssetClass | '' | null)
    ? `${LIVE_ORDER_BLOCKED_MARK} 주문 미전송`
    : null
}

/**
 * 템플릿 상세에서 복제 버튼보다 **먼저** 읽히는 전문.
 *
 * 템플릿 종류(전략/조건식)로 가르지 않는다 — 이건 그 **자산군의 성질**이지 템플릿이
 * 무엇이냐의 문제가 아니다(같은 `_LIVE_ORDER_ENABLED=False` 하나다).
 */
export function marketplaceLiveOrderBlockedNotice(
  assetClass?: string | null,
): LiveOrderBlockedNotice | null {
  if (!isLiveOrderBlockedAssetClass(assetClass as AssetClass | '' | null)) return null
  return {
    mark: LIVE_ORDER_BLOCKED_MARK,
    text:
      '이 템플릿은 국내 선물·옵션입니다 — 지금 이 자산군은 주문이 증권사로 전송되지 않습니다 ' +
      '(모의투자로 켜셔도 같습니다). 담아서 등록하시는 것과 조건 감시·기록은 실제로 되지만, ' +
      '조건이 맞아도 주문은 나가지 않고 체결내역에도 아무것도 남지 않습니다. ' +
      '검증이 끝나면 알려 드립니다.',
  }
}

/**
 * 복제 직후 토스트에 한 번 더 붙이는 짧은 말. 아니면 `null`.
 *
 * 상세의 전문을 읽지 않고 [내 것으로 복제] 를 눌러 폼으로 넘어가는 사람이 있다 —
 * 그 순간 상세 모달은 닫힌다(`onClose()`). 토스트는 그 한 줄을 놓치지 않게 하는 자리라
 * 전문을 다시 붙이지 않고 사실만 짧게 적는다.
 */
export function marketplaceLiveOrderBlockedShort(assetClass?: string | null): string | null {
  return isLiveOrderBlockedAssetClass(assetClass as AssetClass | '' | null)
    ? '국내 선물·옵션은 주문이 전송되지 않습니다(모의 포함)'
    : null
}

/* ──────────────────────────────────────────────────────────────────────────
   예약매매 «등록 폼»(`StrategyForm`) 에서 하는 말

   ★2026-09-07 실측(BACKLOG P00 「실계좌 매매 최종 검증」 ⓐ-3ᵖ⁸). 추측 0건, 소스로 셌다★
   PC 등록 폼에 이 파일 import 가 **0건**이었고 `paperMode`(모의 토글 아래 `no-order`)
   도 이 폼에는 **0곳**이다 — 폼이 자산군으로 하는 말은 단위·사이즈 종류뿐이었다.
   폼은 `activeInst`(탭줄에서 고른 계좌) 하나로 등록하고 그 `assetClass` 를 그대로
   실어 보낸다(`createScheduled({ asset_class: assetClass })`) — PC 에서 만든 국내
   선물·옵션 계좌를 고른 채로 등록이 그대로 된다.
   ★더 나쁜 자리★ 등록 성공 토스트가 자산군을 가리지 않고 「조건 도달 시 시스템트레이딩
   실행」이라고 말했다. `_LIVE_ORDER_ENABLED=False` 라 조건이 맞아도 주문은 전송되지
   않는다 — **되지 않는 일을 됐다고 말하는 것**이다(§178).
   폰은 직전 조각(`0321126eb`)에서 닫았고 PC 만 남아 있었다.

   ★넓혀 말하지 않는다★ 등록도 조건 감시·기록도 실제로 되는 일이라 버튼을 막지 않는다.
   ★판정은 한 벌이다★ 위 `isLiveOrderBlockedAssetClass` 그대로 — 백엔드에서
   `_LIVE_ORDER_ENABLED` 가 열리면 이 자리도 같이 조용해진다.
   (폰 쪽 같은 규약: `alpha-mobile/src/lib/liveOrderBlockedNotice.ts` 의
    `scheduledFormLiveOrderBlockedNotice`·`scheduledCreatedText`)
   ────────────────────────────────────────────────────────────────────────── */

/**
 * 고른 계좌가 국내 선물·옵션이면 폼 맨 위에 펴는 전문. 아니면 `null`.
 *
 * 계좌 목록(`liveOrderBlockedNotice`)·전략마켓(`marketplaceLiveOrderBlockedNotice`)
 * 문구를 베끼지 않는다 — 지금 고객은 **이 계좌로 등록하려는** 참이라 '잔고 조회'나
 * '담기' 이야기는 뜻이 없다.
 */
export function scheduledFormLiveOrderBlockedNotice(
  assetClass?: string | null,
): LiveOrderBlockedNotice | null {
  if (!isLiveOrderBlockedAssetClass(assetClass as AssetClass | '' | null)) return null
  return {
    mark: LIVE_ORDER_BLOCKED_MARK,
    text:
      '지금 고른 계좌는 국내 선물·옵션입니다 — 이 자산군은 지금 주문이 증권사로 전송되지 ' +
      '않습니다(모의투자로 켜셔도 같습니다). 등록과 조건 감시·기록은 실제로 되지만, ' +
      '조건이 맞아도 주문은 나가지 않고 체결내역에도 아무것도 남지 않습니다. ' +
      '검증이 끝나면 알려 드립니다.',
  }
}

/**
 * 등록이 성공한 뒤 띄우는 토스트 본문.
 *
 * @param label 종목명(코드) — 폼이 여태 적어 오던 그대로다.
 *
 * 주문이 나가는 자산군에는 **종전 문장 그대로**다(한 글자도 바꾸지 않는다).
 * 국내 선물·옵션에만 「조건 도달 시 시스템트레이딩 실행」을 빼고 무엇이 되고 무엇이
 * 안 되는지 갈라 적는다.
 */
export function strategyCreatedText(label: string, assetClass?: string | null): string {
  if (!isLiveOrderBlockedAssetClass(assetClass as AssetClass | '' | null)) {
    return `전략 등록 완료 — ${label} · 조건 도달 시 시스템트레이딩 실행`
  }
  return (
    `전략 등록 완료 — ${label} · 다만 국내 선물·옵션은 지금 주문이 증권사로 전송되지 ` +
    '않습니다(모의투자로 켜셔도 같습니다) — 조건이 맞으면 감시·기록은 되지만 주문은 ' +
    '나가지 않고 체결내역에도 아무것도 남지 않습니다.'
  )
}

/* ──────────────────────────────────────────────────────────────────────────
   차트 이미지 제안 «배치 등록»(`ImageProposeModal`) 에서 하는 말

   ★2026-09-07 실측(BACKLOG P00 「실계좌 매매 최종 검증」 ⓐ-3ᵖ¹¹ 를 재면서 셌다).
     추측 0건, 소스로 셌다★
   ★이 자리에서 「넷」으로 센 것이 틀렸다 — 다섯이다(2026-09-24 · `git grep` 실측)★
   `createScheduled` 를 부르는 PC 의 등록 경로는 **다섯**이다. 빠져 있던 다섯째가
   `ScheduledStrategyPanel`(예약 전략 패널 자신의 등록 폼 · `:612`)이고, 그 폼은
   국내 선물·옵션을 **일부러 받는다**(기본 사이즈 1계약 · `CHECKABLE_ASSET_CLASSES`).
   그 자리도 닫았다 — 폼 맨 위에 `scheduledFormLiveOrderBlockedNotice` 를 편다.
   (같은 오산이 `scheduledPanelVenueSource.test.ts` 에서는 이미 「다섯」으로 세어져
    있었다 — 이 파일만 낡아 있었다.)
   나머지 넷은 이미 닫혔거나 애초에 국내 선물·옵션으로 갈 수 없다:
     · `StrategyForm`            → 닫힘(`f0d5c9412`, 위 `strategyCreatedText`).
     · `RegisterConfirmModal`    → `REQUIRED_ASSET_CLASS` 가 stock·us_stock·crypto
                                   셋만 매핑한다 — 선물·옵션 계좌로는 등록이 안 간다.
     · `AIRecommendations`       → `shownItems` 가 코인·국내주식 계좌에서만 후보를
                                   내놓는다(선물·옵션이면 목록이 비어 [예] 가 없다).
     · ★`ImageProposeModal`      → **거르지 않는다.** `activeInst` 의 자산군을 그대로
                                   `asset_class` 에 실어 배치로 등록하고, 끝나면
                                   「N개 전략 등록 완료 — 조건 도달 시 시스템트레이딩」
                                   이라고 말했다.★ `_LIVE_ORDER_ENABLED=False` 라
                                   조건이 맞아도 주문은 전송되지 않는다 — 되지 않는
                                   일을 됐다고 말하는 것이다(§178). 게다가 배치라
                                   한 번에 여러 건을 그렇게 말했다.
   ────────────────────────────────────────────────────────────────────────── */

/**
 * 배치 등록이 끝난 뒤 띄우는 토스트 본문.
 *
 * @param count 실제로 등록에 성공한 건수 — 화면이 여태 세 오던 그대로다.
 *
 * 주문이 나가는 자산군에는 **종전 문장 그대로**다(한 글자도 바꾸지 않는다).
 * 국내 선물·옵션에만 「조건 도달 시 시스템트레이딩」을 빼고 무엇이 되고 무엇이
 * 안 되는지 갈라 적는다. 등록 자체는 실제로 된 일이라 건수는 그대로 밝힌다.
 */
export function strategyBatchCreatedText(count: number, assetClass?: string | null): string {
  if (!isLiveOrderBlockedAssetClass(assetClass as AssetClass | '' | null)) {
    return `${count}개 전략 등록 완료 — 조건 도달 시 시스템트레이딩`
  }
  return (
    `${count}개 전략 등록 완료 — 다만 국내 선물·옵션은 지금 주문이 증권사로 전송되지 ` +
    '않습니다(모의투자로 켜셔도 같습니다) — 조건이 맞으면 감시·기록은 되지만 주문은 ' +
    '나가지 않고 체결내역에도 아무것도 남지 않습니다.'
  )
}

/* ──────────────────────────────────────────────────────────────────────────
   수동 주문 패널(`DerivativesOrderPanel`) 에서 하는 말

   ★2026-09-20 실측. 추측 0건, 소스로 셌다★ 이 패널에는 경고 배너가 **있었다.**
   그런데 그 배너가 적은 말이 사실과 달랐다:
     · `DerivativesOrderPanel.tsx:227` — 「현재는 실주문 미검증(구조/조회 단계) —
       **실키(선물옵션 계좌) 연동 후 주문이 전송됩니다**」
     · 같은 파일 `:421`(가동 중일 때만) — 「⚠️ 실주문은 **실키 검증 후 동작**」
   `_LIVE_ORDER_ENABLED` 는 `kis_derivatives_broker.py:42` 의 **모듈 상수**다
   (`False`). 키와 아무 상관이 없다 — 실키를 연동해도 주문 POST 는 그대로 막힌다.
   즉 고객은 「내 키가 없어서 안 나가는구나, 연동하면 되겠구나」 로 읽고 실계좌
   앱키·시크릿을 넣게 되는데, 넣어도 달라지는 것이 **한 건도 없다**(§178).
   ★같은 제품 안에서 두 화면이 서로 다른 말을 하고 있었다★ 계좌 목록·전략마켓·
   예약매매 등록 폼은 이미 위 함수들로 「연동해도 같다」 를 말한다. 주문을 실제로
   누르는 이 자리만 옛 문장이 남아 있었다.
   ★라우터가 이 패널을 세우는 조건이 곧 자산군이다★ `OrderPanelRouter:42` 는
   `kr_futures`·`kr_options` 일 때만 이 패널을 그린다.
   ────────────────────────────────────────────────────────────────────────── */

/**
 * 주문 패널 맨 위에 펴는 전문. 주문이 나가는 자산군이면 `null`.
 *
 * 다른 자리의 문장을 베끼지 않는다 — 지금 고객은 **[매수]·[매도] 를 누르려는**
 * 참이라 '담기'나 '등록' 이야기는 뜻이 없다. 대신 이 자리에서만 필요한 사실
 * 하나를 못박는다: **키를 연동해도 달라지지 않는다.**
 */
export function manualOrderLiveOrderBlockedNotice(
  assetClass?: string | null,
): LiveOrderBlockedNotice | null {
  if (!isLiveOrderBlockedAssetClass(assetClass as AssetClass | '' | null)) return null
  return {
    mark: LIVE_ORDER_BLOCKED_MARK,
    text:
      '국내 선물·옵션은 지금 [매수]·[매도] 를 누르셔도 주문이 증권사로 전송되지 않습니다 ' +
      '(모의투자로 켜셔도 같습니다). 시세·잔고 조회는 실제로 되지만, 주문은 나가지 않고 ' +
      '체결내역에도 아무것도 남지 않습니다. 증권사 앱키를 연동하셔도 지금은 같습니다 — ' +
      '검증이 끝나면 알려 드립니다.',
  }
}

/**
 * 주문 **확인창**(`confirm()`) 맨 위 계좌 칸에서 «실제 자금이 나간다/안 나간다» 자리를
 * 대신하는 말 (조각 `ᵈʳᵛ-h⁴ᵐ⁶¹ᵒᵃ¹`, 2026-09-25).
 *
 * ★왜 대신하는가 — 그 자리의 두 문장이 이 자산군에서는 둘 다 틀린다★
 * `orderAccountLine` 의 `route:'backend'` 갈래는 계좌의 `isMock` 만 보고
 * 「실계좌입니다 — 실제 자금으로 주문이 나갑니다」 / 「모의투자 계좌입니다 — 실제
 * 자금은 나가지 않습니다」를 적는다. 국내 선물·옵션은 `_LIVE_ORDER_ENABLED=False` 라
 * **모의든 실전이든 주문이 한 건도 전송되지 않는다** — 앞 문장은 나가지 않는 돈이
 * 나간다고 말하고(§178), 뒷 문장은 가상체결이 되는 줄로 읽힌다(그것도 안 된다).
 *
 * ★위 `manualOrderLiveOrderBlockedNotice` 를 베끼지 않는다★ 그것은 패널 위에 늘
 * 펴 두는 전문이고, 이 줄은 고객이 **[확인] 을 누르기 직전** 한 번 읽는 자리다 —
 * 같은 사실 중 그 순간에 값이 있는 둘(전송되지 않는다 · 모의도 같다)만 남긴다.
 */
export const ORDER_CONFIRM_LIVE_ORDER_BLOCKED_NOTE =
  '국내 선물·옵션은 [확인] 을 누르셔도 주문이 증권사로 전송되지 않습니다 —'
  + ' 모의투자로 켜 두셔도 같고, 체결내역에도 아무것도 남지 않습니다.'

/**
 * 패널 맨 아래 «시스템 트레이딩» 줄 옆에 한 줄로 붙이는 짧은 말. 아니면 `null`.
 *
 * 이 줄은 `derivativesRunState.showLiveCaveat` 가 켤 때만 선다 = **실제로 가동
 * 중일 때**다. 그래서 「전략은 돈다 / 주문은 안 나간다」 를 갈라 적는다 —
 * 가동 중이라는 사실 자체는 참이라 지우지 않는다.
 */
export function runningLiveOrderBlockedShort(assetClass?: string | null): string | null {
  return isLiveOrderBlockedAssetClass(assetClass as AssetClass | '' | null)
    ? '조건 감시·기록은 돌지만 주문은 전송되지 않습니다 — 앱키를 연동하셔도 같습니다'
    : null
}
