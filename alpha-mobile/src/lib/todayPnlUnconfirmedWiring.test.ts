/**
 * 「오늘 PnL 합계가 ⟪확정된 실현손익인가⟫」를 폰 「통합 포트폴리오」가 적는지 —
 * 배선 시험 (2026-10-08 · 조각 ᵈʳᵛ-ᵉˣᵗᵘⁿᶜˢᵘᵐ ㊀)
 *
 * ★왜 소스를 읽어 재나★ 순수 시험(`todayPnlUnconfirmedNote.test.ts`)은 함수가
 * 옳은 글자를 내는지만 본다. 그 함수를 **부르는 화면이 0곳**이어도 전부 초록이다 —
 * 이 조각이 고친 것이 바로 그 꼴이다: 백엔드가 `summary.today_pnl_notice` 를
 * 내려주기 시작했는데(`92e5b5ad8`) ★그리는 폰 화면이 0곳★ 이었다.
 *
 * ★이 줄이 표시용이 아닌 근거★ 실전 엔진은 매도가 **접수(ack)만 된** 회에도 행을
 * 청산으로 닫고 `realized_pnl` 을 그 시점 현재가로 계산해 넣는다
 * (`scheduled_strategy_engine:2698~2732`) — 뒤에 `_sync_strategy_fill:958~963` 이
 * 진짜 체결가로 되쓰면 고객이 이미 읽은 합계가 ★말없이 바뀐다★.
 *
 * ★네 채널이 ⟪한 글자도⟫ 달라서는 안 된다★ 텔레그램 `/잔고`·`/수익`·코파일럿은
 * 집계가 지은 문장을 `⚠ ` 뒤에 그대로 싣는다(`telegram_chatbot:188·208` ·
 * `ai_copilot:169`) — 폰도 같은 문장·같은 글머리여야 한다.
 */
import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const SCREEN = 'app/portfolio.tsx';
const DTO = 'src/api/client.ts';

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

/** 주석을 뺀 본문 — 머리말이 근거로 칸 이름을 인용하는 것을 «배선» 으로 세지 않는다. */
const body = (s: string) =>
  s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

describe('오늘 PnL 확정 여부 — 폰 「통합 포트폴리오」가 적는다', () => {
  it('한 벌을 들여온다 — 폰 안에서 글자를 다시 짓지 않는다', () => {
    const code = body(src(SCREEN));
    expect(code).toContain("from '../src/lib/todayPnlUnconfirmedNote'");
    expect(code).toContain('todayPnlUnconfirmedNote(s)');
  });

  it('그 문장을 ★그리는 자리★ 가 있다 — 불러 놓고 버리지 않는다', () => {
    const code = body(src(SCREEN));
    expect(code).toMatch(/pnlNote \?\s*<Text style=\{styles\.heroNotice\}>⚠ \{pnlNote\}/);
  });

  it('봇 셋과 같은 글머리 ⚠ 를 쓴다 — 같은 사실을 두 채널에서 보는 고객에게 같은 줄이다', () => {
    const code = body(src(SCREEN));
    const line = code.split('\n').find((l) => l.includes('{pnlNote}'));
    expect(line, '{pnlNote} 를 그리는 줄').toBeTruthy();
    expect(line).toContain('⚠ ');
  });

  it('「오늘 ▲ …」 줄 ★아래★ 에 선다 — 그 수를 두고 하는 말이다', () => {
    const code = body(src(SCREEN));
    expect(code.indexOf('todayPnlPctText(s)')).toBeGreaterThan(0);
    expect(code.indexOf('{pnlNote}')).toBeGreaterThan(code.indexOf('todayPnlPctText(s)'));
  });

  it('총평가 `notice` 줄과 ★따로★ 선다 — 한 칸이 다른 칸을 덮지 않는다', () => {
    const code = body(src(SCREEN));
    expect(code).toContain('{!!s.notice && <Text style={styles.heroNotice}>⚠ {s.notice}</Text>}');
    expect(code.indexOf('{pnlNote}')).toBeLessThan(code.indexOf('{!!s.notice &&'));
  });

  it('합계 금액은 한 글자도 안 바꿨다 — 확정 전 손익을 빼 버리는 것도 거짓이다', () => {
    const code = body(src(SCREEN));
    expect(code).toContain("오늘 {s.today_pnl_krw >= 0 ? '▲' : '▼'} {fmtKRW(Math.abs(s.today_pnl_krw))}");
  });

  it('DTO 가 세 칸을 ★물음표로★ 들고 있다 — 구버전 서버가 타입으로 깨지지 않는다', () => {
    const dto = src(DTO);
    for (const field of [
      'today_pnl_confirmed?: boolean;',
      'unconfirmed_exits?: number;',
      'today_pnl_notice?: string;',
    ]) {
      expect(dto, field).toContain(field);
    }
  });
});
