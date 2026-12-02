// 직배포 APK 고객에게 「새 버전 있음」을 알리는 규칙 (2026-09-06)
//
// ★왜 이 파일이 생겼나★ 이 앱은 스토어를 거치지 않고 APK 로 직배포된다
// (`eas.json` 의 preview/production-apk, 백엔드 `/download`). 그런데
//   · 스토어 자동업데이트가 없고,
//   · OTA 도 꺼져 있다 — `app.config.ts` 의 `updates.enabled: false`
//     (크래시 격리 목적으로 껐고 그대로다).
// 그래서 한번 깔린 앱은 **새 버전이 나온 줄을 알 방법이 전혀 없었다.** 설정 화면의
// 「앱 버전 v1.0.0」은 제 버전만 적어 놓았을 뿐, 그게 최신인지 아닌지는 말하지
// 않았다. 고객은 고쳐진 버그를 계속 겪으면서도 자기가 옛 버전인 줄을 모른다.
//
// ★§178 — 모르면 아무 말도 하지 않는다★ 서버(`/download/version`)가 버전을
// 모른다고 답하면(`latest_version: null` — 설정 안 됨) 화면은 **아무것도 띄우지
// 않는다.** "최신 버전입니다" 는 서버가 실제로 최신 버전을 알 때만 할 수 있는
// 말이다. 모르는 것을 최신이라고 말하면, 옛 버전에 갇힌 고객에게 안심을 판다.

/** `GET /download/version` 응답. 필드는 전부 없을 수 있다(옛 서버·오류 본문). */
export interface DownloadVersionResponse {
  /** 서버가 아는 최신 APK 버전. `null` = 모른다. */
  latest_version?: string | null;
  /** 어디서 읽었는지(`config` | `filename` | `url`). 화면에는 안 쓴다. */
  source?: string | null;
  /** 지금 실제로 `/download` 가 파일을 줄 수 있는가. */
  available?: boolean;
  download_path?: string | null;
}

export type AppUpdateNotice =
  /** 서버가 모르거나 버전을 못 읽었다 — 화면에 아무것도 띄우지 않는다. */
  | { kind: 'unknown' }
  /**
   * 물어보긴 했는데 실패했다(타임아웃·네트워크 오류·실패 응답) — `unknown` 과 달리
   * 화면에 「확인하지 못했습니다」 를 적는다. ★모르는 것과 못 물어본 것은 다르다★
   * 전자는 서버가 버전을 추적 안 하는 정상 상태, 후자는 물어본 시도 자체가
   * 실패한 것이라 고객에게 알릴 사실이 있다(Q-197).
   */
  | { kind: 'unreachable' }
  /** 내 버전이 서버가 아는 최신 이상이다. */
  | { kind: 'latest'; latest: string }
  /** 새 버전이 있다. `downloadable` 이 false 면 아직 내려받을 수는 없다. */
  | { kind: 'update'; latest: string; downloadable: boolean };

/**
 * 「앱 버전」 줄의 새 버전 조회 전용 타임아웃(ms).
 *
 * ★2026-11-16 실결함(Q-197)★ 이 조회는 맨 `fetch` 라 타임아웃이 없었다 — 서버가
 * TCP 는 받아주고 응답을 안 보내면 영원히 끝나지 않는다(`src/api/client.ts` 의
 * `fetchWithDeadline` 이 이미 겪은 것과 같은 결함). 설정 화면 전용 조회라
 * 공용 `API_TIMEOUT_MS`(20s)에 묶이지 않고 여기 따로 둔다.
 */
export const VERSION_CHECK_TIMEOUT_MS = 10_000;

/** `/download/version` 조회 — `VERSION_CHECK_TIMEOUT_MS` 뒤 스스로 중단한다. */
export async function fetchVersionWithDeadline(url: string): Promise<Response> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), VERSION_CHECK_TIMEOUT_MS);
  try {
    return await fetch(url, { signal: ctl.signal });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * `"v1.2.0"`, `"1.2.0-rc1"` 처럼 앞뒤에 뭐가 붙어도 **앞쪽 숫자 마디**만 읽는다.
 * 숫자로 시작하는 마디가 하나도 없으면 `null`(= 비교하지 않는다).
 */
export function parseVersion(raw: string | null | undefined): number[] | null {
  if (typeof raw !== 'string') return null;
  const match = raw.trim().match(/(\d+(?:\.\d+)*)/);
  if (!match) return null;
  const parts = match[1].split('.').map((p) => Number.parseInt(p, 10));
  return parts.every((n) => Number.isFinite(n)) ? parts : null;
}

/**
 * 두 버전을 비교한다. `a < b` 면 음수, 같으면 0, `a > b` 면 양수.
 * 어느 한쪽이라도 못 읽으면 `null` — ★모르면 비교하지 않는다★.
 * 마디 수가 다르면 짧은 쪽을 0 으로 채운다(`1.2` 와 `1.2.0` 은 같다).
 */
export function compareVersions(
  a: string | null | undefined,
  b: string | null | undefined,
): number | null {
  const av = parseVersion(a);
  const bv = parseVersion(b);
  if (!av || !bv) return null;
  const len = Math.max(av.length, bv.length);
  for (let i = 0; i < len; i += 1) {
    const diff = (av[i] ?? 0) - (bv[i] ?? 0);
    if (diff !== 0) return diff < 0 ? -1 : 1;
  }
  return 0;
}

/**
 * 설치된 버전과 서버 응답으로 화면에 띄울 것을 정한다.
 *
 * 내 버전이 서버가 아는 것보다 **높아도** `latest` 다 — 고객은 뒤처져 있지 않다
 * (사내 선행 빌드를 "새 버전 있음" 으로 되돌리라고 하면 안 된다).
 */
export function appUpdateNotice(
  installed: string | null | undefined,
  res: DownloadVersionResponse | null | undefined,
): AppUpdateNotice {
  const latest = res?.latest_version;
  if (!latest) return { kind: 'unknown' };
  const cmp = compareVersions(installed, latest);
  if (cmp === null) return { kind: 'unknown' };
  if (cmp >= 0) return { kind: 'latest', latest };
  return { kind: 'update', latest, downloadable: res?.available === true };
}

/**
 * 설정 화면 「앱 버전」 아래 한 줄. `null` 이면 줄 자체를 그리지 않는다.
 *
 * ★안 되는 것을 되는 것처럼 적지 않는다★ 새 버전이 있는데 서버가 파일을 못 주는
 * 상태(`available: false`)면 내려받기를 권하지 않고 그 사실을 그대로 적는다.
 */
export function appUpdateLabel(notice: AppUpdateNotice): string | null {
  switch (notice.kind) {
    case 'update':
      return notice.downloadable
        ? `새 버전 v${notice.latest} 이 나왔습니다 · 눌러서 내려받기`
        : `새 버전 v${notice.latest} 이 있지만 지금은 내려받을 수 없습니다`;
    case 'latest':
      return '최신 버전입니다';
    case 'unreachable':
      return '새 버전이 있는지 확인하지 못했습니다';
    default:
      return null;
  }
}

/** 그 줄을 눌렀을 때 실제로 내려받을 수 있는가. */
export function isUpdateTappable(notice: AppUpdateNotice): boolean {
  return notice.kind === 'update' && notice.downloadable;
}
