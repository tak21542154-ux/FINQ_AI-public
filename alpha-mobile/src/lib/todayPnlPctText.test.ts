import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  PNL_PCT_UNKNOWN_TEXT,
  todayPnlPctText,
} from './todayPnlPctText';

describe('todayPnlPctText — 낼 수 없었던 비율을 0.00% 로 적지 않는다', () => {
  it('★이 결함 자체다★ 오늘 50만원을 번 고객에게 「+0.00%」 를 적지 않는다', () => {
    // 서버는 `today_pnl_pct` 0 과 `known: false` 를 같이 보낸다.
    expect(todayPnlPctText({ today_pnl_pct: 0, today_pnl_pct_known: false })).toBe(
      PNL_PCT_UNKNOWN_TEXT,
    );
  });

  it('비율이 0 이 아닌 회에도 못 냈다면 수를 안 적는다', () => {
    expect(todayPnlPctText({ today_pnl_pct: 12.34, today_pnl_pct_known: false })).toBe(
      PNL_PCT_UNKNOWN_TEXT,
    );
  });

  it('★낸 회의 글자는 종전과 한 글자도 같다★', () => {
    expect(todayPnlPctText({ today_pnl_pct: 1, today_pnl_pct_known: true })).toBe('(+1.00%)');
    expect(todayPnlPctText({ today_pnl_pct: -2.5, today_pnl_pct_known: true })).toBe('(-2.50%)');
    expect(todayPnlPctText({ today_pnl_pct: 0, today_pnl_pct_known: true })).toBe('(+0.00%)');
  });

  it('★모르면 침묵한다★ 칸이 없는 구버전 서버는 종전 글자다', () => {
    expect(todayPnlPctText({ today_pnl_pct: 1 })).toBe('(+1.00%)');
    expect(todayPnlPctText({ today_pnl_pct: -0.125 })).toBe('(-0.13%)');
  });

  it('꼴을 모르는 값을 0 으로 읽지 않는다', () => {
    expect(todayPnlPctText({ today_pnl_pct: null })).toBe(PNL_PCT_UNKNOWN_TEXT);
    expect(todayPnlPctText({ today_pnl_pct: NaN })).toBe(PNL_PCT_UNKNOWN_TEXT);
    expect(todayPnlPctText({ today_pnl_pct: Infinity })).toBe(PNL_PCT_UNKNOWN_TEXT);
    expect(todayPnlPctText(null)).toBe(PNL_PCT_UNKNOWN_TEXT);
    expect(todayPnlPctText(undefined)).toBe(PNL_PCT_UNKNOWN_TEXT);
  });

  it('`known: false` 가 `pct` 보다 세다 — 둘이 어긋나면 침묵한다', () => {
    expect(todayPnlPctText({ today_pnl_pct: 99, today_pnl_pct_known: false })).toBe(
      PNL_PCT_UNKNOWN_TEXT,
    );
  });

  it('컴플라이언스 — 수익보장·권유 어휘가 0글자다', () => {
    for (const banned of ['보장', '자동매매', '추천', '업그레이드', '올려', '일임']) {
      expect(PNL_PCT_UNKNOWN_TEXT).not.toContain(banned);
    }
  });

  it('★백엔드 한 벌과 글자가 같다★ `portfolio_pnl_text.PNL_PCT_UNKNOWN_TEXT`', () => {
    // 서버(텔레그램 `/잔고`·`/수익`·AI 컨텍스트)와 폰이 같은 것을 다르게
    // 부르면 상담이 갈라진다 — 두 벌의 글자를 ★소스로★ 맞춰 본다.
    expect(PNL_PCT_UNKNOWN_TEXT).toBe('(수익률 미확인)');
    const py = readFileSync(
      join(__dirname, '../../../alpha-backend/app/services/portfolio_pnl_text.py'),
      'utf8',
    );
    expect(py).toContain(`PNL_PCT_UNKNOWN_TEXT = "${PNL_PCT_UNKNOWN_TEXT}"`);
  });
});

describe('portfolio.tsx 배선 — 총평가 카드가 이 한 벌을 부르는가', () => {
  it('화면이 서버 수를 직접 `toFixed` 하지 않는다', () => {
    const src = readFileSync(join(__dirname, '../../app/portfolio.tsx'), 'utf8');
    expect(src).toContain('todayPnlPctText(s)');
    // ★되돌려 깨뜨리면 빨강이 되는 줄★ 종전 꼴이 돌아오면 여기서 잡는다.
    expect(src).not.toContain('s.today_pnl_pct.toFixed');
  });
});
