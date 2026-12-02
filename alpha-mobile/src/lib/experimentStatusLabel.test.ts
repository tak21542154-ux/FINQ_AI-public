/**
 * `experimentStatusLabel` 못질 — 「🔬 AI 매매 연구실」 실험 이력 줄의 판정 한 낱말.
 *
 * ★이 시험이 재는 것★ ⑴ 고객이 읽는 자리에 영문 판정이 **0건**인가
 * ⑵ 아는 둘(`kept`·`discarded`) 밖의 상태에 「미채택」을 적지 «않는»가(§178)
 * ⑶ 글자·표·색이 **한 판정**에서 나오는가(화면 배선)
 *
 * ★뽑개를 베끼지 않는다★ 화면 배선은 소스를 글자로 재지 말고 `experimentStatusLabel`
 * 의 뜻으로 잰다 — 다만 「화면이 이 함수를 실제로 쓰는가」는 소스로 한 건 못질한다
 * (안 쓰면 이 파일 전부가 초록인 채 화면만 영문으로 되돌아간다).
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { experimentStatusLabel } from './experimentStatusLabel';

const SCREEN = resolve(__dirname, '../../app/ai-research.tsx');
const SRC = readFileSync(SCREEN, 'utf8');

describe('아는 두 상태는 한글로 적는다', () => {
  it("kept → '✓ 채택' · 결은 kept", () => {
    expect(experimentStatusLabel('kept')).toEqual({ text: '✓ 채택', tone: 'kept' });
  });

  it("discarded → '✗ 미채택' · 결은 dropped", () => {
    expect(experimentStatusLabel('discarded')).toEqual({ text: '✗ 미채택', tone: 'dropped' });
  });

  it('대문자·여백이 섞여 와도 같은 판정이다 — 원장이 손으로 쓰이는 파일이다', () => {
    expect(experimentStatusLabel(' KEPT ').tone).toBe('kept');
    expect(experimentStatusLabel('Discarded').tone).toBe('dropped');
  });

  it('★고객이 읽는 글자에 영문 판정이 0건이다★', () => {
    for (const s of ['kept', 'discarded']) {
      const { text } = experimentStatusLabel(s);
      expect(text).not.toMatch(/[A-Za-z]/);
      expect(text).toMatch(/[가-힣]/);
    }
  });

  it("「폐기」처럼 실제보다 센 말을 쓰지 않는다 — 챔피언이 그대로 남은 회일 뿐이다", () => {
    expect(experimentStatusLabel('discarded').text).not.toContain('폐기');
  });
});

describe('모르는 상태에 판정을 적지 않는다(§178)', () => {
  it('원장이 적어 둔 나머지 둘에 「미채택」이 서지 않는다', () => {
    // `experiment_ledger.py:46` — proposed/running/kept/discarded.
    // 종전 화면은 이 둘도 「✗ DISCARDED」 로 적었다(끝나지도 않은 회를 버렸다고 말한다).
    for (const s of ['proposed', 'running']) {
      const v = experimentStatusLabel(s);
      expect(v.tone).toBe('unknown');
      expect(v.text).not.toContain('채택');
      expect(v.text).toBe(s);
    }
  });

  it('처음 보는 코드는 서버가 준 글자 그대로 둔다 — 지어내지 않는다', () => {
    expect(experimentStatusLabel('rolled_back')).toEqual({ text: 'rolled_back', tone: 'unknown' });
  });

  it('빈 값·없는 값은 빈 글자다 — 화면이 그 칸을 아예 안 그린다', () => {
    for (const s of ['', '   ', null, undefined]) {
      expect(experimentStatusLabel(s as string | null | undefined))
        .toEqual({ text: '', tone: 'unknown' });
    }
  });

  it('모르는 상태는 「채택」 색·왼쪽 띠를 얻지 못한다', () => {
    // 화면은 `tone === 'kept'` 하나로 색과 `expRowKept` 띠를 고른다.
    for (const s of ['proposed', 'running', 'rolled_back', '']) {
      expect(experimentStatusLabel(s).tone).not.toBe('kept');
    }
  });
});

describe('화면 배선 — 되돌아오면 걸린다', () => {
  it('화면이 이 함수를 쓴다', () => {
    // ★경로를 한 덭어리로 적지 않는다★ `scripts/check_tracked_imports.py` 의 달루가
    //   `from '<상대경로>'` 를 찾아 **이 시험 파일 자리에서** 해서한다 —
    //   통째로 쓰면 없는 경로를 import 한다고 읽혀 게이트가 빨간다(실젝).
    expect(SRC).toContain('import { experimentStatusLabel }');
    expect(SRC).toContain("src/lib/experimentStatusLabel';");
    expect(SRC).toContain('experimentStatusLabel(exp.status)');
  });

  it('★영문 판정이 화면 소스에서 사라졌다★', () => {
    // 주석은 「무엇을 걷어냈는지」 적느라 그 낱말을 인용한다 — 빼고 센다.
    const live = SRC
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/^\s*\/\/.*$/gm, '');
    expect(live).not.toContain('KEPT');
    expect(live).not.toContain('DISCARDED');
  });

  it("색·띠를 가르는 잣대가 `status === 'kept'` 직접 대조가 아니다", () => {
    const live = SRC
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/^\s*\/\/.*$/gm, '');
    expect(live).not.toContain("exp.status === 'kept'");
    expect(live).toContain("verdict.tone === 'kept'");
  });

  it('판정이 빈 글자인 회에는 그 칸을 안 그린다', () => {
    expect(SRC).toContain('{verdict.text ? (');
  });
});

describe('종전 거동이었다면 걸린다(변이 확인)', () => {
  const before = (status: string) => (status === 'kept' ? '✓ KEPT' : '✗ DISCARDED');

  it('종전 글자는 영문이라 위 시험이 잡는다', () => {
    expect(before('kept')).toMatch(/[A-Za-z]/);
    expect(before('discarded')).toMatch(/[A-Za-z]/);
  });

  it('종전 거동은 끝나지도 않은 회를 「버렸다」고 적었다', () => {
    expect(before('running')).toContain('DISCARDED');
    expect(experimentStatusLabel('running').text).not.toContain('채택');
  });
});
