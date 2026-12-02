/**
 * BROKER_GUIDE_URL — PC 의 «발급 페이지 열기» 주소를 지키는 검사 (2026-09-16)
 *
 * ★왜 이 파일이 생겼나 — BACKLOG ㋐-2ᵇᵇ²ᵃ★ 폰에는 같은 표를 지키는 검사가 있는데
 * (`alpha-mobile/src/lib/brokerGuideUrl.test.ts`) **PC 표에는 0건**이었다. 그래서
 * 죽은 주소가 세 번 들어갔고(빗썸 404 · 코인원 `/404` · DB증권 인증서 불일치) 세 번
 * 다 **사람이 손으로 스물한 개를 열어 봐야** 찾았다(㋐-2ᵇᵇ · 207·208회차).
 *
 * 여기서 못박는 것은 «주소가 살아 있는가» 가 아니다 — 그건 네트워크가 필요하고
 * 이 검사는 그것을 알 수 없다(§178). 못박는 것은 **실측으로 고친 값이 옛 죽은 값으로
 * 되돌아가지 않는 것**과, 표 자체가 스스로 어긋나지 않는 것이다.
 */
import { describe, it, expect } from 'vitest'
import { BROKERS } from '../types'
import { BROKER_GUIDE_URL } from './brokerCatalog'
import { brokerSupport } from './brokerSupport'

/**
 * 발급 링크가 **없는 것이 맞는** id 와 그 사유.
 * ★여기에 새 id 를 적을 때는 사유를 같이 적어라★ 사유 없이 적으면 「빠뜨린 것」과
 * 「없는 것이 맞는 것」이 구별되지 않는다 — 이번 결함이 바로 그 꼴로 숨어 있었다.
 */
const NO_GUIDE_REASON: Record<string, string> = {
  // 모의투자는 붙는 주소가 없다(`BROKERS` 의 `apiUrl` 도 빈 문자열이다).
  mock: '모의투자 — 키를 받을 곳이 없다',
}

describe('BROKER_GUIDE_URL — PC 가 여는 «키 발급 페이지»', () => {
  it('고를 수 있는 곳은 전부 발급 링크를 가진다 — 사유 없이 비어 있으면 깨진다', () => {
    for (const b of BROKERS) {
      if (!brokerSupport(b.id).selectable) continue
      const covered = b.id in BROKER_GUIDE_URL || b.id in NO_GUIDE_REASON
      expect(covered, `${b.id}(${b.name}) 에 발급 페이지도 «없는 사유» 도 없다`).toBe(true)
    }
  })

  it('둘 다 가진 id 는 없다 — 「없는 것이 맞다」와 「있다」가 겹치면 안 된다', () => {
    for (const id of Object.keys(NO_GUIDE_REASON)) {
      expect(BROKER_GUIDE_URL[id], id).toBeUndefined()
    }
  })

  it('표에 «목록에 없는» id 를 적어 두지 않는다 — 아무도 못 여는 주소가 남는다', () => {
    const known = new Set(BROKERS.map((b) => b.id))
    for (const id of Object.keys(BROKER_GUIDE_URL)) {
      expect(known.has(id), `${id} 는 BROKERS 에 없다`).toBe(true)
    }
  })

  it('주소는 전부 https 다 — 키를 받는 페이지를 평문으로 열지 않는다', () => {
    for (const [id, url] of Object.entries(BROKER_GUIDE_URL)) {
      expect(url.startsWith('https://'), `${id}: ${url}`).toBe(true)
    }
  })

  it('실측으로 고친 네 곳은 죽은 옛 주소로 돌아가지 않는다', () => {
    // 2026-09-16 실측. 옛 값과 그때 본 것:
    //  · 빗썸  `www.bithumb.com/openapi`      → 404
    //  · 코인원 `coinone.co.kr/api-keys`       → `coinone.co.kr/404` 로 보내짐
    //  · DB증권 `openapi.db-fi.com`            → 인증서 호스트 불일치(브라우저 경고)
    //  · KB증권 `obiz.kbsec.com`               → DNS 없음(호스트 조회 실패)
    expect(BROKER_GUIDE_URL.bithumb).not.toContain('/openapi')
    expect(BROKER_GUIDE_URL.coinone).not.toContain('/api-keys')
    expect(BROKER_GUIDE_URL.db).not.toContain('db-fi.com')
    expect(BROKER_GUIDE_URL.kb).not.toContain('obiz.kbsec.com')

    expect(BROKER_GUIDE_URL.bithumb).toBe('https://www.bithumb.com/react/api-support/management-api')
    expect(BROKER_GUIDE_URL.coinone).toBe('https://coinone.co.kr/mypage/api')
    expect(BROKER_GUIDE_URL.db).toBe('https://openapi.dbsec.co.kr/about-openapi')
    expect(BROKER_GUIDE_URL.kb).toBe('https://openapi.kbsec.com/')
  })

  it('PC·폰이 같은 값을 적는다 — 세 벌로 갈라진 자리가 또 갈라지지 않게', () => {
    // ★폰 표를 여기서 import 하지 않는다★ 두 앱은 빌드가 갈려 있어 서로의 소스를
    // 끌어오면 tsc 가 깨진다. 그래서 **양쪽이 실측으로 맞춘 값**만 못박는다.
    // (표 전체를 기계가 대조하는 일은 BACKLOG ㋐-2ᵇᵇ²ᵇ 로 따로 남아 있다.)
    expect(BROKER_GUIDE_URL.db).toBe('https://openapi.dbsec.co.kr/about-openapi')
    expect(BROKER_GUIDE_URL.kiwoom).toBe('https://openapi.kiwoom.com/')
    expect(BROKER_GUIDE_URL.upbit).toBe('https://upbit.com/mypage/open_api_management')
  })
})
