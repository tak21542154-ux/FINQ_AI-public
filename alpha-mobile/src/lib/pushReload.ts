// 「알림 설정」을 **그 자리에서 다시 읽는** 갈래 — 화면을 나갔다 오지 않아도 된다.
// (순수 함수. 조회도 저장도 하지 않는다.)
//
// ★왜 필요한가(2026-09-19 · 소스로 셌다 · 추측 0건)★
//   `app/settings.tsx` 에서 `loadSettings()` 를 부르는 곳은 마운트 `useEffect`
//   **한 곳뿐**이었고(`useFocusEffect` 0건), 화면에 다시 읽는 버튼이 **0곳**이었다.
//   그래서 조회가 실패한 회의 고지가 「이 화면을 나갔다 다시 열면 다시 읽습니다」
//   라고 적었다 — 참이지만(Expo Router 가 뒤로가기에 언마운트한다) 고객에게
//   **한 번 더 걷게 하는 길**이다. 지하철에서 설정을 연 고객은 조회가 한 번
//   넘어지면 다섯 토글이 잠긴 화면을 보고, 뒤로 갔다가 다시 들어와야 했다.
//
// ★왜 `loadSettings()` 를 그냥 다시 부르지 않는가★ 그것은 `setLoading(true)` 로
//   **화면 전체를 스켈레톤**으로 되돌리고 생체인증·테마·차단 수까지 다시 묻는다.
//   넘어진 것은 푸시 두 조회뿐인데 화면을 통째로 지우면, 고객은 자기가 보던
//   자리를 잃는다. 그래서 푸시 블록만 다시 읽는 갈래를 따로 가른다.
//
// ★다시 읽는 동안 «loading» 으로 되돌리지 않는다★ 그렇게 하면 실패 고지가
//   사라지면서 화면이 잠깐 아무 말도 하지 않게 되고, 단말 줄은 `tokens: 0` 을
//   「등록되어 있지 않습니다」 로 **단정**한다(§178 — 그 회에는 모르는 것이다).
//   대신 앞서 읽은 사실은 그대로 두고, 다시 읽는 중임을 한 줄로 덧붙인다.

import type { PushPrefsState } from './pushPrefsState';
import type { PushTokensState } from './pushEnableState';

/** 버튼에 적히는 이름. ★고지와 버튼이 어긋나지 않게 한 벌을 쓴다★ */
export const PUSH_RELOAD_LABEL = '알림 설정 다시 읽기';

/**
 * 다시 읽기 버튼을 **내놓을 것인가.**
 *
 * ★평소에는 한 줄도 늘지 않는다★ 둘 다 읽힌 회에 버튼을 두면, 고객은 무엇이
 * 잘못됐나 싶어 누르게 된다. 못 읽은 것이 하나라도 있을 때만 내놓는다.
 * (`loading` 은 아직 답을 기다리는 중이라 내놓지 않는다 — 누를 것이 아직 없다.)
 */
export function shouldOfferPushReload(prefs: PushPrefsState, tokens: PushTokensState): boolean {
  return prefs === 'failed' || tokens === 'failed';
}

/** 버튼에 붙는 값 칸. 요청 중에는 재탭을 막고 있음을 알린다. */
export function pushReloadButtonValue(busy: boolean): string | undefined {
  return busy ? '다시 읽는 중…' : undefined;
}

/**
 * 다시 읽는 동안 서는 줄. 다 읽으면 `null`(= 한 글자도 남지 않는다).
 *
 * ★토글이 왜 잠겨 있는지 말한다★ 다시 읽는 동안 토글을 누르면 그 저장이
 * 되돌아오는 답과 겹친다 — 막아 두고, 막은 이유를 적는다.
 */
export function pushReloadingNote(busy: boolean): string | null {
  return busy
    ? '알림 설정을 다시 읽는 중입니다 — 답이 올 때까지 토글을 잠시 잠가 두었습니다.'
    : null;
}
