/**
 * ★[연결 테스트] 를 누르기 전까지 「메인 화면으로 진입」 이 왜 꺼져 있는지 아무도
 *  말해 주지 않았다 (조각 ⓐ-2ᵐᵒᵇ²ᵇ¹ᵃ¹″ᵃ³ᵃ¹ᵃ¹ᵃ)★
 *
 * 실측 — `Step2Broker` 의 확인 버튼은 `disabled={testResult !== 'success' && !skipping}`
 * 한 줄로 잠긴다(`Step2Broker.tsx:421`). 그런데 `testResult` 가 `null` 인 동안
 * 결과 칸은 **비어 있다** — 잠긴 이유를 적는 자리가 화면에 0곳이었다.
 *
 * ★특히 [뒤로] 로 물러났다 돌아온 고객★ `testing`·`testResult` 도 그 컴포넌트의
 * `useState` 라 언마운트되면 사라진다. 직전 조각(ᵃ³ᵃ¹ᵃ¹, `ef0094564`)이 **고른 것은**
 * 되살렸으므로, 돌아온 화면은 자산군·거래소·연결방식이 다 채워져 있는데 초록색
 * 「연결 성공」만 없고 아래 버튼이 회색이다 — 고객이 보기엔 다 해 놓은 화면이 그냥
 * 안 눌리는 것이다.
 *
 * ★결과를 «되살리지» 않는다 (§178)★ 지난번 성공은 **그때 넣은 키로** 통과한 것이고
 * 그 키는 일부러 안 들고 있다(`lib/brokerDraft` 주석). 되살려 적으면 지금 빈 키로
 * 통과했다는 거짓말이 된다. 그래서 결과가 아니라 **다음에 할 일**을 적는다.
 *
 * ★지어내지 않는다 (§178)★
 * · 연결 방식을 아직 안 골랐으면 아무 말도 하지 않는다 — 다음 할 일은 위 선택칸이고,
 *   그건 화면이 이미 보여 주고 있다.
 * · 칸 이름은 그 방식이 실제로 쓰는 이름(`keyLabel`·`secretLabel`)만 적는다.
 * · 이미 눌러서 결과가 나왔거나 도는 중이면 입을 다문다 — 그 칸이 이미 말하고 있다.
 */
import { LOGIN_METHODS, type LoginMethodId } from './brokerCatalog'

export interface BrokerTestHintInput {
  /** 고른 연결 방식. 아직 안 골랐으면 `''`. */
  loginMethod: LoginMethodId | ''
  apiKey: string
  apiSecret: string
  /** [연결 테스트] 가 도는 중인가 — 버튼 자체가 「연결 테스트 중...」 이라고 적는다. */
  testing: boolean
  /** 이미 나온 결과. `null` 이면 아직 한 번도 안 눌렀거나 선택이 바뀌어 무효화됐다. */
  testResult: 'success' | 'fail' | null
}

/** 확인 버튼이 열리기까지 **남은 한 걸음**을 적는다. 할 말이 없으면 `null`. */
export function brokerTestHint(i: BrokerTestHintInput): string | null {
  if (i.testing) return null
  if (i.testResult !== null) return null

  const method = i.loginMethod ? LOGIN_METHODS[i.loginMethod] : null
  if (!method) return null

  const tail = '확인되면 아래 「메인 화면으로 진입」 이 열립니다.'
  if (method.needsKey && !i.apiKey) {
    return `「${method.keyLabel}」 을 넣으신 뒤 [연결 테스트] 를 눌러 주세요. ${tail}`
  }
  if (method.needsSecret && !i.apiSecret) {
    return `「${method.secretLabel}」 도 넣으신 뒤 [연결 테스트] 를 눌러 주세요. ${tail}`
  }
  return `[연결 테스트] 를 눌러 주세요. ${tail}`
}
