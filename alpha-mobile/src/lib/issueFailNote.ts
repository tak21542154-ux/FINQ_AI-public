// 폰 시세 탭 > 이슈(뉴스·공시) 실패 안내 (2026-08-28)
//
// ★왜 이 파일이 생겼나★ `app/(tabs)/market.tsx` 의 `IssueSubtab` 은 두 요청을
// `.catch(() => null)` 로 감쌌다 — **예외를 통째로 버렸다.** 그래서
//   · 둘 다 실패하면 사유와 무관하게 "뉴스·공시 연결 실패 /
//     백엔드 연결을 확인해 주세요." 한 마디만 떴고,
//   · **한쪽만 실패하면 그 실패가 화면에서 아예 사라졌다.** 실패한 쪽 배열이
//     `[]` 가 되고 그 섹션은 `length > 0` 일 때만 그려지므로, 고객은 '공시가
//     없다' 고 읽는다. 실제로는 물어보지도 못한 것이다(§178).
//
// 두 라우트는 **로그인이 필요하다**(`market.py:1016`·`market.py:1091` 의
// `Depends(get_current_user)`). 그래서 세션이 만료되면 `api/client.ts:143·146` 이
// `인증 만료` 를 던지는데, 화면은 통신을 의심하게 만들었다 — 다시 로그인해야
// 풀릴 일에 새로고침만 반복하게 된다.
//
// 사유를 문장으로 만드는 규칙은 시세 쪽 `quoteFailNote.ts` 한 벌을 그대로 쓴다
// (규칙을 두 벌로 두지 않는다). ★사유를 해석하지 않는다★ — 받은 말을 그대로
// 전하고 어느 요청이 막혔는지만 덧붙인다.

import { quoteFailNote, type QuoteRoute } from './quoteFailNote';

// ★2026-10-17 — 뉴스 경로가 `/api/market/news` 로 바뀌었다★ 종전 `/api/info/news` 는
// DB 테이블(`news`)을 읽는데 그 테이블에 **쓰는 코드가 백엔드 전체에 0곳**이라
// 언제나 `[]` 였다(§178 — `app/models/models.py:181` 의 `News` 를 `INSERT` 하는
// 자리를 `app/` 전수로 세어 0건). 그래서 폰 「이슈」 탭의 「최근 뉴스」 는 영영
// 「수집된 뉴스가 아직 없습니다」 였다 — PC 는 2026-08 부터 네이버 금융을 실시간
// 파싱하는 `/api/market/news/{code}` 를 읽어 **실데이터를 적고 있었다**.
// 종목별로 거르는 것도 이 경로뿐이다(종전 라우트는 `stock_code` 를 받기만 하고
// 쓰지 않는다 — `app/api/routes/info.py:14`).
export const NEWS_ROUTE: QuoteRoute = { label: '뉴스', path: '/api/market/news' };
// ★2026-10-17 — 공시 경로도 `/api/market/disclosures` 로 바뀌었다★ 뉴스와 ⟪같은
// 병·같은 치료⟫ 다. 종전 `/api/info/disclosure` 는 `disclosures` 테이블을 읽는데
// 그 테이블에 **쓰는 코드가 백엔드 전체에 0곳**이라 언제나 `[]` 였고(§178 —
// `app/models/models.py:201` 의 `Disclosure` 를 `INSERT` 하는 자리를 `app/` 전수로
// 세어 0건), 폰 「이슈」 탭의 ⟪공시⟫ 는 영영 「수집된 공시가 아직 없습니다」 였다.
// PC 는 `/api/market/disclosures/{code}`(네이버 종목공시 JSON)를 읽어 **실데이터를
// 적는다**. 종목별로 거르는 것도 이 경로뿐이다 — 종전 라우트는 `stock_code` 를
// 받기만 하고 `filter` 가 0줄이다(`app/api/routes/info.py:14`).
export const DISCLOSURE_ROUTE: QuoteRoute = { label: '공시', path: '/api/market/disclosures' };

/** 둘 다 막혔고 사유도 같을 때 — 라우트 둘을 한 줄에 적는다. */
const BOTH_ROUTE: QuoteRoute = {
  label: '뉴스·공시',
  path: '/api/market/news · /api/market/disclosures',
};

/** 던져진 값에서 비교에 쓸 문자열만 꺼낸다(없으면 빈 문자열). */
function messageOf(err: unknown): string {
  return (err instanceof Error ? err.message : typeof err === 'string' ? err : '').trim();
}

/**
 * 한쪽 섹션이 막혔을 때 그 섹션 자리에 적을 안내문.
 * 첫 줄은 받은 말 그대로, 둘째 줄은 `요청: {라벨} {경로}`.
 */
export function issueSectionNote(route: QuoteRoute, err: unknown): string {
  return quoteFailNote(route, err);
}

/**
 * 뉴스·공시가 **둘 다** 막혔을 때 빈상태에 적을 안내문.
 *
 * 사유가 같으면(세션 만료·서버 미응답처럼 대개 같다) 한 벌로 합쳐 라우트 둘을
 * 함께 적고, 다르면 두 사유를 각각 제 줄에 적는다 — 한쪽 사유로 다른 쪽을
 * 대신 말하지 않는다(§178).
 */
export function issueFailHint(newsErr: unknown, discErr: unknown): string {
  if (messageOf(newsErr) === messageOf(discErr)) {
    return quoteFailNote(BOTH_ROUTE, newsErr);
  }
  return [
    quoteFailNote(NEWS_ROUTE, newsErr),
    quoteFailNote(DISCLOSURE_ROUTE, discErr),
  ].join('\n');
}
