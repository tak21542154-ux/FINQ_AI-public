import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  lifetimeCardView, lifetimePaperNote, lifetimeUnconfirmedNote,
  LIFETIME_EMPTY_NOTE, LIFETIME_FX_NOTE, LIFETIME_FX_UNKNOWN_NOTE,
  LIFETIME_FAIL_NOTE,
} from './lifetimeRealizedCard';
import { lifetimeNoteCardText } from './realizedScope';
import { REALIZED_SCOPE_NOTE } from './realizedScope';

describe('lifetimeCardView (폰 사본)', () => {
  it('안 물어본 회는 absent — 사유가 없으면 종전 그대로다', () => {
    expect(lifetimeCardView(null).state).toBe('absent');
    expect(lifetimeCardView(undefined).state).toBe('absent');
  });

  it('realized 가 숫자가 아니면 absent — 0 으로 채우지 않는다', () => {
    expect(lifetimeCardView({ realized: NaN, exit_count: 3 }).state).toBe('absent');
    expect(lifetimeCardView({ realized: '100' as unknown as number, exit_count: 3 }).state).toBe('absent');
  });

  it('청산이 없으면 empty — 사유를 내고 숫자를 내지 않는다', () => {
    const v = lifetimeCardView({ realized: 0, exit_count: 0 });
    expect(v.state).toBe('empty');
    expect(v.amount).toBe(0);
    expect(v.note).toBe(LIFETIME_EMPTY_NOTE);
  });

  it('값이 있으면 구간과 집계 범위를 함께 낸다', () => {
    const v = lifetimeCardView({
      realized: 1_234_567,
      exit_count: 12,
      first_exit_date: '2025-03-04',
      last_exit_date: '2026-08-20',
    });
    expect(v.state).toBe('ready');
    expect(v.amount).toBe(1_234_567);
    expect(v.note).toBe(`2025-03-04 ~ 2026-08-20 청산분 · ${REALIZED_SCOPE_NOTE}`);
  });

  it('첫날과 마지막날이 같으면 날짜 하나만 적는다', () => {
    const v = lifetimeCardView({
      realized: -50_000,
      exit_count: 1,
      first_exit_date: '2026-08-20',
      last_exit_date: '2026-08-20',
    });
    expect(v.note).toBe(`2026-08-20 청산분 · ${REALIZED_SCOPE_NOTE}`);
  });

  it('날짜 꼴이 아니면 구간을 말하지 않는다 — 지어내지 않는다', () => {
    const v = lifetimeCardView({
      realized: 100,
      exit_count: 2,
      first_exit_date: 'not-a-date',
      last_exit_date: null,
    });
    expect(v.note).toBe(REALIZED_SCOPE_NOTE);
  });

  it('청산 시각이 없는 건수를 감추지 않는다 — 합계에 들어 있다고 밝힌다', () => {
    const v = lifetimeCardView({
      realized: 900,
      exit_count: 5,
      first_exit_date: '2026-08-01',
      last_exit_date: '2026-08-10',
      undated_count: 3,
    });
    expect(v.note).toBe(
      `2026-08-01 ~ 2026-08-10 청산분 · 청산 시각이 없는 3건 포함 · ${REALIZED_SCOPE_NOTE}`,
    );
  });

  it('구간을 하나도 모르면서 날짜 없는 건만 있으면 그 건수만 밝힌다', () => {
    const v = lifetimeCardView({ realized: 700, exit_count: 2, undated_count: 2 });
    expect(v.note).toBe(`청산 시각이 없는 2건 포함 · ${REALIZED_SCOPE_NOTE}`);
  });

  it('손실도 그대로 낸다 — 부호를 지우지 않는다', () => {
    expect(lifetimeCardView({ realized: -320_000, exit_count: 4 }).amount).toBe(-320_000);
  });

  it('exit_count 가 없으면 empty 로 본다 — 없는 건수를 있다고 하지 않는다', () => {
    const v = lifetimeCardView({ realized: 500, exit_count: undefined as unknown as number });
    expect(v.state).toBe('empty');
  });
  // ── 환산 고지 (2026-09-03) ───────────────────────────────────────────────
  // PC 는 `e42e2fe14`·그 뒤 회차로 이미 밝힌다. 폰만 안 밝히면 같은 계좌를 두 기기로
  // 보는 고객이 한쪽에서만 이 «원» 이 환산값임을 읽는다(§178).

  it('환산이 있었으면 그 사실과 적용 환율을 맨 뒤에 붙인다', () => {
    const v = lifetimeCardView({ realized: 1_000_000, exit_count: 5, fx_usd_krw: 1392.5 });
    expect(v.note).toBe(
      `${REALIZED_SCOPE_NOTE} · ${LIFETIME_FX_NOTE} · 1 USD=1,392.5원`,
    );
  });

  it("일수를 말하지 않는다 — 전 기간은 한 환율로 환산해 'N일치' 가 거짓이다", () => {
    const v = lifetimeCardView({ realized: 1_000_000, exit_count: 5, fx_usd_krw: 1392.5 });
    expect(v.note).not.toMatch(/일치/);
  });

  it('환산이 없으면 한 글자도 안 낸다 — 국내주식만 굴린 고객의 화면은 예전과 같다', () => {
    for (const fx of [null, undefined, 0]) {
      const v = lifetimeCardView({ realized: 1_000_000, exit_count: 5, fx_usd_krw: fx });
      expect(v.note).toBe(REALIZED_SCOPE_NOTE);
    }
  });

  it('청산이 0건이면 환율이 와도 사유 한 줄뿐이다', () => {
    const v = lifetimeCardView({ realized: 0, exit_count: 0, fx_usd_krw: 1392.5 });
    expect(v.note).toBe(LIFETIME_EMPTY_NOTE);
  });

  it('구간·날짜없는건수·범위 문구가 환산 고지에 밀려나지 않는다', () => {
    const v = lifetimeCardView({
      realized: 1_234_567,
      exit_count: 12,
      first_exit_date: '2026-08-01',
      last_exit_date: '2026-08-10',
      undated_count: 3,
      fx_usd_krw: 1392.5,
    });
    expect(v.note).toBe(
      `2026-08-01 ~ 2026-08-10 청산분 · 청산 시각이 없는 3건 포함 · ${REALIZED_SCOPE_NOTE}`
      + ` · ${LIFETIME_FX_NOTE} · 1 USD=1,392.5원`,
    );
  });

  it('문구는 데스크톱 사본과 한 글자도 다르지 않다', () => {
    expect(LIFETIME_FX_NOTE).toBe('해외 실현손익을 원화로 환산했습니다');
  });
});

// ── 폴백 환율을 시세라고 부르지 않는다 (조각 ㋿¹⁰⁴ · PC 는 ㋿¹⁰³ `cafa37451`) ──
describe('lifetimeCardView — 적용 환율의 출처 (폰 사본)', () => {
  const base = {
    realized: 1_200_000,
    exit_count: 7,
    first_exit_date: '2025-01-02',
    last_exit_date: '2026-08-30',
    undated_count: 2,
    fx_usd_krw: 1350,
  };

  it("source 가 'fallback' 이면 환율 숫자를 찍지 않고 사유를 낸다", () => {
    const v = lifetimeCardView({ ...base, fx_source: 'fallback' });
    expect(v.note).not.toContain('1 USD=');
    expect(v.note).toContain(LIFETIME_FX_UNKNOWN_NOTE);
  });

  it('환산 사실과 금액 자체는 그대로 남는다 — 청산은 실제로 있었다', () => {
    const v = lifetimeCardView({ ...base, fx_source: 'fallback' });
    expect(v.state).toBe('ready');
    expect(v.amount).toBe(1_200_000);
    expect(v.note).toContain(LIFETIME_FX_NOTE);
  });

  it('범위 문구를 밀어내지 않는다 — 구간·건수·범위가 그대로 남는다', () => {
    const v = lifetimeCardView({ ...base, fx_source: 'fallback' });
    expect(v.note).toContain('2025-01-02 ~ 2026-08-30 청산분');
    expect(v.note).toContain('청산 시각이 없는 2건 포함');
    expect(v.note).toContain(REALIZED_SCOPE_NOTE);
  });

  it('시세에서 온 값이면 종전 그대로 환율을 밝힌다', () => {
    for (const src of ['live', 'cache', 'env']) {
      const v = lifetimeCardView({ ...base, fx_usd_krw: 1392.5, fx_source: src });
      expect(v.note).toContain('1 USD=1,392.5원');
      expect(v.note).not.toContain(LIFETIME_FX_UNKNOWN_NOTE);
    }
  });

  it('★구버전 백엔드★ source 가 없으면 종전 그대로 값을 보여 준다 — 없는 근거로 지우지 않는다', () => {
    for (const src of [undefined, null]) {
      const v = lifetimeCardView({ ...base, fx_usd_krw: 1392.5, fx_source: src });
      expect(v.note).toContain('1 USD=1,392.5원');
      expect(v.note).not.toContain(LIFETIME_FX_UNKNOWN_NOTE);
    }
  });

  it('환산이 없으면 폴백이어도 한 글자도 안 낸다', () => {
    const v = lifetimeCardView({
      realized: 500_000, exit_count: 2,
      first_exit_date: '2026-08-01', last_exit_date: '2026-08-30',
      fx_usd_krw: null, fx_source: 'fallback',
    });
    expect(v.note).not.toContain('환산');
    expect(v.note).not.toContain('환율');
  });

  it('문구는 데스크톱 사본과 한 글자도 다르지 않다', () => {
    expect(LIFETIME_FX_UNKNOWN_NOTE).toBe(
      '환율 시세를 받지 못해 적용 환율을 밝힐 수 없습니다 — 원화 금액은 정확하지 않을 수 있습니다',
    );
  });
});

describe('모의투자 몫 고지 (2026-09-17 · BACKLOG ᶜᵖⁿ-b⁵ᵃ)', () => {
  it('연습분이 있으면 건수와 금액을 함께 밝힌다 — 합계는 그대로다', () => {
    const v = lifetimeCardView({
      realized: 1_250_000,
      exit_count: 5,
      paper_realized: 1_000_000,
      paper_exit_count: 2,
    });
    // ★합계에서 빼지 않는다★ 모의투자도 고객이 한 일이다.
    expect(v.amount).toBe(1_250_000);
    expect(v.note).toContain('이 중 모의투자 청산 2건 · +1,000,000원 포함');
  });

  it('연습분이 손실이면 부호를 그대로 적는다', () => {
    const v = lifetimeCardView({
      realized: 0, exit_count: 3, paper_realized: -12_000, paper_exit_count: 1,
    });
    expect(v.note).toContain('이 중 모의투자 청산 1건 · -12,000원 포함');
  });

  it('연습분이 0건이면 한 글자도 안 낸다 — 실계좌만 굴린 고객의 카드는 종전과 같다', () => {
    const v = lifetimeCardView({
      realized: 500, exit_count: 3, paper_realized: 0, paper_exit_count: 0,
    });
    expect(v.note).toBe(REALIZED_SCOPE_NOTE);
    expect(v.note).not.toContain('모의투자');
  });

  it('★못 갈랐으면(null) 0건이라고 말하지 않는다 — 아무 말도 안 한다(§178)', () => {
    const v = lifetimeCardView({
      realized: 500, exit_count: 3, paper_realized: null, paper_exit_count: null,
    });
    expect(v.note).not.toContain('모의투자');
    // 구버전 백엔드(필드 자체가 없음)도 같다.
    expect(lifetimeCardView({ realized: 500, exit_count: 3 }).note).not.toContain('모의투자');
  });

  it('금액을 못 받았으면 건수만 적는다 — 0원이라 하지 않는다', () => {
    expect(lifetimePaperNote({ realized: 1, exit_count: 2, paper_exit_count: 1 }))
      .toBe('이 중 모의투자 청산 1건 포함');
  });

  it('범위 고지 바로 뒤에 온다 — 같은 성격의 말이다', () => {
    const v = lifetimeCardView({
      realized: 10, exit_count: 2, paper_realized: 10, paper_exit_count: 1,
    });
    expect(v.note.indexOf(REALIZED_SCOPE_NOTE)).toBeLessThan(v.note.indexOf('모의투자'));
  });
});

describe('lifetimeCardView (폰) — 「못 물어봤다」를 「없다」로 말하지 않는다(조각 ᵈʳᵛ-h⁴ᵐ¹ˡᶠ)', () => {
  // 폰이 던지는 꼴은 `API Error: <코드> — <사유>` 다(`src/api/client.ts`).
  const err = (msg: string) => new Error(msg);

  it('★조회가 터진 회는 `failed` 다 — `absent` 로 접지 않는다★', () => {
    const v = lifetimeCardView(null, err('API Error: 500 — 서버 오류'));
    expect(v.state).toBe('failed');
    expect(v.retry).toBe(true);
    expect(v.note).toContain(LIFETIME_FAIL_NOTE);
    expect(v.note).not.toContain(LIFETIME_EMPTY_NOTE);
    expect(v.amount).toBe(0);
  });

  it('★404 는 실패로 안 적는다 — 구버전 백엔드라 다시 눌러도 같다★', () => {
    const v = lifetimeCardView(null, err('API Error: 404'));
    expect(v.state).toBe('absent');
    expect(v.retry).toBe(false);
    expect(v.note).toBe('');
  });

  it('서버에 닿지도 못한 회도 실패다 — 상태코드가 없다고 404 로 읽지 않는다', () => {
    expect(lifetimeCardView(null, err('Network request failed')).state).toBe('failed');
  });

  it('★값을 받은 회는 사유를 봐도 한 글자도 안 바뀐다★', () => {
    const ok = lifetimeCardView({ realized: 500, exit_count: 3 });
    expect(lifetimeCardView({ realized: 500, exit_count: 3 }, err('API Error: 500'))).toEqual(ok);
    expect(lifetimeCardView({ realized: 0, exit_count: 0 }, err('API Error: 500')).state).toBe('empty');
  });

  it('★홈 카드는 실패 문장에 「누적 실현손익은」을 안 붙인다(§178)★', () => {
    const v = lifetimeCardView(null, err('API Error: 500 — 서버 오류'));
    expect(lifetimeNoteCardText(v.state, v.note)).toBe('');
  });

  it('★PC 사본과 문장이 한 글자도 다르지 않다★', () => {
    const src = readFileSync('../alpha-desktop/src/lib/lifetimeRealizedCard.ts', 'utf-8');
    expect(src).toContain(LIFETIME_FAIL_NOTE);
  });

  it('★화면이 그 갈래를 실제로 잇는다 — 0원을 그리지 않는다★', () => {
    const src = readFileSync('app/(tabs)/account.tsx', 'utf-8');
    expect(src).toContain('lifetimeCardView(lifetime, lifetimeErr)');
    expect(src).toContain("lifetimeCard.state === 'failed'");
    // 실패 갈래가 금액을 그리는 갈래보다 **먼저** 걸린다.
    expect(src.indexOf("lifetimeCard.state === 'failed'"))
      .toBeLessThan(src.indexOf('styles.monthValue'));
  });
});

// ── 증권사가 체결을 아직 확인해 주지 않은 청산 (2026-10-08) ───────────────────
//
// 실전 엔진은 매도 주문이 **접수(ack)만 된** 회에도 행을 청산으로 닫고
// `realized_pnl` 을 ⟪그 시점 현재가⟫ 로 계산해 넣는다 — 뒤에 재폴링·대사가 진짜
// 체결가로 되쓰면 그 수가 말없이 바뀐다. 「통합 포트폴리오」 총평가 카드·텔레그램
// `/잔고`·`/수익`·AI 코파일럿은 2026-10-08 부터 그것을 적는데, ⟪전 기간 누계⟫
// 카드만 PC·폰 둘 다 0글자였다.

describe('lifetimeUnconfirmedNote — 서버 문장을 글자 그대로 쓴다', () => {
  it('서버가 보낸 문장에 글머리만 붙인다 — 화면이 글자를 짓지 않는다', () => {
    expect(lifetimeUnconfirmedNote({
      realized: 500_000, exit_count: 3,
      unconfirmed_exits: 2,
      realized_confirmed: false,
      realized_notice: '청산 체결 확인 중인 2건이 포함된 수 — 확정되면 이 실현손익이 바뀔 수 있습니다.',
    })).toBe('⚠ 청산 체결 확인 중인 2건이 포함된 수 — 확정되면 이 실현손익이 바뀔 수 있습니다.');
  });

  it('0건이면 한 글자도 안 낸다 — 멀쩡한 고객의 카드는 종전 그대로다', () => {
    expect(lifetimeUnconfirmedNote({
      realized: 500_000, exit_count: 3,
      unconfirmed_exits: 0, realized_confirmed: true, realized_notice: '',
    })).toBe('');
  });

  it('구버전 백엔드(칸 0개)도 한 글자도 안 낸다 — 「확정됐습니다」로 바꿔 적지 않는다', () => {
    expect(lifetimeUnconfirmedNote({ realized: 500_000, exit_count: 3 })).toBe('');
    expect(lifetimeUnconfirmedNote(null)).toBe('');
    expect(lifetimeUnconfirmedNote(undefined)).toBe('');
  });

  it('★건수만 오고 문장이 없으면 화면이 짓지 않는다★ 봇과 갈리는 자리다', () => {
    expect(lifetimeUnconfirmedNote({
      realized: 1, exit_count: 1, unconfirmed_exits: 5, realized_confirmed: false,
    })).toBe('');
    expect(lifetimeUnconfirmedNote({ realized: 1, exit_count: 1, realized_notice: '   ' })).toBe('');
  });
});

describe('lifetimeCardView — 확정 전 청산을 카드가 함께 적는다', () => {
  const NOTE = '청산 체결 확인 중인 1건이 포함된 수 — 확정되면 이 실현손익이 바뀔 수 있습니다.';

  it('합계 줄 아래에 서고 범위 문구도 그대로 남는다', () => {
    const v = lifetimeCardView({
      realized: 500_000, exit_count: 2,
      first_exit_date: '2026-10-01', last_exit_date: '2026-10-08',
      unconfirmed_exits: 1, realized_confirmed: false, realized_notice: NOTE,
    });
    expect(v.state).toBe('ready');
    expect(v.note).toContain(`⚠ ${NOTE}`);
    expect(v.note).toContain(REALIZED_SCOPE_NOTE);
  });

  it('★합계는 한 원도 바뀌지 않는다★ 확정 전 손익을 빼 버리는 것도 거짓이다', () => {
    const v = lifetimeCardView({
      realized: 500_000, exit_count: 2,
      unconfirmed_exits: 1, realized_confirmed: false, realized_notice: NOTE,
    });
    expect(v.amount).toBe(500_000);
  });

  it('연습분 줄과 같이 서면 둘 다 보인다 — 하나가 다른 하나를 밀어내지 않는다', () => {
    const v = lifetimeCardView({
      realized: 500_000, exit_count: 3,
      paper_realized: 100_000, paper_exit_count: 1,
      unconfirmed_exits: 1, realized_confirmed: false, realized_notice: NOTE,
    });
    expect(v.note).toContain('이 중 모의투자 청산 1건');
    expect(v.note).toContain(`⚠ ${NOTE}`);
  });

  it('청산이 0건인 회는 빈 상태 그대로다 — 빈 카드에 경고를 세우지 않는다', () => {
    const v = lifetimeCardView({
      realized: 0, exit_count: 0,
      unconfirmed_exits: 0, realized_confirmed: true, realized_notice: '',
    });
    expect(v.state).toBe('empty');
    expect(v.note).toBe(LIFETIME_EMPTY_NOTE);
  });

  it('확정뿐인 고객의 카드는 ★한 글자도★ 달라지지 않는다', () => {
    const base = { realized: 500_000, exit_count: 2, first_exit_date: '2026-10-01', last_exit_date: '2026-10-08' };
    expect(lifetimeCardView({ ...base, unconfirmed_exits: 0, realized_confirmed: true, realized_notice: '' }).note)
      .toBe(lifetimeCardView(base).note);
  });

  it('★PC 와 글자까지 같다★ 두 앱이 같은 꼴로 짓는다(갈리면 여기서 깨진다)', () => {
    const pc = readFileSync('../alpha-desktop/src/lib/lifetimeRealizedCard.ts', 'utf-8');
    expect(pc).toContain('export function lifetimeUnconfirmedNote');
    expect(pc).toContain('return `⚠ ${note}`');
  });
});
