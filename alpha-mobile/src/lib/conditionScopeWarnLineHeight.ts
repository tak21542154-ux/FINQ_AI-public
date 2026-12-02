/**
 * ★조건검색 「내 돈이 안 훑였다」 사유 줄의 줄 높이★
 *
 * 이 줄은 **대상에서 빠진 것이 있다**는 것을 말하는 자리다
 * (`app/condition-search.tsx` `styles.scopeWarn` · **열두 곳**). 관심종목을 못 읽은
 * 회, 보유를 못 불러온 회, 멈춰 있어 서버가 **묻지도 않은** 실계좌가 있는 회,
 * 물어보려다 실패한 회, 계좌 목록 자체를 못 읽은 회의 사유가 전부 이 색으로 선다.
 * 글귀는 `lib/watchlistScopeNote.watchScopeNote` 와
 * `lib/holdingsScanScope`(`holdingsScopeFailNotes`·`unaskedLiveScopeNote`·
 * `unaskedLiveResultNote`·`unaskedLiveStopReasons`·`unreachableLiveScopeNote`·
 * `unreachableLiveResultNote`·`paperMissingScanResultNote`)가 만든다.
 *
 * ★왜 이 줄이 고객 가치가 큰가★ 이 줄이 안 읽히면 고객은 결과를 **«다 훑었는데
 * 없다»** 로 읽는다. 실제로는 제 실계좌 보유가 처음부터 대상에서 빠진 것이다 —
 * 조건에 안 걸린 것과 훑지 못한 것을 가르는 자리가 이 줄들뿐이다(§178).
 *
 * ★열두 자리를 한 이름으로 묶는다★ 안쪽 폭이 **열둘 다 같기 때문**이다(아래).
 * 폭이 갈리면 묶지 않는다 — 한쪽만 틀린 채 조용히 따라간다.
 *
 * ★RN 은 `lineHeight` 를 글씨 배율로 곱하지 않는다★ `fontSize` 만 곱해 그린다
 * (`lib/scaledLineHeight` 머리주석). 이 자리를
 * `.ai-team/measure-lineheight-ratio.py` 로 셌다 — **fs 10(`FontSize.xxs`) /
 * lh 15**(비 1.50)이라 145% 환산비가 **1.034** 다. 잘리지는 않지만(1 위다)
 * 한글(Noto Sans KR)의 자연 줄상자 1.3 보다 좁아 윗줄 받침과 아랫줄 첫 획이
 * 붙는다. 배율로는 **116% 어름부터** 1.3 아래로 내려간다(15 / (10 × 1.16) = 1.293).
 *
 * ★안쪽 폭을 소스로 계산했다 — 열두 곳 모두 336px★ 360dp 기기에서 360 −
 * `ScrollView` `contentContainerStyle` 의 `padding: Spacing.lg`(12)×2 다.
 * 앞 여섯(`:963`·`:971`·`:980`·`:989`·`:1000`·`:1008`)은 그 `ScrollView` 의
 * **직계 자식**이다. 뒤 여섯(`:1187`·`:1193`·`:1199`·`:1203`·`:1210`·`:1215`)은
 * 결과 칸 안이지만 그 칸은 **조각(`<>`)만 셋 겹친 것**이라 폭을 깎는 상자가 하나도
 * 없다 :: `{(scanning || result || scanError) && (<>` → `{!scanning && !scanError
 * && result && (<>` → `{result.universe === 'custom' ? (<>` — JSX 조상을 훑어
 * 확인했다(`padding`·`margin`·`borderWidth` 를 가진 `<View>` 0개). 그래서 묶었다.
 * ★같은 칸의 `unsupLine` 은 이 이름에 안 넣었다★ 그쪽은 `unsupBox` 안이라
 * `padding: Spacing.sm`(6)×2 를 더 빼야 해서 폭이 **324px** 다 — 따로 잰다.
 *
 * ★그 줄들이 실제로 여러 줄이 된다 — 한 줄뿐이면 고칠 것이 0개다★
 * 글귀를 **함수를 실제로 불러** 받아 `.ai-team/measure-wrap-lines.py` 로 쟀다
 * (336px · fs 10 · 열 갈래 전부) ::
 *   · 관심종목을 못 읽은 회 78자 — 100% 2줄 → **115% 부터 3줄**
 *   · 묻지 않은 실계좌 한 개 127자 — 100% 3줄 → **115% 부터 4줄**(두 개면 140자)
 *   · 그 계좌를 스캔이 빼고 돈 회 74자 — 100% 2줄 → **130% 부터 3줄**
 *   · 물어보려다 터진 계좌 92자 — 100% 2줄 → **115% 부터 3줄**
 *   · 그 스캔 결과 줄 79자 — 100% 2줄 → **115% 부터 3줄**
 *   · 모의 보유를 못 읽은 회 37자 — 100% 1줄 → **130% 부터 2줄**
 *   · 계좌 보유«만» 못 읽은 회 68자 — 100% 2줄 → **130% 부터 3줄**
 *   · 모의가 빠진 채 돈 스캔 99자 — 100% 3줄 → **145% 4줄**
 *   · 서버가 적어 둔 멈춘 사유 54자 — **100% 부터 2줄**
 *   · 실계좌 보유가 빠진 스캔 41자 — 100% 1줄 → **115% 부터 2줄**
 * 즉 **열 갈래 가운데 여덟이 기본 배율에서도 이미 두 줄 이상**이고, 나머지 둘도
 * 115~130% 에서 두 줄이 된다 — 붙는 자리가 열두 곳 모두에 실제로 있다.
 * 사유 문장(`stopNotice`·`paperError`·`liveError`)과 계좌 이름은 **서버·고객이
 * 주는 값**이라 더 길어질 수 있다. 짧아질 수는 있어도 위 수보다 줄 수가 «적어»
 * 지는 갈래는 없다 — 그것까지 안다고 말하지 않는다(§178).
 *
 * ★값을 StyleSheet 에 다시 적지 않는다★ 두 곳에 적으면 갈린다 — 시험이 못 박는다
 * (`conditionScopeWarnLineHeight.test.ts`).
 */
export const CONDITION_SCOPE_WARN_LINE_HEIGHT = 15;

export default CONDITION_SCOPE_WARN_LINE_HEIGHT;
