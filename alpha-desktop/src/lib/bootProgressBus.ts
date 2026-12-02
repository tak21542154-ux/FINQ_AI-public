/**
 * bootProgressBus — 렌더러가 부팅 토스트(BootProgress)에 자기 단계를 올리는 자리.
 *
 * 왜 있나(조각 ㋏⁵ 의 실측):
 *   `BootProgress.tsx` 의 `STEP_LABEL` 에는 `hydrate`(📥 인스턴스 동기화)·`auto_start`
 *   (⚡ 자동 시작) 가 있는데 `electron/` 전체에 그 step 을 보내는 곳이 **0건**이다
 *   (`main.ts:302~326` 의 ocx_check·bridge_start·boot_complete 셋뿐).
 *   그 두 단계는 없는 일이 아니라 **다른 데서 일어난다** —
 *     · hydrate     : 렌더러 `hooks/useInstanceHydrate.ts` 의 `listInstances()`
 *     · auto_start  : 백엔드 `app/services/auto_start_runner.py`(lifespan 1회)
 *   그래서 IPC 를 새로 파지 않고(단계가 main 에 없으므로 팔 것도 없다) 렌더러 안에서
 *   같은 이벤트 목록에 얹는다.
 *
 * 고객이 겪던 일:
 *   `useInstanceHydrate` 의 `.catch()` 는 아무것도 띄우지 않는다. 백엔드가 안 떠 있거나
 *   토큰이 만료되면 인스턴스 목록이 빈 채로 남고, 부팅 토스트는 "부팅 완료 — 인스턴스
 *   자동 시작 대기" 를 적고 5초 뒤 사라진다. 왜 내 인스턴스가 없는지 화면 어디에도 없다.
 *
 * §178 — 여기서 만드는 문구는 전부 **관측한 값**이다(서버가 준 개수·status·auto_start).
 *   지어낸 진행률·성공 위장 없음.
 */
import { RENDERER_BOOT_STEPS, type BootEvent, type BootStatus } from './bootProgressState'
import { apiErrorText } from './apiErrorText'

export const BOOT_STEP_HYDRATE = RENDERER_BOOT_STEPS[0]
export const BOOT_STEP_AUTO_START = RENDERER_BOOT_STEPS[1]

type Listener = (event: BootEvent) => void
type RearmListener = () => void

const listeners = new Set<Listener>()
const rearmListeners = new Set<RearmListener>()
// 토스트가 아직 안 붙었거나(마운트 순서) 잠깐 사라진 사이에 올린 단계도 잃지 않는다.
const buffered: BootEvent[] = []
let hydrateClaimed = false

/** 렌더러가 올리는 단계인가(main 이 IPC 로 보내는 ocx_check·bridge_start·boot_complete 와 구분). */
export function isRendererBootStep(step: string): boolean {
  return (RENDERER_BOOT_STEPS as readonly string[]).includes(step)
}

/** 렌더러 단계 하나를 토스트에 올린다. */
export function publishBootStep(step: string, status: BootStatus, message?: string, at?: number): BootEvent {
  const event: BootEvent = { step, status, message, at: at ?? Date.now() }
  buffered.push(event)
  listeners.forEach((fn) => fn(event))
  return event
}

/** 토스트가 구독한다. 붙는 즉시 그동안 쌓인 단계를 그대로 받는다. */
export function subscribeBootSteps(fn: Listener): () => void {
  buffered.forEach((e) => fn(e))
  listeners.add(fn)
  return () => { listeners.delete(fn) }
}

/**
 * 이 단계는 **부팅** 단계다 — 첫 동기화 한 번만 올린다.
 * 매매 화면을 다시 열 때마다 토스트가 되살아나면 그건 부팅 안내가 아니라 소음이다.
 * 처음 부르면 `true`(내가 잡았다), 그 뒤로는 `false`.
 */
export function claimBootHydrateOnce(): boolean {
  if (hydrateClaimed) return false
  hydrateClaimed = true
  return true
}

/**
 * 로그인 경계를 넘었다 — 다음 로그인의 첫 동기화는 **그 세션의 부팅 단계**다(조각 ㋘).
 *
 * 왜 필요한가: 위 `hydrateClaimed` 는 모듈 전역이라 앱 실행당 한 번만 참을 준다.
 * 로그아웃→재로그인하면 `useInstanceHydrate` 는 다시 도는데 `reportBoot === false` 라
 * pending·fail·[다시 시도] 가 **전부 안 뜬다** — 동기화가 실패하면 목록이 빈 채로 남고
 * 화면은 그것을 「등록된 인스턴스가 없습니다」로 보여 준다(§178 — 계좌가 사라진 것처럼).
 *
 * 소음을 되살리지 않는다: 부르는 자리는 `alpha:auth-expired` **하나**다(로그아웃·회원탈퇴·
 * 토큰갱신 실패). 매매 화면을 다시 열었다고 되살아나지 않는다 — 조각 ㋖ 이 센 대로
 * `TradingScreen` 재마운트 경로 자체가 로그아웃→재로그인뿐이다.
 *
 * 앞 세션이 올린 렌더러 단계는 버린다 — 앞 계정의 인스턴스 개수를 이번 로그인의 결과처럼
 * 다시 흘리지 않는다(§178). main 이 올린 부팅 단계(OCX·Bridge)는 이번 실행에서 실제로
 * 일어난 일이므로 그대로 둔다.
 */
export function rearmBootHydrate(): void {
  hydrateClaimed = false
  for (let i = buffered.length - 1; i >= 0; i--) {
    if (isRendererBootStep(buffered[i].step)) buffered.splice(i, 1)
  }
  rearmListeners.forEach((fn) => fn())
}

/** 토스트가 구독한다 — 앞 세션의 렌더러 줄을 지우고 다음 세션 것을 받을 준비를 한다. */
export function subscribeBootHydrateRearm(fn: RearmListener): () => void {
  rearmListeners.add(fn)
  return () => { rearmListeners.delete(fn) }
}

/** 테스트 전용 — 모듈 전역 상태 초기화. */
export function resetBootProgressBus(): void {
  listeners.clear()
  rearmListeners.clear()
  buffered.length = 0
  hydrateClaimed = false
}

/** 동기화 성공. 몇 개를 받았는지 그대로 적는다(0개면 0개라고 적는다). */
export function hydrateOkMessage(count: number): string {
  const n = Number.isFinite(count) && count > 0 ? Math.floor(count) : 0
  return n === 0 ? '등록된 인스턴스 없음' : `인스턴스 ${n}개 동기화`
}

/**
 * 동기화 실패. 사유를 지어내지 않고 받은 것을 붙이되, **고객이 읽을 수 있는 꼴로만** 붙인다.
 *
 * ★새는 것을 실측했다(조각 ㋕ᶠ¹⁷)★ 이 문자열은 `hooks/useInstanceHydrate.ts:130` 이
 * `publishBootStep(BOOT_STEP_HYDRATE,'fail',…)` 로 실어 `components/system/BootProgress.tsx:145`
 * 가 그대로 그린다 — **앱을 켤 때마다 지나는 부팅 화면**이다. 그런데 `err` 는
 * `listInstances()`(`api/backend.ts:1013` → `apiFetch`)가 던진 것이라 원문이
 * `` `/api/instances → 503: <html>…</html>` `` 꼴이다. 즉 고객이 읽던 것은
 *   `인스턴스 목록을 불러오지 못했습니다 — /api/instances → 500: {"detail":"…"}`
 * 였다. 내부 API 경로와 JSON/HTML 껍데기를 걷어내고 **서버가 준 사유만** 남긴다.
 *
 * ★분기는 건드리지 않는다★ 같은 `err` 로 재시도 여부를 정하는
 * `lib/hydrateRetryPlan.isRetryableHydrateError`(`→ 401|403` 판정)는 `e.message` 원문을
 * 따로 읽는다 — 이 함수는 표시 직전 한 자리일 뿐이다.
 *
 * 사유가 아예 없을 때(`null`·공백)는 그대로 「서버 응답 없음」이다 — 그 경우는 정말로
 * 받은 것이 없다. 응답은 왔는데 사유만 없는 경우와 구분한다(그쪽은 상태코드를 남긴다).
 */
export function hydrateFailMessage(err: unknown): string {
  const raw =
    err instanceof Error ? err.message
      : typeof err === 'string' ? err
        : ''
  const reason = raw.trim()
    ? apiErrorText(err, '서버가 사유를 주지 않았습니다')
    : '서버 응답 없음'
  return `인스턴스 목록을 불러오지 못했습니다 — ${reason}`
}

export interface AutoStartRow {
  name?: string
  auto_start?: boolean
  status?: string
}

/**
 * 자동 시작 결과. **백엔드가 시작한 것을 관측만 한다** — 여기서 시작시키지 않는다.
 *   · 설정된 것이 없다        → skip (없는 단계를 성공으로 적지 않는다)
 *   · 전부 running            → ok
 *   · 하나라도 안 돌고 있다   → fail (고객은 돌고 있다고 믿는 자리다 — 토스트가 안 사라진다)
 */
export function autoStartStep(rows: AutoStartRow[]): { status: BootStatus; message: string } {
  const configured = rows.filter((r) => r.auto_start === true)
  if (configured.length === 0) {
    return { status: 'skip', message: '자동 시작으로 설정된 인스턴스 없음' }
  }
  const idle = configured.filter((r) => r.status !== 'running')
  if (idle.length === 0) {
    return { status: 'ok', message: `자동 시작 ${configured.length}개 가동중` }
  }
  const names = idle.map((r) => (r.name || '').trim()).filter(Boolean)
  const shown = names.slice(0, 2).join(', ')
  const more = names.length > 2 ? ` 외 ${names.length - 2}개` : ''
  const which = shown ? ` (${shown}${more})` : ''
  return {
    status: 'fail',
    message: `자동 시작 ${configured.length}개 중 ${idle.length}개가 가동중이 아닙니다${which}`,
  }
}
