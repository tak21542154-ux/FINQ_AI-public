// 잔고 표가 «전부인가» — 서버가 못 물어본 계좌가 있으면 그것을 말한다 (2026-09-24)
//
// ── 실측으로 찾은 것 ────────────────────────────────────────────────────────
// `GET /api/account/holdings`(`alpha-backend/app/api/routes/account.py`)는 가동 중인
// 인스턴스마다 `broker.get_holdings()` 를 물어 합친다. 그런데 그 호출이 터지거나
// 런타임이 안 붙어 있으면 `continue` 로 **그 계좌의 보유를 통째로 버리고**
// 서버 로그에만 적었다. 응답은 `List[HoldingItem]` 이라 그 사실을 실을 칸이 없었다.
//
// 그래서 폰 잔고 탭은 남은 목록을 «전부» 로 읽었다:
//   · 다른 계좌 보유가 있으면 → 그것만 보여 주고 아무 말도 안 했다.
//   · 하나도 없으면 → `holdingsEmptyHint` 가 「아직 체결된 종목이 없습니다」라고
//     **단정**했다. 실제로는 물어보지도 못한 것이다(§178).
//
// ★본문 모양을 못 바꾼다★ `getHoldings()` 를 부르는 폰 화면이 넷이다
// (`account.tsx`·`order.tsx`·`condition-search.tsx`·`mock-trading.tsx`).
// 그래서 서버는 개수를 **헤더**(`X-Holdings-Unreachable`)로 싣고, 여기서 읽는다.
//
// ── 무엇을 말하고, 무엇을 «말하지 않나» ────────────────────────────────────
//   · 헤더가 없다      → 아무 말도 안 한다. 구버전 서버이거나 못 물어본 계좌가
//                        0개인 회다 — 둘을 구분할 근거가 없으니 지어내지 않는다.
//   · 헤더가 숫자다    → 그 수만큼 「못 불러왔다」고 말한다. 계좌 «이름» 은 모른다
//                        (한글이라 HTTP 헤더에 못 싣는다) — 이름을 지어내지 않는다.
//   · 숫자가 아니다    → 모르는 것으로 둔다(0 도, 「있다」도 아니다).

/** 서버가 못 물어본 계좌 수를 싣는 헤더 이름. 백엔드 `HOLDINGS_UNREACHABLE_HEADER` 와 한 벌. */
export const HOLDINGS_UNREACHABLE_HEADER = 'X-Holdings-Unreachable';

/**
 * 응답 헤더에서 «못 물어본 계좌 수» 를 읽는다. 말할 수 없으면 `null`.
 *
 * ★0 과 «모른다» 를 가른다★ 헤더가 아예 없는 회는 구버전 서버일 수도 있어
 * 「못 물어본 계좌가 0개다」로 읽으면 안 된다. 둘 다 `null` 로 두고 아무 말도 안 한다.
 */
export function unreachableHoldingAccounts(headers?: Headers | null): number | null {
  const raw = headers?.get?.(HOLDINGS_UNREACHABLE_HEADER);
  if (typeof raw !== 'string' || !raw.trim()) return null;
  const n = Number(raw.trim());
  if (!Number.isFinite(n) || !Number.isInteger(n) || n <= 0) return null;
  return n;
}

/**
 * 잔고 표 위에 붙일 한 줄. 말할 것이 없으면 `null`.
 *
 * 목록이 비었는지 아닌지로 문장이 갈린다 — 비었으면 「없다」는 판단 자체가 서면
 * 안 되고, 차 있으면 「이게 전부가 아니다」를 말해야 한다.
 */
export function holdingsCoverageNote(
  headers: Headers | null | undefined,
  holdingsCount: number,
): string | null {
  const n = unreachableHoldingAccounts(headers);
  if (n === null) return null;
  return holdingsCount > 0
    ? `계좌 ${n}개의 보유 종목을 불러오지 못했습니다 — 아래 목록이 전부가 아닙니다.`
    : `계좌 ${n}개의 보유 종목을 불러오지 못했습니다 — 보유가 없는 것인지 확인되지 않았습니다.`;
}

/**
 * 「보유 종목이 없습니다」 아래 한 줄(`holdingsEmptyHint`)을 **눌러야 하는가**.
 *
 * ★못 물어본 계좌가 있으면 「아직 체결된 종목이 없습니다」는 거짓이다★
 * 그 회에는 빈 상태 안내 대신 위 `holdingsCoverageNote` 만 선다.
 */
export function suppressEmptyHint(headers: Headers | null | undefined): boolean {
  return unreachableHoldingAccounts(headers) !== null;
}

// ── 「주문 › 매도」 탭 (2026-09-24, 조각 ᵈʳᵛ-h⁴ᵐ¹ᵍ ㈘) ──────────────────────
// 위 잔고 표와 **같은 응답·같은 헤더**인데, 말해야 하는 것이 다르다.
//
// 매도 탭은 `sellableQty.sellableState` 로 «이 계좌(활성 인스턴스)로 몇 주를 팔 수
// 있나» 만 본다. 그 계좌의 줄이 하나도 없으면 `kind:'none'` 이 되고, 화면은
// 「조회 결과에 이 종목 보유가 없습니다」 + `SELLABLE_SCOPE_NOTE`(「가동중인 계좌의
// 보유만 조회됩니다」)를 적는다. ★그 사유가 틀릴 수 있다★ 서버가 그 계좌를
// **물어보려다 터진** 회에도 같은 자리에 떨어지는데, 그때 고객이 할 일은 정반대다
// (가동을 켜는 것이 아니라 다시 조회하거나 연동을 보는 것이다).
//
// ★「전부가 아니다」를 `have` 에는 안 붙인다 — 이것이 잔고 표와 갈리는 까닭이다★
// `broker.get_holdings()` 는 계좌마다 **전부 주거나 터진다**(`account.py` 가 터진
// 계좌를 `continue` 로 건너뛴다). 그래서 활성 계좌의 줄을 하나라도 읽었으면
// (`kind:'have'`) 그 계좌는 닿은 것이고, **이 주문으로 팔 수 있는 수는 온전하다** —
// 못 물어본 것은 «다른» 계좌이고 이 주문은 그쪽으로 안 나간다. 한 줄도 안 적는다.
// (잔고 표는 계좌를 통틀어 합치므로 그쪽은 반대로 「전부가 아니다」를 적어야 한다.)

/** 매도 탭이 읽는 판정의 갈래(`sellableQty.SellableState['kind']` 와 한 벌). */
export type SellableKind = 'idle' | 'loading' | 'failed' | 'none' | 'have';

export const SELLABLE_UNREACHABLE_TAIL =
  '가동중이 아니어서가 아니라 조회가 실패한 것일 수 있습니다 — 다시 조회해 보세요.';

/**
 * 매도 탭의 「보유 수량」 줄 아래에 붙일 한 줄. 말할 것이 없으면 `null`.
 *
 * ★`none` 에만 붙는다★ 나머지 갈래는 이 헤더로 갈릴 것이 없다:
 *   · `have`   — 활성 계좌는 닿았다(위 머리말). 팔 수 있는 수가 온전하다.
 *   · `failed` — 화면이 이미 **그 회의 사유**를 적고 있다. 헤더는 그 회의 것이 아니다.
 *   · `loading`·`idle` — 지금 화면에 선 수가 없다. 지난 헤더로 지금 일을 말하지 않는다.
 */
export function sellableCoverageNote(
  headers: Headers | null | undefined,
  kind: SellableKind,
): string | null {
  if (kind !== 'none') return null;
  const n = unreachableHoldingAccounts(headers);
  if (n === null) return null;
  return `계좌 ${n}개의 보유 종목을 불러오지 못했습니다 — ${SELLABLE_UNREACHABLE_TAIL}`;
}
