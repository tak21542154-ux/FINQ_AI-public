/**
 * 앱의 「새 버전」 줄이 **운영이 실제로 주는 응답**으로도 맞게 나오는가 (2026-09-16)
 *
 * ★왜 따로 있나★ `appUpdateNotice.test.ts` 19건은 전부 **지어낸 응답**으로 잰다.
 * 모양이 맞는다는 전제 위에서 판정만 보는 것이라, 서버가 실제로 다른 칸 이름이나
 * 다른 형(`available` 이 `true` 가 아니라 `"true"` 라거나)을 주면 **앱은 조용히
 * 아무것도 안 보여 준다** — `appUpdateNotice` 는 모르면 `unknown` 이고 그 줄은
 * 아예 안 그려지기 때문이다. 즉 실패가 «화면에 아무 일도 안 일어남» 으로 나타나
 * 아무도 못 본다.
 *
 * ★실제로 그 통로가 죽어 있었다★ 2026-09-16 에 운영을 재 보니
 * `/download/version` 이 `latest_version: null · available: false` 였고
 * `/download` 는 404 였다(서버에 APK_* 설정이 0건). 파일은 `/dl/` 에 있는데
 * 알리는 통로만 끊겨 있었다 — 새 판을 올려도 이미 깔린 앱은 영영 옛 버전에 남는다.
 * 설정을 넣어 살렸고, 이 파일은 **그때 운영이 돌려준 진짜 응답을 박아** 둔다.
 *
 * ★망을 타지 않는다★ 테스트가 실제 서버를 부르면 서버가 잠깐 죽거나 값이 바뀔 때마다
 * 빨강이 되어 곧 무시당한다. 대신 **그날 받은 응답을 그대로 기록**해 두고 그것으로
 * 잰다. 서버 응답 모양이 바뀌면 이 파일을 함께 고쳐야 하고, 그게 이 파일의 목적이다.
 */
import { describe, expect, it } from 'vitest'
import { appUpdateLabel, appUpdateNotice, isUpdateTappable } from './appUpdateNotice'

/**
 * 2026-09-16 10:09 KST 에 `GET https://api.krai.co.kr/download/version` 이
 * 실제로 돌려준 몸통. 칸 이름·형까지 그대로다(불필요한 `disclaimer` 는 뺐다 —
 * 이 판정에 쓰이지 않고, 길어서 읽기만 어렵다).
 */
const LIVE_RESPONSE = {
  latest_version: '1.0.4',
  source: 'config',
  available: true,
  download_path: '/download',
} as const

/** 설정을 넣기 «전» 에 운영이 돌려주던 것. 이 꼴에서도 앱이 헛말을 하면 안 된다. */
const LIVE_RESPONSE_BEFORE_FIX = {
  latest_version: null,
  source: null,
  available: false,
  download_path: null,
} as const

describe('운영이 실제로 주는 응답 (2026-09-16 기록)', () => {
  it('크래시 판(v1.0.3)을 쓰는 고객에게 «새 버전 · 눌러서 내려받기» 를 보여 준다', () => {
    const n = appUpdateNotice('1.0.3', LIVE_RESPONSE)
    expect(n.kind).toBe('update')
    expect(appUpdateLabel(n)).toBe('새 버전 v1.0.4 이 나왔습니다 · 눌러서 내려받기')
    expect(isUpdateTappable(n)).toBe(true)
  })

  it.each(['1.0.0', '1.0.1', '1.0.2', '1.0.3'])(
    'v%s — 크래시를 겪는 판은 전부 «받으라» 고 말한다',
    (installed) => {
      expect(appUpdateNotice(installed, LIVE_RESPONSE).kind).toBe('update')
    },
  )

  it('이미 v1.0.4 인 고객에게는 «최신» 이라고만 한다(없는 업데이트를 권하지 않는다)', () => {
    const n = appUpdateNotice('1.0.4', LIVE_RESPONSE)
    expect(n.kind).toBe('latest')
    expect(appUpdateLabel(n)).toBe('최신 버전입니다')
    expect(isUpdateTappable(n)).toBe(false)
  })

  it('사내 선행 빌드(v1.1.0)에게 되돌리라고 하지 않는다', () => {
    expect(appUpdateNotice('1.1.0', LIVE_RESPONSE).kind).toBe('latest')
  })

  it('★설정 넣기 전의 응답에서는 아무 줄도 그리지 않는다★', () => {
    // 이때 "최신 버전입니다" 라고 하면 **거짓말**이다 — 서버는 최신이 뭔지 몰랐다.
    const n = appUpdateNotice('1.0.3', LIVE_RESPONSE_BEFORE_FIX)
    expect(n.kind).toBe('unknown')
    expect(appUpdateLabel(n)).toBeNull()
  })

  it('요청 자체가 실패해도(null) 헛말을 하지 않는다', () => {
    expect(appUpdateLabel(appUpdateNotice('1.0.3', null))).toBeNull()
  })
})

describe('서버 응답 모양이 바뀌면 여기서 걸린다', () => {
  it('latest_version 은 문자열이고 available 은 진짜 boolean 이다', () => {
    // 형이 바뀌면(예: available 이 "true" 문자열) `=== true` 비교가 깨져
    // 「내려받을 수 없습니다」로 조용히 뒤집힌다 — 화면만 봐서는 못 찾는다.
    expect(typeof LIVE_RESPONSE.latest_version).toBe('string')
    expect(typeof LIVE_RESPONSE.available).toBe('boolean')
  })

  it('버전이 «점 세 자리» 라도 문자열 비교로 뒤집히지 않는다', () => {
    // 1.0.10 은 문자열로는 1.0.4 보다 작다 — 그 함정을 여기서도 못박는다.
    expect(appUpdateNotice('1.0.4', { ...LIVE_RESPONSE, latest_version: '1.0.10' }).kind)
      .toBe('update')
    expect(appUpdateNotice('1.0.10', LIVE_RESPONSE).kind).toBe('latest')
  })

  it('available 이 false 면 내려받기를 권하지 않고 그대로 적는다', () => {
    const n = appUpdateNotice('1.0.3', { ...LIVE_RESPONSE, available: false })
    expect(appUpdateLabel(n)).toBe('새 버전 v1.0.4 이 있지만 지금은 내려받을 수 없습니다')
    expect(isUpdateTappable(n)).toBe(false)
  })
})
