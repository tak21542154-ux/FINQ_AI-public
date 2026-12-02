import { describe, it, expect } from 'vitest';
import { NETWORK_FAIL_TEXT } from './apiErrorText';
import {
  issueFailHint,
  issueSectionNote,
  NEWS_ROUTE,
  DISCLOSURE_ROUTE,
} from './issueFailNote';

// 실제로 `api/client.ts` 가 던지는 말들 (client.ts:95·143·146·158)
const AUTH = new Error('인증 만료');
const COLD = new Error(
  '서버가 응답하지 않습니다 (110초 대기). 무료 플랜 서버가 절전에서 깨어나는 중일 수 있습니다.',
);
const HTTP500 = new Error('API Error: 500');
const DETAIL503 = new Error('API Error: 503 — 뉴스 수집기가 내려가 있습니다');

describe('issueSectionNote — 한쪽만 막혔을 때', () => {
  it('사유를 그대로 전하고 어느 요청인지 밝힌다', () => {
    expect(issueSectionNote(DISCLOSURE_ROUTE, AUTH)).toBe(
      '인증 만료\n요청: 공시 /api/market/disclosures',
    );
  });

  it('백엔드 detail 은 접두사를 떼고 낸다', () => {
    expect(issueSectionNote(NEWS_ROUTE, DETAIL503)).toBe(
      '뉴스 수집기가 내려가 있습니다\n요청: 뉴스 /api/market/news',
    );
  });

  // ── 조각 ㉠⁴ — 서버에 닿지도 못한 실패가 영어로 나가던 것 ──────────
  it('서버에 닿지도 못한 실패는 한국어로 말하고 영어를 남기지 않는다', () => {
    expect(issueSectionNote(NEWS_ROUTE, new Error('Network request failed'))).toBe(
      `${NETWORK_FAIL_TEXT}\n요청: 뉴스 /api/market/news`,
    );
  });

  it('그 밖의 기술 문자열은 기존 문구를 앞세우고 뒤로 내린다', () => {
    expect(issueSectionNote(NEWS_ROUTE, new Error('API Error: 500'))).toBe(
      '서버 연결을 확인해 주세요.\n요청: 뉴스 /api/market/news · API Error: 500',
    );
  });
});

describe('issueFailHint — 둘 다 막혔을 때', () => {
  it('사유가 같으면 한 벌로 합치고 라우트 둘을 함께 적는다', () => {
    expect(issueFailHint(AUTH, new Error('인증 만료'))).toBe(
      '인증 만료\n요청: 뉴스·공시 /api/market/news · /api/market/disclosures',
    );
  });

  it('콜드스타트 안내도 그대로 전한다 — 다시 눌러도 소용없다고 읽히던 자리', () => {
    const hint = issueFailHint(COLD, COLD);
    expect(hint.startsWith('서버가 응답하지 않습니다 (110초 대기).')).toBe(true);
    expect(hint).toContain('요청: 뉴스·공시 /api/market/news · /api/market/disclosures');
  });

  it('사유가 다르면 두 사유를 각각 제 줄에 적는다 — 한쪽으로 다른 쪽을 말하지 않는다', () => {
    expect(issueFailHint(DETAIL503, AUTH)).toBe(
      '뉴스 수집기가 내려가 있습니다\n요청: 뉴스 /api/market/news\n' +
        '인증 만료\n요청: 공시 /api/market/disclosures',
    );
  });

  it('둘 다 사유가 없으면 기존 문구를 그대로 쓴다 — 지어내지 않는다', () => {
    expect(issueFailHint(null, null)).toBe(
      '서버 연결을 확인해 주세요.\n요청: 뉴스·공시 /api/market/news · /api/market/disclosures',
    );
  });

  it('같은 HTTP 상태만 온 경우에도 기술 문자열은 뒷줄로 내린다', () => {
    expect(issueFailHint(HTTP500, new Error('API Error: 500'))).toBe(
      '서버 연결을 확인해 주세요.\n' +
        '요청: 뉴스·공시 /api/market/news · /api/market/disclosures · API Error: 500',
    );
  });
});

// ★2026-10-17 — 뉴스가 ⟪영영 빈 테이블⟫ 을 읽고 있었다★ 이 못을 박아 두는 까닭은
// 되돌아가지 못하게 하려는 것이다. `/api/info/news` 는 `news` 테이블을 읽는데
// 그 테이블에 `INSERT` 하는 코드가 백엔드 `app/` 전체에 ★0곳★ 이라 응답이 언제나
// `[]` 였다 — 폰 「이슈」 탭의 「최근 뉴스」 가 영영 「수집된 뉴스가 아직 없습니다」
// 였던 사유다. 실데이터를 내는 자리는 `/api/market/news/{code}`(네이버 금융 실시간
// 파싱)이고 PC 는 처음부터 그쪽을 읽었다.
describe('뉴스 경로 — 실데이터가 있는 쪽을 가리켜야 한다', () => {
  it('NEWS_ROUTE 는 빈 테이블(`/api/info/news`)이 아니라 `/api/market/news` 다', () => {
    expect(NEWS_ROUTE.path).toBe('/api/market/news');
    expect(NEWS_ROUTE.path).not.toContain('/api/info/');
  });

  it('공시는 아직 그 테이블이다 — 사실을 그대로 적는다(§178)', () => {
    expect(DISCLOSURE_ROUTE.path).toBe('/api/market/disclosures');
  });
});
