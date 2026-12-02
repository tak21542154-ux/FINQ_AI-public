import { describe, it, expect } from 'vitest';
import { NETWORK_FAIL_TEXT } from './apiErrorText';
import {
  HOLDINGS_SCAN_BLOCKED_NO_REASON,
  conditionEditorErrorText,
  conditionScanErrorText,
  holdingsScanBlockedNote,
} from './conditionScanErrorText';

const FALLBACK = '조건검색을 실행하지 못했습니다';

describe('conditionScanErrorText — 서버가 사유를 준 갈래(종전에 버리던 것)', () => {
  it('503 — 백엔드가 갈라 보낸 문장을 그대로 싣는다', () => {
    // 백엔드 `data_source_error_message()` 가 실제로 만드는 꼴이다.
    const detail =
      '조건검색을 실행하지 못했습니다. 시세 제공처가 제한 시간 안에 답하지 않았습니다. ' +
      '고객님 설정 문제가 아닙니다. 조건식 검증은 통과했습니다 — 잠시 후 다시 시도해 주세요.';
    expect(conditionScanErrorText(new Error(`API Error: 503 — ${detail}`), FALLBACK)).toBe(detail);
  });

  it('503 — 「조건식 검증은 통과했습니다」가 폰 화면까지 살아 온다', () => {
    const out = conditionScanErrorText(
      new Error('API Error: 503 — 조건검색을 실행하지 못했습니다. 조건식 검증은 통과했습니다 — 잠시 후 다시 시도해 주세요.'),
      FALLBACK,
    );
    expect(out).toContain('조건식 검증은 통과했습니다');
  });

  it('400 — 고객이 넣은 값을 짚어 주는 문장을 뭉개지 않는다', () => {
    const detail = "조건식 'RSI 반등' 에 규칙이 없습니다";
    expect(conditionScanErrorText(new Error(`API Error: 400 — ${detail}`), FALLBACK)).toBe(detail);
    expect(conditionScanErrorText(new Error(`API Error: 400 — ${detail}`), FALLBACK)).not.toContain(
      '서버 검증을 통과하지 못했습니다',
    );
  });

  it('404 — 서버가 준 사유가 있으면 그것을 쓴다', () => {
    expect(conditionScanErrorText(new Error('API Error: 404 — 존재하지 않는 프리셋: rsi_x'), FALLBACK)).toBe(
      '존재하지 않는 프리셋: rsi_x',
    );
  });
});

describe('conditionScanErrorText — 사유 없이 상태코드만 온 갈래(종전 문장 그대로)', () => {
  it('503', () => {
    expect(conditionScanErrorText(new Error('API Error: 503'), FALLBACK)).toBe(
      '조건검색에 필요한 시세(일봉)를 서버가 받지 못했습니다. 잠시 후 다시 시도해 주세요.',
    );
  });

  it('404', () => {
    expect(conditionScanErrorText(new Error('API Error: 404'), FALLBACK)).toBe(
      '조건식을 찾을 수 없습니다. 목록을 새로고침해 주세요.',
    );
  });

  it('400', () => {
    expect(conditionScanErrorText(new Error('API Error: 400'), FALLBACK)).toBe(
      '조건식이 서버 검증을 통과하지 못했습니다.',
    );
  });

  it('표에 없는 코드는 사유를 지어내지 않고 fallback 뒤에 코드를 남긴다', () => {
    expect(conditionScanErrorText(new Error('API Error: 500'), FALLBACK)).toBe(`${FALLBACK} (500)`);
  });
});

describe('conditionScanErrorText — 인증 갈래', () => {
  it('client.ts 가 401 에 던지는 「인증 만료」', () => {
    expect(conditionScanErrorText(new Error('인증 만료'), FALLBACK)).toBe('로그인이 필요합니다.');
  });

  it('상태코드 401 도 같은 말', () => {
    expect(conditionScanErrorText(new Error('API Error: 401'), FALLBACK)).toBe('로그인이 필요합니다.');
  });

  it('★사유에 「인증」이 섞였다고 로그인하라고 하지 않는다★ — 거짓 안내가 된다', () => {
    const detail = '거래소 인증 서버가 응답하지 않습니다';
    expect(conditionScanErrorText(new Error(`API Error: 503 — ${detail}`), FALLBACK)).toBe(detail);
  });
});

describe('conditionScanErrorText — 상태코드를 부분 일치로 세지 않는다', () => {
  it('사유에 든 숫자를 상태코드로 오인하지 않는다', () => {
    const detail = '조건식 규칙 값이 404 로 되어 있어 계산할 수 없습니다';
    // 종전 판정(`includes('404')`)이라면 「조건식을 찾을 수 없습니다」로 갔을 자리다.
    expect(conditionScanErrorText(new Error(`API Error: 400 — ${detail}`), FALLBACK)).toBe(detail);
  });
});

describe('conditionScanErrorText — 서버에 닿지도 못한 갈래는 apiErrorText 한 벌에 맡긴다', () => {
  it('Network request failed 를 영어로 내보내지 않는다', () => {
    expect(conditionScanErrorText(new TypeError('Network request failed'), FALLBACK)).toBe(NETWORK_FAIL_TEXT);
  });

  it('메시지가 없으면 fallback 만 싣는다 — 지어내지 않는다', () => {
    expect(conditionScanErrorText(new Error(''), FALLBACK)).toBe(FALLBACK);
    expect(conditionScanErrorText(null, FALLBACK)).toBe(FALLBACK);
  });

  it('상태코드 꼴이 아닌 우리 말은 받은 그대로', () => {
    expect(conditionScanErrorText(new Error('요청이 제한 시간을 넘었습니다'), FALLBACK)).toBe(
      '요청이 제한 시간을 넘었습니다',
    );
  });
});

// ── 조건식 편집기(저장·삭제) — 종전에는 제 판정 한 벌이 사유를 덮었다 ──────────
describe('conditionEditorErrorText — 서버가 짚어 준 자리를 뭉개지 않는다', () => {
  const SAVE = '조건식을 저장하지 못했습니다';

  it('400 — 「규칙 #2: 지원하지 않는 지표」를 그대로 싣는다', () => {
    const detail = "규칙 #2: 지원하지 않는 지표 'xyz'";
    const out = conditionEditorErrorText(new Error(`API Error: 400 — ${detail}`), SAVE);
    expect(out).toBe(detail);
    // 종전 문장으로 덮지 않는다 — 몇 번째 규칙인지가 여기서 지워졌다.
    expect(out).not.toContain('지표·연산자·값을 확인해 주세요');
  });

  it('404 — 서버가 준 사유가 있으면 그것을 쓴다', () => {
    expect(
      conditionEditorErrorText(new Error('API Error: 404 — 조건식을 찾을 수 없습니다'), SAVE),
    ).toBe('조건식을 찾을 수 없습니다');
  });

  it("사유에 '400' 이 섞였다는 이유로 400 으로 읽지 않는다", () => {
    const detail = "규칙 #1: 지원하지 않는 지표 'ma400'";
    expect(conditionEditorErrorText(new Error(`API Error: 500 — ${detail}`), SAVE)).toBe(detail);
  });

  it("사유에 '인증' 이 섞였다는 이유로 로그인하라고 하지 않는다", () => {
    const detail = '규칙 #1: 인증지표는 지원하지 않습니다';
    expect(conditionEditorErrorText(new Error(`API Error: 400 — ${detail}`), SAVE)).toBe(detail);
  });

  it('401 · 인증 만료 — 로그인이 필요하다고 말한다', () => {
    expect(conditionEditorErrorText(new Error('API Error: 401'), SAVE)).toBe('로그인이 필요합니다.');
    expect(conditionEditorErrorText(new Error('인증 만료'), SAVE)).toBe('로그인이 필요합니다.');
  });

  it('사유 없이 상태코드만 온 갈래는 편집기가 원래 쓰던 문장 그대로', () => {
    expect(conditionEditorErrorText(new Error('API Error: 400'), SAVE)).toBe(
      '조건식이 서버 검증을 통과하지 못했습니다. 지표·연산자·값을 확인해 주세요.',
    );
    expect(conditionEditorErrorText(new Error('API Error: 404'), SAVE)).toBe(
      '조건식을 찾을 수 없습니다. 목록을 새로고침해 주세요.',
    );
  });

  it('503 — 스캔 문장(「조건검색에 필요한 시세(일봉)」)을 저장 실패에 쓰지 않는다', () => {
    const out = conditionEditorErrorText(new Error('API Error: 503'), SAVE);
    expect(out).not.toContain('조건검색에 필요한 시세');
    expect(out).toBe(`${SAVE} (503)`);
  });

  it('서버에 닿지도 못한 갈래는 영어를 그대로 싣지 않는다', () => {
    expect(conditionEditorErrorText(new Error('Network request failed'), SAVE)).toBe(NETWORK_FAIL_TEXT);
  });
});

describe("holdingsScanBlockedNote — '내 보유종목' 스캔이 보내지지도 못한 회 (조각 ᵈʳᵛ-h⁴ᵇ)", () => {
  const NET = new Error('Network request failed');

  it('★사유를 한 마디도 못 얻으면 종전 문장을 글자 하나 안 바꾼다★', () => {
    expect(holdingsScanBlockedNote(NET, NET)).toBe(
      '보유종목을 불러오지 못해 이번 스캔을 실행하지 않았습니다. 잠시 후 다시 시도해 주세요.',
    );
    expect(holdingsScanBlockedNote(NET, NET)).toBe(HOLDINGS_SCAN_BLOCKED_NO_REASON);
  });

  it('세션이 풀린 회에는 「잠시 후 다시 시도」가 아니라 로그인을 말한다', () => {
    const out = holdingsScanBlockedNote(new Error('인증 만료'), new Error('인증 만료'));
    expect(out).toBe('보유종목을 불러오지 못해 이번 스캔을 실행하지 않았습니다 — 로그인이 필요합니다.');
    expect(out).not.toContain('잠시 후 다시 시도');
  });

  it('401 로 거절된 회도 같은 말을 한다(상태코드 꼴)', () => {
    expect(holdingsScanBlockedNote(new Error('API Error: 401'), NET)).toBe(
      '보유종목을 불러오지 못해 이번 스캔을 실행하지 않았습니다 — 로그인이 필요합니다.',
    );
  });

  it('서버가 제 말로 준 사유는 그대로 싣는다', () => {
    expect(
      holdingsScanBlockedNote(new Error('API Error: 403 — 구독이 만료되어 보유를 조회할 수 없습니다.'), NET),
    ).toBe(
      '보유종목을 불러오지 못해 이번 스캔을 실행하지 않았습니다 — 구독이 만료되어 보유를 조회할 수 없습니다.',
    );
  });

  it('한쪽만 사유를 들고 온 회에는 그쪽 사유를 싣는다', () => {
    expect(holdingsScanBlockedNote(NET, new Error('API Error: 401'))).toBe(
      '보유종목을 불러오지 못해 이번 스캔을 실행하지 않았습니다 — 로그인이 필요합니다.',
    );
  });

  it('★스캔 상태코드 표를 끌어다 쓰지 않는다★ 실패한 것은 보유 조회이지 스캔이 아니다', () => {
    const out = holdingsScanBlockedNote(new Error('API Error: 503'), new Error('API Error: 503'));
    expect(out).not.toContain('조건검색에 필요한 시세');
    expect(out).toBe(HOLDINGS_SCAN_BLOCKED_NO_REASON);
  });
});
