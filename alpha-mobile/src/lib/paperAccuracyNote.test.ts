// 🎯 신호 정확도 사유 문장 — 폰 붙박이와 **서버 갈래**가 갈라지지 않는지 못 박는다.
//
// ★왜 서버 파일을 읽나★ 이 문장은 고객이 실제로 읽을 때 거의 언제나 **서버가 던진
// 것**이다(`{accuracy.note || '<붙박이>'}`). 종전에 폰만 고쳤다면 고객은 폰 붙박이
// 에서는 「매수 → 매도」, 서버 갈래에서는 「BUY → SELL」 을 읽었다 — 같은 한 가지를
// 두 이름으로 부르는 꼴이고, 그것이 바로 이 조각이 닫은 결함이다.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  PAPER_ACCURACY_FALLBACK_NOTE,
  PAPER_ACCURACY_FEW_PAIRS_NOTE,
  PAPER_ACCURACY_UNMATCHED_NOTE,
} from './paperAccuracyNote';
import { instanceFillSideLabel } from './instanceFills';

const read = (...seg: string[]) =>
  fs.readFileSync(path.join(__dirname, '..', '..', ...seg), 'utf-8');

const SERVER_FILE = ['..', 'alpha-backend', 'app', 'ai', 'autoresearch', 'signal_accuracy.py'];
const SCREEN_FILE = ['app', 'paper-stats.tsx'];

describe('신호 정확도 사유 문장', () => {
  it('붙박이가 영문 내부 값으로 시작하지 않는다', () => {
    expect(PAPER_ACCURACY_FALLBACK_NOTE).toBe('매수 → 매도 매칭 페어가 충분치 않습니다.');
    expect(PAPER_ACCURACY_FALLBACK_NOTE).not.toMatch(/BUY|SELL/);
  });

  it('「페어」·「매칭」 은 그대로 둔다 — 제품이 이미 쓰는 낱말이다', () => {
    expect(PAPER_ACCURACY_FALLBACK_NOTE).toContain('매칭 페어');
    expect(PAPER_ACCURACY_UNMATCHED_NOTE).toContain('페어가 매칭되지');
    expect(PAPER_ACCURACY_UNMATCHED_NOTE).toContain('(전부 열린 포지션).');
  });

  it('두 낱말을 손으로 적지 않고 계좌 「체결」 표와 같은 함수에서 받는다', () => {
    const buy = instanceFillSideLabel('buy');
    const sell = instanceFillSideLabel('sell');
    expect(PAPER_ACCURACY_FALLBACK_NOTE).toContain(`${buy} → ${sell}`);
    expect(PAPER_ACCURACY_UNMATCHED_NOTE).toContain(`${buy} → ${sell}`);
    // 사본이 0곳이다 — 모듈이 글자를 직접 적지 않는다.
    const src = read('src', 'lib', 'paperAccuracyNote.ts');
    const code = src.split('\n').filter((l) => !l.trim().startsWith('*') && !l.trim().startsWith('//'));
    expect(code.join('\n')).not.toMatch(/'매수|매도 →|`매수/);
  });

  it('화면이 붙박이를 손으로 적지 않고 이 상수를 쓴다', () => {
    const screen = read(...SCREEN_FILE);
    expect(screen).toContain('accuracy.note || PAPER_ACCURACY_FALLBACK_NOTE');
    // ★`from '…'` 를 **통짜 문자열로 적지 않는다**★ `scripts/check_tracked_imports.py`
    //   의 `IMPORT` 정규식이 그 꼴을 **진짜 import** 로 읽어, 이 파일 기준으로 풀린
    //   없는 경로라고 센다(처음 그렇게 적어 `check_all.py` 가 8/9 였다).
    expect(screen).toMatch(/import \{ PAPER_ACCURACY_FALLBACK_NOTE \}/);
    expect(screen).toContain("src/lib/paperAccuracyNote';");
    // 화면에 영문 내부 값이 글자로 남아 있지 않다(주석 포함 0건).
    expect(screen).not.toMatch(/BUY → SELL|BUY\/SELL/);
  });

  it('서버 갈래도 같은 두 낱말을 쓴다 — 한쪽만 고치면 갈린다', () => {
    const py = read(...SERVER_FILE);
    // `pairs_count: 0` 둘째 갈래의 `note`.
    expect(py).toContain('"note": "매수 → 매도 페어가 매칭되지 않았습니다 (전부 열린 포지션).",');
    expect(py).toContain(`"note": "${PAPER_ACCURACY_UNMATCHED_NOTE}",`);
    // 고객에게 가는 `note` 에 영문 내부 값이 0건이다.
    const notes = [...py.matchAll(/"note":\s*"([^"]*)"/g)].map((m) => m[1]);
    expect(notes.length).toBeGreaterThanOrEqual(3);
    expect(notes.filter((n) => /BUY|SELL/.test(n))).toEqual([]);
  });

  // ───── 「거래 2건 미만」 갈래 (조각 ᵈʳᵛ-ᵖᵃᵖᵉʳᵗⁱᶜᵏ) — ★더 흔한 갈래다★ ─────
  // 모의투자를 막 시작한 고객이 **전부** 이 문장을 읽는다. 종전에는 첫 낱말이
  // 영문 내부 이름 `paper` 였다(라우트·모듈 이름이다 — 화면은 「모의투자」다).

  it('「거래 2건 미만」 갈래가 영문 내부 이름으로 시작하지 않는다', () => {
    expect(PAPER_ACCURACY_FEW_PAIRS_NOTE).toBe(
      '거래 페어가 충분치 않습니다. 모의투자 틱이 더 필요합니다.',
    );
    // `paper` 는 라우트·모듈 이름(`/api/ai/paper/*`)이지 고객 글자가 아니다.
    expect(PAPER_ACCURACY_FEW_PAIRS_NOTE).not.toMatch(/paper/i);
    expect(PAPER_ACCURACY_FEW_PAIRS_NOTE).toContain('모의투자');
  });

  it('★「틱」 은 한 글자도 안 바꿨다 — 같은 화면이 이미 쓰는 고객 글자다★', () => {
    // 재어 보니 BACKLOG 의 「틱도 우리 쪽 말이다」 가 틀렸다 — 바로 위 칸이 쓴다.
    expect(PAPER_ACCURACY_FEW_PAIRS_NOTE).toContain('틱');
    const screen = read(...SCREEN_FILE);
    expect(screen).toContain('누적 통계 (틱 기준)');
    expect(screen).toContain('label="총 틱"');
  });

  it('「거래 페어가 충분치 않습니다」 는 그대로 둔다 — 뜻을 안 바꿨다', () => {
    expect(PAPER_ACCURACY_FEW_PAIRS_NOTE).toContain('거래 페어가 충분치 않습니다.');
  });

  it('서버 「거래 2건 미만」 갈래도 같은 글귀다 — 한쪽만 고치면 갈린다', () => {
    const py = read(...SERVER_FILE);
    expect(py).toContain(`"note": "${PAPER_ACCURACY_FEW_PAIRS_NOTE}",`);
    // ★이 갈래의 게이트는 `len(trades) < 2` 다★ — 글귀만 옮겼고 게이트는 안 건드렸다.
    expect(py).toContain('if len(trades) < 2:');
  });

  it('★고객이 읽는 `note` 두 갈래에 영문 글자가 0건이다★', () => {
    const py = read(...SERVER_FILE);
    // 화면은 `pairs_count === 0` 인 회에만 `note` 를 그린다(`app/paper-stats.tsx`).
    // 그 갈래는 정확히 둘이고, 둘 다 여기서 받아 온다.
    const shown = [PAPER_ACCURACY_FEW_PAIRS_NOTE, PAPER_ACCURACY_UNMATCHED_NOTE];
    for (const n of shown) {
      expect(py).toContain(`"note": "${n}",`);
      expect(n).not.toMatch(/[A-Za-z]/);
    }
  });

  it('★매칭 로직의 내부 값 `BUY`/`SELL` 은 한 글자도 안 바꿨다★', () => {
    // 이것은 `paper_trades.side` 의 **저장된 값**이다 — 번역하면 페어 매칭이 깨진다.
    const py = read(...SERVER_FILE);
    expect(py).toContain('if t["side"] == "BUY":');
    expect(py).toContain('elif t["side"] == "SELL":');
  });
});
