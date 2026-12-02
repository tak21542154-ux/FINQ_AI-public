// leverageEntryNote — 폰 전략 등록 폼의 증거금(레버리지) 고지 회귀
//
// ★왜 있는가★ 랜딩(`trial.php:1418` · 서버 `trial.py:243`)은 가입 전부터
// 「레버리지 자산군 — 이익도 손실도 배로 커짐」 을 말하는데, 정작 전략을 거는
// 폰 등록 폼은 그 사실을 0글자로 두었다(「강제청산」·「증거금」 각 0건).
// 엔진은 레버리지를 모르고(`scheduled_strategy_engine.py` 에 `leverage`·
// `liquidat` 0건) 하방 보호가 손절선 하나인데, 거래소는 유지증거금을 먼저 보고
// 그 선에 닿기 전에 강제청산할 수 있다.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { leverageEntryNote, leveragedAssetClass, LEVERAGED_ASSET_CLASSES } from './leverageEntryNote';
import { ASSET_CLASS_NAMES } from './assetClassLabel';

describe('leveragedAssetClass', () => {
  it('선물만 참이다 — 서버 `MARKETS` 가 `leverage` 를 싣는 자산군이 그 하나다', () => {
    expect(leveragedAssetClass('futures')).toBe(true);
    for (const ac of ['stock', 'us_stock', 'crypto', 'spot', 'kr_futures', 'kr_options']) {
      expect(leveragedAssetClass(ac)).toBe(false);
    }
  });

  it('모르는 값·빈값은 참이 아니다 — 모르는 것을 위험하다고 단정하지 않는다(§178)', () => {
    expect(leveragedAssetClass(null)).toBe(false);
    expect(leveragedAssetClass(undefined)).toBe(false);
    expect(leveragedAssetClass('')).toBe(false);
    expect(leveragedAssetClass('일어날 수 없는 자산군')).toBe(false);
  });

  it('서버가 싣는 꼴 그대로 — 대소문자·공백이 섞여 와도 같은 판정이다', () => {
    expect(leveragedAssetClass(' FUTURES ')).toBe(true);
  });
});

describe('leverageEntryNote', () => {
  it('레버리지 자산군이 아니면 `null` — 그 폼은 한 글자도 안 바뀐다', () => {
    for (const ac of ['stock', 'us_stock', 'crypto', 'spot', 'kr_futures', 'kr_options', null, undefined]) {
      expect(leverageEntryNote(ac)).toBeNull();
    }
  });

  it('선물에서는 ⟪강제청산⟫ 과 ⟪배수를 정하는 자리⟫ 를 같이 말한다', () => {
    const note = leverageEntryNote('futures');
    expect(note).not.toBeNull();
    expect(note).toContain('증거금(레버리지) 거래');
    // ★이 줄이 있는 이유다★ 손절선이 한 번도 안 쓰일 수 있다는 사실.
    expect(note).toContain('손절선에 닿기 전에 거래소가 강제청산');
    // 막힌다는 말로 끝내지 않는다 — 배수가 어디서 정해지는지까지 말한다.
    expect(note).toContain('거래소 계좌에 설정된 값');
  });

  it('★이름표는 이 화면의 표를 쓴다 — PC 의 「글로벌 선물」 을 베끼지 않는다★', () => {
    // 바로 위 계좌 고르기 줄이 `assetClassLabel` 로 같은 계좌를 그렇게 적는다.
    // 베끼면 한 화면이 같은 계좌를 두 이름으로 부른다.
    const note = leverageEntryNote('futures') as string;
    expect(note.startsWith(ASSET_CLASS_NAMES.futures)).toBe(true);
    expect(note).not.toContain('글로벌 선물');
  });

  it('★폰에 없는 화면을 가리키지 않는다★ PC 문장의 [코인 선물] 주문 화면 안내는 뺐다', () => {
    // `git grep -n "futures/leverage" -- alpha-mobile` ⇒ 0건이다.
    const note = leverageEntryNote('futures') as string;
    expect(note).not.toContain('주문 화면');
  });

  it('★배수를 숫자로 단정하지 않는다(§178)★ 체험 3배와 실계좌 설정값이 다르다', () => {
    const note = leverageEntryNote('futures') as string;
    expect(note).not.toMatch(/\d+\s*배/);
  });

  it('★굵게 표식을 쓰지 않는다★ 이 화면에는 `**…**` 를 가르는 배선이 0곳이다', () => {
    const note = leverageEntryNote('futures') as string;
    expect(note).not.toContain('**');
  });
});

describe('배선 — 등록 폼이 이 판정을 그대로 쓴다', () => {
  const src = readFileSync(resolve(__dirname, '../../app/scheduled-new.tsx'), 'utf-8');

  it('폼이 `leverageEntryNote(selected?.asset_class)` 를 부른다 — 자기 식을 따로 세우지 않는다', () => {
    expect(src).toContain("import { leverageEntryNote } from '../src/lib/leverageEntryNote'");
    // ★«고른 계좌의 원값»으로 판정한다★ union 으로 좁힌 `assetClass` 상수가 아니다.
    expect(src).toContain('leverageEntryNote(selected?.asset_class)');
  });

  it('그 줄이 ★실제로 그려진다★ — 만들고 안 그리면 0픽셀이다', () => {
    expect(src).toContain('{leverageNote ? (');
    expect(src).toContain('⚠️ {leverageNote}');
  });

  it('★형제 고지와 같은 상자·같은 줄높이 한 벌을 쓴다★ 새 스타일을 만들지 않았다', () => {
    const block = src.slice(src.indexOf('{leverageNote ? ('));
    expect(block).toContain('styles.noOrderBox');
    expect(block).toContain('styles.noOrderText, noOrderTextLH');
  });

  it('서버가 레버리지를 싣는 자산군이 늘면 상수 한 곳만 고치면 된다', () => {
    expect([...LEVERAGED_ASSET_CLASSES]).toEqual(['futures']);
  });
});
