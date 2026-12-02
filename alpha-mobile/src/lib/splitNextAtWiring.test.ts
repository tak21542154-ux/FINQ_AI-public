/**
 * 「분할 조각의 **다음 차례가 언제** 나가는가」를 폰 카드가 적는지 — 배선 시험
 * (2026-10-03 · 조각 ᵈʳᵛ-ˢᵖˡⁿˣᵃᵗ ㊁)
 *
 * ★왜 소스를 읽어 재나★ 순수 시험(`splitNextAt.test.ts`)은 함수가 **옳은 글자를
 * 내는지**만 본다. 그 함수를 **부르는 곳이 0곳**이어도 전부 초록이다 — 이 조각이
 * 고친 것이 바로 그 꼴이다: 서버는 `split_next_at` 을 진작부터 싣고 폰 DTO 도 그
 * 칸을 들고 있었는데(`src/api/client.ts:2130`) **그리는 폰 화면이 0곳**이었다.
 *
 * ★이 줄이 표시용이 아닌 근거★ 엔진은 `_due(strategy.split_next_at)` 이 참이 되기
 * 전까지 다음 조각을 **내지 않는다**(`scheduled_strategy_engine.py:4558`·`:4586` ·
 * `_due` 는 `:3477`). 간격은 고객이 등록 폼에 「초」로 직접 적는 칸이고 상한이 없다.
 *
 * ★엔진이 적는 «언제» 문장(🔍 줄)으로는 메워지지 않는다★ `last_check_note` 의
 * 「… 부터 이어집니다」는 **휴장·접수 시간대 밖**에 걸린 회에만 쓰인다
 * (`engine:4474`) — 장중에 간격을 기다리는 회에는 아무 문장도 안 남는다.
 */
import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const SCREEN = 'app/(tabs)/scheduled.tsx';

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

/** 주석을 뺀 본문 — 머리말이 근거로 칸 이름을 인용하는 것을 «배선» 으로 세지 않는다. */
const body = (s: string) =>
  s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

describe('다음 분할 조각 시각 — 폰 예약매매 카드가 적는다', () => {
  it('한 벌을 들여온다 — 폰 안에서 글자를 다시 짓지 않는다', () => {
    const code = body(src(SCREEN));
    expect(code).toContain("from '../../src/lib/splitNextAt'");
    expect(code).toContain('splitNextAtNote');
  });

  it('서버가 내려주는 네 칸과 상태를 **그대로** 넘긴다 — 하나라도 빠지면 침묵한다', () => {
    const code = body(src(SCREEN));
    for (const field of [
      'splitNextAt: s.split_next_at',
      'splitBuyDone: s.split_buy_done',
      'splitBuyCount: s.split_buy_count',
      'splitSellDone: s.split_sell_done',
      'splitSellCount: s.split_sell_count',
    ]) {
      expect(code, field).toContain(field);
    }
  });

  it('★유효기간 칸도 넘긴다★ — 만료된 분할매수에 시각을 약속하지 않으려면 이 칸이 있어야 한다', () => {
    const code = body(src(SCREEN));
    //: 안 넘기면 한 벌이 ⟪모름⟫ 으로 읽고 종전처럼 영영 안 나갈 조각의 시각을 적는다
    //  (`_expired_blocks_buy` → `_split_buy_tranche` · 2026-10-15 · ᵈʳᵛ-ᵉˣᵖᵃᵗˡˢᵗ ㊇).
    expect(code).toContain('expiresAt: s.expires_at');
  });

  it('DTO 가 `expires_at` 을 들고 있다 — 만료 판정이 읽는 칸이다', () => {
    const dto = src('src/api/client.ts');
    expect(dto).toContain('expires_at: string | null');
  });

  it('PC 와 같은 🕒 를 앞에 세운다 — 같은 전략을 두 화면에서 보는 고객에게 같은 줄이다', () => {
    const code = body(src(SCREEN));
    expect(code).toContain('🕒 ');
  });

  it('줄 높이를 배율만큼 키워 쓴다 — 115% 부터 두 줄이 되는 자리다', () => {
    const code = body(src(SCREEN));
    expect(code).toContain('scaledLineHeight(SPLIT_NEXT_AT_LINE_HEIGHT, fontScale)');
  });

  it('배선을 안 탄 단독 사용이 없다 — 한 곳이라도 빠지면 그 줄만 붙어 그려진다', () => {
    const code = body(src(SCREEN));
    expect(code).not.toContain('style={styles.splitNextAtText}');
  });

  it('비면 그리지 않는다 — 「곧 나갑니다」로 바꿔 적을 자리가 없다(§178)', () => {
    const code = body(src(SCREEN));
    // 빈 문자열이면 `null` 을 돌려주는 문이 그 자리에 있다.
    expect(code).toMatch(/const splitNote = splitNextAtNote\(\{[\s\S]{0,400}?\}\);\s*if \(!splitNote\) return null;/);
  });

  it('조각 수 배지는 그대로다 — 되던 것을 안 건드렸다', () => {
    const code = body(src(SCREEN));
    expect(code).toContain('splitTrancheProgressText(');
  });
});
