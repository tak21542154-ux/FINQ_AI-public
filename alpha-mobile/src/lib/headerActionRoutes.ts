/**
 * headerActionRoutes — 상단줄 손잡이가 «갈 곳을 아는가» · 폰 (2026-09-30, 조각 ᵈʳᵛ-ʰᵈʳˢᵘᵖ)
 *
 * ★지어낸 문제가 아니다 — 소스로 셌다(추측 0건)★ `src/ui/TopHeader.tsx` 의 main 꼴은
 * 손잡이 다섯을 그린다(상담원연결·로그아웃·알림·새로고침·설정). 그런데 그 헤더를
 * 그리는 자리는 **온 앱에 하나뿐**이고(`app/(tabs)/_layout.tsx:57`) 거기가 넘기는
 * 것은 `notificationUnread` **한 칸**이다 — `onSupport`·`onLogout`·`onRefresh` 는
 * 언제나 `undefined` 로 들어온다.
 *
 * 그중 `onMessages`·`onSettings` 만 `?? (() => router.push(...))` 로 **스스로 갈 곳을
 * 안다.** 나머지 셋은 `onPress={props.onX}` 라 `onPress={undefined}` 가 되어, 고객이
 * 눌러도 ★아무 일도 일어나지 않는다★ — 다섯 탭 전부에서 그렇다.
 *
 * 이 파일은 그 「갈 곳을 아는가」를 **소스 글자에서 세는 순수 판정**이다. 화면·라우터·
 * React 를 모른다. 시험이 진짜 `TopHeader.tsx` 를 열어 이 함수로 세므로, 손잡이가
 * 하나 늘거나 배선이 되돌려지는 날 **시험이 먼저 빨강**이 된다.
 */

/** 손잡이 하나 — `onPress={props.<prop>}` 로 그려진 자리. */
export interface HeaderActionRoute {
  /** 핸들러 칸 이름(`onSupport` 처럼). */
  prop: string;
  /** 안 넘어온 회에 **스스로 갈 곳**이 있는가(`?? (() => …)`). */
  hasFallback: boolean;
}

/** `onPress={props.X` 와, 바로 뒤에 `??` 가 붙는지. */
const ON_PRESS = /onPress=\{props\.([A-Za-z0-9_$]+)\s*(\?\?)?/g;

/**
 * 소스 글자에서 손잡이를 **나온 차례대로** 센다.
 *
 * ★지어내지 않는다(§178)★ 소스에 없는 이름은 만들지 않고, 같은 이름이 두 번 나오면
 * 두 번 센다 — 화면이 실제로 그리는 자리 수가 그것이기 때문이다.
 */
export function headerActionRoutes(source: string): HeaderActionRoute[] {
  const out: HeaderActionRoute[] = [];
  ON_PRESS.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = ON_PRESS.exec(source)) !== null) {
    out.push({ prop: m[1], hasFallback: m[2] === '??' });
  }
  return out;
}

/**
 * 누르면 **아무 일도 안 일어나는** 손잡이들의 이름. 넘겨받지도 않고 스스로 갈 곳도
 * 모르는 자리다. 부르는 쪽은 이 목록이 **비어 가는 것**을 고객 가치로 읽으면 된다.
 */
export function deadHeaderActions(source: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const r of headerActionRoutes(source)) {
    if (r.hasFallback || seen.has(r.prop)) continue;
    seen.add(r.prop);
    out.push(r.prop);
  }
  return out;
}
