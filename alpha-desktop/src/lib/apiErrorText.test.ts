/**
 * PC 실패 문구가 **고객이 읽을 문장**인지 고정한다 (조각 ㋕ᵃ).
 *
 * 던지는 형식은 지어낸 것이 아니라 `src/api/backend.ts:248` 그대로다 —
 *   `throw new Error(`${path} → ${res.status}: ${text || res.statusText}`)`
 * 본문 예시는 백엔드가 실제로 내는 FastAPI `{"detail": …}` 꼴이다.
 */
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  apiErrorText,
  hasApiErrorReason,
  isNotLoggedInMessage,
  NETWORK_FAIL_TEXT,
  NOT_LOGGED_IN_ACTION_TEXT,
} from './apiErrorText'

const thrown = (path: string, status: number, body: string) =>
  new Error(`${path} → ${status}: ${body}`)

describe('내부 API 경로와 상태코드가 고객에게 읽히지 않는다', () => {
  it('서버가 준 사유만 남는다 — 경로·코드·JSON 껍데기는 버린다', () => {
    const e = thrown('/api/conditions/scan', 500, '{"detail":"조건식 규칙이 비어 있습니다"}')
    // 수정 전: `조건검색 실패: /api/conditions/scan → 500: {"detail":"…"}`
    expect(apiErrorText(e, '조건검색을 실행하지 못했습니다.')).toBe('조건식 규칙이 비어 있습니다')
  })

  it('사유가 없으면 화면이 준 문장 + 상태코드를 괄호로 남긴다 (문의 단서)', () => {
    const e = thrown('/api/conditions', 502, '')
    expect(apiErrorText(e, '조건식 목록을 불러오지 못했습니다.')).toBe(
      '조건식 목록을 불러오지 못했습니다. (502)',
    )
  })

  /* ── 상태코드가 스스로 달고 오는 영어 한 마디는 사유가 아니다 ──────────────
     ★운영에서 실측한 자리다(2026-09-24)★ 그날 운영 DB 가 죽어 있어
     `POST /api/auth/login` 이 `500` + 평문 `Internal Server Error` 를 돌려줬고,
     `Step1Login.tsx` 가 「로그인 실패: Internal Server Error」를 그렸다.
     ★종전 시험은 그 반대를 못 박고 있었다★ 「평문 본문(statusText)은 그대로 사유로
     쓴다 — `Not Found`」. 그 규칙이 곧 이 결함이라 규칙째 바꾼다. */
  it('★운영 실측★ 500 + 평문 `Internal Server Error` 는 영어를 안 싣고 코드만 남긴다', () => {
    const e = thrown('/api/auth/login', 500, 'Internal Server Error')
    const out = apiErrorText(e, '잠시 후 다시 시도해주세요')
    expect(out).toBe('잠시 후 다시 시도해주세요 (500)')
    expect(out).not.toContain('Internal Server Error')
  })

  it('다른 상태코드의 표준 문구도 같다 — 코드만 남는다', () => {
    expect(apiErrorText(thrown('/api/conditions/9', 404, 'Not Found'), '실패')).toBe('실패 (404)')
    expect(apiErrorText(thrown('/api/x', 502, 'Bad Gateway'), '실패')).toBe('실패 (502)')
    expect(apiErrorText(thrown('/api/x', 503, 'Service Unavailable'), '실패')).toBe('실패 (503)')
    expect(apiErrorText(thrown('/api/x', 504, 'Gateway Timeout'), '실패')).toBe('실패 (504)')
  })

  it('대소문자·앞뒤 공백·끝 마침표만 무시한다', () => {
    expect(apiErrorText(thrown('/api/x', 500, '  internal server error. '), '실패')).toBe('실패 (500)')
  })

  it('★있는 말은 안 지운다(§178)★ 서버가 평문으로 적어 보낸 사유는 그대로 싣는다', () => {
    // 표준 문구와 «글자가 같은» 본문만 버린다. 그 밖의 평문은 서버가 한 말이다.
    expect(apiErrorText(thrown('/api/x', 500, '조건식 저장소가 잠겨 있습니다'), '실패')).toBe(
      '조건식 저장소가 잠겨 있습니다',
    )
    // 부분 일치로 넓히지 않는다 — 사유 안에 그 말이 들어 있어도 사유는 사유다.
    expect(apiErrorText(thrown('/api/x', 500, 'Internal Server Error — upstream kiwoom'), '실패')).toBe(
      'Internal Server Error — upstream kiwoom',
    )
    // 다른 상태코드의 문구는 그 자체가 «한 홉 더 갔다» 는 정보다.
    expect(apiErrorText(thrown('/api/x', 500, 'Bad Gateway'), '실패')).toBe('Bad Gateway')
  })

  it('경로 없이 던지는 꼴도 같은 잣대다', () => {
    expect(apiErrorText(new Error('500: Internal Server Error'), '실패')).toBe('실패 (500)')
  })

  it('★판정이 두 벌로 갈리지 않는다★ hasApiErrorReason 도 «사유 없음» 으로 읽는다', () => {
    expect(hasApiErrorReason(thrown('/api/auth/login', 500, 'Internal Server Error'))).toBe(false)
    expect(hasApiErrorReason(new Error('500: Internal Server Error'))).toBe(false)
    expect(hasApiErrorReason(thrown('/api/x', 500, '조건식 저장소가 잠겨 있습니다'))).toBe(true)
  })

  it('422 검증 오류처럼 detail 이 배열이면 지어내지 않는다 — [object Object] 를 보이지 않는다', () => {
    const e = thrown('/api/conditions', 422, '{"detail":[{"loc":["body","rules"],"msg":"field required"}]}')
    const out = apiErrorText(e, '조건식을 저장하지 못했습니다.')
    expect(out).toBe('조건식을 저장하지 못했습니다. (422)')
    expect(out).not.toContain('object Object')
  })

  it('JSON 인 척하다 깨진 본문도 고객에게 보이지 않는다', () => {
    expect(apiErrorText(thrown('/api/conditions', 500, '{깨짐'), '실패했습니다.')).toBe('실패했습니다. (500)')
  })

  /* ── 앞단이 그린 HTML 오류 페이지 ────────────────────────
     ★운영에서 직접 재다(2026-09-24 · 추측 0건)★ `api.krai.co.kr` 앞의
     nginx/1.24.0 에 큰 본문을 보내니 `413` + `text/html` 이 왔고, 본문은
     `<html><head><title>413 Request Entity Too Large</title></head>…` 이었다.
     앞 조각(`ᵈʳᵛ-h⁴ᵐ¹ᶠ`)은 «표준 영어 문구 한 줄» 만 버려서 이 페이지는
     평문 사유로 읽혔고, 그 태그가 토스트·라벨에 통째로 실렸다. */
  it('★운영 실측★ nginx 오류 페이지는 태그가 통째로 실리지 않는다 — 코드만 남는다', () => {
    const page = `<html>
<head><title>413 Request Entity Too Large</title></head>
<body>
<center><h1>413 Request Entity Too Large</h1></center>
<hr><center>nginx/1.24.0 (Ubuntu)</center>
</body>
</html>
`
    const out = apiErrorText(thrown('/api/strategies/import', 413, page), '전략을 올리지 못했습니다.')
    expect(out).toBe('전략을 올리지 못했습니다. (413)')
    expect(out).not.toContain('<')
    expect(out).not.toContain('nginx')
  })

  it('백엔드가 죽은 회의 502·504 페이지도 같다', () => {
    const p502 = `<html>
<head><title>502 Bad Gateway</title></head>
<body><center><h1>502 Bad Gateway</h1></center></body>
</html>`
    expect(apiErrorText(thrown('/api/logs', 502, p502), '로그를 불러오지 못했습니다.')).toBe(
      '로그를 불러오지 못했습니다. (502)',
    )
    // Cloudflare 등 다른 앞단은 `<!DOCTYPE html>` 로 열린다.
    const p504 = `<!DOCTYPE html>
<html><head><title>504 Gateway Time-out</title></head><body>…</body></html>`
    expect(apiErrorText(thrown('/api/logs', 504, p504), '로그를 불러오지 못했습니다.')).toBe(
      '로그를 불러오지 못했습니다. (504)',
    )
  })

  it('★판정이 두 벌로 갈리지 않는다★ hasApiErrorReason 도 «사유 없음» 으로 읽는다', () => {
    const page = `<html>
<head><title>502 Bad Gateway</title></head>
</html>`
    expect(hasApiErrorReason(thrown('/api/logs', 502, page))).toBe(false)
    expect(hasApiErrorReason(new Error(`502: ${page}`))).toBe(false)
  })

  it('★넓히지 않는다(§178)★ 사유 안에 홀화살괄호가 있어도 그 말은 살아 있다', () => {
    // 백엔드가 평문으로 적어 보낸 한국어 사유는 그대로 실는다 — 문서가 열리는 꼴만 버린다.
    expect(apiErrorText(thrown('/api/x', 500, '조건식 `a < b` 를 해석하지 못했습니다'), '실패')).toBe(
      '조건식 `a < b` 를 해석하지 못했습니다',
    )
    expect(apiErrorText(thrown('/api/x', 500, '<전략A> 가 이미 있습니다'), '실패')).toBe(
      '<전략A> 가 이미 있습니다',
    )
  })
})

describe('경로 없이 상태코드만 붙여 던지는 꼴도 같이 본다 (조각 ㋕ᵇ′)', () => {
  // `components/condition/conditionApi.ts:90` 의 `condFetch` 는 경로 없이
  //   `throw new Error(`${res.status}: ${text || res.statusText}`)`
  // 로 던진다. ㋕ᵃ 가 `ConditionSearchPanel` 6곳을 배선했지만 그때는 경로 있는
  // 꼴만 보고 있어 그 여섯 자리가 여전히 JSON 을 그대로 실었다.
  const condThrown = (status: number, body: string) => new Error(`${status}: ${body}`)

  it('서버가 준 사유만 남는다', () => {
    const e = condThrown(500, '{"detail":"조건식 목록을 불러올 수 없습니다"}')
    // 수정 전: `조건식 목록 조회 실패: 500: {"detail":"…"}`
    expect(apiErrorText(e, '잠시 후 다시 시도해주세요')).toBe('조건식 목록을 불러올 수 없습니다')
  })

  it('사유가 없으면 화면이 준 문장 + 상태코드를 괄호로 남긴다', () => {
    expect(apiErrorText(condThrown(502, ''), '잠시 후 다시 시도해주세요')).toBe(
      '잠시 후 다시 시도해주세요 (502)',
    )
  })

  it('detail 이 배열인 422 도 [object Object] 를 보이지 않는다', () => {
    const out = apiErrorText(condThrown(422, '{"detail":[{"msg":"field required"}]}'), '저장하지 못했습니다.')
    expect(out).toBe('저장하지 못했습니다. (422)')
    expect(out).not.toContain('object Object')
  })

  it('세 자리 숫자가 아닌 말은 건드리지 않는다 — 받은 그대로 싣는다', () => {
    expect(apiErrorText(new Error('2026: 수익률 집계 중'), '실패')).toBe('2026: 수익률 집계 중')
    expect(apiErrorText(new Error('오전 9: 장 시작'), '실패')).toBe('오전 9: 장 시작')
  })
})

describe('§178 — 없는 말을 지어내지 않고, 있는 말을 지우지 않는다', () => {
  it('서버가 준 사유 안에 영어가 있어도 걷어내지 않는다', () => {
    // 서버에 **닿은** 실패다. 「연결하지 못했습니다」라고 말하면 거짓이다.
    expect(apiErrorText(thrown('/api/x', 502, '{"detail":"upstream Failed to fetch"}'), '실패'))
      .toBe('upstream Failed to fetch')
  })

  it('메시지가 비었거나 [object Object] 면 화면이 준 문장만 싣는다', () => {
    expect(apiErrorText(new Error(''), '조건식을 삭제하지 못했습니다.')).toBe('조건식을 삭제하지 못했습니다.')
    expect(apiErrorText({ message: {} as unknown }, '실패했습니다.')).toBe('실패했습니다.')
    expect(apiErrorText(undefined, '실패했습니다.')).toBe('실패했습니다.')
  })

  it('Error 가 아닌 문자열도 그대로 싣는다 (String(e) 자리)', () => {
    expect(apiErrorText('인증이 만료되었습니다', '실패')).toBe('인증이 만료되었습니다')
  })
})

describe('상태코드로 분기하는 기존 코드를 깨지 않는다', () => {
  it('이 함수는 표시 직전에만 쓴다 — 원본 Error 의 message 는 그대로다', () => {
    const e = thrown('/api/kis/gate', 401, '')
    apiErrorText(e, '실패')
    // Step1Login.tsx:52 · finqConditionSymbolCheck.ts · strategySubmitFail.ts 가
    // 아직 이 문자열로 분기한다. 원본을 바꾸면 그쪽이 조용히 틀린다.
    expect(e.message).toContain('401')
  })
})

describe('서버에 닿지도 못한 갈래 — 영어를 고객에게 읽히지 않는다', () => {
  // ★옛 계약을 뒤집었다★ 종전 이 파일은 `Failed to fetch` 를 「형식이 다른 말」로 보고
  // 받은 그대로 실었다. `timedFetch` 가 AbortError 만 한국어로 바꾸고 나머지는 원본
  // TypeError 를 올리므로, 인터넷이 끊기거나 서버가 안 뜨면 이 함수를 쓰는 파일 49개
  // 가운데 자체 분기가 없는 45개가 「Failed to fetch」라는 영어를 보여 줬다.
  it('Failed to fetch → 한국어 사유 한 문장', () => {
    const out = apiErrorText(new TypeError('Failed to fetch'), '조건식을 삭제하지 못했습니다.')
    expect(out).toBe(NETWORK_FAIL_TEXT)
    expect(out).not.toContain('Failed to fetch')
  })

  // ★`fallback` 을 앞에 붙이지 않는다★ 이 함수를 쓰는 꼴이 둘이다 — 화면이 할 말을
  // 넘기는 꼴과, 「사유를 못 찾았다」는 자리표시자를 넘기고 화면 문장은 부르는 쪽이
  // 앞에 따로 붙이는 꼴(사유 추출기, `communityBlockState:65` 등 7곳)이다.
  // 붙이면 뒤쪽이 「알 수 없는 오류 서버에 연결하지 못했습니다 — …」가 된다.
  it('사유 추출기 꼴에서 「못 찾았다」와 사유를 같이 말하는 자기모순이 되지 않는다', () => {
    expect(apiErrorText(new TypeError('Failed to fetch'), '알 수 없는 오류'))
      .not.toContain('알 수 없는 오류')
  })

  it('`TypeError: ` 접두사가 붙어 와도 같다 (String(e) 자리)', () => {
    expect(apiErrorText('TypeError: Failed to fetch', '실패')).toContain('서버에 연결하지 못했습니다')
  })

  it('다른 브라우저·런타임이 쓰는 말도 같은 갈래다', () => {
    for (const m of ['NetworkError when attempting to fetch resource.', 'Load failed']) {
      expect(apiErrorText(new TypeError(m), '실패')).toContain('서버에 연결하지 못했습니다')
    }
  })

  it('★원인을 고르지 않는다★ 인터넷·서버 둘 다 짚는다', () => {
    // 「네트워크를 확인하세요」라고만 하면 서버가 죽은 날 고객이 자기 공유기만 붙잡는다.
    const out = apiErrorText(new TypeError('Failed to fetch'), '실패')
    expect(out).toContain('인터넷')
    expect(out).toContain('서버가 잠시 내려가')
  })

  it('완전 일치만 본다 — 문장 안에 섞여 오면 서버가 준 말이므로 건드리지 않는다', () => {
    expect(apiErrorText(new Error('Failed to fetch quotes from KRX'), '실패'))
      .toBe('Failed to fetch quotes from KRX')
  })

  it('타임아웃 문구(한국어)는 이미 사람 말이라 그대로 간다', () => {
    const t = '서버가 20초 안에 응답하지 않았습니다. 요청이 처리됐을 수도 있으니 다시 시도하기 전에 결과를 먼저 확인해 주세요.'
    expect(apiErrorText(new Error(t), '실패')).toBe(t)
  })

  it('원본 Error 의 message 는 그대로다 — 문자열로 분기하는 코드를 깨지 않는다', () => {
    const e = new TypeError('Failed to fetch')
    apiErrorText(e, '실패')
    // Step1Login.tsx:54 가 아직 `msg.includes('Failed to fetch')` 로 분기한다.
    expect(e.message).toBe('Failed to fetch')
  })
})

/**
 * 「로그인이 없다」는 사유를 고객이 **한국어로** 읽는다 (2026-09-20).
 *
 * 본문은 지어낸 것이 아니다 — 토큰이 없으면 `backend.ts:248` 이 `Authorization`
 * 헤더를 안 붙이고, `deps.py:8` 의 `HTTPBearer()` 가 fastapi 기본값인
 * `403 {"detail":"Not authenticated"}` 을 돌려보낸다.
 */
describe('영어 인증 문구가 고객 화면에 그대로 나가지 않는다', () => {
  it('FastAPI 기본 403 본문을 한국어로 바꾼다', () => {
    const e = thrown('/api/instances', 403, '{"detail":"Not authenticated"}')
    const out = apiErrorText(e, '등록하지 못했습니다.')
    // 수정 전: `Not authenticated`
    expect(out).toBe(NOT_LOGGED_IN_ACTION_TEXT)
    expect(out).not.toMatch(/[A-Za-z]{3}/) // 영어 단어가 한 개도 남지 않는다
  })

  it('JWT 표준 문구도 같은 갈래다', () => {
    const e = thrown('/api/strategies', 401, '{"detail":"Could not validate credentials"}')
    expect(apiErrorText(e, '실패')).toBe(NOT_LOGGED_IN_ACTION_TEXT)
  })

  it('경로 없는 꼴(`condFetch`)과 접두사 없는 꼴도 같이 본다', () => {
    expect(apiErrorText(new Error('403: {"detail":"Not authenticated"}'), '실패'))
      .toBe(NOT_LOGGED_IN_ACTION_TEXT)
    expect(apiErrorText(new Error('Not authenticated'), '실패')).toBe(NOT_LOGGED_IN_ACTION_TEXT)
  })

  it('★백엔드가 제 말로 알려 주는 한국어 사유는 그대로 간다★', () => {
    // `deps.py` 의 401 셋은 전부 한국어다 — 덮어쓰면 사유가 거리된다.
    const e = thrown('/api/instances', 401, '{"detail":"세션이 만료되었습니다. 다시 로그인해주세요."}')
    expect(apiErrorText(e, '실패')).toBe('세션이 만료되었습니다. 다시 로그인해주세요.')
  })

  it('★세션이 만료된 회, 「유효하지 않은 토큰입니다」 대신 할 일을 말한다★', () => {
    // 운영 실측(2026-09-24): 만료된 Bearer 로 /api/account/summary → 401 ·
    // {"detail":"유효하지 않은 토큰입니다.", "disclaimer":…}. '토큰' 은 고객이
    // 고칠 수 없는 내부 물건이라 그 한 줄로는 같은 버튼을 다시 누를 수밖에 없다.
    const e = thrown('/api/account/summary', 401, '{"detail":"유효하지 않은 토큰입니다."}')
    expect(apiErrorText(e, '계좌 정보를 불러오지 못했습니다.')).toBe(NOT_LOGGED_IN_ACTION_TEXT)
  })

  it('마침표가 없어도 같은 갈래다', () => {
    expect(isNotLoggedInMessage('유효하지 않은 토큰입니다')).toBe(true)
    expect(isNotLoggedInMessage('유효하지 않은 토큰입니다.')).toBe(true)
  })

  it('★부분 일치로 넓히지 않는다 — 뜻이 갈리는 말을 로그인 문제로 읽지 않는다★', () => {
    // 「사용자를 찾을 수 없습니다.」는 404 로도 여러 곳에서 난다(auth·crm_admin·
    // password_reset·trial·license_service) — 로그인 문제로 읽으면 없는 문제를 만든다.
    expect(isNotLoggedInMessage('사용자를 찾을 수 없습니다.')).toBe(false)
    // 그 문장을 품은 더 긴 사유도 통째로 덮지 않는다.
    expect(isNotLoggedInMessage('전략 A 는 유효하지 않은 토큰입니다 문구를 담고 있습니다')).toBe(false)
    // 백엔드가 이미 할 일을 말해 준 401 은 그 말이 그대로 간다.
    const e = thrown('/api/instances', 401, '{"detail":"세션이 만료되었습니다. 다시 로그인해주세요."}')
    expect(apiErrorText(e, '실패')).toBe('세션이 만료되었습니다. 다시 로그인해주세요.')
  })

  it('사유가 없는 403 은 종전대로 화면이 준 문장 + 상태코드다', () => {
    expect(apiErrorText(thrown('/api/instances', 403, ''), '등록하지 못했습니다.'))
      .toBe('등록하지 못했습니다. (403)')
  })

  it('빈 사유를 로그인 문제로 읽지 않는다', () => {
    expect(isNotLoggedInMessage('')).toBe(false)
    expect(isNotLoggedInMessage(null)).toBe(false)
    expect(isNotLoggedInMessage(undefined)).toBe(false)
  })

  it('★폰과 한 글자도 다르지 않다★ 같은 실패를 두 기기가 다르게 말하면 고객이 의심한다', () => {
    const phone = readFileSync(
      join(__dirname, '../../../alpha-mobile/src/lib/apiErrorText.ts'),
      'utf-8',
    )
    expect(phone).toContain(NOT_LOGGED_IN_ACTION_TEXT)
    // 판정 표식자도 같은 셋이다 — 한쪽만 늘어나면 갈라진다.
    for (const k of ['not authenticated', 'could not validate credentials', 'missing authorization']) {
      expect(phone).toContain(k)
    }
    // 백엔드가 한국어로 적어 보내지만 할 일이 안 남는 401 도 같은 셋이다.
    expect(phone).toContain('유효하지 않은 토큰입니다')
  })
})
