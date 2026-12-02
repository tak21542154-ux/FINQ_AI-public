import { describe, it, expect } from 'vitest';
import { NETWORK_FAIL_TEXT } from './apiErrorText';
import {
  notificationsFailNote,
  auditFailNote,
  briefingFailNote,
  NOTIFICATIONS_ROUTE,
  AUDIT_ROUTE,
  BRIEFING_ROUTE,
  BRIEFING_FAIL_TITLE,
} from './recordsFailNote';

describe('recordsFailNote — 실패 사유를 버리지 않는다(조각 ㋿¹⁴⁹)', () => {
  it('세션이 끊긴 것을 네트워크 문제라고 말하지 않는다', () => {
    const s = notificationsFailNote(new Error('인증 만료'));
    expect(s).toContain('인증 만료');
    // 종전에는 이 갈래에서도 통신을 의심하게 만들었다.
    expect(s).not.toContain('네트워크·서버 상태를 확인');
  });

  it('서버가 지은 말(API Error detail)을 그대로 싣는다', () => {
    const s = auditFailNote(new Error('API Error: 500 — 감사 저장소에 접근하지 못했습니다'));
    expect(s).toContain('감사 저장소에 접근하지 못했습니다');
    expect(s).not.toContain('API Error');
  });

  it('절전 기상 안내를 새로고침 안내로 덮지 않는다', () => {
    const s = auditFailNote(
      new Error('서버가 응답하지 않습니다 (110초 대기). 절전에서 깨어나는 중일 수 있습니다'),
    );
    expect(s).toContain('절전에서 깨어나는 중');
  });

  it('사유를 한 마디도 못 얻으면 종전 문구를 그대로 쓴다', () => {
    const s = notificationsFailNote(undefined);
    expect(s).toContain('네트워크·서버 상태를 확인한 뒤 당겨서 새로고침해 주세요.');
    // `quoteFailNote` 의 기본 문구가 새어 나오면 안 된다 — 이 화면은 '당겨서 새로고침' 이다.
    expect(s).not.toContain('서버 연결을 확인해 주세요.');
  });

  // ── 조각 ㉠⁴ — 서버에 닿지도 못한 실패가 영어로 나가던 것 ──────────
  it('서버에 닿지도 못한 실패는 한국어로 말하고 영어를 남기지 않는다', () => {
    const s = notificationsFailNote(new Error('Network request failed'));
    expect(s).toContain(NETWORK_FAIL_TEXT);
    expect(s).not.toContain('Network request failed');
  });

  it('기술 문자열만 온 경우 종전 문구를 앞세우고 원문은 뒤에 남긴다', () => {
    const s = notificationsFailNote(new Error('API Error: 500'));
    expect(s).toContain('네트워크·서버 상태를 확인한 뒤 당겨서 새로고침해 주세요.');
    expect(s).toContain('API Error: 500');
  });

  it('어느 요청이 막혔는지 라우트를 남긴다', () => {
    expect(notificationsFailNote(new Error('인증 만료'))).toContain(
      `요청: ${NOTIFICATIONS_ROUTE.label} ${NOTIFICATIONS_ROUTE.path}`,
    );
    expect(auditFailNote(new Error('인증 만료'))).toContain(
      `요청: ${AUDIT_ROUTE.label} ${AUDIT_ROUTE.path}`,
    );
  });

  it('지어내지 않는다는 약속은 어느 갈래에서도 남는다(§178)', () => {
    expect(notificationsFailNote(new Error('인증 만료'))).toContain('예시 알림으로 대체하지 않습니다.');
    expect(auditFailNote(null)).toContain('예시 기록으로 대체하지 않습니다.');
  });
});

describe('briefingFailNote — 시장 브리핑도 사유를 버리지 않는다(조각 ㊳¹¹)', () => {
  it('세션이 끊긴 것을 네트워크 문제라고 말하지 않는다', () => {
    const s = briefingFailNote(new Error('인증 만료'));
    expect(s).toContain('인증 만료');
    // 종전에는 이 갈래에서도 「네트워크·서버 상태를 확인한 뒤 당겨서 새로고침」 이라
    // 말해, 아무리 당겨도 안 풀리는 고객이 통신을 의심했다.
    expect(s).not.toContain('네트워크·서버 상태를 확인');
  });

  it('서버가 지은 말(API Error detail)을 그대로 싣는다', () => {
    const s = briefingFailNote(new Error('API Error: 503 — 브리핑 생성이 아직 끝나지 않았습니다'));
    expect(s).toContain('브리핑 생성이 아직 끝나지 않았습니다');
    expect(s).not.toContain('API Error');
  });

  it('절전 기상 안내를 새로고침 안내로 덮지 않는다', () => {
    const s = briefingFailNote(
      new Error('서버가 응답하지 않습니다 (110초 대기). 절전에서 깨어나는 중일 수 있습니다'),
    );
    expect(s).toContain('절전에서 깨어나는 중');
  });

  it('사유를 한 마디도 못 얻으면 종전 문구를 그대로 쓴다', () => {
    const s = briefingFailNote(undefined);
    expect(s).toContain('네트워크·서버 상태를 확인한 뒤 당겨서 새로고침해 주세요.');
    // `quoteFailNote` 의 기본 문구가 새어 나오면 안 된다 — 이 화면도 '당겨서 새로고침' 이다.
    expect(s).not.toContain('서버 연결을 확인해 주세요.');
  });

  it('어느 요청이 막혔는지 라우트를 남긴다 — 지어낸 경로가 아니다', () => {
    expect(BRIEFING_ROUTE.path).toBe('/api/briefing/today'); // `client.ts:654` getTodayBriefings
    expect(briefingFailNote(new Error('인증 만료'))).toContain(
      `요청: ${BRIEFING_ROUTE.label} ${BRIEFING_ROUTE.path}`,
    );
  });

  it('추정치로 대체하지 않는다는 약속은 어느 갈래에서도 마지막 줄로 남는다(§178)', () => {
    // 이 화면은 예전에 `buildDemoBriefing()` 으로 하드코딩 시세와 매매신호를 띄웠다.
    // 그 약속을 못박은 채로 고친다.
    for (const err of [new Error('인증 만료'), new Error('Network request failed'), null]) {
      expect(briefingFailNote(err).split('\n').pop()).toBe('추정치로 대체하지 않습니다.');
    }
  });

  it('빈상태 제목은 종전 그대로다 — 어느 갈래에서도 참인 관측 사실이다', () => {
    expect(BRIEFING_FAIL_TITLE).toBe('브리핑을 불러오지 못했습니다');
  });
});
