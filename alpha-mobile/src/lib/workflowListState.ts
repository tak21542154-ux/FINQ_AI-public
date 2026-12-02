// 폰 '⚡ AI 자동화' 화면의 워크플로 목록을 그려도 되는지 가르는 판정 (2026-08-28)
//
// ★왜 이 파일이 생겼나 — 화면이 못 읽은 것을 사실로 지어내고 있었다★
// `app/ai-workflows.tsx` 의 `load()` 는 이랬다:
//
//   try  { const wf = await api.listWorkflows(); setWorkflows(wf.data.items); … }
//   catch { setWorkflows(DEMO_WORKFLOWS); }
//
// 그래서 조회가 실패하면 파일 맨 위에 박아 둔 **하드코딩 5개**가 실제 워크플로로
// 그려졌다. 사유도, '못 읽었다' 는 표시도 한 글자도 없었다.
//
// ★거래소 표(`venuesState.ts`)보다 나쁠 수 있다★ 그 상수에는 실행 시각이 들어 있다:
//   `schedule: '평일 08:30 KST'` · `'평일 09:30, 11:30, 14:00 KST'` · `'금 18:00 KST'`
// 고객은 이것을 **「내 자동화가 그 시각에 돌고 있다」** 로 읽는다. 실제로는 서버에서
// 한 건도 못 받은 상태다. 브리핑이 안 와도 '오늘은 신호가 없었나 보다' 로 넘어간다.
// 게다가 카드마다 스위치와 [▶ 지금 실행] 이 달려 있어, 없는 이름을 켜고 실행하려다
// `상태 변경 실패`·`실행 실패` 알림을 맞는다 — 왜 실패했는지는 끝까지 안 나온다.
// §178 — 실데이터가 없으면 빈 상태와 사유를 낸다. 지어내지 않는다.
//
// ★거래소와 갈래 하나가 다르다 — 여기서는 `empty` 가 진짜로 난다★
// 서버 `list_all()`(`alpha-backend/app/api/routes/ai_workflows.py:30`)은
// `list_workflows()` 가 읽어 온 정의를 그대로 싣는다. 정의가 하나도 없으면
// `{"items": []}` 가 **정상 응답으로** 온다(거래소 라우트는 정적 목록이라 안 빈다).
// 그러니 '못 읽음' 과 '읽었고 0건' 을 뭉개면 안 된다 — 고객이 할 일이 다르다.
//
// 사유 문장은 새로 만들지 않고 계좌·시세 쪽 한 벌(`quoteFailNote`)을 그대로 쓴다
// (규칙을 두 벌로 두지 않는다). 받은 말을 해석하지 않고 그대로 전한다.

import { apiErrorText } from './apiErrorText';
import { quoteFailNote, type QuoteRoute } from './quoteFailNote';

/** 이 화면이 두드리는 라우트. 문의가 오면 이 한 줄로 어디가 막혔는지 갈린다. */
export const WORKFLOWS_ROUTE: QuoteRoute = {
  label: 'AI 자동화 목록',
  path: '/api/ai/workflows',
};

/**
 * 목록을 못 그리는 사정.
 * · `failed` — 조회가 막혔다(통신·인증·서버). 사유는 서버/클라이언트가 준 말 그대로.
 * · `empty`  — 읽기는 했는데 0건으로 왔다. 서버에 정의가 없는 상태라 기다려도 안 는다.
 */
export type WorkflowsUnloadedReason = 'failed' | 'empty';

export interface WorkflowsUnloaded {
  reason: WorkflowsUnloadedReason;
  /** 빈 상태 제목 */
  title: string;
  /** 빈 상태 설명 — `failed` 면 받은 사유 + 라우트 */
  note: string;
}

export interface WorkflowsViewState {
  /** 워크플로 카드(스위치·[지금 실행] 포함)를 그려도 되는가 */
  showWorkflows: boolean;
  /** 못 그리는 사정. 그릴 수 있으면 null */
  unloaded: WorkflowsUnloaded | null;
}

export const WORKFLOWS_FAILED_TITLE = '워크플로우 목록을 불러오지 못했습니다';
export const WORKFLOWS_EMPTY_TITLE = '워크플로우가 없습니다';
export const WORKFLOWS_EMPTY_NOTE =
  '사용 가능한 자동화 워크플로우가 아직 없습니다.';

export interface WorkflowsViewInput {
  /** 서버가 준 워크플로 개수 */
  workflowCount: number;
  /** 조회가 한 번이라도 성공했는가 */
  loaded: boolean;
  /** 마지막 조회가 던진 값. 없으면 null */
  error: unknown;
}

/**
 * 워크플로 목록을 그려도 되는지 가른다.
 *
 * ★플래그보다 데이터가 우선★ 워크플로가 하나라도 손에 있으면 어떤 경우에도 그린다.
 * 당겨서 새로고침이 한 번 실패했다고 이미 받아 둔 **진짜** 목록을 지우면, 막는 쪽으로
 * 틀려 고객이 켜 둔 자동화를 끄지도 못하게 된다.
 */
export function workflowsViewState(input: WorkflowsViewInput): WorkflowsViewState {
  if (input.workflowCount > 0) return { showWorkflows: true, unloaded: null };

  // 읽는 데 성공했는데 0건 — 못 읽은 것과 같은 말로 뭉개지 않는다.
  if (input.loaded && !input.error) {
    return {
      showWorkflows: false,
      unloaded: {
        reason: 'empty',
        title: WORKFLOWS_EMPTY_TITLE,
        note: WORKFLOWS_EMPTY_NOTE,
      },
    };
  }

  return {
    showWorkflows: false,
    unloaded: {
      reason: 'failed',
      title: WORKFLOWS_FAILED_TITLE,
      note: quoteFailNote(WORKFLOWS_ROUTE, input.error),
    },
  };
}

// ────────────────────────────────────────────────────────────────────────────
// 켜짐/꺼짐 상태 (2026-09-22, 조각 ᵈʳᵛ-h⁴ᵈ)
//
// ★목록과 켜짐 여부는 «다른 조회» 다★ 화면은 `/api/ai/workflows` 로 목록을 받고,
// 이어서 `/api/ai/workflows/enabled` 로 **내가 켜 둔 이름들**을 받는다. 뒤쪽은
// 로그인이 필요하다(`ai_workflows.py:36` 이 `get_current_user` 를 건다).
//
// ★고쳐진 병★ 화면의 `load()` 는 뒤쪽 조회를 `catch { /* silently */ }` 로 삼켰다.
// 그래서 세션이 끊기거나·서버가 500 을 주거나·답을 못 받은 회에도 `enabled` 가
// 빈 Set 그대로 남고, 카드의 스위치가 **전부 꺼짐으로 그려졌다.** 고객이 켜 둔
// 자동화가 화면에서는 꺼져 있는 것이다 — 목록은 진짜인데 스위치만 거짓이라
// 「못 읽었다」는 표시가 한 글자도 없었다. §178 — 못 읽은 것을 사실로 그리지 않는다.
//
// ★그래도 스위치를 잠그지는 않는다★ 위 `workflowsViewState` 와 같은 이유다 —
// 막는 쪽으로 틀리면 고객이 **켜 둔 자동화를 끄지도 못한다.** 스위치를 누르면
// 서버가 그 자리에서 답을 주고(`toggle`), 실패하면 사유가 알림으로 뜬다.
// 여기서 하는 일은 **아래 스위치를 믿어도 되는지 말해 주는 것** 하나다.

/** 켜짐/꺼짐을 못 읽었을 때 맨 앞에 세우는 관측 사실. 원인을 고르지 않는다(§178). */
export const WORKFLOWS_ENABLED_UNKNOWN_LEAD =
  '⚠️ 켜짐/꺼짐 상태를 불러오지 못했습니다 — 아래 스위치는 지금 설정이 아닙니다.';

/** 사유가 한 글자도 안 왔을 때 할 말. 새 어휘를 짓지 않고 위 라우트를 그대로 가리킨다. */
export const WORKFLOWS_ENABLED_FAIL_FALLBACK =
  '사유가 오지 않았습니다. 화면을 아래로 당기면 다시 시도합니다.';

/**
 * 켜짐/꺼짐 조회가 막힌 회에 화면이 적을 한 줄. 막히지 않았으면 `null`.
 *
 * ★받은 말을 해석하지 않는다★ 사유는 `apiErrorText` 한 벌을 그대로 쓴다 —
 * 401 이면 「로그인이 필요합니다 …」, 닿지 못했으면 「서버에 연결하지 못했습니다 …」.
 */
export function workflowsEnabledNote(error: unknown): string | null {
  if (error == null) return null;
  return `${WORKFLOWS_ENABLED_UNKNOWN_LEAD} ${apiErrorText(error, WORKFLOWS_ENABLED_FAIL_FALLBACK)}`;
}
