import { describe, it, expect } from 'vitest';
import { todayPnlUnconfirmedNote } from './todayPnlUnconfirmedNote';

describe('todayPnlUnconfirmedNote — 「오늘 ▲ …」 가 확정된 수인가', () => {
  it('집계가 지은 문장을 ★그대로★ 낸다 — 폰에서 글자를 다시 짓지 않는다', () => {
    const note = '청산 체결 확인 중인 2건이 포함된 수 — 확정되면 이 실현손익이 바뀔 수 있습니다.';
    expect(todayPnlUnconfirmedNote({ today_pnl_notice: note })).toBe(note);
  });

  it('0건인 고객은 ★0픽셀★ — 집계가 "" 를 보낸다', () => {
    expect(todayPnlUnconfirmedNote({ today_pnl_notice: '' })).toBeNull();
  });

  it('구버전 서버(칸 없음)는 종전과 한 글자도 같다 — 「확정됐다」 로 바꿔 적지 않는다', () => {
    expect(todayPnlUnconfirmedNote({})).toBeNull();
    expect(todayPnlUnconfirmedNote(null)).toBeNull();
    expect(todayPnlUnconfirmedNote(undefined)).toBeNull();
  });

  it('공백만 온 회도 침묵한다 — ⚠ 만 선 빈 줄을 그리지 않는다', () => {
    expect(todayPnlUnconfirmedNote({ today_pnl_notice: '   ' })).toBeNull();
  });

  it('꼴을 모르는 값으로 「확인 중이다」 를 단정하지 않는다', () => {
    expect(todayPnlUnconfirmedNote({ today_pnl_notice: 3 as never })).toBeNull();
  });

  it('앞뒤 공백은 걷고 본문은 한 글자도 바꾸지 않는다', () => {
    expect(todayPnlUnconfirmedNote({ today_pnl_notice: ' 청산 체결 확인 중인 1건이 포함된 수 ' })).toBe(
      '청산 체결 확인 중인 1건이 포함된 수',
    );
  });
});
