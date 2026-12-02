import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { headerActionRoutes, deadHeaderActions } from './headerActionRoutes';
import { LOGIN_PATH } from './signOut';
import { SUPPORT_BOARD_PATH } from './supportOpenRequest';

describe('headerActionRoutes — 순수 판정(소스 글자를 센다)', () => {
  it('`?? (() => …)` 가 붙은 자리만 「갈 곳을 안다」', () => {
    const src = `
      onPress={props.onA}
      onPress={props.onB ?? (() => go())}
    `;
    expect(headerActionRoutes(src)).toEqual([
      { prop: 'onA', hasFallback: false },
      { prop: 'onB', hasFallback: true },
    ]);
  });

  it('줄바꿈·공백이 끼어도 `??` 를 놓치지 않는다', () => {
    const src = 'onPress={props.onC\n            ?? (() => go())}';
    expect(headerActionRoutes(src)).toEqual([{ prop: 'onC', hasFallback: true }]);
  });

  it('`props.` 가 아닌 자리는 세지 않는다 — 지어내지 않는다(§178)', () => {
    const src = 'onPress={onLocal} onPress={() => go()} onPress={props.onD}';
    expect(headerActionRoutes(src)).toEqual([{ prop: 'onD', hasFallback: false }]);
  });

  it('같은 이름이 두 번 그려지면 두 번 센다(화면이 그리는 자리 수다)', () => {
    const src = 'onPress={props.onE} onPress={props.onE}';
    expect(headerActionRoutes(src)).toHaveLength(2);
  });

  it('deadHeaderActions 는 «눌러도 아무 일 없는» 이름만, 중복 없이 낸다', () => {
    const src = 'onPress={props.onE} onPress={props.onE} onPress={props.onF ?? (() => go())}';
    expect(deadHeaderActions(src)).toEqual(['onE']);
  });

  it('손잡이가 0개면 빈 목록이다 — 없는 것을 만들지 않는다', () => {
    expect(headerActionRoutes('')).toEqual([]);
    expect(deadHeaderActions('')).toEqual([]);
  });

  it('여러 번 불러도 같은 답이다(정규식 상태가 새지 않는다)', () => {
    const src = 'onPress={props.onG ?? (() => go())}';
    expect(headerActionRoutes(src)).toEqual(headerActionRoutes(src));
  });
});

/* 진짜 화면을 연다 — 표를 베껴 적지 않는다. */
const HEADER = readFileSync(join(__dirname, '..', 'ui', 'TopHeader.tsx'), 'utf-8');

describe('TopHeader 배선 — 상단줄 [상담원연결] 이 갈 곳을 안다', () => {
  it('★이 조각이 고친 자리★ onSupport 는 안 넘어와도 스스로 갈 곳을 안다', () => {
    const support = headerActionRoutes(HEADER).find((r) => r.prop === 'onSupport');
    expect(support).toBeDefined();
    expect(support!.hasFallback).toBe(true);
  });

  it('갈 곳은 게시판 라우트 상수다 — 경로를 글자로 다시 적지 않는다', () => {
    expect(HEADER).toContain('SUPPORT_BOARD_PATH');
    expect(SUPPORT_BOARD_PATH).toBe('/support');
    // 상수를 쓰므로 헤더 안에 `'/support'` 리터럴이 생기면 안 된다(두 벌이 갈린다).
    expect(HEADER).not.toContain("'/support'");
  });

  it('[상담원연결] 버튼이 그대로 있다 — 새 어휘 0글자', () => {
    expect(HEADER).toContain('상담원연결');
  });

  it('★남은 것을 정직하게 센다(§178)★ 이제 죽어 있는 손잡이가 0개다', () => {
    // 이 목록이 늘어나는 날(= 갈 곳 없는 손잡이가 새로 생기는 날) 이 시험이
    // 먼저 빨강이 되어, 그 회차가 BACKLOG 와 이 census 를 함께 고치게 한다.
    // ★2026-09-30 조각 ᵈʳᵛ-ʰᵈʳˢᵘᵖ¹ 이 `onLogout` 을 이 목록에서 뺐다★
    // ★2026-09-30 조각 ᵈʳᵛ-ʰᵈʳˢᵘᵖ² 가 `onRefresh` 를 빼면서 이 목록이 비었다★
    //   — 네 손잡이(상담원연결·로그아웃·알림·설정)와 새로고침이 모두 갈 곳을 안다.
    expect(deadHeaderActions(HEADER)).toEqual([]);
  });
});

describe('TopHeader 배선 — 상단줄 [로그아웃] 이 나가는 길을 안다 (조각 ᵈʳᵛ-ʰᵈʳˢᵘᵖ¹)', () => {
  it('★이 조각이 고친 자리★ onLogout 은 안 넘어와도 스스로 나가는 길을 안다', () => {
    const logout = headerActionRoutes(HEADER).find((r) => r.prop === 'onLogout');
    expect(logout).toBeDefined();
    expect(logout!.hasFallback).toBe(true);
  });

  it('★길을 베껴 적지 않았다★ 설정 화면이 쓰던 그 한 벌(`lib/signOut`)을 부른다', () => {
    expect(HEADER).toContain('confirmSignOut(');
    expect(HEADER).toContain('appSignOutSteps');
    // 확인 문구를 헤더에 다시 적으면 두 벌로 갈린다 — 상수는 `lib/signOut` 에만 있다.
    expect(HEADER).not.toContain('로그아웃하시겠습니까?');
    // 로그인 경로도 상수로만 쓴다.
    expect(HEADER).toContain('LOGIN_PATH');
    expect(LOGIN_PATH).toBe('/login');
    expect(HEADER).not.toContain("'/login'");
  });

  it('[로그아웃] 아이콘의 이름표·모양은 세션 판정 한 벌에서 온다 — 새 어휘 0글자', () => {
    // 2026-11-08: 비로그인이면 같은 자리가 [로그인] 이 된다(`lib/headerSessionAction`).
    //   이름표·아이콘을 헤더에 글자로 박지 않고 그 판정이 준 값을 그린다.
    expect(HEADER).toContain('headerSessionAction(');
    expect(HEADER).toContain('accessibilityLabel={sessionAction.label}');
    expect(HEADER).toContain('name={sessionAction.icon}');
    expect(HEADER).not.toContain('accessibilityLabel="로그아웃"');
  });

  it('★비로그인이면 확인 물음 없이 로그인 화면으로 간다★ 세션이 있을 때만 confirmSignOut', () => {
    const at = HEADER.indexOf("sessionAction.kind === 'signIn'");
    expect(at).toBeGreaterThan(-1);
    const branch = HEADER.slice(at, HEADER.indexOf('confirmSignOut(', at));
    expect(branch).toContain('router.push(LOGIN_PATH');
    // 세션 변화를 듣는다 — 로그인·만료 뒤에 아이콘이 낡지 않는다.
    expect(HEADER).toContain('auth.onSessionChange(');
  });
});

/* 이 헤더를 그리는 자리는 온 앱에 하나뿐이다 — 그 사실이 이 조각의 근거였다. */
const TABS_LAYOUT = readFileSync(
  join(__dirname, '..', '..', 'app', '(tabs)', '_layout.tsx'),
  'utf-8',
);

describe('헤더를 그리는 자리 — onSupport 를 넘기는 곳이 0곳이다', () => {
  it('탭 레이아웃은 notificationUnread 만 넘긴다', () => {
    expect(TABS_LAYOUT).toContain('<TopHeader variant="main" notificationUnread={notificationUnread} />');
    expect(TABS_LAYOUT).not.toContain('onSupport');
  });
});
