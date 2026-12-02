/**
 * 「시스템」 탭이 **하지 않는 일을 했다고 말하지 않는지** 못질한다.
 *
 * 2026-09-16 실측 — 로그인 뒤 하단 탭 「시스템」을 열고 「적용」을 눌렀더니
 * 「적용 완료 / 환경설정이 저장되었습니다」가 떴다. 그런데 그 값은 폰
 * 저장소(`alpha_system_settings_v1`)에만 남고 —
 *   · 그 키를 읽는 곳은 `src/store/settings.ts` 자신뿐이고(grep)
 *   · 서버로 보내는 API 는 `src/api/client.ts` 에 **0건**이다.
 * 즉 고객이 매수금 제한·매수전략·회차별 매도전략을 정성껏 채우고 「적용」을
 * 눌러도 매매에는 아무 영향이 없다. 「저장되었습니다」는 그것을 감췄다.
 */
import { describe, it, expect } from 'vitest';
import {
  systemApplyResultText,
  REAL_STRATEGY_ROUTE,
  SYSTEM_FORM_NOTICE_TITLE,
  SYSTEM_FORM_NOTICE_BODY,
  SYSTEM_FORM_NOTICE_CTA,
} from './systemFormScope';

describe('「적용」 알림 — ★매매에 반영됐다고 읽히지 않는다★', () => {
  const r = systemApplyResultText();

  it('제목이 «어디에» 저장됐는지 말한다', () => {
    expect(r.title).toContain('휴대폰');
    expect(r.title).not.toBe('적용 완료');
  });

  it('★종전 문구를 그대로 쓰지 않는다★', () => {
    const old = '환경설정이 저장되었습니다.';
    expect(r.message).not.toBe(old);
    expect(r.title + r.message).not.toContain('적용 완료');
  });

  it('매매 엔진에 가지 않는다는 사실을 말한다', () => {
    expect(r.message).toContain('매매 엔진');
    expect(r.message).toMatch(/전달되지 않|반영되지 않/);
  });

  it('되는 곳을 알려 준다', () => {
    expect(r.message).toContain('예약 매매');
  });

  it('「적용됐다」「반영됐다」로 끝나는 단정이 없다', () => {
    expect(r.message).not.toMatch(/매매에 적용되었|반영되었습니다/);
  });
});

describe('화면 맨 위 안내 — ★들어오자마자 알 수 있어야 한다★', () => {
  it('제목이 «아직 적용되지 않는다» 를 말한다', () => {
    expect(SYSTEM_FORM_NOTICE_TITLE).toContain('아직');
    expect(SYSTEM_FORM_NOTICE_TITLE).toContain('적용되지 않');
  });

  it('본문이 어디에 남는지와 어디로 가야 하는지 둘 다 말한다', () => {
    expect(SYSTEM_FORM_NOTICE_BODY).toContain('휴대폰');
    expect(SYSTEM_FORM_NOTICE_BODY).toContain('예약 매매');
  });

  it('버튼 이름이 목적지를 말한다', () => {
    expect(SYSTEM_FORM_NOTICE_CTA).toContain('예약 매매');
  });

  it('★고장났다고 말하지 않는다★ 잠긴 것도 오류도 아니다', () => {
    const all = SYSTEM_FORM_NOTICE_TITLE + SYSTEM_FORM_NOTICE_BODY;
    expect(all).not.toMatch(/오류|실패|고장|점검 중/);
  });
});

describe('목적지 — ★실제로 도는 화면이어야 한다★', () => {
  it('예약 매매 탭을 가리킨다 — 이 화면 아래 카드가 이미 쓰는 길이다', () => {
    expect(REAL_STRATEGY_ROUTE).toBe('/(tabs)/scheduled');
  });

  it('없는 화면(`/system-settings` 같은 것)을 가리키지 않는다', () => {
    expect(REAL_STRATEGY_ROUTE.startsWith('/')).toBe(true);
    expect(REAL_STRATEGY_ROUTE).not.toContain('undefined');
  });
});

describe('이 시험이 실제로 무엇을 잡는지(변이 확인)', () => {
  it('옛 알림이었다면 «매매 엔진» 검사가 걸린다', () => {
    const old = { title: '적용 완료', message: '환경설정이 저장되었습니다.' };
    expect(old.message).not.toContain('매매 엔진');   // ← 옛 문구는 이걸 못 통과한다
    expect(systemApplyResultText().message).toContain('매매 엔진');
  });
});
