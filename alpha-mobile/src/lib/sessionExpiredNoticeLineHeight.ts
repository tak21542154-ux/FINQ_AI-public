/**
 * ★「로그인 유지 기간이 지나 자동으로 로그아웃되었습니다」 상자의 줄 높이★
 *
 * ★이 줄이 붙으면 고객이 무엇을 잃나★
 * 세션이 끝나면 `app/_layout.tsx` 가 고객을 로그인 화면으로 밀어내는데, 그 회에
 * **왜 여기로 왔는지**를 말하는 자리가 이 상자 하나뿐이다
 * (`sessionExpiredNotice` · `lib/sessionExpiryRedirect`) ::
 *   「로그인 유지 기간이 지나 자동으로 로그아웃되었습니다. 다시 로그인해 주세요.」
 * ★이 문장의 일이 「계정에 문제가 생긴 것이 **아니다**」를 알리는 것이다★ — 안 읽히면
 * 고객은 쓰던 중에 앱이 멋대로 튕긴 줄로 읽고, 멀쩡한 계정을 지우거나 문의를 넣는다
 * (그 파일 머리주석이 적어 둔 그대로다).
 *
 * ★줄 높이는 배율과 같이 안 커진다★ RN 은 `fontSize` 만 시스템 글씨 배율로 곱하고
 * `StyleSheet` 의 `lineHeight` 는 **안 곱한다**(`lib/scaledLineHeight` 머리주석).
 * 이 자리는 fs **13**(날수) / lh **19** 라 밑수가 **1.4615** 다 ::
 *   115% **1.2709** · 130% 1.1243 · 145% **1.0080**.
 * 한글(Noto Sans KR)의 자연 줄상자 1.3 을 **115% 에서 이미** 밑돈다.
 * ★이 밑수는 `measure-lineheight-ratio.py` 의 「1.4545 띠 22곳」 목록에 **없다**★
 *   1.4615 는 다른 띠다 — 그 목록만 보고 「고칠 것이 없다」고 읽지 마라.
 *
 * ★★사본이 **하나**다 — `backendReadyNoteLineHeight` 에 칸을 늘리지 않았다★★
 * 바로 아래 형제 `dbDownText` 와 fs·lh·밑수가 **같지만** 글귀가 오는 곳이 다르다 ::
 *   `dbDownText` ← `backendReadyNote(backendReady)` 의 `db-down` 판정(두 화면 사본 둘)
 *   `expiredText` ← `sessionExpiredNotice(params)` 의 `expired` 칸(**이 화면 하나**)
 * `app/signup.tsx` 에 `expiredText` 는 **0건**이다(셌다). 글귀 갈래가 다르면 줄 수도
 * 따로 재야 하므로 한 벌도 따로 둔다 — 그쪽 한 벌 머리주석이 그렇게 적어 두었다.
 *
 * ★★글귀 갈래가 «둘 이상일 줄 알았는데 **하나**였다» — 세어서 적는다(§178)★★
 * BACKLOG 항목은 「돌려줄 수 있는 글을 **전부 꺼내** 가장 긴 것으로 재라」고 적었다.
 * 소스를 열어 보니 `sessionExpiredNotice` 가 돌려주는 것은
 * **`SESSION_EXPIRED_NOTICE` 한 상수 아니면 `null`** 이다 — 갈래가 **하나**다
 * (`expired` 칸이 `'1'` 인가만 본다 · 리다이렉트 `next` 는 **글귀를 안 가른다**).
 * ★「가장 긴 갈래」를 고를 일이 없었다 — 「전부」가 하나였다.★
 * 그리고 화면은 그 글귀에 앞머리를 **한 글자도 안 붙인다**(`{expiredNotice}` 단독) —
 * 형제 `dbDownText` 가 「🔴 지금은 로그인할 수 없습니다 — 」를 앞에 붙이는 것과 다르다.
 * 그래서 재는 문장은 그 상수 **42자** 그대로다.
 *
 * ★★폭은 **270px** — 형제와 같다는 것을 «선언을 열어 대조해» 확인했다(§178)★★
 *      `KeyboardAvoidingView` `styles.container`(`flex: 1` · padding 0건) → **360**
 *      − `styles.inner` `paddingHorizontal: **32**` ×2 → **296**
 *        (★signup 의 `Spacing.lg`(12) 가 아니다 — 그 화면은 310 이다★)
 *      − `styles.formArea` `gap: 12` → **296** (세로 gap 이라 폭을 **0** 깎는다)
 *      − `styles.expiredBox` `paddingHorizontal: 12`×2 → 272
 *      − 같은 스타일 `borderWidth: 1` **양쪽**×2 → **270**
 *   `expiredBox` 와 `dbDownBox` 두 선언을 줄 단위로 견주니 **색 두 줄만 다르고**
 *   `paddingVertical: 10` · `paddingHorizontal: 12` · `borderWidth: 1` · `borderRadius: 10`
 *   · `marginBottom: 14` 가 **글자까지 같았다** — 그래서 270 이 그대로 맞는다.
 *   `expiredText` 자신은 padding·border·flex 가 **0건**이고 형제 아이콘도 **0개**다.
 *
 * ★★«여러 줄이 되는가» 를 쟀다 — 형제(93자)보다 **짧아서 줄 수가 다르다**★★
 * `.ai-team/measure-wrap-lines.py 270 13 "<만료 42자>"` ::
 *   100% 글자폭 414.0px → 줄 word **2** · char 2 · 115% 478.0 → **2** · 2 ·
 *   130% 550.0 → **3** · 3 · 145% 584.0 → 3 · 3
 * ★즉 100% 에서 이미 **두 줄**이고 130% 부터 세 줄이다★ — 붙기 시작하는 115% 에서
 * 이미 여러 줄이므로 결함이 실재한다. ★형제 `dbDownText` 의 「100% 네 줄 · 130% 다섯
 * 줄」을 **베끼면 틀린다**★ 폭은 같아도 문장이 42자 대 93자다.
 *
 * ★`fontSize` 가 **날수 13** 이다 — 토큰이 아니다★
 * `FontSize.base` 도 13 이지만 소스는 `fontSize: 13` 을 그대로 적어 두었다 —
 * ★토큰을 고쳐도 이쪽은 안 움직인다★ 이 조각은 그 날수를 **안 바꿨다**.
 *
 * ★★이 화면은 ScrollView 가 **0건**이다 — 밀리면 버튼을 «못 누른다»★★
 * `KeyboardAvoidingView` → **`View`** `inner`(`justifyContent: 'center'`) 다.
 * 이 상자가 130% 에서 세 줄로 늘면 아래 [로그인]·[가입하기] 가 그만큼 내려가는데
 * **스크롤로 따라갈 수 없다**. ★줄 높이를 키우는 이 조각이 그 밀림을 한 픽셀 더
 * 만든다는 사실을 숨기지 않는다(§178)★ — 붙어서 못 읽히는 것보다 낫다고 판단했으나,
 * 실기기에서 버튼이 화면 밖으로 나가는지는 **아직 못 쟀다**(BACKLOG 실측 항목).
 *
 * ★같이 안 고친 자리(§178)★ 이 화면에 남는 고정 줄높이는 둘이다 ::
 *   `logoAlpha` — **한 줄짜리 로고 「α」**(fs 88 / lh 96) · 여러 줄이 될 일이 0건이다.
 *   `disclaimerText` — **다른 띠**(fs `FontSize.xxs` / lh 16)이고 줄바꿈 표식으로 줄을
 *     직접 끊는다 — 줄 수를 따로 재야 한다.
 *
 * ★값을 StyleSheet 에 다시 적지 않는다★ 두 곳에 적으면 갈린다 — 시험이 못 박는다
 * (`sessionExpiredNoticeLineHeight.test.ts`).
 */

/**
 * 세션 만료 안내 상자의 본문 줄 높이 — 폭 **270px** · fs **13**(날수) · 밑수 1.4615.
 *
 * ★한 벌이 한 자리뿐인 이유★ 이 화면의 다른 고정 줄높이(`logoAlpha`·`disclaimerText`)
 * 는 밑수·글귀 갈래가 달라 **따로 재야 한다**. 늘리려면 그 자리의 폭·줄 수를 따로
 * 재고 적어라. 형제 `dbDownText` 의 한 벌(`backendReadyNoteLineHeight`)과도 섞지 마라 —
 * 그쪽은 **두 화면 사본 둘**이 같이 보는 값이다.
 */
export const SESSION_EXPIRED_NOTICE_LINE_HEIGHTS = {
  expiredText: 19,
} as const;

export default SESSION_EXPIRED_NOTICE_LINE_HEIGHTS;
