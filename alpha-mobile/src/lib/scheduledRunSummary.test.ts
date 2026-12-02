import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { BUY_HALTED_BADGE, BUY_HALTED_HINT, BUY_HALTED_LINE, BUY_HALTED_PAUSED_HINT, BUY_HALT_DONE_TEXT, BUY_RESUME_BUTTON_LABEL, BUY_RESUME_DONE_TEXT, BUY_RESUME_PAUSED_LABEL, BUY_RESUME_PAUSED_DONE_TEXT, buyHaltToggleLabel, buyResumeDoneText, buyHaltedBadgeText, buyHaltedHintText, buyHaltedLineText, scheduledCurrency, scheduledRunSummary, splitTrancheProgressText, splitTrancheRunning, checkNoteWhileWatching } from './scheduledRunSummary';

const row = (o: Record<string, unknown>) => ({ entry_size_type: 'krw', entry_size_value: 0, ...o }) as any;

describe('scheduledCurrency', () => {
  it('해외 자산군만 USD 다', () => {
    expect(scheduledCurrency('us_stock')).toBe('USD');
    expect(scheduledCurrency('spot')).toBe('USD');
    expect(scheduledCurrency('futures')).toBe('USD');
    expect(scheduledCurrency('kr_stock')).toBe('KRW');
    expect(scheduledCurrency('coin_krw')).toBe('KRW');
  });
  it('모르는 자산군은 원화로 본다(국내 고객이 다수다)', () => {
    expect(scheduledCurrency(null)).toBe('KRW');
    expect(scheduledCurrency('')).toBe('KRW');
  });
});

describe('scheduledRunSummary — 건수', () => {
  it('감시중·보유중을 갈라 센다', () => {
    const s = scheduledRunSummary([
      row({ status: 'pending_entry' }),
      row({ status: 'pending_entry' }),
      row({ status: 'entered' }),
      row({ status: 'exited' }),
    ]);
    expect(s.watching).toBe(2);
    expect(s.holding).toBe(1);
  });
  it('빈 목록·null 도 터지지 않는다', () => {
    expect(scheduledRunSummary(null).watching).toBe(0);
    expect(scheduledRunSummary([]).investedLines).toEqual([]);
    expect(scheduledRunSummary([]).paused.count).toBe(0);
  });
});

describe('scheduledRunSummary — 총 투입', () => {
  it('원화와 달러를 섞어 더하지 않는다', () => {
    const s = scheduledRunSummary([
      row({ status: 'entered', asset_class: 'kr_stock', entry_size_value: 1_000_000 }),
      row({ status: 'pending_entry', asset_class: 'kr_stock', entry_size_value: 500_000 }),
      row({ status: 'entered', asset_class: 'us_stock', entry_size_type: 'usdt', entry_size_value: 1234.5 }),
    ]);
    expect(s.investedKrw).toBe(1_500_000);
    expect(s.investedUsd).toBe(1234.5);
    expect(s.investedLines).toEqual(['150.0만', '$1,234.50']);
  });

  it('계약 수·잔고 비율은 금액이 아니라서 합계에 못 들어간다 — 건수로만 밝힌다', () => {
    const s = scheduledRunSummary([
      row({ status: 'entered', asset_class: 'kr_futures', entry_size_type: 'shares', entry_size_value: 3 }),
      row({ status: 'pending_entry', entry_size_type: 'percent_balance', entry_size_value: 20 }),
    ]);
    expect(s.investedKrw).toBe(0);
    expect(s.investedLines).toEqual([]);
    expect(s.nonMoneyCount).toBe(2);
    expect(s.nonMoneyNote).toContain('외 2건');
  });

  it('종료·취소된 전략의 투입금은 세지 않는다', () => {
    const s = scheduledRunSummary([
      row({ status: 'exited', asset_class: 'kr_stock', entry_size_value: 9_000_000 }),
      row({ status: 'cancelled', asset_class: 'kr_stock', entry_size_value: 9_000_000 }),
    ]);
    expect(s.investedKrw).toBe(0);
    expect(s.investedLines).toEqual([]);
  });

  it('금액이 없으면 0원이라고 말하지 않는다(화면은 —)', () => {
    const s = scheduledRunSummary([row({ status: 'pending_entry', entry_size_value: 0 })]);
    expect(s.investedLines).toEqual([]);
    expect(s.nonMoneyNote).toBeNull();
  });
});

describe('scheduledRunSummary — 일시정지 고지', () => {
  const paused = (from: string, extra = '', o: Record<string, unknown> = {}) =>
    row({ status: 'paused', note: `[paused_from=${from}]${extra}`, ...o });

  it('0건이면 아무 말도 하지 않는다', () => {
    expect(scheduledRunSummary([row({ status: 'entered' })]).paused.count).toBe(0);
  });

  it('일시정지는 세 칸에서 빠진다 — 그만큼을 사실대로 말한다', () => {
    const s = scheduledRunSummary([
      paused('entered', ' [instance_stop] 계좌 정지', { asset_class: 'kr_stock', entry_size_value: 2_000_000 }),
      paused('pending_entry', ' [instance_stop] 계좌 정지'),
    ]);
    expect(s.holding).toBe(0);           // 세 칸의 뜻은 그대로다
    expect(s.paused.count).toBe(2);
    expect(s.paused.heldCount).toBe(1);
    expect(s.paused.headline).toContain('일시정지 2개');
    expect(s.paused.heldLine).toContain('청산이 아니라서');
    expect(s.paused.heldAmountLine).toContain('200.0만원');
  });

  it('연속실패 자동정지 건수를 함께 밝힌다', () => {
    const s = scheduledRunSummary([
      paused('entered', ' [circuit_breaker] 주문 연속 실패', { exit_reason: 'circuit_breaker' }),
    ]);
    expect(s.paused.circuitCount).toBe(1);
    expect(s.paused.headline).toContain('연속실패 자동정지 1개 포함');
  });

  it('정지 전 상태를 모르면 보유로도 감시로도 세지 않는다', () => {
    const s = scheduledRunSummary([row({ status: 'paused', note: '사유만 있고 마커가 없다' })]);
    expect(s.paused.heldCount).toBe(0);
    expect(s.paused.unknownCount).toBe(1);
    expect(s.paused.unknownLine).toContain('알 수 없습니다');
    expect(s.paused.heldAmountLine).toBeNull();
  });

  it('보유 중이던 것이 계약 수면 금액에 넣지 않고 건수로 밝힌다', () => {
    const s = scheduledRunSummary([
      paused('entered', '', { entry_size_type: 'shares', entry_size_value: 3 }),
    ]);
    expect(s.paused.heldCount).toBe(1);
    expect(s.paused.heldAmountLine).toContain('계약 수·잔고 비율로 등록한 1건');
  });
});

// ── 분할매수 중에 멈춘 전략이 「알 수 없다」로 세지지 않는다 (2026-09-26) ──────
describe('분할매수·분할매도 중 멈춘 전략', () => {
  const split = row({
    status: 'paused',
    note: '[paused_from=entering] [instance_stop] 계좌 정지와 함께 자동 일시정지됨',
    entry_fill_qty: 2,
    entry_size_type: 'krw',
    entry_size_value: 300000,
    asset_class: 'kr_stock',
  });

  it('「보유 여부를 알 수 없습니다」가 사라지고 보유 줄이 선다', () => {
    const s = scheduledRunSummary([split]);
    expect(s.paused.heldCount).toBe(1);
    expect(s.paused.unknownCount).toBe(0);
    expect(s.paused.unknownLine).toBeNull();
    expect(s.paused.heldLine).toContain('포지션이 그대로 남아 있습니다');
  });

  it('그 전략의 등록 금액도 합계에 들어간다', () => {
    expect(scheduledRunSummary([split]).paused.heldAmountLine).toContain('30.0만원');
  });

  it('체결이 0 이면 보유로 세지 않는다', () => {
    const s = scheduledRunSummary([{ ...split, entry_fill_qty: 0 }]);
    expect(s.paused.heldCount).toBe(0);
    expect(s.paused.unknownCount).toBe(0);
  });

  it('체결 칸이 없는 옛 응답에서는 종전대로 「알 수 없습니다」다', () => {
    const { entry_fill_qty: _drop, ...noFill } = split;
    const s = scheduledRunSummary([noFill as any]);
    expect(s.paused.unknownCount).toBe(1);
    expect(s.paused.unknownLine).toContain('보유 여부를 알 수 없습니다');
  });
});

describe('scheduledRunSummary — 분할 진행중 고지', () => {
  it('분할이 없으면 줄을 하나도 내지 않는다', () => {
    const s = scheduledRunSummary([row({ status: 'pending_entry' }), row({ status: 'entered' })]);
    expect(s.splitLines).toEqual([]);
  });
  it('분할매수·분할매도를 갈라 세고 요약 세 칸에서 빠졌다고 적는다', () => {
    const s = scheduledRunSummary([
      row({ status: 'entering', entry_size_value: 500000 }),
      row({ status: 'entering', entry_size_value: 300000 }),
      row({ status: 'exiting', entry_size_value: 200000 }),
    ]);
    expect(s.splitLines[0]).toBe(
      '⏳ 분할 진행중 3개 (분할매수 중 2개 · 분할매도 중 1개) — 위 감시중·보유중 집계에 들어 있지 않습니다',
    );
    expect(s.splitLines[2]).toBe('분할 진행중 전략의 등록 금액 100.0만원 — 아직 전부 투입되지는 않았습니다');
  });
  it('세 칸의 뜻은 그대로다 — 분할분을 감시중·보유중·총 투입에 섞지 않는다', () => {
    const s = scheduledRunSummary([
      row({ status: 'entering', entry_size_value: 500000 }),
      row({ status: 'entered', entry_size_value: 100000 }),
    ]);
    expect(s.watching).toBe(0);
    expect(s.holding).toBe(1);
    expect(s.investedKrw).toBe(100000);
  });
  it('계약 수·잔고 비율은 금액이 아니라서 합계에 안 넣고 건수로 밝힌다', () => {
    const s = scheduledRunSummary([
      row({ status: 'entering', entry_size_value: 500000 }),
      row({ status: 'entering', entry_size_type: 'shares', entry_size_value: 3 }),
    ]);
    expect(s.splitLines[2]).toBe(
      '분할 진행중 전략의 등록 금액 50.0만원 — 아직 전부 투입되지는 않았습니다 (계약 수·잔고 비율로 등록한 1건은 금액이 아니라서 넣지 않았습니다)',
    );
  });
  it('PC 짝과 같은 글자를 쓴다(소스를 직접 읽어 대조한다)', () => {
    const pc = readFileSync(
      resolve(__dirname, '../../../alpha-desktop/src/lib/strategyRunPausedSummary.ts'),
      'utf-8',
    );
    expect(pc).toContain('⏳ 분할 진행중 ${total}개 (${kinds.join(\' · \')}) — 위 감시중·보유중 집계에 들어 있지 않습니다');
    expect(pc).toContain('이미 체결된 앞 조각만큼 포지션이 남아 있습니다 — 남은 조각은 다음 점검에서 이어집니다(휴장이면 개장 뒤).');
    expect(pc).toContain('분할 진행중 전략의 등록 금액 ${amounts.join(\' · \')} — 아직 전부 투입되지는 않았습니다');
  });
});

// ── 분할 진행분 배지(2026-09-27 · 조각 ᵈʳᵛ-ˢᵖˡⁱᵗᵗʳⁿ) ──────────────────────
// 「분할매수중」만 뜨고 몇 조각이 나갔는지 알 길이 없던 자리다. 서버
// (`scheduled_strategy._row`)가 `split_buy_done`·`split_sell_done` 을 싣기 시작했다.
describe('splitTrancheProgressText', () => {
  it('분할매수가 도는 중이면 「체결분/전체」를 적는다', () => {
    expect(splitTrancheProgressText('entering', 2, 3, 0, 1)).toBe('2/3');
  });

  it('분할매도가 도는 중이면 매도 쪽 수를 적는다 — 매수 칸을 섞지 않는다', () => {
    expect(splitTrancheProgressText('exiting', 3, 3, 1, 4)).toBe('1/4');
  });

  it('분할이 아닌 전략에는 아무것도 안 적는다 — 「1/1」은 뜻이 없다', () => {
    expect(splitTrancheProgressText('entering', 1, 1, 0, 1)).toBe('');
  });

  it('★서버가 진행분을 안 보낸 회(구버전)에는 한 글자도 안 적는다(§178)★', () => {
    expect(splitTrancheProgressText('entering', undefined, 3, undefined, 1)).toBe('');
    expect(splitTrancheProgressText('exiting', 0, 1, null, 3)).toBe('');
  });

  it('분할과 무관한 상태에는 안 붙는다', () => {
    for (const st of ['pending_entry', 'entered', 'paused', 'exited', 'expired', 'cancelled', '', undefined]) {
      expect(splitTrancheProgressText(st, 2, 3, 2, 3)).toBe('');
    }
  });

  it('★PC 사본과 같은 답을 낸다★ — 두 기기가 다른 수를 말하면 안 된다', () => {
    // 몸이 같은지는 게이트(`scripts/check_qty_text_parity.py` 「분할 진행분 배지」)가
    // 보고, 여기서는 PC 시험이 못 박은 답과 같은 답이 나오는지를 본다.
    const pc = readFileSync(
      resolve(__dirname, '../../../alpha-desktop/src/lib/strategyRunPausedSummary.test.ts'),
      'utf-8',
    );
    expect(pc).toContain("splitTrancheProgressText('entering', 2, 3, 0, 1)).toBe('2/3')");
    expect(pc).toContain("splitTrancheProgressText('exiting', 3, 3, 1, 4)).toBe('1/4')");
  });

  it('★폰 화면이 실제로 이 한 벌을 부른다★', () => {
    const screen = readFileSync(resolve(__dirname, '../../app/(tabs)/scheduled.tsx'), 'utf-8');
    expect(screen).toContain('splitTrancheProgressText(');
    expect(screen).toContain('s.split_buy_done');
  });
});

// ── 분할 조각이 도는 중인가(2026-09-27 · 조각 ᵈʳᵛ-ˢᵖˡⁱᵗʷʰᵉⁿ) ────────────────
// 폰은 점검 진단을 `isActive`(`pending_entry`·`entered`)에만 그려, 분할매수가 도는
// 전략은 엔진이 「휴장(연휴) — … 10/02(목) 09:00 부터 이어집니다」 를 실어 보내도
// 볼 자리가 0곳이었다. 이 판정이 그 문을 연다.
describe('splitTrancheRunning', () => {
  it('분할매수·분할매도가 도는 중이면 참이다', () => {
    expect(splitTrancheRunning('entering')).toBe(true);
    expect(splitTrancheRunning('exiting')).toBe(true);
  });

  it('나머지 상태에는 거짓이다 — 없는 문을 열지 않는다', () => {
    for (const st of ['pending_entry', 'entered', 'paused', 'exited', 'expired', 'cancelled', '', undefined, null]) {
      expect(splitTrancheRunning(st)).toBe(false);
    }
  });

  it('앞뒤 공백이 붙어 와도 같이 읽는다', () => {
    expect(splitTrancheRunning(' entering ')).toBe(true);
  });

  it('★PC 시험이 못 박은 답과 같다★ — 두 기기가 다른 문을 열면 안 된다', () => {
    const pc = readFileSync(
      resolve(__dirname, '../../../alpha-desktop/src/lib/strategyRunPausedSummary.test.ts'),
      'utf-8',
    );
    expect(pc).toContain("splitTrancheRunning('entering')).toBe(true)");
    expect(pc).toContain("splitTrancheRunning('exiting')).toBe(true)");
  });

});

// ── 엔진이 도는 동안은 늘 그린다(2026-09-27 · 조각 ᵈʳᵛ-ᶜʰᵏʷᵃᵗᶜʰ) ──────────────
// 폰은 종전에도 `isActive || splitTrancheRunning` 로 같은 넷을 열었다 — 바뀐 것은
// **PC** 다(감시중·보유중 사유를 그 화면만 숨겼다). 판정을 한 벌로 옮겨 못 박는다.
describe('checkNoteWhileWatching', () => {
  it('엔진이 아직 보고 있는 넷에는 참이다', () => {
    expect(checkNoteWhileWatching('pending_entry')).toBe(true);
    expect(checkNoteWhileWatching('entered')).toBe(true);
    expect(checkNoteWhileWatching('entering')).toBe(true);
    expect(checkNoteWhileWatching('exiting')).toBe(true);
  });

  it('끝난 전략에는 거짓이다 — 며칠 전 문장을 지금 상태처럼 적지 않는다(§178)', () => {
    for (const st of ['exited', 'expired', 'cancelled', 'failed', '', undefined, null]) {
      expect(checkNoteWhileWatching(st)).toBe(false);
    }
  });

  it('`paused` 는 이 판정이 맡지 않는다 — PC 일시정지 상자가 따로 그린다', () => {
    expect(checkNoteWhileWatching('paused')).toBe(false);
  });

  it('★PC 시험이 못 박은 답과 같다★ — 두 기기가 다른 문을 열면 안 된다', () => {
    const pc = readFileSync(
      resolve(__dirname, '../../../alpha-desktop/src/lib/strategyRunPausedSummary.test.ts'),
      'utf-8',
    );
    expect(pc).toContain("checkNoteWhileWatching('pending_entry')).toBe(true)");
    expect(pc).toContain("checkNoteWhileWatching('entered')).toBe(true)");
    expect(pc).toContain("checkNoteWhileWatching('paused')).toBe(false)");
  });

  it('★폰 화면이 실제로 이 판정으로 점검 진단을 연다★', () => {
    const screen = readFileSync(resolve(__dirname, '../../app/(tabs)/scheduled.tsx'), 'utf-8');
    expect(screen).toContain('checkNoteWhileWatching(s.status) && !!s.last_check_note');
  });

  it('★PC 화면도 같은 판정으로 연다★ — 한쪽만 숨기면 기기마다 답이 달라진다', () => {
    const pcScreen = readFileSync(
      resolve(__dirname, '../../../alpha-desktop/src/components/trading/StrategyRunList.tsx'),
      'utf-8',
    );
    expect(pcScreen).toContain('(isPaused || checkNoteWhileWatching(s.status))');
  });
});

describe('buyHaltedBadgeText — 매수정지(신규매수만 차단)', () => {
  it('엔진이 아직 보고 있는 넷에는 적는다', () => {
    for (const st of ['pending_entry', 'entered', 'entering', 'exiting']) {
      expect(buyHaltedBadgeText(st, true)).toBe('⏸ 매수정지');
    }
  });

  it('끝난 전략에는 한 글자도 안 적는다 — 이 칸은 청산 뒤에도 남는다(§178)', () => {
    for (const st of ['exited', 'expired', 'cancelled', 'failed', '', undefined, null]) {
      expect(buyHaltedBadgeText(st, true)).toBe('');
    }
  });

  it('★`paused` 에도 적는다 — 재개해도 그 칸은 안 지워진다(조각 ᵈʳᵛ-ʳᶜʸᶜ¹ ⓚ)★', () => {
    // `/pause`·`/resume` 도, 복귀 규칙 한 벌 `resume_strategy_row` 도 `buy_halted` 를
    // 건드리지 않는다 — `False` 로 되돌리는 곳은 `/resume-buy` 하나뿐이다.
    expect(buyHaltedBadgeText('paused', true)).toBe(BUY_HALTED_BADGE);
  });

  it('★그런데 풀이는 갈라 적는다 — 멈춘 카드에 「매도는 계속」은 거짓이다(§178)★', () => {
    expect(buyHaltedHintText('paused', true)).toBe(BUY_HALTED_PAUSED_HINT);
    expect(BUY_HALTED_PAUSED_HINT).not.toBe(BUY_HALTED_HINT);
    expect(BUY_HALTED_PAUSED_HINT).toContain('재개');
    expect(BUY_HALTED_PAUSED_HINT).not.toContain('매도(청산)는 계속됩니다');
    for (const st of ['pending_entry', 'entered', 'entering', 'exiting']) {
      expect(buyHaltedHintText(st, true)).toBe(BUY_HALTED_HINT);
    }
  });

  it('보이는 한 줄은 상태에 맞는 풀이에 배지 글자를 이은 것이다(새 어휘 0글자)', () => {
    expect(buyHaltedLineText('entered', true)).toBe(BUY_HALTED_LINE);
    expect(buyHaltedLineText('paused', true)).toBe(`⏸ ${BUY_HALTED_PAUSED_HINT}`);
    for (const st of ['exited', 'expired', 'cancelled', '']) {
      expect(buyHaltedLineText(st, true)).toBe('');
    }
    for (const v of [undefined, null, false, 1, 'true']) {
      expect(buyHaltedLineText('paused', v as unknown as boolean)).toBe('');
    }
  });

  it('서버가 그 칸을 안 실어 보낸 회에는 아무 말도 안 한다(§178)', () => {
    for (const v of [undefined, null, false]) {
      expect(buyHaltedBadgeText('entered', v as boolean | null | undefined)).toBe('');
    }
  });

  it('참 같은 값을 참으로 읽지 않는다 — `true` 만 참이다', () => {
    for (const v of [1, 'true', {}]) {
      expect(buyHaltedBadgeText('entered', v as unknown as boolean)).toBe('');
    }
  });

  it('점검 진단을 그리는 넷 + 되돌릴 수 있는 `paused` 다 — 판정이 두 벌이 아니다', () => {
    for (const st of ['pending_entry', 'entered', 'entering', 'exiting', 'paused', 'exited', '']) {
      const drawn = buyHaltedBadgeText(st, true) !== '';
      expect(drawn).toBe(checkNoteWhileWatching(st) || st === 'paused');
      expect(drawn).toBe(buyHaltedHintText(st, true) !== '');
      expect(drawn).toBe(buyHaltedLineText(st, true) !== '');
    }
  });

  it('보이는 한 줄은 PC 배지 + PC 툴팁을 그대로 이은 것이다(새 어휘 0글자)', () => {
    expect(BUY_HALTED_LINE).toBe(`⏸ ${BUY_HALTED_HINT}`);
    expect(BUY_HALTED_HINT).toBe('매수정지 — 신규매수만 차단, 매도(청산)는 계속됩니다');
  });

  it('★PC 소스가 쓰는 글자와 같다★ — 두 기기가 다른 말을 하면 안 된다', () => {
    const pc = readFileSync(
      resolve(__dirname, '../../../alpha-desktop/src/lib/strategyRunPausedSummary.ts'),
      'utf-8',
    );
    expect(pc).toContain("export const BUY_HALTED_BADGE = '⏸ 매수정지'");
    expect(pc).toContain(
      "export const BUY_HALTED_HINT = '매수정지 — 신규매수만 차단, 매도(청산)는 계속됩니다'",
    );
    // 멈춘 줄에 적는 갈래도 두 기기가 같은 글자여야 한다(조각 ᵈʳᵛ-ʳᶜʸᶜ¹ ⓚ).
    expect(pc).toContain(BUY_HALTED_PAUSED_HINT);
  });

  it('★폰 화면이 실제로 이 판정으로 그 줄을 세운다★', () => {
    const screen = readFileSync(resolve(__dirname, '../../app/(tabs)/scheduled.tsx'), 'utf-8');
    expect(screen).toContain('!!buyHaltedLineText(s.status, s.buy_halted)');
    expect(screen).toContain('{buyHaltedLineText(s.status, s.buy_halted)}');
    // 상수로 굳어 있으면 멈춘 카드에 「매도는 계속됩니다」가 붙는다(§178).
    expect(screen).not.toContain('{BUY_HALTED_LINE}');
  });

  it('★폰이 그 칸을 버리지 않는다★ — 타입에 없으면 화면이 읽을 수가 없다', () => {
    const client = readFileSync(resolve(__dirname, '../api/client.ts'), 'utf-8');
    expect(client).toContain('buy_halted?: boolean;');
  });

  it('★PC 화면도 같은 판정으로 배지를 연다★ — 끝난 전략에 다시 붙지 않는다', () => {
    const pcScreen = readFileSync(
      resolve(__dirname, '../../../alpha-desktop/src/components/trading/StrategyRunList.tsx'),
      'utf-8',
    );
    expect(pcScreen).toContain('!!buyHaltedBadgeText(s.status, s.buy_halted)');
    expect(pcScreen).toContain('title={buyHaltedHintText(s.status, s.buy_halted)}');
    // 종전의 부분 판정이 되살아나면 청산완료 줄에 「매수정지」가 다시 붙는다.
    // 머리말은 종전 조건을 «근거» 로 인용하므로, 살아 있는 JSX 여는 꼴만 본다.
    expect(pcScreen).not.toContain("{s.buy_halted && s.status !== 'paused' && (");
  });
});

describe('buyHaltToggleLabel — 폰에 「끄는 손잡이」를 세운다(ᵈʳᵛ-ᵇʰᵃˡᵗ²⑴)', () => {
  it('감시중·보유중·분할매수중이면 끌 손잡이를 낸다 — 켜져 있으면 「▶ 매수 재개」', () => {
    for (const st of ['pending_entry', 'entered', 'entering']) {
      expect(buyHaltToggleLabel(st, false)).toBe(BUY_HALTED_BADGE);
      expect(buyHaltToggleLabel(st, undefined)).toBe(BUY_HALTED_BADGE);
      expect(buyHaltToggleLabel(st, true)).toBe(BUY_RESUME_BUTTON_LABEL);
    }
  });

  it('종료된 전략에는 손잡이가 0픽셀이다', () => {
    for (const st of ['exited', 'expired', 'cancelled', '', 'nonsense']) {
      expect(buyHaltToggleLabel(st, true)).toBe('');
      expect(buyHaltToggleLabel(st, false)).toBe('');
    }
    expect(buyHaltToggleLabel(null, true)).toBe('');
    expect(buyHaltToggleLabel(undefined, false)).toBe('');
  });

  // ★멈춰 둔 전략에서도 «끄는 쪽» 은 낸다★ (2026-09-28 · 조각 ᵈʳᵛ-ʳᶜʸᶜ¹ ⓛ)
  // 직전 조각(ⓚ)이 이 카드에 「⏸ 매수정지 — … 재개하면 … 신규매수는 계속 막혀
  // 있습니다」 한 줄을 세웠는데 끄는 버튼이 0곳이었다.
  it('일시정지 + 매수정지 → 「🔓 매수정지 해제」를 낸다 (종전에는 0픽셀이었다)', () => {
    expect(buyHaltToggleLabel('paused', true)).toBe(BUY_RESUME_PAUSED_LABEL);
    // 「재개」라는 말을 안 쓴다 — 같은 카드의 [전략 재개] 와 뜻이 갈리면 안 된다.
    expect(BUY_RESUME_PAUSED_LABEL).not.toBe(BUY_RESUME_BUTTON_LABEL);
  });

  it('★거는 쪽은 일부러 안 낸다 — 멈춘 전략에는 지금 막을 것이 0개다(§178)★', () => {
    expect(buyHaltToggleLabel('paused', false)).toBe('');
    expect(buyHaltToggleLabel('paused', undefined)).toBe('');
  });

  it('★푼 뒤 「매수 재개됨」이라고 안 적는다 — 한 주도 안 사는 전략이다(§178)★', () => {
    expect(buyResumeDoneText('paused')).toBe(BUY_RESUME_PAUSED_DONE_TEXT);
    for (const st of ['pending_entry', 'entered', 'entering', '', null, undefined]) {
      expect(buyResumeDoneText(st)).toBe(BUY_RESUME_DONE_TEXT);
    }
  });

  it('★폰 화면이 멈춘 전략의 상태를 실제로 넘긴다★ — 안 넘기면 알림이 거짓말을 한다', () => {
    const screen = readFileSync(
      resolve(__dirname, '../../app/(tabs)/scheduled.tsx'),
      'utf-8',
    );
    expect(screen).toContain('buyResumeDoneText(s.status)');
    expect(screen).not.toContain('Alert.alert(BUY_RESUME_DONE_TEXT');
  });

  it('★분할매수중(`entering`)에도 손잡이가 선다 — 종전에는 두 기기 다 0곳이었다(ᵈʳᵛ-ᵇʰᵃˡᵗ²⑸)★', () => {
    // 엔진은 그 상태에서 이 칸을 실제로 보고 남은 조각을 보류한다
    // (`scheduled_strategy_engine:4474`). 그런데 그 줄을 읽은 고객이 끌 버튼이 없었다.
    expect(buyHaltToggleLabel('entering', true)).toBe(BUY_RESUME_BUTTON_LABEL);
    expect(buyHaltToggleLabel('entering', false)).toBe(BUY_HALTED_BADGE);
  });

  it('★청산중(`exiting`)에는 일부러 안 낸다 — 배지는 뜨지만 눌러도 막히는 것이 0개다(§178)★', () => {
    // 손잡이의 문(셋)은 배지의 문(넷)보다 여전히 하나 좁다. `exiting` 갈래에는
    // 엔진이 `buy_halted` 를 보는 자리가 0곳이고 상태가 되돌아오지도 않는다
    // (`exiting` → `exited`). 버튼을 내면 «막았다고 말하지만 막지 않는» 거짓이 된다.
    expect(buyHaltedBadgeText('exiting', true)).toBe(BUY_HALTED_BADGE);
    expect(buyHaltToggleLabel('exiting', true)).toBe('');
    expect(buyHaltToggleLabel('exiting', false)).toBe('');
  });

  it('★글자를 새로 짓지 않았다★ — 버튼·알림 문구가 PC 원문 그대로다', () => {
    expect(BUY_RESUME_BUTTON_LABEL).toBe('▶ 매수 재개');
    expect(BUY_HALT_DONE_TEXT).toBe('매수정지됨 (매도는 계속)');
    expect(BUY_RESUME_DONE_TEXT).toBe('매수 재개됨');
  });

  it('★폰이 그 라우트를 실제로 부른다★ — 종전에는 부르는 자리가 0곳이었다', () => {
    const client = readFileSync(resolve(__dirname, '../api/client.ts'), 'utf-8');
    expect(client).toContain('/halt-buy');
    expect(client).toContain('/resume-buy');
    expect(client).toContain('haltBuyScheduled(id: number)');
    expect(client).toContain('resumeBuyScheduled(id: number)');
  });

  it('★폰 화면이 그 판정으로 손잡이를 세우고, 누른 뒤 목록을 다시 읽는다★', () => {
    const screen = readFileSync(resolve(__dirname, '../../app/(tabs)/scheduled.tsx'), 'utf-8');
    expect(screen).toContain('buyHaltToggleLabel(s.status, s.buy_halted)');
    expect(screen).toContain('api.haltBuyScheduled(s.id)');
    expect(screen).toContain('api.resumeBuyScheduled(s.id)');
    // 목록을 다시 읽지 않으면 카드가 방금 누른 것을 반영하지 못한다(PC 와 같은 꼴).
    const fn = screen.slice(screen.indexOf('const onToggleBuyHalt'));
    const body = fn.slice(0, fn.indexOf('const doResume'));
    expect(body).toContain('await load()');
    // 실패를 성공처럼 보이게 하지 않는다 — 서버 사유를 그대로 띄운다(§178).
    expect(body).toContain('apiErrorText(e');
  });

  it('★PC 화면도 같은 한 벌로 문·글자를 낸다★ — 갈라지면 두 기기가 다른 버튼을 낸다', () => {
    const pcScreen = readFileSync(
      resolve(__dirname, '../../../alpha-desktop/src/components/trading/StrategyRunList.tsx'),
      'utf-8',
    );
    expect(pcScreen).toContain('!!buyHaltToggleLabel(s.status, s.buy_halted)');
    expect(pcScreen).toContain('toastSuccess(BUY_HALT_DONE_TEXT)');
    // ★2026-09-28(조각 ᵈʳᵛ-ʳᶜʸᶜ¹ ⓛ)부터 «푼 뒤 알리는 글자» 도 한 벌이 고른다★
    //   멈춰 둔 전략에는 「매수 재개됨」이 거짓이라(한 주도 안 산다 · §178) 상수를
    //   그대로 띄우지 않고 `buyResumeDoneText(status)` 를 부른다 — 폰도 같다.
    expect(pcScreen).toContain('toastSuccess(buyResumeDoneText(status))');
    // 종전의 손으로 적은 문·글자가 되살아나면 폰과 갈라진다.
    expect(pcScreen).not.toContain("toastSuccess('매수정지됨 (매도는 계속)')");
    expect(pcScreen).not.toContain("s.buy_halted ? '▶ 매수 재개' : '⏸ 매수정지'");
  });

  it('★PC 소스도 같은 글자·같은 몸을 들고 있다★', () => {
    const pc = readFileSync(
      resolve(__dirname, '../../../alpha-desktop/src/lib/strategyRunPausedSummary.ts'),
      'utf-8',
    );
    expect(pc).toContain("export const BUY_RESUME_BUTTON_LABEL = '▶ 매수 재개'");
    expect(pc).toContain("export const BUY_HALT_DONE_TEXT = '매수정지됨 (매도는 계속)'");
    expect(pc).toContain("export const BUY_RESUME_DONE_TEXT = '매수 재개됨'");
    expect(pc).toContain('export function buyHaltToggleLabel(');
  });
});
