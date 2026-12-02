import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { conditionScanSourceNote, conditionScanScopeNote } from './conditionScanSource';
import { BROKERS } from '../api/client';

// ★이 표가 못박는 것★ 「빗썸·코인원 계좌 고객이 폰에서 조건검색을 돌렸는데, 제
// 거래소 종목이 한 건도 안 나오는 이유가 화면 어디에도 없어 조건식을 탓하던 자리」가
// 되돌아오지 않게 한다. 실측 근거는 `conditionScanSource.ts` 머리주석.
describe('conditionScanSourceNote — 조건검색이 어느 거래소 일봉으로 돌았는지', () => {
  it('서버가 에코한 거래소를 계좌 카드와 같은 이름으로 부른다', () => {
    expect(conditionScanSourceNote('upbit')).toBe('업비트 일봉');
    expect(conditionScanSourceNote('bithumb')).toBe('빗썸 일봉');
    expect(conditionScanSourceNote('coinone')).toBe('코인원 일봉');
  });

  it('이름표는 `brokerLabel` 한 벌을 그대로 쓴다 — 두 벌로 두면 갈린다', () => {
    for (const b of BROKERS) {
      expect(conditionScanSourceNote(b.id)).toBe(`${b.name} 일봉`);
    }
  });

  it('★없으면 지어내지 않는다★ — 구버전 서버·국내주식만 훑은 스캔은 줄을 안 그린다', () => {
    expect(conditionScanSourceNote(undefined)).toBeNull();
    expect(conditionScanSourceNote(null)).toBeNull();
    expect(conditionScanSourceNote('')).toBeNull();
    expect(conditionScanSourceNote('   ')).toBeNull();
  });

  it('대소문자·공백이 섞여 와도 같은 이름표다', () => {
    expect(conditionScanSourceNote(' UPBIT ')).toBe('업비트 일봉');
  });

  it('처음 보는 거래소 id 는 «업비트» 로 접지 않고 id 그대로 적는다', () => {
    expect(conditionScanSourceNote('newex')).toBe('newex 일봉');
  });

  it('「캔들」이 아니라 「일봉」이다 — 조건검색은 /candles/days 고정이다', () => {
    expect(conditionScanSourceNote('upbit')).not.toContain('캔들');
  });
});

describe('conditionScanScopeNote — 0건 화면에 덧붙이는 한 줄', () => {
  it('훑은 범위를 적는다', () => {
    expect(conditionScanScopeNote('upbit')).toBe(
      '코인은 업비트 일봉으로 훑었습니다 — 다른 거래소에만 있는 코인은 후보에 들지 않습니다.',
    );
  });

  it('모르면 null — 국내주식만 훑은 0건 화면에 코인 이야기를 붙이지 않는다', () => {
    expect(conditionScanScopeNote(undefined)).toBeNull();
    expect(conditionScanScopeNote('')).toBeNull();
  });

  it('★원인을 단정하지 않는다(§178)★ — 「때문」·「상장폐지」 같은 단정이 없다', () => {
    const s = conditionScanScopeNote('upbit') as string;
    expect(s).not.toContain('때문');
    expect(s).not.toContain('조건식이');
    expect(s).not.toContain('상장폐지');
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// PC 와 **같은 말**인가 — 두 앱이 갈리면 고객이 같은 화면을 두 번 읽어야 한다
// ─────────────────────────────────────────────────────────────────────────────
// PC 원본(`alpha-desktop/src/lib/conditionScanSource.ts`)의 문구를 소스에서 직접
// 읽어 견준다. 한쪽만 고치면 여기서 깨진다 — 폰에 문장 사본을 손으로 적지 않는다.
describe('PC 와 문구가 한 벌인가 (소스 대조)', () => {
  const pcSrc = readFileSync(
    join(__dirname, '..', '..', '..', 'alpha-desktop', 'src', 'lib', 'conditionScanSource.ts'),
    'utf-8',
  );

  it('머리줄 조각의 꼬리말이 PC 와 같다', () => {
    expect(pcSrc).toContain('} 일봉`');
  });

  it('0건 한 줄이 PC 문장과 글자까지 같다', () => {
    expect(pcSrc).toContain(
      '코인은 ${note}으로 훑었습니다 — 다른 거래소에만 있는 코인은 후보에 들지 않습니다.',
    );
  });
});

// ★배선은 순수 함수가 못 본다★ — 화면이 이 함수를 부르고, **응답이 에코한 값**을
// 넘기는지는 소스로 대조한다(vitest 가 `app/condition-search.tsx` 를 컴포넌트로
// 대상에 두지 않는다). 상수를 넘기면 소스가 바뀌는 날 화면만 거짓이 된다.
describe('폰 조건검색 화면이 그 줄을 실제로 그리는가 (소스 대조)', () => {
  const src = readFileSync(join(__dirname, '..', '..', 'app', 'condition-search.tsx'), 'utf-8');

  it('결과 머리줄이 conditionScanSourceNote 를 **응답의** coin_exchange 로 부른다', () => {
    // ★경로를 통째로 적지 않는다★ `check_all.py` 의 「import 누락」 검사가 이
    //   문자열을 **이 파일의 import** 로 읽어 깨진 경로라고 보고한다.
    expect(src).toContain("lib/conditionScanSource'");
    expect(src).toContain('conditionScanSourceNote(result.coin_exchange)');
  });

  it('0건 화면이 conditionScanScopeNote 를 부른다', () => {
    expect(src).toContain('conditionScanScopeNote(result.coin_exchange)');
  });

  it('★화면이 거래소 이름을 상수로 베껴 적지 않는다★', () => {
    expect(src).not.toContain('업비트 일봉');
  });
});
