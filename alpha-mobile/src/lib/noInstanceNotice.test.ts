/**
 * 「계좌가 하나도 없는 고객」에게 **고르라고 하지 않는지** 못질한다.
 *
 * 2026-09-16 에뮬레이터 실측. 갓 가입한 계정으로 「예약 매매 등록」을 열면
 * 「인스턴스 *」 칸에 「인스턴스 탭에서 먼저 추가하세요.」라는 **글자만** 있었다
 * (누를 곳 없음). 그래도 아래 폼은 전부 채울 수 있고 — 종목·거래소·진입 조건·
 * 진입가·사이즈·TP/SL·유효기간·법적 동의·서명 — 「전략 등록」을 누르면
 * 「먼저 인스턴스를 **선택**하세요」가 떴다. 고를 것이 하나도 없는 사람에게.
 *
 * ★바로 옆 갈래는 이미 이 함정을 피하고 있었다★ 「계좌는 있는데 전부 죽어 있는」
 * 경우는 사유를 따로 적는다(`onSubmit` 의 주석: 「"고르세요" 가 거짓이 되는 경우가
 * 있다 … 고객은 목록을 뒤지다 만다(§178)」). 계좌가 0개인 갈래에만 그 배려가 없었다.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  instancePickState,
  noInstanceAlert,
  allDeadInstanceAlert,
  instancesUnreadAlert,
  INSTANCE_ADD_ROUTE,
  INSTANCE_LIST_ROUTE,
  NO_INSTANCE_INLINE_TEXT,
  INSTANCES_UNREAD_INLINE_TEXT,
} from './noInstanceNotice';
import { LIVE_ACCOUNTS_UNREAD_LEAD, liveAccountsUnreadLead } from './holdingsScanScope';

describe('★계좌가 0개인 갈래를 따로 가른다★', () => {
  it('계좌가 없으면 none', () => {
    expect(instancePickState({ total: 0, live: 0, picked: false })).toBe('none');
  });

  it('계좌는 있는데 전부 죽었으면 all-dead (기존 갈래 — 그대로다)', () => {
    expect(instancePickState({ total: 3, live: 0, picked: false })).toBe('all-dead');
  });

  it('고를 수 있는데 안 골랐으면 not-picked (기존 갈래 — 그대로다)', () => {
    expect(instancePickState({ total: 3, live: 2, picked: false })).toBe('not-picked');
  });

  it('골랐으면 ok', () => {
    expect(instancePickState({ total: 3, live: 2, picked: true })).toBe('ok');
  });

  it('★목록이 있다고 통과시키지 않는다★ 고른 것이 없으면 ok 가 아니다', () => {
    expect(instancePickState({ total: 9, live: 9, picked: false })).not.toBe('ok');
  });

  it('숫자가 아닌 값이 와도 «없다» 쪽으로 안전하게 본다', () => {
    expect(instancePickState({ total: NaN, live: NaN, picked: false })).toBe('none');
    expect(instancePickState({ total: undefined as any, live: 0, picked: false })).toBe('none');
  });

  it('음수도 없는 것으로 본다', () => {
    expect(instancePickState({ total: -1, live: -1, picked: false })).toBe('none');
  });
});

describe('★없는 사람에게 「선택하세요」라고 하지 않는다★', () => {
  const n = noInstanceAlert();

  it('제목이 «없다» 를 말한다', () => {
    expect(n.title).toContain('없습니다');
  });

  it('「선택」 이라는 말을 쓰지 않는다 — 고를 것이 없다', () => {
    expect(n.title + n.body).not.toContain('선택하세요');
  });

  it('무엇을 하면 되는지 적는다', () => {
    expect(n.body).toContain('등록');
    expect(n.confirmLabel).toContain('계좌');
  });

  it('★채운 것이 날아가지 않는다는 것도 말한다★ 고객이 가장 겁내는 자리다', () => {
    expect(n.body).toContain('사라지지 않습니다');
  });

  it('고장·오류로 읽히는 말이 없다', () => {
    expect(n.title + n.body).not.toMatch(/오류|실패|고장|점검 중/);
  });
});

describe('칸 안의 글자 — ★누를 수 있다는 것이 드러난다★', () => {
  it('종전의 «글자뿐» 문구를 쓰지 않는다', () => {
    expect(NO_INSTANCE_INLINE_TEXT).not.toBe('인스턴스 탭에서 먼저 추가하세요.');
  });

  it('무엇이 없는지와 무엇을 할 수 있는지가 한 줄에 있다', () => {
    expect(NO_INSTANCE_INLINE_TEXT).toContain('없습니다');
    expect(NO_INSTANCE_INLINE_TEXT).toContain('추가');
  });
});

describe('목적지 — ★실제로 있는 화면이어야 한다★', () => {
  it('계좌 만들기 화면을 가리킨다 — 「시스템」 탭 카드가 이미 쓰는 길이다', () => {
    expect(INSTANCE_ADD_ROUTE).toBe('/instance-add');
  });
});

describe('이 시험이 실제로 무엇을 잡는지(변이 확인)', () => {
  it('종전 코드였다면 계좌 0개에도 「선택하세요」가 떴다', () => {
    const before = { title: '인스턴스 선택', body: '먼저 인스턴스를 선택하세요.' };
    expect(before.body).toContain('선택하세요');            // ← 옛 문구
    const now = noInstanceAlert();
    expect(now.title + now.body).not.toContain('선택하세요'); // ← 지금은 아니다
  });

  it('none 과 not-picked 를 한 갈래로 합치면 이 시험이 깨진다', () => {
    expect(instancePickState({ total: 0, live: 0, picked: false }))
      .not.toBe(instancePickState({ total: 2, live: 2, picked: false }));
  });
});

/**
 * ★형제 갈래(`all-dead`)가 «없는 탭» 을 가리키고 있었다 (2026-09-23 · 소스로 셌다)★
 * 종전: 「… 인스턴스 탭에서 연동된 증권사로 계좌를 등록해 주세요」.
 * 폰 탭줄은 `app/(tabs)/_layout.tsx` 가 그리는 다섯뿐이고 `instances` 는
 * `href: null` 이라 **「인스턴스」라는 탭은 0곳**이다.
 */
describe('계좌는 있는데 전부 못 붙는 갈래 — ★없는 탭을 가리키지 않는다★', () => {
  it('「인스턴스 탭」이라는 없는 자리를 적지 않는다', () => {
    const d = allDeadInstanceAlert();
    expect(d.title + d.body).not.toContain('인스턴스 탭');
  });

  it('무엇이 없는지를 적는다 — 사유를 버리지 않는다', () => {
    expect(allDeadInstanceAlert().body).toContain('연동되지 않은 증권사');
  });

  it('누를 곳이 있다 — 형제 갈래와 **같은 버튼 이름·같은 목적지** 다', () => {
    expect(allDeadInstanceAlert().confirmLabel).toBe(noInstanceAlert().confirmLabel);
    expect(INSTANCE_ADD_ROUTE).toBe('/instance-add');
  });

  it('두 갈래는 여전히 갈린다 — 「없다」와 「전부 못 붙는다」는 다른 말이다', () => {
    expect(allDeadInstanceAlert().title).not.toBe(noInstanceAlert().title);
    expect(instancePickState({ total: 2, live: 0, picked: false })).toBe('all-dead');
    expect(instancePickState({ total: 0, live: 0, picked: false })).toBe('none');
  });

  it('채운 조건이 사라지지 않는다는 것을 말한다 — 형제 갈래와 한 벌이다', () => {
    expect(allDeadInstanceAlert().body).toContain('사라지지 않습니다');
  });
});

/**
 * ★못 읽은 회를 「없다」로 단정하던 것을 못질한다★ (2026-09-26 · 조각 ᵈʳᵛ-h⁴ᵐ⁶¹ᵐⁱˢ⁽ˢⁿ⁾)
 *
 * 스토어(`src/store/instances.tsx`)는 조회가 실패하면 목록을 **`[]` 로 비우고**
 * `error` 에 사유만 남긴다 — 처음 받는 중인 회에도 `[]` 다. 그런데 예약매매 등록 폼은
 * 그 회에도 「등록된 계좌가 없습니다 · 계좌 추가하기」라고 적고 [계좌 추가하기] 로
 * 보냈다. 이미 계좌를 걸어 둔 고객이 **같은 계좌를 또 만드는** 길이었다(§178).
 * 같은 거짓을 조건검색 화면에서 고친 것이 `registerScheduledTargetView` 의 `unread`
 * 갈래이고 이것이 그 쌍둥이다.
 */
describe('★목록을 못 읽은 회를 「없다」와 가른다(§178)★', () => {
  it('0개인데 못 읽었으면 unread — none 이 아니다', () => {
    expect(instancePickState({ total: 0, live: 0, picked: false, accountsKnown: false }))
      .toBe('unread');
  });

  it('0개이고 읽었으면 여전히 none — 진짜로 없는 고객은 종전 그대로다', () => {
    expect(instancePickState({ total: 0, live: 0, picked: false, accountsKnown: true }))
      .toBe('none');
  });

  it('플래그를 안 넘기면 종전 판정이 한 글자도 안 바뀐다', () => {
    expect(instancePickState({ total: 0, live: 0, picked: false })).toBe('none');
    expect(instancePickState({ total: 2, live: 0, picked: false })).toBe('all-dead');
    expect(instancePickState({ total: 2, live: 2, picked: false })).toBe('not-picked');
  });

  it('★플래그보다 데이터가 우선★ 계좌가 손에 있으면 못 읽었다고 하지 않는다', () => {
    expect(instancePickState({ total: 2, live: 0, picked: false, accountsKnown: false }))
      .toBe('all-dead');
    expect(instancePickState({ total: 2, live: 2, picked: false, accountsKnown: false }))
      .toBe('not-picked');
    expect(instancePickState({ total: 1, live: 1, picked: true, accountsKnown: false }))
      .toBe('ok');
  });

  it('칸 안의 한 줄이 「없습니다」라고 하지 않는다 — 그리고 누를 곳을 준다', () => {
    expect(INSTANCES_UNREAD_INLINE_TEXT).not.toContain('없습니다');
    expect(INSTANCES_UNREAD_INLINE_TEXT).not.toBe(NO_INSTANCE_INLINE_TEXT);
    expect(INSTANCES_UNREAD_INLINE_TEXT).toContain('다시 읽기');
  });

  it('★머리말은 같은 원인을 말하는 한 벌을 그대로 쓴다★ 새 어휘 0줄', () => {
    expect(INSTANCES_UNREAD_INLINE_TEXT).toContain(LIVE_ACCOUNTS_UNREAD_LEAD);
    expect(instancesUnreadAlert(null).title).toBe(LIVE_ACCOUNTS_UNREAD_LEAD);
    expect(instancesUnreadAlert('세션이 만료되었습니다').body)
      .toContain(liveAccountsUnreadLead('세션이 만료되었습니다'));
  });

  it('사유를 알면 적고, 모르면 지어내지 않는다(§178)', () => {
    expect(instancesUnreadAlert('세션이 만료되었습니다').body).toContain('세션이 만료되었습니다');
    const blind = instancesUnreadAlert(null).body;
    expect(blind).toContain(LIVE_ACCOUNTS_UNREAD_LEAD);
    expect(blind).not.toContain('—  ');
  });

  it('★단정하지 않는다★ 「있는지 없는지 알 수 없습니다」를 적는다', () => {
    expect(instancesUnreadAlert(null).body).toContain('있는지 없는지 알 수 없습니다');
  });

  it('★계좌를 추가하러 보내지 않는다★ 그 회에 추가하면 계좌가 두 개가 된다', () => {
    const u = instancesUnreadAlert(null);
    expect(u.confirmLabel).not.toBe(noInstanceAlert().confirmLabel);
    expect(u.confirmLabel).toBe('계좌 목록 보기');
    expect(u.body).toContain('두 개가 될 수 있습니다');
  });

  it('두 갈래의 제목이 갈린다 — 같은 창으로 읽히면 안 된다', () => {
    expect(instancesUnreadAlert(null).title).not.toBe(noInstanceAlert().title);
  });

  it('채운 조건이 사라지지 않는다는 것을 형제 갈래와 같은 말로 적는다', () => {
    expect(instancesUnreadAlert(null).body).toContain('사라지지 않습니다');
  });

  it('★목록 화면 경로는 계좌 추가 경로와 다른 곳이다★', () => {
    expect(INSTANCE_LIST_ROUTE).not.toBe(INSTANCE_ADD_ROUTE);
    expect(INSTANCE_LIST_ROUTE).toBe('/(tabs)/instances');
  });
});

/**
 * ★배선 대조★ 위 판정이 화면에 **실제로 이어져 있는지**를 소스로 못질한다.
 * 순수함수만 맞고 화면이 안 부르면 고객 화면은 한 글자도 안 바뀐다(이 저장소가
 * 여러 회차 겪은 실패다 — BACKLOG ᵈʳᵛ-ᵐᵉᵃˢ-ᶜᵖ).
 */
describe('★배선 — 예약매매 등록 폼이 그 판정을 실제로 쓴다★', () => {
  const form = readFileSync(
    join(__dirname, '..', '..', 'app', 'scheduled-new.tsx'),
    'utf-8',
  );

  it('스토어의 error·loading 을 읽는다 — 안 읽으면 가를 수 없다', () => {
    expect(form).toContain('error: instancesError');
    expect(form).toContain('loading: instancesLoading');
    expect(form).toContain('instancesError === null && !(instancesLoading && instances.length === 0)');
  });

  it('판정 한 벌을 부른다 — 화면이 if 를 다시 짜지 않는다', () => {
    expect(form).toContain('instancePickState({ total, live, picked: false, accountsKnown: known })');
    expect(form).toContain("pick === 'unread'");
    expect(form).toContain("pick === 'none'");
    expect(form).toContain("pick === 'all-dead'");
  });

  it('★말하기 전에 한 번 더 읽는다★ 못 읽은 회에 다시 물어본다', () => {
    expect(form).toContain('await rereadInstances()');
  });

  it('못 읽은 회의 알림은 목록 화면으로 보낸다 — 계좌 추가가 아니다', () => {
    expect(form).toContain('instancesUnreadAlert(why)');
    expect(form).toContain('router.push(INSTANCE_LIST_ROUTE as never)');
  });

  it('칸 안의 한 줄도 갈린다 — 그리고 누르면 다시 읽는다', () => {
    expect(form).toContain('instances.length === 0 && !accountsKnown');
    expect(form).toContain('INSTANCES_UNREAD_INLINE_TEXT');
    expect(form).toContain('onPress={() => { void rereadInstances(); }}');
  });

  it('조건검색 화면과 **같은 경로 상수**를 쓴다 — 손으로 적은 사본이 0개다', () => {
    const scan = readFileSync(
      join(__dirname, '..', '..', 'app', 'condition-search.tsx'),
      'utf-8',
    );
    expect(scan).toContain('INSTANCE_LIST_ROUTE');
    expect(scan).not.toContain("router.push('/(tabs)/instances'");
  });
});
