// 폰 '실주문 감사 로그' 요약 4칸의 상태 판정 (§178)
//
// 왜 있나 — 화면(`app/my-audit.tsx`)이 요약을 `items.length` 에서 바로 파생시켰다.
// 조회가 실패하면 `items` 가 `[]` 라 요약은 「총 기록 0 · BUY 0 · SELL 0 · 실패 0」
// 을 **계좌 사실로** 찍는데, 바로 아래 목록은 「감사 기록을 불러오지 못했습니다」
// 라고 말한다. 한 화면이 서로 반대되는 말을 한다. 이 화면은 자본시장법 §6 증적이라
// 「실패 0」이 '내 실주문은 하나도 실패하지 않았다' 로 읽힌다 — 못 나간 주문을 놓친다.
//
// 그리고 성공했을 때도 그 수는 **받아 온 만큼**의 수다. 라우트는
// `limit: int = Query(200, ge=1, le=1000)` (`app/api/routes/audit.py:24`) 이고
// 응답의 `count` 는 `len(items)` — 즉 **자른 뒤 건수**라 서버가 잘렸다고 말해 주지
// 않는다. 받은 건수가 요청 상한과 같으면 더 있을 수 있다는 뜻이므로 그렇게 적는다.

/** 라우트 상한은 1000 (`audit.py:24` `le=1000`). 그 위로는 올리지 않는다. */
export const AUDIT_LIMIT_STEPS = [200, 500, 1000] as const;

export type AuditLike = {
  action?: string | null;
  result?: string | null;
};

export type AuditSummaryCell = {
  key: 'total' | 'buy' | 'sell' | 'failed';
  label: string;
  /** 화면에 그대로 찍는 문자열. 모르면 '—' 다 — 숫자를 지어내지 않는다. */
  value: string;
};

export type AuditSummaryState =
  | { kind: 'unknown'; reason: string; cells: AuditSummaryCell[] }
  | {
      kind: 'counts';
      /** 받은 건수가 요청 상한과 같다 — 더 있을 수 있다. */
      truncated: boolean;
      /** 다음으로 올릴 수 있는 상한. 이미 최대면 null. */
      nextLimit: number | null;
      note: string | null;
      cells: AuditSummaryCell[];
    };

const LABELS: Record<AuditSummaryCell['key'], string> = {
  total: '총 기록',
  buy: 'BUY',
  sell: 'SELL',
  failed: '실패',
};

const ORDER: AuditSummaryCell['key'][] = ['total', 'buy', 'sell', 'failed'];

/** 감사기록 `result` 가 실패/오류인지. 화면과 같은 잣대를 한 곳에 둔다. */
export function isFailedAuditResult(result?: string | null): boolean {
  const r = (result || '').trim();
  return r.startsWith('FAILED') || r.startsWith('ERROR');
}

/** 지금 상한 다음 단계. 이미 최대(1000)면 null. */
export function nextAuditLimit(limit: number): number | null {
  for (const step of AUDIT_LIMIT_STEPS) {
    if (step > limit) return step;
  }
  return null;
}

export function auditSummaryState(input: {
  loadError: boolean;
  items: AuditLike[];
  /** 이 목록을 받을 때 서버에 요청한 상한. */
  limit: number;
}): AuditSummaryState {
  const { loadError, items, limit } = input;

  if (loadError) {
    return {
      kind: 'unknown',
      reason: '조회에 실패해 건수를 셀 수 없습니다 — 0 건이라는 뜻이 아닙니다.',
      cells: ORDER.map((key) => ({ key, label: LABELS[key], value: '—' })),
    };
  }

  const truncated = items.length >= limit;
  const suffix = truncated ? '+' : '';
  const counts: Record<AuditSummaryCell['key'], number> = {
    total: items.length,
    buy: items.filter((i) => i.action === 'BUY').length,
    sell: items.filter((i) => i.action === 'SELL').length,
    failed: items.filter((i) => isFailedAuditResult(i.result)).length,
  };

  const next = truncated ? nextAuditLimit(limit) : null;

  return {
    kind: 'counts',
    truncated,
    nextLimit: next,
    note: truncated
      ? next
        ? `최근 ${limit.toLocaleString()}건까지만 받았습니다 — 그보다 더 있을 수 있어 숫자에 +를 붙였습니다.`
        : `상한인 ${limit.toLocaleString()}건까지 받았습니다 — 그보다 더 있을 수 있으니 기간·동작을 좁혀 보세요.`
      : null,
    cells: ORDER.map((key) => ({
      key,
      label: LABELS[key],
      value: `${counts[key].toLocaleString()}${suffix}`,
    })),
  };
}

/* ── 「실패한 회에 이미 읽던 기록을 지우지 않는다」 (2026-09-26 · 조각 ᵈʳᵛ-h⁴ᵐ⁶¹ᵐⁱˢ⁽ⁿᵛ⁾) ──
   ★왜 있나 — PC 쌍둥이에는 있고 폰에만 0곳이었다(소스로 셌다 · 추측 0건)★
   PC `notificationsView.notificationStaleNote` 는 「한 번이라도 읽은 뒤의 실패는 목록을
   지우지 않는다 — 읽어 둔 알림을 오류 화면으로 덮으면 고객이 이미 본 것까지 잃는다」
   를 규칙으로 적어 두고 그 문장을 낸다(`notificationsView.ts:143~150`).
   그런데 `app/my-audit.tsx` 의 catch 는 `setItems([])` 로 **손에 든 기록을 통째로 버렸다.**
   그래서 감사 기록 200건을 읽던 고객이 당겨 새로고침 한 번 · 또는 「더 보기」 한 번을
   실패하면(세션 만료 · 망 · 서버 — 운영이 지금 그렇다) 화면이 0건이 되고 요약 네 칸도
   `—` 가 됐다. 「더 보기」는 **더 보려고** 누르는 버튼인데 눌러서 전부 잃는다.
   이 화면은 자본시장법 §6 증적이라 그 손실이 특히 나쁘다.

   ★그래도 다른 질문의 답을 붙여 두지 않는다(§178)★ 기간·동작 칩을 바꾼 회의 실패는
   앞 목록을 버린다 — 「1일 · SELL」 칩 아래에 30일 BUY 기록을 세워 두면 그건 거짓이다.
   남기는 것은 **같은 질문을 다시 물었다가 실패한 회**(당겨 새로고침 · 「더 보기」)뿐이다. */

/** 이 목록이 답하는 질문(기간·동작). 이것이 바뀌면 앞 목록은 다른 질문의 답이다. */
export function auditQueryKey(input: { days: number; action: string }): string {
  return `${input.days}|${input.action || ''}`;
}

/**
 * 「지금 값이 아니다」 꼬리. **PC `notificationStaleNote` 의 것과 한 글자도 같다** —
 * 같은 사고를 기기마다 다르게 설명하지 않는다(시험이 PC 소스를 읽어 대조한다).
 */
export const AUDIT_STALE_TAIL = '아래는 마지막으로 불러온 목록입니다.';

export type AuditStaleDecision = {
  /** 실패한 회에 앞 목록을 그대로 둘지. */
  keep: boolean;
  /** 목록 위에 붙일 한 줄. 남기지 않는 회는 null(종전 빈 상태가 사유를 말한다). */
  note: string | null;
};

/** 조회가 실패한 회에 앞 목록을 남길지, 남기면 무슨 말을 붙일지. */
export function auditStaleDecision(input: {
  /** `auditFailNote` 가 낸 사유. 사유를 모르면 빈 문자열 — 지어내지 않는다. */
  failText: string;
  /** 마지막으로 **성공한** 조회가 답한 질문. 한 번도 성공한 적이 없으면 null. */
  loadedQuery: string | null;
  /** 이번에 실패한 조회가 물은 질문. */
  currentQuery: string;
  /** 지금 손에 든 건수. 0 이면 남길 것이 없다. */
  loadedCount: number;
}): AuditStaleDecision {
  const keep =
    input.loadedCount > 0 &&
    input.loadedQuery !== null &&
    input.loadedQuery === input.currentQuery;
  if (!keep) return { keep: false, note: null };
  const head = (input.failText || '').trim();
  return { keep: true, note: head ? `${head} · ${AUDIT_STALE_TAIL}` : AUDIT_STALE_TAIL };
}
