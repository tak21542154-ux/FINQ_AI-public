import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  sniperTradeLoadView,
  sniperTradesReadAtLabel,
  SNIPER_TRADES_UNREAD_HEAD,
  SNIPER_TRADES_UNREAD_ADVICE,
  SNIPER_TRADES_NEVER_TAIL,
  SNIPER_TRADES_STALE_UNKNOWN_TAIL,
} from './sniperTradeLoad';
import { sniperSectionTitle } from './sniperPriceText';
import { sniperPanelView } from './sniperPanelState';

const SCREEN = resolve(__dirname, '../../app/(tabs)/sniper.tsx');
const src = () => readFileSync(SCREEN, 'utf-8');

describe('sniperTradeLoadView — 장부만 죽은 회', () => {
  it('잘 읽고 있으면 아무 말도 얹지 않는다', () => {
    const v = sniperTradeLoadView({ failed: false, answered: true, readAt: Date.now() - 1000 });
    expect(v.note).toBeNull();
    expect(v.counted).toBe(true);
  });

  it('첫 응답 전에는 건수를 사실로 말하지 않는다', () => {
    const v = sniperTradeLoadView({ failed: false, answered: false, readAt: null });
    expect(v.note).toBeNull();
    expect(v.counted).toBe(false);
  });

  it('한 번도 못 읽었으면 사유를 말하고 건수를 안 센다', () => {
    const v = sniperTradeLoadView({
      failed: true, answered: false, readAt: null,
      failError: new Error('/api/sniper/7/trades → 404: {"detail":"인스턴스를 찾을 수 없습니다."}'),
    });
    expect(v.counted).toBe(false);
    expect(v.note).toContain(SNIPER_TRADES_UNREAD_HEAD);
    // ★사유를 해석하지 않고 그대로 옮긴다★ 「연결을 확인하세요」로 뭉개지 않는다.
    expect(v.note).toContain('인스턴스를 찾을 수 없습니다.');
    expect(v.note).not.toContain(SNIPER_TRADES_UNREAD_ADVICE);
    expect(v.note).toContain(SNIPER_TRADES_NEVER_TAIL);
  });

  it('사유를 한 마디도 못 얻으면 봇 상태 쪽과 같은 문장을 쓴다', () => {
    const v = sniperTradeLoadView({ failed: true, answered: false, readAt: null, failError: {} });
    expect(v.note).toContain(SNIPER_TRADES_UNREAD_ADVICE);
    // 같은 문장을 두 번 잇지 않는다.
    expect(v.note!.split(SNIPER_TRADES_UNREAD_ADVICE).length - 1).toBe(1);
  });

  it('예전 값이 손에 있으면 지우지 않고 «언제 것인지» 를 밝힌다', () => {
    // ★기기 시간대에 기대지 않는 시험이다★ UTC 문자열로 값을 주고 KST 글자를 본다 —
    //   종전 시험은 `new Date(2026, 8, 24, 11, 5)`(로컬)로 값을 지어 로컬 글자를
    //   기대했다. KST 기기에서만 통과하는 시험이라 이 결함을 한 번도 못 잡았다.
    const readAt = Date.parse('2026-09-24T02:05:00Z');      // = 09/24 11:05 KST
    const now = new Date('2026-09-24T08:00:00Z');           // 같은 KST 날
    const v = sniperTradeLoadView({ failed: true, answered: true, readAt, failError: {}, now });
    expect(v.counted).toBe(true);
    // ★벽시계 시각으로 적는다★ 폰 규약(경과 시간을 안 쓴다)은 그대로 두고,
    //   ★어느 벽시계인지를 못박는다★ — KST 이고 표기가 붙는다.
    expect(v.note).toContain('11:05 KST');
    expect(v.note).toContain('그 사이 청산이 더 있었을 수 있습니다');
    expect(v.note).not.toContain(SNIPER_TRADES_NEVER_TAIL);
  });

  it('★오늘이 아니면 날짜까지 적는다 — 어제 값을 오늘 시각으로 읽게 하지 않는다★', () => {
    // 화면을 열어 장부를 한 번 읽고 폰을 덮어 둔 뒤, 다음날 네트워크 없는 자리에서
    // 다시 여는 회. 종전에는 「14:03 에 읽은 것입니다」로 **어제 것을 오늘 것처럼** 말했다.
    const readAt = Date.parse('2026-09-24T05:03:00Z');      // = 09/24 14:03 KST
    const now = new Date('2026-09-25T05:00:00Z');           // 다음 KST 날
    const v = sniperTradeLoadView({ failed: true, answered: true, readAt, failError: {}, now });
    expect(v.note).toContain('09/24 14:03 KST');
  });

  it('KST 자정 언저리 — 「오늘인가」도 KST 로 가른다(기기 날짜가 아니다)', () => {
    // 22:30 UTC = 이튿날 07:30 KST. 기기 날짜로 가르면 «어제» 로 읽혀 날짜가 붙는다.
    const readAt = Date.parse('2026-09-24T22:30:00Z');      // = 09/25 07:30 KST
    const now = new Date('2026-09-25T01:00:00Z');           // = 09/25 10:00 KST (같은 KST 날)
    expect(sniperTradesReadAtLabel(readAt, now)).toBe('07:30 KST');
  });

  it('읽은 시각을 모르면 시각을 지어내지 않는다', () => {
    const v = sniperTradeLoadView({ failed: true, answered: true, readAt: null, failError: {} });
    expect(v.note).toContain(SNIPER_TRADES_STALE_UNKNOWN_TAIL);
    // 0 · 음수 · NaN 도 «모른다» 다 — 1970년을 찍지 않는다.
    expect(sniperTradesReadAtLabel(0)).toBe('');
    expect(sniperTradesReadAtLabel(-1)).toBe('');
    expect(sniperTradesReadAtLabel(Number.NaN)).toBe('');
    expect(sniperTradesReadAtLabel(null)).toBe('');
  });
});

describe('못 읽은 회의 건수 칸', () => {
  it('머리글이 «0» 이 아니라 «—» 를 적는다', () => {
    const counted = sniperTradeLoadView({ failed: true, answered: false, readAt: null });
    const total = counted.counted ? 0 : undefined;
    expect(sniperSectionTitle('최근 거래', total, 'USDT', '가격·손익')).toContain('(—)');
  });

  it('읽었는데 0건이면 그대로 «0» 이다', () => {
    const v = sniperTradeLoadView({ failed: false, answered: true, readAt: Date.now() });
    const total = v.counted ? 0 : undefined;
    expect(sniperSectionTitle('최근 거래', total, 'USDT', '가격·손익')).toContain('(0)');
  });
});

describe('전제 — 폰 화면이 두 라우트를 갈라 받는다', () => {
  it('`Promise.all` 로 묶지 않는다', () => {
    const s = src();
    expect(s).not.toMatch(/Promise\.all\(\[/);
    expect(s).toMatch(/Promise\.allSettled\(\[/);
  });

  it('장부 실패가 봇 상태 setter 를 건드리지 않는다', () => {
    const s = src();
    // 장부 갈래(`tr.status !== 'fulfilled'`)의 블록만 떠서 본다.
    const i = s.indexOf("setTradesFailed(true)");
    expect(i).toBeGreaterThan(0);
    const block = s.slice(i - 400, i + 400);
    expect(block).not.toContain('setFetched(');
    expect(block).not.toContain('setSnap(');
    expect(block).not.toContain('setFailError(');
  });

  it('장부 실패 뒤에도 스냅샷이 손에 있으면 봇 상태를 그린다', () => {
    // ★이 조각이 없애려던 그 일이다★ 종전에는 `setFetched(false)` 하나로 판정이
    //   `failed` 로 떨어져 제어 버튼까지 사라졌다.
    const v = sniperPanelView({
      snapshot: { running: true, positions: [], stats: {} } as any,
      fetched: true, attempted: true, failError: null,
    });
    expect(v.showControl).toBe(true);
    expect(v.statusOn).toBe(true);
  });

  it('죽은 칸만 사유를 말한다 — 화면이 `tradeLoad.note` 를 장부 칸 안에서 그린다', () => {
    const s = src();
    expect(s).toContain('tradeLoad.note');
    const noteAt = s.indexOf('tradeLoad.note &&');
    const headerAt = s.indexOf('styles.tradeHeader');
    const rowsAt = s.indexOf('trades.length > 0 ?');
    expect(headerAt).toBeGreaterThan(0);
    expect(noteAt).toBeGreaterThan(headerAt);
    expect(noteAt).toBeLessThan(rowsAt);
  });

  it('못 읽은 회에 「거래 기록 없음」을 적지 않는다', () => {
    expect(src()).toContain('tradeLoad.counted ? (');
  });

  it('머리글·승률이 «못 읽은 회에는 안 세는» 건수 칸을 쓴다', () => {
    const s = src();
    // ★`tradeStats.total` 을 그대로 쓰면 못 읽은 회에 「(0) · 승률 0.0%」가 사실처럼 선다★
    expect(s).toContain("sniperSectionTitle('최근 거래', ledgerTotal");
    expect(s).toContain('sniperWinRateText(ledgerTotal, tradeStats.winRate)');
    expect(s).not.toContain("sniperSectionTitle('최근 거래', tradeStats.total");
    expect(s).not.toContain('sniperWinRateText(tradeStats.total');
  });
});
