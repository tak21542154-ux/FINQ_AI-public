// ─────────────────────────────────────────────────────────────────────────────
// 상태바 왼쪽 하단 «버전 칩» — 「지금 몇 버전 · 최신인가」를 한 칸이 답한다.
//
// 회장님 지시(2026-10-14): "내 프로그램에도 버전 넘버가 왼쪽 하단에 뜨면 좋을것
// 같아. 그래서 항상 최신버전인지 아닌지를 확인할수 있게끔"
//
// ★무슨 말을 할지는 여기서만 정한다★ StatusBar 는 그리고, 누르면 확인을 시킨다.
// 업데이트 소식은 main 의 updater:event 한 갈래로만 들어온다 — 자동 확인(30분 주기)
// 과 고객이 «눌러서 확인»한 결과가 같은 문으로 온다.
// ★아직 아무 소식이 없으면(null) 버전만 적는다★ — 확인되지 않은 것을 「최신」이라
// 지어내지 않는다(§178).
// ─────────────────────────────────────────────────────────────────────────────

/** main 이 보내는 updater:event 의 phase 와 같은 어휘(types/electron.d.ts). */
export type UpdaterPhase = 'available' | 'progress' | 'downloaded' | 'error' | 'none'

export interface VersionChipView {
  /** 칩에 그대로 적는 문장 */
  label: string
  /** muted=평소 · ok=최신 확인됨 · alert=할 일 있음(새 버전/재시작) */
  tone: 'muted' | 'ok' | 'alert'
  /** 마우스를 올렸을 때의 설명 */
  title: string
}

export function statusBarVersionChip(
  version: string,
  phase: UpdaterPhase | null,
  nextVersion?: string | null,
): VersionChipView {
  const base = `v${version}`
  switch (phase) {
    case 'none':
      return {
        label: `${base} · 최신`,
        tone: 'ok',
        title: `최신 버전(${base})을 쓰고 있습니다 — 눌러서 다시 확인`,
      }
    case 'available':
    case 'progress':
      return {
        label: nextVersion ? `${base} → v${nextVersion}` : `${base} · 새 버전 있음`,
        tone: 'alert',
        title: nextVersion
          ? `새 버전 v${nextVersion} 를 내려받는 중입니다 — 눌러서 다시 확인`
          : '새 버전을 내려받는 중입니다 — 눌러서 다시 확인',
      }
    case 'downloaded':
      return {
        label: nextVersion ? `${base} → v${nextVersion} · 재시작 필요` : `${base} · 재시작 필요`,
        tone: 'alert',
        title: nextVersion
          ? `업데이트(v${nextVersion}) 다운로드 완료 — 앱을 재시작하면 적용됩니다`
          : '업데이트 다운로드 완료 — 앱을 재시작하면 적용됩니다',
      }
    case 'error':
      return {
        label: base,
        tone: 'muted',
        title: '업데이트 확인에 문제가 있었습니다 — 사유는 우측 하단 알림, 눌러서 다시 확인',
      }
    default:
      return {
        label: base,
        tone: 'muted',
        title: `핀큐AI ${base} — 눌러서 업데이트 확인`,
      }
  }
}
