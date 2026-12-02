/**
 * staleOrderbookNote — 「지난 호가」를 **지금 호가처럼 보이게 두지 않는다**.
 *
 * 이 파일이 잡는 것: ⑴ 스냅샷 회에 말하는가 ⑵ 지금 호가에는 **입을 다무는가**
 * ⑶ 모르는 시각을 지어내지 않는가 ⑷ 「장마감」이라 단정하지 않는가
 * ⑸ 화면·훅이 실제로 이 판정을 부르는가(문구를 베껴 두면 다음번에 한쪽만 낡는다).
 */
import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import {
  staleOrderbookNote,
  staleOrderbookAsOf,
  STALE_BOOK_LABEL,
  STALE_BOOK_MARK,
} from './staleOrderbookNote';

/** 고객 폰의 지역 시간으로 적히므로, 시험도 지역 시간으로 만든다. */
function localIso(y: number, mo: number, d: number, h: number, mi: number): string {
  return new Date(y, mo - 1, d, h, mi, 0).toISOString();
}

const NOW = new Date(2026, 8, 17, 12, 30, 0).getTime(); // 2026-09-17 12:30 지역시간

describe('staleOrderbookNote — 스냅샷 회에만 말한다', () => {
  it('stale=true 면 말한다', () => {
    const n = staleOrderbookNote(
      { stale: true, source: 'snapshot', savedAt: localIso(2026, 9, 16, 15, 20), hasLevels: true },
      NOW,
    );
    expect(n).toBe(`${STALE_BOOK_MARK} ${STALE_BOOK_LABEL} · 9/16 15:20 기준`);
  });

  it('지금 호가(stale=false · source=kis)에는 한 글자도 안 적는다', () => {
    expect(
      staleOrderbookNote({ stale: false, source: 'kis', savedAt: null, hasLevels: true }, NOW),
    ).toBeNull();
    expect(
      staleOrderbookNote({ stale: false, source: 'bridge', savedAt: null, hasLevels: true }, NOW),
    ).toBeNull();
  });

  it('칸이 아예 없는 옛 서버에도 없는 경고를 만들지 않는다', () => {
    expect(staleOrderbookNote({ hasLevels: true }, NOW)).toBeNull();
  });

  it('stale 칸만 없고 source 가 snapshot 이면 사실은 같다 — 말한다', () => {
    const n = staleOrderbookNote({ source: 'snapshot', hasLevels: true }, NOW);
    expect(n).toBe(`${STALE_BOOK_MARK} ${STALE_BOOK_LABEL}`);
  });

  it('단계가 비어 있으면 여기서 말하지 않는다 — 빈 상태가 서버 사유를 적는 자리다', () => {
    expect(
      staleOrderbookNote(
        { stale: true, source: 'snapshot', savedAt: localIso(2026, 9, 16, 15, 20), hasLevels: false },
        NOW,
      ),
    ).toBeNull();
  });
});

describe('staleOrderbookNote — 모르면 지어내지 않는다(§178)', () => {
  it('시각이 없으면 머리말만 적는다', () => {
    expect(staleOrderbookNote({ stale: true, savedAt: null, hasLevels: true }, NOW)).toBe(
      `${STALE_BOOK_MARK} ${STALE_BOOK_LABEL}`,
    );
  });

  it('읽을 수 없는 시각은 없는 것으로 본다', () => {
    expect(staleOrderbookAsOf('어제쯤', NOW)).toBeNull();
    expect(staleOrderbookAsOf('', NOW)).toBeNull();
    expect(staleOrderbookAsOf(undefined, NOW)).toBeNull();
  });

  it('미래 시각은 말하지 않는다 — 「9/18 기준」이라 하느니 침묵한다', () => {
    expect(staleOrderbookAsOf(localIso(2026, 9, 18, 9, 0), NOW)).toBeNull();
  });

  it('왕복 지연만큼 앞선 값은 그대로 적는다(5분 이내)', () => {
    const almost = new Date(NOW + 60 * 1000).toISOString();
    expect(staleOrderbookAsOf(almost, NOW)).toBe('9/17 12:31 기준');
  });

  it('「장마감」·「정규장」이라고 단정하지 않는다 — 폰은 장 상태를 모른다', () => {
    const n = staleOrderbookNote({ stale: true, source: 'snapshot', hasLevels: true }, NOW)!;
    expect(n).not.toContain('장마감');
    expect(n).not.toContain('정규장');
    expect(n).not.toContain('자동매매');
  });
});

describe('문구·판정이 실제로 화면까지 이어져 있다', () => {
  const read = (p: string) => fs.readFileSync(path.join(__dirname, p), 'utf-8');

  it('훅이 백엔드의 세 칸을 읽어 이 판정에 넘긴다', () => {
    const src = read('../hooks/useLivePrice.ts');
    expect(src).toContain("stale?: boolean;");
    expect(src).toContain("orderbook_saved_at?: string | null;");
    expect(src).toContain('staleOrderbookNote({');
    expect(src).toContain('orderbookStaleNote');
  });

  it('시세 탭이 그 값을 호가 단계 위에 그린다', () => {
    const src = read('../../app/(tabs)/market.tsx');
    expect(src).toContain('quote.orderbookStaleNote');
    // 문구를 화면에 베껴 두지 않는다 — 판정 한 벌이 준 글자를 그대로 쓴다.
    expect(src).not.toContain(STALE_BOOK_LABEL);
  });
});
