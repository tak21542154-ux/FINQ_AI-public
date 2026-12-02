import { describe, it, expect } from 'vitest';
import { engineWindowNotice } from './engineWindowNotice';

const NOTE =
  '오늘 장이 마감되어 지금은 매매 엔진이 도는 시간이 아닙니다 — 매매 엔진은 ' +
  "평일 09:05~15:20(KST)에만 돕니다. 지금 [시작] 을 눌러도 그 실행은 곧 스스로 " +
  "끝나고 목록이 '중지' 로 돌아갑니다(서버 이상이 아닙니다).";

describe('engineWindowNotice(폰) — 누르기 전에 서 있는 고지', () => {
  it('서버가 쪽지를 주면 그대로 띄운다', () => {
    const got = engineWindowNotice({ state: 'after_close', note: NOTE }, 2);
    expect(got).not.toBeNull();
    expect(got!.text).toBe(NOTE);
    expect(got!.mark).toBe('⚠');
  });

  it('★폰이 문장을 짓지 않는다★ — 서버 글자를 한 자도 고치지 않는다', () => {
    const got = engineWindowNotice({ state: 'closed', note: '주말에는 …' }, 1);
    expect(got!.text).toBe('주말에는 …');
  });

  it('장중이면 아무것도 띄우지 않는다 (0픽셀)', () => {
    expect(engineWindowNotice({ state: null, note: null }, 3)).toBeNull();
  });

  it('아직 못 물었으면 아무 말도 하지 않는다 — 「확인 중」도 아니다(§178)', () => {
    expect(engineWindowNotice(null, 3)).toBeNull();
    expect(engineWindowNotice(undefined, 3)).toBeNull();
  });

  it('구버전 백엔드(404 → null)·조회 실패에서도 조용하다', () => {
    expect(engineWindowNotice(null, 3)).toBeNull();
    expect(engineWindowNotice({}, 3)).toBeNull();
  });

  it('빈 문자열·공백만 온 쪽지는 띄우지 않는다', () => {
    expect(engineWindowNotice({ state: 'closed', note: '   ' }, 3)).toBeNull();
  });

  it('보이는 카드가 0장이면(자산군 탭으로 걸렀거나 계좌가 없음) 말하지 않는다', () => {
    expect(engineWindowNotice({ state: 'after_close', note: NOTE }, 0)).toBeNull();
  });

  it('★요일·시각을 다시 재지 않는다★ — state 만으로는 아무것도 못 띄운다', () => {
    // 쪽지 없이 state 만 온 응답에 폰이 제 문장을 지어 붙이면 여기서 깨진다.
    expect(engineWindowNotice({ state: 'after_close' }, 3)).toBeNull();
  });
});
