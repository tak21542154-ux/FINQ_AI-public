// 조각 ㋿¹⁹⁵ᵈ¹ᵃ — 계좌 「체결」 탭의 범위 고지.
//
// ★무엇을 붙드는 테스트인가★
//   ① 미체결 표의 문장을 **베끼지 않았다**(범위가 다르므로 말도 달라야 한다).
//   ② 0건일 때와 줄이 있을 때가 **글자 그대로 같은 문장**을 낸다.
//   ③ 재 본 적 없는 순간(조회 전·조회 중·실패)에는 범위를 말하지 않는다(§178).

import { describe, it, expect } from 'vitest';
import { EXECUTED_SCOPE_NOTE, shouldShowExecutedScopeNote, executedTableCapNote } from './executedScope';
import { EXECUTED_SERVER_CAP, executedCapNote, executedListView } from './executedList';
import { PENDING_SCOPE_NOTE, shouldShowPendingScopeNote } from './pendingOrdersView';
import { EXECUTED_ROUTE } from './accountFailNote';

describe('EXECUTED_SCOPE_NOTE', () => {
  it('재 본 라우트를 못박는다 — 실패 안내와 같은 이름을 쓴다', () => {
    // ★고객 화면에는 «이름» 만 적는다(2026-09-17)★ 경로는 고객이 할 수 있는
    //   일이 하나도 없는 글자다. 뜻은 그대로다 — 라우트를 «지어내지» 않고
    //   실패 안내와 같은 한 벌(`EXECUTED_ROUTE`)을 쓴다는 것.
    //   경로를 적는 자리는 실패 안내(「요청: …」)뿐이고, 그건 안 건드렸다.
    expect(EXECUTED_SCOPE_NOTE).toContain(EXECUTED_ROUTE.label);
    expect(EXECUTED_SCOPE_NOTE).not.toContain(EXECUTED_ROUTE.path);
    expect(EXECUTED_SCOPE_NOTE).toContain(EXECUTED_ROUTE.label);
  });

  it('미체결 문장을 그대로 베끼지 않았다 — 체결은 모의투자 가동 중이면 실제로 뜬다', () => {
    expect(EXECUTED_SCOPE_NOTE).not.toBe(PENDING_SCOPE_NOTE);
    // 미체결 쪽 단정(「이 앱에서 낸 주문은 … 적히지 않으므로」)을 옮기면 이번엔
    // 반대 방향으로 거짓이 된다. 그 단정이 넘어오지 않았는지 붙든다.
    expect(EXECUTED_SCOPE_NOTE).not.toContain('이 앱에서 낸 주문은 증권사·거래소로 바로 나가며');
    expect(EXECUTED_SCOPE_NOTE).toContain('모의투자');
  });

  it('「없다 = 체결되지 않았다」로 읽히지 않게 못박고, 어디서 확인할지 말한다', () => {
    expect(EXECUTED_SCOPE_NOTE).toContain('여기 없다고 해서 체결되지 않은 것은 아닙니다');
    expect(EXECUTED_SCOPE_NOTE).toContain('증권사·거래소 앱에서 확인해 주세요');
  });

  it('약속하지 않는다 — 종전 문구(「체결된 주문이 여기에 표시됩니다」)를 되살리지 않았다', () => {
    expect(EXECUTED_SCOPE_NOTE).not.toContain('체결된 주문이 여기에 표시됩니다');
  });
});

describe('shouldShowExecutedScopeNote', () => {
  it('조회에 성공했고 줄이 있을 때만 붙는다', () => {
    expect(shouldShowExecutedScopeNote(true, true)).toBe(true);
  });

  it('0건이면 붙지 않는다 — 그 갈래는 빈 상태 안내가 같은 문장을 낸다', () => {
    expect(shouldShowExecutedScopeNote(true, false)).toBe(false);
  });

  it('조회 전·조회 중·실패에는 붙지 않는다 — 못 불러왔는데 범위를 말하면 조회는 됐다고 읽힌다', () => {
    expect(shouldShowExecutedScopeNote(false, false)).toBe(false);
    expect(shouldShowExecutedScopeNote(false, true)).toBe(false);
  });

  it('미체결 표와 **같은 순간에** 말한다 — 규칙이 두 벌이 아니다', () => {
    for (const q of [true, false]) {
      for (const r of [true, false]) {
        expect(shouldShowExecutedScopeNote(q, r)).toBe(shouldShowPendingScopeNote(q, r));
      }
    }
  });
});

// ── 조각 ㋿¹⁹⁵ᵈ¹ᵃ²′¹ᵃ¹ — 서버 50건 상한 고지 ─────────────────────────────
//
// ★무엇을 붙드는 테스트인가★
//   ① 캡에 닿았을 때만 말한다 — 49건짜리 화면은 **0픽셀**이다.
//   ② 조회에 성공했을 때만 말한다(§178 — 못 받았는데 '받았다' 로 읽히면 안 된다).
//   ③ 문장을 새로 짓지 않았다 — 모의투자 표·홈 요약 카드와 **글자 그대로 같다**.
describe('executedTableCapNote', () => {
  it('받은 줄이 서버 상한과 같으면 그 사실을 말한다', () => {
    expect(executedTableCapNote(true, EXECUTED_SERVER_CAP)).toBe(executedCapNote(EXECUTED_SERVER_CAP));
    expect(executedTableCapNote(true, EXECUTED_SERVER_CAP)).toContain('50건까지 받았습니다');
  });

  it('상한에 안 닿은 화면은 0픽셀이다 — 49건에는 아무 말도 안 붙는다', () => {
    expect(executedTableCapNote(true, EXECUTED_SERVER_CAP - 1)).toBeNull();
    expect(executedTableCapNote(true, 0)).toBeNull();
    expect(executedTableCapNote(true, 1)).toBeNull();
  });

  it('조회 전·조회 중·실패에는 말하지 않는다 — 못 받았는데 「받았습니다」는 거짓이다', () => {
    expect(executedTableCapNote(false, EXECUTED_SERVER_CAP)).toBeNull();
    expect(executedTableCapNote(false, 0)).toBeNull();
  });

  it('줄 수를 못 셌으면 잘렸다고도 안 잘렸다고도 하지 않는다', () => {
    expect(executedTableCapNote(true, null)).toBeNull();
    expect(executedTableCapNote(true, undefined)).toBeNull();
    expect(executedTableCapNote(true, NaN)).toBeNull();
    expect(executedTableCapNote(true, -1)).toBeNull();
    expect(executedTableCapNote(true, '50')).toBeNull();
  });

  it('같은 한계를 세 화면이 다른 말로 설명하지 않는다 — 문장이 한 벌이다', () => {
    // 모의투자 「최근 체결」 표가 캡에 닿았을 때 내는 문장과 글자까지 같다.
    const list = executedListView({ received: EXECUTED_SERVER_CAP, shown: EXECUTED_SERVER_CAP });
    expect(list.note).toBe(executedTableCapNote(true, EXECUTED_SERVER_CAP));
  });

  it('범위 고지와 다른 말을 한다 — 하나는 어느 장부인지, 하나는 몇 건까지인지다', () => {
    expect(executedTableCapNote(true, EXECUTED_SERVER_CAP)).not.toBe(EXECUTED_SCOPE_NOTE);
  });
});
