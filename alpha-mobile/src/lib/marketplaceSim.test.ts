// 폰 마켓 템플릿 미리보기 회귀 — ★다른 전략의 성과를 그 템플릿의 성과로 보여주지 않는다★
//
// 데스크톱 사본(`alpha-desktop/src/lib/scheduledEntry.test.ts`)과 같은 경우를 본다.
// 파일 대조(`scripts/check_qty_text_parity.py`)는 두 소스가 갈라지지 않았는지를
// 보고, 이 테스트는 **폰 쪽 사본이 실제로 도는지**를 본다.
import { describe, expect, it } from 'vitest';
import { buildTemplateSimRequest, templateCutRows, templateSimApproxNotes, templateSimHoldLinePct } from './marketplace';

// 완전한 템플릿: 지원 진입 + 익절·손절 있음 + 무시되는 설정 없음
const full = {
  symbol: '005930',
  entry_condition_type: 'price_below',
  entry_value: 70000,
  take_profit_pct: 3,
  stop_loss_pct: 2,
  asset_class: 'stock',
};

describe('templateSimHoldLinePct — 미리보기에 실어 보낼 보유선', () => {
  it('등록 범위(0.1~90) 안의 보유선은 그대로 실린다', () => {
    expect(templateSimHoldLinePct({ hold_line_pct: 5 })).toBe(5);
    expect(templateSimHoldLinePct({ hold_line_pct: 0.1 })).toBe(0.1);
    expect(templateSimHoldLinePct({ hold_line_pct: 90 })).toBe(90);
    expect(templateSimHoldLinePct({ hold_line_pct: -5 })).toBe(5);   // 부호는 엔진과 같이 abs
  });

  it('★등록할 수 없는 보유선은 실어 보내지 않는다★ 미리보기가 통째로 안 열린다', () => {
    // 엔진 `_hold_line_pct` 는 0.1~90 밖이면 BacktestError 를 던진다.
    expect(templateSimHoldLinePct({ hold_line_pct: 0.05 })).toBe(0);
    expect(templateSimHoldLinePct({ hold_line_pct: 95 })).toBe(0);
  });

  it('없는 보유선을 만들지 않는다', () => {
    expect(templateSimHoldLinePct({ hold_line_pct: 0 })).toBe(0);
    expect(templateSimHoldLinePct({ hold_line_pct: null })).toBe(0);
    expect(templateSimHoldLinePct({})).toBe(0);
    expect(templateSimHoldLinePct(null)).toBe(0);
    expect(templateSimHoldLinePct(undefined)).toBe(0);
  });
});

describe('buildTemplateSimRequest — 보유선이 요청에 실린다', () => {
  const req = (payload: Record<string, unknown>) =>
    buildTemplateSimRequest({ templateType: 'strategy', assetClass: 'stock', payload, symbol: '005930' });

  it('★보유선 -5% 템플릿을 손절 -1.5% 로 돌리지 않는다★', () => {
    // 전에는 이 값이 요청에 없어서 엔진이 손절선으로 끊었다 — 승률·수익률·MDD 가
    // 고객이 복제할 전략의 것이 아니라 다른 전략의 숫자였다.
    const r = req({ ...full, hold_line_pct: 5 });
    expect(r?.rule.hold_line_pct).toBe(5);
  });

  it('보유선이 없는 템플릿의 요청은 한 글자도 안 바뀐다', () => {
    const r = req(full);
    expect(r?.rule.hold_line_pct).toBeUndefined();
    expect('hold_line_pct' in (r?.rule ?? {})).toBe(false);
    expect(r?.rule.stop_loss_pct).toBe(2);
  });

  it('범위 밖 보유선은 안 실린다 — 그래야 미리보기가 열린다', () => {
    expect(req({ ...full, hold_line_pct: 95 })?.rule.hold_line_pct).toBeUndefined();
    expect(req({ ...full, hold_line_pct: 0 })?.rule.hold_line_pct).toBeUndefined();
  });

  it('★손절선 값을 지우지 않는다★ 엔진이 배타로 고르고 값은 그대로 간다', () => {
    const r = req({ ...full, hold_line_pct: 5 });
    expect(r?.rule.stop_loss_pct).toBe(2);
    expect(r?.rule.target_profit_pct).toBe(3);
  });
});

describe('templateSimApproxNotes — 실려 간 보유선을 무시했다고 말하지 않는다', () => {
  it('★실려 가는 보유선은 무시 목록에서 빠진다★ 엔진이 그 선으로 끊기 때문이다', () => {
    expect(templateSimApproxNotes({ ...full, hold_line_pct: 5 })).toEqual([]);
    const notes = templateSimApproxNotes({ ...full, hold_line_pct: 5, half_sell_pct: 2 });
    expect(notes.length).toBe(1);
    expect(notes[0]).toContain('절반매도');
    expect(notes[0]).not.toContain('보유선');
  });

  it('범위 밖 보유선은 여전히 계산에 안 들어갔다고 말한다(§178)', () => {
    const notes = templateSimApproxNotes({ ...full, hold_line_pct: 95 });
    expect(notes.length).toBe(1);
    expect(notes[0]).toContain('보유선');
  });

  it('★보유선이 도는 템플릿에는 손절선 기본값을 말하지 않는다★ 손절선이 안 쓰인다', () => {
    expect(templateSimApproxNotes({ ...full, stop_loss_pct: 0, hold_line_pct: 5 })).toEqual([]);
    const noHold = templateSimApproxNotes({ ...full, stop_loss_pct: 0 });
    expect(noHold.length).toBe(1);
    expect(noHold[0]).toContain('-1.5%');
    // 목표선은 보유선과 무관하다 — 비면 여전히 말한다
    const noTp = templateSimApproxNotes({ ...full, take_profit_pct: 0, hold_line_pct: 5 });
    expect(noTp.length).toBe(1);
    expect(noTp[0]).toContain('+2%');
  });

  it('★목표선이 음수인 템플릿은 미리보기가 부호를 떼고 돌렸다고 말한다★', () => {
    // 전에는 말없이 `Math.abs` 로 +2% 를 돌려 놓고 아무 말도 안 했다 — 고객은
    // 평단 아래(-2%)로 저장된 템플릿의 승률·수익률을 '이 템플릿의 성과' 로 읽었다.
    const notes = templateSimApproxNotes({ ...full, take_profit_pct: -2 });
    expect(notes.length).toBe(1);
    expect(notes[0]).toContain('-2%');
    expect(notes[0]).toContain('+2%');
    expect(notes[0]).toContain('진입 직후');
    expect(templateSimApproxNotes({ ...full, take_profit_pct: '-2' as unknown as number })).toEqual(notes);
  });

  it('★손절선이 음수여도 아무 말도 붙이지 않는다★ 실엔진이 `-abs()` 로 평가한다', () => {
    expect(templateSimApproxNotes({ ...full, stop_loss_pct: -2 })).toEqual([]);
  });

  it('★자동보유선 템플릿은 목표선 한 방 청산으로 돌았다고 말한다★', () => {
    // 근거: 미리보기 백엔드(`services/backtest/engine.py`)가 읽는 것은 익절·손절·보유선·DCA
    // 넷뿐이고 `auto_hold` 는 0건이다. 실엔진은 이 전략에서 그 목표선을 평가조차 안 한다
    // (`scheduled_strategy_engine.py:3002~3030` 이 매 폴링 `return`). 숫자는 안 고치고 사실만 붙인다.
    const notes = templateSimApproxNotes({ ...full, auto_hold_enabled: true });
    expect(notes.length).toBe(1);
    expect(notes[0]).toContain('자동보유선');
    expect(notes[0]).toContain('+3%'); // 저장된 목표선 그대로 — 지어낸 숫자가 아니다
    expect(notes[0]).toContain('손절만 병행');
  });

  it('★목표선이 비면 미리보기가 실제로 보낸 기본값 +2% 를 말한다★', () => {
    // 요청은 `Math.abs(take_profit_pct) || 2` 로 나간다 — 문구가 저장값을 말하면 거짓이 된다.
    const notes = templateSimApproxNotes({ ...full, take_profit_pct: 0, auto_hold_enabled: true });
    expect(notes.some((n) => n.includes('자동보유선') && n.includes('+2%'))).toBe(true);
  });

  it('★자동보유선을 안 쓴 템플릿·구버전 템플릿은 한 글자도 안 바뀐다★', () => {
    // 2026-09-03 이전에 공유된 템플릿에는 이 칸이 없다(`undefined`) — 모르면 말하지 않는다(§178).
    expect(templateSimApproxNotes(full)).toEqual([]);
    expect(templateSimApproxNotes({ ...full, auto_hold_enabled: false })).toEqual([]);
  });

  it('보유선을 안 쓴 템플릿(대부분)의 문구는 한 글자도 안 바뀐다', () => {
    expect(templateSimApproxNotes(full)).toEqual([]);
    expect(templateSimApproxNotes({ ...full, trailing_arm_pct: 3, trailing_distance_pct: 1 })[0]).toContain('트레일링');
  });
});

describe('templateCutRows — 마켓 상세가 엔진이 끊는 선을 말한다', () => {
  it('보유선이 돌면 손절선 행은 안 쓰인다고 적고, 보유선 행이 끊는 선이라고 적는다', () => {
    const rows = templateCutRows({ stop_loss_pct: 2, hold_line_pct: 5 });
    expect(rows).toEqual([
      { label: '손절선', value: '-2% (보유선이 있어 이 선은 쓰이지 않습니다)' },
      { label: '보유선', value: '-5% (손절선 대신 이 선에서 끊습니다)' },
    ]);
  });

  it('보유선을 안 쓴 템플릿(대부분)은 한 글자도 안 바뀐다', () => {
    expect(templateCutRows({ stop_loss_pct: 2 })).toEqual([{ label: '손절선', value: '-2%' }]);
    expect(templateCutRows({})).toEqual([]);
  })

  it('0·음수로 저장된 보유선은 엔진이 손절선으로 되돌아간다 — 그 말을 한다', () => {
    // 엔진 판정은 `hold_line and hold_line > 0` 이다(`scheduled_strategy_engine.py:542`).
    for (const h of [0, -5]) {
      const rows = templateCutRows({ stop_loss_pct: 2, hold_line_pct: h });
      expect(rows[0]).toEqual({ label: '손절선', value: '-2%' });
      expect(rows[1].value).toContain('엔진이 이 선을 쓰지 않습니다');
    }
  });

  it('저장된 숫자를 손대지 않는다 — 부호만 엔진과 같이 abs 로 찍는다', () => {
    expect(templateCutRows({ stop_loss_pct: -1.5 })[0].value).toBe('-1.5%');
    expect(templateCutRows({ hold_line_pct: 7.5 })[0].value).toBe('-7.5% (손절선 대신 이 선에서 끊습니다)');
  })

  it('손절선이 없는 템플릿에서도 보유선 행은 끊는 선이라고 말한다', () => {
    expect(templateCutRows({ hold_line_pct: 5 })).toEqual([
      { label: '보유선', value: '-5% (손절선 대신 이 선에서 끊습니다)' },
    ]);
  });
})

describe('templateSimApproxNotes — 분할 매수/매도(TWAP)를 미리보기가 모른다는 사실', () => {
  it('분할매수를 켠 템플릿은 조각 수·간격과 ⟪한 가격에 전량 체결⟫ 을 말한다', () => {
    // 같은 창의 설정 표는 「분할매수 3회 · 30초 간격」 을 이미 찍고 있었는데 미리보기 고지에는
    // 「분할」 이 0글자였다 — 고객은 한 번에 사고 한 번에 판 성적을 그 템플릿의 성적으로 읽었다.
    const notes = templateSimApproxNotes({ ...full, split_buy_count: 3, split_buy_interval_sec: 30 });
    expect(notes.length).toBe(1);
    expect(notes[0]).toContain('분할매수 3회(30초 간격)');
    expect(notes[0]).toContain('한 가격에 한 번에 전량 체결');
    expect(notes[0]).toContain('마지막 조각이 들어가기 전까지는 익절·손절을 평가하지 않습니다');
    expect(notes[0]).not.toContain('분할매도');
  });

  it('분할매도만 켠 템플릿에는 ⟪마지막 조각⟫ 문장을 붙이지 않는다', () => {
    // 그 문장은 **매수 분할** 의 사실이다 — 매도만 나누는 템플릿에 붙이면 없는 어긋남을 만든다(§178).
    const notes = templateSimApproxNotes({ ...full, split_sell_count: 2, split_sell_interval_sec: 30 });
    expect(notes.length).toBe(1);
    expect(notes[0]).toContain('분할매도 2회(30초 간격)');
    expect(notes[0]).not.toContain('분할매수');
    expect(notes[0]).not.toContain('마지막 조각');
  });

  it('둘 다 켜면 한 줄에 나란히 적는다', () => {
    const notes = templateSimApproxNotes({
      ...full,
      split_buy_count: 3, split_buy_interval_sec: 30,
      split_sell_count: 2, split_sell_interval_sec: 60,
    });
    expect(notes.length).toBe(1);
    expect(notes[0]).toContain('분할매수 3회(30초 간격) · 분할매도 2회(60초 간격)');
  });

  it('★간격이 없는 템플릿에 「0초 간격」 이라고 쓰지 않는다★', () => {
    // 설정 표는 칸을 채워야 해서 `?? 0` 을 쓰지만, 모르는 값을 단정하면 §178 위반이다.
    const notes = templateSimApproxNotes({ ...full, split_buy_count: 3 });
    expect(notes[0]).toContain('**분할매수 3회**');
    expect(notes[0]).not.toContain('초 간격');
    expect(templateSimApproxNotes({ ...full, split_buy_count: 3, split_buy_interval_sec: 0 })[0]).not.toContain('초 간격');
  });

  it('★분할을 안 쓴 템플릿·구버전 템플릿은 한 글자도 안 바뀐다★', () => {
    // 2026-09 이전에 공유된 템플릿에는 이 네 칸이 없다(`undefined`) — 켜지지 않은 것을 켜졌다고 하지 않는다.
    expect(templateSimApproxNotes(full)).toEqual([]);
    expect(templateSimApproxNotes({ ...full, split_buy_count: 1, split_sell_count: 1 })).toEqual([]);
    expect(templateSimApproxNotes({ ...full, split_buy_count: 0, split_sell_count: 0 })).toEqual([]);
  });

  it('조건식 템플릿은 분할 칸이 있어도 조건식 문구 한 줄만 돌려준다', () => {
    const notes = templateSimApproxNotes({ ...full, split_buy_count: 3 }, 'condition');
    expect(notes.length).toBe(1);
    expect(notes[0]).not.toContain('분할');
  });

  // ── 종가매수·종가 청산 — 미리보기가 '조건에 닿은 날' 사고팔았다는 사실 ──────
  it('종가 청산을 켠 템플릿은 미리보기가 조건에 닿은 날 팔았다는 것을 말한다', () => {
    // 같은 창의 표는 「종가매도 사용 (15:20 이후 시장가 청산)」 을 이미 찍고 있었는데
    // 미리보기 고지에는 「종가」 가 0글자였다 — 마감에 터는 데이트레이딩 템플릿을
    // ⟪며칠이고 들고 있은⟫ 성적으로 읽었다.
    const notes = templateSimApproxNotes({ ...full, sell_at_close: true, close_time_kst: '15:20' });
    expect(notes.length).toBe(1);
    expect(notes[0]).toContain('종가매도');
    expect(notes[0]).toContain('조건에 닿은 날의 가격으로 사고팔았다');
    expect(notes[0]).toContain('이 템플릿의 성과가 아닙니다');
    expect(notes[0]).not.toContain('종가매수');
  });

  it('종가매수를 켠 템플릿도 같은 사실을 말한다', () => {
    // 실엔진은 진입 조건을 보지 않고 마감~+15분 창에서 시장가로 산다.
    const notes = templateSimApproxNotes({ ...full, buy_at_close: true, close_time_kst: '15:20' });
    expect(notes.length).toBe(1);
    expect(notes[0]).toContain('종가매수');
    expect(notes[0]).not.toContain('종가매도');
  });

  it('★시각은 적지 않는다★ 몇 시에 도는가는 바로 위 행이 이미 말한다', () => {
    const notes = templateSimApproxNotes({ ...full, sell_at_close: true, close_time_kst: '20:00' });
    expect(notes[0]).not.toContain('20:00');
  });

  it('★꺼짐·구버전 템플릿은 한 글자도 안 바뀐다★', () => {
    // 2026-09-26 이전에 공유된 템플릿에는 이 칸이 없다(`undefined`) — 켜지지 않은 것을
    // 켜졌다고 하지 않는다(§178).
    expect(templateSimApproxNotes(full)).toEqual([]);
    expect(templateSimApproxNotes({ ...full, sell_at_close: false, buy_at_close: false })).toEqual([]);
    // 와이어로는 `null` 도 온다(JSON) — 타입이 `boolean` 이라 캐스트해서 그 회를 센다.
    const nul = null as unknown as boolean;
    expect(templateSimApproxNotes({ ...full, sell_at_close: nul, buy_at_close: nul })).toEqual([]);
  });

  it('★국내주식이 아닌 템플릿에는 없는 어긋남을 만들지 않는다★', () => {
    // 엔진의 두 문에 `asset_class == "stock"` 이 있어 코인·미국주식 템플릿에서는
    // 이 값이 무시된다 — 그 회에는 미리보기와 실엔진이 어긋나지 않는다.
    expect(templateSimApproxNotes({ ...full, asset_class: 'coin', sell_at_close: true, close_time_kst: '15:20' })).toEqual([]);
    expect(templateSimApproxNotes({ ...full, asset_class: 'us_stock', buy_at_close: true, close_time_kst: '15:20' })).toEqual([]);
  });

  it('게시본에 자산군이 없으면 침묵한다 — 도는지 모르는 채 다르다고 적지 않는다', () => {
    expect(templateSimApproxNotes({ ...full, asset_class: undefined, sell_at_close: true, close_time_kst: '15:20' })).toEqual([]);
  });

  it('조건식 템플릿은 종가 칸이 있어도 조건식 문구 한 줄만 돌려준다', () => {
    const notes = templateSimApproxNotes({ ...full, sell_at_close: true, close_time_kst: '15:20' }, 'condition');
    expect(notes.length).toBe(1);
    expect(notes[0]).not.toContain('종가매도');
  });

  it('종가 줄은 다른 근사와 함께 걸려도 서로를 지우지 않는다', () => {
    const notes = templateSimApproxNotes({ ...full, sell_at_close: true, close_time_kst: '15:20', half_sell_pct: 2, recursive: false });
    expect(notes.length).toBe(3);
    expect(notes.some((n) => n.includes('종가매도'))).toBe(true);
    expect(notes.some((n) => n.includes('절반매도'))).toBe(true);
    expect(notes.some((n) => n.includes('거래수'))).toBe(true);
  });

  it('다른 근사와 함께 걸려도 서로를 지우지 않는다', () => {
    const notes = templateSimApproxNotes({ ...full, split_buy_count: 3, half_sell_pct: 2, recursive: false });
    expect(notes.length).toBe(3);
    expect(notes.some((n) => n.includes('분할매수 3회'))).toBe(true);
    expect(notes.some((n) => n.includes('절반매도'))).toBe(true);
    expect(notes.some((n) => n.includes('거래수'))).toBe(true);
  });

  // ── 최대 반복 횟수 — 미리보기는 ⟪횟수 제한 없이⟫ 다시 진입한 성적이다 ──────
  it('★반복 한도를 걸어 공유한 템플릿은 몇 바퀴에서 끝나는지와 어긋남을 말한다★', () => {
    // 종전에는 상세가 「반복매매 사용」 한 줄만 적어 ⟪3바퀴에서 끝나는 전략⟫ 과
    // ⟪무제한으로 도는 전략⟫ 이 한 글자도 다르지 않았고, 미리보기 고지에도
    // 「최대 반복 횟수」 가 0글자였다.
    const notes = templateSimApproxNotes({ ...full, recursive: true, recursive_max_cycles: 3 });
    expect(notes.length).toBe(1);
    expect(notes[0]).toContain('최대 반복 횟수 3회');
    expect(notes[0]).toContain('횟수 제한 없이');
    expect(notes[0]).toContain('3번째 청산에서 끝납니다');
  });

  it('★1회도 말한다 — 거기서 가장 크게 어긋난다★', () => {
    // 실엔진은 `1 >= 1` 로 첫 청산에서 끝내는데 미리보기는 구간 내내 재진입한다.
    const notes = templateSimApproxNotes({ ...full, recursive: true, recursive_max_cycles: 1 });
    expect(notes.length).toBe(1);
    expect(notes[0]).toContain('최대 반복 횟수 1회');
    expect(notes[0]).toContain('1번째 청산에서 끝납니다');
  });

  it('★0(만료까지 무제한)·없는 칸·숫자 아닌 값은 침묵한다★', () => {
    // 0 은 「반복 0회」 가 아니라 ⟪만료까지 무제한⟫ 이다 — 두 쪽이 같은 규칙이다(§178).
    expect(templateSimApproxNotes({ ...full, recursive: true, recursive_max_cycles: 0 })).toEqual([]);
    expect(templateSimApproxNotes({ ...full, recursive: true, recursive_max_cycles: null })).toEqual([]);
    expect(templateSimApproxNotes({ ...full, recursive: true })).toEqual([]);
    const nan = 'x' as unknown as number;
    expect(templateSimApproxNotes({ ...full, recursive: true, recursive_max_cycles: nan })).toEqual([]);
  });

  it('★반복매매가 ⟪사용⟫ 이 아닌 회는 한도를 말하지 않는다★', () => {
    // `false` 는 위 갈래가 이미 말하고, 옛 게시본의 `undefined` 는 도는지 모른다.
    const off = templateSimApproxNotes({ ...full, recursive: false, recursive_max_cycles: 3 });
    expect(off.length).toBe(1);
    expect(off[0]).not.toContain('최대 반복 횟수');
    expect(templateSimApproxNotes({ ...full, recursive_max_cycles: 3 })).toEqual([]);
  });

  it('조건식 템플릿은 반복 한도가 있어도 조건식 문구 한 줄만 돌려준다', () => {
    const notes = templateSimApproxNotes({ ...full, recursive: true, recursive_max_cycles: 3 }, 'condition');
    expect(notes.length).toBe(1);
    expect(notes[0]).not.toContain('최대 반복 횟수');
  });

  it('반복 한도 줄은 다른 근사와 함께 걸려도 서로를 지우지 않는다', () => {
    const notes = templateSimApproxNotes({
      ...full, recursive: true, recursive_max_cycles: 3, split_buy_count: 3, half_sell_pct: 2,
    });
    expect(notes.length).toBe(3);
    expect(notes.some((n) => n.includes('최대 반복 횟수 3회'))).toBe(true);
    expect(notes.some((n) => n.includes('분할매수 3회'))).toBe(true);
    expect(notes.some((n) => n.includes('절반매도'))).toBe(true);
  });
});
