// 체결 표가 «전부인가» — 서버가 못 물어본 계좌가 있으면 그것을 말한다 (2026-09-24)
//
// ── 실측으로 찾은 것 ────────────────────────────────────────────────────────
// `GET /api/account/executed`(`alpha-backend/app/api/routes/account.py`)는 DB 장부와
// **가동 중인 인스턴스의 broker 장부**를 합쳐 최신 50건을 낸다. 그런데 DB 는
// 'running' 인데 런타임이 안 붙어 있는 인스턴스는 `continue` 한 줄로 **그 계좌의
// 체결을 통째로 버렸다.** 옆 `/holdings` 는 같은 자리에서 적어도 서버 로그는
// 남기는데 이쪽은 그것도 없었고, 응답이 `List[ExecutedOrder]` 라 그 사실을 실을
// 칸이 본문에 없었다.
//
// 그래서 폰 「체결」 탭은 남은 목록을 «전부» 로 읽었다:
//   · 다른 계좌 체결이 있으면 → 그것만 보여 주고 아무 말도 안 했다.
//   · 하나도 없으면 → 「체결 내역이 없습니다」라고 **단정**했다. 실제로는
//     물어보지도 못한 것이다(§178).
//
// ── 왜 `holdingsCoverage` 와 한 모듈이 아닌가 ──────────────────────────────
// 판정 규칙(헤더 → 수)은 같지만 **세는 것이 다르다.** 보유 쪽은
// `broker.get_holdings()` 가 터진 계좌까지 세고, 체결 쪽은 런타임이 안 붙은 계좌만
// 센다(broker 장부는 메모리에 있어 던지지 않는다). 같은 회에도 두 수가 다를 수
// 있어 헤더를 갈랐고(`X-Executed-Unreachable`), 문장도 「보유」가 아니라 「체결」을
// 말해야 한다. 수를 읽는 규칙만 아래에서 한 벌로 쓴다.
//
// ── 무엇을 말하고, 무엇을 «말하지 않나» ────────────────────────────────────
//   · 헤더가 없다      → 아무 말도 안 한다. 구버전 서버이거나 못 물어본 계좌가
//                        0개인 회다 — 둘을 구분할 근거가 없으니 지어내지 않는다.
//   · 헤더가 숫자다    → 그 수만큼 「못 불러왔다」고 말한다. 계좌 «이름» 은 모른다
//                        (한글이라 HTTP 헤더에 못 싣는다) — 이름을 지어내지 않는다.
//   · 숫자가 아니다    → 모르는 것으로 둔다(0 도, 「있다」도 아니다).

/** 서버가 못 물어본 계좌 수를 싣는 헤더 이름. 백엔드 `EXECUTED_UNREACHABLE_HEADER` 와 한 벌. */
export const EXECUTED_UNREACHABLE_HEADER = 'X-Executed-Unreachable';

/**
 * 응답 헤더에서 «못 물어본 계좌 수» 를 읽는다. 말할 수 없으면 `null`.
 *
 * ★0 과 «모른다» 를 가른다★ 헤더가 아예 없는 회는 구버전 서버일 수도 있어
 * 「못 물어본 계좌가 0개다」로 읽으면 안 된다. 둘 다 `null` 로 두고 아무 말도 안 한다.
 */
export function unreachableExecutedAccounts(headers?: Headers | null): number | null {
  const raw = headers?.get?.(EXECUTED_UNREACHABLE_HEADER);
  if (typeof raw !== 'string' || !raw.trim()) return null;
  const n = Number(raw.trim());
  if (!Number.isFinite(n) || !Number.isInteger(n) || n <= 0) return null;
  return n;
}

/**
 * 체결 표 아래에 붙일 한 줄. 말할 것이 없으면 `null`.
 *
 * 목록이 비었는지 아닌지로 문장이 갈린다 — 비었으면 「없다」는 판단 자체가 서면
 * 안 되고, 차 있으면 「이게 전부가 아니다」를 말해야 한다.
 *
 * ★고객이 할 일을 적는다★ 이 갈래는 «가동 중이 아니어서» 빠진 것이 아니다 —
 * 서버가 그 계좌를 붙들지 못한 것이라 고객이 할 일은 «다시 조회» 다.
 */
export function executedCoverageNote(
  headers: Headers | null | undefined,
  executedCount: number,
): string | null {
  const n = unreachableExecutedAccounts(headers);
  if (n === null) return null;
  return executedCount > 0
    ? `${executedUnreachableClause(n)} — 아래 목록이 전부가 아닙니다.`
    : `${executedUnreachableClause(n)} — 체결이 없는 것인지 확인되지 않았습니다.`;
}

/**
 * 「계좌 N개의 체결 내역을 불러오지 못했습니다」 — **사실만** 적은 앞마디.
 *
 * ★한 벌로 두는 이유★ 같은 사정을 말하는 자리가 목록(체결 탭)과 **수**(홈 「오늘 체결」
 * 타일) 둘로 갈렸다. 뒷마디는 자리마다 다르지만(목록은 「전부가 아니다」, 수는 「이 수보다
 * 많을 수 있다」) 앞마디까지 따로 지으면 한쪽이 낡는다 — 이 파일이 되풀이해 고쳐 온 병이다.
 */
export function executedUnreachableClause(n: number): string {
  return `계좌 ${n}개의 체결 내역을 불러오지 못했습니다`;
}

/**
 * 「체결 내역이 없습니다」 아래 한 줄(`EXECUTED_SCOPE_NOTE`)을 **눌러야 하는가**.
 *
 * ★못 물어본 계좌가 있으면 그 줄이 사유를 틀리게 말한다★ `EXECUTED_SCOPE_NOTE` 는
 * 「이 장부는 실계좌 직접 주문을 구조적으로 담지 못한다」는 **다른 사유**다.
 * 지금 비어 있는 까닭은 그것이 아니라 «못 물었다» 이므로, 그 회에는
 * `executedCoverageNote` 만 세운다.
 */
export function suppressExecutedScopeHint(headers: Headers | null | undefined): boolean {
  return unreachableExecutedAccounts(headers) !== null;
}
