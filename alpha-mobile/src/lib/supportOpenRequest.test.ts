// 「고객 게시판을 열어 달라」 쪽지 — 한 번 쓰고 버린다. (조각 ⓐ-2)
//
// ★무엇을 잰다고 주장하는가★ 쪽지의 **규칙**만이다. 실제로 오류 화면이 그려지고 →
// `retry()` 가 일어나고 → 다시 뜬 트리가 `/support` 로 가는 **왕복**은 여기서 못 잰다
// (폰에는 컴포넌트 테스트 판이 없다 — `vitest.config.mts` 가 `src/lib/**` 만 읽는다).
import { describe, it, expect, beforeEach } from 'vitest';
import {
  requestSupportBoard,
  takeSupportBoardRequest,
  hasPendingSupportBoardRequest,
  clearSupportBoardRequest,
  SUPPORT_OPEN_REQUEST_MAX_AGE_MS,
  SUPPORT_BOARD_PATH,
  SUPPORT_BOARD_WRITE_HREF,
  SUPPORT_WRITE_PARAM,
  supportOpensWrite,
} from './supportOpenRequest';

const NOW = 1_757_000_000_000;

beforeEach(() => {
  clearSupportBoardRequest();
});

describe('supportOpenRequest', () => {
  it('남긴 적이 없으면 집히지 않는다 — 안 부른 게시판이 열리면 안 된다', () => {
    expect(hasPendingSupportBoardRequest()).toBe(false);
    expect(takeSupportBoardRequest(NOW)).toBe(false);
  });

  it('남기면 집힌다', () => {
    requestSupportBoard(NOW);
    expect(hasPendingSupportBoardRequest()).toBe(true);
    expect(takeSupportBoardRequest(NOW)).toBe(true);
  });

  it('★한 번 쓰고 버린다★ 집은 뒤에는 남지 않는다', () => {
    requestSupportBoard(NOW);
    expect(takeSupportBoardRequest(NOW)).toBe(true);
    expect(hasPendingSupportBoardRequest()).toBe(false);
    expect(takeSupportBoardRequest(NOW)).toBe(false);
  });

  it('3분이 지나면 무효다 — 뒤늦게 살아나 엉뚱한 때에 열리지 않는다', () => {
    requestSupportBoard(NOW);
    expect(takeSupportBoardRequest(NOW + SUPPORT_OPEN_REQUEST_MAX_AGE_MS + 1)).toBe(false);
  });

  it('딱 3분은 아직 유효하다(경계)', () => {
    requestSupportBoard(NOW);
    expect(takeSupportBoardRequest(NOW + SUPPORT_OPEN_REQUEST_MAX_AGE_MS)).toBe(true);
  });

  it('★오래된 쪽지도 집으면서 지운다★ 안 지우면 다음 번에 되살아난다', () => {
    requestSupportBoard(NOW);
    expect(takeSupportBoardRequest(NOW + SUPPORT_OPEN_REQUEST_MAX_AGE_MS + 1)).toBe(false);
    expect(hasPendingSupportBoardRequest()).toBe(false);
    // 그 직후 «제때» 물어도 살아나지 않는다.
    expect(takeSupportBoardRequest(NOW)).toBe(false);
  });

  it('폰 시계가 앞서 있어도 방금 남긴 쪽지를 버리지 않는다', () => {
    requestSupportBoard(NOW);
    expect(takeSupportBoardRequest(NOW - 60_000)).toBe(true);
  });

  it('유효기간을 밖에서 좁힐 수 있다 — 기본값에만 기대지 않는다', () => {
    requestSupportBoard(NOW);
    expect(takeSupportBoardRequest(NOW + 1_000, { maxAgeMs: 500 })).toBe(false);
  });

  it('두 번 누르면 나중에 누른 시각이 남는다 — 먼저 것이 만료를 당기지 않는다', () => {
    requestSupportBoard(NOW);
    requestSupportBoard(NOW + SUPPORT_OPEN_REQUEST_MAX_AGE_MS);
    expect(takeSupportBoardRequest(NOW + SUPPORT_OPEN_REQUEST_MAX_AGE_MS + 10)).toBe(true);
  });

  it('버리면 집히지 않는다', () => {
    requestSupportBoard(NOW);
    clearSupportBoardRequest();
    expect(takeSupportBoardRequest(NOW)).toBe(false);
  });
});

// ── 「어디로 보낼 것인가」 — 목록이 아니라 «글쓰기가 열린» 게시판 (조각 ⓐ-2ᵐᵒᵇ²ᵇ¹)
//
// ★무엇을 잰다고 주장하는가★ 보낼 곳과 그 칸을 읽는 **규칙**만이다. 실제로 화면이
// 글쓰기로 열리는 것은 여기서 못 잰다(폰에 컴포넌트 테스트 판이 0건).
describe('SUPPORT_BOARD_WRITE_HREF — 크래시에서 온 고객이 도착하는 곳', () => {
  it('경로는 게시판 그대로다', () => {
    expect(SUPPORT_BOARD_WRITE_HREF.pathname).toBe('/support');
    expect(SUPPORT_BOARD_PATH).toBe('/support');
  });

  it('★목록이 아니라 글쓰기다★ 「열어 달라」 칸을 실어 보낸다', () => {
    expect(SUPPORT_BOARD_WRITE_HREF.params).toEqual({ write: '1' });
  });

  it('보내는 값과 읽는 규칙이 서로 맞는다 — 둘이 따로 놀면 여기서 깨진다', () => {
    expect(
      supportOpensWrite(
        (SUPPORT_BOARD_WRITE_HREF.params as Record<string, string>)[SUPPORT_WRITE_PARAM],
      ),
    ).toBe(true);
  });
});

describe('supportOpensWrite — 실려 온 글자를 그대로 믿지 않는다(§178)', () => {
  it('약속한 한 글자만 참이다', () => {
    expect(supportOpensWrite('1')).toBe(true);
    expect(supportOpensWrite(' 1 ')).toBe(true);
  });

  it('그 밖은 전부 거짓 — 링크 한 줄로 아무 때나 글쓰기가 열리지 않는다', () => {
    for (const v of ['', '0', 'true', 'yes', '11', '1.0', 'write', '２']) {
      expect(supportOpensWrite(v)).toBe(false);
    }
  });

  it('문자열이 아니면 거짓이다 — 지어내지 않는다', () => {
    for (const v of [undefined, null, 1, true, {}, [], [null]]) {
      expect(supportOpensWrite(v)).toBe(false);
    }
  });

  it('같은 키가 여러 번이면 마지막 것이 이번 이동의 값이다', () => {
    expect(supportOpensWrite(['0', '1'])).toBe(true);
    expect(supportOpensWrite(['1', '0'])).toBe(false);
  });
});
