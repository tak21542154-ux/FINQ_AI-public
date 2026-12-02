/**
 * **PC 전체**의 고객 화면에 «우리 쪽 말»이 새어 있지 않은지 못질한다.
 *
 * ── 왜 이 파일이 따로 생겼나 ──────────────────────────────────────────────
 * 폰에는 같은 그물(`alpha-mobile/src/lib/customerWordingSurface.test.ts`)이
 * 2026-09-16 부터 있었는데, PC 짝은 **0개**였다(BACKLOG.md 조각 `ᵈʳᵛ-ʷᵉᵇⁱⁿˢᵗᵈᵉᵃᵈ`
 * ㈑가 「다음 회차가 집을 자리」로 이름까지 적어 둔 그 구멍이다). 그 사이 PC 쪽
 * 실제 고객 화면 13 자리(`sniperPanelState`·`sniperTradeLoad`·`coinPctBudget`·
 * `brokerSupport`·`UnifiedDashboard`·`ThemePanel` 등)에 「백엔드」가 그대로
 * 찍혀 있었다 — 손으로 찾아 고쳤지만, 같은 꼴이 또 들어오지 않게 그물을 짠다.
 *
 * ── 무엇을 재나 ────────────────────────────────────────────────────────────
 * ⑴ `src/components/**`·`src/screens/**` 의 **화면에 나가는 글자**(JSX 텍스트
 *    노드·`title=`·`label=`·`placeholder=` 속성) — 폰의 `app/**` 스캔과 같은 자리.
 * ⑵ `src/lib/**` 의 **한글이 섞인 문자열 리터럴** — 고객 문구는 대부분 여기
 *    「실패 문구 한 벌」 꼴 상수로 모여 있다(폰의 `src/**` 확장과 같은 자리).
 *
 * ★`src/api/**` 는 일부러 안 본다★ 그 계층은 **서버가 한 말 ≠ 이 함수가 지어낸 말**
 * 을 가르는 자리라 내부 전용 문구(`백엔드 응답 오류 (500)` 류)를 **의도적으로** 담고,
 * 화면은 그 문구를 그대로 띄우지 않는다(`Step2Broker.tsx` 가 스스로 「고객이 읽을
 * 말이 아니다」라고 적어 둔다). 섞어서 보면 거짓 적중이 난다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { resolve, join } from 'node:path'

function stripComments(src: string): string {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '')
}

function walk(dir: string, filter: (name: string) => boolean): string[] {
  const out: string[] = []
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules') continue
    const p = join(dir, name)
    if (statSync(p).isDirectory()) out.push(...walk(p, filter))
    else if (filter(name)) out.push(p)
  }
  return out
}

const INTERNAL_WORDS = ['백엔드', '프론트엔드', 'API 키를 하드코딩', 'TODO', 'FIXME']

// ── ⑴ 화면 레이어 — components/screens 의 JSX 텍스트 ──────────────────────
const SCREEN_ROOTS = [resolve(__dirname, '../components'), resolve(__dirname, '../screens')]

function tsxFiles(dirs: string[]): string[] {
  const out: string[] = []
  for (const d of dirs) out.push(...walk(d, (n) => n.endsWith('.tsx') && !n.includes('.test.')))
  return out
}

/** 사람이 읽는 자리의 글자만 뽑는다(폰 `customerText` 와 같은 규칙). */
function customerText(src: string): string[] {
  const live = stripComments(src)
  const out: string[] = []
  for (const m of live.matchAll(/>([^<>{}\n]*[가-힣][^<>{}\n]*)</g)) out.push(m[1].trim())
  for (const m of live.matchAll(/(?:title|label|placeholder)="([^"]+)"/g)) out.push(m[1])
  return out.filter((t) => t.length > 0)
}

const SCREEN_FILES = tsxFiles(SCREEN_ROOTS)
const SCREEN_TEXT: Array<{ file: string; text: string }> = []
for (const f of SCREEN_FILES) {
  for (const t of customerText(readFileSync(f, 'utf8'))) {
    SCREEN_TEXT.push({ file: f.replace(/\\/g, '/').split('/src/')[1] ?? f, text: t })
  }
}

describe('★한 화면만 지키는 시험은 다음 화면을 못 막는다★ — components·screens 전체를 잰다', () => {
  it('화면 파일을 여러 개 읽는다', () => {
    expect(SCREEN_FILES.length).toBeGreaterThan(50)
  })

  it('고객이 읽는 글자를 실제로 뽑아낸다 — 헛돌면 아래가 무의미하다', () => {
    expect(SCREEN_TEXT.length).toBeGreaterThan(200)
  })

  it('★이 그물이 실제로 찾았던 그 자리를 읽는다★', () => {
    const files = new Set(SCREEN_TEXT.map((x) => x.file))
    expect(files.has('components/trading/UnifiedDashboard.tsx')).toBe(true)
    expect(files.has('components/trading/ThemePanel.tsx')).toBe(true)
  })

  it('내부 용어가 화면 글자에 없다', () => {
    const bad = SCREEN_TEXT.filter((x) => INTERNAL_WORDS.some((w) => x.text.includes(w)))
    expect(bad.map((b) => `${b.file}: ${b.text}`)).toEqual([])
  })

  it('★되돌아오면 걸리는 자리★ 이 그물이 찾아 고친 여섯 문구는 더 이상 없다', () => {
    const texts = SCREEN_TEXT.map((x) => x.text)
    for (const gone of [
      '백엔드 미연동 계좌 — 로그인 후 재추가가 필요합니다.',
      '백엔드 미연동 인스턴스 — 로그인 후 재추가가 필요합니다.',
      '(백엔드 연결 확인)',
      'AES-256 암호화로 백엔드에 저장됩니다',
    ]) {
      expect(texts.includes(gone), `${gone} 가 되돌아왔다`).toBe(false)
    }
  })
})

// ── ⑵ lib 레이어 — 고객 문구 상수가 모이는 자리 ────────────────────────────
const LIB_DIR = resolve(__dirname, '.')

/** 한글이 섞인 문자열 리터럴 = 사람에게 보이라고 지은 말(폰 `koreanLiterals` 와 같은 규칙). */
function koreanLiterals(src: string): string[] {
  const live = stripComments(src)
  const out: string[] = []
  for (const m of live.matchAll(/(['"`])((?:[^\\\n]|\\.)*?)\1/g)) {
    if (/[가-힣]/.test(m[2])) out.push(m[2])
  }
  return out
}

const LIB_FILES = walk(LIB_DIR, (n) => /\.tsx?$/.test(n) && !n.includes('.test.'))
const LIB_TEXT: Array<{ file: string; text: string }> = []
for (const f of LIB_FILES) {
  for (const t of koreanLiterals(readFileSync(f, 'utf8'))) {
    LIB_TEXT.push({ file: f.replace(/\\/g, '/').split('/lib/')[1] ?? f, text: t })
  }
}

describe('★`src/lib/**` 의 고객 문구에도 내부 용어가 없다★ — 「백엔드」 가 13자리에 새어 있던 자리', () => {
  it('뽑개가 헛돌지 않는다 — lib 를 실제로 여러 파일 읽는다', () => {
    expect(LIB_FILES.length).toBeGreaterThan(300)
    expect(LIB_TEXT.length).toBeGreaterThan(500)
  })

  it('★그물이 이번에 고친 열 자리를 실제로 덮는다★', () => {
    const files = new Set(LIB_TEXT.map((x) => x.file))
    for (const f of [
      'aiScanLoadState.ts',
      'coinPctBudget.ts',
      'derivativesRunState.ts',
      'instanceListEmptyState.ts',
      'moversEmptyState.ts',
      'playbackLoadReason.ts',
      'sniperPanelState.ts',
      'sniperTradeLoad.ts',
      'systemRunState.ts',
      'webhookInstancePicker.ts',
      'registerTargetView.ts',
      'brokerSupport.ts',
      'imageProposeTarget.ts',
    ]) {
      expect(files.has(f), `${f} 의 고객 글자를 못 읽었다 — 시험이 헛돈다`).toBe(true)
    }
  })

  it('내부 용어가 없다', () => {
    const bad = LIB_TEXT.filter((x) => INTERNAL_WORDS.some((w) => x.text.includes(w)))
    expect(bad.map((b) => `${b.file}: ${b.text}`)).toEqual([])
  })

  it('★되돌아오면 걸리는 자리★ 고친 문구 열둘은 더 이상 없다', () => {
    const texts = LIB_TEXT.map((x) => x.text)
    for (const gone of [
      '서버에 연결하지 못했습니다. 연결을 확인해주세요.'.replace('서버', '백엔드'),
      '매매가능 잔고를 받지 못했습니다 — 인스턴스가 백엔드에 연결되어 있지 않습니다. 연결한 뒤 다시 눌러 주세요.',
      '보유 수량을 받지 못했습니다 — 인스턴스가 백엔드에 연결되어 있지 않습니다. 연결한 뒤 다시 눌러 주세요.',
      '계좌 상태를 아직 읽지 못했습니다 — 로그인과 백엔드 연결을 확인해주세요.',
      '포트폴리오 목록을 아직 읽지 못했습니다 — 로그인과 백엔드 연결을 확인해주세요.',
      '아직 읽지 못했습니다 — 로그인과 백엔드 연결을 확인해주세요.',
      '백엔드에 연결하지 못했습니다. 연결을 확인해주세요.',
      '이 인스턴스가 아직 백엔드에 등록되지 않았습니다 — 인스턴스 설정에서 연동을 완료해주세요.',
      '로그인과 백엔드 연결을 확인해주세요.',
    ]) {
      expect(texts.includes(gone), `${gone} 가 되돌아왔다`).toBe(false)
    }
  })

  it('★지금 문구는 통과한다★ 「서버」는 막지 않는다 — 고객에게 실제로 필요한 말이다', () => {
    const texts = LIB_TEXT.map((x) => x.text)
    expect(texts).toContain('서버에 연결하지 못했습니다. 연결을 확인해주세요.')
    for (const t of ['서버에 연결하지 못했습니다. 연결을 확인해주세요.', '로그인과 서버 연결을 확인해주세요.']) {
      expect(INTERNAL_WORDS.some((w) => t.includes(w))).toBe(false)
    }
  })

  it('주석은 세지 않는다 — 「왜 걷어냈나」 적은 글이 그 낱말을 인용한다', () => {
    const sample = [
      '// 종전에는 「백엔드 연결 실패」였다',
      "/* 백엔드 detail 을 그대로 전한다 */",
      "const t = '서버 연결 실패';",
    ].join('\n')
    expect(koreanLiterals(sample)).toEqual(['서버 연결 실패'])
  })
})
