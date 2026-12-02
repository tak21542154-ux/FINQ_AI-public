/**
 * `marketIndicesView` 계약 — 모르면 수를 지어내지 않는다(§178).
 * 갈래: idle(첫 조회중) · 401/403 · 503 · 그 밖의 에러 · 정상 · stale · 본문 깨짐.
 */
import { describe, it, expect } from 'vitest';
import { marketIndicesView } from './marketIndicesView';

const GOOD_BODY = {
  kospi: { name: 'KOSPI', value: 3295.12, change: 12.3, change_rate: 0.37, volume: 0 },
  kosdaq: { name: 'KOSDAQ', value: 812.44, change: -3.21, change_rate: -0.39, volume: 0 },
  stale: false,
};

describe('marketIndicesView', () => {
  it('첫 조회중(loading, data 없음)엔 침묵한다 — 사유를 지어내지 않는다', () => {
    const v = marketIndicesView(null, true, null);
    expect(v.kospi).toBeNull();
    expect(v.kosdaq).toBeNull();
    expect(v.note).toBe('');
  });

  it('401 은 로그인 안내다', () => {
    const v = marketIndicesView(null, false, 'API Error: 401');
    expect(v.kospi).toBeNull();
    expect(v.note).toContain('로그인');
  });

  it('403 도 같은 안내다', () => {
    const v = marketIndicesView(null, false, 'API Error: 403 — 비활성화된 계정입니다.');
    expect(v.note).toContain('로그인');
  });

  it('503(한 번도 받은 적 없음)은 "아직" 사유다', () => {
    const v = marketIndicesView(null, false, 'API Error: 503 — 시세 데이터 연결 안 됨 (지수)');
    expect(v.kospi).toBeNull();
    expect(v.note).toContain('아직');
  });

  it('그 밖의 에러는 일반 사유다 — 숫자를 지어내지 않는다', () => {
    const v = marketIndicesView(null, false, 'Network request failed');
    expect(v.kospi).toBeNull();
    expect(v.note.length).toBeGreaterThan(0);
  });

  it('정상 수신 — 두 지수를 같은 모양으로 낸다(서버의 change_rate → changeRate)', () => {
    const v = marketIndicesView(GOOD_BODY, false, null);
    expect(v.kospi).toEqual({ value: 3295.12, change: 12.3, changeRate: 0.37 });
    expect(v.kosdaq).toEqual({ value: 812.44, change: -3.21, changeRate: -0.39 });
    expect(v.stale).toBe(false);
    expect(v.note).toBe('');
  });

  it('stale:true 는 "직전 종가" 라고 밝힌다 — 값은 숨기지 않는다', () => {
    const v = marketIndicesView({ ...GOOD_BODY, stale: true }, false, null);
    expect(v.kospi).not.toBeNull();
    expect(v.stale).toBe(true);
    expect(v.note).toContain('직전');
  });

  it('잰 값이 아닌 칸(문자열·누락)은 그 지수를 통째로 모른다로 센다', () => {
    const v = marketIndicesView(
      { kospi: { value: '3295.12', change: 12.3, change_rate: 0.37 }, kosdaq: null, stale: false },
      false,
      null,
    );
    expect(v.kospi).toBeNull();
    expect(v.kosdaq).toBeNull();
    expect(v.note.length).toBeGreaterThan(0);
  });

  it('본문이 아예 읽을 수 없는 꼴이면 사유를 적는다(지어내지 않는다)', () => {
    const v = marketIndicesView('aaa', false, null);
    expect(v.kospi).toBeNull();
    expect(v.note.length).toBeGreaterThan(0);
  });
});
