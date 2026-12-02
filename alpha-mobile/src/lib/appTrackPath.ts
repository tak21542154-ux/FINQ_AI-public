/**
 * 「어느 화면을 봤다」를 서버에 남길 때 **화면 이름만** 남기는 규칙 (2026-09-17).
 *
 * ── 왜 필요한가 ────────────────────────────────────────────────────────────
 * 백엔드에는 자체 분석이 이미 갖춰져 있다(`POST /api/track` + 어드민 8종).
 * IP 는 해시만 남기고 원문은 저장하지 않는다. 운영에서 실제로 받는 것도 확인했다
 * (`app_open`·`pageview` 모두 200 `{"ok": true}`).
 * **그런데 앱에서 부르는 곳이 0곳이다** — 고객이 어느 화면에서 막히는지,
 * 어디서 그만두는지 아무도 모른다. 유료 고객이 들어오기 전에 그 눈을 뜨는 것이
 * 이 파일이 있는 까닭이다.
 *
 * ── ★그런데 라우트를 그대로 보내면 안 된다★ ────────────────────────────────
 * 이 앱의 경로에는 **고객의 것**이 섞인다:
 *     /community-detail?id=8821        ← 그 사람이 읽은 글
 *     /order?code=005930&side=buy      ← 그 사람이 주문하려던 종목·방향
 *     /marketplace-detail?id=42
 * 우리가 알고 싶은 것은 「주문 화면에 왔다」이지 「삼성전자를 사려 했다」가 아니다.
 * 대기 항목이 그 선을 못 박아 두었다 — 「종목명·금액 같은 것을 이벤트에 담지 마라.
 * 화면 이름과 동작 종류면 충분하다」.
 *
 * 그래서 이 파일은 **경로에서 화면 이름만 남기고 나머지를 전부 버린다.**
 * 값을 지우는 쪽이 아니라 **남길 것을 미리 정해 둔 목록**으로 거른다 — 새 화면이
 * 생겨도 목록에 없으면 `other` 로 접힌다(모르는 것을 흘려보내지 않는다).
 */

/** 남겨도 되는 화면 이름. ★여기 없으면 `other` 다★ */
export const TRACKED_SCREENS: readonly string[] = [
  // 탭
  'tabs/index', 'tabs/system', 'tabs/account', 'tabs/info', 'tabs/market',
  'tabs/instances', 'tabs/scheduled', 'tabs/crypto-home', 'tabs/sniper',
  'tabs/live-signals',
  // 가입·로그인
  'login', 'signup', 'onboarding',
  // 돈이 걸린 자리
  'order', 'scheduled-new', 'instance-add', 'my-license', 'portfolio',
  'paper-trading', 'paper-account', 'mock-trading',
  // 그 밖에 고객이 자주 가는 곳
  'settings', 'community', 'community-detail', 'community-write',
  'marketplace', 'marketplace-detail', 'briefing', 'ai-research',
  'ai-workflows', 'copilot', 'notifications', 'support', 'trade-logs',
  'condition-search', 'rule-builder', 'venues', 'my-audit', 'access-logs',
  'alert-channels', 'telegram-link', 'ai-picks',
];

/** 목록에 없는 화면. 「모르는 곳에 갔다」는 사실만 남긴다. */
export const OTHER_SCREEN = 'other';

const TRACKED = new Set(TRACKED_SCREENS);

/**
 * 라우트 → 서버에 남길 화면 이름.
 *
 * - 쿼리(`?…`)·해시(`#…`)는 통째로 버린다 — 거기에 고객의 것이 들어 있다.
 * - 경로 안의 **숫자 조각**도 버린다(`/community/8821` 같은 꼴).
 * - expo-router 의 괄호 그룹 `(tabs)` 는 괄호만 벗긴다.
 * - 목록에 없으면 `other`.
 */
export function trackScreenName(route: string | null | undefined): string {
  const raw = String(route ?? '').trim();
  if (!raw) return OTHER_SCREEN;

  // ① 쿼리·해시를 버린다. ★여기서 고객의 것이 대부분 떨어진다★
  const pathOnly = raw.split('?')[0].split('#')[0];

  // ② 조각으로 나누고, 괄호 그룹의 괄호를 벗기고, 숫자 조각은 버린다.
  const parts = pathOnly
    .split('/')
    .map((p) => p.trim())
    .filter((p) => p.length > 0)
    .map((p) => (p.startsWith('(') && p.endsWith(')') ? p.slice(1, -1) : p))
    .filter((p) => !/^\d+$/.test(p));

  if (parts.length === 0) return OTHER_SCREEN;

  const name = parts.join('/');
  if (TRACKED.has(name)) return name;

  // 탭 하위처럼 한 단계 더 붙은 꼴도 목록과 맞춰 본다(`tabs/index/…`).
  const two = parts.slice(0, 2).join('/');
  if (TRACKED.has(two)) return two;
  if (TRACKED.has(parts[0])) return parts[0];

  return OTHER_SCREEN;
}

/**
 * 서버에 보낼 `path` 값. 화면 이름 앞에 `/app/` 를 붙여 **홈페이지 방문과 섞이지
 * 않게** 한다 — 어드민 「상위 페이지」에서 둘이 한 표에 나오기 때문이다.
 */
export function trackPath(route: string | null | undefined): string {
  return `/app/${trackScreenName(route)}`;
}

/**
 * 보내도 되는 이벤트인가 — 백엔드 `VALID_EVENTS` 와 같은 집합.
 * ★여기 없는 것을 보내면 서버가 `custom` 으로 접는다★ 그러면 무엇이었는지
 * 영영 알 수 없으므로, 보내기 전에 여기서 거른다.
 */
export const TRACK_EVENTS = ['pageview', 'app_open', 'signup_start'] as const;
export type TrackEvent = (typeof TRACK_EVENTS)[number];

export function isTrackEvent(v: string): v is TrackEvent {
  return (TRACK_EVENTS as readonly string[]).includes(v);
}
