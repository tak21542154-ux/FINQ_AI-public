/**
 * 환경설정 「기본설정」의 두 토글 — 「알림설정 [소리]」·「주문확인 [사용]」 — 이
 * **읽히는 자리가 0곳**이라는 사실을 [적용] 전에 말한다.
 * (2026-10-08 · 조각 `ᵈʳᵛ-ᵉⁿᵛᵈᵉᵃᵈᵗᵒᵍ`)
 *
 * ★지어낸 문제가 아니다 — 소스로 셌다(추측 0건 · 2026-10-08)★
 *
 * ⑴ ★`alertSound` — 이 앱은 소리를 내는 자리가 0곳이다★
 *    · 저장소에 칸이 있다 — `useEnvSettingsStore.ts:55` `alertSound: boolean // 알림설정[소리]` ·
 *      기본값 `true`(같은 파일 84줄).
 *    · 그 값을 읽는 자리가 **저장소 밖에 0곳**이다. `FINQ_AI` 전체에서
 *      `alertSound`·`alert_sound` grep → **선언 2줄 + 모달 토글 1곳**뿐이다
 *      (`.ts`·`.tsx`·`.py`·`.js`·`.json` 전부 · node_modules 제외).
 *    · ★그리고 소리 자체가 0건이다★ `alpha-desktop` 전체에서 `new Audio`·`AudioContext`·
 *      `createOscillator`·`.play()`·`.mp3`·`.wav`·`.ogg` grep → **0건**.
 *      즉 토글이 아니라 ⟪소리⟫ 가 아직 없다.
 *    ⟹ 기본값이 ⟪켜짐⟫ 이므로 **아무것도 안 고친 고객 전원**이 ⟪체결되면 소리가 난다⟫ 고
 *      읽는다. 화면을 안 보고 있으면 체결·손절을 알아차릴 수단이 이 앱 안에 없는데
 *      크림슨으로 켜진 [소리] 가 있다고 말하고 있었다(§178).
 *
 * ⑵ ★`orderConfirm` — 꺼도 확인창은 그대로 뜬다★
 *    · 저장소에 칸이 있다 — `useEnvSettingsStore.ts:56` · 기본값 `true`.
 *    · 그 값을 읽는 자리가 **0곳**이다(`\borderConfirm\b` grep · PC 는 선언 2줄 + 토글 1곳).
 *      `orderConfirmCapacityWarning`·`orderConfirmAmounts` 는 **이름만 닮은 다른 한 벌**이고
 *      이 값을 보지 않는다.
 *    · 주문 확인창은 ⟪이 값과 무관하게⟫ 언제나 뜬다 — `OrderPanel.tsx:317`(국내·해외주식) ·
 *      `CoinOrderPanel.tsx:450`(코인) · `DerivativesOrderPanel.tsx:172`(파생) 세 자리 모두
 *      `if (!confirm(...)) return` 이 **조건 없이** 서 있다.
 *    ⟹ [사용] 을 끄고 [적용] 을 누른 고객은 「새로운 환경이 설정되었습니다」 를 읽고
 *      다음 주문에서 확인창을 또 만났다 — 왜 안 꺼지는지 적힌 자리가 **0곳**이었다.
 *
 * ★서버로 가지도 않는다★ 이 모달의 값은 `useEnvSettingsStore` 의 `persist`
 * (`name: 'alpha-env-settings-v1'`) 로 **이 PC localStorage** 에만 남는다 — 백엔드
 * `SettingsPayload` 에 `orderConfirm`·`alarmSound` 칸이 있지만 PC 가 그 라우트로
 * 이 값을 보내는 자리가 0곳이다(§178 · 서버가 쓴다고 말하지 않는다).
 *
 * ★여기서 기능을 만들지 않는다(§178)★ 이 조각은 ⟪무엇이 실제로 일어나는가⟫ 만 말한다.
 *  · 소리를 지금 울리게 하는 것은 ⟪어느 사건에 · 어떤 소리로 · 장중에 몇 번까지⟫ 를
 *    정하는 일이고 체결 스트림에 손을 대야 한다 — 별도 조각이다(BACKLOG 에 적어 둔다).
 *  · 주문 확인창을 **끄게 만드는 것은 하지 않는다** — 실자금 주문 앞의 마지막 문이고
 *    이 레인이 혼자 정할 몫이 아니다(CLAUDE.md · 실자금 주문 경로).
 *
 * ★모르면·사실과 맞으면 침묵한다★ 칸을 안 넘기면(`undefined`·`null`) 0줄이고,
 * 「소리」 를 **끈** 고객(앱이 조용한 것과 맞다)과 「주문확인」 을 **켠** 고객(확인창이
 * 뜨는 것과 맞다)에게는 **0픽셀**이다 — 거짓 기대가 없는 자리에서는 말하지 않는다.
 */

export interface EnvBasicToggleSettings {
  /** 환경설정 「기본설정 › 알림설정 [소리]」 토글. */
  alertSound?: boolean | null | undefined
  /** 환경설정 「기본설정 › 주문확인 [사용]」 토글. */
  orderConfirm?: boolean | null | undefined
}

/** 화면 밖에서 알림을 받는, **이 앱에 실제로 있는** 길 하나. */
const TELEGRAM_PATH = '👤 마이페이지 › ✈ 텔레그램 알림 설정'

/**
 * [적용] 을 누르기 전에 할 말. 켠 값이 실제 동작과 맞으면 **빈 배열**이다(0픽셀).
 *
 * ★[적용]을 막지 않는다★ 서버가 거절하는 값이 아니다(서버로 가지도 않는다) — 막으면
 * ⟪될 일을 못 하게⟫ 된다. 이 줄들은 「회」·「목표선」·「총 매수금액 제한」 안내와
 * **같은 상자**에서 말만 한다.
 */
export function envBasicToggleNotes(s: EnvBasicToggleSettings): string[] {
  const notes: string[] = []
  // 켜 둔 고객에게만 말한다 — 끈 고객에게는 ⟪조용한 앱⟫ 이 맞는 사실이다.
  if (s.alertSound === true) {
    notes.push(
      `**알림설정 [소리]** 가 켜져 있지만 이 앱이 **소리를 내는 자리는 0곳** 입니다 — 체결·손절에 소리가 나지 않으니 **화면을 보고 있지 않을 때는 알아차릴 수 없습니다**. 화면 밖에서 받으려면 **${TELEGRAM_PATH}** 를 쓰세요.`,
    )
  }
  // 끈 고객에게만 말한다 — 켠 고객에게는 ⟪확인창이 뜨는 것⟫ 이 맞는 사실이다.
  if (s.orderConfirm === false) {
    notes.push(
      `**주문확인 [사용]** 을 껐지만 이 값을 읽는 자리가 **0곳** 이라 주문 확인창은 **그대로 뜹니다** — 국내·해외주식·코인·파생 네 주문 화면이 **조건 없이** 확인창을 거칩니다(지금은 끌 수 있는 설정이 아닙니다).`,
    )
  }
  return notes
}
