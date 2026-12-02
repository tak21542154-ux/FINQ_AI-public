// @vitest-environment node
// ↑ 이 시험은 소스 글자와 순수 함수만 센다 — DOM 이 0곳이라 happy-dom 을 띄울 이유가 없다.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'fs'
import { join } from 'path'
import { parseFailAt, scheduledFailAtLabel, kstTimeLabel, kstClockLabel, kstStampLabel, kstLogStampLabel } from './scheduledFailAt'

describe('scheduledFailAtLabel — 거절 시각', () => {
  it('offset 이 붙은 UTC 를 한국시간으로 되돌린다', () => {
    // 2026-09-11T06:42:00Z = KST 15:42 (장 마감 12분 뒤)
    expect(scheduledFailAtLabel('2026-09-11T06:42:00+00:00')).toBe('09/11 15:42 KST')
    expect(scheduledFailAtLabel('2026-09-11T06:42:00Z')).toBe('09/11 15:42 KST')
  })

  it('★offset 이 없으면 UTC 로 읽는다★ — 서버 컬럼이 TIMESTAMP 라 offset 이 빠질 수 있고, 현지시각으로 오해하면 9시간 어긋난다', () => {
    expect(scheduledFailAtLabel('2026-09-11T06:42:00')).toBe('09/11 15:42 KST')
    expect(scheduledFailAtLabel('2026-09-11 06:42:00')).toBe('09/11 15:42 KST')
  })

  it('날짜가 넘어가는 시각도 KST 로 옳게 넘긴다', () => {
    // 2026-09-11T15:10:00Z = KST 09-12 00:10
    expect(scheduledFailAtLabel('2026-09-11T15:10:00Z')).toBe('09/12 00:10 KST')
  })

  it('모르는 값은 지어내지 않고 빈 문자열이다(§178)', () => {
    expect(scheduledFailAtLabel(undefined)).toBe('')
    expect(scheduledFailAtLabel(null)).toBe('')
    expect(scheduledFailAtLabel('')).toBe('')
    expect(scheduledFailAtLabel('   ')).toBe('')
    expect(scheduledFailAtLabel('사유 미상')).toBe('')
    expect(parseFailAt('사유 미상')).toBeNull()
  })

  it('빈 문자열이면 화면이 괄호째 그리지 않는다 — 조건이 falsy 여야 한다', () => {
    expect(Boolean(scheduledFailAtLabel(null))).toBe(false)
    expect(Boolean(scheduledFailAtLabel('2026-09-11T06:42:00Z'))).toBe(true)
  })
})

describe('배선 — 사유를 적는 두 자리에 시각도 함께 붙어 있다', () => {
  // 이 두 파일은 vitest 렌더 대상이 아니라 순수 함수로는 배선이 빠진 것을 못 잡는다.
  // 소스를 읽어 사유 줄 옆에 시각 조각이 있는지 직접 센다. 파일을 못 읽으면
  // «통과» 로 넘기지 않고 던진다 — 못 잰 것을 잰 척하지 않는다(§178).
  const files = [
    'src/components/trading/ScheduledStrategyPanel.tsx',
    'src/components/trading/StrategyRunList.tsx',
  ]
  for (const rel of files) {
    it(`${rel} 은 마지막 실패 사유 옆에 거절 시각을 적는다`, () => {
      const src = readFileSync(join(process.cwd(), rel), 'utf-8')
      // ★정규식으로 적는다★ 이 자리에 import 문을 **그대로** 적으면
      // `scripts/check_tracked_imports.py` 가 테스트 파일의 문자열을 진짜 import 로
      // 오인해 「없는 경로」로 깨뜨린다(테스트 파일 기준으로 경로를 풀기 때문).
      // ★이름이 더 붙는 것은 막지 않는다★ 이 문이 세는 것은 «이 두 벌을 그 파일에서
      // 가져오는가» 다. 2026-10-14 에 「전략」 목록이 같은 파일의 `scheduledExpiresLabel`
      // (만료 시각 한 칸)을 같은 import 문으로 더 가져왔다 — 그때 꼴을 못박은 이 줄이
      // 기능과 무관하게 깨졌다. 그러니 뒤에 이름이 더 오는 것은 허용한다.
      expect(src).toMatch(/import \{ scheduledFailAtLabel, kstTimeLabel(?:, [A-Za-z0-9_, ]+)? \} from '\.\.\/\.\.\/lib\/scheduledFailAt'/)
      expect(src).toContain('{s.last_fail_reason && (')
      expect(src).toContain('scheduledFailAtLabel(s.last_fail_at)')
      // 사유 줄 «안»에 있어야 한다 — 사유가 없는데 시각만 뜨면 안 된다.
      const at = src.indexOf('마지막 실패 사유')
      const label = src.indexOf('scheduledFailAtLabel(s.last_fail_at)')
      expect(at).toBeGreaterThan(0)
      expect(label).toBeGreaterThan(at)
    })
  }
})

describe('kstTimeLabel — 「점검 진단」 옆 시각(시:분만)', () => {
  it('offset 이 붙은 UTC 를 한국시간으로 되돌린다', () => {
    expect(kstTimeLabel('2026-09-24T04:41:00+00:00')).toBe('13:41 KST')
    expect(kstTimeLabel('2026-09-24T04:41:00Z')).toBe('13:41 KST')
  })

  it('★offset 이 없으면 UTC 로 읽는다★ — 컬럼이 naive TIMESTAMP 라, 로컬로 오해하면 KST PC 에서도 9시간 어긋난다', () => {
    expect(kstTimeLabel('2026-09-24T04:41:00')).toBe('13:41 KST')
    expect(kstTimeLabel('2026-09-24 04:41:00')).toBe('13:41 KST')
  })

  it('자정을 넘겨도 24시제로 옳게 적는다 — 오전/오후 글자가 섞이지 않는다', () => {
    // 2026-09-24T15:10:00Z = KST 09-25 00:10
    expect(kstTimeLabel('2026-09-24T15:10:00Z')).toBe('00:10 KST')
    expect(kstTimeLabel('2026-09-24T04:41:00Z')).not.toMatch(/오전|오후|AM|PM/)
  })

  it('날짜는 적지 않는다 — 「지금 도는 전략의 최근 점검」이라 하루 안의 일이다', () => {
    expect(kstTimeLabel('2026-09-24T04:41:00Z')).not.toMatch(/\d{2}\/\d{2}/)
  })

  it('꼬리표 `KST` 를 반드시 붙인다 — 어느 시간대인지 말하지 않으면 없는 것만 못하다', () => {
    expect(kstTimeLabel('2026-09-24T04:41:00Z').endsWith(' KST')).toBe(true)
  })

  it('모르는 값은 지어내지 않고 빈 문자열이다(§178) — 종전엔 `Invalid Date부터 같은 상태` 가 찍혔다', () => {
    expect(kstTimeLabel(undefined)).toBe('')
    expect(kstTimeLabel(null)).toBe('')
    expect(kstTimeLabel('')).toBe('')
    expect(kstTimeLabel('   ')).toBe('')
    expect(kstTimeLabel('점검 중')).toBe('')
    expect(Boolean(kstTimeLabel(null))).toBe(false)
  })

  it('같은 카드의 「거절」 줄과 한 벌이다 — 시:분이 글자까지 같다', () => {
    const day = scheduledFailAtLabel('2026-09-24T04:41:00Z')  // '09/24 13:41 KST'
    expect(day.endsWith(kstTimeLabel('2026-09-24T04:41:00Z'))).toBe(true)
  })
})

describe('배선 — 「점검 진단」 시각이 기기 시간대가 아니라 KST 한 벌이다', () => {
  // 폰은 `2d98ca0a1` 가 이미 닫았고, PC 의 같은 두 자리가 남아 있었다(BACKLOG `ᵈʳᵛ-h⁴ᵐ⁶²¹ᵃ¹¹ᴾ`).
  const files = [
    'src/components/trading/ScheduledStrategyPanel.tsx',
    'src/components/trading/StrategyRunList.tsx',
  ]
  for (const rel of files) {
    it(`${rel} 은 last_check_at 을 KST 로 찍는다`, () => {
      const src = readFileSync(join(process.cwd(), rel), 'utf-8')
      expect(src).toContain('kstTimeLabel(s.last_check_at)')
      // ★되살아나지 못하게 못 박는다★ 기기 시간대로 읽는 옛 경로가 남아 있으면 안 된다.
      expect(src).not.toContain('new Date(s.last_check_at)')
      // 값이 없거나 못 읽으면 괄호째 그리지 않는다 — `s.last_check_at` 로 켜면 Invalid Date 가 샌다.
      expect(src).not.toContain('{s.last_check_at && (')
    })
  }
})

describe('배선 — 시세 「기준」 시각이 기기 시간대가 아니라 KST 한 벌이다', () => {
  // BACKLOG `ᵈʳᵛ-h⁴ᵐ⁶²¹ᵃ¹¹ᴾ¹` — PC 에 남은 시각 자리 47곳 중 **이것 하나**를 닫았다.
  // 이 자리는 `/api/market/overview` 의 `updated_at` 인데, 그 값은 종전에
  // `datetime.now().isoformat()` 이라 **offset 이 없었다**(백엔드도 이번에 같이 고쳤다).
  // 서버 컨테이너가 UTC 라 JS 가 로컬로 오해했고, KST PC 에서도 9시간 일렀다.
  const rel = 'src/components/analysis/InvestmentDashboard.tsx'

  it('InvestmentDashboard 는 overview.updated_at 을 KST 로 찍는다', () => {
    const src = readFileSync(join(process.cwd(), rel), 'utf-8')
    // ★경로는 정규식으로 쓴다★ 평문으로 적으면 `scripts/check_all.py` 의 import 검사가
    // 이 시험 파일 자신의 import 로 읽어 「없는 경로」로 잡는다(위 40행 블록과 같은 이유).
    expect(src).toMatch(/import \{ kstTimeLabel \} from '\.\.\/\.\.\/lib\/scheduledFailAt'/)
    expect(src).toContain('kstTimeLabel(overview.updated_at)')
    // ★되살아나지 못하게 못 박는다★ 기기 시간대로 읽는 옛 경로가 남아 있으면 안 된다.
    expect(src).not.toContain('new Date(overview.updated_at)')
    // 못 읽으면 줄째 그리지 않는다 — `overview.updated_at` 로 켜면 Invalid Date 가 샌다.
    expect(src).not.toContain('{overview.updated_at && (')
  })

  it('offset 없이 오는 지금 운영 응답도 9시간 이르지 않다', () => {
    // 운영 백엔드(commit bca2b415)는 아직 offset 없이 보낸다 — 배포 전까지 이 갈래다.
    expect(kstTimeLabel('2026-09-24T04:38:00.123456')).toBe('13:38 KST')
    // 백엔드를 고쳐 배포한 뒤의 갈래. 같은 글자가 나와야 한 화면에 두 말이 안 생긴다.
    expect(kstTimeLabel('2026-09-24T04:38:00.123456+00:00')).toBe('13:38 KST')
  })
})

describe('kstClockLabel — 상태바 벽시계가 장 상태 배지와 같은 KST 를 말한다', () => {
  // BACKLOG `ᵈʳᵛ-h⁴ᵐ⁶²¹ᵃ¹¹ᴾ²` — PC 에 남은 시각 자리 11곳 중 **StatusBar 하나**를 닫는다.
  // 이 자리는 서버 값이 아니라 `new Date()` 라 ⓑ(기기 시각) 로 보이지만, 바로 옆
  // 장 상태 배지가 KST 로 못 박혀 있어 한 줄에 두 시간대가 섞였다 → ⓐ 로 갈랐다.

  it('KST 로 찍는다 — 기기 시간대와 무관하다', () => {
    // 2026-09-24T04:38:07Z = 2026-09-24 13:38:07 KST
    expect(kstClockLabel(new Date('2026-09-24T04:38:07Z'))).toBe('13:38:07 KST')
  })

  it('epoch(ms) 로 줘도 같은 글자를 낸다', () => {
    expect(kstClockLabel(Date.parse('2026-09-24T04:38:07Z'))).toBe('13:38:07 KST')
  })

  it('자정을 24 시가 아니라 00 시로 적는다(h23)', () => {
    // 2026-09-23T15:00:00Z = 2026-09-24 00:00:00 KST
    expect(kstClockLabel(new Date('2026-09-23T15:00:00Z'))).toBe('00:00:00 KST')
  })

  it('못 읽는 값에는 한 글자도 지어내지 않는다', () => {
    expect(kstClockLabel(new Date('아무것도아님'))).toBe('')
    expect(kstClockLabel(Number.NaN)).toBe('')
  })

  it('StatusBar 는 기기 시간대로 읽는 옛 경로를 안 쓴다', () => {
    const src = readFileSync(join(process.cwd(), 'src/components/trading/StatusBar.tsx'), 'utf-8')
    // ★경로는 정규식으로 쓴다★ 평문이면 `scripts/check_all.py` 의 import 검사가
    // 이 시험 파일 자신의 import 로 읽어 「없는 경로」로 잡는다.
    expect(src).toMatch(/import \{ kstClockLabel \} from '\.\.\/\.\.\/lib\/scheduledFailAt'/)
    expect(src).toContain('kstClockLabel(time)')
    expect(src).not.toContain("time.toLocaleTimeString('ko-KR'")
  })
})

describe('kstStampLabel — 오류 기록의 시각이 운영자가 읽는 KST 와 같은 말을 한다', () => {
  // BACKLOG `ᵈʳᵛ-h⁴ᵐ⁶²¹ᵃ¹¹ᴾ²` — 남은 여덟 중 `recentErrors.ts:380` 을 갈라 닫는다.
  // 이 자리는 `Date.now()` 라 ⓑ(기기 시각) 로 보이지만, 그 글자가 오류신고 글 본문에
  // 실려 **운영자에게 간다**(`recentErrorBlock` → `appendRecentErrorBlock`). 운영자는
  // KST 로 읽으므로 ⓐ 로 갈랐다.

  it('KST 로 찍고, KST 라고 적는다 — 기기 시간대와 무관하다', () => {
    // 2026-09-24T04:38:00Z = 2026-09-24 13:38 KST
    expect(kstStampLabel(new Date('2026-09-24T04:38:00Z'))).toBe('26/09/24 13:38 KST')
  })

  it('epoch(ms) 로 줘도 같은 글자를 낸다 — 기록은 ms 로 담긴다', () => {
    expect(kstStampLabel(Date.parse('2026-09-24T04:38:00Z'))).toBe('26/09/24 13:38 KST')
  })

  it('날짜가 넘어가도 KST 날짜로 적는다', () => {
    // 2026-09-23T15:00:00Z = 2026-09-24 00:00 KST
    expect(kstStampLabel(Date.parse('2026-09-23T15:00:00Z'))).toBe('26/09/24 00:00 KST')
  })

  it('못 읽는 값에는 한 글자도 지어내지 않는다(§178)', () => {
    expect(kstStampLabel(Number.NaN)).toBe('')
    expect(kstStampLabel(new Date('아무것도아님'))).toBe('')
  })

  it('★기기 시간대를 타지 않는다★ — 이 PC 가 KST 라 결과만으로는 못 가린다(§178). 소스로 못 박는다', () => {
    const src = readFileSync(join(process.cwd(), 'src/lib/scheduledFailAt.ts'), 'utf-8')
    const from = src.indexOf('const KST_STAMP')
    const to = src.indexOf('export function kstStampLabel')
    expect(from).toBeGreaterThan(-1)
    expect(to).toBeGreaterThan(from)
    expect(src.slice(from, to)).toContain("timeZone: 'Asia/Seoul'")
  })

  it('★서버가 준 ISO 문자열도 같은 글자를 낸다★ — 고객센터 글 시각이 이 한 벌을 부른다', () => {
    expect(kstStampLabel('2026-09-24T04:38:00+00:00')).toBe('26/09/24 13:38 KST')
    expect(kstStampLabel('2026-09-24T04:38:00Z')).toBe('26/09/24 13:38 KST')
  })

  it('★offset 이 없으면 UTC 로 읽는다★ — SQLite 에서는 created_at 에 offset 이 안 붙어, 현지시각으로 오해하면 9시간 어긋난다', () => {
    expect(kstStampLabel('2026-09-24T04:38:00')).toBe('26/09/24 13:38 KST')
    expect(kstStampLabel('2026-09-24 04:38:00')).toBe('26/09/24 13:38 KST')
  })

  it('문자열도 날짜가 넘어가면 KST 날짜로 적는다', () => {
    expect(kstStampLabel('2026-09-23T15:00:00Z')).toBe('26/09/24 00:00 KST')
  })

  it('모르는 값에는 한 글자도 지어내지 않는다 — null·빈 글자·못 읽는 글자(§178)', () => {
    expect(kstStampLabel(null)).toBe('')
    expect(kstStampLabel(undefined)).toBe('')
    expect(kstStampLabel('')).toBe('')
    expect(kstStampLabel('   ')).toBe('')
    expect(kstStampLabel('어제 오후')).toBe('')
  })

  it('★고객센터 게시판이 제 손으로 시각을 찍지 않는다★ — 화면 안에 사본을 두면 한쪽이 낡는다', () => {
    const src = readFileSync(join(process.cwd(), 'src/components/support/SupportBoardPanel.tsx'), 'utf-8')
    // ★경로는 정규식으로 쓴다★ 평문이면 `scripts/check_all.py` 의 import 검사가
    // 이 시험 파일 자신의 import 로 읽어 「없는 경로」로 잡는다.
    expect(src).toMatch(/import \{ kstStampLabel \} from '\.\.\/\.\.\/lib\/scheduledFailAt'/)
    // ★주석 줄은 뺀다★ 이 파일은 「종전에는 `.toLocaleString(…)` 이었다」를 주석으로
    // 남겨 두었다 — 그 글자까지 세면 설명을 지워야 통과하는 시험이 된다.
    const code = src.replace(/^\s*(\*|\/\/).*$/gm, '')
    expect(code).not.toMatch(/\.toLocale(String|TimeString|DateString)\(/)
  })

  it('recentErrors 는 기기 시간대로 읽는 옛 경로를 안 쓴다', () => {
    const src = readFileSync(join(process.cwd(), 'src/lib/recentErrors.ts'), 'utf-8')
    // ★경로는 정규식으로 쓴다★ 평문이면 `scripts/check_all.py` 의 import 검사가
    // 이 시험 파일 자신의 import 로 읽어 「없는 경로」로 잡는다.
    expect(src).toMatch(/import \{ kstStampLabel \} from '\.\/scheduledFailAt'/)
    // 주석에 남은 「종전에는 …」 설명과 헷갈리지 않게 **부르는 자리**만 본다.
    expect(src).not.toMatch(/\.toLocaleString\(/)
  })
})

describe('kstLogStampLabel — 「📜 내 기록」 표의 시각 칸', () => {
  it('offset 이 붙은 UTC 를 KST 로 되돌리고 시간대를 적는다', () => {
    // 2026-09-25T00:05:07Z = KST 09:05:07
    expect(kstLogStampLabel('2026-09-25T00:05:07+00:00')).toBe('2026-09-25 09:05:07 KST')
    expect(kstLogStampLabel('2026-09-25T00:05:07Z')).toBe('2026-09-25 09:05:07 KST')
  })

  it('★offset 이 없으면 UTC 로 읽는다★ — 접속·매매 로그 컬럼이 SQLite 에서 offset 없이 온다', () => {
    expect(kstLogStampLabel('2026-09-25T00:05:07')).toBe('2026-09-25 09:05:07 KST')
    expect(kstLogStampLabel('2026-09-25 00:05:07')).toBe('2026-09-25 09:05:07 KST')
  })

  it('KST 자정 경계에서 «날짜»도 KST 로 넘어간다 — 기기 날짜를 섞지 않는다', () => {
    expect(kstLogStampLabel('2026-09-24T14:59:59Z')).toBe('2026-09-24 23:59:59 KST')
    expect(kstLogStampLabel('2026-09-24T15:00:00Z')).toBe('2026-09-25 00:00:00 KST')
  })

  it('모르는 값은 빈 문자열이다(§178 — 기기 시각을 지어 붙이지 않는다)', () => {
    expect(kstLogStampLabel(null)).toBe('')
    expect(kstLogStampLabel(undefined)).toBe('')
    expect(kstLogStampLabel('')).toBe('')
    expect(kstLogStampLabel('어제쯤')).toBe('')
  })

  it('★분까지만 적는 kstStampLabel 과 다른 칸이다★ — 표는 해 네 자리와 초가 있어야 순서를 가린다', () => {
    expect(kstStampLabel('2026-09-25T00:05:07Z')).toBe('26/09/25 09:05 KST')
    expect(kstLogStampLabel('2026-09-25T00:05:07Z')).toBe('2026-09-25 09:05:07 KST')
  })
})

describe('「📜 내 기록」 세 탭이 한 벌을 쓴다 — 기기 시간대 사본이 0곳이다', () => {
  const panel = readFileSync(join(process.cwd(), 'src/components/logs/MyLogsPanel.tsx'), 'utf-8')
  // 주석에 남긴 「종전에는 `getHours()` 였다」 설명을 세지 않게 **코드 줄만** 본다.
  const code = panel.replace(/^\s*(\*|\/\/).*$/gm, '')

  it('패널이 제 손으로 시각을 짓지 않고 `kstLogStampLabel` 을 부른다', () => {
    // ★경로는 정규식으로 쓴다★ 평문이면 `scripts/check_all.py` 의 import 검사가
    // 이 시험 파일 자신의 import 로 읽어 「없는 경로」로 잡는다.
    expect(panel).toMatch(/import \{ kstLogStampLabel \} from '\.\.\/\.\.\/lib\/scheduledFailAt'/)
    expect(code).toContain('kstLogStampLabel(iso)')
  })

  it('기기 시간대로 읽는 옛 산술이 0곳이다', () => {
    expect(code).not.toMatch(/\.getHours\(\)/)
    expect(code).not.toMatch(/\.getMinutes\(\)/)
    expect(code).not.toMatch(/\.getFullYear\(\)/)
  })

  it('세 탭이 모두 그 한 벌(`fmtTime`)로 시각을 찍는다 — 탭마다 다른 잣대를 두지 않는다', () => {
    // 접속 기록(`created_at`) · 매매 로그(`created_at`) · 타임라인(`ts`).
    expect((code.match(/\{fmtTime\(/g) || []).length).toBe(3)
    expect(code).toContain('{fmtTime(it.ts)}')
  })

  it("★'모른다' 를 '없다' 로 바꾸지 않는다★ — 못 읽는 값은 서버가 준 글자를 그대로 낸다", () => {
    expect(code).toContain("kstLogStampLabel(iso) || String(iso)")
  })
})
