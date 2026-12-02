// 「등락 상위」 표가 «언제» 값인지 말하는지 못질한다 (2026-09-17)
//
// ── 실측 ────────────────────────────────────────────────────────────────────
// 장이 15:30 에 닫힌 뒤 17:41 에 폰 「정보 › 등락 상위」를 열었다. 칸 이름은
// **「현재가」** 인데 삼성전자 254,000 · SK하이닉스 1,756,000 은 두 시간 전에 끝난
// 값이었고, 화면 어디에도 그 사실이 없었다.
//
// 이 화면은 «범위» 는 이미 정직하게 밝힌다(「주요 종목 10개 중 …」). «언제» 만 없었다.
// 백엔드도 자산군마다 다르다 — `build_us_stock` 은 「장마감 최근가」를 가려 말하는데
// `build_kr_stock` 은 값이 있으면 `notice = ""` 다.

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { moversSessionCaveat, moversSessionMarket, moversSessionNote } from './moversSessionNote';

const CLOSED = {
  is_open: false,
  label: '장 마감 (다음 개장 09/18 09:00)',
  next_open: null,
};
const OPEN = { is_open: true, label: '정규장', next_open: null };

describe('★장이 닫혀 있으면 «언제» 값인지 말한다★', () => {
  it('국내주식 — 장 마감이면 그 사실을 적는다', () => {
    const note = moversSessionNote('kr_stock', CLOSED);
    expect(note).toBeTruthy();
    expect(note).toContain('장 마감');
  });

  it('미국주식도 같다', () => {
    expect(moversSessionNote('us_stock', CLOSED)).toContain('장 마감');
  });

  it('★새 문구를 짓지 않는다★ 시세 탭과 같은 한 벌의 말을 그대로 쓴다', () => {
    // 세션이 준 `label` 이 그대로 나와야 한다 — 우리가 다시 쓰면 두 화면이 갈린다.
    expect(moversSessionNote('kr_stock', CLOSED)).toContain(CLOSED.label);
  });
});

describe('★말하지 «않아야» 하는 자리★', () => {
  it('장이 열려 있으면 아무 말도 안 한다', () => {
    expect(moversSessionNote('kr_stock', OPEN)).toBeNull();
  });

  it('세션을 못 받았으면 아무 말도 안 한다', () => {
    // ★장중에 조회가 한 번 실패한 것을 «장이 닫혔다» 로 읽게 하면 안 된다(§178).
    expect(moversSessionNote('kr_stock', null)).toBeNull();
    expect(moversSessionNote('kr_stock', undefined)).toBeNull();
  });

  it('코인은 24시간이라 물어볼 것이 없다', () => {
    expect(moversSessionNote('coin', CLOSED)).toBeNull();
    expect(moversSessionMarket('coin')).toBeNull();
  });

  it('모르는 자산 키에는 붙지 않는다', () => {
    expect(moversSessionNote('duckduck', CLOSED)).toBeNull();
    expect(moversSessionNote('', CLOSED)).toBeNull();
    expect(moversSessionNote(null, CLOSED)).toBeNull();
  });
});

describe('세션을 «물어볼 수 있는 자산» 만 조회한다', () => {
  it.each([
    ['kr_stock', 'kr_stock'],
    ['us_stock', 'us_stock'],
  ])('%s → market=%s', (asset, market) => {
    expect(moversSessionMarket(asset)).toBe(market);
  });

  it('코인은 null — 쓸데없는 요청을 만들지 않는다', () => {
    expect(moversSessionMarket('coin')).toBeNull();
  });
});

describe('★화면이 실제로 이 한 벌을 쓰는지★ — 안 쓰면 이 파일은 헛돈다', () => {
  const src = readFileSync(resolve(__dirname, '../../app/(tabs)/info.tsx'), 'utf8');

  it('정보 화면이 판정을 불러 쓴다', () => {
    expect(src).toContain("from '@/src/lib/moversSessionNote'");
    expect(src).toMatch(/moversSessionNote\(asset, moversSession\)/);
  });

  it('물어볼 수 있는 자산일 때만 세션을 부른다', () => {
    expect(src).toMatch(/moversSessionMarket\(asset\)/);
    expect(src).toContain('fetchMarketSession(market)');
  });

  it('탭·자산이 바뀌면 다시 묻는다 — 옛 장 상태를 끌고 다니지 않는다', () => {
    const eff = /useEffect\(\(\) => \{[\s\S]*?moversSessionMarket\(asset\)[\s\S]*?\}, \[([^\]]*)\]\);/.exec(src);
    expect(eff, '세션 조회 useEffect 를 못 찾았다').not.toBeNull();
    expect(eff![1]).toContain('tab');
    expect(eff![1]).toContain('asset');
  });
});

// ── 달력이 담지 못하는 것(`caveat`) ────────────────────────────────────────
//
// 서버는 임시공휴일처럼 달력이 못 담는 날을 열린 것으로 보고 답하면서 그 사실을
// `caveat` 로 실어 보낸다. 시세 탭·주문 화면은 그 칸을 읽는데(`533772c9d`),
// 이 표만 버리고 「장 마감 · N시간 뒤 개장」을 단정해 적고 있었다.
const CAVEAT = '2026년 이후 새로 지정되는 임시공휴일은 반영되지 않을 수 있습니다.';

describe('★서버가 준 단서를 버리지 않는다★', () => {
  it('장이 닫힌 회 — 서버 말을 그대로 옮긴다', () => {
    expect(moversSessionCaveat('kr_stock', { ...CLOSED, caveat: CAVEAT })).toBe(CAVEAT);
  });

  it('★문구를 여기서 짓지 않는다★ 서버가 안 보내면 한 글자도 안 낸다', () => {
    expect(moversSessionCaveat('kr_stock', CLOSED)).toBeNull();
    expect(moversSessionCaveat('kr_stock', { ...CLOSED, caveat: '' })).toBeNull();
    expect(moversSessionCaveat('kr_stock', { ...CLOSED, caveat: '   ' })).toBeNull();
    expect(moversSessionCaveat('kr_stock', { ...CLOSED, caveat: null })).toBeNull();
  });

  it('장중에는 안 적는다 — 위 한 줄이 없는 회에 단서만 홀로 서지 않는다', () => {
    expect(moversSessionCaveat('kr_stock', { ...OPEN, caveat: CAVEAT })).toBeNull();
  });

  it('세션을 못 받으면 아무 말도 안 한다(§178)', () => {
    expect(moversSessionCaveat('kr_stock', null)).toBeNull();
  });

  it('코인은 물어볼 것이 없다 — 단서도 없다', () => {
    expect(moversSessionCaveat('coin', { ...CLOSED, caveat: CAVEAT })).toBeNull();
  });
});

describe('★화면이 그 단서를 실제로 그리는지★', () => {
  const src = readFileSync(resolve(__dirname, '../../app/(tabs)/info.tsx'), 'utf8');

  it('정보 화면이 단서를 불러 쓴다', () => {
    expect(src).toMatch(/moversSessionCaveat\(asset, moversSession\)/);
    expect(src).toContain('{moversCaveat}');
  });
});
