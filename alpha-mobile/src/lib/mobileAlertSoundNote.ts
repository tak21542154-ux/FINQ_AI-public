/**
 * ★폰 「시스템」 탭 「기본 설정 › 알림설정 [소리]」 가 ⟪켜진 채⟫ 서 있는데
 *   이 앱에는 소리를 내는 자리가 0곳이다 — 그 사실을 그 자리에서 말한다★
 * (2026-10-08 · 조각 `ᵈʳᵛ-ᵐᵒᵇᵃˡʳᵗˢⁿᵈ`)
 *
 * ★PC 는 같은 거짓말을 2026-10-08 에 고쳤고 폰은 0파일이었다★
 * `alpha-desktop/src/lib/envBasicToggleEntry.ts`(조각 `ᵈʳᵛ-ᵉⁿᵛᵈᵉᵃᵈᵗᵒᵍ` · `dc959e394`)
 * 가 PC 환경설정의 같은 토글에 같은 말을 붙였다. 그 회차는 「폰·웹·어드민·카페24
 * 0파일」 로 닫혔고, 폰의 같은 칸은 ★그대로 켜진 채 남았다★.
 *
 * ★★§178 — 지어낸 문제가 아니다. 폰 소스로 셌다(추측 0건 · 2026-10-08)★★
 *
 * ⑴ ★칸은 있고 기본값이 ⟪켜짐⟫ 이다★
 *    · `src/store/settings.ts:47` `alertMode: boolean` · 같은 파일 `:75` 기본값 `true`.
 *    · 화면도 `useState(true)` 로 시작한다(`app/(tabs)/system.tsx:112`).
 *    ⟹ ★아무것도 안 고친 고객 전원★ 이 크림슨으로 켜진 [소리] 를 본다.
 *
 * ⑵ ★그 값을 읽는 자리가 0곳이다★ `alpha-mobile` 전체(`.ts`·`.tsx` · node_modules
 *    제외)에서 `alertMode`·`alert_mode` grep → ★8건★ 이고 그 여덟은
 *    ⟪선언 2줄(`settings.ts:47`·`:75`) + 화면의 상태 1줄(`:112`) + 읽어오기 1줄(`:205`)
 *    + 저장 1줄(`:278`) + 토글 생김새·손잡이·글자 3줄(`:496`~`:499`)⟫ 뿐이다.
 *    ★토글 밖에서 이 값을 보는 코드가 한 줄도 없다★.
 *
 * ⑶ ★그리고 ⟪소리⟫ 자체가 0건이다 — 토글의 병이 아니라 기능이 아직 없다★
 *    `alpha-mobile` 전체에서 `expo-av`·`expo-audio`·`Audio.Sound`·`playAsync`·
 *    `new Audio`·`Vibration`·`Haptics` grep → ★0건★ ·
 *    `*.mp3`·`*.wav`·`*.ogg`·`*.m4a` 에셋 → ★0개★ (`package.json` 포함해 셌다).
 *    ⟹ 체결·손절이 나도 ★이 앱은 영원히 조용하다★.
 *
 * ⑷ ★서버로 가지도 않는다★ 이 폼의 값은 `saveSystemSettings` 로 ⟪이 폰
 *    AsyncStorage⟫ 에만 남는다(`src/lib/systemFormScope.ts` 머리말에 실측 근거) —
 *    그래서 「서버가 쓴다」 고 말하지 않는다(§178).
 *
 * ★그래서 고객이 겪던 일★ 화면을 보고 있지 않을 때 체결·손절을 알아차릴 수단이
 * 이 앱 안에 없는데, 켜진 [소리] 가 ⟪있다⟫ 고 말하고 있었다. 고객은 소리를 기다리며
 * 화면을 떠났다.
 *
 * ★여기서 기능을 만들지 않는다(§178)★ 소리를 울리게 하는 것은 ⟪어느 사건에 ·
 * 어떤 소리로 · 장중에 몇 번까지⟫ 를 정하는 일이고 체결 스트림에 손을 대야 한다 —
 * 고객이 ⟪듣는⟫ 것이라 사람이 한 번 정할 몫이다(BACKLOG `ᵈʳᵛ-ᵉⁿᵛᵈᵉᵃᵈᵗᵒᵍ` ㊀).
 * ★토글을 지우거나 잠그지도 않는다★ 고객이 고른 값을 버리는 일이고, 소리가 생기면
 * 그때 쓰이는 칸이다.
 *
 * ★대신 ⟪실제로 있는 길⟫ 을 가리킨다★ 화면 밖에서 알림을 받는 길이 이 앱에
 * 하나 있다 — 홈 탭의 「🔔 알림 채널 연결」 → 「알림 채널 관리」(텔레그램·디스코드·
 * 슬랙 · `app/alert-channels.tsx` · 홈에서 들어가는 자리가 `app/(tabs)/index.tsx:403`).
 * ★없는 길을 가리키지 않는다★ 그 화면과 그 문이 둘 다 소스에 있는 것을 세어 확인했다.
 *
 * ★모르면·사실과 맞으면 침묵한다★ [소리] 를 ⟪끈⟫ 고객에게는 ⟪조용한 앱⟫ 이
 * 맞는 사실이므로 ★0픽셀★ 이다 · 칸을 안 넘기면(`undefined`·`null`) 0픽셀이다.
 *
 * ★몇 줄로 접히는지 쟀다(§178)★ `python .ai-team/measure-wrap-lines.py 336 11 …`
 * (폭 셈 — 360dp 기기 · `ScrollView` 가로 패딩 0 · 이 줄 `paddingHorizontal:
 * Spacing.lg`(12)×2 ⟹ 336) ::
 *   본문(93자) 100% ★3줄★ · 115% 3줄 · 130% 3줄 · 145% ★4줄★
 *   손잡이(34자) 100% 1줄 · 115% 1줄 · 130% ★2줄★ · 145% 2줄
 * ⟹ ★네 배율 다 여러 줄이다★ — 그래서 ⟪맨 `lineHeight` 를 안 적는다⟫. 맨 값을
 *   적으면 RN 이 그것만 배율로 안 곱해 줄이 붙는다(`lib/scaledLineHeight` 머리말) ·
 *   안 적으면 자연 줄상자가 배율만큼 같이 커진다(`systemFormScopeLineHeight` 가
 *   `scopeNoticeTitle` 에서 같은 결론을 적어 둔 그 자리다). 이 화면 StyleSheet 의
 *   맨 `lineHeight` 는 ★여전히 0건★ 이고 시험이 그 0 을 박는다.
 */

/** 화면 밖에서 알림을 받는, **이 앱에 실제로 있는** 길 하나. */
export const MOBILE_ALERT_SOUND_CHANNEL_PATH = '홈 › 🔔 알림 채널 연결';

/** 그 길의 라우트 — 손잡이가 실제로 가는 곳(`app/alert-channels.tsx`). */
export const MOBILE_ALERT_SOUND_CHANNEL_ROUTE = '/alert-channels';

export interface MobileAlertSoundNoteInput {
  /** 「기본 설정 › 알림설정 [소리]」 토글. */
  alertMode?: boolean | null | undefined;
}

export interface MobileAlertSoundNote {
  /** 무엇이 실제로 일어나는가. */
  body: string;
  /** 눌러서 갈 곳을 적은 손잡이 글자. */
  cta: string;
}

/**
 * 켜 둔 고객에게만 할 말. 끈 고객·모르는 회에는 `null`(0픽셀).
 *
 * ★[적용] 을 막지 않는다★ 서버가 거절하는 값이 아니다(서버로 가지도 않는다) —
 * 막으면 ⟪될 일을 못 하게⟫ 된다. 말만 한다.
 */
export function mobileAlertSoundNote(
  s: MobileAlertSoundNoteInput,
): MobileAlertSoundNote | null {
  if (s.alertMode !== true) return null;
  return {
    body:
      '「알림설정 [소리]」 가 켜져 있지만 이 앱에는 소리를 내는 자리가 0곳 입니다 — ' +
      '체결·손절에 소리가 나지 않으니 화면을 보고 있지 않을 때는 알아차릴 수 없습니다.',
    cta: `화면 밖에서 받으려면 ${MOBILE_ALERT_SOUND_CHANNEL_PATH} 을 쓰세요`,
  };
}

export default mobileAlertSoundNote;
