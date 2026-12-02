/**
 * ★회원가입 면책 문장의 줄 높이 — ★형제 아이콘이 폭을 가져가는 첫 자리★★
 *
 * ★이 줄이 붙으면 고객이 무엇을 잃나 — 이것은 **컴플라이언스 정본**이다★
 * `app/signup.tsx` 의 `disclaimerText` 가 말하는 것은 ::
 *   「본 서비스는 투자 자문·일임이 아닌 소프트웨어 도구이며, 모든 주문은 사용자가
 *     사전에 직접 설정·동의한 조건에서만 실행됩니다. 원금 손실 가능성이 있으며,
 *     과거 수익률이 미래 수익을 보장하지 않습니다.」
 * CLAUDE.md 절대 원칙(자문·일임·수익보장 금지)이 **고객에게 글자로 닿는 자리**다.
 * 그리고 [필수] 동의 체크박스 **바로 아래** · [가입하기] 버튼 **바로 위**에 서므로
 * ★돈을 내는 고객이 전원 이 줄을 지난다★. 안 읽히면 고객은 자기가 방금 동의한 것이
 * 「자문·일임이 아닌 소프트웨어 도구」임을 모른 채 가입한다.
 *
 * ★줄 높이는 배율과 같이 안 커진다★ RN 은 `fontSize` 만 시스템 글씨 배율로 곱하고
 * `StyleSheet` 의 `lineHeight` 는 **안 곱한다**(`lib/scaledLineHeight` 머리주석).
 * 이 자리는 fs **11**(`FontSize.xs`) / lh **16** 이라 밑수가 **1.4545** 다 ::
 *   115% **1.2648** · 130% 1.1189 · 145% **1.0031**.
 * 한글(Noto Sans KR)의 자연 줄상자 1.3 을 **115% 에서 이미** 밑돈다.
 * (`.ai-team/measure-lineheight-ratio.py` 를 이 회차에도 **다시 돌렸다** ::
 *  비를 낸 스타일 **129건** · 못 낸 것 1건 · 145% 환산비 1.00 아래 3건 ·
 *  밑수 1.4545 띠 **22곳** — 이 자리가 그 22곳 중 하나였다(`app/signup.tsx:462`).)
 *
 * ★★★폭 **290px** — ★형제 아이콘이 폭을 가져간다(이 시리즈에서 처음이다)★★★
 *   `KeyboardAvoidingView`(`{ flex: 1 }` — padding 0건) → **360**
 *   − ScrollView `styles.container` `paddingHorizontal: Spacing.lg`(**12**)×2 → 336
 *   − `contentContainerStyle={{ paddingBottom: 40 }}` → **336** (★폭을 **0** 깎는다★ ·
 *     높이만 깎는다 — 앞 회차는 여기가 `padding` 이라 폭을 깎았다. **셋째 갈래**다)
 *   − `styles.disclaimer` 의 `padding: 12`×2 → 312
 *   − 같은 스타일 `borderWidth: 1` **양쪽**×2 → **310**
 *   − 같은 스타일 `gap: 6`(`flexDirection: 'row'`) → 304
 *   − ★형제 `<Ionicons name="information-circle-outline" size={14} />` → **290**★
 *   `styles.disclaimerText` 자신은 `flex: 1` 이고 padding·border 가 **0건**이라
 *   남은 **290** 을 그대로 받는다.
 *
 * ★★아이콘 폭 14 를 «size 니까 14» 로 적지 않았다 — 글꼴을 열어 쟀다★★
 * BACKLOG `ᵈʳᵛ-ᵉᵐᵖᵗʸˡʰ²⁹⁰` ⑴ 이 「Ionicons 는 글꼴 글리프라 `size` 와 렌더 폭이 꼭
 * 같지 않다」고 경고했다. `@expo/vector-icons` 의 `Ionicons.ttf` 와 글리프맵을 직접
 * 열어 `information-circle-outline`(U+EC9A)의 **advance** 를 쟀다 ::
 *   size 14 → **14.000** · 16 → 16.000 · 18 → 18.000 · 20 → 20.000.
 * 즉 이 글꼴은 em 정사각이라 advance 가 `size` 와 **정확히 같다**(짐작이 아니라 실측).
 *
 * ★★아이콘은 배율과 같이 **안 커진다** — 그래서 폭 290 이 네 배율에서 그대로다★★
 * `@expo/vector-icons` 의 `create-icon-set.js` 가 `defaultProps` 에
 * **`allowFontScaling: false`** 를 박아 둔다. 이 화면은 그 기본값을 덮지 않는다
 * (`app/signup.tsx` 에 `allowFontScaling` 0건). ★만약 켜져 있었다면 145% 에서
 * 아이콘이 20.3 이 되어 글자 폭이 290 → 284 로 더 좁아졌을 것이다★ — 그것을
 * 「같이 커지겠지」로 적지 않고 소스에서 확인했다(§178).
 *
 * ★★«여러 줄이 되는가» 를 쟀다 — 100% 에서 **이미 네 줄**이다★★
 * 글귀는 서버가 아니라 **앱에 박힌 한 갈래**다(JSX 가 세 줄에 걸쳐 있지만 RN 이
 * 빈칸 하나로 합쳐 **112자** 한 문장이 된다). `.ai-team/measure-wrap-lines.py 290 11` ::
 *   100% 글자폭 890.0 → 줄 word **4** · char **4**
 *   115% 1082.0 → word **5** · char 4
 *   130% 1166.0 → word 5 · char 5
 *   145% 1358.0 → word **6** · char 5
 * ★즉 115%(비 1.2648)면 그 넷~여섯 줄이 **서로 붙는다**★
 *
 * ★폭을 틀리면 줄 수가 바뀐다 — 그것이 290 을 끝까지 센 이유다★
 * 아이콘·`gap` 을 빼먹고 **310** 에서 멈추면 100% 가 **세 줄**로 나온다
 * (145% 도 5 줄). 즉 「100% 에서 이미 붙는다」는 사실 자체가 사라진다.
 * 336·312·310·304 는 이 셈 **중간에** 나오는 수다 — 거기서 멈추지 마라.
 *
 * ★`fontSize` 가 **토큰**(`FontSize.xs`)이다 — 앞 두 회차와 **반대**다★
 * `disclaimerText: { flex: 1, fontSize: FontSize.xs, … }`. 값은 11 이라 같지만
 * **토큰을 고치면 이쪽은 움직인다** — 시험이 `FontSize.xs` 를 글자 그대로 박고
 * 토큰 값이 11 임을 `constants/colors.ts` 에서 함께 잰다.
 *
 * ★같이 안 고친 자리(§178)★ 같은 파일의 `dbDownText`(fs 13 / lh 19 · 밑수 **1.4615**)
 * 는 **다른 띠**고 폭도 다르며(아이콘 형제가 없어 **310**) `app/login.tsx:650` 에
 * **글자까지 같은 사본**이 있다. 한쪽만 고치면 두 화면이 큰글씨에서 갈린다 —
 * BACKLOG 에 사본 둘을 함께 집는 항목으로 세웠다. 이 회차는 손대지 않았다.
 *
 * ★값을 StyleSheet 에 다시 적지 않는다★ 두 곳에 적으면 갈린다 — 시험이 못 박는다
 * (`signupDisclaimerLineHeight.test.ts`).
 */

/**
 * 회원가입 면책 문장 — 폭 **290px** · fs **`FontSize.xs`(11)**.
 * (360 − `container` `paddingHorizontal: Spacing.lg` 12×2
 *      − `contentContainerStyle` **0**
 *      − `disclaimer` `padding` 12×2 − `borderWidth` 1×2
 *      − `gap` 6 − 형제 Ionicons advance **14**)
 *
 * ★한 벌이 한 자리뿐인 이유★ 이 화면의 다른 고정 줄높이(`dbDownText`)는 밑수·폭이
 * 달라 **따로 재야 한다**. 늘리려면 그 자리의 폭·줄 수를 따로 재고 적어라.
 */
export const SIGNUP_DISCLAIMER_LINE_HEIGHTS = {
  disclaimerText: 16,
} as const;

export default SIGNUP_DISCLAIMER_LINE_HEIGHTS;
