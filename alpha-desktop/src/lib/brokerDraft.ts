/**
 * ★[뒤로] 로 물러났다 되돌아온 2단계는 고객이 고른 것을 하나도 기억하지 못했다
 *  (조각 ⓐ-2ᵐᵒᵇ²ᵇ¹ᵃ¹″ᵃ³ᵃ¹ᵃ¹)★
 *
 * 실측 — `Step2Broker` 의 `sel`(자산군·거래소·연결방식)은 그 컴포넌트의
 * `useState` 라, [뒤로] 로 **언마운트되면 사라진다**. 직전 조각(ᵃ³ᵃ¹ᵃ)이
 * 「이어서 연동하기」 손잡이로 **돌아가는 길만** 놓았을 뿐, 돌아간 자리는
 * 처음 화면이었다 — 대분류부터 네 칸을 다시 짚어야 했다.
 *
 * ★키는 일부러 기억하지 않는다★ `apiKey`·`apiSecret` 은 `Step2Broker` 안에
 * 그대로 두고 화면을 떠날 때 사라지게 한다. 화면 밖으로 올리면 로그인 화면에
 * 머무는 내내 시크릿이 메모리에 남고, 되돌아가지 않는 고객에게도 남는다.
 * 고른 것(공개된 이름들)과 키(시크릿)는 값의 성격이 다르므로 같이 올리지 않는다.
 * 그래서 아래 문구는 **키를 다시 넣어야 한다는 사실을 반드시 같이 말한다** —
 * 「다 기억했다」고 믿고 빈 칸인 채로 [연결 테스트] 를 눌러 실패하는 일이 없게.
 *
 * ★§178 — 지어내지 않는다★
 * · 이름을 모르는 id(`BROKERS` 에 없는 값)면 **아무 말도 하지 않는다**(`null`).
 * · 키 이야기는 그 방식이 실제로 키를 받을 때만 적는다(`needsKey`).
 * · 시크릿은 그 방식이 실제로 시크릿을 받을 때만 적는다(`needsSecret`).
 */
import { BROKERS } from '../types'
import { LOGIN_METHODS, type LoginMethodId } from './brokerCatalog'

/** 되살릴 수 있는 것 — 고른 값들만이다. 키는 여기에 **없다**(위 주석). */
export interface BrokerDraftSelection {
  brokerId: string
  loginMethod: LoginMethodId | ''
}

/**
 * 되돌아온 2단계 맨 위에 적을 한 줄.
 *
 * @returns 되살린 것이 없거나 이름을 모르면 `null` — 할 말이 없으면 만들지 않는다.
 */
export function brokerDraftNote(sel: BrokerDraftSelection): string | null {
  if (!sel.brokerId) return null
  const broker = BROKERS.find((b) => b.id === sel.brokerId)
  if (!broker) return null
  const method = sel.loginMethod ? LOGIN_METHODS[sel.loginMethod] : null
  const what = method ? `${broker.name} · ${method.label}` : broker.name
  const keyPart = method?.needsKey
    ? ` 다만 ${method.needsSecret ? '키와 시크릿은' : '키는'} 저장하지 않으므로 다시 넣어 주셔야 합니다.`
    : ''
  return `조금 전 고르셨던 「${what}」 을 그대로 다시 골라 두었습니다.${keyPart}`
}
