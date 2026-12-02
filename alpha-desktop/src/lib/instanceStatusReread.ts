/**
 * PC — 시작·중지·일시정지 결과가 «모른다» 로 끝난 회에 **그 자리에서 목록을 다시 읽고**
 * 서버가 말하는 상태를 그대로 옮기는 한 벌. (2026-09-20 · BACKLOG ᵈʳᵛ-a⁵ᵃ)
 *
 * ★고치는 것★ 세 판정(`instanceStartResult`·`instanceStopResult`·`instancePauseResult`)의
 * 모름 갈래는 여태 「목록을 새로고침해 상태를 확인해 주세요」로 끝났다. 그런데 이 세
 * 토스트가 뜨는 PC 화면은 `UnifiedDashboard` 한 곳이고, 그 화면에 「새로고침」은
 * **0건**이다(앞 회차가 `mockResetVerdict` 에서 센 그 자리와 같은 병 — BACKLOG ᵈʳᵛ-a⁵).
 * 게다가 이 갈래는 목록 상태를 **일부러 안 바꾸므로**(모르는 것을 단정하지 않는다)
 * 표의 「상태」 칸도 누른 적 없는 옛 값 그대로다 — 고객은 없는 버튼을 찾다가 결국
 * 같은 버튼을 한 번 더 누른다.
 *
 * ★그래서 «시키지» 않고 «한다»★ PC 에는 이미 목록을 지금 다시 읽는 한 벌이 있다
 * (`reloadInstances.reloadInstancesNow` — 2026-09-17 `ˢʳˢ-c¹ᵃ`). 화면이 그것을 부르고,
 * 이 함수가 그 결과를 한 문장으로 옮긴다.
 *
 * ★§178 — 다시 읽은 것과 알아낸 것은 다른 사실이다★ 다시 읽기가 실패했으면 그 사실을
 * 말하고, 목록에 그 계좌가 없으면 «없다» 고만 말한다. 모르는 상태 값은 원문 그대로
 * 적는다(표와 같은 규칙 — 지어내지 않는다).
 */

/**
 * 계좌 표 「상태」 칸에 실제로 서는 글자 한 벌.
 * ★화면과 이 문장이 같은 글자를 써야 한다★ 토스트가 「가동중」이라 하고 표가 「실행중」
 * 이라 하면 고객은 둘을 다른 것으로 읽는다 — 그래서 `UnifiedDashboard` 도 이것을 쓴다.
 */
export const INSTANCE_STATUS_LABEL: Record<string, string> = {
  running: '실행중', paused: '일시정지', stopped: '중지', error: '오류',
}

export interface InstanceStatusRereadInput {
  /** 목록을 다시 읽다가 실패했으면 그 사유, 읽었으면 `null`. */
  error: string | null
  /** 다시 읽은 목록에서 이 계좌가 갖고 있던 상태. 목록에 없으면 `null`. */
  status?: string | null
}

/**
 * 모름 갈래의 토스트 뒤에 이어 붙일 한 문장. **앞에 한 칸을 두고 시작한다**
 * (판정 문장 뒤에 그대로 이어 붙이는 자리다).
 */
export function instanceStatusRereadNote(input: InstanceStatusRereadInput): string {
  const err = (input.error || '').trim()
  if (err) {
    // 다시 읽기마저 못 했다 — 무엇이 참인지 여전히 모른다. 상태를 짐작하지 않는다.
    return ` 지금 목록을 다시 읽어 봤지만 그것도 실패했습니다(${err}) — 잠시 뒤 표의 「상태」 칸을 다시 봐 주세요.`
  }
  const raw = (input.status || '').trim()
  if (!raw) {
    // 읽기는 됐는데 그 계좌가 없다. '지워졌다' 고 단정하지 않는다 — 서버가 그 말을 한 적 없다.
    return ' 지금 목록을 다시 읽었지만 이 계좌가 목록에 없습니다 — 매매 화면을 다시 열어 확인해 주세요.'
  }
  // 모르는 값이면 원문 그대로 — 표의 규칙과 같다(§178).
  const label = INSTANCE_STATUS_LABEL[raw] ?? raw
  return ` 지금 목록을 다시 읽었습니다 — 서버가 말하는 이 계좌의 상태는 「${label}」 입니다.`
}
