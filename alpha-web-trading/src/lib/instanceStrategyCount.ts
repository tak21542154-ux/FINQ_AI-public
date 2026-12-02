/**
 * instanceStrategyCount.ts — 「계좌」 목록 카드의 ⟪전략 몇 개가 돌고 있는가⟫ 한 줄.
 *
 * ★종전 결함(2026-10-17 에 소스로 셌다 · 추측 0건)★
 *  ⑴ `MultiInstancePanel.tsx` 는 그 줄을 `GET /api/instances` 의 `strategies` 배열
 *    (= `instance_strategies` 매핑표)에서 셌다 — `전략 {running}/{count} 실행중`.
 *  ⑵ ★그 표를 ⟪엔진이 0곳에서 읽는다⟫★
 *    `grep -rn "instance_strategies\|InstanceStrategy" alpha-backend/app/engine` ⇒ ★0건★.
 *    실제로 주문을 내는 것은 `ScheduledStrategy`(예약매매 엔진)다
 *    (`scheduled_strategy_engine.py` 가 `ScheduledStrategy.status` 만 본다).
 *  ⑶ ★그 표에 줄을 넣는 길이 고객 쪽에 0곳이다★ 유일한 입구는
 *    `POST /api/instances/{id}/strategies` 인데 웹·PC·폰 소스에 호출이 ★0건★ 이다
 *    (`grep` 으로 셋을 다 셌다) ⇒ 모든 고객에게 `strategies` 는 ★언제나 빈 배열★ 이다.
 *  ⟹ 그래서 그 줄은 ⟪예약매매 전략을 열 개 돌리는 계좌⟫ 에서도 ★언제나
 *    「전략 0/0 실행중」★ 이었고 진행 바는 늘 0% 였다. ⟪0개 돌고 있다⟫ 는 ★거짓★ 이다.
 *
 * ★이 한 벌이 하는 일★ ⟪엔진이 실제로 쥔 목록⟫(`GET /api/strategies/scheduled`)을
 *  계좌별로 세어 그 자리에 적는다. 그리고 ★모르는 회에는 수를 적지 않는다★ —
 *  미로그인·불러오는 중·받지 못한 회는 `—` 와 사유다(§178).
 *
 * ★「실행중」 이라 단정하지 않는다★ `scheduledStrategyList` 의 머리말이 그 넷
 *  (`STRATEGY_WATCHING_STATUSES`)을 두고 「이 값으로 「실행중」 같은 ⟪단정⟫ 을
 *  적지 않는다」 고 못박아 두었다 — 그래서 이 줄의 낱말은 ★이 앱·PC 가 이미 쓰는
 *  「감시중」★ 이다(새 낱말 0개).
 */
import {
  STRATEGY_LIVE_STATUSES,
  STRATEGY_NOTE_ANONYMOUS,
  STRATEGY_NOTE_FAILED,
  STRATEGY_NOTE_LOADING,
  STRATEGY_WATCHING_STATUSES,
} from "./scheduledStrategyList.ts";

/** 수를 모르는 회에 적는 글자 — 이 앱이 ⟪모름⟫ 에 쓰는 그 기호다(새 기호 0개). */
export const INSTANCE_STRATEGY_COUNT_UNKNOWN = "전략 —";

/** 「감시중」 — PC 전략 상세가 ⟪엔진이 보고 있다⟫ 에 쓰는 그 낱말이다. */
export const INSTANCE_STRATEGY_WATCHING_LABEL = "감시중";

/** 등록된 전략이 0건인 계좌에 적는 글자. ⟪0개가 돌고 있다⟫ 라고 적지 않는다. */
export const INSTANCE_STRATEGY_COUNT_EMPTY = "전략 0건";

/**
 * 서버 목록 라우트의 `.limit(200)` — `scheduled_strategy.py:1824`.
 * 그보다 많이 가진 고객의 수는 ⟪일부만 센 수⟫ 다. 숨기지도 단정하지도 않고
 * ★「이상」★ 을 붙여 그 사실을 그 자리에 적는다.
 */
export const SCHEDULED_LIST_LIMIT = 200;
export const INSTANCE_STRATEGY_COUNT_CAPPED_SUFFIX = " 이상";

export interface InstanceStrategyCountInput {
  loggedIn: boolean;
  loading: boolean;
  failed: boolean;
  /** `GET /api/strategies/scheduled` 응답 날값. */
  raw: unknown;
  /** 이 카드의 계좌 id(화면은 문자열로 쥔다). */
  instanceId: string;
}

export interface InstanceStrategyCountView {
  /** 수를 아는 회인가. 거짓이면 `text` 가 `—` 다. */
  known: boolean;
  /** 줄에 적는 글자. */
  text: string;
  /** 모르는 회의 사유(툴팁). 아는 회는 빈 글자다. */
  reason: string;
  /** 엔진이 지금 보고 있는 줄 수. 모르는 회는 `null`. */
  watching: number | null;
  /** 엔진이 아직 쥔 줄 수(감시 넷 + `paused`). 모르는 회는 `null`. */
  live: number | null;
  /** 200줄 상한에 닿았는가 — 일부만 센 수다. */
  capped: boolean;
  /** 진행 바를 그리는가. 모르는 회·0건에는 거짓이다. */
  barVisible: boolean;
  /** 진행 바 폭. `barVisible` 이 거짓이면 `"0%"`. */
  barWidth: string;
}

const WATCHING = STRATEGY_WATCHING_STATUSES as readonly string[];
const LIVE = STRATEGY_LIVE_STATUSES as readonly string[];

const unknown = (reason: string): InstanceStrategyCountView => ({
  known: false,
  text: INSTANCE_STRATEGY_COUNT_UNKNOWN,
  reason,
  watching: null,
  live: null,
  capped: false,
  barVisible: false,
  barWidth: "0%",
});

/** 계좌 하나의 ⟪전략 몇 개⟫ 를 고른다 (순수). */
export function instanceStrategyCountView(
  input: InstanceStrategyCountInput,
): InstanceStrategyCountView {
  if (!input.loggedIn) return unknown(STRATEGY_NOTE_ANONYMOUS);
  if (input.loading) return unknown(STRATEGY_NOTE_LOADING);
  if (input.failed) return unknown(STRATEGY_NOTE_FAILED);
  // ★배열이 아니면 ⟪받지 못한 것⟫ 과 같다★ 0건으로 단정하지 않는다.
  if (!Array.isArray(input.raw)) return unknown(STRATEGY_NOTE_FAILED);

  const want = String(input.instanceId).trim();
  if (!want) return unknown(STRATEGY_NOTE_FAILED);

  let watching = 0;
  let live = 0;
  for (const item of input.raw) {
    if (!item || typeof item !== "object") continue;
    const o = item as Record<string, unknown>;
    const iid = o.instance_id;
    // 서버는 수로 싣는다(`scheduled_strategy.py:234`). 꼴이 다른 회도 글자로 견준다.
    if (iid === null || iid === undefined) continue;
    if (String(iid).trim() !== want) continue;
    const status = typeof o.status === "string" ? o.status.trim() : "";
    if (LIVE.includes(status)) live += 1;
    if (WATCHING.includes(status)) watching += 1;
  }

  const capped = input.raw.length >= SCHEDULED_LIST_LIMIT;
  const suffix = capped ? INSTANCE_STRATEGY_COUNT_CAPPED_SUFFIX : "";

  if (live === 0) {
    return {
      known: true,
      text: INSTANCE_STRATEGY_COUNT_EMPTY + suffix,
      reason: "",
      watching,
      live,
      capped,
      barVisible: false,
      barWidth: "0%",
    };
  }

  return {
    known: true,
    text: `전략 ${watching}/${live} ${INSTANCE_STRATEGY_WATCHING_LABEL}${suffix}`,
    reason: "",
    watching,
    live,
    capped,
    barVisible: true,
    barWidth: `${(watching / live) * 100}%`,
  };
}
