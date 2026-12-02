/**
 * pollingGate — **폴링을 지금 돌려도 되는가**를 정하는 단 하나의 규칙.
 *
 * ★왜 한 곳으로 모으는가★ 같은 판단이 세 곳에 세 벌로 있었고, **서로 달랐다.**
 *   · `hooks/useFocusInterval`  : `s === 'active'` 가 아니면 멈춤
 *   · `hooks/useLivePrice`      : `s !== 'active'` 면 멈춤
 *   · `hooks/useCommunityRealtime` : `state === 'background'` 일 때만 끊음
 *       (주석: "'inactive'(iOS 전환 순간) 은 유지 — 곧 active/background 로 확정됨")
 * 앞의 둘이 틀렸다. iOS 는 **앱이 그대로 보이는 순간에도** `'inactive'` 를 보낸다 —
 * 알림센터/제어센터를 반쯤 내렸을 때, 앱 전환기를 훑을 때, 시스템 팝업(생체인증·
 * 권한 요청)이 떠 있을 때. 그것을 백그라운드와 똑같이 취급하면 고객이 알림을
 * 잠깐 확인하고 돌아올 때마다 시세 화면이 통째로 초기화된다(10호가가 비고 배지가
 * '불러오는 중' 으로 돌아간다). 실제로 멈춰야 하는 것은 `'background'` 하나다.
 *
 * ★`'unknown'`·`'extension'` 은 '깨어 있음'으로 본다★ 모르는 값에 멈추면 화면이
 * 영영 낡은 채로 남는다(다시 깨울 이벤트가 안 온다). 잘못 도는 쪽이 잘못 멈추는
 * 쪽보다 낫다 — 위의 WebSocket 클라이언트도 같은 선택을 하고 있다.
 *
 * ★순수 모듈★ `react-native` 를 import 하지 않는다(러너가 `src/lib/**` 만 본다).
 * RN 의 `AppStateStatus` 는 `AppStateLike` 에 그대로 대입된다.
 */

export type AppStateLike =
  | 'active'
  | 'inactive'
  | 'background'
  | 'unknown'
  | 'extension'
  | (string & {});

/** 폴링 주기 하나에 대해 지금 해야 할 일. */
export type PollAction =
  | 'poll'      // 그대로 둔다(돌고 있으면 계속, 안 돌면 건다)
  | 'stop'      // 타이머를 끊는다
  | 'restart';  // 즉시 한 번 맞추고 다시 시작한다 — 그동안 값이 낡았다

/** 앱이 사용자에게 보이거나 곧 보일 상태인가. `'background'` 만 아니다. */
export function isAwake(state: AppStateLike): boolean {
  return state !== 'background';
}

/**
 * 직전 상태 → 다음 상태 전이 하나를 판단한다.
 *
 * @param prev      직전 `AppState` 값
 * @param next      새로 들어온 `AppState` 값
 * @param isFocused 이 화면이 내비게이터 안에서 포커스를 갖고 있는가(기본 true —
 *                  `useFocusEffect` 안에서 부를 때는 항상 참이다)
 */
export function pollAction(
  prev: AppStateLike,
  next: AppStateLike,
  isFocused: boolean = true,
): PollAction {
  if (!isFocused) return 'stop';
  if (!isAwake(next)) return 'stop';
  // 백그라운드에서 돌아왔다 — 그동안 타이머가 멈춰 있었으니 값이 낡았다.
  if (!isAwake(prev)) return 'restart';
  return 'poll';
}
