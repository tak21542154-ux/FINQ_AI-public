// 「등락 상위」 표의 숫자가 «언제 것인지» 말한다 (2026-09-17)
//
// ── 실측으로 찾은 것 ────────────────────────────────────────────────────────
// 장이 15:30 에 닫힌 뒤 17:41 에 폰 「정보 › 등락 상위」를 열었다. 표는 칸 이름을
// **「현재가」** 라고 달고 삼성전자 254,000 · SK하이닉스 1,756,000 을 그리고 있었다.
// 두 시간 전에 끝난 값인데 화면 어디에도 그 사실이 없다.
//
// 이 화면은 **범위는 이미 정직하게 밝힌다** — 「주요 종목 10개 중 등락률 순 ·
// 시장 전체 순위가 아닙니다」. 그런데 «언제» 는 한 마디도 안 한다.
//
// ★같은 병을 오늘 두 곳에서 고쳤다★ PC 멀티호가가 「마지막 거래일 종가」를 이름표
// 없는 「현재가」로 띄우던 것(`cb0270623`), 폰 시세 탭이 어제 종가 위에 초록
// 「실시세」 배지를 달던 것(`45ea0cc96`). 이 표만 남아 있었다.
//
// ★백엔드도 자산군마다 다르다(실측)★ `market_dashboard.build_us_stock` 은
// `_us_market_notice` 로 「실시간 근사 / 장마감 최근가 / 일봉·지연」을 가려 말하는데,
// `build_kr_stock` 은 값이 있으면 `notice = ""` 다 — **국내주식만 아무 말도 안 한다.**
//
// ── 새 문구를 짓지 않는다 ──────────────────────────────────────────────────
// 시세 탭이 쓰는 한 벌(`marketSessionView`)을 그대로 쓴다. 같은 장 상태를 두 화면이
// 다른 말로 적으면 고객은 어느 쪽이 맞는지 고를 수 없다.
//   · 「종가」라고 단정하지 않는다 — 백엔드 판정은 정규장만 보므로 시간외 체결가가
//     흐르는 중에 「종가」라 적으면 그것도 거짓이다(그 판단은 `marketSessionView`
//     머리말에 이미 적혀 있다).
//   · 코인은 24시간이라 물어볼 것이 없다 — 아무 말도 안 붙인다.
//   · 장이 열려 있거나 세션을 못 받았으면 **아무 말도 안 한다**(§178).

import {
  closedSessionBadgeLabel,
  sessionCaveatNote,
  sessionMarketFor,
  type SessionLike,
} from './marketSessionView';

/** 「등락 상위」 탭이 쓰는 자산 키 → 폰 자산군. `info.tsx` 의 표와 같은 한 벌이다. */
const MOVERS_ASSET_CLASS: Record<string, string> = {
  kr_stock: 'stock',
  us_stock: 'us_stock',
  coin: 'crypto',
};

/**
 * 이 자산이 장 상태를 **물어볼 수 있는가**. 물어볼 수 없으면 `null` 이고,
 * 그때는 화면이 세션을 조회하지도 않는다(쓸데없는 요청을 만들지 않는다).
 */
export function moversSessionMarket(moversAsset: string | null | undefined): string | null {
  const ac = MOVERS_ASSET_CLASS[(moversAsset ?? '').trim()];
  return ac ? sessionMarketFor(ac) : null;
}

/**
 * 표 위에 붙일 「언제 값인지」 한 줄. 붙일 말이 없으면 `null`.
 *
 * ★모르면 말하지 않는다★ 세션을 못 받은 회에 「장 마감」이라고 적으면, 장중에
 * 조회가 한 번 실패한 것을 고객이 «장이 닫혔다» 로 읽는다.
 */
export function moversSessionNote(
  moversAsset: string | null | undefined,
  session: SessionLike | null | undefined,
  now: Date = new Date(),
): string | null {
  if (!moversSessionMarket(moversAsset)) return null;   // 코인·모르는 값
  return closedSessionBadgeLabel(session, now);          // 열려 있거나 모르면 null
}

/**
 * 그 한 줄이 «달력이 다 담지 못한 판정» 이라는 서버의 단서. 붙일 말이 없으면 `null`.
 *
 * ★왜 필요했나(2026-09-23 · `git grep` · 소스로 셌다 · 추측 0건)★ 앞 조각
 * (`533772c9d`)이 시세 탭·주문 화면에 이 칸을 세웠는데, 같은 `market_session` 을
 * 읽는 자리가 하나 더 있었다 — 「정보 › 등락 상위」다. 그쪽만 `caveat` 를 버리고
 * 「장 마감 · N시간 뒤 개장」을 **단정해서** 적고 있었다. 임시공휴일처럼 서버 달력이
 * 못 담는 날에는 그 말이 틀리는데, 화면에는 틀릴 수 있다는 표시가 없었다.
 *
 * ★문구를 여기서 짓지 않는다★ `sessionCaveatNote` 가 서버 말을 그대로 옮긴다.
 *
 * ★닫힌 회에만 적는다★ 시세 탭이 세운 규약과 같다(`market.tsx` 의
 * `closedSessionBadge === null ? null : …`). 장중에도 매번 달면 화면만 시끄럽고,
 * 위 한 줄이 없는 회에 단서만 홀로 서면 무엇에 대한 단서인지 알 수 없다.
 */
export function moversSessionCaveat(
  moversAsset: string | null | undefined,
  session: SessionLike | null | undefined,
  now: Date = new Date(),
): string | null {
  if (moversSessionNote(moversAsset, session, now) === null) return null;
  return sessionCaveatNote(session);
}
