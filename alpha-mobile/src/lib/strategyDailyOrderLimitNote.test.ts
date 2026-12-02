/**
 * ★폰 「전략 등록」이 ⟪일일 매수 한도⟫ 를 등록 전에 말한다 (조각 `ᵈˡʸˡⁱᵐᶜᵘᵐ` ㊁′)★
 *
 * 엔진은 종목당 한도를 통과한 주문을 **한 번 더** 센다
 * (`scheduled_strategy_engine._limit_blocks_buy` :: `used + amount > limits["daily"]`).
 * PC 네 화면은 2026-10-09 에 그 줄을 세웠는데(`7565956d6`·`c952b85cb`) 폰은
 * `grep daily` ★0건★ 이었다 — 엔진은 등록한 기기를 안 보므로 폰으로 등록한 체험판
 * 고객은 1·2차만 체결되고 3차가 조용히 안 나가는 것을 ★막힌 뒤★ 카드의 점검 한
 * 줄에서야 알았다.
 *
 * ★무엇을 재는가★ ⑴ 판정·문장(순수) ⑵ 폼이 그 한 벌을 실제로 쓰는가(배선) ·
 * ⑶ 문장이 PC 와 갈리지 않는가(사본).
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  DAILY_ORDER_LIMIT_BLOCK_REASON,
  strategyDailyOrderLimitNote,
  strategyOrderLimitNote,
} from './strategyOrderLimitNote';

/** 운영 체험판 한도(`order_validator.DEFAULT_LIMITS`) — 종목당 50만 · 일일 100만. */
const TRIAL_PER_STOCK = 500_000;
const TRIAL_DAILY = 1_000_000;

/**
 * ★종목당을 한 번도 안 넘으면서 누계로는 넘는 그 꼴★
 * 1회 투입 40만 · 배수 1 · 3차수 → 차수별 40만(종목당 50만 안) · 누계 120만(> 100만).
 */
const base = {
  perTierAmount: 400_000,
  dcaEnabled: true,
  tiers: 3,
  multiplier: 1,
  dropPct: 5,
  entrySizeType: 'krw',
  perStockLimit: TRIAL_PER_STOCK,
  dailyLimit: TRIAL_DAILY,
  isMock: false,
} as const;

describe('strategyDailyOrderLimitNote — 엔진이 누계로 막는 그 수를 등록 전에 적는다', () => {
  it('종목당은 0회 넘는데 누계로 넘는 회를 잡는다 — 종목당 줄은 침묵한다', () => {
    expect(strategyOrderLimitNote(base)).toBeNull();
    const note = strategyDailyOrderLimitNote(base);
    expect(note).toContain('3차(400,000원)');
    expect(note).toContain('매수 누계가 1,200,000원');
    expect(note).toContain('일일 매수 한도(1,000,000원)');
    expect(note).toContain(DAILY_ORDER_LIMIT_BLOCK_REASON);
  });

  it('누계가 한도와 딱 같으면 넘은 것이 아니다 — 엔진과 같은 `>` 다', () => {
    // 1회 투입 25만 × 4차 = 100만 (딱 한도)
    const exact = { ...base, perTierAmount: 250_000, tiers: 4 };
    expect(strategyDailyOrderLimitNote(exact)).toBeNull();
    expect(strategyDailyOrderLimitNote({ ...exact, perTierAmount: 250_001 })).not.toBeNull();
  });

  it('차수가 한도 안이면 0픽셀이다 — 「안전하다」로 바꿔 적지 않는다', () => {
    expect(strategyDailyOrderLimitNote({ ...base, tiers: 2 })).toBeNull();
  });

  it('하락 트리거가 0 이면 엔진은 2차를 안 산다 — 회차는 1 로 세고 침묵한다', () => {
    expect(strategyDailyOrderLimitNote({ ...base, dropPct: 0 })).toBeNull();
  });

  it('물타기가 꺼져 있으면 회차는 1 이다', () => {
    expect(strategyDailyOrderLimitNote({ ...base, dcaEnabled: false })).toBeNull();
  });

  it('배수가 걸린 회도 ★회차별 주문 금액★ 으로 누적한다', () => {
    // 1차 30만 · 2차 60만(종목당 50만 초과 → 전송 안 됨) · 3차 120만(초과)
    //   → 누계에 쌓이는 것은 1차 30만뿐이라 일일 한도를 못 넘는다.
    const over = { ...base, perTierAmount: 300_000, multiplier: 2 };
    expect(strategyDailyOrderLimitNote(over)).toBeNull();
    // 그 회차들은 종목당 줄이 이미 말한다 — 두 줄이 같은 차수를 두 번 탓하지 않는다.
    expect(strategyOrderLimitNote(over)).not.toBeNull();
  });
});

describe('§178 — 모르면 침묵한다', () => {
  it('일일 한도 칸이 없으면(낡은 백엔드) 0픽셀이다', () => {
    expect(strategyDailyOrderLimitNote({ ...base, dailyLimit: null })).toBeNull();
    expect(strategyDailyOrderLimitNote({ ...base, dailyLimit: undefined })).toBeNull();
    expect(strategyDailyOrderLimitNote({ ...base, dailyLimit: 0 })).toBeNull();
    expect(strategyDailyOrderLimitNote({ ...base, dailyLimit: -1 })).toBeNull();
    expect(strategyDailyOrderLimitNote({ ...base, dailyLimit: NaN })).toBeNull();
  });

  it('★종목당을 모르면★ 어느 차수가 전송되는지 모른다 — 0픽셀이다', () => {
    expect(strategyDailyOrderLimitNote({ ...base, perStockLimit: null })).toBeNull();
  });

  it('모의계좌·모의인지 모름은 0픽셀이다 — 엔진이 면제한다', () => {
    expect(strategyDailyOrderLimitNote({ ...base, isMock: true })).toBeNull();
    expect(strategyDailyOrderLimitNote({ ...base, isMock: null })).toBeNull();
    expect(strategyDailyOrderLimitNote({ ...base, isMock: undefined })).toBeNull();
  });

  it('원이 아니면 원 한도와 견줄 수 없다 — 환율을 지어내지 않는다', () => {
    expect(strategyDailyOrderLimitNote({ ...base, entrySizeType: 'usdt' })).toBeNull();
    expect(strategyDailyOrderLimitNote({ ...base, entrySizeType: 'shares' })).toBeNull();
    expect(strategyDailyOrderLimitNote({ ...base, entrySizeType: null })).toBeNull();
  });

  it('1회 투입금이 비었거나 0 이하면 0픽셀이다', () => {
    expect(strategyDailyOrderLimitNote({ ...base, perTierAmount: null })).toBeNull();
    expect(strategyDailyOrderLimitNote({ ...base, perTierAmount: 0 })).toBeNull();
  });
});

describe('0 과 «모름» 을 섞지 않는다 — 머리말이 셋이다', () => {
  it('못 쟀으면 ⟪바닥⟫ 에서 말한다(종전 문장)', () => {
    const note = strategyDailyOrderLimitNote({ ...base, usedTodayKrw: null });
    expect(note).toContain('오늘 다른 주문이 0원이어도');
    expect(note).toContain('3차(400,000원)');
  });

  it('재 보니 0원이면 ⟪받은 것⟫ 으로 적는다 — 가정법이 아니다', () => {
    const note = strategyDailyOrderLimitNote({ ...base, usedTodayKrw: 0 });
    expect(note).toContain('오늘 아직 매수에 쓴 금액이 없지만');
    expect(note).not.toContain('0원이어도');
  });

  it('★오늘 80만원을 쓴 체험판 고객은 1차부터 막힌다★ — 바닥 문장은 「3차」 였다', () => {
    const note = strategyDailyOrderLimitNote({ ...base, usedTodayKrw: 800_000 });
    expect(note).toContain('오늘 이미 매수에 800,000원을 썼으므로');
    expect(note).toContain('1차(400,000원)');
    expect(note).toContain('매수 누계가 1,200,000원');
    // 바닥 문장과 ★다른 차수★ 를 말한다(이것이 이 칸의 요점이다).
    expect(strategyDailyOrderLimitNote({ ...base, usedTodayKrw: null })).toContain('3차');
  });

  it('음수·수가 아닌 누계는 «못 쟀다» 로 본다 — 서버가 고장난 것이다', () => {
    expect(strategyDailyOrderLimitNote({ ...base, usedTodayKrw: -1 }))
      .toContain('오늘 다른 주문이 0원이어도');
    expect(strategyDailyOrderLimitNote({ ...base, usedTodayKrw: NaN }))
      .toContain('오늘 다른 주문이 0원이어도');
  });

  it('누계만으로 이미 한도를 넘었으면 1차에서 막는다', () => {
    const note = strategyDailyOrderLimitNote({ ...base, usedTodayKrw: TRIAL_DAILY });
    expect(note).toContain('1차(400,000원)');
    expect(note).toContain('매수 누계가 1,400,000원');
  });
});

describe('문장은 날마다 다시 선다는 사실을 함께 적는다', () => {
  it('「영영 못 산다」로 읽히지 않게 날마다 다시 센다고 적는다', () => {
    expect(strategyDailyOrderLimitNote(base))
      .toContain('차수가 며칠에 걸쳐 나가면 한도는 날마다 다시 셉니다');
  });

  it('한도를 보는 자리는 폰의 그 두 걸음이다 — PC 창 이름을 쓰지 않는다', () => {
    const note = strategyDailyOrderLimitNote(base)!;
    expect(note).toContain('「설정 → 내 라이선스」');
    expect(note).not.toContain('🔑 내 라이선스');
  });

  it('「상향·업그레이드」는 0글자다 — 등급 상향은 사람이 정할 몫이다', () => {
    const note = strategyDailyOrderLimitNote(base)!;
    for (const word of ['상향', '업그레이드', '올리면', '결제']) {
      expect(note).not.toContain(word);
    }
  });
});

describe('배선 — 폰 「전략 등록」 폼이 그 한 벌을 쓴다', () => {
  const form = readFileSync(join(__dirname, '../../app/scheduled-new.tsx'), 'utf-8');

  it('폼이 그 함수를 불러 쓴다', () => {
    expect(form).toContain('strategyDailyOrderLimitNote');
    expect(form).toContain('const dailyOrderLimitNote = strategyDailyOrderLimitNote(limitNoteInput)');
  });

  it('두 줄이 ★같은 입력 객체★ 를 본다 — 갈라지면 한 화면이 서로 어긋난다', () => {
    expect(form).toContain('const orderLimitNote = strategyOrderLimitNote(limitNoteInput)');
  });

  it('★`limitNoteInput` 객체 안에★ 두 칸이 실제로 들어 있다', () => {
    // 상태 분해(`const [usedTodayKrw, setUsedTodayKrw]`)를 집어 세지 않도록
    // 객체 리터럴 범위를 잘라 센다 — PC 조각이 여기서 한 번 눈이 멀었다.
    const m = form.match(/const limitNoteInput = \{([\s\S]*?)\n {2}\}/);
    expect(m).not.toBeNull();
    const body = m![1];
    expect(body).toContain('dailyLimit,');
    expect(body).toContain('usedTodayKrw,');
    expect(body).toContain('perStockLimit,');
  });

  it('★같은 응답에서 함께 읽는다★ — 새 요청을 더 내지 않는다', () => {
    expect(form).toContain('lim?.daily ?? null');
    expect(form).toContain('lim?.used_today ?? null');
    // `getMyLicense()` 호출은 그대로 한 번이다.
    expect(form.match(/api\.getMyLicense\(\)/g)).toHaveLength(1);
  });

  it('★실패·낡은 백엔드를 0 으로 바꿔 적지 않는다★', () => {
    expect(form).not.toContain('used_today ?? 0');
    expect(form).not.toContain('daily ?? 0');
    // 조회가 실패한 회에는 앞선 값이 남지 않게 되돌린다.
    expect(form).toContain('setUsedTodayKrw(null)');
    expect(form).toContain('setDailyLimit(null)');
  });

  it('그 줄을 화면에 그린다 — 종목당 줄과 같은 상자·같은 줄높이다', () => {
    expect(form).toContain('{dailyOrderLimitNote && (');
    expect(form).toContain('<Text style={[styles.dcaGateNote, dcaGateLH]}>{dailyOrderLimitNote}</Text>');
  });

  it('★막지 않는다★ 제출 게이트·요청 본문에 이 판정이 0건이다', () => {
    // 그리는 JSX(`return (` 뒤)는 빼고 ⟪판정·제출⟫ 구간만 본다 — 그리는 자리는
    // 당연히 이 이름을 쓴다. 자르는 자리는 컴포넌트의 그 `return (` 하나다.
    const submit = form.slice(
      form.indexOf('const onSubmit'),
      form.search(/\n {2}return \(/),
    );
    expect(submit.length).toBeGreaterThan(1000);
    expect(submit).not.toContain('dailyOrderLimitNote');
    // 그리고 이 이름이 쓰이는 자리는 ★셋뿐★ 이다 — 판정 1 · 그리기 2(조건·본문).
    expect(form.match(/dailyOrderLimitNote/g)).toHaveLength(3);
  });
});

describe('사본 — 문장이 PC 와 갈리지 않는다', () => {
  const pcSrc = readFileSync(
    join(__dirname, '../../../alpha-desktop/src/lib/strategyOrderLimitNote.ts'), 'utf-8');
  const mySrc = readFileSync(join(__dirname, 'strategyOrderLimitNote.ts'), 'utf-8');

  it('사유 낱말이 한 글자도 다르지 않다', () => {
    expect(DAILY_ORDER_LIMIT_BLOCK_REASON).toBe('일일 매수 한도 초과');
    expect(pcSrc).toContain("DAILY_ORDER_LIMIT_BLOCK_REASON = '일일 매수 한도 초과'");
  });

  it('머리말 세 갈래가 두 기기에서 같은 글자다', () => {
    for (const lead of [
      '오늘 다른 주문이 0원이어도',
      '오늘 아직 매수에 쓴 금액이 없지만',
      '원을 썼으므로',
    ]) {
      expect(pcSrc).toContain(lead);
      expect(mySrc).toContain(lead);
    }
  });

  it('한도 숫자를 앱에 적어 두지 않았다 — 서버가 준 값만 쓴다', () => {
    expect(mySrc).not.toContain('1_000_000');
    expect(mySrc).not.toContain('1000000');
    expect(mySrc).not.toContain('500_000');
  });
});
