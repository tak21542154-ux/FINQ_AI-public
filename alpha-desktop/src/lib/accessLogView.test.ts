/**
 * 접속 기록 표기 규칙 — 이름표·갈래·빈 상태 문구.
 *
 * ★여기서 못박는 것★ 고를 수 있는 갈래가 **백엔드가 실제로 적는 값**과 어긋나면
 * 고객은 고를 때마다 0건을 본다. 아래 BACKEND_EVENTS 는 `alpha-backend/app/api/
 * routes/auth.py` 의 `_log_access(...)` 호출부를 그대로 옮긴 것이다(2026-09-14 실측).
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  accessEventLabel, accessLogsEmptyState, ACCESS_EVENT_FILTERS, accessEventFilters,
  accessDeviceLabel, accessDeviceFilters, accessFilterVisible,
  accessClientAppLabel, accessClientAppFilters, accessDeviceCellLabel,
  accessLogKey, appendAccessLogs, accessLogRowKey,
  ACCESS_LOG_INTRO_LINES, ACCESS_LOG_CHANGE_PW_LABEL, ACCESS_DAYS_OPTIONS,
} from './accessLogView'

/** auth.py 가 실제로 적는 이벤트 — `:56,224,249`(login) · `:245`(login_fail) · `:256`(token_refresh). */
const BACKEND_EVENTS = ['login', 'login_fail', 'token_refresh'] as const

/**
 * VALID_EVENTS 에는 있으나 **PC 고객이 고르면 반드시 0건**인 값.
 *
 * ★2026-09-30(조각 ᵈʳᵛ-ˡᵒᵍᵒᵘᵗᵃᶜˡ¹) — 지금은 **비어 있다**★ 종전에 여기 있던 값은
 * `logout` 하나였다. 앞 조각(ᵈʳᵛ-ˡᵒᵍᵒᵘᵗᵃᶜˡ)이 백엔드 `POST /api/auth/logout` 을
 * 세우고 **폰**만 그것을 불렀고, PC(`TitleBar.tsx`)의 로그아웃은 토큰만 버려서
 * PC 만 쓰는 고객이 고르면 반드시 0건이었다. 이 조각에서 PC 도 부른다 —
 * `clearAuth('logout')` 이 토큰을 버리기 전에 `recordLogout()` 을 부른다
 * (`api/backend.ts`). 그래서 `logout` 은 아래 `NEWLY_RECORDED` 로 옮겼다.
 *
 * ★비워 두고 지우지 않는다★ 「적히지 않는 값을 고르게 두지 않는다」는 규칙(§178)은
 * 그대로 살아 있어야 한다. `VALID_EVENTS`(`access_logs.py:33`)에 있다는 것만으로
 * 셀렉트에 올리는 다음 회차를 이 빈 배열이 막는다 — 그때는 **적는 자리를 먼저
 * 세우고** 여기가 아니라 `NEWLY_RECORDED` 에 넣어야 한다.
 */
const NEVER_RECORDED: readonly string[] = []

/**
 * 2026-09-30(조각 ᵈʳᵛ-ᵖʷᵃᶜˡᵒᵍ)부터 **적기 시작한** 값 — `password_reset.py` 의 세 자리
 * (`reset_confirm`·`reset_by_phone_confirm`·`change_password`).
 * 조각 ᵈʳᵛ-ᵖʷᵃᶜˡᵒᵍ¹ 에서 **셀렉트에도 올렸다** — 적히는데 못 고르면, 토큰 갱신이 가장
 * 많은 이 화면에서 고객이 그 줄을 눈으로 찾아야 한다.
 */
const NEWLY_RECORDED = ['password_reset', 'password_change'] as const

/**
 * 2026-09-30(조각 ᵈʳᵛ-ˡᵒᵍᵒᵘᵗᵃᶜˡ¹)부터 **PC 도 적는** 값 — `clearAuth('logout')` 이
 * `recordLogout()` 을 부른다(`api/backend.ts`). 백엔드 `auth.py:260` 의
 * `POST /api/auth/logout` 이 `_log_access(request, "logout", ...)` 한 줄을 적는다.
 * ★`BACKEND_EVENTS` 에 합치지 않은 까닭★ 그 상수는 `auth.py` 의 «로그인 계열»
 * 세 자리를 그대로 옮긴 것이라 출처가 다르다 — 옮겨 온 자리를 흐리지 않는다.
 */
const PC_RECORDED_LOGOUT = 'logout' as const

describe('ACCESS_EVENT_FILTERS', () => {
  it('백엔드가 적는 이벤트는 전부 셀렉트에서 고를 수 있다', () => {
    const values = ACCESS_EVENT_FILTERS.map((f) => f.value)
    for (const ev of BACKEND_EVENTS) {
      expect(values, `${ev} 를 고를 수 없다`).toContain(ev)
    }
  })

  it('★§178★ PC 가 안 적는 이벤트는 고르게 두지 않는다 — PC 고객이 고르면 반드시 0건이다', () => {
    const values = ACCESS_EVENT_FILTERS.map((f) => f.value)
    for (const ev of NEVER_RECORDED) {
      expect(values, `${ev} 는 PC 가 부르는 자리가 0건인데 고를 수 있다`).not.toContain(ev)
    }
  })

  it('★PC 가 적기 시작한 「로그아웃」을 셀렉트에서 좁힐 수 있다★', () => {
    const f = ACCESS_EVENT_FILTERS.find((x) => x.value === PC_RECORDED_LOGOUT)
    expect(f, 'PC 가 적는데 고를 수 없다').toBeTruthy()
    // ★칩 이름과 줄 이름표가 갈리면 고객이 고른 것과 목록에 뜬 글자가 달라진다★
    expect(f!.label).toBe(accessEventLabel(PC_RECORDED_LOGOUT).label)
    expect(f!.label).toBe('로그아웃')
  })

  it('★적기 시작한 두 값은 셀렉트에서 좁힐 수 있다★', () => {
    const values = ACCESS_EVENT_FILTERS.map((f) => f.value)
    for (const ev of NEWLY_RECORDED) {
      expect(values, `${ev} 는 적히는데 고를 수 없다`).toContain(ev)
    }
    // ★한 갈래로 뭉개지 않았다★ 「비밀번호 변경」만 좁혀 보는 길이 남아야 한다 —
    // 그 줄은 «현재 비밀번호를 아는 누군가가 바꿨다» 는 뜻이라 가장 급하다.
    // ★2026-09-30(조각 ᵈʳᵛ-ᵖʷʳᵛᵉᑫ) 둘 → 셋★ `password_reset_request` 가 늘었다.
    // 이 수를 올리는 것은 규칙을 무르게 하는 것이 아니다 — 규칙은 «뭉개지 마라» 이고,
    // 세 값이 각각 서면 그것이 더 지켜진다(아래 시험이 세 이름이 다름을 못 박는다).
    expect(values.filter((v) => v.startsWith('password_'))).toHaveLength(3)
  })

  it('★새로 올린 값도 표에서는 한국어로 읽힌다★', () => {
    for (const ev of NEWLY_RECORDED) {
      const { label } = accessEventLabel(ev)
      expect(label, `${ev} 가 원문 영문으로 뜬다`).not.toBe(ev)
      expect(label).toMatch(/비밀번호/)
    }
    // 두 사건은 **서로 다른 이름**이어야 한다 — 재설정은 현재 비밀번호를 모르는
    // 사람도 할 수 있고 변경은 아는 사람만 한다. 보안 화면에서 그 둘을 한 이름으로
    // 뭉개면 고객이 «내가 한 것인지» 를 가를 수 없다.
    expect(accessEventLabel('password_reset').label)
      .not.toBe(accessEventLabel('password_change').label)
    expect(accessEventLabel('password_reset').label).toBe('비밀번호 재설정')
    expect(accessEventLabel('password_change').label).toBe('비밀번호 변경')
  })

  // ── 이메일 변경 (2026-09-30 · 조각 ᵈʳᵛ-ᵉᵐᵃⁱˡᵃᶜˡ) ──
  //
  // ★왜 이 갈래가 급한가★ 이메일 주소는 `password_reset.py` `_send_reset_email` 이
  // **재설정 코드를 보내는 곳**이다. 세션을 쥔 누군가가 그것을 갈아 끼우면 이후의
  // 「비밀번호 찾기」가 통째로 그 사람에게 간다 — 비밀번호를 바꾼 것과 같은 무게다.
  // 그런데 그 자리(`auth.py` `change_my_email`)는 이 조각 전까지 `_log_access` 호출이
  // **0건**이었다(남긴 것은 고객이 못 보는 `logger.info` 한 줄뿐).
  it('★백엔드가 실제로 `email_change` 를 적는다★ — 안 적히면 고를 때마다 0건이다', () => {
    const py = readFileSync(
      join(__dirname, '../../../alpha-backend/app/api/routes/auth.py'), 'utf8',
    )
    expect(py, 'change_my_email 이 접속 기록을 안 남긴다').toMatch(
      /_log_access\(request, "email_change"/,
    )
    const al = readFileSync(
      join(__dirname, '../../../alpha-backend/app/api/routes/access_logs.py'), 'utf8',
    )
    const m = al.match(/VALID_EVENTS = \{([^}]*)\}/)
    expect(m, 'VALID_EVENTS 를 못 찾았다').toBeTruthy()
    // 안 받으면 `record_access` 가 `unknown` 으로 갈아 적고, 고객은 영문을 본다.
    expect(m![1], 'email_change 를 백엔드가 안 받는다').toContain('"email_change"')
  })

  it('★「이메일 변경」은 셀렉트에 서고 「비밀번호 변경」과 다른 이름이다★', () => {
    expect(ACCESS_EVENT_FILTERS.map((f) => f.value)).toContain('email_change')
    const label = accessEventLabel('email_change').label
    expect(label, 'email_change 가 원문 영문으로 뜬다').not.toBe('email_change')
    expect(label).toBe('이메일 변경')
    // 두 사건을 한 이름으로 뭉개면 「내 계정에서 무엇이 갈렸나」를 가를 수 없다.
    expect(label).not.toBe(accessEventLabel('password_change').label)
  })

  it('★안 바뀐 회에는 안 적는다(§178)★ — 형식 오류·중복·같은 주소', () => {
    const py = readFileSync(
      join(__dirname, '../../../alpha-backend/app/api/routes/auth.py'), 'utf8',
    )
    // 「같은 주소를 다시 저장」한 회에 줄이 서면 고객은 «내 이메일이 갈렸다» 고 읽는다.
    // 보안 화면에서 그것은 거짓 경보다.
    expect(py).toMatch(/if not unchanged:[\s\S]{0,200}?_log_access\(request, "email_change"/)
  })

  // ── 재설정 «요청» (2026-09-30 · 조각 ᵈʳᵛ-ᵖʷʳᵛᵉᑫ) ──
  //
  // ★왜 이 갈래가 급한가★ 여태 이 화면에 서던 「비밀번호 재설정」은
  // `reset_confirm`·`reset_by_phone_confirm` 이 적는 것이라 **코드를 맞혀 비밀번호가
  // 실제로 바뀐 회**만이다. 즉 탈취자가 코드를 요청해 놓고 못 맞히면 이 화면에는
  // **한 줄도 안 남았다** — 그런데 그것이 계정 탈취의 **가장 이른 신호**다.
  it('★백엔드가 실제로 `password_reset_request` 를 적는다★ — 안 적히면 고를 때마다 0건이다', () => {
    const py = readFileSync(
      join(__dirname, '../../../alpha-backend/app/api/routes/password_reset.py'), 'utf8',
    )
    // 두 채널(이메일 코드·SMS 인증번호) 둘 다에서 적는다.
    const hits = [...py.matchAll(/_log_access\(request, "password_reset_request"/g)]
    expect(hits, '요청 자리가 접속 기록을 안 남긴다').toHaveLength(2)
    const al = readFileSync(
      join(__dirname, '../../../alpha-backend/app/api/routes/access_logs.py'), 'utf8',
    )
    const m = al.match(/VALID_EVENTS = \{([^}]*)\}/)
    expect(m, 'VALID_EVENTS 를 못 찾았다').toBeTruthy()
    expect(m![1], 'password_reset_request 를 백엔드가 안 받는다')
      .toContain('"password_reset_request"')
  })

  it('★§178 — 코드가 실제로 나간 회만 적는다★ 미등록 이메일·불일치·쿨다운은 0줄이다', () => {
    const py = readFileSync(
      join(__dirname, '../../../alpha-backend/app/api/routes/password_reset.py'), 'utf8',
    )
    // 이메일 쪽: `user is not None` 안에서만 적는다 — `else`(미등록) 가지에는 없다.
    // ★그 가지만 잘라서 본다★ 파일 끝까지 자르면 뒤에 오는 SMS 라우트의 호출이
    //  같이 걸려 이 시험이 아무것도 못 막는다(그 실수를 한 번 했다).
    const from = py.indexOf('# 존재하지 않는 이메일')
    expect(from, '미등록 이메일 가지를 못 찾았다').toBeGreaterThan(-1)
    const elseBranch = py.slice(from, py.indexOf('@router', from))
    expect(elseBranch, '미등록 이메일인데 줄을 남긴다')
      .not.toMatch(/_log_access\(request, "password_reset_request"/)
    // 쿨다운으로 넘어간 가지에도 없어야 한다 — 새 코드를 한 건도 안 보낸 회다.
    expect(py).not.toMatch(
      /쿨다운 중[\s\S]{0,120}?_log_access\(request, "password_reset_request"/,
    )
  })

  it('★「재설정」과 「재설정 요청」은 서로 다른 이름이다★ 뭉개면 «내가 한 것인지» 를 못 가른다', () => {
    const values = ACCESS_EVENT_FILTERS.map((f) => f.value)
    expect(values).toContain('password_reset_request')
    expect(accessEventLabel('password_reset_request').label).toBe('비밀번호 재설정 요청')
    expect(accessEventLabel('password_reset_request').label)
      .not.toBe(accessEventLabel('password_reset').label)
    // ★차례는 «요청 → 재설정»★ 일이 벌어지는 순서 그대로 선다.
    expect(values.indexOf('password_reset_request'))
      .toBe(values.indexOf('password_reset') - 1)
    // ★「이메일 변경」은 「비밀번호 변경」 바로 뒤에 그대로 있어야 한다★ 폰 시험이
    //  이 파일을 직접 읽어 그 차례를 못 박는다 — 사이에 끼면 그 규칙이 깨진다.
    expect(values.indexOf('email_change')).toBe(values.indexOf('password_change') + 1)
  })

  it('★이 줄은 「로그인 실패」와 같은 무게로 눈에 띈다★ 바뀐 뒤에는 이미 늦다', () => {
    // «내가 안 했으면 지금 당장 봐야 하는» 회다. 회색으로 두면 토큰 갱신에 파묻힌다.
    expect(accessEventLabel('password_reset_request').cls)
      .toBe(accessEventLabel('login_fail').cls)
    expect(accessEventLabel('password_reset_request').cls).toBe('text-loss')
  })

  it('첫 갈래는 「전체」(빈 값)다 — 기본이 안 좁힌 상태여야 한다', () => {
    expect(ACCESS_EVENT_FILTERS[0]).toEqual({ value: '', label: '전체' })
  })

  it('필터 이름은 표의 이름표와 어긋나지 않는다', () => {
    for (const f of ACCESS_EVENT_FILTERS) {
      if (!f.value) continue
      expect(f.label).toBe(accessEventLabel(f.value).label)
    }
  })
})

describe('accessEventLabel', () => {
  it('백엔드 값을 고객이 읽는 말로 바꾼다', () => {
    expect(accessEventLabel('login').label).toBe('로그인')
    expect(accessEventLabel('login_fail').label).toBe('로그인 실패')
    expect(accessEventLabel('token_refresh').label).toBe('토큰 갱신')
  })

  it('로그인 실패는 경고색, 로그인은 강조색이다', () => {
    expect(accessEventLabel('login_fail').cls).toContain('loss')
    expect(accessEventLabel('login').cls).toContain('profit')
  })

  it('★§178★ 모르는 값은 지어내지 않고 원문을 그대로 적는다', () => {
    expect(accessEventLabel('sso_login').label).toBe('sso_login')
    expect(accessEventLabel('').label).toBe('-')
  })
})

describe('accessLogsEmptyState', () => {
  it('구분으로 좁혀 0건이면 그 이름을 되읊고 되돌리라고 말한다', () => {
    const e = accessLogsEmptyState('login_fail')
    expect(e.text).toContain('로그인 실패')
    expect(e.hint).toContain('로그인 실패')
    expect(e.hint).toContain('「전체」로 되돌리거나')
  })

  it('안 좁혔으면 기간 탓으로만 말한다 — 없는 구분을 지어내지 않는다', () => {
    const e = accessLogsEmptyState('')
    expect(e.text).toBe('접속 기록이 없습니다')
    expect(e.hint).not.toContain('구분')
    expect(e.hint).toContain('기간')
  })

  it('공백만 넘어온 것은 좁힌 것이 아니다', () => {
    expect(accessLogsEmptyState('   ')).toEqual(accessLogsEmptyState(''))
  })

  it('★§178★ 두 갈래 다 «서버 조회에 성공» 을 먼저 말한다 — 0건과 조회실패를 섞지 않는다', () => {
    for (const ev of ['', 'login', 'login_fail']) {
      expect(accessLogsEmptyState(ev).hint).toContain('서버 조회에 성공했고')
    }
  })

  it('모르는 구분 값이 와도 원문을 되읊는다(지어내지 않는다)', () => {
    expect(accessLogsEmptyState('sso_login').text).toContain('sso_login')
  })
})

// ── [기기] 로 좁히기 ────────────────────────────────────────────────────────
describe('accessDeviceFilters — 갈래를 화면이 짓지 않는다', () => {
  it('서버가 준 기기만 오른다(§178 — 없는 갈래는 안 만든다)', () => {
    const opts = accessDeviceFilters(['desktop', 'mobile'])
    expect(opts.map((o) => o.value)).toEqual(['', 'desktop', 'mobile'])
    expect(opts.map((o) => o.label)).toEqual(['전체', '데스크톱', '모바일'])
  })

  it('서버가 그 칸을 안 주면(옛 백엔드) [전체] 하나뿐이다 — 화면은 그때 칸을 감춘다', () => {
    expect(accessDeviceFilters(undefined)).toEqual([{ value: '', label: '전체' }])
    expect(accessDeviceFilters([])).toHaveLength(1)
  })

  it('중복·빈 값은 걸러진다', () => {
    expect(accessDeviceFilters(['mobile', 'mobile', '', '  '])).toHaveLength(2)
  })

  it('모르는 기기 값도 원문 그대로 고를 수 있다(지어내지 않는다)', () => {
    const opts = accessDeviceFilters(['watch'])
    expect(opts[1]).toEqual({ value: 'watch', label: 'watch' })
  })

  // ★기간을 좁혀 고른 기기가 목록에서 밀려난 회 (2026-09-26, 조각 ᵈʳᵛ-h⁴ᵐ⁶¹ᵃᵈᶠ)★
  // `device_types` 는 기간을 적용한 뒤 센 값이다(`access_logs.py:241~248`).
  // 여태 이 이음은 `MyLogsPanel` 이 손으로 했고, 폰에는 그 줄이 없어 칩이 사라졌다.
  it('지금 고른 기기가 목록에 없으면 칸을 남긴다 — 「전체」로 되돌아갈 길이 사라지지 않는다', () => {
    const opts = accessDeviceFilters(['desktop'], 'mobile')
    expect(opts.map((o) => o.value)).toEqual(['', 'desktop', 'mobile'])
    expect(opts.find((o) => o.value === 'mobile')?.label).toBe('모바일')
  })

  it('남은 갈래가 0개라도 [전체]+고른 것 둘이다 — 화면이 칸을 감추지 않는다', () => {
    expect(accessDeviceFilters([], 'mobile').map((o) => o.value)).toEqual(['', 'mobile'])
    expect(accessDeviceFilters(undefined, 'tablet')).toHaveLength(2)
  })

  it('고른 기기가 이미 목록에 있으면 칸이 두 번 서지 않는다', () => {
    expect(accessDeviceFilters(['mobile', 'desktop'], 'mobile').map((o) => o.value))
      .toEqual(['', 'mobile', 'desktop'])
  })

  it('★안 넘기면 종전과 한 글자도 같다★', () => {
    expect(accessDeviceFilters(['mobile'], '')).toEqual(accessDeviceFilters(['mobile']))
    expect(accessDeviceFilters(['mobile'], '  ').map((o) => o.value)).toEqual(['', 'mobile'])
  })

  it('백엔드 parse_device_type 이 내는 다섯 값에 전부 이름표가 있다', () => {
    for (const d of ['desktop', 'mobile', 'tablet', 'bot', 'unknown']) {
      expect(accessDeviceLabel(d)).not.toBe(d)
    }
  })
})

describe('accessLogsEmptyState — 기기로 좁힌 0건', () => {
  it('기기만 좁혔으면 그 기기 탓이라고 말한다', () => {
    const e = accessLogsEmptyState('', 'mobile')
    expect(e.text).toContain('모바일')
    expect(e.hint).toContain('서버 조회에 성공했고')
    expect(e.hint).toContain('기기를 「전체」로')
  })

  it('둘 다 좁혔으면 둘 다 말한다 — 어느 칸을 되돌릴지 고객이 안다', () => {
    const e = accessLogsEmptyState('login_fail', 'mobile')
    expect(e.text).toContain('모바일')
    expect(e.text).toContain('로그인 실패')
    expect(e.hint).toContain('둘 중 하나를')
  })

  it('기기 인자를 안 넘기면 종전과 같다(호출부 호환)', () => {
    expect(accessLogsEmptyState('login_fail', '')).toEqual(accessLogsEmptyState('login_fail'))
    expect(accessLogsEmptyState('', '   ')).toEqual(accessLogsEmptyState(''))
  })
})

// ── [더 보기] 합치기 ────────────────────────────────────────────────────────
// ★여기서 못박는 것★ 접속 기록은 `offset` 페이징이고 `token_refresh` 는 앱이 알아서
// 내는 기록이라, 표를 보는 동안 새 줄이 하나만 생겨도 다음 페이지가 앞 페이지의
// 마지막 줄을 다시 준다. 그때 같은 접속이 두 번 그려지면 보안 화면이 거짓말을 한다.

const row = (at: string, event = 'login', device_type = 'desktop', ip_prefix = '203.0') =>
  ({ created_at: at, event, device_type, ip_prefix })

describe('accessLogKey', () => {
  it('네 칸이 같으면 같은 줄로 본다', () => {
    expect(accessLogKey(row('2026-09-14T01:00:00.123456Z')))
      .toBe(accessLogKey(row('2026-09-14T01:00:00.123456Z')))
  })

  it('한 칸이라도 다르면 다른 줄이다', () => {
    const base = row('2026-09-14T01:00:00.123456Z')
    expect(accessLogKey({ ...base, event: 'login_fail' })).not.toBe(accessLogKey(base))
    expect(accessLogKey({ ...base, device_type: 'mobile' })).not.toBe(accessLogKey(base))
    expect(accessLogKey({ ...base, ip_prefix: '198.51' })).not.toBe(accessLogKey(base))
  })

  it('시각이 없으면 열쇠를 못 만든다 — 지어내지 않는다(§178)', () => {
    expect(accessLogKey(row(''))).toBeNull()
    expect(accessLogKey({ event: 'login' })).toBeNull()
  })
})

describe('appendAccessLogs', () => {
  it('겹치는 줄을 두 번 그리지 않는다 — 이 조각이 고친 실패', () => {
    const p1 = [row('2026-09-14T01:00:03Z'), row('2026-09-14T01:00:02Z')]
    // 보는 동안 새 줄이 하나 생겨 2페이지가 1페이지의 마지막 줄을 다시 준다.
    const p2 = [row('2026-09-14T01:00:02Z'), row('2026-09-14T01:00:01Z')]
    const merged = appendAccessLogs(p1, p2)
    expect(merged).toHaveLength(3)
    expect(merged.map((r) => r.created_at)).toEqual([
      '2026-09-14T01:00:03Z', '2026-09-14T01:00:02Z', '2026-09-14T01:00:01Z',
    ])
  })

  it('안 겹치면 서버가 준 차례 그대로 잇는다', () => {
    const p1 = [row('2026-09-14T01:00:03Z')]
    const p2 = [row('2026-09-14T01:00:02Z'), row('2026-09-14T01:00:01Z')]
    expect(appendAccessLogs(p1, p2).map((r) => r.created_at))
      .toEqual(['2026-09-14T01:00:03Z', '2026-09-14T01:00:02Z', '2026-09-14T01:00:01Z'])
  })

  it('열쇠를 못 만드는 줄은 거르지 않는다 — 판단이 안 서면 남긴다(§178)', () => {
    const blank = row('')
    expect(appendAccessLogs([blank], [blank])).toHaveLength(2)
  })

  it('빈 쪽이 있으면 상대를 그대로 돌려준다(사본으로)', () => {
    const p1 = [row('2026-09-14T01:00:03Z')]
    expect(appendAccessLogs([], p1)).toEqual(p1)
    expect(appendAccessLogs(p1, [])).toEqual(p1)
    expect(appendAccessLogs(p1, [])).not.toBe(p1)
  })
})

describe('accessLogRowKey', () => {
  it('거른 뒤의 목록에서 행 key 가 서로 다르다', () => {
    const merged = appendAccessLogs(
      [row('2026-09-14T01:00:03Z'), row('2026-09-14T01:00:02Z')],
      [row('2026-09-14T01:00:02Z'), row('2026-09-14T01:00:01Z')],
    )
    const keys = merged.map((r, i) => accessLogRowKey(r, i))
    expect(new Set(keys).size).toBe(keys.length)
  })

  it('열쇠를 못 만드는 줄끼리도 서로 다른 key 를 받는다', () => {
    const items = [row(''), row('')]
    const keys = items.map((r, i) => accessLogRowKey(r, i))
    expect(new Set(keys).size).toBe(2)
  })
})

// ── 접속 기록 안내 · [비밀번호 변경] 손잡이 (조각 ᵈʳᵛ-h⁴ᵐ⁶¹ᵐⁱˢ⁽ᵖʷᶜ⁾ᴾᶜ) ──────────────
//
// ★폰이 먼저 갖고 있던 것을 PC 가 받는다★ 그러니 **폰 소스를 직접 읽어** 글자가
// 같은지 본다 — 사람이 옮겨 적은 사본끼리 견주면 둘 다 틀렸을 때 초록이 뜬다.
const PHONE_ACCESS_LOGS = readFileSync(
  join(__dirname, '../../../alpha-mobile/app/access-logs.tsx'),
  'utf-8',
)
const PC_LOGS_PANEL = readFileSync(
  join(__dirname, '../components/logs/MyLogsPanel.tsx'),
  'utf-8',
)

describe('ACCESS_LOG_INTRO_LINES — 폰과 한 글자도 다르지 않다', () => {
  it('세 문장이 폰 접속 기록 화면에 그대로 있다', () => {
    expect(ACCESS_LOG_INTRO_LINES).toHaveLength(3)
    for (const line of ACCESS_LOG_INTRO_LINES) {
      expect(PHONE_ACCESS_LOGS).toContain(line)
    }
  })

  it('「비밀번호를 바꾸세요」라고 시키는 문장이 들어 있다', () => {
    // 이 문장이 빠지면 아래 손잡이는 «왜 눌러야 하는지» 없는 버튼이 된다.
    expect(ACCESS_LOG_INTRO_LINES.join(' ')).toContain('비밀번호를 바꾸세요')
  })

  it('손잡이 글자도 폰 버튼과 같다', () => {
    expect(ACCESS_LOG_CHANGE_PW_LABEL).toBe('비밀번호 변경')
    expect(PHONE_ACCESS_LOGS).toContain(ACCESS_LOG_CHANGE_PW_LABEL)
  })

  it('IP 안내는 표가 실제로 그리는 칸과 같은 사실이다', () => {
    // 「앞자리만 보관」이라고 적으려면 표가 `ip_prefix` 를 그려야 한다 —
    // 전체 IP 를 그리면서 앞자리뿐이라고 말하면 그것이 거짓이 된다(§178).
    expect(ACCESS_LOG_INTRO_LINES[2]).toContain('앞자리만 보관')
    expect(PC_LOGS_PANEL).toContain('it.ip_prefix')
  })
})

describe('PC 접속 기록 탭 배선 — 손잡이가 실제로 창을 연다', () => {
  it('안내 세 문장과 손잡이 글자를 한 벌에서 가져다 쓴다', () => {
    expect(PC_LOGS_PANEL).toContain('ACCESS_LOG_INTRO_LINES.join')
    expect(PC_LOGS_PANEL).toContain('{ACCESS_LOG_CHANGE_PW_LABEL}')
  })

  it('누르면 비밀번호 변경 창이 뜬다', () => {
    // ★경로를 «한 덩어리 문자열»로 적지 않는다★ `scripts/check_tracked_imports.py` 의
    //   정규식(`from ['"](\.…)['"]`)이 이 시험 문자열을 **이 파일의 import** 로 읽어
    //   「없는 경로」 오탐을 낸다(`src/lib/` 에서는 `../modals/…` 가 실제로 없다).
    const chpwPath = ['..', 'modals', 'ChangePasswordModal'].join('/')
    expect(PC_LOGS_PANEL).toContain('import ChangePasswordModal from ')
    expect(PC_LOGS_PANEL).toContain(chpwPath)
    expect(PC_LOGS_PANEL).toContain('onClick={() => setShowPw(true)}')
    expect(PC_LOGS_PANEL).toContain('<ChangePasswordModal onClose={() => setShowPw(false)} />')
  })

  it('로그인 전에는 손잡이도 창도 그리지 않는다', () => {
    // 눌러 봐야 401 이다 — 없는 길을 가리키지 않는다(§178).
    expect(PC_LOGS_PANEL).toContain('{loggedIn && (')
    expect(PC_LOGS_PANEL).toContain('{showPw && loggedIn && <ChangePasswordModal')
  })
})
// ── 기간 칩 · `1일` (조각 ᵈʳᵛ-ᵃᶜˡᵈᵃʸˢ) ────────────────────────────────────────
//
// ★여기서 못박는 것★ 보안 화면에서 「오늘 내 계정에 무슨 일이 있었나」를 보는 자리다.
// 칩이 서도 라우트가 `days=1` 을 거절하면 고객은 누를 때마다 422 를 본다 — 그러니
// 하한을 **파이썬 소스에서 직접 읽어** 견준다(사람이 옮겨 적은 사본끼리 견주면
// 둘 다 틀렸을 때 초록이 뜬다).
const BACKEND_ACCESS_LOGS_ROUTE = readFileSync(
  join(__dirname, '../../../alpha-backend/app/api/routes/access_logs.py'),
  'utf-8',
)

describe('ACCESS_DAYS_OPTIONS — 보안 화면이 「오늘」을 볼 수 있다', () => {
  it('하한이 `1` 이다', () => {
    expect(ACCESS_DAYS_OPTIONS[0]).toBe(1)
    expect(Math.min(...ACCESS_DAYS_OPTIONS)).toBe(1)
  })

  it('종전에 있던 날수를 하나도 안 없앴다', () => {
    // `1` 을 더하는 조각이지 바꾸는 조각이 아니다 — 90일을 보던 고객은 그대로 본다.
    for (const d of [7, 30, 90]) expect(ACCESS_DAYS_OPTIONS).toContain(d)
    expect([...ACCESS_DAYS_OPTIONS]).toEqual([1, 7, 30, 90])
  })

  it('짧은 것부터 선다 — 칩 줄의 왼쪽이 「오늘」이다', () => {
    const sorted = [...ACCESS_DAYS_OPTIONS].sort((a, b) => a - b)
    expect([...ACCESS_DAYS_OPTIONS]).toEqual(sorted)
  })

  it('라우트가 그 하한을 받는다 — 파이썬 소스를 직접 읽었다', () => {
    // `days: Optional[int] = Query(None, ge=1, le=365)` — 하한 1 · 상한 365.
    expect(BACKEND_ACCESS_LOGS_ROUTE).toContain('days: Optional[int] = Query(None, ge=1, le=365)')
    for (const d of ACCESS_DAYS_OPTIONS) {
      expect(d).toBeGreaterThanOrEqual(1)
      expect(d).toBeLessThanOrEqual(365)
    }
  })

  it('화면이 이 상수로 칩을 그린다 — 딴 탭 목록을 빌려 쓰지 않는다', () => {
    // 딴 탭 상수로 되돌아가면 `1일` 칩이 조용히 사라진다.
    expect(PC_LOGS_PANEL).toContain('ACCESS_DAYS_OPTIONS.map((d) => (')
    // ★이름 없는 공용 `DAYS_OPTIONS` 는 이제 0곳이다(2026-09-28 · 조각 ᵈʳᵛ-ᵃᶜˡᵈᵃʸˢ²)★
    // 종전에는 한 자리(타임라인 탭)가 남아 있었는데, 그 탭도 폰과 사본이 갈리지 않도록
    // 제 이름을 가진 `lib/timelineListState.TIMELINE_DAYS_OPTIONS` 로 옮겼다.
    // 이름 없는 상수가 되살아나면 «어느 탭 것인지» 가 다시 흐려진다 — 그것을 막는다.
    const shared = PC_LOGS_PANEL.match(/\{DAYS_OPTIONS\.map\(/g) ?? []
    expect(shared).toHaveLength(0)
    // 세 탭이 각자 제 이름의 목록으로 그린다(이 검사가 셋을 한자리에서 본다).
    expect(PC_LOGS_PANEL).toContain('TRADE_DAYS_OPTIONS.map((d) =>')
    expect(PC_LOGS_PANEL).toContain('TIMELINE_DAYS_OPTIONS.map((d) => (')
  })

  it('고른 날수가 그대로 서버로 나가고, 빈 상태는 「기간」을 가리킨다', () => {
    // 하한 칩에서 0건일 때 「기간을 넓혀」는 **지킬 수 있는 말**이다(§178).
    expect(PC_LOGS_PANEL).toContain('fetchMyAccessLogs({')
    expect(accessLogsEmptyState('', '').hint).toContain('기간을 넓혀')
  })
})

// ── 0건 문구가 «못 지킬 말» 을 안 한다 (조각 ᵈʳᵛ-ᵃᶜˡᵈᵃʸˢᶠ) ───────────────────────
//
// ★여기서 못박는 것★ 기간 칩의 상한은 90 이다. 그 칩에 서서 0건을 본 고객에게
// 「기간을 넓혀 보세요」라고 적으면 **넓힐 칩이 한 개도 없는 일**을 시키는 것이고,
// 보안 화면에서는 그것이 「로그인 실패 0건」이라는 답까지 못 믿게 만든다.
const MAXP = { days: 90, maxDays: 90 }
const MIDP = { days: 30, maxDays: 90 }

describe('accessLogsEmptyState — 상한 기간에서는 「넓혀」를 안 적는다', () => {
  it('네 갈래 전부 — 상한에서 「기간을 넓혀」가 0번 선다', () => {
    const all = [
      accessLogsEmptyState('', '', MAXP),
      accessLogsEmptyState('login_fail', '', MAXP),
      accessLogsEmptyState('', 'mobile', MAXP),
      accessLogsEmptyState('login_fail', 'mobile', MAXP),
    ]
    for (const e of all) expect(e.hint).not.toContain('기간을 넓혀')
    for (const e of all) expect(e.hint).not.toContain('기간을 넓혀 다시')
  })

  it('네 갈래 전부 — 왜 못 넓히는지를 칩에 적힌 글자로 적는다', () => {
    const max = Math.max(...ACCESS_DAYS_OPTIONS)
    for (const e of [
      accessLogsEmptyState('', '', MAXP),
      accessLogsEmptyState('login_fail', '', MAXP),
      accessLogsEmptyState('', 'mobile', MAXP),
      accessLogsEmptyState('login_fail', 'mobile', MAXP),
    ]) {
      expect(e.hint).toContain(`기간은 이미 가장 긴 「${max}일」입니다.`)
      // 「최근 90일」은 매매일지 셀렉트의 글자다 — 이 화면의 칩은 「90일」이라 적는다.
      expect(e.hint).not.toContain('최근 90일')
    }
  })

  it('상한이 아닌 회는 한 글자도 안 바뀌었다', () => {
    for (const [ev, dv] of [['', ''], ['login_fail', ''], ['', 'mobile'], ['login_fail', 'mobile']]) {
      expect(accessLogsEmptyState(ev, dv, MIDP)).toEqual(accessLogsEmptyState(ev, dv))
      expect(accessLogsEmptyState(ev, dv, MIDP).hint).toContain('기간을 넓혀')
    }
  })

  it('★§178★ 상한을 모르면 「이미 가장 길다」고 단정하지 않는다 — 종전 문장 그대로다', () => {
    const unknown = [
      undefined,
      {},
      { days: 90 },
      { maxDays: 90 },
      { days: null, maxDays: 90 },
      { days: 90, maxDays: null },
      { days: Number.NaN, maxDays: 90 },
    ]
    for (const p of unknown) {
      expect(accessLogsEmptyState('login_fail', 'mobile', p as any))
        .toEqual(accessLogsEmptyState('login_fail', 'mobile'))
    }
  })

  it('★`>=` 다★ 저장된 옛 `days` 가 상한 밖(365)으로 들어와도 넓힐 칩은 0개다', () => {
    const e = accessLogsEmptyState('login_fail', '', { days: 365, maxDays: 90 })
    expect(e.hint).not.toContain('기간을 넓혀')
    expect(e.hint).toContain('기간은 이미 가장 긴')
  })

  it('그 사실을 한 회에 한 번만 적는다 — 기기+구분이 같이 걸린 회도 한 번이다', () => {
    const hint = accessLogsEmptyState('login_fail', 'mobile', MAXP).hint
    expect(hint.match(/기간은 이미 가장 긴/g) ?? []).toHaveLength(1)
  })

  it('★할 일을 0개로 만들지 않는다★ 상한에서도 되돌릴 손잡이는 그대로 시킨다', () => {
    expect(accessLogsEmptyState('login_fail', '', MAXP).hint).toContain('구분을 「전체」로 되돌려')
    expect(accessLogsEmptyState('', 'mobile', MAXP).hint).toContain('기기를 「전체」로 되돌려')
    expect(accessLogsEmptyState('login_fail', 'mobile', MAXP).hint).toContain('둘 중 하나를 「전체」로 되돌려')
  })

  it('0건의 «이유» 는 그대로 가른다 — 좁혀서인지 아닌지가 상한에서도 다른 문장이다', () => {
    const narrowed = accessLogsEmptyState('login_fail', '', MAXP)
    const plain = accessLogsEmptyState('', '', MAXP)
    expect(narrowed.text).not.toBe(plain.text)
    expect(narrowed.hint).not.toBe(plain.hint)
    expect(plain.hint).toContain('서버 조회에 성공했고')
  })

  it('화면이 그 값을 실제로 넘긴다 — 상한을 손으로 안 적는다', () => {
    // 이 줄이 없으면 함수만 고친 셈이고 고객이 보는 문장은 한 글자도 안 바뀐다.
    expect(PC_LOGS_PANEL).toContain('maxDays: Math.max(...ACCESS_DAYS_OPTIONS)')
    // 옛 호출(`period` 없이)이 남아 있으면 안 된다.
    expect(PC_LOGS_PANEL).not.toContain('accessLogsEmptyState(event, device)')
  })
})

// ── [구분] 갈래는 «이 고객의 기록에 실제로 있는 것» 만 (조각 ᵈʳᵛ-ᵃᶜˡᵉᵛᵖʳᵉˢ) ────────
//
// ★지어낸 문제가 아니다(2026-09-30 · 소스로 셌다 · 추측 0건)★ 옆 [기기] 칸은 이미
// 이 규칙을 지킨다 — 서버가 `device_types` 로 «있는 것» 만 주고 화면이 그걸로 칸을
// 만든다(`accessDeviceFilters`). 그런데 [구분] 은 `ACCESS_EVENT_FILTERS` 여덟 갈래를
// **통째로 박아 두었다.** 고객 대부분이 실제로 겪는 것은 셋(`login`·`login_fail`·
// `token_refresh`)뿐이라, 비밀번호를 한 번도 안 바꾼 고객은 「비밀번호 재설정 요청」·
// 「비밀번호 재설정」·「비밀번호 변경」·「이메일 변경」·「로그아웃」을 고를 수 있는데
// 그 다섯은 **반드시 0건**이다. [기기] 에서 §178 로 막았던 것과 같은 결함이다.
describe('accessEventFilters — 고를 수 있는데 반드시 0건인 갈래를 없앤다(§178)', () => {
  it('서버가 준 갈래만 세운다 — 기록에 없는 다섯은 안 뜬다', () => {
    const opts = accessEventFilters(['login', 'login_fail', 'token_refresh'])
    expect(opts.map((o) => o.value)).toEqual(['', 'login', 'login_fail', 'token_refresh'])
    for (const gone of ['password_reset_request', 'password_reset', 'password_change', 'email_change', 'logout']) {
      expect(opts.map((o) => o.value)).not.toContain(gone)
    }
  })

  it('차례는 `ACCESS_EVENT_FILTERS` 표 그대로다 — 서버가 준 차례에 안 기댄다', () => {
    // 서버가 거꾸로 줘도 화면 차례는 표가 정한다(이름표와 차례가 한 자리에 있어야 한다).
    const opts = accessEventFilters(['email_change', 'login_fail', 'login'])
    expect(opts.map((o) => o.value)).toEqual(['', 'login', 'login_fail', 'email_change'])
  })

  it('★[전체] 는 언제나 맨 앞에 있다★ 좁힌 것을 되돌릴 유일한 길이다', () => {
    for (const p of [[], ['login'], ['login', 'unknown'], undefined]) {
      expect(accessEventFilters(p as string[] | undefined)[0]).toEqual({ value: '', label: '전체' })
    }
  })

  it('★지금 고른 갈래는 목록에서 빠져도 칸을 남긴다★ 안 그러면 되돌아갈 길이 없다', () => {
    // `events` 는 기간을 적용한 뒤 센 값이라(`access_logs.py`) 실제로 일어난다 —
    // 30일로 「비밀번호 변경」을 고른 뒤 1일로 좁히면 그 갈래가 목록에서 사라진다.
    const opts = accessEventFilters(['login'], 'password_change')
    expect(opts.map((o) => o.value)).toContain('password_change')
    // 이름표는 표에 적힌 그대로 되읊는다(사본을 두 벌로 만들지 않는다).
    expect(opts.find((o) => o.value === 'password_change')!.label).toBe('비밀번호 변경')
  })

  it('고른 갈래가 목록에도 있으면 두 번 뜨지 않는다', () => {
    const opts = accessEventFilters(['login', 'login_fail'], 'login_fail')
    expect(opts.filter((o) => o.value === 'login_fail')).toHaveLength(1)
  })

  it('★표에 없는데 기록에는 있는 값도 올린다(§178 — 있는 것을 감추지 않는다)★', () => {
    // `record_access` 는 `VALID_EVENTS` 밖의 값을 `unknown` 으로 적는다.
    const opts = accessEventFilters(['login', 'unknown'])
    expect(opts.map((o) => o.value)).toEqual(['', 'login', 'unknown'])
    // 이름표를 지어내지 않는다 — 표 안의 그 줄도 같은 글자로 그려진다.
    expect(opts.find((o) => o.value === 'unknown')!.label).toBe(accessEventLabel('unknown').label)
  })

  it('★옛 백엔드(칸을 안 주는)에서는 종전과 한 글자도 같다★ «모른다» ≠ «없다»', () => {
    expect(accessEventFilters(undefined)).toEqual(ACCESS_EVENT_FILTERS)
    // 빈 배열은 «한 건도 없다» 는 **말해 준 것**이라 다르게 다룬다.
    expect(accessEventFilters([]).map((o) => o.value)).toEqual([''])
  })

  it('빈 문자열·공백만 든 값은 갈래로 세우지 않는다', () => {
    expect(accessEventFilters(['login', '', '  ']).map((o) => o.value)).toEqual(['', 'login'])
  })

  it('★백엔드가 그 칸을 실제로 내려준다★ 안 주면 화면이 여덟 갈래로 되돌아간다', () => {
    const py = readFileSync(
      join(__dirname, '../../../alpha-backend/app/api/routes/access_logs.py'), 'utf8',
    )
    // `my_access_logs` 응답에 `events` 칸이 있고, 기간만 적용한 `base` 에서 센다.
    expect(py, 'events 칸을 안 내려준다').toMatch(/"events":\s*events/)
    expect(py, 'events 를 좁힌 뒤에 센다 — 되돌아갈 칸이 사라진다').toMatch(
      /base\.with_entities\(AccessLog\.event\)\.distinct\(\)/,
    )
  })

  it('★화면이 그 칸을 실제로 쓴다★ 안 쓰면 함수만 고친 셈이다', () => {
    expect(PC_LOGS_PANEL).toContain('accessEventFilters(eventTypes, event)')
    expect(PC_LOGS_PANEL).toContain('setEventTypes(resp.events)')
    // 여덟 갈래를 그대로 박아 두던 옛 줄이 남아 있으면 안 된다.
    expect(PC_LOGS_PANEL).not.toContain('ACCESS_EVENT_FILTERS.map(')
    // 좁혀 둔 회에는 칸을 반드시 그린다 — 안 그리면 「전체」로 되돌아갈 길이 없다.
    // ★그 판정은 이제 `accessFilterVisible` 한 벌이 든다(조각 ᵈʳᵛ-ᵃᶜˡᵈᵛᵛⁱˢ)★
    expect(PC_LOGS_PANEL).toContain('accessFilterVisible(eventOptions, event)')
  })
})

describe('accessFilterVisible — 좁히기 칸을 그릴 회인가 (조각 ᵈʳᵛ-ᵃᶜˡᵈᵛᵛⁱˢ)', () => {
  it('좁힐 것이 하나뿐이면 안 그린다 — 골라도 [전체] 와 한 줄도 다르지 않다', () => {
    expect(accessFilterVisible([{ value: '' }], '')).toBe(false)
    expect(accessFilterVisible([{ value: '' }, { value: 'desktop' }], '')).toBe(false)
  })

  it('좁힐 것이 둘 이상이면 그린다', () => {
    expect(accessFilterVisible(
      [{ value: '' }, { value: 'desktop' }, { value: 'mobile' }], '',
    )).toBe(true)
  })

  it('★고른 것이 있으면 반드시 그린다★ 안 그리면 「전체」로 되돌아갈 길이 없다', () => {
    // 기기로 좁힌 뒤 기간을 좁혀 그 기간에 기록이 0건인 회 —
    // `accessDeviceFilters([], 'mobile')` 는 [전체]+고른 기기 둘뿐이다.
    const opts = accessDeviceFilters([], 'mobile')
    expect(opts.map((o) => o.value)).toEqual(['', 'mobile'])
    expect(accessFilterVisible(opts, 'mobile')).toBe(true)
  })

  it('공백만 든 선택은 «고른 것이 없다» 로 읽는다', () => {
    expect(accessFilterVisible([{ value: '' }, { value: 'desktop' }], '  ')).toBe(false)
  })

  it('★[구분]·[기기] 가 같은 한 벌을 쓴다★ 갈리면 한쪽만 또 고쳐진다', () => {
    expect(PC_LOGS_PANEL).toContain('accessFilterVisible(eventOptions, event)')
    expect(PC_LOGS_PANEL).toContain('accessFilterVisible(deviceOptions, device)')
    // 손으로 적었던 옛 조건이 남아 있으면 안 된다(그래서 [기기] 가 갈렸다).
    expect(PC_LOGS_PANEL).not.toContain("eventOptions.length > 2")
    expect(PC_LOGS_PANEL).not.toContain('deviceOptions.length > 2 && (')
  })

  it('★폰도 같은 한 벌을 쓴다★ 폰 [기기] 줄이 `> 1` 이어서 흔한 계정에서 늘 섰다', () => {
    const phone = PHONE_ACCESS_LOGS
    expect(phone).toContain('accessFilterVisible(eventChips, event)')
    expect(phone).toContain('accessFilterVisible(deviceChips, device)')
    // 옛 조건이 **그리는 자리에** 남아 있으면 안 된다(주석에 적힌 까닭은 남는다).
    expect(phone, '폰 [기기] 줄의 옛 조건이 남아 있다').not.toContain('{deviceChips.length > 1 ?')
    expect(phone).not.toContain("{(eventChips.length > 2 || event !== '') && (")
  })
})

// ── [기기] 칸이 ⟪PC 프로그램⟫ 과 ⟪웹 브라우저⟫ 를 가른다 (2026-10-13 · 조각 ᵈʳᵛ-ʷᵉᵇʳᵉᵃᶜʰ) ──
//
// 종전에는 둘 다 `device_type==='desktop'` 이라 보안 화면이 **같은 한 글자**로 그렸다.
describe('accessClientAppLabel / accessDeviceCellLabel', () => {
  it('아는 앱은 고객이 읽는 이름으로 — PC 프로그램과 웹 브라우저가 갈린다', () => {
    expect(accessClientAppLabel('pc-app')).toBe('PC 프로그램')
    expect(accessClientAppLabel('browser')).toBe('웹 브라우저')
    expect(accessClientAppLabel('mobile-app')).toBe('휴대폰 앱')
    expect(accessClientAppLabel('admin-web')).toBe('어드민 웹')
    expect(accessClientAppLabel('homepage')).toBe('홈페이지')
    expect(accessClientAppLabel('unknown')).toBe('알 수 없음')
  })

  it('모르는 값은 원문 그대로 — 지어내지 않는다(§178)', () => {
    expect(accessClientAppLabel('made-up')).toBe('made-up')
    expect(accessClientAppLabel('')).toBe('-')
  })

  it('표 칸: 앱을 알면 앱 이름 — 같은 desktop 두 줄이 다르게 그려진다', () => {
    expect(accessDeviceCellLabel('desktop', 'pc-app')).toBe('PC 프로그램')
    expect(accessDeviceCellLabel('desktop', 'browser')).toBe('웹 브라우저')
    expect(accessDeviceCellLabel('desktop', 'pc-app'))
      .not.toBe(accessDeviceCellLabel('desktop', 'browser'))
  })

  it('★옛 행·옛 백엔드는 어제와 한 글자도 같다★ — 빈 칸을 덮지 않는다', () => {
    expect(accessDeviceCellLabel('desktop', null)).toBe(accessDeviceLabel('desktop'))
    expect(accessDeviceCellLabel('desktop', undefined)).toBe('데스크톱')
    expect(accessDeviceCellLabel('mobile', '')).toBe('모바일')
    expect(accessDeviceCellLabel('desktop', '   ')).toBe('데스크톱')
  })
})
// ── [앱] 으로 좁히기 (2026-10-13 · 조각 ᵈʳᵛ-ʷᵉᵇʳᵉᵃᶜʰ ㊂) ──────────────────────
//
// ★여기서 못박는 것★ 표의 [기기] 칸은 어제부터 「PC 프로그램」·「웹 브라우저」를 갈라
// 적는데(`accessDeviceCellLabel`) **그 줄만 골라 보는 길이 0곳**이었다 — 서버는
// `?client_app=` 과 `client_apps` 갈래를 이미 같이 내려주고 있었다(`access_logs.py`).
// 보안 화면에서 고객이 하려는 일이 정확히 그것이다(「브라우저로 들어온 것만 보여 달라」).
describe('accessClientAppFilters — 갈래를 화면이 짓지 않는다', () => {
  it('서버가 준 앱만 세운다 — 이름은 셀렉트에 뜨는 그대로', () => {
    const opts = accessClientAppFilters(['pc-app', 'browser'])
    expect(opts.map((o) => o.value)).toEqual(['', 'pc-app', 'browser'])
    expect(opts.map((o) => o.label)).toEqual(['전체', 'PC 프로그램', '웹 브라우저'])
  })

  it('★§178★ 여섯 값을 박아 두지 않는다 — 안 쓰는 앱을 고르게 두지 않는다', () => {
    // 브라우저로 들어온 적이 없는 고객에게 「웹 브라우저」가 뜨면 고를 때마다 반드시 0건이다.
    expect(accessClientAppFilters(['pc-app']).map((o) => o.value)).toEqual(['', 'pc-app'])
    expect(accessClientAppFilters(['pc-app']).map((o) => o.label)).not.toContain('웹 브라우저')
  })

  it('옛 백엔드(그 칸을 안 주는)·0건이면 [전체] 하나다 — 그때 화면은 칸을 감춘다', () => {
    expect(accessClientAppFilters(undefined)).toEqual([{ value: '', label: '전체' }])
    expect(accessClientAppFilters([])).toHaveLength(1)
    // `accessFilterVisible` 한 벌이 [구분]·[기기] 와 **같은 판정**을 준다.
    expect(accessFilterVisible(accessClientAppFilters(undefined), '')).toBe(false)
    expect(accessFilterVisible(accessClientAppFilters(['pc-app']), '')).toBe(false)
    expect(accessFilterVisible(accessClientAppFilters(['pc-app', 'browser']), '')).toBe(true)
  })

  it('빈 값·중복은 버린다', () => {
    expect(accessClientAppFilters(['browser', 'browser', '', '  '])).toHaveLength(2)
  })

  it('모르는 값은 원문으로 세운다 — 서버가 새 앱을 내면 감추지 않는다(§178)', () => {
    const opts = accessClientAppFilters(['web-trading'])
    expect(opts.map((o) => o.value)).toEqual(['', 'web-trading'])
    expect(opts[1].label).toBe('web-trading')
  })

  it('★고른 갈래가 목록에서 빠져도 칸을 남긴다★ 기간을 좁혀 사라져도 되돌아갈 길이 있어야 한다', () => {
    const opts = accessClientAppFilters(['pc-app'], 'browser')
    expect(opts.map((o) => o.value)).toEqual(['', 'pc-app', 'browser'])
    expect(accessFilterVisible(opts, 'browser')).toBe(true)
    // 이미 목록에 있으면 두 번 세우지 않는다.
    expect(accessClientAppFilters(['pc-app', 'browser'], 'browser').map((o) => o.value))
      .toEqual(['', 'pc-app', 'browser'])
  })

  it('안 넘기면 종전과 같다(호출부 호환)', () => {
    expect(accessClientAppFilters(['pc-app'], '')).toEqual(accessClientAppFilters(['pc-app']))
  })
})

describe('accessLogsEmptyState — 앱으로 좁힌 0건', () => {
  it('앱만 좁혔으면 그 앱 탓이라고 말하고, 되돌릴 칸을 가리킨다', () => {
    const e = accessLogsEmptyState('', '', undefined, 'browser')
    expect(e.text).toBe('「웹 브라우저」 에서 들어온 기록이 없습니다')
    expect(e.hint).toContain('「웹 브라우저」 로 좁힌 결과가')
    expect(e.hint).toContain('앱을 「전체」로')
  })

  it('앱 + 구분이면 둘 다 말한다', () => {
    const e = accessLogsEmptyState('login_fail', '', undefined, 'browser')
    expect(e.text).toBe('「웹 브라우저」의 「로그인 실패」 기록이 없습니다')
    expect(e.hint).toContain('「웹 브라우저」 + 「로그인 실패」 로 좁힌')
    expect(e.hint).toContain('둘 중 하나를')
  })

  it('기기 + 앱이면 둘 다 «들어온 자리» 다', () => {
    const e = accessLogsEmptyState('', 'desktop', undefined, 'browser')
    expect(e.text).toBe('「데스크톱」 + 「웹 브라우저」 에서 들어온 기록이 없습니다')
    expect(e.hint).toContain('둘 중 하나를')
  })

  it('★셋 다 좁혔으면 「셋 중 하나를」 이다★ — 「기기를 되돌려라」 는 지킬 수 없는 말이다', () => {
    const e = accessLogsEmptyState('login_fail', 'desktop', undefined, 'browser')
    expect(e.text).toBe('「데스크톱」 + 「웹 브라우저」의 「로그인 실패」 기록이 없습니다')
    expect(e.hint).toContain('「데스크톱」 + 「웹 브라우저」 + 「로그인 실패」 로 좁힌')
    expect(e.hint).toContain('셋 중 하나를 「전체」로 되돌리거나 기간을 넓혀 보세요.')
  })

  it('기간이 상한이면 「기간을 넓혀」를 안 적는다 — 종전 규칙이 셋째 칸에도 그대로다', () => {
    const e = accessLogsEmptyState('', '', { days: 90, maxDays: 90 }, 'browser')
    expect(e.hint).toContain('앱을 「전체」로 되돌려 보세요.')
    expect(e.hint).not.toContain('기간을 넓혀')
    expect(e.hint).toContain('기간은 이미 가장 긴 「90일」입니다.')
  })

  it('모르는 앱 값은 원문으로 되읊는다 — 지어내지 않는다(§178)', () => {
    expect(accessLogsEmptyState('', '', undefined, 'web-trading').text)
      .toContain('web-trading')
  })

  it('★안 넘기면 종전 네 꼴이 한 글자도 안 바뀐다★ (글자를 그대로 못박는다)', () => {
    expect(accessLogsEmptyState('', '', undefined, '')).toEqual(accessLogsEmptyState(''))
    expect(accessLogsEmptyState('login_fail', '', undefined, '   '))
      .toEqual(accessLogsEmptyState('login_fail'))
    // 종전 세 꼴의 글자를 **사본으로** 적어 둔다 — 되읊는 규칙을 한 벌로 접었으니
    // (셋째 칸이 생겨 꼴이 여덟이 되었다) 그 접음이 옛 글자를 바꿨는지 여기서 센다.
    expect(accessLogsEmptyState('login_fail')).toEqual({
      text: '「로그인 실패」 기록이 없습니다',
      hint: '서버 조회에 성공했고, 「로그인 실패」 로 좁힌 결과가 선택한 기간 안에 0건입니다. 구분을 「전체」로 되돌리거나 기간을 넓혀 보세요.',
    })
    expect(accessLogsEmptyState('', 'mobile')).toEqual({
      text: '「모바일」 에서 들어온 기록이 없습니다',
      hint: '서버 조회에 성공했고, 「모바일」 로 좁힌 결과가 선택한 기간 안에 0건입니다. 기기를 「전체」로 되돌리거나 기간을 넓혀 보세요.',
    })
    expect(accessLogsEmptyState('login_fail', 'mobile')).toEqual({
      text: '「모바일」의 「로그인 실패」 기록이 없습니다',
      hint: '서버 조회에 성공했고, 「모바일」 + 「로그인 실패」 로 좁힌 결과가 선택한 기간 안에 0건입니다. 둘 중 하나를 「전체」로 되돌리거나 기간을 넓혀 보세요.',
    })
  })
})

describe('[앱] 칸이 화면과 서버에 실제로 이어져 있다 — 소스를 읽어 센다', () => {
  const panel = () => readFileSync(
    join(__dirname, '../components/logs/MyLogsPanel.tsx'), 'utf8',
  )
  const api = () => readFileSync(join(__dirname, '../api/backend.ts'), 'utf8')

  it('화면이 [앱] 셀렉트를 세우고 그 판정은 한 벌(`accessFilterVisible`)이다', () => {
    const s = panel()
    expect(s).toContain('accessClientAppFilters(clientApps, clientApp)')
    expect(s).toContain('accessFilterVisible(appOptions, clientApp)')
    expect(s).toContain('setClientApp(e.target.value)')
  })

  it('고른 앱이 ★서버로 나간다★ — 손에 든 1페이지만 거르면 [더 보기] 뒤가 거짓이 된다', () => {
    expect(panel()).toContain('client_app: clientApp || undefined')
    // 다시 조회하는 조건(`useCallback` 의 deps)에 그 칸이 들어 있어야 한다.
    expect(panel()).toContain('[days, event, device, clientApp, loggedIn]')
    expect(api()).toContain("q.set('client_app', params.client_app)")
  })

  it('★0건의 사유에 그 칸이 들어간다★ 안 넘기면 되돌릴 칸을 가리키지 않는다', () => {
    expect(panel()).toMatch(/accessLogsEmptyState\([\s\S]{0,200}clientApp,/)
  })

  it('★백엔드가 그 질의를 실제로 받는다★ 라우트 소스를 직접 읽어 견준다', () => {
    const route = readFileSync(
      join(__dirname, '../../../alpha-backend/app/api/routes/access_logs.py'), 'utf8',
    )
    expect(route).toContain('client_app: Optional[str] = Query(')
    expect(route).toContain('AccessLog.client_app == client_app')
    expect(route).toContain('"client_apps": client_apps')
  })
})
