/**
 * 모의투자 계좌 되돌리기가 예외로 끝난 회 — 조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ²ᵃ¹.
 *
 * ★무엇을 못질하는가★ 「모른다」와 「분명히 실패했다」가 갈리는 자리다.
 * 갈래가 무너지면 되돌아간 계좌를 「초기화 실패」로 읽게 되고(§178), 반대로
 * 서버가 분명히 거절한 회에 없는 불확실을 씌우게 된다.
 */
import { describe, it, expect } from 'vitest';
import {
  mockResetThrownAlert,
  MOCK_RESET_TITLE_ERROR,
  MOCK_RESET_TITLE_UNKNOWN,
} from './mockResetThrown';
import {
  MOCK_RESET_REREAD_FAILED,
  MOCK_RESET_REREAD_OK,
  MOCK_RESET_WHERE,
  mockResetUnknownText,
  mockResetVerdict,
} from './mockResetVerdict';

/** 이 파일이 재는 것은 «갈래»다 — 가리킬 곳은 아무 화면이나 한 벌로 고정한다. */
const WHERE = 'mockTrading' as const;
const UNKNOWN = mockResetUnknownText(WHERE);
import { NETWORK_FAIL_REASON, NETWORK_FAIL_RETRY_ADVICE } from './apiErrorText';
import { noResendTimeoutText } from './requestResend';

const TIMEOUT_MSG =
  '서버가 응답하지 않습니다 (110초 대기). 서버가 절전에서 깨어나는 중일 수 있습니다.';

describe('되돌리기 — 답을 못 받은 회', () => {
  it('실패를 단정하지 않는다', () => {
    const v = mockResetThrownAlert(new Error('Network request failed'), WHERE);
    expect(v.known).toBe(false);
    expect(v.title).toBe(MOCK_RESET_TITLE_UNKNOWN);
    expect(v.title).not.toContain('실패');
    // 「연결하지 못했다」는 관측한 사실이라 남아도 된다 — 단정하면 안 되는 것은
    // 「되돌리지 못했다」 쪽이다.
    expect(v.body).not.toContain('초기화하지 못했습니다');
    expect(v.body).not.toContain('되돌리지 못했습니다');
  });

  it('관측한 사실(연결이 안 섰다)과 확인할 곳을 함께 적는다', () => {
    const v = mockResetThrownAlert(new Error('Network request failed'), WHERE);
    expect(v.body).toContain(NETWORK_FAIL_REASON);
    expect(v.body).toContain(UNKNOWN);
  });

  it('「잠시 후 다시 시도해 주세요」를 확인 안내와 나란히 적지 않는다', () => {
    const v = mockResetThrownAlert(new Error('Network request failed'), WHERE);
    expect(v.body).not.toContain(NETWORK_FAIL_RETRY_ADVICE);
  });

  it('TypeError 접두사가 붙어 와도 같은 갈래다', () => {
    expect(mockResetThrownAlert(new Error('TypeError: Network request failed'), WHERE).known).toBe(false);
  });
});

describe('되돌리기 — 타임아웃', () => {
  it('모름으로 가르고, 몇 초 기다렸는지는 받은 말 그대로 싣는다', () => {
    const v = mockResetThrownAlert(new Error(TIMEOUT_MSG), WHERE);
    expect(v.known).toBe(false);
    expect(v.title).toBe(MOCK_RESET_TITLE_UNKNOWN);
    expect(v.body).toContain('110초 대기');
    expect(v.body).toContain(UNKNOWN);
  });

  // ★이 화면이 «실제로» 받는 타임아웃 문장은 위가 아니다 (2026-09-20, 조각 ᵈʳᵛ-k)★
  // 되돌리기는 `POST /api/instances/{id}/reset-mock` 이고, 그 요청은
  // `isResendSafe` 가 아니라고 해서 **다시 보내지 않는다** — 즉 콜드스타트 재시도
  // 갈래(`110초 대기`)에 구조적으로 닿지 못한다. 위 시험만 있던 동안 이 자리는
  // 타임아웃을 전부 「초기화 실패」로 단정했다.
  it('★재전송하지 않고 끝낸 회(이 화면이 실제로 받는 꼴)도 모름이다★', () => {
    const v = mockResetThrownAlert(new Error(noResendTimeoutText(20_000)), WHERE);
    expect(v.known).toBe(false);
    expect(v.title).toBe(MOCK_RESET_TITLE_UNKNOWN);
    expect(v.title).not.toBe(MOCK_RESET_TITLE_ERROR);
    expect(v.body).toContain(UNKNOWN);
  });
});

describe('되돌리기 — 사유 없는 회', () => {
  it('상태코드만 온 500 은 모름이고, 그 숫자는 남긴다', () => {
    const v = mockResetThrownAlert(new Error('API Error: 500'), WHERE);
    expect(v.known).toBe(false);
    expect(v.title).toBe(MOCK_RESET_TITLE_UNKNOWN);
    expect(v.body).toContain(UNKNOWN);
    expect(v.body).toContain('(500)');
  });

  it('메시지가 아예 없는 예외도 모름이다', () => {
    for (const e of [new Error(''), null, undefined, {}]) {
      const v = mockResetThrownAlert(e, WHERE);
      expect(v.known).toBe(false);
      expect(v.body).toBe(UNKNOWN);
    }
  });
});

describe('되돌리기 — 서버가 사유를 준 회는 종전 그대로다(§178)', () => {
  it('400 거절은 실패가 맞다 — 없는 불확실을 씌우지 않는다', () => {
    const v = mockResetThrownAlert(
      new Error('API Error: 400 — 모의투자 계좌만 초기화할 수 있습니다.'), WHERE
    );
    expect(v.known).toBe(true);
    expect(v.title).toBe(MOCK_RESET_TITLE_ERROR);
    expect(v.body).toBe('모의투자 계좌만 초기화할 수 있습니다.');
    expect(v.body).not.toContain(UNKNOWN);
  });

  it('로그인이 끊긴 회도 서버가 답한 것이다', () => {
    const v = mockResetThrownAlert(new Error('API Error: 401 — Not authenticated'), WHERE);
    expect(v.known).toBe(true);
    expect(v.title).toBe(MOCK_RESET_TITLE_ERROR);
    expect(v.body).toContain('로그인');
  });
});

describe('«모름» 문장은 한 벌이다', () => {
  it('200 응답의 모름 갈래와 예외 갈래가 같은 말을 쓴다', () => {
    // 베껴 두면 문장을 고친 날 두 곳이 조용히 갈라진다.
    expect(mockResetVerdict({}, WHERE).text).toBe(UNKNOWN);
    expect(mockResetThrownAlert(new Error(''), WHERE).body).toBe(UNKNOWN);
  });

  it('제목은 화면이 이미 쓰던 두 말 그대로다', () => {
    expect(MOCK_RESET_TITLE_ERROR).toBe('초기화 실패');
    expect(MOCK_RESET_TITLE_UNKNOWN).toBe('초기화 결과');
  });
});

// ── 알림을 띄우기 직전에 «다시 읽었는가» ─────────────────────────────────────
// (2026-09-20, 조각 cpn-b6a4y2a''1a2) 「어디를 보라」는 말은 그 칸이 **지금 값**일
// 때만 참이다. 모의투자 화면은 다시 읽기를 기다리지도 않았고, 인스턴스 탭은
// 기다리기는 했으나 실패를 몰랐다(실패하면 목록이 비어 그 카드가 사라진다).
describe('되돌리기 «모름» — 다시 읽기 결과를 문구가 안다', () => {
  it('안 재 본 회는 종전 문장 그대로다 — 없는 것을 지어내 말하지 않는다', () => {
    const v = mockResetThrownAlert(new Error('Network request failed'), WHERE);
    expect(v.body).toContain(MOCK_RESET_WHERE[WHERE]);
    expect(v.body).not.toContain(MOCK_RESET_REREAD_OK);
    expect(v.body).not.toContain(MOCK_RESET_REREAD_FAILED);
  });

  it('다시 읽은 회는 그 사실을 적고, 가리키는 칸은 그대로다', () => {
    const v = mockResetThrownAlert(new Error('Network request failed'), WHERE, 'ok');
    expect(v.body).toContain(MOCK_RESET_REREAD_OK);
    expect(v.body).toContain(MOCK_RESET_WHERE[WHERE]);
    // 답을 못 받은 사유는 그대로 남는다 — 되돌아갔는지는 여전히 모른다.
    expect(v.body).toContain(NETWORK_FAIL_REASON);
    expect(v.known).toBe(false);
  });

  it('못 읽은 회는 **칸을 가리키지 않는다** — 낡았을 수 있는 숫자를 보라고 하지 않는다', () => {
    const v = mockResetThrownAlert(new Error('Network request failed'), WHERE, 'failed');
    expect(v.body).toContain(MOCK_RESET_REREAD_FAILED);
    expect(v.body).not.toContain(MOCK_RESET_WHERE[WHERE]);
  });

  it('타임아웃 갈래도 같은 한 벌을 지난다', () => {
    const ok = mockResetThrownAlert(new Error(TIMEOUT_MSG), WHERE, 'ok');
    expect(ok.body).toContain(MOCK_RESET_REREAD_OK);
    const bad = mockResetThrownAlert(new Error(TIMEOUT_MSG), WHERE, 'failed');
    expect(bad.body).toContain(MOCK_RESET_REREAD_FAILED);
    expect(bad.body).not.toContain(MOCK_RESET_WHERE[WHERE]);
  });

  it('사유 없는 500 갈래도 같은 한 벌을 지난다', () => {
    const bad = mockResetThrownAlert(new Error('API Error: 500'), WHERE, 'failed');
    expect(bad.title).toBe(MOCK_RESET_TITLE_UNKNOWN);
    expect(bad.body).toContain(MOCK_RESET_REREAD_FAILED);
  });

  it('★서버가 사유를 준 회는 한 글자도 안 바뀐다★ 다시 읽지 않으므로 그 말도 없다', () => {
    const err: any = new Error('실계좌는 되돌릴 수 없습니다.');
    err.reason = '실계좌는 되돌릴 수 없습니다.';
    const before = mockResetThrownAlert(err, WHERE);
    expect(before.known).toBe(true);
    expect(before.title).toBe(MOCK_RESET_TITLE_ERROR);
    expect(before.body).not.toContain(MOCK_RESET_REREAD_OK);
    expect(before.body).not.toContain(MOCK_RESET_REREAD_FAILED);
  });

  it('`{ok:false}` 본문(사유 없음)도 같은 한 벌을 지난다', () => {
    expect(mockResetVerdict({ ok: false }, WHERE, 'ok').text).toContain(MOCK_RESET_REREAD_OK);
    const bad = mockResetVerdict({ ok: false }, WHERE, 'failed');
    expect(bad.text).toContain(MOCK_RESET_REREAD_FAILED);
    expect(bad.text).not.toContain(MOCK_RESET_WHERE[WHERE]);
  });

  it('서버가 사유를 준 `{ok:false}` 는 다시 읽기와 무관하게 그 사유 그대로다', () => {
    const v = mockResetVerdict({ ok: false, message: '가동 중에는 되돌릴 수 없습니다.' }, WHERE, 'failed');
    expect(v.text).toBe('되돌리지 못했습니다 — 가동 중에는 되돌릴 수 없습니다.');
  });

  it('되돌아간 회(`ok:true`)의 문장은 한 글자도 안 바뀐다', () => {
    const a = mockResetVerdict({ ok: true }, WHERE);
    const b = mockResetVerdict({ ok: true }, WHERE, 'failed');
    expect(b.text).toBe(a.text);
    expect(b.reset).toBe(true);
  });
});
