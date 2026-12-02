/**
 * ★폰 「시스템」 탭 「매수전략 설정 › 연속 차수 매수금지」 가 ⟪기본값 켜짐⟫ 으로
 *   서 있는데 그 값을 읽는 자리가 0곳이고, 맨 위 안내가 가리키는 「예약 매매」 에도
 *   그 칸이 0개다 — 그 사실을 그 자리에서 말한다★
 * (2026-10-09 · 조각 `ᵈʳᵛ-ᵖʰⁿᶜᵒⁿˢᵉᶜ`)
 *
 * ★PC 는 같은 거짓말을 2026-10-09 `e12227c35` 로 고쳤고 폰은 0파일이었다★
 * `alpha-desktop/src/lib/envConsecutiveTierEntry.ts`(조각 `ᵈʳᵛ-ᵉⁿᵛᶜᵒⁿˢᵉᶜ`) — 이 파일은
 * 그 짝이다. ★다만 폰은 PC 보다 나쁘다★ PC 저장소 기본값은 `false` 라 ⟪켠 고객에게만⟫
 * 말하면 됐는데, 폰은 기본값이 `true` 다 ⟹ ★아무것도 안 고친 고객 전원⟫ 이 켜진
 * 「사용」 을 본다.
 *
 * ★★§178 — 지어낸 문제가 아니다. 폰·백엔드 소스로 셌다(추측 0건 · 2026-10-09)★★
 *
 * ⑴ ★칸은 있고 기본값이 ⟪켜짐⟫ 이다★
 *    · `src/store/settings.ts:36` `blockContinuous: boolean` · 같은 파일 `:56` 기본값 `true`.
 *    · 화면도 `useState(true)` 로 시작한다(`app/(tabs)/system.tsx:89`).
 *    ⟹ 아무것도 안 고친 고객 전원이 「연속 차수 매수금지 [사용]」 을 본다.
 *
 * ⑵ ★그 값을 읽는 자리가 토글 밖에 0곳이다★ `alpha-mobile` 전체(`.ts`·`.tsx` ·
 *    node_modules 제외)에서 `blockContinuous` grep → ★8건★ 이고 그 여덟은
 *    ⟪선언 2줄(`settings.ts:36`·`:56`) + 화면의 상태 1줄(`:89`) + 읽어오기 1줄(`:215`)
 *    + 저장 1줄(`:291`) + 토글 생김새·손잡이·글자 3줄(`:406`~`:409`)⟫ 뿐이다.
 *
 * ⑶ ★「예약 매매」 등록에도 그 칸이 0개다 — 맨 위 안내가 가리키는 그 화면이다★
 *    이 폼의 값은 서버로 가지 않고(`src/lib/systemFormScope.ts` 머리말에 실측 근거)
 *    화면 맨 위 띠가 「실제로 조건을 걸려면 **「예약 매매」에서 등록해 주세요**」 라고
 *    보낸다. 그 말은 같은 상자의 ⟪하락폭·배수·회차⟫ 에는 **맞는다** —
 *    `app/scheduled-new.tsx:1861`~`:1876` 에 「최대 차수」·「하락 트리거」·「차수 배수」
 *    가 있고 `:1201`~`:1203` 이 `dca_max_tiers`·`dca_drop_pct`·`dca_multiplier` 로
 *    싣는다. ★그런데 「연속 차수 매수금지」 는 그 폼에 0건이다★
 *    (`scheduled-new.tsx` 에서 `연속`·`blockContinuous`·`consecutive` grep → 등록
 *    페이로드 0건 · 「3연속」 한 자리는 ⟪주문 최종실패 서킷브레이커⟫ 설명이다).
 *    ⟹ 안내를 따라 「예약 매매」 로 간 고객도 그 금지를 걸 자리가 없다.
 *
 * ⑷ ★엔진에 그런 개념이 아예 없다★ 다음 차수 진입을 가르는 것은
 *    `app/engine/scheduled_strategy_engine.py:3108 _dca_should_add` 하나이고 그 함수가
 *    보는 것은 ⟪DCA 활성 · 남은 차수 · **직전 체결가 대비 `dca_drop_pct` 하락**⟫
 *    ★셋뿐★ 이다. 같은 파일의 `consecutive` ★9건★ 은 전부
 *    `consecutive_failures`(주문 최종실패 서킷브레이커 · `:1589`~`:2074`)로 ★다른
 *    것★ 이다 — 「연속 차수」 를 막거나 푸는 칸이 0개다.
 *
 * ★그래서 고객이 겪던 일★ 물타기는 차수마다 금액이 **배수로 커지는** 자리라 돈이
 * 가장 빨리 나가는 칸이다(엔진 `_execute_dca_add` — `entry_size × 배수^차수`).
 * 그 위에 「연속 차수 매수금지 [사용]」 이 켜져 있으면 ⟪연달아 터지지는 않게 막아
 * 두었다⟫ 로 읽힌다. 실제로는 하락 트리거만큼 떨어지면 다음 차수가 그대로 나간다.
 *
 * ★여기서 기능을 만들지 않는다(§178)★ 「연속 차수」 를 실제로 막으려면 ⟪무엇을 연속으로
 * 볼 것인가(같은 틱 · N초 · 같은 봉)⟫ 를 정해 엔진의 매수 판정에 문을 하나 더 세워야
 * 하고, 그것은 ⟪돈이 나가는 자리⟫ 다 — 레인이 혼자 정할 몫이 아니다(PC 조각
 * `ᵈʳᵛ-ᵉⁿᵛᶜᵒⁿˢᵉᶜ` 에 같은 말이 적혀 있다). ★토글을 지우거나 끄지도 않는다★ 고객이
 * 고른 값을 버리는 일이고, 그 문이 생기면 그때 쓰이는 칸이다.
 *
 * ★★PC 의 둘째 줄 규칙을 그대로 쓰지 않는 사유 — 세어 보고 바꿨다(§178)★★
 * PC 조각은 ⟪같은 상자의 「하락폭」·「회차」 가 물타기가 도는 설정일 때만 둘째 줄⟫ 로
 * 가른다. PC 환경설정 값은 등록 페이로드에 **실제로 실리기 때문**이다(열 칸 · 조각
 * `ᵈʳᵛ-ᵉⁿᵛʰᵃˡᶠˢᵉˡˡ`). ★폰은 그 전제가 거짓이다★ ::
 *   · 이 폼의 「하락폭」·「배수」·「회차」 는 `DropTrigger` 로 그려져 있고 그 손잡이는
 *     `onPress` 가 **없다**(`app/(tabs)/system.tsx:396`~`:402` · 여는 모달이 0곳 —
 *     `src/lib/systemFormScope.ts` 머리말이 센 그 자리다) ⟹ 고객이 **바꿀 수 없다**.
 *   · 그래서 「회차」 는 사실상 기본값 `'1차'` 에 고정이다 ⟹ PC 의 조건(차수 ≥ 2)을
 *     그대로 옮기면 그 둘째 줄은 ★영원히 0픽셀★ 이다(세어 보니 그랬다).
 *   · 게다가 그 세 값은 서버로 가지도 않으므로, 그것을 근거로 「하락폭을 키우라」고
 *     말하면 ⟪가지 않는 칸을 고치라⟫ 는 거짓 안내가 된다.
 * ⟹ 폰에서는 ★실제로 그 값을 거는 자리⟫ 를 가리킨다 — 「예약 매매 등록」 의
 *   「차수 물타기 › 하락 트리거」 다. 그 칸은 실린다(위 ⑶ · `:1202`).
 *
 * ★모르면·사실과 맞으면 침묵한다★ 토글을 ⟪끈⟫ 고객에게는 ⟪엔진이 연속 차수를 막지
 * 않는다⟫ 와 「미사용」 이 **맞는 사실**이므로 ★0픽셀★ 이다 · 칸을 안 넘기면
 * (`undefined`·`null`) 0픽셀이다.
 *
 * ★몇 줄로 접히는지 쟀다(§178)★ `python .ai-team/measure-wrap-lines.py 314 11 …`
 * (폭 셈 — 360dp 기기 · `ScrollView` 가로 패딩 0 · 이 칸 `marginHorizontal:
 * Spacing.lg`(12)×2 · `borderWidth` 1×2 · `padding: Spacing.base`(10)×2 ⟹ 314 ·
 * 형제 칸 `styles.soundNote` 와 ★같은 셈★ 이다) ::
 *   본문(129자) 100% ★4줄★ · 115% 5줄 · 130% 5줄 · 145% ★6줄★
 *   손잡이(47자) 100% 2줄 · 115% 2줄 · 130% 2줄 · 145% 2줄
 * ⟹ ★네 배율 다 여러 줄이다★ — 그래서 ⟪맨 `lineHeight` 를 안 적는다⟫. 맨 값을
 *   적으면 RN 이 그것만 배율로 안 곱해 줄이 붙는다(`lib/scaledLineHeight` 머리말).
 */

import { SCHEDULED_FORM_TITLE, SCHEDULED_NEW_ROUTE } from './scheduledResumeGuide';

/** 차수 사이를 넓히는, **엔진이 실제로 읽는** 칸의 자리. */
export const MOBILE_CONSECUTIVE_TIER_TRIGGER_PATH =
  `${SCHEDULED_FORM_TITLE} › 「차수 물타기 › 하락 트리거」`;

/** 그 칸이 있는 화면의 경로 — 손잡이가 실제로 가는 곳(`app/scheduled-new.tsx`). */
export const MOBILE_CONSECUTIVE_TIER_ROUTE = SCHEDULED_NEW_ROUTE;

export interface MobileConsecutiveTierNoteInput {
  /** 「매수전략 설정 › 연속 차수 매수금지」 토글. */
  blockContinuous?: boolean | null | undefined;
}

export interface MobileConsecutiveTierNote {
  /** 무엇이 실제로 일어나는가. */
  body: string;
  /** 눌러서 갈 곳을 적은 손잡이 글자. */
  cta: string;
}

/**
 * 켜 둔 고객에게만 할 말. 끈 고객·모르는 회에는 `null`(0픽셀).
 *
 * ★[적용] 을 막지 않는다★ 서버가 거절하는 값이 아니다(서버로 가지도 않는다) —
 * 막으면 ⟪될 일을 못 하게⟫ 된다. 이 칸은 형제 칸(`mobileAlertSoundNote`)과 같은
 * 꼴로 말만 한다.
 */
export function mobileConsecutiveTierNote(
  s: MobileConsecutiveTierNoteInput,
): MobileConsecutiveTierNote | null {
  if (s.blockContinuous !== true) return null;
  return {
    body:
      '「연속 차수 매수금지 [사용]」 이 켜져 있지만 이 값을 읽는 화면·엔진이 0곳 입니다 — ' +
      '「예약 매매」 등록에도 그 칸이 없고, 엔진은 「하락 트리거」만큼 떨어지면 ' +
      '다음 차수를 그대로 매수합니다(차수마다 배수로 금액이 커집니다).',
    cta: `차수 사이를 넓히려면 ${MOBILE_CONSECUTIVE_TIER_TRIGGER_PATH} 을 키우세요`,
  };
}

export default mobileConsecutiveTierNote;
