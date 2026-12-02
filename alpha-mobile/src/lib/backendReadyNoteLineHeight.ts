/**
 * ★「지금은 로그인/가입할 수 없습니다」 상자의 줄 높이 — ★사본이 **둘**인 첫 자리★★
 *
 * ★이 줄이 붙으면 고객이 무엇을 잃나★
 * `backendReadyNote` 가 `db-down` 판정에서만 돌려주는 글귀(`BACKEND_DB_DOWN_NOTE`)가
 * 이 상자에 선다 ::
 *   「서버가 데이터베이스 작업을 끝내지 못했습니다. 고객님 설정 문제가 아닙니다.
 *     잠시 후 다시 시도해 주시고, 계속되면 문의해 주세요.」
 * ★이 문장의 일이 「고객님 **설정 문제가 아니다**」를 알리는 것이다★ — 안 읽히면
 * 고객은 제 아이디·비밀번호를 의심하며 같은 화면을 반복해 두드린다. 그리고 이 상자는
 * **DB 가 죽어 있는 회에만** 뜨므로, 붙어서 못 읽히면 고객이 그 사정을 알 길이 0개다.
 *
 * ★줄 높이는 배율과 같이 안 커진다★ RN 은 `fontSize` 만 시스템 글씨 배율로 곱하고
 * `StyleSheet` 의 `lineHeight` 는 **안 곱한다**(`lib/scaledLineHeight` 머리주석).
 * 이 자리는 fs **13**(날수) / lh **19** 라 밑수가 **1.4615** 다 ::
 *   115% **1.2709** · 130% 1.1243 · 145% **1.0080**.
 * 한글(Noto Sans KR)의 자연 줄상자 1.3 을 **115% 에서 이미** 밑돈다.
 * ★이 밑수는 `measure-lineheight-ratio.py` 의 「1.4545 띠 22곳」 목록에 **없다**★
 *   1.4615 는 다른 띠다 — 그 목록만 보고 「고칠 것이 없다」고 읽지 마라.
 *
 * ★★사본이 둘이라 한 벌을 여기 둔다 — 한쪽만 고치면 두 화면이 갈린다★★
 * `app/signup.tsx` 의 `dbDownText` 와 `app/login.tsx` 의 `dbDownText` 가 fs 13 / lh 19
 * 를 **따로** 갖고 있었다(signup 쪽 `dbDownBox` 주석이 「로그인 화면의 같은 줄과 모양을
 * **한 벌로** 둔다」고 이미 적어 두었다 — 갈리면 안 된다는 것이 코드에 쓰여 있었다).
 * 글귀를 `backendReadyNote` 한 벌에 둔 것과 **같은 꼴**로 높이도 한 벌에 둔다.
 * 시험이 「두 화면이 같은 이름을 부른다」를 못 박는다.
 *
 * ★★폭은 두 화면이 **다르다** — 같은 값일 거라고 적지 않고 따로 셌다(§178)★★
 * ⑴ `app/signup.tsx` → **310px**
 *      `KeyboardAvoidingView`(`{ flex: 1 }` — padding 0건) → **360**
 *      − ScrollView `styles.container` `paddingHorizontal: Spacing.lg`(**12**)×2 → 336
 *      − `contentContainerStyle={{ paddingBottom: 40 }}` → **336**(폭을 **0** 깎는다)
 *      − `styles.dbDownBox` `paddingHorizontal: 12`×2 → 312
 *      − 같은 스타일 `borderWidth: 1` **양쪽**×2 → **310**
 *      ★형제 아이콘이 **0개**다★ — 바로 위 면책 상자(290)와 폭이 다른 이유다.
 * ⑵ `app/login.tsx` → **270px** ★조상 사슬이 아예 다르다★
 *      `KeyboardAvoidingView` `styles.container`(`flex: 1` · padding 0건) → **360**
 *      − `styles.inner` `paddingHorizontal: **32**` ×2 → **296** (★signup 의 12 가 아니다★)
 *      − `styles.formArea` `gap: 12` → **296** (세로 gap 이라 폭을 **0** 깎는다)
 *      − `styles.dbDownBox` `paddingHorizontal: 12`×2 → 272
 *      − 같은 스타일 `borderWidth: 1` ×2 → **270**
 *   `dbDownText` 자신은 두 화면 다 padding·border·flex 가 **0건**이다.
 *
 * ★★«여러 줄이 되는가» 를 두 화면 **따로** 쟀다 — 앞머리가 한 글자 다르다★★
 * signup 「🔴 지금은 **가입**할 수 없습니다 — 」 · login 「🔴 지금은 **로그인**할 수
 * 없습니다 — 」 뒤의 `BACKEND_DB_DOWN_NOTE` 는 글자까지 같다.
 * `.ai-team/measure-wrap-lines.py` ::
 *   signup(폭 310 · **92자**) 100% 870.0px → word **3** · char 3 ·
 *     115% 1003.0 → **4** · 4 · 130% 1157.0 → 4 · 4 · 145% 1228.0 → **5** · 5
 *   login(폭 270 · **93자**) 100% 882.0px → word **4** · char 4 ·
 *     115% 1017.0 → 4 · 4 · 130% 1173.0 → **5** · 5 · 145% 1245.0 → 5 · 5
 * ★즉 login 은 **100% 에서 이미 네 줄**이고, signup 은 115% 부터 네 줄이다★
 * 두 화면 다 붙는 배율(115%)에서 여러 줄이므로 결함이 두 자리 다 실재한다.
 *
 * ★`fontSize` 가 **날수 13** 이다 — 토큰이 아니다★
 * `FontSize.base` 도 13 이지만 두 소스 다 `fontSize: 13` 을 그대로 적어 두었다 —
 * ★토큰을 고쳐도 이쪽은 안 움직인다★(앞 조각의 `FontSize.xs` 와 **반대**다).
 * 이 조각은 그 날수를 **안 바꿨다** — 줄 높이만 배율에 태운다.
 *
 * ★같이 안 고친 자리(§178)★ `app/login.tsx` 의 `expiredText`(세션 만료 안내)도 fs 13 /
 * lh 19 로 **같은 밑수**지만, 글귀가 서버·리다이렉트에서 오는 **다른 갈래**라
 * (`sessionExpiredNotice`) 줄 수를 따로 재야 한다. 이 회차는 손대지 않았다 —
 * BACKLOG 에 따로 적는다.
 *
 * ★값을 StyleSheet 에 다시 적지 않는다★ 두 곳에 적으면 갈린다 — 시험이 못 박는다
 * (`backendReadyNoteLineHeight.test.ts`).
 */

/**
 * `backendReadyNote` 상자의 본문 줄 높이 — **두 화면이 같은 이 값을 본다**.
 * signup 폭 310 · login 폭 **270** · fs **13**(날수) · 밑수 1.4615.
 *
 * ★한 벌인 이유★ 두 화면이 「모양을 한 벌로 둔다」고 코드에 적어 두고도 값을 따로
 * 갖고 있었다. 늘리려면 **두 화면을 같이** 고쳐야 하므로 여기 한 자리만 둔다.
 */
export const BACKEND_READY_NOTE_LINE_HEIGHTS = {
  dbDownText: 19,
} as const;

export default BACKEND_READY_NOTE_LINE_HEIGHTS;
