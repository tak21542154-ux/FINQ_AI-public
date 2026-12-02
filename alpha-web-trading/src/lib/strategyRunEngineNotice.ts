/**
 * strategyRunEngineNotice — 웹 「전략」·「서브 전략」 의 [실행] 이 ⟪실행 표시를 저장만
 * 한다⟫ 는 사실을 ★누르기 전·누른 뒤·목록 상태 글자★ 세 자리에서 같게 말하는 한 벌
 * (순수 · 2026-10-17).
 *
 * ★왜 있는가 — 근거는 전부 소스다(2026-10-17 에 셌다 · 추측 0건)★
 *  ⑴ ★이 두 화면의 전략을 읽는 파일이 ⟪한 곳⟫ 뿐이다★
 *    `grep -rln "SUB_STRATEGY\|MAIN_STRATEGY" alpha-backend/app --include=*.py`
 *    ⇒ `app/api/routes/strategy_main_sub.py` ★하나★ 다.
 *    `app/engine`·`app/services` 안에서는 ★0건★ 이다 — 즉 ⟪이 전략을 받아 주문을
 *    내는 엔진⟫ 이 0곳이다.
 *  ⑵ ★[실행] 라우트가 하는 일은 ⟪표시를 저장하는 것⟫ 이다★
 *    `start_main_strategy`(`:275`)·`start_sub_strategy`(`:521`) 는
 *    `settings["status"]="running"` · `started_at` · `is_active=True` 를 쓰고
 *    `{"ok":true,"status":"running"}` 로 끝난다 — 주문 전송이 0줄이다.
 *  ⑶ ★타입을 안 보고 `is_active` 만 보는 자리도 ⟪주문을 내지 않는다⟫★
 *    `ai/ai_scheduler.py:652`(파라미터 최적화 제안) ·
 *    `api/routes/strategy.py:102`(「실행 중인 전략 목록」 조회) 둘뿐이다.
 *  ⑷ ★그런데 화면은 초록으로 ⟪실행중⟫ 이라고 적었다★
 *    `StrategyPanel.tsx` 는 `status === "running"` 에 ★「● 실행중」 + 초록★ 과
 *    [전략실행] 뒤 「✅ 전략 실행」 을 적었고, `SubStrategy.tsx` 는 목록 카드에
 *    ★서버가 준 영문(`running`)을 그대로★ 초록으로 적고 「▶ 전략 실행」 을 띄웠다.
 *    ⇒ 고객은 주문이 나가기를 기다리는데 ★한 건도 나가지 않는다★(§178 정면 위반).
 *  ⑸ ★같은 거짓말을 이 앱이 이미 한 번 닫았다★ 「일반주문」 패널 ⟪전략⟫ 탭이
 *    손박음 전략 둘을 「● 실행중」 이라 적던 것을 `scheduledStrategyList` 가 닫고
 *    ★실제로 도는 예약 매매 목록⟫(`GET /api/strategies/scheduled`)으로 바꿨다.
 *    이 한 벌은 ★그 규율을 남은 두 화면에 잇는다★ — 고객이 갈 자리도 그곳이다.
 *
 * ★무엇을 ⟪하지 않는가⟫★
 *  · 저장·실행을 막지 않는다 — 보내는 본문·라우트가 0글자 바뀌지 않는다. 고객이
 *    적어 둔 설정은 그대로 서버에 남고, 엔진이 붙는 날 그 값이 쓰인다.
 *  · 엔진을 짓지 않는다 — 실자금 주문 경로는 ★소유자 판단★ 이다.
 *  · `fetch`·주문 전송이 이 파일에 0건이다. 판정과 글자만 낸다.
 *
 * ★모르는 것을 적지 않는다(§178)★ 「언제 연동된다」·「곧 된다」 를 한 글자도 적지
 *  않는다 — 일정은 이 레인이 재지 못한다.
 */

/** 이 글자가 가리키는 화면. 둘이 쓰는 단추 이름이 달라 갈라 둔다. */
export type FlagOnlyStrategyKind = "main" | "sub";

/** 화면마다 다른 단추 이름 — 지어내지 않고 지금 화면의 글자를 그대로 쓴다. */
const BUTTON_LABEL: Record<FlagOnlyStrategyKind, string> = {
  main: "전략실행",
  sub: "실행",
};

/**
 * ★고객이 갈 자리★ — 이 앱 안에서 ⟪실제로 도는 전략⟫ 을 보는 곳.
 * `scheduledStrategyList` 가 「일반주문」 패널 ⟪전략⟫ 탭에 세운 그 목록이다.
 */
export const RUN_ENGINE_WHERE_NOTE =
  "지금 돌고 있는 전략은 「일반주문」 패널의 ⟪전략⟫ 탭(내 예약 매매 목록)에서 보실 수 있습니다.";

/** 왜 주문이 안 나가는가 — 한 문장. 세 자리가 ⟪같은 말⟫ 을 쓰도록 상수로 둔다. */
export const RUN_ENGINE_MISSING_REASON =
  "이 전략을 받아 주문을 내는 엔진이 아직 연동되지 않았습니다 — 주문은 한 건도 나가지 않습니다.";

/**
 * ★누르기 전에 말한다★ [실행] 단추 옆에 상시로 서는 줄.
 * (고객이 누른 뒤에야 알게 되면 그 사이 ⟪기다리는 시간⟫ 이 생긴다.)
 */
export function strategyRunEngineNotice(kind: FlagOnlyStrategyKind): string {
  return `⚠ [${BUTTON_LABEL[kind]}] 은 이 전략을 ⟪실행 표시⟫ 로 저장만 합니다 — ` +
    `${RUN_ENGINE_MISSING_REASON} ${RUN_ENGINE_WHERE_NOTE}`;
}

/**
 * ★누른 뒤★ 결과 한 줄. 종전의 「✅ 전략 실행」·「▶ 전략 실행」 자리에 선다.
 * 두 화면이 ⟪한 글자도 다르지 않게⟫ 말하도록 상수로 둔다.
 */
export const RUN_FLAG_STARTED_TEXT =
  `▶ ⟪실행 표시⟫ 로 저장했습니다 — ${RUN_ENGINE_MISSING_REASON}`;

/** ★정지를 누른 뒤★ — 종전 「⏹ 전략 정지」 자리. 표시만 바뀐다는 사실을 함께 적는다. */
export const RUN_FLAG_STOPPED_TEXT =
  "⏹ ⟪실행 표시⟫ 를 내렸습니다 — 이 전략으로는 애초에 주문이 나가지 않았습니다.";

/** 목록·헤더의 상태 글자 색을 고르는 갈래. 화면이 색을 제 손으로 고르지 않는다. */
export type RunStatusTone = "flagged" | "stopped" | "idle";

export interface RunStatusView {
  /** 적을 글자. */
  text: string;
  /** 색 갈래 — ★`running` 에 초록을 주지 않는다★(돌지 않으므로). */
  tone: RunStatusTone;
}

/**
 * 서버가 준 `settings.status` 를 ⟪고객이 읽는 글자⟫ 로 바꾼다.
 *
 * ★`running` 을 「실행중」 이라 적지 않는다★ 그 말은 ⟪주문이 나간다⟫ 로 읽힌다 —
 * 지금 일어나는 일은 ⟪표시가 켜졌다⟫ 뿐이다.
 * ★모르는 값은 지어내지 않는다★ 서버가 처음 보는 말을 주면 그 말을 그대로 적는다
 * (영문이 새더라도 ⟪없는 한국말⟫ 을 만들어 덮지 않는다 · §178).
 */
export function strategyRunStatusView(status: unknown): RunStatusView {
  const raw = typeof status === "string" ? status.trim() : "";
  if (raw === "running") return { text: "● 실행 표시(주문 없음)", tone: "flagged" };
  if (raw === "stopped") return { text: "■ 정지", tone: "stopped" };
  if (raw === "ready" || raw === "") return { text: "◌ 대기", tone: "idle" };
  return { text: raw, tone: "idle" };
}
