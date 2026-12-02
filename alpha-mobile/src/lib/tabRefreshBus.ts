// 상단줄 [새로고침] 이 «지금 보고 있는 탭» 에게 다시 불러오라고 말하는 버스
// (조각 ᵈʳᵛ-ʰᵈʳˢᵘᵖ² · 외부 라이브러리 없이 최소 pub/sub — `lib/notificationBus` 선례 그대로)
//
// ★무엇이 죽어 있었나(소스로 셌다 · 추측 0건)★ `ui/TopHeader.tsx:154` 가
// `onPress={props.onRefresh}` 였고 그 칸을 넘기는 호출부가 **0곳**이었다
// (`app/(tabs)/_layout.tsx:57` 은 `notificationUnread` 한 칸만 넘긴다). 그래서 고객은
// 숫자가 낡았다 싶을 때 그 버튼을 누르고 **아무 일도 안 일어나는 것을 본다** —
// 동그라미도 안 돌고 줄 하나 안 변했다.
//
// ★왜 버스인가 — 헤더는 «어느 탭에 서 있는지»를 모른다★ 헤더는 탭마다 하나씩
// 만들어지고(`BottomTabView` 가 `routes.map` 안에서 `header({...})` 를 부른다),
// 다시 불러올 것은 탭마다 다르다. 그래서 **화면이 «포커스를 쥔 동안»** 자기
// 다시-불러오기를 여기 걸어 두고, 헤더는 그 한 자리를 부른다.
//
// ★새 조회를 짓지 않았다★ 걸리는 것은 각 탭이 **이미 가진** 당겨서-새로고침
// (`onRefresh` · `RefreshControl`) 그대로다. 그래서 헤더로 눌러도 그 화면의
// 동그라미가 돌고(`refreshing` 을 그 함수가 켠다), 새 요청 경로가 0개다.
//
// ★쌓아서 «맨 위»를 쓴다 — 포커스 교대 순서에 안 흔들린다★ 한 칸만 두면, 새 탭이
// 등록한 뒤에 옛 탭의 정리가 늦게 돌면 그 칸이 비어 버린다(react-navigation 의
// blur/focus 정리 순서를 이 파일이 단정하지 않는다). 그래서 목록으로 두고 저마다
// **자기 것만** 지운다.
//
// ★다시 불러올 것이 «없는» 탭에서는 말하지 않는 대신 «못 누르게» 한다(§178)★
// 아무 일도 안 하는 버튼을 멀쩡한 척 두는 것이 지금의 결함이다. 등록이 0건인 회에는
// 헤더가 그 아이콘을 회색으로 잠근다(`isTabRefreshAvailable`).

export type TabRefresher = () => void | Promise<void>;

type Entry = { token: symbol; run: TabRefresher };

const stack: Entry[] = [];
const availabilityListeners = new Set<(available: boolean) => void>();

function notifyAvailability(): void {
  const available = stack.length > 0;
  availabilityListeners.forEach((l) => {
    try {
      l(available);
    } catch {}
  });
}

/**
 * 「이 화면이 포커스를 쥔 동안 이렇게 다시 불러온다」를 걸어 둔다.
 * 반환된 함수를 부르면 해제 — `useFocusEffect` 의 정리에 그대로 넘기면 된다.
 */
export function registerTabRefresher(run: TabRefresher): () => void {
  const token = Symbol('tabRefresher');
  stack.push({ token, run });
  notifyAvailability();
  let removed = false;
  return () => {
    if (removed) return; // 두 번 불러도 남의 등록을 지우지 않는다
    removed = true;
    const i = stack.findIndex((e) => e.token === token);
    if (i >= 0) stack.splice(i, 1);
    notifyAvailability();
  };
}

/** 지금 다시 불러올 자리가 걸려 있는가 — 헤더가 아이콘을 잠글지 정한다. */
export function isTabRefreshAvailable(): boolean {
  return stack.length > 0;
}

/**
 * 맨 위(= 지금 포커스를 쥔 화면)에게 다시 불러오라고 말한다.
 * 돌려주는 값은 **실제로 부른 자리가 있었는가** — 없으면 `false` 이고 아무 일도 안 한다.
 */
export function requestTabRefresh(): boolean {
  const top = stack[stack.length - 1];
  if (!top) return false;
  try {
    const result = top.run();
    // 화면의 `onRefresh` 는 async 인 것도 있다(`account`·`info`). 여기서 삼키지 않으면
    // 눌렀을 때 처리되지 않은 거부가 뜬다 — 사유는 그 화면이 이미 자기 줄로 말한다.
    if (result && typeof (result as Promise<void>).catch === 'function') {
      (result as Promise<void>).catch(() => {});
    }
  } catch {}
  return true;
}

/** 잠김/풀림이 바뀔 때 알려준다. 반환된 함수를 부르면 구독 해제. */
export function subscribeTabRefreshAvailability(
  listener: (available: boolean) => void,
): () => void {
  availabilityListeners.add(listener);
  return () => {
    availabilityListeners.delete(listener);
  };
}

/**
 * 상단줄 [새로고침] 의 읽어주는 이름.
 * ★잠긴 회에 그냥 「새로고침」이라고 읽으면 화면 낭독기를 쓰는 고객은 «눌러도 되는
 * 버튼»으로 듣는다★ — 잠긴 사유를 같이 읽는다(§178).
 */
export function headerRefreshAccessibilityLabel(available: boolean): string {
  return available ? '새로고침' : '새로고침 — 이 화면은 다시 불러올 것이 없습니다';
}
