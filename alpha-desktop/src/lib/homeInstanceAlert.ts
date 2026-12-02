/**
 * homeInstanceAlert(PC) — 앱을 켜면 처음 보는 화면이 **매매가 돌지 않는 계좌**를
 * 말하게 하는 규칙 (순수)
 *
 * ★2026-09-09 실측 — 추측 0건, 소스로 셌다★ 직전 회차가 폰 홈을 닫으며(`924692996`,
 * 조각 51) 남긴 자리 ⓖ-1「PC 홈에는 같은 자리가 있는지 안 셌다」를 잰 것이다.
 *
 * · PC 를 켜서 로그인하면 뜨는 탭은 **「📈 실시간 매매」** 다
 *   (`useLayoutStore` 기본값 `mainTab: 'trading'` — 새로 깐 PC 는 여기로 온다).
 * · 그 화면 좌상단 「실행 중 / 정지」 패널(`RunningStatus` → `systemRunState.ts`)이
 *   세는 것은 `status === 'running'` **하나**다. 그래서
 *   ⑴ 어댑터가 없는 증권사로 만든 계좌는 백엔드가 200 + `status:"running"` 을 주므로
 *      **초록불에 「가동 2/2」** 로 세어진다(매매는 한 건도 없다), 
 *   ⑵ 시작에 실패해 서버가 `stopNotice` 를 적어 둔 계좌는 분모에만 들어가
 *      「가동 1/2」 이라고만 뜬다 — **왜** 한 대가 서 있는지는 한 글자도 없다.
 * · 그 「왜」 를 PC 가 펼치는 자리는 **통합 대시보드 계좌 표 하나뿐**이다
 *   (`UnifiedDashboard.tsx:1826`·`:1670`). 탭줄(`InstanceTabBar.tsx:338`·`:347`)에는
 *   ⚠·⛔ 글리프와 `title=` 툴팁만 있어 **마우스를 올려 보기 전엔 읽히지 않는다.**
 * · 즉 첫 화면에서 사실을 문장으로 말하는 곳은 **0곳**이었다.
 *
 * ★새 조회를 붙이지 않는다★ 매매화면은 이미 `useAppStore.instances` 로 이 목록을
 * 들고 있다. 서버에 한 번도 더 묻지 않고, 문장도 **서버가 쓴 것을 그대로** 옮긴다 —
 * 첫 화면에서 요약해 다시 쓰면 대시보드 표와 다른 말이 된다.
 *
 * ★§178 — 사유가 없는 정지에는 아무 말도 하지 않는다★ 그냥 'stopped' 인 계좌는
 * **고객이 직접 눌러 멈춘 것**이다. 거기에 경고를 붙이면 없는 사고를 지어내는
 * 것이고, 배너가 늘 켜져 있으면 진짜 사고를 가린다.
 *
 * ★폰과 같은 규칙·같은 문구 한 벌★ `alpha-mobile/src/lib/homeInstanceAlert.ts`.
 * 두 화면이 같은 계좌를 두고 다른 말을 하면 고객은 어느 쪽을 믿을지 모른다.
 * (칸 이름만 다르다 — PC 는 `stopNotice`/`brokerType`, 폰은 `stop_notice`/`broker_type`.)
 */

import { deadInstanceNotice, brokerLabel } from './deadInstanceNotice'

/** 이름을 몇 개까지 늘어놓는가. 넘으면 「외 N개」. */
export const HOME_INSTANCE_ALERT_NAME_MAX = 3

export interface HomeInstanceAlert {
  /** 매매가 돌지 않는 계좌 수 */
  count: number
  /** 굵게 나가는 한 줄 */
  title: string
  /** 그 아래 한 줄 — 계좌가 하나면 **서버가 쓴 사유 그대로** */
  sub: string
}

/** 이 규칙이 읽는 칸만 추린 계좌 모양(`Instance` 의 부분집합). */
export interface HomeInstanceAlertRow {
  name?: string | null
  brokerType?: string | null
  brokerName?: string | null
  /** 서버가 적어 준 정지·시작 실패 사유. 없으면 빈 문자열이다. */
  stopNotice?: string | null
}

/** 그 계좌가 「매매가 돌지 않는다」고 말할 근거. 없으면 null — 세지 않는다. */
function reasonOf(row: HomeInstanceAlertRow | null | undefined): string | null {
  if (!row || typeof row !== 'object') return null
  const notice = typeof row.stopNotice === 'string' ? row.stopNotice.trim() : ''
  if (notice) return notice
  const dead = deadInstanceNotice(row)
  return dead ? dead.text : null
}

/** 화면에 적을 계좌 이름 — 대시보드 표·탭줄과 같은 어휘다(`deadInstanceLines` 와 한 벌). */
function nameOf(row: HomeInstanceAlertRow): string {
  const n = (row.name || '').trim()
  if (n) return n
  return brokerLabel(row) || '이름 없는 계좌'
}

/**
 * 첫 화면 배너 한 장. 말할 것이 없으면 **null** — 아무것도 그리지 않는다.
 *
 * ★목록을 못 받았을 때 침묵하는 이유★ 배열이 아니면(조회 실패·미로그인) 셀 근거가
 * 없다. 0 으로 읽어 「이상 없음」이라 하지도, 있지도 않은 사고를 알리지도 않는다.
 */
export function homeInstanceAlert(
  instances: ReadonlyArray<HomeInstanceAlertRow> | null | undefined,
): HomeInstanceAlert | null {
  if (!Array.isArray(instances)) return null

  const hits: Array<{ name: string; reason: string }> = []
  for (const row of instances) {
    const reason = reasonOf(row)
    if (reason) hits.push({ name: nameOf(row as HomeInstanceAlertRow), reason })
  }
  if (hits.length === 0) return null

  const count = hits.length
  const title = `매매가 돌지 않는 계좌 ${count}개`

  // 하나면 서버가 쓴 문장을 **그대로** 싣는다 — 요약하면 대시보드 표와 다른 말이 된다.
  if (count === 1) {
    return { count, title, sub: `${hits[0].name} · ${hits[0].reason}` }
  }

  // 여럿이면 사유가 계좌마다 다르다. 첫 화면에서 골라 하나만 적으면 나머지를 가린다 —
  // 이름만 세우고 전문은 통합 대시보드 계좌 표로 보낸다.
  const shown = hits.slice(0, HOME_INSTANCE_ALERT_NAME_MAX).map((h) => h.name)
  const rest = count - shown.length
  const names = rest > 0 ? `${shown.join(', ')} 외 ${rest}개` : shown.join(', ')
  return {
    count,
    title,
    sub: `${names} · 통합 대시보드에서 각 계좌의 사유를 확인해 주세요.`,
  }
}
