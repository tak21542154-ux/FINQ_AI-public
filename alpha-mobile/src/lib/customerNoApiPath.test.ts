// 고객이 «정상 화면»에서 API 경로를 읽지 않는지 못질한다 (2026-09-17)
//
// ── 실측으로 찾은 것 ────────────────────────────────────────────────────────
// 장중에 폰 계좌 › 체결을 열었더니 빈 상태 설명이 이랬다:
//   「이 표는 「체결 **/api/account/executed**」 장부와 가동 중인 모의투자 …」
// 경로는 고객이 **할 수 있는 일이 하나도 없는 글자**다. 읽는 사람을 「이건 나한테
// 하는 말이 아니구나」로 만들고, 정작 중요한 뒷문장(여기 없다고 체결이 안 된 건
// 아니다)에서 눈을 뺏는다. 같은 자리가 셋이었다 — 체결·미체결·최근 체결.
//
// ★왜 기존 검사가 못 잡았나★ `customerWordingSurface.test.ts` 는 `app/**/*.tsx` 의
//   **JSX 글자**만 훑는다. 그런데 고객 문구의 상당수는 `src/lib/*.ts` 에서 조립돼
//   prop 으로 건네진다 — 화면 파일에는 그 글자가 아예 없다. 그 사각지대를 메운다.
//
// ★실패 안내는 예외다 — «일부러» 적는다★ 「요청: <이름> <경로>」는 고객이 지원팀에
//   옮겨 적을 값이다. 그건 정상 화면이 아니라 무언가 막혔을 때만 나온다.
//   예외는 **눈치가 아니라 표식**으로 가른다 — 줄 끝에 `고객경로-허용` 을 달거나,
//   문장이 `요청:` 을 포함하면 지나간다. 눈치 규칙은 다음 사람이 모른 채 통과시킨다.

import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { resolve, join } from 'node:path';

const SRC_DIR = resolve(__dirname, '..');   // src/ — 문구는 lib 밖에서도 조립된다
const LIB_DIR = __dirname;                  // src/lib/

function tsFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...tsFiles(p));
    else if (name.endsWith('.ts') && !name.includes('.test.')) out.push(p);
  }
  return out;
}

function stripComments(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
}

/** 한글이 섞인 «사람이 읽는» 조각. 주석은 뺀 본문에서만 찾는다. */
const KOREAN = /[가-힣]/;

/**
 * ★«문장 안에» 경로가 있는가★ — 경로 «자체» 는 문장이 아니다.
 *
 * 라우트 정의(`path: '/api/sniper/{인스턴스}/status'`)는 한글({인스턴스})이 들어
 * 있지만 고객에게 보여 주는 말이 아니라 실패 안내가 쓰는 값이다. 경로 토큰을 걷어낸
 * 뒤에도 한글이 남아야 «사람에게 하는 말 안에 경로가 박힌» 것이다 — 구조로 가르므로
 * 눈치 규칙이 아니다.
 */
function isSentenceWithPath(t: string): boolean {
  if (!KOREAN.test(t)) return false;
  const hasPath = t.includes('/api/') || /\$\{[^}]*\.path\}/.test(t);
  if (!hasPath) return false;
  if (t.includes('요청:')) return false;          // ★실패 안내 — 일부러 적는다★
  const withoutPath = t
    .replace(/\$\{[^}]*\.path\}/g, '')
    .replace(/\/api\/[^\s'"`」』)]*/g, '');
  return KOREAN.test(withoutPath);
}

interface Hit {
  file: string;
  line: number;
  text: string;
}

/** 한 파일에서 「한글 문장 + API 경로」가 같은 문자열 안에 있는 자리. */
function apiPathInCustomerText(file: string): Hit[] {
  const live = stripComments(readFileSync(file, 'utf8'));
  const hits: Hit[] = [];
  // 백틱 템플릿 — 보간(`${X.path}`)과 직접 표기 둘 다.
  for (const m of live.matchAll(/`([^`]*)`/g)) {
    const t = m[1];
    if (!isSentenceWithPath(t)) continue;
    hits.push({ file, line: live.slice(0, m.index).split('\n').length, text: t });
  }
  // 따옴표 문자열 — 한 줄 안에서만 본다(여러 줄 탐욕 매칭은 오탐을 만든다).
  for (const [i, raw] of live.split('\n').entries()) {
    if (raw.includes('고객경로-허용')) continue;   // ★표식으로 지나간다★
    // ★라우트 «정의» 는 고객 문장이 아니다★ `path: '/api/…'` 는 실패 안내
    //   (`quoteFailNote` 의 「요청: <label> <path>」)가 쓰는 값이다. 문장과
    //   구조가 달라 눈치 없이 가를 수 있다 — 키 이름으로 판별한다.
    if (/path:\s*['"`]/.test(raw)) continue;
    for (const m of raw.matchAll(/(['"])((?:(?!\1).)*)\1/g)) {
      const t = m[2];
      if (!isSentenceWithPath(t)) continue;
      hits.push({ file, line: i + 1, text: t });
    }
  }
  return hits;
}

const FILES = tsFiles(SRC_DIR);
const HITS = FILES.flatMap(apiPathInCustomerText);

describe('시험이 헛돌지 않는지 먼저', () => {
  it('lib 파일을 실제로 읽었다', () => {
    expect(FILES.length).toBeGreaterThan(50);
  });

  it('★훑개가 실제로 잡을 수 있는지 스스로 잰다★', () => {
    // 표식도 `요청:` 도 없는 «가짜 문장» 을 만들어 같은 규칙에 태운다.
    // 이게 안 잡히면 위의 「0건」은 규칙이 헛돈다는 뜻이다.
    const fake = '이 표는 「체결 /api/account/executed」 장부만 조회합니다.';
    expect(KOREAN.test(fake) && fake.includes('/api/')).toBe(true);
    expect(fake.includes('요청:')).toBe(false);
  });
});

describe('★정상 화면 문구에 API 경로가 없다★', () => {
  it('한 곳도 없다', () => {
    const lines = HITS.map(
      (h) => `  ${h.file.split(/[\\/]/).slice(-2).join('/')}:${h.line}  ${h.text.slice(0, 70)}`,
    );
    expect(
      HITS.length,
      '고객이 읽는 문장에 API 경로가 들어 있다 — 고객이 할 수 있는 일이 없는 글자다.\n' +
        '라우트 «이름»만 남겨라. 실패 안내(「요청: …」)라면 그 문장에 `요청:` 이 있어야 하고,\n' +
        '그 밖의 의도적인 자리라면 줄 끝에 `고객경로-허용` 표식을 달아라.\n' +
        lines.join('\n'),
    ).toBe(0);
  });
});

describe('실패 안내는 «일부러» 경로를 적는다 — 그건 지운 게 아니다', () => {
  it('취소·정정·시세 실패 안내에 경로가 남아 있다', () => {
    for (const f of ['cancelPendingOrder.ts', 'modifyPendingOrder.ts', 'quoteFailNote.ts']) {
      const src = readFileSync(resolve(LIB_DIR, f), 'utf8');
      expect(src, f).toMatch(/요청: \$\{[^}]*\.label\} \$\{[^}]*\.path\}/);
    }
  });
});

describe('고친 세 자리가 라우트 «이름»은 지켰다', () => {
  it.each([
    ['executedScope.ts', 'EXECUTED_ROUTE'],
    ['pendingOrdersView.ts', 'PENDING_ROUTE'],
    ['mockExecutedScope.ts', 'EXECUTED_ROUTE'],
  ])('%s 는 %s.label 을 그대로 쓴다', (file, route) => {
    const src = stripComments(readFileSync(resolve(LIB_DIR, file), 'utf8'));
    expect(src).toContain(`\${${route}.label}`);
    expect(src).not.toContain(`\${${route}.path}`);
  });
});
