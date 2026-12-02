/**
 * 「접수한 그 글로 바로」 — 쓰는 쪽과 읽는 쪽의 **짝 맞춤** (조각 ⓐ-3⁴)
 *
 * ★왜 이 시험이 제일 중요한가★ 이 길은 네 자리를 지난다 —
 * `AppErrorBoundary`(번호를 쥔다) → `requestSupportBoard`(쪽지에 싣는다) →
 * `takeSupportBoardOpen`/`supportBoardHrefFor`(경로를 만든다) →
 * `app/support.tsx` 의 `supportDeepLinkPostId`(칸을 읽어 그 글을 편다).
 * 가운데 한 곳만 끊겨도 **아무 소리 없이** 종전 동작(빈 글쓰기 칸)으로 돌아가고
 * 타입도 린트도 통과한다. 그래서 «싣는 값» 과 «읽는 값» 을 여기서 직접 대조한다.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import {
  requestSupportBoard,
  takeSupportBoardOpen,
  takeSupportBoardRequest,
  clearSupportBoardRequest,
  supportOpenPostId,
  supportBoardHrefFor,
  supportOpensWrite,
  SUPPORT_BOARD_PATH,
  SUPPORT_POST_PARAM,
  SUPPORT_WRITE_PARAM,
  SUPPORT_OPEN_REQUEST_MAX_AGE_MS,
} from './supportOpenRequest';
import { supportDeepLinkPostId } from './supportDeepLink';
import { crashSubmittedText } from './crashReportSubmit';

const NOW = 1_800_000_000_000;

beforeEach(() => clearSupportBoardRequest());

describe('supportOpenPostId — 번호를 지어내지 않는다', () => {
  it('양의 정수만 받는다', () => {
    expect(supportOpenPostId(412)).toBe(412);
    expect(supportOpenPostId('412')).toBe(412);
  });

  it('0·음수·소수·글자·빈 값은 전부 null', () => {
    for (const bad of [0, -1, 1.5, 'abc', '', ' ', null, undefined, NaN, Infinity, {}, []]) {
      expect(supportOpenPostId(bad)).toBeNull();
    }
  });
});

describe('쪽지가 번호를 싣는다', () => {
  it('번호를 실으면 집는 쪽이 그대로 받는다', () => {
    requestSupportBoard(NOW, { postId: 412 });
    expect(takeSupportBoardOpen(NOW)).toEqual({ open: true, postId: 412 });
  });

  it('번호를 안 실으면 «모른다»(null)이지 «안 연다»가 아니다', () => {
    requestSupportBoard(NOW);
    expect(takeSupportBoardOpen(NOW)).toEqual({ open: true, postId: null });
  });

  it('쓸 수 없는 번호는 칸을 아예 안 적는다 — 열기는 종전대로 연다', () => {
    requestSupportBoard(NOW, { postId: 0 });
    expect(takeSupportBoardOpen(NOW)).toEqual({ open: true, postId: null });
  });

  it('집으면 지워진다 — 두 번 열지 않는다', () => {
    requestSupportBoard(NOW, { postId: 412 });
    expect(takeSupportBoardOpen(NOW).open).toBe(true);
    expect(takeSupportBoardOpen(NOW)).toEqual({ open: false, postId: null });
  });

  it('★오래된 쪽지는 번호도 들고 가지 않는다★ 부르지도 않은 옛 글이 펼쳐지면 안 된다', () => {
    requestSupportBoard(NOW, { postId: 412 });
    expect(takeSupportBoardOpen(NOW + SUPPORT_OPEN_REQUEST_MAX_AGE_MS + 1)).toEqual({
      open: false,
      postId: null,
    });
  });

  it('번호를 실어도 「열까 말까」만 묻는 자리는 종전 그대로 참/거짓이다', () => {
    requestSupportBoard(NOW, { postId: 412 });
    expect(takeSupportBoardRequest(NOW)).toBe(true);
  });
});

describe('보낼 곳 — 번호를 알면 그 글, 모르면 종전대로 글쓰기', () => {
  it('번호를 알면 postId 칸 하나만 싣는다', () => {
    const href = supportBoardHrefFor(412);
    expect(href.pathname).toBe(SUPPORT_BOARD_PATH);
    expect(href.params[SUPPORT_POST_PARAM]).toBe('412');
    // ★두 칸을 함께 싣지 않는다★ 글을 펴면서 빈 글쓰기 칸까지 열면 두 번째 접수 창이다.
    expect(href.params[SUPPORT_WRITE_PARAM]).toBeUndefined();
    expect(supportOpensWrite(href.params[SUPPORT_WRITE_PARAM])).toBe(false);
  });

  it('번호를 모르면 «한 글자도» 달라지지 않는다 — 글쓰기가 열린다', () => {
    for (const unknownId of [null, undefined, 0, -3, 2.5, 'x']) {
      const href = supportBoardHrefFor(unknownId);
      expect(href.pathname).toBe(SUPPORT_BOARD_PATH);
      expect(supportOpensWrite(href.params[SUPPORT_WRITE_PARAM])).toBe(true);
      expect(href.params[SUPPORT_POST_PARAM]).toBeUndefined();
    }
  });

  it('★짝 맞춤★ 싣는 글자를 받는 화면(`supportDeepLinkPostId`)이 같은 수로 읽는다', () => {
    for (const id of [1, 9, 412, 999_999]) {
      const href = supportBoardHrefFor(id);
      expect(supportDeepLinkPostId(href.params[SUPPORT_POST_PARAM])).toBe(id);
    }
  });

  it('★짝 맞춤★ 글쓰기 회의 경로에는 받는 화면이 읽을 글 번호가 없다', () => {
    const href = supportBoardHrefFor(null);
    expect(supportDeepLinkPostId(href.params[SUPPORT_POST_PARAM])).toBeNull();
  });
});

describe('★화면이 적는 번호와 버튼이 여는 번호가 같아야 한다★', () => {
  it('같은 응답에서 나온 값이라 갈라질 수 없다', () => {
    const serverId = 412;
    // 화면이 적는 말
    expect(crashSubmittedText(serverId)).toContain(`${serverId}번 글`);
    // 버튼이 남기는 쪽지 → 경로
    requestSupportBoard(NOW, { postId: supportOpenPostId(serverId) });
    const href = supportBoardHrefFor(takeSupportBoardOpen(NOW).postId);
    expect(supportDeepLinkPostId(href.params[SUPPORT_POST_PARAM])).toBe(serverId);
  });

  it('서버가 번호를 안 주면 화면도 번호를 안 적고 버튼도 글쓰기를 연다', () => {
    expect(crashSubmittedText(undefined)).not.toMatch(/[0-9]+번 글/);
    requestSupportBoard(NOW, { postId: supportOpenPostId(undefined) });
    const href = supportBoardHrefFor(takeSupportBoardOpen(NOW).postId);
    expect(supportOpensWrite(href.params[SUPPORT_WRITE_PARAM])).toBe(true);
  });
});
