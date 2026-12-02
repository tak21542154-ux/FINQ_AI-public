import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { LIVE_ACCOUNTS_UNREAD_LEAD, liveAccountsUnknownNote } from './holdingsScanScope';
import { registerScheduledTargetView } from './registerScheduledTarget';

const BASE = { assetLabel: '국내주식', itemLabel: '삼성전자' };

describe('registerScheduledTargetView — 맞는 계좌를 찾은 회', () => {
  it('하나라도 있으면 창을 띄우지 않는다', () => {
    const v = registerScheduledTargetView({ ...BASE, matchCount: 1, accountsKnown: true });
    expect(v.kind).toBe('ready');
    expect(v.title).toBe('');
    expect(v.body).toBe('');
    expect(v.showConnect).toBe(false);
    expect(v.showAccounts).toBe(false);
  });

  it('★플래그보다 데이터가 우선★ 목록을 못 읽었어도 맞는 계좌가 있으면 ready 다', () => {
    const v = registerScheduledTargetView({
      ...BASE,
      matchCount: 2,
      accountsKnown: false,
      reason: '인증 만료',
    });
    expect(v.kind).toBe('ready');
  });
});

describe('registerScheduledTargetView — 못 읽은 회(이 조각이 고친 거짓)', () => {
  it('「없다」고 단정하지 않고, 추가하러 보내지도 않는다', () => {
    const v = registerScheduledTargetView({
      ...BASE,
      matchCount: 0,
      accountsKnown: false,
      reason: '인증 만료',
    });
    expect(v.kind).toBe('unread');
    expect(v.showConnect).toBe(false);
    expect(v.showAccounts).toBe(true);
    // 종전 거짓 문장이 한 조각도 남아 있지 않다.
    expect(v.title).not.toContain('인스턴스가 없습니다');
    expect(v.body).not.toContain('먼저 해당 자산군의 증권사·거래소를 연결해야 합니다');
  });

  it('아는 사유를 싣는다 — 그리고 자산군을 짚어 「알 수 없다」고만 말한다', () => {
    const v = registerScheduledTargetView({
      ...BASE,
      matchCount: 0,
      accountsKnown: false,
      reason: 'API Error: 500',
    });
    expect(v.body).toContain('API Error: 500');
    expect(v.body).toContain('국내주식 계좌가 있는지 없는지 알 수 없습니다');
  });

  it('사유를 모르는 회(받는 중)에는 지어내지 않는다 — 머리말만 적는다(§178)', () => {
    const v = registerScheduledTargetView({ ...BASE, matchCount: 0, accountsKnown: false });
    expect(v.kind).toBe('unread');
    expect(v.body.startsWith(`${LIVE_ACCOUNTS_UNREAD_LEAD} — 국내주식`)).toBe(true);
    expect(v.body).not.toContain('undefined');
    expect(v.body).not.toContain('null');
  });

  it('★같은 원인을 같은 말로★ 제목·본문 머리말이 칩 아래 한 줄의 머리말과 같다', () => {
    const v = registerScheduledTargetView({
      ...BASE,
      matchCount: 0,
      accountsKnown: false,
      reason: '인증 만료',
    });
    const chip = liveAccountsUnknownNote(false, '인증 만료') ?? '';
    expect(v.title).toBe(LIVE_ACCOUNTS_UNREAD_LEAD);
    expect(chip.startsWith(`${LIVE_ACCOUNTS_UNREAD_LEAD} — 인증 만료`)).toBe(true);
    expect(v.body.startsWith(`${LIVE_ACCOUNTS_UNREAD_LEAD} — 인증 만료`)).toBe(true);
  });

  it('계좌가 두 개가 될 수 있다는 것을 말한다 — [연결하러 가기] 를 내리는 이유다', () => {
    const v = registerScheduledTargetView({ ...BASE, matchCount: 0, accountsKnown: false });
    expect(v.body).toContain('두 개가 될 수 있습니다');
  });
});

describe('registerScheduledTargetView — 읽었고 정말로 없는 회', () => {
  it('★종전 두 문장을 한 글자도 바꾸지 않는다★', () => {
    const v = registerScheduledTargetView({
      ...BASE,
      assetLabel: '코인(원화마켓)',
      itemLabel: '비트코인',
      matchCount: 0,
      accountsKnown: true,
    });
    expect(v.kind).toBe('missing');
    expect(v.title).toBe('코인(원화마켓) 인스턴스가 없습니다');
    expect(v.body).toBe(
      '비트코인 는 코인(원화마켓) 종목입니다. 예약 매매는 인스턴스의 '
      + '자산군으로 등록되므로, 먼저 해당 자산군의 증권사·거래소를 연결해야 합니다.',
    );
  });

  it('추가하러 보내도 되는 유일한 갈래다', () => {
    const v = registerScheduledTargetView({ ...BASE, matchCount: 0, accountsKnown: true });
    expect(v.showConnect).toBe(true);
    expect(v.showAccounts).toBe(false);
  });
});

describe('배선 — 화면이 이 판정을 실제로 쓴다', () => {
  const src = readFileSync(
    join(__dirname, '..', '..', 'app', 'condition-search.tsx'),
    'utf-8',
  );

  it('registerScheduled 가 판정 함수를 부른다', () => {
    expect(src).toContain('registerScheduledTargetView({');
    // ★`check_tracked_imports.py` 의 오탐을 만들지 않는다★ 이 문자열은 **시험이
    // 대조하는 값**이지 이 파일의 import 가 아닌데, 그 검사는 `from '…'` 꼴을
    // 소스에서 정규식으로 줍는다. `${…}` 가 든 경로는 건너뛰므로 그렇게 적는다.
    expect(src).toContain(`from '../src/lib/register${'ScheduledTarget'}'`);
  });

  it('맞는 계좌가 0건이고 못 읽은 회에는 목록을 한 번 더 읽는다', () => {
    expect(src).toContain('if (matchCount === 0 && !known) {');
    expect(src).toContain('await rereadInstances()');
  });

  it('「연결하러 가기」는 판정이 허락한 회에만 붙는다', () => {
    expect(src).toContain('target.showConnect');
    expect(src).toContain('target.showAccounts');
    // 판정을 거치지 않고 곧바로 띄우던 종전 창이 남아 있지 않다.
    expect(src).not.toContain('`${label} 인스턴스가 없습니다`');
  });
});
