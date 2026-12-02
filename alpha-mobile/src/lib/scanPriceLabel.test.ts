import { describe, it, expect } from 'vitest';
import {
  scanPriceNote,
  scanPriceTime,
  SCAN_PRICE_LABEL,
  SCAN_PRICE_NOTE_PLAIN,
} from './scanPriceLabel';
import { kstTimeLabel } from './kstLabel';

describe('scanPriceLabel(폰) — 조건검색 결과 줄의 숫자는 지금 시세가 아니다', () => {
  it('이름표가 「현재가」라고 말하지 않는다', () => {
    expect(SCAN_PRICE_LABEL).toBe('스캔 시세');
    expect(SCAN_PRICE_LABEL).not.toContain('현재가');
  });

  it('스캔 시각을 읽으면 시:분을 앞에 달아 말한다', () => {
    const at = scanPriceTime('2026-09-05T01:23:45+00:00');
    expect(at).not.toBeNull();
    expect(scanPriceNote('2026-09-05T01:23:45+00:00').startsWith(`${at} 스캔이 받은 시세입니다`)).toBe(true);
  });

  // ★못 읽은 시각을 지어내지 않는다★(§178)
  it('시각이 없거나 못 읽으면 시각만 빼고 같은 말을 한다', () => {
    for (const bad of [undefined, null, '', '   ', 'not-a-date']) {
      expect(scanPriceTime(bad)).toBeNull();
      expect(scanPriceNote(bad)).toBe(SCAN_PRICE_NOTE_PLAIN);
    }
  });

  // ★언제나 참인 것만 말한다★ 방금 누른 스캔이면 지금 값과 같을 수 있다.
  it('「지금 시세가 아니다」라고 단정하지 않는다 — 갱신되지 않는다고만 말한다', () => {
    for (const t of [SCAN_PRICE_NOTE_PLAIN, scanPriceNote('2026-09-05T01:23:45Z')]) {
      expect(t).toContain('지금 시세로 갱신되지 않습니다');
      expect(t).not.toContain('지금 시세가 아닙니다');
      expect(t).not.toContain('전일');
      expect(t).not.toContain('종가');
    }
  });

  // ★없는 버튼을 가리키지 않는다★ 폰에는 PC 의 [▶ 실행] 버튼이 없다 —
  // 조건식 카드를 누르는 것이 실행이다.
  it('다시 받는 방법을 폰 화면에 실제로 있는 동작으로 말한다', () => {
    expect(SCAN_PRICE_NOTE_PLAIN).toContain('조건식을 다시 누르면');
    expect(SCAN_PRICE_NOTE_PLAIN).not.toContain('[▶ 실행]');
  });

  // ★시각은 KST 로 못 박는다 — 기기 시간대가 아니다★ 스캔 시각은 장 시간의 사실이다.
  it('UTC 01:23 은 기기 시간대와 무관하게 10:23 KST 로 적는다', () => {
    expect(scanPriceTime('2026-09-05T01:23:45Z')).toBe('10:23 KST');
    expect(scanPriceTime('2026-09-05T10:23:45+09:00')).toBe('10:23 KST');
  });

  // ★offset 이 빠진 회도 UTC 로 읽는다★ 서버는 UTC 로 쓰지만 꼬리표가 빠질 수 있다 —
  // 그때 JS 기본 파싱은 기기 로컬로 읽어 KST 기기에서도 9시간 어긋난다.
  it('시간대 꼬리표가 없어도 UTC 로 읽어 KST 로 적는다', () => {
    expect(scanPriceTime('2026-09-05T01:23:45')).toBe('10:23 KST');
    expect(scanPriceTime('2026-09-05 01:23:45')).toBe('10:23 KST');
  });

  // ★규칙을 두 벌로 만들지 않는다★ 앱의 다른 시각 자리와 같은 한 벌을 부른다.
  it('앱의 KST 한 벌(kstTimeLabel)과 글자가 같다', () => {
    const iso = '2026-09-05T01:23:45Z';
    expect(scanPriceTime(iso)).toBe(kstTimeLabel(iso));
  });

  // ★자정 언저리★ UTC 15:30 은 다음 날 KST 00:30 이다 — 시:분만 적는 자리다.
  it('날짜가 넘어가는 회도 시:분을 KST 로 적는다', () => {
    expect(scanPriceTime('2026-09-05T15:30:00Z')).toBe('00:30 KST');
  });

  // ★PC 와 같은 값에 두 이름을 붙이지 않는다★ 앞 토막은 글자까지 같다.
  it('PC 와 앞 토막이 같다 — 같은 백엔드 값이다', () => {
    expect(scanPriceNote('2026-09-05T01:23:45Z')).toContain('스캔이 받은 시세입니다');
  });
});
