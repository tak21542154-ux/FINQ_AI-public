/**
 * liveOrderBlockedNotice — **주문이 아예 전송되지 않는 자산군**의 계좌를 폰 계좌
 * 목록이 말하게 한다 (순수)
 *
 * ★2026-09-07 실측(BACKLOG P00 「실계좌 매매 최종 검증」 ⓐ-3). 추측 0건, 소스로 셌다★
 * 국내 선물·옵션(`kr_futures`·`kr_options`)은 주문이 증권사까지 **나가지 않는다** —
 * `app/adapters/kis_derivatives_broker.py:42` 의 `_LIVE_ORDER_ENABLED = False` 때문에
 * `_place()` 가 POST 전에 막고 `success=False, "…(주문 미전송)"` 을 돌려준다.
 * ★모의도 같다★ `is_mock` 은 TR id 만 고르고(`_order_tr_id`), 그 뒤 `_place()` 의
 * 차단문은 `is_mock` 을 보지 않는다. 즉 모의투자로 켜도 주문은 전송되지 않는다.
 *
 * 이 사실이 닿는 자리를 폰에서 전수로 셌다:
 *   · 인스턴스 추가          → 폰은 국내 선물·옵션을 **고르게 하지 않는다**(탭 없음).
 *   · 주문 폼               → `phoneOrderAccount` 가 누르기 전에 막는다.
 *   · [연결 확인] 을 누르면 → `stockConnectCheck.KR_DERIV_NO_ORDER_NOTE` 가 말한다.
 *   · 예약매매 목록          → 서버가 준 `live_order_notice` 를 그린다.
 *   · ★계좌(인스턴스) 목록  → **한 곳도 없었다**(grep 0건).★
 * 그런데 폰에 그 계좌가 실제로 뜬다 — 목록은 `GET /api/instances` 한 벌이고 계좌는
 * PC 에서 만들 수 있다(PC 는 `brokerCatalog` 의 `deriv_kr` 로 고르게 한다).
 * 그래서 고객이 폰에서 보는 것은 초록 「실행중」 배지와 평가금액뿐이고, 주문이
 * 한 건도 안 나간다는 사실은 **[연결 확인] 을 눌러 볼 생각을 해야만** 알 수 있었다.
 *
 * ★`deadInstanceNotice` 와 다른 사실이다 — 같은 말을 하지 않는다★
 *   · `dead`(유안타·KB·nxt) = broker 가 아예 안 붙는다 → 시세도 잔고도 0건, [시작] 을 막는다.
 *   · 여기(국내 선물·옵션)  = **붙는다.** 시세·잔고 조회와 전략 가동은 실제로 된다.
 *     막히는 것은 주문 전송 하나뿐이다 → ★[시작] 을 막지 않는다.★ 막으면 되는 일까지
 *     못 하게 하는 것이고, 화면이 사실보다 넓게 말하는 것이 된다(§178).
 *
 * ★판정을 넓히지 않는다★ 자산군을 못 읽었으면(빈 값) 아무 말도 하지 않는다 —
 * 백엔드는 그때 국내주식으로 취급한다(`instances.py` `ac = inst.asset_class or "stock"`).
 * 모르는 자산군에 「주문이 안 나갑니다」라고 적으면 없는 사실을 주장하는 것이 된다.
 */

/** 실전·모의를 가리지 않고 주문이 전송되지 않는 자산군(`_LIVE_ORDER_ENABLED=False`). */
const LIVE_ORDER_BLOCKED = new Set(['kr_futures', 'kr_options']);

/** 목록을 훑을 때 눈에 걸리는 표식. `dead`(⛔ 시작 불가)와 구분한다 — 여기는 시작이 된다. */
export const LIVE_ORDER_BLOCKED_MARK = '⚠';

export interface LiveOrderBlockedNotice {
  mark: string;
  /** 카드에 그대로 적는 전문 — 폰에는 툴팁이 없다. */
  text: string;
}

function norm(v?: string | null): string {
  return typeof v === 'string' ? v.trim().toLowerCase() : '';
}

/** 이 자산군은 주문이 전송되지 않는가. 모르면 `false`(넓혀 말하지 않는다). */
export function isLiveOrderBlockedAssetClass(assetClass?: string | null): boolean {
  return LIVE_ORDER_BLOCKED.has(norm(assetClass));
}

/**
 * 계좌 하나의 고지. 주문이 나가는 자산군이면 **아무 말도 하지 않는다**(null).
 *
 * @param inst 목록 행. `asset_class` 만 본다 — 상태(실행중/중지)도 모의 여부도
 *             결과를 바꾸지 않는다. 이건 그 계좌의 **성질**이지 지금 상태가 아니다.
 */
export function liveOrderBlockedNotice(
  inst: { asset_class?: string | null } | null | undefined,
): LiveOrderBlockedNotice | null {
  if (!isLiveOrderBlockedAssetClass(inst?.asset_class)) return null;
  return {
    mark: LIVE_ORDER_BLOCKED_MARK,
    text:
      '국내 선물·옵션은 지금 주문이 증권사로 전송되지 않습니다 — 모의투자로 켜셔도 같습니다. ' +
      '시세·잔고 조회와 전략 가동(조건 감시·기록)은 되지만, 조건이 맞아도 주문은 나가지 않고 ' +
      '체결내역에도 아무것도 남지 않습니다. 검증이 끝나면 알려 드립니다.',
  };
}

/**
 * 목록 아래 한 줄로 묶어 적기 위한 목록 — 계좌 이름만 모은다.
 * 하나도 없으면 빈 배열이라 문단이 아예 안 그려진다(없는 경고를 만들지 않는다).
 */
export function liveOrderBlockedNames(
  rows: ReadonlyArray<{ name?: string | null; asset_class?: string | null }>,
): string[] {
  const names: string[] = [];
  for (const r of rows) {
    if (!liveOrderBlockedNotice(r)) continue;
    names.push((r.name || '').trim() || '이름 없는 계좌');
  }
  return names;
}

/* ──────────────────────────────────────────────────────────────────────────
   전략마켓(템플릿)에서 «담기 전» 에 하는 말

   ★2026-09-07 실측(BACKLOG P00 「실계좌 매매 최종 검증」 ⓐ-3ᵖ²). 추측 0건, 소스로 셌다★
   폰 전략마켓에서 국내 선물·옵션 템플릿을 보고 복제해 등록 폼까지 가는 동안
   「주문이 전송되지 않는다」가 닿는 자리가 **0곳**이었다
   (`app/marketplace.tsx`·`app/marketplace-detail.tsx` 에 이 파일 import 0건).
   고객이 그 사실을 처음 보는 것은 **등록을 끝내고 예약매매 목록에 갔을 때** 서버가
   주는 `live_order_notice`(`app/(tabs)/scheduled.tsx:605`)다 — 담고 등록한 뒤다.

   ★넓혀 말하지 않는다★ 담는 것도 등록도 실제로 된다 — 막는 것은 주문 전송 하나뿐이다.
   그래서 버튼을 막지 않고 사실만 먼저 적는다(막으면 되는 일까지 못 하게 하는 것이다 · §178).
   ★판정은 한 벌이다★ 자산군 판정은 위 `isLiveOrderBlockedAssetClass` 를 그대로 쓴다.
   백엔드에서 `_LIVE_ORDER_ENABLED` 가 열리면 한 곳만 고치면 같이 조용해진다.
   ────────────────────────────────────────────────────────────────────────── */

/** 목록 카드에 배지로 붙일 짧은 말. 아니면 `null` — 없는 경고를 만들지 않는다. */
export function marketplaceLiveOrderBlockedBadge(assetClass?: string | null): string | null {
  return isLiveOrderBlockedAssetClass(assetClass) ? `${LIVE_ORDER_BLOCKED_MARK} 주문 미전송` : null;
}

/**
 * 템플릿 상세에서 복제·등록 버튼보다 **먼저** 읽히는 전문.
 *
 * 템플릿 종류(전략/조건식)로 가르지 않는다 — 이건 그 **자산군의 성질**이지
 * 템플릿이 무엇이냐의 문제가 아니다(같은 `_LIVE_ORDER_ENABLED=False` 하나다).
 */
export function marketplaceLiveOrderBlockedNotice(
  assetClass?: string | null,
): LiveOrderBlockedNotice | null {
  if (!isLiveOrderBlockedAssetClass(assetClass)) return null;
  return {
    mark: LIVE_ORDER_BLOCKED_MARK,
    text:
      '이 템플릿은 국내 선물·옵션입니다 — 지금 이 자산군은 주문이 증권사로 전송되지 않습니다 ' +
      '(모의투자로 켜셔도 같습니다). 담아서 등록하시는 것과 조건 감시·기록은 실제로 되지만, ' +
      '조건이 맞아도 주문은 나가지 않고 체결내역에도 아무것도 남지 않습니다. ' +
      '검증이 끝나면 알려 드립니다.',
  };
}

/* ──────────────────────────────────────────────────────────────────────────
   예약매매 «등록 폼»(`app/scheduled-new.tsx`)에서 하는 말

   ★2026-09-07 실측(BACKLOG P00 「실계좌 매매 최종 검증」 ⓐ-3ᵖ⁴). 추측 0건, 소스로 셌다★
   전략마켓 목록·상세는 앞 회차들이 닫았는데(`marketplace*`), **등록 폼에는 이 파일
   import 가 0건**이었다. 폼은 계좌를 고르게 하고(`instances` 는 `GET /api/instances`
   한 벌이라 PC 에서 만든 국내 선물·옵션 계좌가 폰에도 그대로 뜬다) 그 계좌의
   `asset_class` 를 그대로 실어 등록한다(`scheduled-new.tsx` `asset_class: assetClass`).
   그동안 고객이 「주문이 전송되지 않는다」를 처음 보는 것은 **등록을 끝내고 예약매매
   목록에 갔을 때** 서버 고지(`live_order_notice`)였다.

   더 나쁜 자리가 하나 있었다 — 등록 성공 알림이 자산군을 가리지 않고
   「조건 도달 시 자동 실행됩니다」라고 말했다. 이 자산군에서는 조건이 맞아도 주문이
   나가지 않으니 **되지 않는 일을 됐다고 말하는 것**이다(§178).

   ★막지 않는다★ 등록도 조건 감시·기록도 실제로 되는 일이다 — 사실만 먼저 적는다.
   ★판정은 한 벌이다★ `isLiveOrderBlockedAssetClass` 를 그대로 쓴다.
   ────────────────────────────────────────────────────────────────────────── */

/**
 * 폼 맨 위(계좌를 고른 직후)에 적는 전문. 주문이 나가는 자산군이면 `null`.
 *
 * 계좌 목록·전략마켓 문구를 베끼지 않는다 — 지금 고객은 **이 계좌로 전략을 등록하려는**
 * 참이다. 잔고 이야기도 템플릿 이야기도 그 자리에서는 뜻이 없다.
 */
export function scheduledFormLiveOrderBlockedNotice(
  assetClass?: string | null,
): LiveOrderBlockedNotice | null {
  if (!isLiveOrderBlockedAssetClass(assetClass)) return null;
  return {
    mark: LIVE_ORDER_BLOCKED_MARK,
    text:
      '지금 고른 계좌는 국내 선물·옵션입니다 — 이 자산군은 지금 주문이 증권사로 전송되지 ' +
      '않습니다(모의투자로 켜셔도 같습니다). 등록과 조건 감시·기록은 실제로 되지만, ' +
      '조건이 맞아도 주문은 나가지 않고 체결내역에도 아무것도 남지 않습니다. ' +
      '검증이 끝나면 알려 드립니다.',
  };
}

/**
 * 등록이 성공한 뒤 띄우는 알림 본문.
 *
 * 국내 선물·옵션에는 「실행됩니다」를 빼고 무엇이 되고 무엇이 안 되는지 갈라 적는다.
 *
 * ★컴플라이언스 — 「자동 실행」을 쓰지 않는다(2026-09-25 · 소스로 셌다 · 추측 0건)★
 * 이 자리는 여태 「조건 도달 시 **자동 실행**됩니다」였다. CLAUDE.md 절대 원칙은
 * 「'자동매매' 금지 → '시스템 트레이딩'」이고, 예약매매는 고객이 **제 손으로 등록하고
 * 사전동의에 서명한** 경로다(`app/scheduled-new.tsx`) — 우리가 알아서 매매한다는 말로
 * 읽히면 일임·자동매매로 읽힌다.
 * ★PC 는 이미 이 말을 쓰지 않는다★ 같은 흐름의 등록 성공 토스트가
 * `alpha-desktop/src/lib/liveOrderBlockedNotice.strategyCreatedText` 이고 그 문장은
 * 「전략 등록 완료 — <종목> · 조건 도달 시 **시스템트레이딩 실행**」이다. 폰만 남아
 * 있었다 — 앞 회차들이 이 갈래를 「종전 문장 그대로」로 두고 갔기 때문이다.
 * ★뜻은 한 글자도 넓히지 않는다★ 조건이 맞으면 주문이 나간다는 사실 그대로고,
 * 낱말만 두 앱이 이미 쓰는 「시스템트레이딩」으로 바꾼다(폰 `marketplace.ts:200` 등).
 */
export function scheduledCreatedText(assetClass?: string | null): string {
  if (!isLiveOrderBlockedAssetClass(assetClass)) {
    return '예약 매매 전략이 등록되었습니다.\n조건 도달 시 시스템트레이딩으로 실행됩니다.';
  }
  return (
    '예약 매매 전략이 등록되었습니다.\n' +
    '다만 국내 선물·옵션은 지금 주문이 증권사로 전송되지 않습니다(모의투자로 켜셔도 같습니다) — ' +
    '조건이 맞으면 감시·기록은 되지만 주문은 나가지 않고 체결내역에도 아무것도 남지 않습니다.'
  );
}
