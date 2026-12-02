// @vitest-environment node
// ↑ 이 시험은 소스 글자와 상수만 센다 — DOM 이 0곳이다.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  SYSTEM_TAB_LABEL, INSTANCES_SCREEN_TITLE, INSTANCE_START_BUTTON_LABEL,
  INSTANCE_LIST_WHERE, INSTANCE_START_WHERE,
  INSTANCE_ADD_CARD_TITLE, INSTANCE_ADD_WHERE,
} from './instanceStartGuide';
import { singleResumeWarning } from './singleResumeWhileStopped';
import {
  PICKER_NONE_SELECTABLE, PICKER_NONE_SELECTABLE_DEAD_BROKER,
} from './orderAccountPicker';
import { homeInstanceAlert } from './homeInstanceAlert';

const src = (rel: string) => readFileSync(join(__dirname, '..', '..', rel), 'utf-8');
/** 주석을 걷은 소스 — 「그려지는 자리에 있는가」를 재려면 주석은 빼야 한다. */
const code = (rel: string) =>
  src(rel).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

const STOPPED = { id: 7, name: '한국투자 실계좌', status: 'stopped', is_mock: false };

describe('멈춘 계좌를 켜라는 안내가 **실재하는 자리**를 가리키는가', () => {
  it('★이 조각의 알맹이★ 「계좌 화면」을 더는 가리키지 않는다', () => {
    const w = singleResumeWarning({ instanceId: 7, instances: [STOPPED] })!;
    expect(w.text).not.toContain('계좌 화면');
    const u = singleResumeWarning({
      instanceId: 7, instances: [], instancesError: '서버에 닿지 못했습니다.',
    })!;
    expect(u.text).not.toContain('계좌 화면');
  });

  it('폰 「계좌」 탭에는 계좌를 켜는 버튼이 0개다 — 이 조각의 전제 자체', () => {
    const account = code('app/(tabs)/account.tsx');
    expect(account).not.toContain(`>${INSTANCE_START_BUTTON_LABEL}<`);
    expect(account.match(/'중지' : '시작'/)).toBeNull();
  });

  it('실제로 켜는 버튼은 「인스턴스」 화면에 있다', () => {
    expect(code('app/(tabs)/instances.tsx'))
      .toContain(`'${INSTANCE_START_BUTTON_LABEL}'`);
  });

  it('그 화면은 탭이 아니라 「시스템」 탭으로 들어간다 — 가리킨 길이 실재한다', () => {
    const layout = code('app/(tabs)/_layout.tsx');
    // ★글자를 베끼지 않는다★ 탭줄은 `title: SYSTEM_TAB_LABEL` 로 **상수를 그린다**.
    //   종전 시험은 `title: '시스템'` 이라는 손글씨를 찾았는데, 탭줄이 상수로 바뀐 뒤로는
    //   탭이 멀쩡히 서 있는데도 빨갛게 섰다(2026-09-23 · ᵈʳᵛ-o¹ᵇ¹³ᵃ ⑴).
    //   재야 할 것은 「저 글자가 소스에 있는가」가 아니라 **「안내문이 가리키는 그 이름을
    //   탭줄이 그리는가」** 다 — 그래서 상수 자체를 대조한다.
    expect(layout).toContain('title: SYSTEM_TAB_LABEL');
    expect(SYSTEM_TAB_LABEL).toBe('시스템');
    // 인스턴스는 탭줄에 안 선다(`href: null`) — 그래서 「시스템」 을 앞에 적는다.
    expect(layout).toMatch(/name="instances" options=\{\{ href: null \}\}/);
    expect(code('app/(tabs)/system.tsx')).toContain("router.push('/(tabs)/instances'");
  });

  it('★탭 이름 상수가 앱 안에 한 벌뿐이다★', () => {
    // 종전에는 `instanceStartGuide` 와 `scheduledResumeGuide` 가 `SYSTEM_TAB_LABEL` 을
    // **각자 한 벌씩** 들고 있었다. 탭줄이 그리는 것은 뒤쪽 한 벌이라, 탭 글자를 고치면
    // 탭줄만 바뀌고 이 파일이 짓는 길안내(`INSTANCE_LIST_WHERE` 등)는 옛 글자를 그대로
    // 가리켰을 것이다 — 이 파일이 잡으려던 바로 그 결함이다(2026-09-23 · ᵈʳᵛ-o¹ᵇ¹³ᵃ).
    const decls = ['src/lib/instanceStartGuide.ts', 'src/lib/scheduledResumeGuide.ts']
      .filter((rel) => /export const SYSTEM_TAB_LABEL\s*=/.test(code(rel)));
    expect(decls).toEqual(['src/lib/scheduledResumeGuide.ts']);
    // 길안내는 그 한 벌을 그대로 쓴다.
    expect(INSTANCE_LIST_WHERE).toContain(`「${SYSTEM_TAB_LABEL}」 탭`);
  });

  it('이름을 손으로 적은 사본이 0건이다 — 두 화면이 상수를 그린다', () => {
    for (const rel of ['app/(tabs)/instances.tsx', 'app/(tabs)/system.tsx']) {
      const c = code(rel);
      expect(c).toContain('INSTANCES_SCREEN_TITLE');
      expect(c).not.toContain(`"${INSTANCES_SCREEN_TITLE}"`);
      expect(c).not.toContain(`>${INSTANCES_SCREEN_TITLE}<`);
    }
  });

  it('켜라는 갈래는 버튼까지, 확인하라는 갈래는 목록까지만 짚는다', () => {
    const w = singleResumeWarning({ instanceId: 7, instances: [STOPPED] })!;
    expect(w.text).toContain(INSTANCE_START_WHERE);
    const u = singleResumeWarning({
      instanceId: 7, instances: [], instancesError: '서버에 닿지 못했습니다.',
    })!;
    expect(u.text).toContain(INSTANCE_LIST_WHERE);
    // 상태를 모르는 회에 「켜라」고 시키지 않는다 — 켤 계좌인지조차 모른다(§178).
    expect(u.text).not.toContain(`[${INSTANCE_START_BUTTON_LABEL}]`);
  });

  // ─────────────────────────────────────────────────────────────────────────
  // 조각 ᵈʳᵛ-o¹ᵇ⁵ — 「계좌 탭」 이라고 시켜 놓고 그 탭에 시킨 일을 할 자리가 없던 셋.
  //   위 `singleResumeWhileStopped` 가 「계좌 화면」 이라는 **없는 이름**이었다면,
  //   이쪽은 **있는 이름인데 그 자리에 할 일이 없는** 꼴이라 더 나쁘다 —
  //   고객은 시킨 대로 가서 잔고만 보고 「없다」고 읽는다.
  // ─────────────────────────────────────────────────────────────────────────

  it('★전제★ 폰 「계좌」 탭에는 계좌를 만드는 자리도, 계좌별 사유도 0곳이다', () => {
    const account = code('app/(tabs)/account.tsx');
    // 만드는 자리 — 추가 화면으로 보내는 길이 한 건도 없다.
    expect(account).not.toContain('instance-add');
    // 사유 — 서버가 적어 준 정지 사유를 그리는 자리가 없다.
    expect(account).not.toContain('stop_notice');
  });

  it('★전제★ 그 둘은 「인스턴스」 목록과 「새 인스턴스」 카드에 있다', () => {
    expect(code('app/(tabs)/instances.tsx')).toContain('stop_notice');
    const system = code('app/(tabs)/system.tsx');
    expect(system).toContain("router.push('/instance-add'");
    // 카드 이름을 손으로 적은 사본이 0건이다 — 이름을 고치면 안내도 따라온다.
    expect(system).toContain('INSTANCE_ADD_CARD_TITLE');
    expect(system).not.toContain(`"${INSTANCE_ADD_CARD_TITLE}"`);
  });

  it('★이 조각의 알맹이★ 고객에게 나가는 셋이 「계좌 탭」 을 더는 가리키지 않는다', () => {
    const alert = homeInstanceAlert([
      { name: '가', broker_type: 'upbit', stop_notice: '멈춤' },
      { name: '나', broker_type: 'kiwoom', stop_notice: '멈춤' },
    ])!;
    for (const text of [alert.sub, PICKER_NONE_SELECTABLE, PICKER_NONE_SELECTABLE_DEAD_BROKER]) {
      expect(text).not.toContain('계좌 탭');
      expect(text).toContain(SYSTEM_TAB_LABEL);
    }
  });

  it('«확인하러» 는 목록으로, «만들러» 는 추가 카드로 — 갈래를 가른다', () => {
    // 없는 계좌를 목록에서 찾으라고 하면 빈 화면만 본다.
    expect(PICKER_NONE_SELECTABLE).toContain(INSTANCE_ADD_WHERE);
    expect(PICKER_NONE_SELECTABLE_DEAD_BROKER).toContain(INSTANCE_ADD_WHERE);
    const alert = homeInstanceAlert([
      { name: '가', broker_type: 'upbit', stop_notice: '멈춤' },
      { name: '나', broker_type: 'kiwoom', stop_notice: '멈춤' },
    ])!;
    expect(alert.sub).toContain(INSTANCE_LIST_WHERE);
    expect(alert.sub).not.toContain(INSTANCE_ADD_CARD_TITLE);
  });

  it('계좌가 없는 회와 증권사가 안 붙는 회는 여전히 다른 말을 한다(§178)', () => {
    expect(PICKER_NONE_SELECTABLE).toContain('먼저 만들어 주세요');
    expect(PICKER_NONE_SELECTABLE_DEAD_BROKER).not.toContain('먼저 만들어 주세요');
    expect(PICKER_NONE_SELECTABLE_DEAD_BROKER).toContain('아래 각 줄의 사유를 보시고');
  });

  it('종전 문장의 결은 그대로다 — 막지 않고, 청산 감시 갈래를 남긴다', () => {
    const w = singleResumeWarning({ instanceId: 7, instances: [STOPPED] })!;
    expect(w.text).toContain('예약매매는 계좌 상태와 상관없이 제 주기로 돌기 때문에');
    expect(w.text).toContain('청산 감시만 되살리려는 것이라면');
    expect(w.confirmLabel).toBe('그래도 재개');
  });
});
