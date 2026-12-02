// 상단줄 [새로고침] 버스 — 조각 ᵈʳᵛ-ʰᵈʳˢᵘᵖ²
//
// ★이 시험이 못 박는 것★ ⑴ 등록이 0건이면 **아무 일도 안 한다**(그리고 헤더가 잠근다)
// ⑵ 포커스를 쥔 화면(맨 위)이 불린다 ⑶ 포커스 교대 정리가 늦게 와도 새 화면이 살아 있다
// ⑷ 헤더·네 탭의 배선이 **실제 소스에** 있다(표를 베껴 적지 않는다).
import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import {
  headerRefreshAccessibilityLabel,
  isTabRefreshAvailable,
  registerTabRefresher,
  requestTabRefresh,
  subscribeTabRefreshAvailability,
} from './tabRefreshBus';

const ROOT = join(__dirname, '..', '..');
const read = (rel: string) => readFileSync(join(ROOT, rel), 'utf-8');

describe('tabRefreshBus — 등록이 없을 때', () => {
  it('부를 자리가 없으면 false 를 돌려주고 아무 일도 안 한다', () => {
    expect(isTabRefreshAvailable()).toBe(false);
    expect(requestTabRefresh()).toBe(false);
  });

  it('★헤더가 잠긴 사유를 읽어 준다(§178)★', () => {
    expect(headerRefreshAccessibilityLabel(true)).toBe('새로고침');
    expect(headerRefreshAccessibilityLabel(false)).toContain('다시 불러올 것이 없습니다');
    // 잠긴 회에 그냥 「새로고침」으로 읽히면 낭독기 고객이 눌러도 되는 줄로 듣는다.
    expect(headerRefreshAccessibilityLabel(false)).not.toBe('새로고침');
  });
});

describe('tabRefreshBus — 걸어 둔 자리를 부른다', () => {
  it('등록하면 풀리고, 누르면 그 함수가 불리고, 해제하면 다시 잠긴다', () => {
    const run = vi.fn();
    const off = registerTabRefresher(run);
    expect(isTabRefreshAvailable()).toBe(true);
    expect(requestTabRefresh()).toBe(true);
    expect(run).toHaveBeenCalledTimes(1);
    off();
    expect(isTabRefreshAvailable()).toBe(false);
    expect(requestTabRefresh()).toBe(false);
    expect(run).toHaveBeenCalledTimes(1); // 해제 뒤에는 안 불린다
  });

  it('★맨 위(= 지금 포커스를 쥔 화면)만 불린다★', () => {
    const first = vi.fn();
    const second = vi.fn();
    const offFirst = registerTabRefresher(first);
    const offSecond = registerTabRefresher(second);
    requestTabRefresh();
    expect(second).toHaveBeenCalledTimes(1);
    expect(first).not.toHaveBeenCalled();
    offSecond();
    requestTabRefresh(); // 새 탭이 빠지면 밑에 있던 것이 다시 맨 위다
    expect(first).toHaveBeenCalledTimes(1);
    offFirst();
  });

  it('★포커스 교대 정리가 «늦게» 와도 새 화면이 살아 있다 — 한 칸으로 두면 깨지는 자리다★', () => {
    const oldTab = vi.fn();
    const newTab = vi.fn();
    const offOld = registerTabRefresher(oldTab);
    const offNew = registerTabRefresher(newTab); // 새 탭이 먼저 등록되고
    offOld();                                    // 옛 탭 정리가 뒤늦게 돈다
    expect(isTabRefreshAvailable()).toBe(true);
    expect(requestTabRefresh()).toBe(true);
    expect(newTab).toHaveBeenCalledTimes(1);
    expect(oldTab).not.toHaveBeenCalled();
    offNew();
  });

  it('해제를 두 번 불러도 남의 등록을 지우지 않는다', () => {
    const mine = vi.fn();
    const other = vi.fn();
    const offMine = registerTabRefresher(mine);
    const offOther = registerTabRefresher(other);
    offMine();
    offMine(); // 두 번째 호출이 `other` 를 지우면 안 된다
    expect(isTabRefreshAvailable()).toBe(true);
    requestTabRefresh();
    expect(other).toHaveBeenCalledTimes(1);
    offOther();
    expect(isTabRefreshAvailable()).toBe(false);
  });
});

describe('tabRefreshBus — 눌러서 앱이 죽지 않는다', () => {
  it('터지는 함수를 삼킨다 — 누른 고객에게 크래시를 주지 않는다', () => {
    const off = registerTabRefresher(() => {
      throw new Error('조회 실패');
    });
    expect(() => requestTabRefresh()).not.toThrow();
    expect(requestTabRefresh()).toBe(true); // 불린 것은 사실이다(§178)
    off();
  });

  it('★async `onRefresh` 의 거부를 삼킨다 — `account`·`info` 가 async 다★', async () => {
    const off = registerTabRefresher(async () => {
      throw new Error('네트워크');
    });
    expect(() => requestTabRefresh()).not.toThrow();
    await Promise.resolve();
    await Promise.resolve();
    off();
  });
});

describe('tabRefreshBus — 잠김/풀림을 헤더에 알린다', () => {
  it('등록·해제마다 구독자가 지금 값을 받는다', () => {
    const seen: boolean[] = [];
    const unsubscribe = subscribeTabRefreshAvailability((v) => seen.push(v));
    const off = registerTabRefresher(() => {});
    expect(seen).toEqual([true]);
    off();
    expect(seen).toEqual([true, false]);
    unsubscribe();
    const off2 = registerTabRefresher(() => {});
    expect(seen).toEqual([true, false]); // 해제한 뒤에는 안 받는다
    off2();
  });
});

describe('★배선이 실제 소스에 있다 — 표를 베껴 적지 않는다★', () => {
  it('헤더가 버스를 부르고, 잠글 줄을 쥐고 있다', () => {
    const src = read('src/ui/TopHeader.tsx');
    expect(src).toContain("from '../lib/tabRefreshBus'");
    expect(src).toContain('requestTabRefresh()');
    expect(src).toContain('disabled={!refreshEnabled}');
    expect(src).toContain('headerRefreshAccessibilityLabel(refreshEnabled)');
    // 종전의 죽은 배선(`onPress={props.onRefresh}` 단독)이 남아 있으면 빨강이 된다.
    expect(src).not.toContain('onPress={props.onRefresh}\n');
  });

  it('★다시-불러오기를 «이미 가진» 세 탭이 그것을 걸어 둔다★', () => {
    for (const tab of ['index', 'account', 'info']) {
      const src = read(`app/(tabs)/${tab}.tsx`);
      expect(src, tab).toContain("useTabRefresh } from '../../src/hooks/useTabRefresh'");
      expect(src, tab).toContain('useTabRefresh(onRefresh)');
      // 새 조회를 짓지 않았다는 증거 — 거는 것이 그 화면의 `RefreshControl` 그 함수다.
      expect(src, tab).toContain('onRefresh={onRefresh}');
    }
  });

  it('★`market`(시세) 도 걸었다 — 조각 ᵈʳᵛ-ʰᵈʳˢᵘᵖ²²★', () => {
    // 이 화면은 당겨서-새로고침을 놓을 바깥 `ScrollView` 가 없다(고정 헤더 + flex:1
    // 본문 + 서브탭마다 제 스크롤). 그래서 **상단줄 버튼이 이 탭의 유일한 손잡이**다.
    const src = read('app/(tabs)/market.tsx');
    expect(src).toContain("useTabRefresh } from '../../src/hooks/useTabRefresh'");
    // ★주석으로 죽은 배선은 «걸려 있는 것»이 아니다★ 줄 맨 앞이 `//` 면 빨강이 된다.
    expect(src).toMatch(/^\s*useTabRefresh\(onRefresh\);$/m);
    // ★새 조회를 짓지 않았다는 증거★ 화면이 이미 가진 셋을 그대로 부른다.
    expect(src).toContain('quote.refresh()');
    expect(src).toContain('loadSession()');
    expect(src).toContain('setReloadKey((k) => k + 1)');
    // ★차트·이슈 서브탭에 그 칸이 실제로 닿는다★ 배선만 있고 안 넘기면 두 서브탭은
    //   눌러도 그대로다(고객이 굳은 캔들을 보는 그 결함이 되돌아온다).
    expect(src).toContain('<ChartSubtab code={stock.code} assetClass={assetClass} reloadKey={reloadKey}');
    expect(src).toContain('<IssueSubtab code={stock.code} assetClass={assetClass} reloadKey={reloadKey}');
    // ★두 서브탭이 각자 deps 에 그 칸을 넣었는가★ 한쪽만 넣으면 새로고침이
    //   반쪽만 돈다 — 그래서 둘을 따로 잰다(한 줄로 뭉치면 한쪽 누락이 통과한다).
    expect(src).toContain('tfIdx, supported, retryKey, reloadKey]');   // 차트
    expect(src).toContain('[code, assetClass, retryKey, reloadKey]');  // 이슈
  });

  it('★`system`(시스템) 도 걸었다 — 조각 ᵈʳᵛ-ʰᵈʳˢᵘᵖ²²¹★', () => {
    // 종전 이 자리에는 「`system` 은 «아직» 안 걸었다」가 서 있었고, 이 탭에
    // `onRefresh` 가 생기는 날 먼저 빨강이 되게 봉인해 두었다 — 설계대로 빨강이 되어
    // 이 회차가 걸었다. ★다시 불러오는 것은 계좌 건수 하나뿐이다★ 입력 폼
    // (`loadSystemSettings`)은 **일부러 안 건다** — 고객이 [적용] 전에 적어 둔 값이
    // 저장된 값으로 덮인다. 그 판정은 `lib/systemCountRefresh.test.ts` 가 따로 잰다.
    const src = read('app/(tabs)/system.tsx');
    expect(src).toContain("useTabRefresh } from '../../src/hooks/useTabRefresh'");
    expect(src).toMatch(/^\s*useTabRefresh\(onRefresh\);$/m);
    expect(src).toContain('onRefresh={onRefresh}');
    // ★눌러도 «아무 일 없는 버튼» 이 아니다★ 센 시각을 적는 줄이 화면에 있다.
    expect(src).toContain('systemCountNote({ countedAt, failed: countFailed })');
  });

  it('★탭바에 «안 보이는» 네 화면도 걸었다 — 조각 ᵈʳᵛ-ʰᵈʳˢᵘᵖ²²³★', () => {
    // 이 넷은 `href: null` 이라 탭바에 아이콘이 없지만, 헤더는 «보이는 다섯»과
    // 똑같은 것을 쓴다(아래 시험이 그 사실을 따로 못 박는다). 그래서 걸어 두지
    // 않으면 고객은 **당겨서-새로고침은 되는데 위 버튼만 회색으로 잠긴** 화면을 본다.
    for (const tab of ['instances', 'scheduled', 'sniper', 'crypto-home']) {
      const src = read(`app/(tabs)/${tab}.tsx`);
      expect(src, tab).toContain("useTabRefresh } from '../../src/hooks/useTabRefresh'");
      // ★주석으로 죽은 배선은 «걸려 있는 것»이 아니다★ 줄 맨 앞이 `//` 면 빨강이 된다.
      expect(src, tab).toMatch(/^\s*useTabRefresh\(onRefresh\);$/m);
      // ★새 조회를 짓지 않았다는 증거★ 거는 것이 그 화면의 `RefreshControl` 그 함수다.
      expect(src, tab).toContain('onRefresh={onRefresh}');
    }
  });

  it('★네 화면이 헤더를 «같이» 쓴다 — 그래서 안 걸면 잠긴다★', () => {
    // 이 시험이 없으면 위 시험은 「왜 걸어야 하는지」를 베껴 적은 주석에 기댄다.
    // `screenOptions.header` 한 벌이 `Tabs` 의 **모든** 화면에 붙고, 네 화면은
    // `href: null`(탭바에서만 숨김)일 뿐 그 헤더를 제 것으로 쓴다. 누군가 이 넷에
    // `headerShown: false` 를 주는 날 이 시험이 먼저 빨강이 되어, 그 회차가 위
    // 배선도 같이 걷어내게 한다.
    const layout = read('app/(tabs)/_layout.tsx');
    expect(layout).toContain('header: () => <TopHeader variant="main"');
    for (const tab of ['instances', 'scheduled', 'sniper', 'crypto-home']) {
      expect(layout, tab).toContain(`<Tabs.Screen name="${tab}" options={{ href: null }} />`);
    }
    expect(layout).not.toContain('headerShown: false');
  });
});
