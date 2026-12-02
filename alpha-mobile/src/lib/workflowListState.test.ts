import { describe, it, expect } from 'vitest';
import { NETWORK_FAIL_TEXT } from './apiErrorText';
import {
  workflowsViewState,
  WORKFLOWS_ROUTE,
  WORKFLOWS_FAILED_TITLE,
  WORKFLOWS_EMPTY_TITLE,
  WORKFLOWS_EMPTY_NOTE,
  workflowsEnabledNote,
  WORKFLOWS_ENABLED_UNKNOWN_LEAD,
  WORKFLOWS_ENABLED_FAIL_FALLBACK,
} from './workflowListState';
import { DEFAULT_QUOTE_FAIL_HINT } from './quoteFailNote';

// 실제로 `src/api/client.ts` 가 던지는 말들 (client.ts:95·143·146·158)
const AUTH = new Error('인증 만료');
const COLD = new Error(
  '서버가 응답하지 않습니다 (110초 대기). 무료 플랜 서버가 절전에서 깨어나는 중일 수 있습니다.',
);
const DETAIL500 = new Error('API Error: 500 — 워크플로우 정의를 읽지 못했습니다');
const NETWORK = new Error('Network request failed');

describe('workflowsViewState — AI 자동화 목록을 그려도 되는가', () => {
  // ★이 회차가 고친 병★ 여태는 조회가 실패하면 화면이 하드코딩 5개를 그려,
  // '평일 08:30 KST' 같은 **실행 시각**을 내 자동화 사실로 보여 줬다.
  it('조회가 막히면 목록을 그리지 않는다 — 데모 5개로 메우지 않는다', () => {
    const s = workflowsViewState({ workflowCount: 0, loaded: false, error: NETWORK });
    expect(s.showWorkflows).toBe(false);
    expect(s.unloaded?.reason).toBe('failed');
    expect(s.unloaded?.title).toBe(WORKFLOWS_FAILED_TITLE);
  });

  // 세션이 만료된 것과 통신이 끊긴 것은 고객이 할 일이 다르다.
  it('사유를 통신 문제 한 마디로 뭉개지 않는다 — 받은 말을 그대로 전한다', () => {
    const s = workflowsViewState({ workflowCount: 0, loaded: false, error: AUTH });
    expect(s.unloaded?.note).toContain('인증 만료');
    const cold = workflowsViewState({ workflowCount: 0, loaded: false, error: COLD });
    expect(cold.unloaded?.note).toContain('절전에서 깨어나는 중');
  });

  it('서버가 준 detail 을 그대로 싣고, 어느 라우트가 막혔는지 붙인다', () => {
    const s = workflowsViewState({ workflowCount: 0, loaded: false, error: DETAIL500 });
    expect(s.unloaded?.note).toContain('워크플로우 정의를 읽지 못했습니다');
    expect(s.unloaded?.note).toContain(WORKFLOWS_ROUTE.path);
    expect(s.unloaded?.note).toContain(WORKFLOWS_ROUTE.label);
  });

  // ── 조각 ㉠⁴ — 서버에 닿지도 못한 실패가 영어로 나가던 것 ──────────
  it('서버에 닿지도 못한 실패는 한국어로 말하고 영어를 남기지 않는다', () => {
    const s = workflowsViewState({ workflowCount: 0, loaded: false, error: NETWORK });
    expect(s.unloaded?.note).toContain(NETWORK_FAIL_TEXT);
    expect(s.unloaded?.note).not.toContain('Network request failed');
  });

  it('사람이 읽을 사유를 한 마디도 못 얻으면 기존 문구로 되돌아간다', () => {
    const s = workflowsViewState({
      workflowCount: 0,
      loaded: false,
      error: new Error('API Error: 500'),
    });
    expect(s.unloaded?.note).toContain(DEFAULT_QUOTE_FAIL_HINT);
  });

  // ★거래소 화면과 갈리는 자리★ 서버 `list_all()` 은 정의 폴더를 읽으므로
  // 정의가 없으면 `{"items": []}` 가 **정상 응답으로** 온다. 기다려도 안 늘어난다.
  it("읽었는데 0건인 것을 '못 읽음' 과 뭉개지 않는다", () => {
    const s = workflowsViewState({ workflowCount: 0, loaded: true, error: null });
    expect(s.showWorkflows).toBe(false);
    expect(s.unloaded?.reason).toBe('empty');
    expect(s.unloaded?.title).toBe(WORKFLOWS_EMPTY_TITLE);
    expect(s.unloaded?.note).toBe(WORKFLOWS_EMPTY_NOTE);
    // 0건은 실패가 아니다 — 라우트·사유를 들이밀지 않는다.
    expect(s.unloaded?.note).not.toContain(WORKFLOWS_ROUTE.path);
  });

  // ★플래그보다 데이터가 우선★ 켜 둔 자동화를 끄지도 못하게 되면 막는 쪽으로 틀린 것이다.
  it('이미 받아 둔 목록은 이후 새로고침이 실패해도 지우지 않는다', () => {
    const s = workflowsViewState({ workflowCount: 5, loaded: true, error: NETWORK });
    expect(s.showWorkflows).toBe(true);
    expect(s.unloaded).toBeNull();
  });

  it('정상 응답이면 아무 사정도 붙지 않는다', () => {
    const s = workflowsViewState({ workflowCount: 3, loaded: true, error: null });
    expect(s.showWorkflows).toBe(true);
    expect(s.unloaded).toBeNull();
  });

  // 첫 화면(아직 아무것도 안 받음)을 '없음' 으로 말하면 그것도 지어내는 것이다.
  it('아직 한 번도 못 받은 상태를 0건으로 말하지 않는다', () => {
    const s = workflowsViewState({ workflowCount: 0, loaded: false, error: null });
    expect(s.unloaded?.reason).toBe('failed');
  });
});

describe('workflowsEnabledNote — 스위치가 «지금 설정» 인가 (조각 ᵈʳᵛ-h⁴ᵈ)', () => {
  // ★이 조각이 고친 병★ 화면은 켜짐/꺼짐 조회를 `catch { /* silently */ }` 로 삼켰다.
  // 목록은 진짜인데 `enabled` 가 빈 Set 이라, 켜 둔 자동화가 전부 «꺼짐» 으로 그려졌다.
  it('못 읽은 회에는 스위치를 믿지 말라고 말한다', () => {
    const note = workflowsEnabledNote(AUTH);
    expect(note).not.toBeNull();
    expect(note).toContain(WORKFLOWS_ENABLED_UNKNOWN_LEAD);
  });

  // 사유를 이름으로 말한다 — 「네트워크를 확인하세요」 같은 단정을 하지 않는다.
  it('세션이 끊긴 회와 닿지 못한 회가 서로 다른 말을 한다', () => {
    const auth = workflowsEnabledNote(AUTH);
    const net = workflowsEnabledNote(NETWORK);
    expect(auth).toContain('인증 만료');
    expect(net).toContain(NETWORK_FAIL_TEXT);
    expect(auth).not.toBe(net);
  });

  // 서버가 준 사유가 있으면 그것만 싣는다(`API Error: 500 —` 접두사는 고객 말이 아니다).
  it('서버가 준 사유를 접두사 없이 그대로 싣는다', () => {
    const note = workflowsEnabledNote(DETAIL500);
    expect(note).toContain('워크플로우 정의를 읽지 못했습니다');
    expect(note).not.toContain('API Error');
  });

  // 사유가 한 글자도 없으면 지어내지 않는다.
  it('사유가 없으면 지어내지 않고 정해 둔 한 줄만 쓴다', () => {
    const note = workflowsEnabledNote(new Error(''));
    expect(note).toBe(`${WORKFLOWS_ENABLED_UNKNOWN_LEAD} ${WORKFLOWS_ENABLED_FAIL_FALLBACK}`);
  });

  // 막히지 않은 회에는 한 줄도 적지 않는다 — 멀쩡한 화면에 경고를 붙이지 않는다.
  it('읽는 데 성공했으면 아무 말도 하지 않는다', () => {
    expect(workflowsEnabledNote(null)).toBeNull();
    expect(workflowsEnabledNote(undefined)).toBeNull();
  });
});
