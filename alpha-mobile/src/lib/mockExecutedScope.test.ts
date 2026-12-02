import { describe, it, expect } from 'vitest';
import {
  MOCK_EXECUTED_SCOPE_NOTE,
  shouldShowMockExecutedScopeNote,
} from './mockExecutedScope';
import { EXECUTED_SCOPE_NOTE } from './executedScope';
import { EXECUTED_ROUTE } from './accountFailNote';

const running = { status: 'running' };
const stopped = { status: 'stopped' };
const paused = { status: 'paused' };

describe('MOCK_EXECUTED_SCOPE_NOTE', () => {
  it('라우트를 지어내지 않고 EXECUTED_ROUTE 를 그대로 쓴다', () => {
    // ★고객 화면에는 «이름» 만 적는다(2026-09-17)★ 경로는 고객이 할 수 있는
    //   일이 하나도 없는 글자다. 뜻은 그대로다 — 라우트를 «지어내지» 않고
    //   실패 안내와 같은 한 벌(`EXECUTED_ROUTE`)을 쓴다는 것.
    //   경로를 적는 자리는 실패 안내(「요청: …」)뿐이고, 그건 안 건드렸다.
    expect(MOCK_EXECUTED_SCOPE_NOTE).toContain(EXECUTED_ROUTE.label);
    expect(MOCK_EXECUTED_SCOPE_NOTE).not.toContain(EXECUTED_ROUTE.path);
    expect(MOCK_EXECUTED_SCOPE_NOTE).toContain(EXECUTED_ROUTE.label);
  });

  it('「없었다」로 읽히지 않게 뒷문장을 단다(§178)', () => {
    expect(MOCK_EXECUTED_SCOPE_NOTE).toContain('체결이 없었다는 뜻이 아닙니다');
  });

  it('멈춤·일시정지 둘 다 이름을 부른다 — 일시정지도 같은 필터에서 빠진다', () => {
    expect(MOCK_EXECUTED_SCOPE_NOTE).toContain('멈추거나 일시정지한');
  });

  it('계좌 화면의 실계좌 경고를 베끼지 않았다 — 이 화면은 모의투자 전용이다', () => {
    expect(MOCK_EXECUTED_SCOPE_NOTE).not.toBe(EXECUTED_SCOPE_NOTE);
    expect(MOCK_EXECUTED_SCOPE_NOTE).not.toContain('증권사·거래소');
  });

  it('재지 않은 것을 약속하지 않는다 — 재시작하면 돌아온다고 말하지 않는다', () => {
    expect(MOCK_EXECUTED_SCOPE_NOTE).not.toContain('돌아옵니다');
  });
});

describe('shouldShowMockExecutedScopeNote', () => {
  it('전부 가동 중이면 말하지 않는다 — 카드가 실제로 전부를 보여 준다', () => {
    expect(shouldShowMockExecutedScopeNote('ok', [running, running])).toBe(false);
  });

  it('하나라도 멈춰 있으면 말한다', () => {
    expect(shouldShowMockExecutedScopeNote('ok', [running, stopped])).toBe(true);
  });

  it('일시정지도 같다 — status == "running" 필터에서 똑같이 빠진다', () => {
    expect(shouldShowMockExecutedScopeNote('ok', [paused])).toBe(true);
  });

  it('error 상태도 가동 중이 아니다', () => {
    expect(shouldShowMockExecutedScopeNote('ok', [{ status: 'error' }])).toBe(true);
  });

  it('상태를 모르면 가동중이라고 단정하지 않는다', () => {
    expect(shouldShowMockExecutedScopeNote('ok', [{}])).toBe(true);
    expect(shouldShowMockExecutedScopeNote('ok', [{ status: null }])).toBe(true);
    expect(shouldShowMockExecutedScopeNote('ok', [{ status: 123 as any }])).toBe(true);
  });

  it('대소문자·여백이 섞여도 가동중은 가동중이다', () => {
    expect(shouldShowMockExecutedScopeNote('ok', [{ status: ' Running ' }])).toBe(false);
  });

  it('모의투자가 하나도 없으면 말하지 않는다 — 걱정할 대상이 없다', () => {
    expect(shouldShowMockExecutedScopeNote('ok', [])).toBe(false);
  });

  it('조회 전·조회 중·실패·낡음에는 붙지 않는다', () => {
    for (const phase of ['loading', 'never', 'stale'] as const) {
      expect(shouldShowMockExecutedScopeNote(phase, [stopped])).toBe(false);
    }
  });

  it('목록이 없거나 배열이 아니면 말하지 않는다', () => {
    expect(shouldShowMockExecutedScopeNote('ok', null)).toBe(false);
    expect(shouldShowMockExecutedScopeNote('ok', undefined)).toBe(false);
    expect(shouldShowMockExecutedScopeNote('ok', {} as any)).toBe(false);
  });
});
