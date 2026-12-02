/**
 * 폰 「모의투자」 — 자산군을 고르는 그 자리가 «레버리지 계정» 을 말하는가 (2026-10-16)
 *
 * BACKLOG 조각 `ᵈʳᵛ-ᵖᵃᵖʳˡᵛʳᵉᵈ`. PC 는 같은 세그먼트에서 그 글자를 이미 적고 있었고
 * (`PaperTradingPanel.tsx:514`) 폰만 0글자였다. 사유·근거는 `paperLeverageMarker.ts`
 * 머리주석에 있다.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { paperLeverageMarker, PAPER_LEVERAGE_MARKER } from './paperLeverageMarker';
import { PAPER_MARKETS, type PaperMarket } from '../api/client';

const SCREEN = readFileSync(join(__dirname, '../../app/paper-account.tsx'), 'utf8');
const PC_PANEL = readFileSync(
  join(__dirname, '../../../alpha-desktop/src/components/trading/PaperTradingPanel.tsx'),
  'utf8',
);

const ALL = Object.keys(PAPER_MARKETS) as PaperMarket[];

describe('paperLeverageMarker — 판정', () => {
  it('★글로벌 선물만 레버리지 계좌다★ 서버 표가 그 한 칸에만 `leveraged` 를 세운다', () => {
    expect(paperLeverageMarker('futures')).toBe(PAPER_LEVERAGE_MARKER);
  });

  it('나머지 넷은 한 글자도 안 적는다', () => {
    for (const m of ALL.filter((m) => m !== 'futures')) {
      expect(paperLeverageMarker(m), m).toBeNull();
    }
  });

  it('★전수로 센다★ 다섯 자산군 가운데 줄이 서는 것은 ⟪하나⟫ 다 (표가 늘면 이 수가 깨진다)', () => {
    expect(ALL.filter((m) => paperLeverageMarker(m) !== null)).toEqual(['futures']);
    // 표 자신과도 어긋나지 않는다 — `leveraged` 를 세운 칸과 같은 집합이다.
    expect(ALL.filter((m) => PAPER_MARKETS[m].leveraged === true)).toEqual(['futures']);
  });

  it('★모르면 한 글자도 안 적는다(§178)★ 표에 없는 값·빈 값·`null`·`undefined`', () => {
    expect(paperLeverageMarker('일어날 수 없는 자산군')).toBeNull();
    expect(paperLeverageMarker('')).toBeNull();
    expect(paperLeverageMarker('   ')).toBeNull();
    expect(paperLeverageMarker(null)).toBeNull();
    expect(paperLeverageMarker(undefined)).toBeNull();
  });

  it('앞뒤 공백은 서버 값 그대로 다듬어 읽는다', () => {
    expect(paperLeverageMarker(' futures ')).toBe(PAPER_LEVERAGE_MARKER);
  });
});

describe('PC 와 어긋나지 않는다 — 같은 자리·같은 글자', () => {
  it('★PC 소스를 읽어 센다★ PC 세그먼트도 `leveraged` 에 같은 글자를 적는다', () => {
    expect(PC_PANEL).toContain('PAPER_MARKETS[m].leveraged && (');
    // 그 조건 바로 뒤의 글자가 이 한 벌과 같은가 — 한쪽 문장이 바뀌면 깨진다.
    const at = PC_PANEL.indexOf('PAPER_MARKETS[m].leveraged && (');
    expect(PC_PANEL.slice(at, at + 220)).toContain(PAPER_LEVERAGE_MARKER);
  });
});

describe('화면 배선 — 판정은 화면에 없다', () => {
  it('세그먼트가 이 한 벌을 부른다', () => {
    expect(SCREEN).toContain("import { paperLeverageMarker } from '../src/lib/paperLeverageMarker'");
    expect(SCREEN).toContain('{paperLeverageMarker(m) !== null && (');
    expect(SCREEN).toContain('<Text style={styles.segLeverage}>{paperLeverageMarker(m)}</Text>');
  });

  it('★화면에 `leveraged` 를 읽는 `if` 를 늘리지 않았다★ 종전 두 자리(숏 경고·청산 위험) 그대로다', () => {
    const hits = SCREEN.match(/leveraged/g) ?? [];
    expect(hits).toHaveLength(1);                   // `meta.leveraged && side === 'sell'` 하나
    expect(SCREEN).toContain("meta.leveraged && side === 'sell'");
  });

  it('★그 줄에 쓰는 효도는 형제 배지와 같다★ 새 색·새 날수 0개', () => {
    expect(SCREEN).toContain('segLeverage: { color: Colors.warning, fontSize: 10, marginTop: 1 }');
  });

  it('★주문 경로를 0줄 건드렸다★ 이 한 벌에 `fetch`·`api.` 가 0건이다', () => {
    const lib = readFileSync(join(__dirname, 'paperLeverageMarker.ts'), 'utf8');
    expect(lib).not.toMatch(/fetch\(|api\.|apiFetch|_LIVE_ORDER/);
  });
});

describe('컴플라이언스', () => {
  it('금지 표현 0건 — 자동매매·수익보장·투자자문·일임', () => {
    const lib = readFileSync(join(__dirname, 'paperLeverageMarker.ts'), 'utf8');
    for (const bad of ['자동매매', '수익보장', '수익을 보장', '투자자문', '일임']) {
      expect(PAPER_LEVERAGE_MARKER, bad).not.toContain(bad);
      expect(lib, bad).not.toContain(bad);
    }
  });
});
