/**
 * 로컬 데이터 백업/복원 유틸 — 기기 이동 시 설정 이전용.
 *
 * 핀큐AI는 매매 관련 데이터(레이아웃·인스턴스 탭 순서·즐겨찾기 등)를 서버에 전부
 * 저장하지 않고 고객 로컬(localStorage)에 실시간 저장한다. 기기를 바꾸면 새 기기엔
 * 이 데이터가 없으므로, 현재 기기에서 [내보내기]한 백업 파일(.json)을 새 기기에서
 * [불러오기]하면 그대로 복원된다.
 *
 * ⚠️ 보안: 인증 토큰/비밀키/비밀번호는 백업에 절대 포함하지 않는다(계정 로그인으로 복원).
 */

// 백업에서 제외할 민감 키 패턴 (토큰·인증·비밀번호 등)
const SENSITIVE = /token|auth|jwt|secret|password|credential/i

export interface BackupFile {
  app: 'finqai'
  version: 1
  exportedAt: string
  data: Record<string, string>
}

// 현재 localStorage 앱 데이터 수집 (민감정보 제외)
export function collectLocalData(): BackupFile {
  const data: Record<string, string> = {}
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i)
    if (!key || SENSITIVE.test(key)) continue
    const val = localStorage.getItem(key)
    if (val != null) data[key] = val
  }
  return { app: 'finqai', version: 1, exportedAt: new Date().toISOString(), data }
}

// 백업 파일 다운로드 (finqai-backup-YYYYMMDD.json)
export function exportLocalData(): number {
  const backup = collectLocalData()
  const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const d = new Date()
  const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`
  const a = document.createElement('a')
  a.href = url
  a.download = `finqai-backup-${stamp}.json`
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
  return Object.keys(backup.data).length
}

export interface ImportResult {
  ok: boolean
  count: number
  error?: string
}

// 백업 파일 내용을 localStorage 에 복원 (성공 시 호출측에서 reload 필요)
export function applyBackup(json: string): ImportResult {
  let parsed: BackupFile
  try {
    parsed = JSON.parse(json)
  } catch {
    return { ok: false, count: 0, error: '파일 형식이 올바르지 않습니다 (JSON 파싱 실패).' }
  }
  if (!parsed || parsed.app !== 'finqai' || typeof parsed.data !== 'object') {
    return { ok: false, count: 0, error: '핀큐AI 백업 파일이 아닙니다.' }
  }
  let count = 0
  for (const [key, val] of Object.entries(parsed.data)) {
    if (SENSITIVE.test(key) || typeof val !== 'string') continue
    localStorage.setItem(key, val)
    count++
  }
  return { ok: true, count }
}

// 파일 선택 → 복원 (숨은 input[type=file] 사용)
export function importLocalDataFromFile(onDone: (r: ImportResult) => void): void {
  const input = document.createElement('input')
  input.type = 'file'
  input.accept = 'application/json,.json'
  input.onchange = () => {
    const file = input.files?.[0]
    if (!file) {
      onDone({ ok: false, count: 0, error: '파일이 선택되지 않았습니다.' })
      return
    }
    const reader = new FileReader()
    reader.onload = () => onDone(applyBackup(String(reader.result || '')))
    reader.onerror = () => onDone({ ok: false, count: 0, error: '파일을 읽지 못했습니다.' })
    reader.readAsText(file)
  }
  input.click()
}
