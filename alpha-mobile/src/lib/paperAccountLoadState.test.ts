import { describe, it, expect } from 'vitest';
import { NETWORK_FAIL_TEXT } from './apiErrorText';
import {
  PAPER_AMOUNT_UNKNOWN_ORDER_WARNING,
  PAPER_QUOTE_FAIL_HEAD,
  PAPER_QUOTE_ROUTE,
  paperAccountLoadState,
  paperQuoteFailNote,
  settle,
  type Settled,
} from './paperAccountLoadState';

const ok = <T,>(data: T): Settled<T> => ({ data, err: null });
const fail = <T,>(err: unknown = new Error('500')): Settled<T> => ({ data: null, err });

type Portfolio = { cash: number; total_asset: number };
type Trade = { order_no: string };

const PF: Portfolio = { cash: 3_000_000, total_asset: 10_120_000 };
const TR: Trade[] = [{ order_no: 'A1' }, { order_no: 'A2' }];

describe('paperAccountLoadState', () => {
  it('둘 다 성공이면 사유 상자를 내지 않는다', () => {
    const s = paperAccountLoadState<Portfolio, Trade>({
      portfolio: ok(PF),
      trades: ok({ trades: TR }),
    });
    expect(s.portfolio).toEqual(PF);
    expect(s.trades).toEqual(TR);
    expect(s.allFailed).toBe(false);
    expect(s.partial).toBe(false);
    expect(s.errorTitle).toBeNull();
    expect(s.errorDesc).toBeNull();
  });

  it('★체결 내역만 실패해도 예수금·평가금액을 버리지 않는다★ (이 조각이 고친 것)', () => {
    const s = paperAccountLoadState<Portfolio, Trade>({
      portfolio: ok(PF),
      trades: fail(new Error('timeout')),
    });
    expect(s.portfolio).toEqual(PF); // 예전에는 여기가 null 이라 주문을 못 넣었다
    expect(s.trades).toBeNull();
    expect(s.allFailed).toBe(false);
    expect(s.partial).toBe(true);
    expect(s.errorTitle).toContain('체결 내역');
    expect(s.errorDesc).toContain('체결이 없다는 뜻이 아닙니다');
    expect(s.errorDesc).toContain('timeout'); // 사유를 삼키지 않는다
  });

  it('잔고만 실패하면 받아 온 체결은 그대로 두되 주문을 말린다', () => {
    const s = paperAccountLoadState<Portfolio, Trade>({
      portfolio: fail(new Error('시세 조회 실패')),
      trades: ok({ trades: TR }),
    });
    expect(s.portfolio).toBeNull();
    expect(s.trades).toEqual(TR);
    expect(s.partial).toBe(true);
    expect(s.errorTitle).toContain('잔고');
    expect(s.errorDesc).toContain('잔고가 0 이거나 보유가 없다는 뜻이 아닙니다');
    expect(s.errorDesc).toContain('주문을 넣지 말고');
  });

  it('둘 다 실패하면 아무것도 그리지 않고 사유만 낸다 — 값을 지어내지 않는다', () => {
    const s = paperAccountLoadState<Portfolio, Trade>({
      portfolio: fail(new Error('401')),
      trades: fail(new Error('401')),
    });
    expect(s.portfolio).toBeNull();
    expect(s.trades).toBeNull();
    expect(s.allFailed).toBe(true);
    expect(s.partial).toBe(false);
    expect(s.errorTitle).toBe('모의투자 계좌를 불러오지 못했습니다');
    expect(s.errorDesc).toContain('401');
    // 까닭이 한 가지면 이름을 붙이지 않는다 — 앞 문장이 이미 둘 다라고 말했다.
    expect(s.errorDesc).not.toContain('잔고: ');
  });

  it('★둘 다 실패한 회에 «체결 쪽 사유» 를 버리지 않는다★ (조각 ᵈʳᵛ-h²)', () => {
    // 두 라우트는 서로 다르다(`paper_trading.py:101` 실시세 / `:144` DB) —
    // 갈라진 사유가 나오는 회가 있고, 종전에는 잔고 쪽 하나만 괄호에 넣었다.
    const s = paperAccountLoadState<Portfolio, Trade>({
      portfolio: fail(new Error('API Error: 500 — 시세 조회 실패')),
      trades: fail(new Error('API Error: 503 — 점검 중')),
    });
    expect(s.allFailed).toBe(true);
    expect(s.errorDesc).toContain('시세 조회 실패');
    expect(s.errorDesc).toContain('점검 중'); // 종전에는 이 사유가 통째로 사라졌다
    expect(s.errorDesc).toContain('잔고: ');
    expect(s.errorDesc).toContain('체결 내역: ');
  });

  it('★둘 다 실패해도 «네트워크를 확인하라» 고 단정하지 않는다★ (조각 ᵈʳᵛ-h²)', () => {
    // 서버가 500 으로 답한 회에도 고객이 제 와이파이만 붙잡던 자리다(§178).
    // 형제 두 갈래(한쪽만 실패)는 이미 「다시 시도해 주세요.」 만 적는다.
    const s = paperAccountLoadState<Portfolio, Trade>({
      portfolio: fail(new Error('API Error: 500 — 내부 오류')),
      trades: fail(new Error('API Error: 500 — 내부 오류')),
    });
    expect(s.errorDesc).not.toContain('네트워크');
    expect(s.errorDesc).toContain('다시 시도해 주세요.');
    expect(s.errorDesc).toContain('값을 지어내 채우지 않습니다.');
  });

  it('★잔고를 못 받은 회는 «둘 다 실패» 여도 주문 경고를 낸다★ (조각 ᵈʳᵛ-h⁴ᵐ⁶¹ᵐⁱˢ⁽¹⁸⁾)', () => {
    // 예수금 블록은 `{portfolio && …}` 게이트 안이라 사라지는데 주문 폼은 그 밖이다.
    // 종전에는 이 갈래만 경고를 빼먹어, 더 모르는 회에 오히려 침묵했다.
    const s = paperAccountLoadState<Portfolio, Trade>({
      portfolio: fail(new Error('API Error: 500 — 내부 오류')),
      trades: fail(new Error('API Error: 500 — 내부 오류')),
    });
    expect(s.allFailed).toBe(true);
    expect(s.errorDesc).toContain(PAPER_AMOUNT_UNKNOWN_ORDER_WARNING);
    // 「다시 시도해 주세요.」 가 두 번 겹치지 않는다 — 경고 문장이 그 말을 품는다.
    expect(s.errorDesc!.split('다시 시도해 주세요.').length - 1).toBe(1);
  });

  it('잔고만 실패한 회도 같은 한 벌을 쓴다 — 두 갈래가 갈리지 않는다', () => {
    const s = paperAccountLoadState<Portfolio, Trade>({
      portfolio: fail(new Error('API Error: 500 — 내부 오류')),
      trades: ok({ trades: TR }),
    });
    expect(s.partial).toBe(true);
    expect(s.errorDesc).toContain(PAPER_AMOUNT_UNKNOWN_ORDER_WARNING);
  });

  it('잔고를 받은 회에는 주문 경고가 한 글자도 안 나온다', () => {
    const okBoth = paperAccountLoadState<Portfolio, Trade>({
      portfolio: ok(PF),
      trades: ok({ trades: TR }),
    });
    expect(okBoth.errorDesc).toBeNull();
    const tradesOnly = paperAccountLoadState<Portfolio, Trade>({
      portfolio: ok(PF),
      trades: fail(new Error('API Error: 503 — 점검 중')),
    });
    expect(tradesOnly.partial).toBe(true);
    expect(tradesOnly.errorDesc).not.toContain(PAPER_AMOUNT_UNKNOWN_ORDER_WARNING);
  });

  it("★빈 결과(0건)를 실패로 만들지 않는다★ `[]` 와 `null` 은 다른 뜻이다", () => {
    const s = paperAccountLoadState<Portfolio, Trade>({
      portfolio: ok(PF),
      trades: ok({ trades: [] }),
    });
    expect(s.trades).toEqual([]); // '물어봤고 정말 없다'
    expect(s.trades).not.toBeNull();
    expect(s.partial).toBe(false);
    expect(s.errorTitle).toBeNull();
  });

  it('서버가 trades 를 빼먹고 200 을 줘도 못 물어본 것으로 만들지 않는다', () => {
    const s = paperAccountLoadState<Portfolio, Trade>({
      portfolio: ok(PF),
      trades: ok({} as { trades: Trade[] }),
    });
    expect(s.trades).toEqual([]);
    expect(s.partial).toBe(false);
  });

  it('사유가 Error 가 아니어도 삼키지 않는다 — 다만 영어를 그대로 싣지는 않는다', () => {
    const s = paperAccountLoadState<Portfolio, Trade>({
      portfolio: ok(PF),
      trades: fail('Network request failed'),
    });
    // 조각 ㉠³ — 사유는 살아 있되 고객이 읽는 말이어야 한다.
    expect(s.errorDesc).toContain('서버에 연결하지 못했습니다');
    expect(s.errorDesc).not.toContain('Network request failed');
  });

  it('settle 은 실패를 값으로 바꾼다 — throw 하지 않는다', async () => {
    const good = await settle(Promise.resolve(PF));
    expect(good).toEqual({ data: PF, err: null });

    const bad = await settle(Promise.reject(new Error('boom')));
    expect(bad.data).toBeNull();
    expect((bad.err as Error).message).toBe('boom');
  });
});

/* 조각 ㊳¹³ᶜ — 주문 폼 현재가 줄이 실패를 말한다 */
describe('paperQuoteFailNote', () => {
  it('첫 줄은 어느 갈래에서도 참인 관측 사실이다', () => {
    const n = paperQuoteFailNote(new Error('API Error: 503 — 시세 서버 점검 중'));
    expect(n.split('\n')[0]).toBe(PAPER_QUOTE_FAIL_HEAD);
  });

  it('세션이 끊긴 갈래는 받은 말을 그대로 전한다 — 통신을 의심시키지 않는다', () => {
    const n = paperQuoteFailNote(new Error('인증 만료'));
    expect(n).toContain('인증 만료');
    expect(n).not.toContain('서버 연결을 확인해 주세요');
  });

  it('백엔드가 지은 말을 지우지 않는다', () => {
    const n = paperQuoteFailNote(new Error('API Error: 503 — 시세 서버 점검 중'));
    expect(n).toContain('시세 서버 점검 중');
  });

  it('기다리면 풀리는 갈래를 다시 누르라고 바꿔 말하지 않는다', () => {
    const raw = '서버가 응답하지 않습니다 (110초 대기). 절전에서 깨어나는 중일 수 있습니다.';
    expect(paperQuoteFailNote(new Error(raw))).toContain(raw);
  });

  it('어느 요청이 막혔는지 라우트로 못박는다', () => {
    const n = paperQuoteFailNote(new Error('Network request failed'));
    expect(n).toContain(PAPER_QUOTE_ROUTE.label);
    expect(n).toContain(PAPER_QUOTE_ROUTE.path);
  });

  // ── 조각 ㉠⁴ — 서버에 닿지도 못한 실패가 영어로 나가던 것 ──────────
  it('서버에 닿지도 못한 실패는 한국어로 말하고 영어를 남기지 않는다', () => {
    const n = paperQuoteFailNote(new Error('Network request failed'));
    expect(n).toContain(NETWORK_FAIL_TEXT);
    expect(n).not.toContain('Network request failed');
  });

  it('사유가 기술 문자열뿐이면 기존 문구를 앞세우고 원문은 남긴다', () => {
    const n = paperQuoteFailNote(new Error('API Error: 500'));
    expect(n).toContain('서버 연결을 확인해 주세요.');
    expect(n).toContain('API Error: 500');
  });

  it('사유를 한 마디도 못 얻어도 빈 줄을 내지 않는다', () => {
    const n = paperQuoteFailNote(undefined);
    expect(n.startsWith(PAPER_QUOTE_FAIL_HEAD)).toBe(true);
    expect(n.trim().split('\n').every((l) => l.trim().length > 0)).toBe(true);
  });
});

// ── 조각 ㉠³ — 사유가 영어로 나가던 것 ────────────────────────────────
// `api/client.ts` 는 `API Error: <상태코드> — <사유>` 로 던지고, 서버까지 못 가면
// React Native 가 `Network request failed` 를 던진다. 그 값이 화면 문장 안에
// 괄호로 그대로 박혀 나갔다. 이제 `lib/apiErrorText` 를 거친다.
describe('paperAccountLoadState — 사유를 고객이 읽을 말로 (조각 ㉠³)', () => {
  it('서버가 준 사유만 싣는다 — `API Error: 500 — ` 접두사는 버린다', () => {
    const s = paperAccountLoadState<Portfolio, Trade>({
      portfolio: fail(new Error('API Error: 500 — 모의투자 계좌가 없습니다')),
      trades: fail(new Error('API Error: 500 — 모의투자 계좌가 없습니다')),
    });
    expect(s.errorDesc).toContain('모의투자 계좌가 없습니다');
    expect(s.errorDesc).not.toContain('API Error');
  });

  it('서버에 닿지도 못하면 한국어 한 문장으로 말한다', () => {
    const s = paperAccountLoadState<Portfolio, Trade>({
      portfolio: fail(new Error('Network request failed')),
      trades: fail(new Error('Network request failed')),
    });
    expect(s.errorDesc).toContain('서버에 연결하지 못했습니다');
    expect(s.errorDesc).not.toContain('Network request failed');
  });

  it('★사유를 지어내지 않는다★ 상태코드만 오면 코드를 남긴다', () => {
    const s = paperAccountLoadState<Portfolio, Trade>({
      portfolio: ok(PF),
      trades: fail(new Error('API Error: 503')),
    });
    expect(s.errorDesc).toContain('알 수 없는 오류 (503)');
  });
});
