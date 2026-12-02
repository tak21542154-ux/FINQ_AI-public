/**
 * 환경설정 「매수전략 설정 › 연속 차수 매수금지」 를 **[사용]** 으로 켠 고객에게,
 * 그 값이 **어디에서도 실리지 않는다**는 사실을 [적용] 전에 말한다.
 * (2026-10-09 · 조각 `ᵈʳᵛ-ᵉⁿᵛᶜᵒⁿˢᵉᶜ`)
 *
 * ★지어낸 문제가 아니다 — 소스로 셌다(추측 0건 · 2026-10-09)★
 *
 * ⑴ ★저장소에 칸이 있고 모달이 그것을 고친다★
 *    `useEnvSettingsStore.ts:29` `blockConsecutive: boolean // 연속 차수 매수금지` ·
 *    기본값 `false`(같은 파일 69줄) · `EnvSettingsModal.tsx:309` 의 [사용]/[미사용] 토글.
 *
 * ⑵ ★그런데 그 값이 ⟪서버로 가는 자리⟫ 가 0곳이다 — 전수로 셌다★
 *    `alpha-desktop/src` 전체에서 `blockConsecutive` grep → **선언 2줄 + 모달 토글 1곳 +
 *    전략 폼의 초기값 1곳**뿐이다. 그 넷째가 이것이다 ::
 *      `StrategyForm.tsx:518` `const [optCont] = useState(!env.blockConsecutive)`
 *    그리고 `optCont` 를 읽는 자리는 **제 단추의 색(`className`) 하나**다 — 등록
 *    페이로드에 들어가는 자리가 **0곳**이다(`createScheduled` 본문 전부 확인).
 *
 * ⑶ ★예약전략 엔진에는 그런 개념이 아예 없다★
 *    다음 차수 진입을 가르는 것은 `scheduled_strategy_engine.py:3108 _dca_should_add`
 *    하나이고, 그 함수가 보는 것은 ⟪DCA 활성 · 남은 차수 · **직전 체결가 대비
 *    `dca_drop_pct` 하락**⟫ **셋뿐**이다. 「연속 차수」 를 막거나 푸는 칸이 0개다.
 *    · `app/api/routes/settings.py:32 consecutiveBuyBlock` 은 **서버에 칸만 있고**
 *      PC 가 그 라우트로 이 값을 보내는 자리가 0곳이다.
 *    · `engine/buy_strategy.py:37 consecutive_buy_block` 은 **다른 엔진**(예약전략이
 *      아닌 구 경로)이고, PC 의 네 등록 경로는 전부 `createScheduled` 로만 간다.
 *    · `strategy_main_sub.py:47 no_consecutive_buy` 도 **다른 라우트**다 —
 *      `backend.ts:2409` 에 타입만 있고 **그 값을 넣어 부르는 자리가 0곳**이다.
 *
 * ★고객이 겪는 일★ 「연속 차수 매수금지 [사용]」 은 ⟪물타기가 연달아 터지지 않게
 * 막아 두었다⟫ 로 읽힌다 — 물타기는 차수마다 금액이 배수로 커지는 자리라 **돈이 가장
 * 빨리 나가는 칸**이다. 그런데 그 토글은 서버로 가지 않고, 엔진은 ⟪하락폭만큼
 * 떨어지면⟫ 그대로 다음 차수를 산다. 켜 둔 고객에게 그 사실을 적는 자리가 **0곳**이었다.
 *
 * ★기능을 여기서 만들지 않는다(§178)★ 「연속 차수」 를 실제로 막으려면 ⟪무엇을 연속으로
 * 볼 것인가(같은 틱 · N초 · 같은 봉)⟫ 를 정해 엔진의 매수 판정에 문을 하나 더 세워야
 * 하고, 그것은 ⟪돈이 나가는 자리⟫ 다 — 이 레인이 혼자 정할 몫이 아니다. 지금은
 * ★말하는 쪽★ 이 맞다. (칸을 지우는 것도 고객이 켜 둔 값을 버리는 일이라 사람의 판단이다.)
 *
 * ★대신 ⟪실제로 듣는 칸⟫ 을 짚어 준다★ 차수 사이의 간격을 넓히는 유일한 손잡이는
 * 같은 상자 위의 「하락폭」 이다(`dca_drop_pct` — 직전 **체결가** 대비). 이것은 실린다
 * (네 등록 경로 전부 · 엔진 `_dca_should_add` 가 읽는 그 값이다).
 *
 * ★모르면·사실과 맞으면 침묵한다★ [미사용]인 고객에게는 **0픽셀**이다 — 엔진이
 * 연속 차수를 막지 않는 것과 ⟪미사용⟫ 이 **맞는 사실**이기 때문이다. 저장소 기본값이
 * `false` 이므로 ⟪아무것도 안 고친 고객의 화면은 한 글자도 안 바뀐다⟫.
 */

export interface EnvConsecutiveTierSettings {
  /** 환경설정 「매수전략 설정 › 연속 차수 매수금지」 토글. */
  blockConsecutive?: boolean | null | undefined
  /** 같은 상자의 「회차」(`dca_max_tiers`) — 1차뿐이면 물타기 자체가 0회다. */
  maxTiers?: number | string | null | undefined
  /** 같은 상자의 「하락폭」(`dca_drop_pct`) — 실제로 차수를 가르는 그 값. */
  dropPct?: number | string | null | undefined
}

/** 「회차」가 2 이상이어야 물타기(추가 차수)가 아예 일어난다 — 엔진 `_dca_should_add` 첫 줄. */
function dcaCanHappen(s: EnvConsecutiveTierSettings): boolean {
  const tiers = Number(s.maxTiers)
  if (!Number.isFinite(tiers) || tiers <= 1) return false
  const drop = Number(s.dropPct)
  return Number.isFinite(drop) && drop > 0
}

/**
 * [적용] 을 누르기 전에 할 말. 켠 값이 실제 동작과 맞으면 **빈 배열**이다(0픽셀).
 *
 * ★[적용]을 막지 않는다★ 서버가 거절하는 값이 아니다(서버로 가지도 않는다) — 막으면
 * ⟪될 일을 못 하게⟫ 된다. 이 줄은 「회」·「목표선」·「총 매수금액 제한」·「기본설정」
 * 안내와 **같은 상자**에서 말만 한다.
 */
export function envConsecutiveTierNotes(s: EnvConsecutiveTierSettings): string[] {
  // 켠 고객에게만 말한다 — [미사용]은 엔진 동작과 맞는 사실이다.
  if (s.blockConsecutive !== true) return []
  const note =
    `**연속 차수 매수금지 [사용]** 을 켰지만 이 값을 읽는 화면·엔진이 **0곳** 입니다 — 전략 등록 페이로드에 들어가지 않고, 예약전략 엔진은 **「하락폭」만큼 떨어지면 다음 차수를 그대로 매수**합니다(연속 차수를 막는 칸이 엔진에 없습니다).`
  // 물타기가 아예 안 도는 설정(회차 1차·하락폭 0)이면 「하락폭을 넓히라」는 말이 거짓이 된다.
  if (!dcaCanHappen(s)) return [note]
  return [
    note,
    `차수 사이를 넓히려면 위의 **하락폭** 을 키우세요 — 그 값(**직전 체결가** 대비)은 네 등록 경로 전부와 엔진이 **실제로 읽습니다**.`,
  ]
}
