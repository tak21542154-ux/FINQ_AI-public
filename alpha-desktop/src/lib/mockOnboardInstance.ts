/**
 * mockOnboardInstance — 온보딩 '나중에 연동하기(모의)' 가 계좌를 만들기 전에 세는 것(조각 ㋕′)
 *
 * ★고치는 문제★ 이 경로는 이름을 고정 문자열 `'모의투자'` 로 넣는다. 자기 자신과만
 * 겹칠 수 있는 자리라 겹치려면 **온보딩 건너뛰기에 두 번 도달**해야 하는데, 세어 보니
 * 도달한다:
 *
 *   `LoginScreen.goStep2()` 는 Step2(증권사 연동창)를 띄울지를 ① 서버의 인스턴스 목록
 *   ② 로컬 플래그 `finq_onboarded_u{id}` 로 정한다. 그런데 ①의 실패가 `catch {}` 로
 *   조용히 삼켜진다. 이 프로그램은 백엔드가 잠들어 깨어나는 데 최대 2분 걸리는 것을
 *   이미 알고 있고(`BackendWakingNotice`), 그 2분 안에 **로컬 플래그가 없는 상태**
 *   (재설치 · 다른 PC · 저장소 삭제)로 로그인하면 **이미 계좌가 있는 고객에게도** Step2 가
 *   뜬다. 안내 팝업을 읽고 '계속' 을 누를 때쯤이면 서버는 깨어 있어 생성은 성공한다.
 *   → 고객 화면에 `모의투자` 가 둘. 어느 쪽에 자기 연습 기록이 있는지 알 수 없다.
 *
 * ★그래서 만들기 전에 목록을 한 번 더 본다★ 위 시나리오에서 다시 보는 시점은 서버가
 * 깨어난 뒤다. 이미 모의투자 계좌가 있으면 **새로 만들지 않고 그것을 쓴다.**
 *
 * ★조회가 또 실패하면 만든다★ 알 수 없다고 고객을 막지 않는다(모의투자 진입 자체를
 * 막지 않는다는 기존 방침 그대로). 다만 그때는 아는 게 없으므로 기본 이름을 쓴다.
 *
 * ★저장된 이름은 소급해 바꾸지 않는다★ 고객이 직접 고친 이름을 덮게 된다.
 * 여기서 정하는 것은 **새로 만들 때의 기본값**뿐이다.
 */

/** 서버 목록에서 이 판단에 실제로 쓰는 칸만. (`InstanceResponse` 의 부분집합) */
export interface MockOnboardRow {
  id: number
  name: string
  broker_type: string
  account_no?: string
  is_mock?: boolean
  status?: string
}

export interface MockOnboardPlan {
  /** `reuse` — 이미 있는 모의투자 계좌를 쓴다(새로 만들지 않는다). */
  action: 'reuse' | 'create'
  /** `reuse` 일 때 쓸 서버 행. `create` 면 null. */
  existing: MockOnboardRow | null
  /** `create` 일 때 넣을 이름. `reuse` 면 그 계좌의 이름 그대로. */
  name: string
}

/** 프로그램 내장 페이퍼 브로커의 브로커 코드 — 이 값 하나만 모의투자 계좌다. */
export const MOCK_BROKER_TYPE = 'mock'

/** 온보딩이 만드는 모의투자 계좌의 기본 이름. */
export const MOCK_BASE_NAME = '모의투자'

/**
 * 만들기 전 판단.
 *
 * @param rows 서버 인스턴스 목록. **조회에 실패했으면 `null`** 을 넘긴다
 *             (빈 배열 `[]` 은 '조회했고 하나도 없다' 이므로 뜻이 다르다).
 */
export function planMockOnboard(rows: MockOnboardRow[] | null): MockOnboardPlan {
  // 조회 실패 — 아는 게 없다. 고객을 막지 않고 기본 이름으로 만든다.
  if (!rows) return { action: 'create', existing: null, name: MOCK_BASE_NAME }

  const mine = rows.find((r) => r.broker_type === MOCK_BROKER_TYPE)
  if (mine) return { action: 'reuse', existing: mine, name: mine.name }

  // 모의투자 계좌는 없다. 다만 고객이 **다른 계좌를 `모의투자` 로 개명했을 수** 있으므로
  // 이름만 비켜 준다(브로커가 달라도 목록에서는 같은 글자로 보인다 — 조각 ㋕ 와 같은 병).
  return { action: 'create', existing: null, name: uniqueName(MOCK_BASE_NAME, rows) }
}

/** `모의투자` 가 이미 있으면 `모의투자 2`, 그것도 있으면 `모의투자 3` … */
function uniqueName(base: string, rows: MockOnboardRow[]): string {
  const taken = new Set(rows.map((r) => r.name.trim()))
  if (!taken.has(base)) return base
  for (let n = 2; n < 1000; n += 1) {
    const candidate = `${base} ${n}`
    if (!taken.has(candidate)) return candidate
  }
  return base
}
