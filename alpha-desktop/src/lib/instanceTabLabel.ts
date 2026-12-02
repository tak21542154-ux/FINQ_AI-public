/**
 * instanceTabLabel — 인스턴스 탭에 «보이는» 이름 글자를 정한다(이름 자체는 바꾸지 않는다).
 *
 * ★왜 (2026-11-14 토니)★ 탭에 「모의」가 겹쳐 나왔다.
 *   · 내장 모의투자(`mock`) 탭: [모의] 이름표 + `모의투자` + [모의] 배지 → 무엇의 모의인지도 모른다.
 *   · 증권사 모의 탭: [키움] + `키움증권 모의투자` + [모의] 배지 → 「모의투자」가 배지와 중복.
 * 정한 표기(토니 확정 — "박스는 냅두고 글자를 빼 달라"):
 *   · 박스(증권사 이름표·[모의] 배지)는 그대로 둔다.
 *   · 내장 모의투자는 이름 글자를 `국내주식` 으로 — 내장 모의 브로커는 국내주식이다
 *     (`BROKERS` 의 mock.assetClass === 'stock'). 「모의」는 박스가 말한다.
 *   · 그 밖의 모의 계좌는 이름 끝의 ` 모의투자` 를 뗀다.
 * 고객이 직접 지은 이름은 그대로 둔다 — 자동 생성 꼴과 맞을 때만 바꿔 보인다.
 * 원래 이름은 hover(`title`)로 늘 읽힌다.
 */
const MOCK_AUTO_NAME = /^모의투자(\s+\d+)?$/
const MOCK_SUFFIX = /\s+모의투자$/

export function instanceTabLabel(inst: { name: string; brokerType: string; isMock: boolean }): string {
  const name = inst.name ?? ''
  if ((inst.brokerType ?? '').trim().toLowerCase() === 'mock') {
    const m = MOCK_AUTO_NAME.exec(name.trim())
    const text = m ? `국내주식${m[1] ? ` ${m[1].trim()}` : ''}` : name
    return text
  }
  if (inst.isMock) {
    const stripped = name.replace(MOCK_SUFFIX, '').trim()
    return stripped || name
  }
  return name
}
