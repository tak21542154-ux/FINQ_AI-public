/**
 * liveOrderBlockedNotice — 웹 트레이딩 ⟪왼쪽 기둥 계좌 목록⟫ 이 **주문이 아예
 * 전송되지 않는 계좌**를 그 사실과 함께 적게 한다 (순수 · 웹)
 *
 * ★왜 있나 — 2026-10-16 에 소스로 셌다(§178 · 추측 0건)★
 * 국내 선물·옵션(`kr_futures`·`kr_options`)은 주문이 증권사까지 **나가지 않는다** —
 * `app/adapters/kis_derivatives_broker.py:42` 의 `_LIVE_ORDER_ENABLED = False` 가
 * `_place()` 의 POST 앞에서 막고 `"…(주문 미전송)"` 을 돌려준다. 모의도 같다
 * (`is_mock` 은 TR id 만 고르고 그 차단문은 `is_mock` 을 보지 않는다).
 *
 * ★그 사실이 웹에 ⟪0글자⟫ 였다★ `git grep kr_futures|kr_options|미전송 --
 * alpha-web-trading/src` ⇒ **0건**. 그런데 이 패널은 PC·폰과 **같은 한 라우트**
 * (`GET /api/instances`)를 읽고, 그 응답의 `asset_class`(`instances.py:207`)에는
 * `kr_futures`·`kr_options` 가 그대로 실린다 — PC 에서 만든 KIS 선물옵션 계좌가
 * 웹 목록에 뜨고, [시작] 토글까지 그대로 눌린다. 웹만 쓰는 고객이 보는 것은
 * 초록 「실행중」 과 평가금액뿐이었다.
 * ★게다가 이름표도 틀렸다★ 이 패널의 표는 다섯 칸이라
 * (`ASSET_LABELS[inst.asset_class] ?? inst.asset_class`) 그 계좌의 뱃지에
 * 내부 코드 `kr_futures` 가 **영문 그대로** 찍혔다.
 *
 * ★새 어휘·새 판정을 0개 지었다★ 글자와 판정은 이미 제품에 있는 것을 옮겼다 ::
 *   · 자산군 이름 일곱 칸 → `alpha-desktop/src/lib/assetClassLabel.ts` ·
 *     `alpha-mobile/src/lib/assetClassLabel.ts` ·
 *     `alpha-backend/app/services/asset_class_label.py` 와 **같은 글자**.
 *   · 표식 `⊘` 과 전문 → `alpha-desktop/src/lib/liveOrderBlockedNotice.ts` 의
 *     `LIVE_ORDER_BLOCKED_MARK`·`liveOrderBlockedNotice()` 와 **한 글자도 같다**
 *     (폰은 `alpha-mobile/src/lib/liveOrderBlockedNotice.ts`). 같은 사실을 세
 *     기기가 다른 말로 하면 안 된다.
 *
 * ★[시작] 을 막지 않는다★ 이 자산군은 broker 가 **붙는다** — 시세·잔고 조회와
 * 전략 가동(조건 감시·기록)은 실제로 된다. 막히는 것은 주문 전송 하나뿐이라,
 * 막으면 되는 일까지 못 하게 하는 것이고 화면이 사실보다 넓게 말하는 것이 된다(§178).
 *
 * `_LIVE_ORDER_ENABLED` 가 열리면 이 파일의 집합에서 그 자산군을 **빼면** 두 자리
 * (뱃지 표식 · 줄 밑 전문)가 함께 조용해진다.
 */

/** 화면에 적을 자산군 이름 — PC·폰·백엔드 `ASSET_CLASS_NAMES` 와 같은 일곱 칸. */
export const ASSET_CLASS_NAMES: Record<string, string> = {
  stock: "국내주식",
  us_stock: "해외주식",
  crypto: "코인 KR",
  spot: "코인 현물",
  futures: "코인 선물",
  // 웹에서 만들 수는 없지만 **서버가 돌려주는** 것(PC 에서 만든 KIS 선물옵션 계좌).
  kr_futures: "국내 선물",
  kr_options: "국내 옵션",
};

/**
 * 화면에 적을 자산군 이름. 모르면 **지어내지 않고** 받은 값을 그대로 적는다(§178).
 * 값이 아예 없으면 빈 문자열 — 부르는 쪽이 「뱃지를 안 세운다」를 고를 수 있어야 한다.
 */
export function assetClassLabel(ac?: string | null): string {
  const id = typeof ac === "string" ? ac.trim() : "";
  if (!id) return "";
  return ASSET_CLASS_NAMES[id.toLowerCase()] ?? id;
}

/** 실전·모의를 가리지 않고 주문이 전송되지 않는 자산군(`_LIVE_ORDER_ENABLED=False`). */
const LIVE_ORDER_BLOCKED = new Set(["kr_futures", "kr_options"]);

/** 목록을 훑을 때 눈에 걸리는 표식 — PC·폰과 같은 글자다. */
export const LIVE_ORDER_BLOCKED_MARK = "⊘";

export interface LiveOrderBlockedNotice {
  mark: string;
  /** 줄 아래 한 줄로 펴는 전문 — 마우스를 올려야만 보이면 못 본다. */
  text: string;
}

/** 이 자산군은 주문이 전송되지 않는가. 모르면 `false`(넓혀 말하지 않는다). */
export function isLiveOrderBlockedAssetClass(ac?: string | null): boolean {
  const id = typeof ac === "string" ? ac.trim().toLowerCase() : "";
  return LIVE_ORDER_BLOCKED.has(id);
}

/**
 * 계좌 한 줄의 고지. 주문이 나가는 자산군이면 **아무 말도 하지 않는다**(`null`).
 *
 * 상태(실행중/중지)도 모의 여부도 결과를 바꾸지 않는다 — 이건 그 계좌의 **성질**이다.
 * 문구는 PC `liveOrderBlockedNotice()` 와 한 글자도 같다.
 */
export function liveOrderBlockedNotice(ac?: string | null): LiveOrderBlockedNotice | null {
  if (!isLiveOrderBlockedAssetClass(ac)) return null;
  return {
    mark: LIVE_ORDER_BLOCKED_MARK,
    text:
      "국내 선물·옵션은 지금 주문이 증권사로 전송되지 않습니다 — 모의투자로 켜셔도 같습니다. " +
      "시세·잔고 조회와 전략 가동(조건 감시·기록)은 되지만, 조건이 맞아도 주문은 나가지 않고 " +
      "체결내역에도 아무것도 남지 않습니다. 검증이 끝나면 알려 드립니다.",
  };
}
