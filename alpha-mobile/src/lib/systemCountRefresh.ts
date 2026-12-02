/**
 * 「시스템」 탭 상단줄 [새로고침] 이 **무엇을 다시 세는지** 와 **그 결과가 언제 것인지**
 * 를 한 줄로 말하는 산술 — 폰 몫(순수). (조각 ᵈʳᵛ-ʰᵈʳˢᵘᵖ²²¹, §178)
 *
 * ★무엇이 잠겨 있었나(소스로 셌다 · 추측 0건)★ `app/(tabs)/system.tsx` 에는
 * `onRefresh`·`RefreshControl` 이 **0건**이라 상단줄 [새로고침] 이 이 탭에서 회색으로
 * 잠겼다(`lib/tabRefreshBus.isTabRefreshAvailable`). 그래서 고객이 이 탭에서 값을
 * 다시 불러올 길은 **0개**였다 — 당겨서-새로고침도 없었다.
 *
 * ★이 탭이 불러오는 것은 둘인데, 새로고침에 걸 수 있는 것은 «하나»다★
 *   ⑴ `api.listInstances()` → 「모의투자 매매」 카드 부제의 계좌 건수 — **걸었다.**
 *   ⑵ `loadSystemSettings()` → 화면 가득한 입력 폼의 값 전부 — ★안 걸었다★.
 *      그것을 새로고침에 넣으면 **고객이 적어 놓고 [적용] 전에 누른 입력이 저장된 값으로
 *      덮인다.** 고객이 손대지 않은 칸만 되읽으려면 dirty 판정이 필요한데 이 화면에는
 *      그런 칸이 0개다 — 그 판정을 짓는 것은 이 조각이 아니다.
 *
 * ★그래서 «눌러도 아무 일 없는 버튼» 이 되지 않게, 바뀌는 것을 화면이 말한다★
 * ⑴ 만 걸면 화면에서 바뀌는 것은 카드 부제의 숫자 하나다. 계좌를 새로 만들지 않은
 * 고객이 누르면 그 숫자는 **그대로**이므로, 누른 결과가 한 픽셀도 안 보인다.
 * 이 모듈이 내는 줄에 **센 시각**이 들어가 있어 누를 때마다 그 시각이 앞으로 간다.
 *
 * ★§178 — «못 세었다» 를 «없다» 로 두지 않는다★ 종전 화면은 조회가 실패하면 조용히
 * 지난 숫자를 그대로 두었다(그 자체는 맞다 — 방금까지 참이던 사실을 지우지 않는다).
 * 그런데 **실패했다는 사실을 한 글자도 말하지 않았다.** 그래서 고객이 계좌를 만들고
 * 돌아와 새로고침을 눌러도 숫자가 안 따라오는 회에, 그것이 「계좌가 안 만들어졌다」인지
 * 「못 물어봤다」인지 구별할 길이 없었다. 이제 갈라 말한다.
 *
 * ★시각 글자를 새로 짓지 않는다★ `lib/kstLabel.kstTimeLabel`(`15:42 KST`) 한 벌을 쓴다.
 * 이 탭에 들어와서 누르는 일이라 하루 안이 분명해 날짜를 빼는 자리다.
 */

import { kstTimeLabel } from './kstLabel';

/** 「모의투자 매매」 카드가 세는 것의 이름. 카드 부제(`mockTradingEntrySubtitle`)와 같은 범위다. */
export const SYSTEM_COUNT_SUBJECT = '국내주식 모의 계좌 수';

export interface SystemCountState {
  /** 마지막으로 **세는 데 성공한** 때(epoch ms). 한 번도 못 세었으면 `null`. */
  countedAt?: number | null;
  /** 가장 마지막 시도가 실패했는가. */
  failed?: boolean;
}

/**
 * 카드 격자 아래에 적을 한 줄. 적을 사실이 없으면 `null` — 그때는 아무것도 그리지 않는다.
 *
 * 네 갈래다 ::
 *   · 아직 첫 조회가 안 끝났다(성공도 실패도 0회) → `null`. 곧 올 값을 두고 말하지 않는다.
 *   · 세었다 → 언제 센 값인지 적는다. **누를 때마다 이 시각이 앞으로 간다.**
 *   · 세었는데 마지막 시도가 실패했다 → 실패를 말하고, 위 숫자가 **언제 것인지** 적는다.
 *   · 한 번도 못 세었다 → 못 세었다고 적는다. 카드 부제는 숫자 없이 범위만 적는 중이다.
 */
export function systemCountNote(state?: SystemCountState | null): string | null {
  const at = state?.countedAt;
  const stamp = typeof at === 'number' && Number.isFinite(at) ? kstTimeLabel(new Date(at).toISOString()) : '';
  const failed = state?.failed === true;
  if (!stamp) {
    if (!failed) return null;
    return `${SYSTEM_COUNT_SUBJECT}를 아직 세지 못했습니다 — 위 「모의투자 매매」 카드는 숫자 없이 범위만 적습니다.`;
  }
  if (failed) {
    return `${SYSTEM_COUNT_SUBJECT}를 다시 세지 못했습니다 — 위 숫자는 ${stamp} 에 센 값입니다.`;
  }
  return `${SYSTEM_COUNT_SUBJECT} ${stamp} 기준.`;
}

/** 실패한 회의 줄인가 — 화면이 색을 고르는 데 쓴다(경고색 vs 흐린 글자). */
export function systemCountNoteIsFailure(state?: SystemCountState | null): boolean {
  return state?.failed === true;
}
