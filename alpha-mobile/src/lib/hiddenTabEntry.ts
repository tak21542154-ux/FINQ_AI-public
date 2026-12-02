/**
 * hiddenTabEntry — 「탭바에서 숨긴 화면에 들어가는 문이 있는가」 (2026-09-14 · BACKLOG ᵈᵒᵒʳ)
 *
 * ★지어낸 문제가 아니다 — 소스로 셌다★ `app/(tabs)/_layout.tsx` 는 화면 넷을
 * `options={{ href: null }}` 로 탭바에서 숨긴다(instances · scheduled · sniper ·
 * crypto-home). 숨긴 화면은 **다른 화면이 밀어 줘야만** 열린다. 그런데
 * `'/(tabs)/crypto-home'` 을 폰 전체에서 세 보니 **0건**이었다 — 나머지 셋은
 * 6건·4건·1건이었다. 즉 코인 홈 화면은 다 만들어 놓고 **문이 없어** 고객이
 * 열 수 없었다. 여러 회차가 그 화면의 말과 숫자를 고쳤지만 아무도 못 봤다.
 *
 * ★이번엔 손으로 셌다 — 다음엔 기계가 센다★ 숨긴 화면을 하나 더 만들고 문을 안
 * 달아도 tsc·vitest·build 는 전부 0 으로 통과한다. 아무도 안 재는 자리였다.
 * 이 파일은 판정만 한다(파일을 읽지 않는다 — 읽는 것은 테스트의 몫이다).
 */

/** `<Tabs.Screen name="x" options={{ href: null }} />` 의 `x` 전부. */
export function hiddenTabNames(layoutSrc: string): string[] {
  const names: string[] = [];
  // `<Tabs.Screen … />` 한 덩이씩 보고, 그 안에 `href: null` 이 있을 때만 이름을 집는다.
  for (const m of layoutSrc.matchAll(/<Tabs\.Screen\b([\s\S]*?)\/>/g)) {
    const body = m[1];
    if (!/href:\s*null/.test(body)) continue;
    const name = /name="([^"]+)"/.exec(body);
    if (name) names.push(name[1]);
  }
  return names;
}

/**
 * 그 화면을 **미는 자리**를 찾는 꼴.
 *
 * ★경로 글자만 세지 않는다★ 경로를 적어 둔 주석까지 세면 「문이 있다」고 말해
 * 버린다(§178 — 이 파일이 잡으려는 결함이 바로 그 꼴이다). 그래서 실제로 **보내는**
 * 꼴만 센다: `router.push('/(tabs)/이름')` 처럼 `router.<무엇>(` 뒤에 그 경로가
 * 곧바로 오는 자리. 지금 이 앱이 쓰는 것은 `push` 한 벌이지만, 나중 회차가
 * `replace` 로 보내도 문은 문이므로 낱말을 못박지 않는다.
 */
export function tabEntryPattern(name: string): RegExp {
  // 라우트 이름은 파일명이라 특수문자가 없다고 전제하지 않는다.
  const safe = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`router\\.\\w+\\(\\s*'/\\(tabs\\)/${safe}'`);
}

/**
 * 숨겼는데 들어가는 문이 없는 화면 — 소스를 **한 덩이로 잇지 않고 하나씩** 받는다.
 *
 * ★왜 나눠 받나(2026-09-27 · 조각 ᵍᵃᵗᵉ-ᵉⁿᵗʳʸ²⑲)★ 종전 시험은 `app/`·`src/` 의
 * **756 파일 · 7.3MB** 를 한 문자열로 이어 붙인 뒤 재서, 전수(`npm test`)와 겹치면
 * 문턱 60초에도 걸렸다 — 판정이 틀린 것이 아니라 이 PC 의 메모리가 모자랐다.
 * 하나씩 받으면 ⓐ 7MB 짜리 이음매가 안 생기고 ⓑ 문 넷을 다 찾은 순간 **끊는다**.
 *
 * ★나눠 받는 쪽이 오히려 정확하다★ 이어 붙이면 파일 경계를 «넘어» 맞을 수 있다 —
 * 앞 파일이 `router.push(` 로 끝나고 뒤 파일이 `'/(tabs)/x'` 로 시작하면 꼴의 `\s*` 가
 * 줄바꿈을 먹어 **없는 문을 있다고** 말한다(§178). 파일마다 재면 그 갈래가 사라진다.
 */
export function hiddenTabsWithoutEntryIn(
  layoutSrc: string,
  appSources: Iterable<string>,
): string[] {
  const pending = new Map<string, RegExp>(
    hiddenTabNames(layoutSrc).map((n) => [n, tabEntryPattern(n)] as const),
  );
  if (pending.size === 0) return [];
  for (const src of appSources) {
    for (const [name, re] of pending) {
      if (re.test(src)) pending.delete(name);
    }
    // 문을 다 찾았으면 **여기서** 끊는다 — 다음 파일을 읽기 전에.
    if (pending.size === 0) break;
  }
  return [...pending.keys()];
}

/** 숨겼는데 들어가는 문이 없는 화면. 비어 있어야 옳다. */
export function hiddenTabsWithoutEntry(layoutSrc: string, appSrc: string): string[] {
  return hiddenTabsWithoutEntryIn(layoutSrc, [appSrc]);
}
