import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  canVerifyOnCreate,
  connectButtonLabel,
  unverifiedVerdict,
  verdictFromCryptoBalance,
  balanceReasonBranch,
  balanceReadLine,
  canRecheckConnection,
  recheckVerdictFromCryptoBalance,
  balanceRejectedSaid,
  verdictFromCryptoBalanceError,
  recheckVerdictFromCryptoBalanceError,
} from './connectCheck';
import { NOT_LOGGED_IN_ACTION_TEXT } from './apiErrorText';
import { AuthExpiredError, AUTH_EXPIRED_TEXT } from './authExpired';

describe('canVerifyOnCreate — 등록 직후 읽기전용으로 확인할 수 있는 계좌', () => {
  it('실계좌 코인(국내·현물·선물)은 확인할 수 있다 — crypto-balance 가 답한다', () => {
    expect(canVerifyOnCreate('crypto', false)).toBe(true);
    expect(canVerifyOnCreate('spot', false)).toBe(true);
    expect(canVerifyOnCreate('futures', false)).toBe(true);
  });

  it('주식은 확인 경로가 없다 — stock-balance 는 가동 중인 계좌만 읽는다', () => {
    expect(canVerifyOnCreate('stock', false)).toBe(false);
    expect(canVerifyOnCreate('us_stock', false)).toBe(false);
  });

  it('모의 계좌는 물어볼 것이 없다 — 백엔드도 mock_adapter 로 되돌린다', () => {
    expect(canVerifyOnCreate('crypto', true)).toBe(false);
    expect(canVerifyOnCreate('futures', true)).toBe(false);
  });

  it('자산군을 모르면 확인한다고 하지 않는다', () => {
    expect(canVerifyOnCreate('', false)).toBe(false);
    expect(canVerifyOnCreate(undefined, false)).toBe(false);
  });
});

describe('connectButtonLabel — 버튼 글자는 하는 일 그대로', () => {
  it('확인하는 계좌만 「연결 확인」이라 적는다', () => {
    expect(connectButtonLabel('crypto', false)).toBe('연결 확인하고 추가');
  });

  it('확인하지 않는 계좌에는 「연결 확인」이라 쓰지 않는다', () => {
    expect(connectButtonLabel('stock', false)).toBe('인스턴스 추가');
    expect(connectButtonLabel('crypto', true)).toBe('인스턴스 추가');
  });
});

describe('unverifiedVerdict — 확인 경로가 없을 때', () => {
  it('무엇이 됐는지를 좁혀 적는다 — 「연결 완료」라 하지 않는다', () => {
    const v = unverifiedVerdict('stock', 'openapi', false);
    expect(v.kind).toBe('unverified');
    expect(v.title).toContain('연결은 아직 확인하지 않았습니다');
    expect(v.detail).toContain('인스턴스를 가동할 때');
  });

  it('국내주식 OCX 는 PC 의 HTS·브리지가 필요하다고 적는다', () => {
    const v = unverifiedVerdict('stock', 'ocx', false);
    expect(v.detail).toContain('HTS');
    expect(v.detail).toContain('폰에서는 확인할 수 없습니다');
  });

  it('모의는 등록만 하면 된다고 적는다', () => {
    const v = unverifiedVerdict('crypto', 'openapi', true);
    expect(v.detail).toContain('등록만 하면 됩니다');
  });
});

describe('verdictFromCryptoBalance — 백엔드가 실제로 내는 사유만 갈래로 둔다', () => {
  it('reason 이 없으면 거래소가 잔고를 돌려준 것 — 다만 주문 권한까지는 말하지 않는다', () => {
    const v = verdictFromCryptoBalance({ reason: null, total_krw: 1234567, holdings: [{}, {}] });
    expect(v.kind).toBe('verified');
    expect(v.title).toContain('실제로 연결됐습니다');
    expect(v.detail).toContain('1,234,567원');
    expect(v.detail).toContain('보유 코인 2종');
    expect(v.detail).toContain('주문 권한까지 있는지는');
  });

  it('잔고가 비어 있어도 0 원이라 지어내지 않는다', () => {
    const v = verdictFromCryptoBalance({ reason: null, total_krw: null, holdings: [] });
    expect(v.kind).toBe('verified');
    expect(v.detail).toContain('예수금·보유 코인 없음');
  });

  it('응답 자체를 못 받으면 확인됐다고 하지 않는다', () => {
    expect(verdictFromCryptoBalance(null).kind).toBe('unreachable');
    expect(verdictFromCryptoBalance(undefined).title).toContain('응답을 받지 못했습니다');
  });

  it('no_keys / no_adapter / error: 는 전부 계좌는 등록됐다고 먼저 적는다', () => {
    for (const reason of ['no_keys', 'no_adapter', 'error: AuthError']) {
      const v = verdictFromCryptoBalance({ reason });
      expect(v.kind).toBe('unreachable');
      expect(`${v.title}${v.detail}`).toContain('등록');
    }
  });

  it('mock_adapter 는 실패가 아니라 「안 물어봤다」다', () => {
    const v = verdictFromCryptoBalance({ reason: 'mock_adapter' });
    expect(v.kind).toBe('unverified');
    expect(v.detail).toContain('모의 어댑터');
  });

  it('unreadable_balance · no_quote 는 거래소가 답은 했다고 갈라 적는다', () => {
    for (const reason of ['unreadable_balance', 'no_quote']) {
      const v = verdictFromCryptoBalance({ reason });
      expect(v.kind).toBe('unreachable');
      expect(v.title).toContain('거래소가 답했지만');
    }
  });

  it('모르는 사유는 지어내지 않고 그 값을 그대로 보여 준다(§178)', () => {
    const v = verdictFromCryptoBalance({ reason: 'weird_new_reason' });
    expect(v.kind).toBe('unreachable');
    expect(v.detail).toContain('weird_new_reason');
  });
});

// ── 2026-09-07 조각 ⓒ-2 — 이미 등록해 둔 계좌를 목록에서 다시 확인하는 자리 ──

describe('balanceReasonBranch — 갈래는 한 벌이다(백엔드가 실제로 내는 값만)', () => {
  it('응답이 없으면 no_response — 키가 틀린 것과 섞지 않는다', () => {
    expect(balanceReasonBranch(null)).toBe('no_response');
    expect(balanceReasonBranch(undefined)).toBe('no_response');
  });

  it('reason 이 null 이면 ok — 거래소가 실제로 답한 것이다', () => {
    expect(balanceReasonBranch({ reason: null })).toBe('ok');
    expect(balanceReasonBranch({})).toBe('ok');
  });

  it('백엔드가 내는 사유가 각자의 갈래로 간다', () => {
    expect(balanceReasonBranch({ reason: 'mock_adapter' })).toBe('mock');
    expect(balanceReasonBranch({ reason: 'no_keys' })).toBe('no_keys');
    expect(balanceReasonBranch({ reason: 'no_adapter' })).toBe('no_adapter');
    expect(balanceReasonBranch({ reason: 'unreadable_balance' })).toBe('unreadable');
    expect(balanceReasonBranch({ reason: 'no_quote' })).toBe('unreadable');
    expect(balanceReasonBranch({ reason: 'error: AuthError' })).toBe('rejected');
  });

  it('모르는 사유는 unknown — 아는 갈래로 밀어 넣지 않는다(§178)', () => {
    expect(balanceReasonBranch({ reason: 'weird_new_reason' })).toBe('unknown');
  });
});

describe('balanceReadLine — 읽은 잔고를 적는 한 줄', () => {
  it('비어 있으면 0원을 지어내지 않고 「없음」이라 적는다', () => {
    expect(balanceReadLine({ reason: null })).toContain('예수금·보유 코인 없음');
  });

  it('금액·보유 종수를 그대로 적는다', () => {
    const line = balanceReadLine({ reason: null, total_krw: 1234567, holdings: [{}, {}] });
    expect(line).toContain('1,234,567');
    expect(line).toContain('보유 코인 2종');
  });
});

describe('canRecheckConnection — 목록에서 다시 확인할 수 있는 계좌', () => {
  it('실계좌 코인만 확인할 수 있다 — crypto-balance 가 답하는 자산군', () => {
    expect(canRecheckConnection('crypto', false)).toBe(true);
    expect(canRecheckConnection('spot', false)).toBe(true);
    expect(canRecheckConnection('futures', false)).toBe(true);
  });

  it('주식·해외주식·국내 선물옵션은 확인할 경로가 백엔드에 없다 — 버튼을 만들지 않는다', () => {
    expect(canRecheckConnection('stock', false)).toBe(false);
    expect(canRecheckConnection('us_stock', false)).toBe(false);
    // 폰 `AssetClass` 에는 국내 선물·옵션이 없지만 백엔드 목록은 그 계좌도 돌려준다
    // (PC 에서 만든 것). 표에 없는 값이 와도 코인으로 세지 않는다.
    expect(canRecheckConnection('kr_futures' as never, false)).toBe(false);
    expect(canRecheckConnection('kr_options' as never, false)).toBe(false);
    expect(canRecheckConnection('', false)).toBe(false);
    expect(canRecheckConnection(undefined, false)).toBe(false);
  });

  it('모의 계좌는 서버가 mock_adapter 로 되돌린다 — 물어볼 것이 없다', () => {
    expect(canRecheckConnection('crypto', true)).toBe(false);
    expect(canRecheckConnection('spot', true)).toBe(false);
  });

  it('등록 직후 판정과 같은 규칙이다 — 두 자리가 갈리지 않는다', () => {
    for (const ac of ['crypto', 'spot', 'futures', 'stock', 'us_stock'] as const) {
      for (const mock of [true, false]) {
        expect(canRecheckConnection(ac, mock)).toBe(canVerifyOnCreate(ac, mock));
      }
    }
  });
});

describe('recheckVerdictFromCryptoBalance — 이미 있는 계좌에 할 말', () => {
  it('잔고를 읽으면 「지금도 연결된다」고 말한다', () => {
    const v = recheckVerdictFromCryptoBalance({ reason: null, total_krw: 50000, holdings: [] });
    expect(v.kind).toBe('verified');
    expect(v.title).toContain('지금도');
    expect(v.detail).toContain('50,000');
  });

  it("★'확인됨' 의 범위를 넓히지 않는다★ 주문 권한까지 확인된 것이 아니라고 적는다", () => {
    const v = recheckVerdictFromCryptoBalance({ reason: null });
    expect(v.detail).toContain('주문 권한');
  });

  it('거래소가 키를 거절하면 전략을 켜도 주문이 안 나간다는 것까지 말한다', () => {
    const v = recheckVerdictFromCryptoBalance({ reason: 'error: AuthError' });
    expect(v.kind).toBe('unreachable');
    expect(v.detail).toContain('주문이 나가지 않습니다');
  });

  it('★방금 등록한 사람에게 하는 말을 쓰지 않는다★ 어느 갈래도 「등록됐습니다」라 하지 않는다', () => {
    const reasons = [null, 'mock_adapter', 'no_keys', 'no_adapter', 'unreadable_balance', 'no_quote', 'error: X', 'weird'];
    for (const reason of reasons) {
      const v = recheckVerdictFromCryptoBalance({ reason });
      expect(`${v.title}${v.detail}`).not.toContain('등록됐습니다');
      expect(`${v.title}${v.detail}`).not.toContain('등록되었습니다');
    }
    const none = recheckVerdictFromCryptoBalance(null);
    expect(`${none.title}${none.detail}`).not.toContain('등록됐습니다');
  });

  it('★확인이 실패해도 계좌를 바꾸지 않았다고 말한다(§178)★', () => {
    const none = recheckVerdictFromCryptoBalance(null);
    expect(none.kind).toBe('unreachable');
    expect(none.detail).toContain('그대로');
  });

  it('모의 계좌는 실패가 아니라 「확인할 것이 없다」다', () => {
    const v = recheckVerdictFromCryptoBalance({ reason: 'mock_adapter' });
    expect(v.kind).toBe('unverified');
    expect(v.title).toContain('확인할 것이 없습니다');
  });

  it('모르는 사유는 지어내지 않고 그 값을 그대로 보여 준다(§178)', () => {
    const v = recheckVerdictFromCryptoBalance({ reason: 'weird_new_reason' });
    expect(v.kind).toBe('unreachable');
    expect(v.detail).toContain('weird_new_reason');
  });

  it('갈래는 등록 직후와 한 벌이지만 문장은 다르다 — 같은 말을 두 자리에 복사하지 않았다', () => {
    for (const reason of [null, 'no_keys', 'error: AuthError']) {
      const a = verdictFromCryptoBalance({ reason });
      const b = recheckVerdictFromCryptoBalance({ reason });
      expect(b.kind).toBe(a.kind);
      expect(b.title).not.toBe(a.title);
    }
  });
});

describe('거절당한 회에 «거래소가 말한 사유» 를 적는다 (조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ¹ᵈ²ᵇ²′ᵃ¹ᵇ²ᵝ¹)', () => {
  const SAID = 'error: RuntimeError: error_code=40300 이 IP 에서는 사용할 수 없는 키입니다';

  it('원문만 꺼낸다 — 예외 이름은 한 글자도 안 나간다', () => {
    expect(balanceRejectedSaid({ reason: SAID })).toBe(
      'error_code=40300 이 IP 에서는 사용할 수 없는 키입니다',
    );
    expect(balanceRejectedSaid({ reason: SAID })).not.toContain('RuntimeError');
  });

  it('원문이 없는 회는 빈 문자열이다 — 종전과 한 글자도 같아야 한다', () => {
    expect(balanceRejectedSaid({ reason: 'error: AuthError' })).toBe('');
    expect(balanceRejectedSaid({ reason: 'no_keys' })).toBe('');
    expect(balanceRejectedSaid(null)).toBe('');
  });

  it('등록 직후·목록 두 자리 다 거래소가 말한 것을 옮긴다', () => {
    for (const v of [
      verdictFromCryptoBalance({ reason: SAID }),
      recheckVerdictFromCryptoBalance({ reason: SAID }),
    ]) {
      expect(v.kind).toBe('unreachable');
      expect(v.detail).toContain('error_code=40300');
      expect(v.detail).toContain('이 IP 에서는 사용할 수 없는 키입니다');
      expect(v.detail).not.toContain('RuntimeError');
      // 점검표는 지우지 않는다 — 사유가 있어도 무엇을 볼지는 그대로 알려 준다.
      expect(v.detail).toContain('자산 조회');
    }
  });

  it('원문이 없으면 문장이 종전 그대로다 — 빈 「사유:」 를 만들지 않는다', () => {
    for (const v of [
      verdictFromCryptoBalance({ reason: 'error: AuthError' }),
      recheckVerdictFromCryptoBalance({ reason: 'error: AuthError' }),
    ]) {
      expect(v.detail).not.toContain('거래소가 알려 온 사유');
      expect(v.detail.startsWith('계좌는 등록됐습니다') ||
             v.detail.startsWith('이대로면')).toBe(true);
    }
  });
});

describe('확인이 예외로 끝난 회 — 서버가 적어 보낸 사유를 버리지 않는다 (ᵈʳᵛ-h⁴ᵐ¹ᵍ′)', () => {
  // `getInstanceCryptoBalance` 는 `api/client.ts` 의 `request()` 라 2xx 가 아닌
  // 모든 응답을 이 꼴로 던진다(본문이 JSON 이 아니면 사유 없이 상태코드만).
  const thrown = (status: number, detail?: string) =>
    new Error(detail ? `API Error: ${status} — ${detail}` : `API Error: ${status}`);

  it('404 의 한국어를 앞에 세운다 — 종전에는 한 글자도 안 갔다', () => {
    const v = verdictFromCryptoBalanceError(thrown(404, '인스턴스를 찾을 수 없습니다.'));
    expect(v.kind).toBe('unreachable');
    expect(v.detail.startsWith('인스턴스를 찾을 수 없습니다.')).toBe(true);
    // 종전 문장은 한 글자도 안 바꾼 채 뒤에 남는다.
    expect(v.detail).toContain(verdictFromCryptoBalance(null).detail);
    expect(v.title).toBe(verdictFromCryptoBalance(null).title);
  });

  it('DB 가 죽은 회의 503 한국어도 그대로 간다 (`db_outage_text`)', () => {
    const said = '요청을 처리하지 못했습니다. 서버가 데이터베이스 작업을 끝내지 못했습니다.';
    const v = recheckVerdictFromCryptoBalanceError(thrown(503, said));
    expect(v.detail.startsWith(said)).toBe(true);
    expect(v.detail).toContain(recheckVerdictFromCryptoBalance(null).detail);
  });

  it('★거래소가 한 말이 아니다★ 서버 사유에 「거래소가 알려 온 사유」를 붙이지 않는다', () => {
    const v = verdictFromCryptoBalanceError(thrown(400, '코인(crypto)·글로벌 거래소(spot/futures) 인스턴스만 지원합니다.'));
    expect(v.detail).not.toContain('거래소가 알려 온 사유');
  });

  it('닿지 못한 회는 종전과 한 글자도 같다 — 지어내지 않는다(§178)', () => {
    expect(verdictFromCryptoBalanceError(new Error('Network request failed')))
      .toEqual(verdictFromCryptoBalance(null));
  });

  it('타임아웃 두 문장은 사유가 아니라 «모름» 이라 안 싣는다', () => {
    for (const msg of [
      '서버가 응답하지 않습니다 (110초 대기). 서버가 절전에서 깨어나는 중일 수 있습니다.',
      '서버가 20초 안에 응답하지 않았습니다. 요청이 처리됐을 수도 있으니 확인해 주세요.',
    ]) {
      expect(recheckVerdictFromCryptoBalanceError(new Error(msg)))
        .toEqual(recheckVerdictFromCryptoBalance(null));
    }
  });

  it('본문이 JSON 이 아니어서 사유가 없는 회는 종전 그대로다', () => {
    const base = verdictFromCryptoBalance(null);
    expect(verdictFromCryptoBalanceError(thrown(500))).toEqual(base);
    expect(verdictFromCryptoBalanceError(thrown(502))).toEqual(base);
    expect(verdictFromCryptoBalanceError(null)).toEqual(base);
  });

  it('두 자리가 전부 이 한 벌을 쓴다 — `catch {` 로 예외를 버리지 않는다', () => {
    for (const f of ['../../app/instance-add.tsx', '../../app/(tabs)/instances.tsx']) {
      const src = readFileSync(resolve(__dirname, f), 'utf-8');
      expect(src).toMatch(/VerdictFromCryptoBalanceError\(e\)|verdictFromCryptoBalanceError\(e\)/);
    }
  });
});

describe('★인증이 끊긴 회 — 「잠시 후 다시」는 틀린 안내다★ (ᵈʳᵛ-h⁴ᵐ¹ᵍ′²)', () => {
  const thrown = (status: number, detail?: string) =>
    new Error(detail ? `API Error: ${status} — ${detail}` : `API Error: ${status}`);

  it('「다시 확인」 — 「인증 만료」 두 낱말 대신 할 일을 적는다', () => {
    const v = recheckVerdictFromCryptoBalanceError(new AuthExpiredError());
    expect(v.detail).toContain(NOT_LOGGED_IN_ACTION_TEXT);
    expect(v.detail).toContain('계좌 설정은 그대로입니다');
    expect(v.detail).not.toContain('잠시 후 다시');
    expect(v.detail.startsWith(AUTH_EXPIRED_TEXT)).toBe(false);
    expect(v.title).toBe('로그인이 필요해 확인하지 못했습니다.');
  });

  it('등록 직후 확인 — 우리 서버가 막은 회에 고객더러 제 거래소 키를 뒤지라 하지 않는다', () => {
    const v = verdictFromCryptoBalanceError(thrown(403, 'Not authenticated'));
    expect(v.detail).toContain(NOT_LOGGED_IN_ACTION_TEXT);
    expect(v.detail).not.toContain('IP 허용');
    expect(v.detail).not.toContain('API 키/시크릿');
    expect(v.detail).not.toContain('Not authenticated');
  });

  it('인증이 아닌 회는 한 글자도 안 바뀐다 — 503 은 종전 그대로 앞에 세운다', () => {
    const said = '요청을 처리하지 못했습니다. 서버가 데이터베이스 작업을 끝내지 못했습니다.';
    const v = recheckVerdictFromCryptoBalanceError(thrown(503, said));
    expect(v.detail.startsWith(said)).toBe(true);
    expect(v.detail).toContain(recheckVerdictFromCryptoBalance(null).detail);
  });
});
