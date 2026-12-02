/**
 * screenEntry — 「탭 밖 화면에 들어가는 문이 있는가」 (2026-09-15 · BACKLOG ᵈᵒᵒʳ)
 *
 * ★`hiddenTabEntry` 가 못 보던 자리를 잰다★ 그 파일은 `app/(tabs)/_layout.tsx` 에서
 * `href: null` 로 숨긴 화면 **넷**만 센다. 그런데 이 앱의 화면은 그것 말고도
 * `app/` 바로 아래에 **서른여섯 장**이 더 있다(`marketplace-detail` · `support` …).
 * 그 서른여섯은 **아무도 문을 세지 않았다.**
 *
 * 왜 위험한가 — `crypto-home` 이 정확히 이 꼴로 당했다. 화면을 다 만들고 말과 숫자를
 * 여러 회차에 걸쳐 고쳤는데 **미는 자리가 0건**이라 고객은 열 수 없었다. 그 결함은
 * tsc·vitest·build 를 전부 0 으로 통과한다 — 아무도 안 재는 자리이기 때문이다.
 * 탭 밖 화면도 사정이 같다. 새 화면을 만들고 문을 안 달아도 모든 게 초록이다.
 *
 * ★2026-09-15 첫 측정: 서른여섯 장 전부 문이 있다(고아 0).★
 * 즉 이 파일은 지금 있는 결함을 잡으려는 게 아니라 앞으로 생길 결함을 막으려는 것이고,
 * 지금 깨끗하다는 사실 자체가 첫 측정값이다.
 *
 * 이 파일은 **판정만** 한다 — 파일을 읽는 것은 테스트의 몫이다(`hiddenTabEntry` 와 같은 결).
 */

/**
 * 주석을 걷어낸다.
 *
 * ★왜 반드시 걷어야 하나★ 이 저장소의 화면들은 주석에 경로를 자주 적는다
 * (`// 카드 탭 → /marketplace-detail?id=N`). 그걸 문으로 세면 **경로를 적어 두기만 한
 * 화면이 「문이 있다」고 통과한다** — 이 파일이 잡으려는 결함이 바로 그 꼴이다(§178).
 * `hiddenTabEntry` 도 같은 이유로 «보내는 꼴» 만 센다.
 */
export function stripComments(src: string): string {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, ' ')  // 여러 줄 주석
    .replace(/(^|[^:])\/\/[^\n]*/g, '$1'); // 한 줄 주석 (`https://` 의 `//` 는 앞이 `:` 라 안 걸린다)
}

/**
 * `app/` 아래 파일 경로들에서 **탭 밖 화면의 라우트**를 뽑는다.
 *
 * 탭 화면(`app/(tabs)/…`)은 탭바가 곧 문이므로 여기서 다루지 않는다
 * (그중 숨긴 넷은 `hiddenTabEntry` 담당이다). 레이아웃 파일도 화면이 아니다.
 *
 * @param files `app/` 기준 상대경로들 — 예: `['support.tsx', '(tabs)/index.tsx']`
 */
export function standaloneRoutes(files: string[]): string[] {
  const routes = files
    .filter((f) => /\.tsx$/.test(f))
    .filter((f) => !f.includes('_layout'))
    .filter((f) => !f.includes('(tabs)'))
    .filter((f) => !f.startsWith('+'))      // expo-router 의 +not-found 등은 화면이 아니다
    .map((f) => '/' + f.replace(/\.tsx$/, ''))
    .map((r) => (r.endsWith('/index') ? r.slice(0, -'/index'.length) || '/' : r));
  return [...new Set(routes)].sort();
}

/**
 * 그 화면을 **실제로 미는** 자리를 찾는 꼴.
 *
 * ★경로 글자만 세지 않는다★ 위 `stripComments` 와 같은 이유다. 다만 탭 안 화면과 달리
 * 탭 밖 화면은 부르는 꼴이 여러 가지라 그것을 전부 받아 준다:
 *
 *   router.push('/support')                     … 따옴표
 *   router.push(`/community-detail?id=${id}`)   … ★백틱 + 질의문자열★
 *   router.push({ pathname: '/support', … })    … 객체
 *   <Link href="/support">                      … expo-router Link
 *   <Redirect href="/login" />                  … 리다이렉트도 문이다
 *   router.push(authFlowHref('/signup', p))     … ★헬퍼로 감싼 꼴★
 *
 * ★느슨하게 잡는 쪽이 옳다 — 오판을 두 번 겪고 고쳤다★
 * 이 목록은 처음부터 이렇지 않았다. 실제 앱에 돌려 보며 **두 번** 틀렸다:
 *
 *   ① 경로 뒤에 따옴표나 `/` 만 온다고 보고 찾다가 `community-detail` ·
 *      `marketplace-detail` 을 「문 0건」으로 잘못 짚었다. 둘 다
 *      `` router.push(`/x?id=${…}`) `` 로 멀쩡히 열린다 — 뒤에 `?` 가 온다.
 *   ② `router.push(` 뒤에 경로가 «곧바로» 온다고 보고 찾다가 `/signup` 을 잘못
 *      짚었다. 실제로는 `router.push(authFlowHref('/signup', params))` 로
 *      헬퍼가 한 겹 감싸고 있었다(`app/login.tsx:183`).
 *
 * 둘 다 **문이 멀쩡히 있는데 없다고 말한** 오판이다. 이런 오판은 시끄러운 데서
 * 그치지 않는다 — 멀쩡한 화면을 뜯게 하거나, 귀찮아서 면제 목록에 넣어 버리면
 * 검사 자체가 무력해진다. 그래서 **의심스러우면 문으로 세는** 쪽으로 둔다.
 * 놓친 결함보다 거짓 경고가 이런 검사를 더 빨리 죽인다.
 */
export function entryPattern(route: string): RegExp {
  const safe = route.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // 경로 뒤에 올 수 있는 것: 닫는 따옴표/백틱 · 질의문자열(?) · 하위경로(/)
  const tail = `(?:['"\`?/]|$)`;
  // 경로 앞에 올 수 있는 것: 내비 호출 · href= · pathname: ·
  //   그리고 그 안을 한 겹 감싼 헬퍼 호출(`authFlowHref(`) — 위 ② 를 받는 자리다.
  const lead =
    `(?:router\\.\\w+\\(|href\\s*=\\s*\\{?|pathname\\s*:\\s*)\\s*(?:\\w+\\(\\s*)?`;
  return new RegExp(`${lead}['"\`]${safe}${tail}`);
}

/**
 * 그 화면의 경로를 **값으로 들고 있는 상수 이름**들.
 *
 * ★이것이 없으면 «상수로 미는 문» 이 안 보인다★ 이 저장소는 회차를 거듭하며
 * 길안내와 화면이 **같은 한 벌**을 쓰도록 경로를 상수로 뽑아 왔다
 * (`TELEGRAM_LINK_ROUTE` · `INSTANCE_ADD_ROUTE` · `ORDER_ROUTE` … 2026-09-23 현재 일곱).
 * 그런데 `entryPattern` 은 **따옴표 안의 경로**만 문으로 세므로,
 * `router.push('/telegram-link')` 를 `router.push(TELEGRAM_LINK_ROUTE)` 로 바꾸는
 * 순간 멀쩡한 문이 사라진 것으로 보인다 — 실제로 그렇게 됐고, 이 검사는
 * 열리는 화면 하나를 「고객이 열 수 없습니다」 로 잘못 짚은 채 빨갛게 서 있었다.
 *
 * ★이런 오판이 이 검사를 죽인다★ 머리말이 적어 둔 그대로다 — 멀쩡한 화면이 걸리면
 * 다음 사람은 고치는 대신 `ENTRY_EXEMPT` 에 적어 넣고, 그러면 **그 화면은 영영
 * 안 재진다.** 그래서 면제가 아니라 **문을 볼 줄 알게** 고친다.
 *
 * @param appSrc 앱 전체 소스(주석을 이미 걷어낸 것)
 * @param route  찾을 경로 — 질의문자열·하위경로를 달고 있는 상수도 같은 화면으로 센다
 */
export function routeConstantNames(appSrc: string, route: string): string[] {
  const safe = route.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // `const X = '/route'` · `export const X: Foo = '/route?x=1'` 둘 다 받는다.
  // 경로 뒤에 올 수 있는 것은 `entryPattern` 의 `tail` 과 같다(닫는 따옴표 · `?` · `/`).
  const decl = new RegExp(
    `\\bconst\\s+([A-Za-z_$][\\w$]*)\\s*(?::[^=\\n]+)?=\\s*['"\`]${safe}['"\`?/]`,
    'g',
  );
  const names = new Set<string>();
  for (const m of appSrc.matchAll(decl)) names.add(m[1]);
  return [...names];
}

/** 그 **상수 이름**을 내비에 넘기는 자리를 찾는 꼴 — `router.push(TELEGRAM_LINK_ROUTE)`. */
export function constEntryPattern(name: string): RegExp {
  const safe = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // 앞은 `entryPattern` 과 같은 내비 꼴이다. ★다만 `href=` 는 중괄호를 꼭 요구한다★
  //   JSX 에서 상수를 넘기려면 `href={X}` 뿐이고, `href="X"` 는 글자이지 상수가 아니다.
  const lead = `(?:router\\.\\w+\\(|href\\s*=\\s*\\{|pathname\\s*:\\s*)\\s*(?:\\w+\\(\\s*)?`;
  // ★이름의 «앞토막» 으로 걸리면 안 된다★ `ORDER_ROUTE` 가 `ORDER_ROUTE_OLD` 를 문으로
  // 세면 진짜 고아를 놓친다. 그래서 뒤에 이름글자가 이어지지 않는 것만 센다.
  return new RegExp(`${lead}${safe}(?![\\w$])`);
}

/**
 * 문이 없는 탭 밖 화면. 비어 있어야 옳다.
 *
 * @param routes   `standaloneRoutes()` 가 뽑은 라우트들
 * @param appSrc   앱 전체 소스를 이어 붙인 것 — ★주석을 이미 걷어낸 것을 넣을 것★
 * @param exempt   문이 없어도 되는 화면과 그 사유(아래 `ENTRY_EXEMPT`)
 */
export function routesWithoutEntry(
  routes: string[],
  appSrc: string,
  exempt: Readonly<Record<string, string>> = {},
): string[] {
  return routes.filter((r) => {
    if (r in exempt) return false;
    if (entryPattern(r).test(appSrc)) return false;
    // 따옴표로는 안 보였다 — 그 경로를 값으로 든 상수를 미는 자리가 있는지 본다.
    return !routeConstantNames(appSrc, r).some((n) => constEntryPattern(n).test(appSrc));
  });
}

/**
 * ★면제는 사유와 «함께»만 넣을 수 있다★
 *
 * 사유 없이 이름만 늘리면 이 검사는 곧 무력해진다 — 고장난 화면을 고치는 대신 여기
 * 적어 넣는 쪽이 언제나 쉽기 때문이다. 새로 넣을 때는 **왜 앱 안에서 밀 자리가 없는지**
 * 를 적는다. 「아직 안 만들었다」는 사유가 아니다(그건 고쳐야 할 결함이다).
 *
 * 지금은 비어 있다 — 2026-09-15 측정에서 서른여섯 장 전부 문이 있었다.
 */
export const ENTRY_EXEMPT: Readonly<Record<string, string>> = {};
