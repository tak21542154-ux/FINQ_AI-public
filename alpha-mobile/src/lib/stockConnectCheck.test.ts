import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  canRecheckStockConnection,
  stockBalanceBranch,
  stockBalanceReadLine,
  recheckVerdictFromStockBalance,
  recheckVerdictFromStockBalanceError,
  stockRejectedSaidLine,
  STOCK_PERMISSION_NOTE,
  KR_DERIV_NO_ORDER_NOTE,
} from './stockConnectCheck';
import { balanceRejectedSaid } from './connectCheck';
import { AuthExpiredError, AUTH_EXPIRED_TEXT } from './authExpired';
import { NOT_LOGGED_IN_ACTION_TEXT } from './apiErrorText';

describe('canRecheckStockConnection — 지금 물어볼 곳이 있는 계좌인가', () => {
  it('가동 중인 실계좌 주식은 물어볼 수 있다 — 런타임 broker 가 답한다', () => {
    expect(canRecheckStockConnection({ assetClass: 'stock', status: 'running' })).toBe(true);
    expect(canRecheckStockConnection({ assetClass: 'us_stock', status: 'running' })).toBe(true);
    expect(canRecheckStockConnection({ assetClass: 'kr_futures', status: 'running' })).toBe(true);
  });

  it('중지·일시정지 계좌에는 묻지 않는다 — 서버가 not_running 을 줄 것이 정해져 있다', () => {
    expect(canRecheckStockConnection({ assetClass: 'stock', status: 'stopped' })).toBe(false);
    expect(canRecheckStockConnection({ assetClass: 'stock', status: 'paused' })).toBe(false);
    expect(canRecheckStockConnection({ assetClass: 'stock' })).toBe(false);
  });

  it('코인 갈래는 여기서 겹치지 않는다 — crypto-balance 가 답한다', () => {
    expect(canRecheckStockConnection({ assetClass: 'crypto', status: 'running' })).toBe(false);
    expect(canRecheckStockConnection({ assetClass: 'spot', status: 'running' })).toBe(false);
    expect(canRecheckStockConnection({ assetClass: 'futures', status: 'running' })).toBe(false);
  });

  it('모의 계좌는 묻지 않는다 — MockBroker 가 답한 잔고를 「증권사에 붙어 있다」로 말하면 거짓이다', () => {
    expect(canRecheckStockConnection({ assetClass: 'stock', isMock: true, status: 'running' })).toBe(false);
    // 토글이 꺼져 있어도 백엔드가 MockBroker 를 주는 갈래
    expect(canRecheckStockConnection({ assetClass: 'stock', brokerType: 'mock', status: 'running' })).toBe(false);
  });
});

describe('stockBalanceBranch — 백엔드가 실제로 내는 사유만 갈래로 둔다', () => {
  it('reason 이 없으면 읽은 것이다', () => {
    expect(stockBalanceBranch({ reason: null })).toBe('ok');
    expect(stockBalanceBranch({})).toBe('ok');
  });

  it('서버가 내는 사유를 그대로 가른다', () => {
    expect(stockBalanceBranch({ reason: 'not_running' })).toBe('not_running');
    expect(stockBalanceBranch({ reason: 'use_crypto_balance' })).toBe('other_route');
    expect(stockBalanceBranch({ reason: 'unreadable_balance' })).toBe('unreadable');
    expect(stockBalanceBranch({ reason: 'error: TimeoutError' })).toBe('failed');
  });

  it('응답 자체가 없으면 계좌를 탓하지 않는다', () => {
    expect(stockBalanceBranch(null)).toBe('no_response');
    expect(stockBalanceBranch(undefined)).toBe('no_response');
  });

  it('모르는 사유는 지어내지 않는다', () => {
    expect(stockBalanceBranch({ reason: 'something_new' })).toBe('unknown');
  });
});

describe('stockBalanceReadLine — 읽은 값을 적되 이름을 단정하지 않는다', () => {
  it('이름표가 확인된 값은 「현금」이라 적는다', () => {
    const t = stockBalanceReadLine({
      available_cash: 1234567,
      total_asset: 2000000,
      cash_field: '주문가능금액',
      cash_field_expected: true,
    });
    expect(t).toContain('현금 1,234,567원');
    expect(t).toContain('총 평가금액 2,000,000원');
    expect(t).not.toContain('항목 미확인');
  });

  it('이름표를 못 받은 값은 「매수가능」이라 부르지 않는다 — 옛 브리지는 계좌 총액을 싣는다', () => {
    const t = stockBalanceReadLine({ available_cash: 5000, cash_field: null, cash_field_expected: true });
    expect(t).toContain('항목 미확인');
    expect(t).toContain('계좌 총액');
  });

  it('금액을 못 읽었으면 0 을 만들지 않는다', () => {
    const t = stockBalanceReadLine({ available_cash: null, total_asset: null });
    expect(t).toBe('증권사가 잔고를 돌려줬습니다.');
    expect(t).not.toContain('0원');
  });
});

describe('recheckVerdictFromStockBalance — 목록에서 다시 확인한 결과', () => {
  it('잔고를 읽으면 「지금도 연결됩니다」 — 다만 체결까지 보장하지 않는다', () => {
    const v = recheckVerdictFromStockBalance({ available_cash: 100, reason: null });
    expect(v.kind).toBe('verified');
    expect(v.title).toContain('지금도 증권사에 연결됩니다');
    expect(v.detail).toContain(STOCK_PERMISSION_NOTE);
  });

  it('국내 선물·옵션은 잔고가 읽혀도 주문이 안 나간다는 것을 숨기지 않는다', () => {
    const v = recheckVerdictFromStockBalance({ available_cash: 100, reason: null }, 'kr_options');
    expect(v.detail).toContain(KR_DERIV_NO_ORDER_NOTE);
  });

  it('주식 계좌에는 선물·옵션 문구를 붙이지 않는다 — 없는 제약을 만들지 않는다', () => {
    const v = recheckVerdictFromStockBalance({ available_cash: 100, reason: null }, 'stock');
    expect(v.detail).not.toContain(KR_DERIV_NO_ORDER_NOTE);
  });

  it('not_running 은 장애가 아니다 — 「연결이 끊겼다」라고 말하지 않는다', () => {
    const v = recheckVerdictFromStockBalance({ reason: 'not_running' });
    expect(v.kind).toBe('unverified');
    expect(v.title).toContain('돌고 있지 않아');
    expect(v.detail).toContain('[시작]');
  });

  it('조회 실패는 «증권사가 말한 것» 만 적는다 — 예외 이름은 한 글자도 안 나간다', () => {
    const v = recheckVerdictFromStockBalance({
      reason: 'error: RuntimeError: EGW00123 접근토큰이 만료되었습니다',
    });
    expect(v.kind).toBe('unreachable');
    expect(v.detail).toContain('증권사가 알려 온 사유: EGW00123 접근토큰이 만료되었습니다');
    expect(v.detail).not.toContain('RuntimeError');
    expect(v.detail).not.toContain('error:');
    expect(v.detail).toContain('계좌 설정은 그대로입니다');
  });

  it('원문이 없는 회는 빈 「사유:」 를 만들지 않는다(§178)', () => {
    const v = recheckVerdictFromStockBalance({ reason: 'error: TimeoutError' });
    expect(v.kind).toBe('unreachable');
    expect(v.detail).not.toContain('사유');
    expect(v.detail).not.toContain('TimeoutError');
    // 점검표는 그대로 선다 — 사유가 없다고 안내까지 사라지면 안 된다.
    expect(v.detail).toContain('실행_증권사.bat');
    expect(v.detail).toContain('계좌 설정은 그대로입니다');
  });

  it('사유 한 줄은 코인 갈래와 «같은 한 벌» 이다', () => {
    // 같은 `error: …` 를 두 화면이 다르게 읽으면 같은 거절이 화면마다 다른 글자로 선다.
    const reason = 'error: RuntimeError: error_code=40300 IP not allowed';
    expect(stockRejectedSaidLine({ reason })).toBe(
      `
증권사가 알려 온 사유: ${balanceRejectedSaid({ reason })}`,
    );
    expect(stockRejectedSaidLine({ reason: 'not_running' })).toBe('');
    expect(stockRejectedSaidLine(null)).toBe('');
  });

  it('서버 사유를 못 받은 회차는 원문을 지어내지 않는다', () => {
    const v = recheckVerdictFromStockBalance(null);
    expect(v.title).toContain('핀큐AI 서버에 잔고를 물어보지 못했습니다');
    expect(v.detail).toContain('계좌 설정은 그대로입니다');
  });

  it('모르는 사유는 그대로 보여 준다', () => {
    const v = recheckVerdictFromStockBalance({ reason: 'brand_new_reason' });
    expect(v.detail).toContain('brand_new_reason');
  });
});

describe('주식 확인이 예외로 끝난 회 — 서버가 적어 보낸 사유를 버리지 않는다 (ᵈʳᵛ-h⁴ᵐ¹ᵍ′¹)', () => {
  // `getInstanceStockBalance` 는 `api/client.ts` 의 `request()` 라 2xx 가 아닌
  // 모든 응답을 이 꼴로 던진다(본문이 JSON 이 아니면 사유 없이 상태코드만).
  const thrown = (status: number, detail?: string) =>
    new Error(detail ? `API Error: ${status} — ${detail}` : `API Error: ${status}`);

  it('404 의 한국어를 앞에 세운다 — 종전에는 한 글자도 안 갔다', () => {
    const v = recheckVerdictFromStockBalanceError(
      thrown(404, '인스턴스를 찾을 수 없습니다.'),
      'stock',
    );
    expect(v.kind).toBe('unreachable');
    expect(v.detail.startsWith('인스턴스를 찾을 수 없습니다.')).toBe(true);
    // 종전 문장은 한 글자도 안 바꾼 채 뒤에 남는다.
    expect(v.detail).toContain(recheckVerdictFromStockBalance(null, 'stock').detail);
    expect(v.title).toBe(recheckVerdictFromStockBalance(null, 'stock').title);
  });

  it('DB 가 죽은 회의 503 한국어도 그대로 간다 (`db_outage_text`)', () => {
    const said = '요청을 처리하지 못했습니다. 서버가 데이터베이스 작업을 끝내지 못했습니다.';
    const v = recheckVerdictFromStockBalanceError(thrown(503, said));
    expect(v.detail.startsWith(said)).toBe(true);
    expect(v.detail).toContain(recheckVerdictFromStockBalance(null).detail);
  });

  // ★2026-09-24 조각 ᵈʳᵛ-h⁴ᵐ¹ᵍ′² — 바로 위 조각이 남긴 자리다★
  // 종전에는 「인증 만료」 **두 낱말**(`AUTH_EXPIRED_TEXT`)을 앞에 세우고 뒤 문장을
  // 그대로 두어서, 고객이 읽는 것은 문장이 아닌 조각 + 「잠시 후 다시 확인해
  // 주세요」라는 **틀린 안내**였다. 기다려도 세션은 안 풀린다.
  it('★인증이 끊긴 회에는 「잠시 후 다시」를 안 붙인다 — 기다려도 안 풀린다★', () => {
    const v = recheckVerdictFromStockBalanceError(new AuthExpiredError());
    expect(v.detail).toContain(NOT_LOGGED_IN_ACTION_TEXT);
    expect(v.detail).toContain('계좌 설정은 그대로입니다');
    expect(v.detail).not.toContain('잠시 후 다시');
    // 두 낱말 조각을 문장처럼 세우지 않는다.
    expect(v.detail.startsWith(AUTH_EXPIRED_TEXT)).toBe(false);
    // 거래소·증권사에 물어보지도 못한 회라 「응답을 받지 못했습니다」라 말하지 않는다.
    expect(v.title).toBe('로그인이 필요해 확인하지 못했습니다.');
    expect(v.kind).toBe(recheckVerdictFromStockBalance(null).kind);
  });

  it('토큰이 아예 없어 403 으로 막힌 회도 같은 말이다', () => {
    const v = recheckVerdictFromStockBalanceError(thrown(403, 'Not authenticated'));
    expect(v.detail).toContain(NOT_LOGGED_IN_ACTION_TEXT);
    expect(v.detail).not.toContain('잠시 후 다시');
    expect(v.detail).not.toContain('Not authenticated');
  });

  it('★증권사가 한 말이 아니다★ 서버 사유에 「증권사가 알려 온 사유」를 붙이지 않는다', () => {
    const v = recheckVerdictFromStockBalanceError(thrown(404, '인스턴스를 찾을 수 없습니다.'));
    expect(v.detail).not.toContain('증권사가 알려 온 사유');
  });

  it('닿지 못한 회는 종전과 한 글자도 같다 — 지어내지 않는다(§178)', () => {
    expect(recheckVerdictFromStockBalanceError(new Error('Network request failed'), 'stock'))
      .toEqual(recheckVerdictFromStockBalance(null, 'stock'));
  });

  it('사유 없는 상태코드는 종전 그대로 — 「API Error: 500」을 고객에게 읽히지 않는다', () => {
    const base = recheckVerdictFromStockBalance(null);
    expect(recheckVerdictFromStockBalanceError(thrown(500))).toEqual(base);
    expect(recheckVerdictFromStockBalanceError(thrown(502))).toEqual(base);
  });

  it('자산군 꼬리(국내 파생 안내)는 예외 갈래에서도 그대로 붙는다', () => {
    const v = recheckVerdictFromStockBalanceError(
      thrown(404, '인스턴스를 찾을 수 없습니다.'),
      'kr_futures',
    );
    expect(v.detail).toContain(recheckVerdictFromStockBalance(null, 'kr_futures').detail);
  });

  it('[연결 확인] 이 `catch` 에서 예외를 버리지 않는다 — 부르는 자리를 못 박는다', () => {
    const src = readFileSync(resolve(__dirname, '../..', 'app/(tabs)/instances.tsx'), 'utf8');
    expect(src).toMatch(/recheckVerdictFromStockBalanceError\(e, assetClass\)/);
  });
});
