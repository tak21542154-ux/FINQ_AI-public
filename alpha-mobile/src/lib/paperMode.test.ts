import { describe, it, expect } from 'vitest';
import { paperModeInfo, isAlwaysPaperBroker, paperFieldPlan } from './paperMode';

describe('paperModeInfo — 모의가 실제로 붙는 곳', () => {
  it('국내주식 OpenAPI 모의는 증권사 모의투자 서버 · 전용 앱키/시크릿이 필요하다', () => {
    const info = paperModeInfo('stock', 'openapi', 'kiwoom');
    expect(info?.kind).toBe('broker-demo');
    expect(info?.needsKey).toBe(true);
    expect(info?.needsSecret).toBe(true);
    expect(info?.text).toContain('증권사 모의투자 서버');
    expect(info?.keyWarning).toContain('모의투자 전용 앱키');
  });

  it('국내주식 OCX 모의는 브리지·HTS 에 붙지 않고 내장 가상체결이다', () => {
    const info = paperModeInfo('stock', 'ocx', 'kiwoom');
    expect(info?.kind).toBe('builtin');
    expect(info?.needsKey).toBe(false);
    expect(info?.text).toContain('영웅문/HTS');
  });

  it("broker_type 'mock' 은 연결 방식과 무관하게 내장 가상체결이다", () => {
    expect(paperModeInfo('stock', 'openapi', 'mock')?.kind).toBe('builtin');
    expect(paperModeInfo('stock', 'ocx', 'mock')?.needsKey).toBe(false);
  });

  it('해외주식은 알파카 페이퍼와 한국투자 모의를 갈라 적는다', () => {
    expect(paperModeInfo('us_stock', 'openapi', 'alpaca')?.text).toContain('paper-api.alpaca.markets');
    expect(paperModeInfo('us_stock', 'openapi', 'kis_us')?.text).toContain('한국투자 모의투자');
    // 둘 다 키/시크릿을 실제로 쓴다 — 비우면 조용히 로컬 목으로 떨어진다.
    expect(paperModeInfo('us_stock', 'openapi', 'alpaca')?.needsSecret).toBe(true);
    expect(paperModeInfo('us_stock', 'openapi', 'kis_us')?.needsSecret).toBe(true);
  });

  it('코인 KR 모의는 키를 아예 쓰지 않는다(PaperCryptoBroker)', () => {
    const info = paperModeInfo('crypto', 'openapi', 'upbit');
    expect(info?.kind).toBe('builtin');
    expect(info?.needsKey).toBe(false);
    expect(info?.needsSecret).toBe(false);
    expect(info?.keyWarning).toBeUndefined();
  });

  it('코인 글로벌 현물/선물 모의는 거래소 테스트넷 키가 필요하다', () => {
    for (const ac of ['spot', 'futures'] as const) {
      const info = paperModeInfo(ac, 'openapi', 'binance');
      expect(info?.kind).toBe('exchange-testnet');
      expect(info?.needsKey).toBe(true);
      expect(info?.keyWarning).toContain('테스트넷 키');
    }
  });

  it('씨드머니는 우리가 아는 내장 가상체결에서만 말한다(§178)', () => {
    // 내장 — MockBroker/PaperCryptoBroker 의 실제 값.
    expect(paperModeInfo('crypto', 'openapi', 'upbit')?.text).toContain('1,000만원');
    expect(paperModeInfo('stock', 'ocx', 'kiwoom')?.text).toContain('1,000만원');
    // 남이 정하는 잔고 — 금액을 지어내지 않는다.
    expect(paperModeInfo('stock', 'openapi', 'kiwoom')?.text).not.toContain('1,000만원');
    expect(paperModeInfo('us_stock', 'openapi', 'alpaca')?.text).not.toContain('1,000만원');
    expect(paperModeInfo('spot', 'openapi', 'binance')?.text).not.toContain('1,000만원');
  });

  /*
    ★잰 것은 «문구» 가 아니라 «주장» 이다★ 코인 모의 계좌는 백엔드에서 **계정당 하나**다
    (`unified_registry._paper_crypto_broker(user_id)` → `PaperCryptoBroker(user_id=…)`
    → `_load_from_db()` → `load_account(db, user_id, 'crypto')`). 그래서 코인 모의
    인스턴스를 **둘째로** 만드는 고객에게 「1,000만원으로 시작합니다」는 거짓이다 —
    새 돈이 생기지 않고 쓰던 잔고에서 이어진다. 주식 내장 모의는 캐시 키에
    `instance_id` 가 들어가고 DB 를 안 타므로 그 말이 참이다.
  */
  it('코인 모의는 «시작합니다» 라고 말하지 않는다 — 계정당 한 계좌라 이어진다(§178)', () => {
    const coin = paperModeInfo('crypto', 'openapi', 'upbit')!.text;
    // 거짓이 되는 주장이 없어야 한다.
    expect(coin).not.toContain('으로 시작합니다');
    // 참인 사실은 있어야 한다 — 계좌가 하나이고, 더 만들어도 새 돈이 안 생긴다.
    expect(coin).toContain('계정당 하나');
    expect(coin).toContain('이어집니다');
    // 처음 한 번의 금액은 여전히 말한다(우리가 아는 값이다).
    expect(coin).toContain('1,000만원');
  });

  it('주식 내장 모의는 인스턴스마다 계좌가 갈려 «시작합니다» 가 참이다', () => {
    for (const [ac, conn, broker] of [
      ['stock', 'openapi', 'mock'],
      ['stock', 'ocx', 'kiwoom'],
    ] as const) {
      const text = paperModeInfo(ac, conn, broker)!.text;
      expect(text).toContain('가상자금 1,000만원으로 시작합니다.');
      // 코인 쪽 사실을 주식에 넓혀 말하지 않는다.
      expect(text).not.toContain('계정당 하나');
    }
  });

  it('자산군을 모르면 아무 말도 하지 않는다', () => {
    expect(paperModeInfo('', 'openapi', 'kiwoom')).toBeNull();
    expect(paperModeInfo(undefined, undefined, undefined)).toBeNull();
  });
});

describe('isAlwaysPaperBroker', () => {
  it("국내주식 'mock' 만 토글과 무관하게 가상이다", () => {
    expect(isAlwaysPaperBroker('stock', 'mock')).toBe(true);
    expect(isAlwaysPaperBroker('stock', 'kiwoom')).toBe(false);
    expect(isAlwaysPaperBroker('crypto', 'upbit')).toBe(false);
  });
});

describe('paperFieldPlan — 화면이 물어보는 것', () => {
  it('실계좌 판정은 종전 그대로다(국내주식 OCX 만 키 면제)', () => {
    const real = paperFieldPlan('stock', 'openapi', 'kiwoom', false);
    expect(real.paper).toBeNull();
    expect(real.needsKey).toBe(true);
    expect(real.needsSecret).toBe(true);

    const ocx = paperFieldPlan('stock', 'ocx', 'kiwoom', false);
    expect(ocx.needsKey).toBe(false);
    expect(ocx.needsSecret).toBe(false);

    const coin = paperFieldPlan('crypto', 'openapi', 'upbit', false);
    expect(coin.needsKey).toBe(true);
    expect(coin.needsSecret).toBe(true);
  });

  it('★고친 것★ 코인 KR 모의는 App Key 를 요구하지 않는다', () => {
    const plan = paperFieldPlan('crypto', 'openapi', 'upbit', true);
    expect(plan.needsKey).toBe(false);
    expect(plan.needsSecret).toBe(false);
    expect(plan.toggleText).toContain('거래소에 주문이 나가지 않습니다');
  });

  it('★고친 것★ 모의가 시크릿을 실제로 쓰는 자산군은 시크릿을 요구한다', () => {
    for (const [ac, broker] of [
      ['stock', 'kiwoom'],
      ['us_stock', 'alpaca'],
      ['spot', 'binance_spot'],
      ['futures', 'binance'],
    ] as const) {
      const plan = paperFieldPlan(ac, 'openapi', broker, true);
      expect(plan.needsSecret).toBe(true);
      expect(plan.paper?.keyWarning).toBeTruthy();
    }
  });

  it("국내주식 'mock' 브로커는 토글을 꺼도 키를 요구하지 않고 그 사실을 적는다", () => {
    const plan = paperFieldPlan('stock', 'openapi', 'mock', false);
    expect(plan.paper).not.toBeNull();
    expect(plan.needsKey).toBe(false);
    expect(plan.toggleText).toContain('토글과 무관하게');
  });

  it('토글이 꺼져 있으면 켰을 때 무슨 일이 나는지 미리 적는다', () => {
    const plan = paperFieldPlan('us_stock', 'openapi', 'alpaca', false);
    expect(plan.toggleText.startsWith('켜면 ')).toBe(true);
    expect(plan.toggleText).toContain('paper-api.alpaca.markets');
  });

  it('자산군을 모르면 토글 아래에 아무 말도 하지 않는다', () => {
    expect(paperFieldPlan('', 'openapi', undefined, true).toggleText).toBe('');
  });
});
