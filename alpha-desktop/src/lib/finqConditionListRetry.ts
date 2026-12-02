/**
 * finqConditionListRetry — 조건식 목록을 **못 읽은 회에 다시 부를 자리**가 있는가 (순수)
 *
 * ★왜 있나 — 지어낸 문제가 아니다(2026-09-26 · 소스로 셌다 · 추측 0건)★
 * 이름이 다른 쌍둥이(`--twins`)를 읽다 나왔다 :: PC `finqConditionEntryScope.ts` ↔ 폰
 * `finqConditionEntry.ts`. 두 파일은 갈리지 않는데 **그 목록을 «언제 다시 읽는가»** 가
 * 한쪽만 자라 있었다.
 *  · 폰 `app/scheduled-new.tsx:583` 은 `finqCondsEpoch === focusEpoch` 로 잰다 —
 *    한 번 실패해도 **화면에 다시 들어오면 다시 읽는다.**
 *  · PC `StrategyForm.tsx:250` 의 가드는 `finqConds !== null` 하나였고, `.catch` 가
 *    `setFinqConds([])` 로 눕히므로 그 뒤 deps 가 어떻게 바뀌어도 `!== null` 에서
 *    되돌아간다. 즉 **되살아날 길이 0곳**이었다.
 *
 * ★그래서 PC 고객이 겪던 일★ 지하철 테더링이 한 번 끊긴 것처럼 목록 조회가 한 회
 * 실패하면, 조건식 드롭다운은 「조건식 선택…」 하나만 남고 상자에는 「조건식 목록 조회
 * 실패: …」 가 붙는다. 진입신호를 가격으로 바꿨다 되돌려도 · 인스턴스를 갈아타도
 * 그대로다 — **전략매매 탭을 통째로 떠났다 돌아오지 않는 한** 조건검색식 전략을
 * 등록할 수 없었다. 통신은 이미 돌아와 있는데도 그렇다.
 *
 * ★PC 에 맞는 «다시 읽을 때» 를 골랐다★ 이 폼에는 `useFocusEpoch`(expo-router 것)도
 * 주기 조회도 없다. 그래서 고객이 누를 자리를 준다 — 실패 빈상태에 [다시 시도] 를
 * 두는 것은 이 앱이 이미 여러 자리에서 쓰는 꼴이다(`paperAccountLoadNote` ·
 * `communityPageState` · `logsMoreView`). 새 어휘를 짓지 않고 같은 글자를 쓴다.
 *
 * ★눌러 봐야 같은 벽이면 주지 않는다(§178)★ 로그아웃이면 상자가 하는 말은 「로그인이
 * 필요합니다」이고 401 이 한 번 더 올 뿐이다 — 고객이 할 일은 로그인 하나다.
 * 자산군이 아예 못 쓰는 조합이면 붉은 사유가 먼저 할 말이고, 목록을 읽어도 등록이
 * 안 된다. 폰 `finqConditionBuilderCta` 가 갈 칸을 줄 때 세우는 문과 **같은 갈래**다.
 */

/** 실패 빈상태에서 다시 부르는 칸의 글자 — 이 앱의 다른 자리와 같은 말. */
export const FINQ_CONDITION_RETRY_LABEL = '다시 시도'

/**
 * 지금 [다시 시도] 를 그려야 하는가.
 *
 * `loadError` 가 빈 문자열이면 실패한 회가 아니다 — 저장된 조건식이 0건인 것은
 * 다시 읽어도 0건이라 이 칸을 주지 않는다(만들러 가야 한다).
 */
export function finqConditionRetryShown(input: {
  /** 진입신호가 조건검색식인가. */
  isFinqEntry: boolean
  /** 이 자산군에서 조건검색식 진입을 쓸 수 있는가. */
  assetOk: boolean
  loggedIn: boolean
  /** 목록 조회가 실패한 회의 사유. 성공했으면 빈 문자열. */
  loadError: string
}): boolean {
  if (!input.isFinqEntry) return false
  if (!input.assetOk) return false
  if (!input.loggedIn) return false
  return input.loadError.trim() !== ''
}

/**
 * [다시 시도] 를 누른 뒤의 상태 — 목록을 **아직 안 읽음**(`null`)으로 되돌리고 사유를 지운다.
 *
 * ★`[]` 가 아니라 `null` 이다★ `StrategyForm` 의 조회 effect 는 `finqConds !== null`
 * 이면 되돌아간다. `[]` 로 두면 버튼이 아무 일도 안 하고, 「저장된 조건식이 없습니다」
 * 라는 **거짓**만 남는다(못 읽은 것과 0건은 다르다 · §178).
 */
export function finqConditionRetryReset(): { conditions: null; loadError: '' } {
  return { conditions: null, loadError: '' }
}
