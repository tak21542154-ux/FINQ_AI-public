import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { NETWORK_FAIL_TEXT } from './apiErrorText';
import {
  regUnknownNote,
  regStateNote,
  REG_UNKNOWN_DEFAULT_NOTE,
  REG_LOADING_NOTE,
  SCHEDULED_LIST_ROUTE,
  regStateAction,
} from './scheduledRegNote';
import {
  SCHEDULED_ACTION_LABEL,
  SCHEDULED_ROUTE,
  SCHEDULED_SCREEN_TITLE,
  SCHEDULED_WHERE,
  SYSTEM_TAB_LABEL,
} from './scheduledResumeGuide';

describe('scheduledRegNote — 등록 여부를 왜 모르는지 말한다(조각 ㊳′)', () => {
  it('세션이 끊긴 것을 숨기지 않는다', () => {
    const s = regUnknownNote(new Error('인증 만료'));
    expect(s).toContain('인증 만료');
    // 관측 사실과 할 일은 그대로 남는다 — 사유를 해석해 안내를 지우지 않는다.
    expect(s).toContain('이미 등록한 종목인지 표시하지 못했습니다.');
    expect(s).toContain(`등록 전에 아래 [${SCHEDULED_ACTION_LABEL}] 를 눌러 확인해 주세요.`);
  });

  it('서버가 지은 말(API Error detail)을 그대로 싣는다', () => {
    const s = regUnknownNote(new Error('API Error: 503 — 예약 매매 서비스 점검 중입니다'));
    expect(s).toContain('예약 매매 서비스 점검 중입니다');
    expect(s).not.toContain('API Error');
  });

  it('절전 기상 안내를 그대로 전한다', () => {
    const s = regUnknownNote(
      new Error('서버가 응답하지 않습니다 (110초 대기). 절전에서 깨어나는 중일 수 있습니다'),
    );
    expect(s).toContain('절전에서 깨어나는 중');
  });

  it('어느 라우트가 막혔는지 적는다', () => {
    const s = regUnknownNote(new Error('인증 만료'));
    expect(s).toContain(`요청: ${SCHEDULED_LIST_ROUTE.label} ${SCHEDULED_LIST_ROUTE.path}`);
    expect(SCHEDULED_LIST_ROUTE.path).toBe('/api/strategies/scheduled');
  });

  it('사유를 한 마디도 못 얻으면 종전 문구 그대로다 — 화면이 한 글자도 안 바뀐다', () => {
    for (const e of [undefined, null, new Error(''), '   ']) {
      expect(regUnknownNote(e)).toBe(REG_UNKNOWN_DEFAULT_NOTE);
    }
    // 종전에 JSX 가 공백 하나로 잇던 두 문장 그대로.
    expect(REG_UNKNOWN_DEFAULT_NOTE).toBe(
      '내 예약 매매 목록을 불러오지 못해, 이미 등록한 종목인지 표시하지 못했습니다. ' +
      `등록 전에 아래 [${SCHEDULED_ACTION_LABEL}] 를 눌러 확인해 주세요. ` +
      `나중에는 ${SCHEDULED_WHERE} 에서도 볼 수 있습니다.`,
    );
  });

  // ── 조각 ㉠⁴ — 서버에 닿지도 못한 실패가 영어로 나가던 것 ──────────
  it('서버에 닿지도 못한 실패는 한국어로 말하고 영어를 남기지 않는다', () => {
    const s = regUnknownNote(new Error('Network request failed'));
    expect(s).toContain(NETWORK_FAIL_TEXT);
    expect(s).not.toContain('Network request failed');
    expect(s).toContain('이미 등록한 종목인지 표시하지 못했습니다.');
  });

  it('기술 문자열만 온 갈래에서는 원문을 뒤에 남긴다', () => {
    const s = regUnknownNote(new Error('API Error: 500'));
    expect(s).toContain('API Error: 500');
    expect(s).toContain('이미 등록한 종목인지 표시하지 못했습니다.');
  });

  it('원인을 단정하지 않는다 — 관측 문장은 갈래를 가리지 않고 같다', () => {
    for (const e of [new Error('인증 만료'), new Error('API Error: 500 — 서버 오류'), null]) {
      expect(regUnknownNote(e)).toContain('내 예약 매매 목록을 불러오지 못해');
    }
  });
});

describe("regStateNote — '아직 읽는 중' 을 '못 읽었다' 로 말하지 않는다(조각 ㊳″)", () => {
  it('읽는 중에는 실패했다고 하지 않는다', () => {
    const s = regStateNote('loading', '');
    expect(s).toBe(REG_LOADING_NOTE);
    // 종전에 이 구간에서 뜨던 틀린 말이 한 조각도 남으면 안 된다.
    expect(s).not.toContain('불러오지 못해');
    expect(s).not.toContain('표시하지 못했습니다');
  });

  it('읽는 중이면 지난번 실패 사유를 다시 세우지 않는다', () => {
    // 실패 → 화면 재진입 → 다시 받는 중. 사유는 아직 손에 쥐고 있지만 지금은 참이 아니다.
    const stale = regUnknownNote(new Error('인증 만료'));
    expect(regStateNote('loading', stale)).toBe(REG_LOADING_NOTE);
    expect(regStateNote('loading', stale)).not.toContain('인증 만료');
  });

  it('다 읽었으면 아무 말도 하지 않는다 — 배지가 답이다', () => {
    expect(regStateNote('known', '')).toBeNull();
    expect(regStateNote('known', regUnknownNote(new Error('인증 만료')))).toBeNull();
  });

  it("못 읽었으면 사유를 그대로 낸다 — 조각 ㊳′ 가 넣은 문장이 안 바뀐다", () => {
    const note = regUnknownNote(new Error('API Error: 503 — 예약 매매 서비스 점검 중입니다'));
    expect(regStateNote('failed', note)).toBe(note);
    expect(regStateNote('failed', note)).toContain('예약 매매 서비스 점검 중입니다');
  });

  it('사유를 한 마디도 못 얻은 실패는 종전 문구 그대로다', () => {
    expect(regStateNote('failed', '')).toBe(REG_UNKNOWN_DEFAULT_NOTE);
  });
});

/** 폰 앱 뿌리 — 전제를 «소스로» 되재는 시험들이 쓴다(조건검색 시험과 같은 꼴). */
const ROOT = join(__dirname, '..', '..');
const src = (rel: string) => readFileSync(join(ROOT, rel), 'utf-8');

/* ── 조각 ᵈʳᵛ-o¹ᵇ⁹ — 「예약 매매」 는 탭이 아니다 ─────────────────────────── */
describe('regStateAction — 없는 탭으로 보내지 않고, 그 자리에서 누르게 한다', () => {
  it('★전제★ 폰 탭줄에 「예약 매매」 라는 탭이 없다 — `href: null` 이다', () => {
    const layout = src('app/(tabs)/_layout.tsx');
    // 탭바에 서는 것은 `title:` 을 가진 다섯뿐이다.
    const titles = [...layout.matchAll(/title:\s*(?:'([^']+)'|([A-Z_]+))/g)]
      .map((m) => m[1] ?? m[2]);
    expect(titles).toHaveLength(5);
    expect(titles.some((t) => t.includes('예약'))).toBe(false);
    // 그리고 그 화면은 탭바에서 명시적으로 빠져 있다.
    expect(layout).toMatch(/name="scheduled"\s+options=\{\{\s*href:\s*null/);
  });

  it('★전제★ 「시스템」 탭은 실재한다 — 안내가 가리키는 그 한 걸음이다', () => {
    const layout = src('app/(tabs)/_layout.tsx');
    // 손으로 적은 사본이 아니라 같은 상수를 그린다(두 벌이면 한쪽이 낡는다).
    expect(layout).toContain('title: SYSTEM_TAB_LABEL');
    expect(SYSTEM_TAB_LABEL).toBe('시스템');
  });

  it('★전제★ 「시스템」 탭 안에 「예약 매매」 로 들어가는 카드가 있다', () => {
    const system = src('app/(tabs)/system.tsx');
    expect(system).toContain('title={SCHEDULED_SCREEN_TITLE}');
    expect(system).toContain(SCHEDULED_ROUTE);
  });

  it('가리키는 자리에 탭 한 걸음이 적혀 있다 — 「탭」 이라 부르지 않는다', () => {
    expect(SCHEDULED_WHERE).toBe(`「${SYSTEM_TAB_LABEL}」 탭 › 「${SCHEDULED_SCREEN_TITLE}」`);
    expect(REG_UNKNOWN_DEFAULT_NOTE).not.toContain('예약 매매 탭');
    expect(regUnknownNote(new Error('인증 만료'))).not.toContain('예약 매매 탭');
  });

  it('못 읽은 회에는 그 자리에서 누를 것을 준다', () => {
    const action = regStateAction('failed');
    expect(action).toEqual({ label: SCHEDULED_ACTION_LABEL, route: SCHEDULED_ROUTE });
    // 글에 적은 버튼 이름과 실제 버튼 글자가 한 벌이다.
    expect(REG_UNKNOWN_DEFAULT_NOTE).toContain(`[${action!.label}]`);
  });

  it('아직 읽는 중이면 가라고 하지 않는다 — 잠시 뒤 이 화면이 답한다(§178)', () => {
    expect(regStateAction('loading')).toBeNull();
    expect(REG_LOADING_NOTE).not.toContain(SCHEDULED_ACTION_LABEL);
  });

  it('다 읽은 회에는 줄도 버튼도 서지 않는다', () => {
    expect(regStateNote('known', '')).toBeNull();
    expect(regStateAction('known')).toBeNull();
  });

  it('그 경로에 실제 화면이 있고, 다른 안내도 같은 한 벌을 쓴다', () => {
    expect(existsSync(join(ROOT, `app${SCHEDULED_ROUTE}.tsx`))).toBe(true);
    // 경로 문자열이 두 벌이 되지 않았는지 — 「시스템」 폼 안내도 이 상수를 쓴다.
    const scope = src('src/lib/systemFormScope.ts');
    expect(scope).toContain('REAL_STRATEGY_ROUTE = SCHEDULED_ROUTE');
  });

  it('조건검색 화면이 그 버튼을 실제로 그린다 — 안 그리면 글이 거짓말이 된다', () => {
    const screen = src('app/condition-search.tsx');
    expect(screen).toContain('regStateAction');
    expect(screen).toContain('router.push(regAction.route');
    expect(screen).toContain('{regAction.label}');
  });
});
