/**
 * scheduledSymbolHint — 폰 예약매매 등록 폼 ‹종목› 칸 예시.
 *
 * ★무엇을 지키려는 테스트인가★ 종전에는 자산군 넷만 보고 나머지를 기본값
 * `예: BTC/USDT (Perpetual)` 로 떨어뜨려 **국내 선물·옵션 계좌가 코인 무기한
 * 심볼을 예시로 받았다.** 그 기본값 폴백이 되살아나면 빨강이 되어야 한다.
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { describe, expect, it } from 'vitest';
import { SCHEDULED_SYMBOL_HINT, scheduledSymbolHint } from './scheduledSymbolHint';
import { ASSET_CLASS_NAMES } from './assetClassLabel';

const FORM = readFileSync(join(__dirname, '..', '..', 'app', 'scheduled-new.tsx'), 'utf-8');
const PC_HINT = readFileSync(
  join(__dirname, '..', '..', '..', 'alpha-desktop', 'src', 'lib', 'webhookSymbolHint.ts'),
  'utf-8',
);

describe('scheduledSymbolHint — 자산군별 예시', () => {
  it('국내주식·해외주식·코인KR·글로벌 현물·글로벌 선물은 종전 글자 그대로다', () => {
    // 이 다섯 자산군 고객의 화면은 한 글자도 바뀌지 않아야 한다.
    expect(scheduledSymbolHint('stock')).toBe('예: 005930 (삼성전자)');
    expect(scheduledSymbolHint('us_stock')).toBe('예: AAPL (Apple)');
    expect(scheduledSymbolHint('crypto')).toBe('예: KRW-BTC (비트코인)');
    expect(scheduledSymbolHint('spot')).toBe('예: BTC/USDT');
    expect(scheduledSymbolHint('futures')).toBe('예: BTC/USDT (Perpetual)');
  });

  it('★국내 선물·옵션은 KRX 파생 단축코드를 받는다 — 코인 무기한이 아니다★', () => {
    expect(scheduledSymbolHint('kr_futures')).toBe('예: 101S3000');
    expect(scheduledSymbolHint('kr_options')).toBe('예: 201S3320');
  });

  it('국내 파생 두 갈래에 코인·국내주식 심볼이 한 글자도 섞이지 않는다', () => {
    for (const ac of ['kr_futures', 'kr_options']) {
      const hint = scheduledSymbolHint(ac);
      expect(hint).not.toContain('BTC');
      expect(hint).not.toContain('USDT');
      expect(hint).not.toContain('Perpetual');
      expect(hint).not.toContain('005930');
      expect(hint).not.toContain('AAPL');
    }
  });

  it('★종전 기본값 폴백이 되살아나면 빨강★ 일곱 중 둘만 Perpetual 을 쓴다', () => {
    const perpetual = Object.keys(SCHEDULED_SYMBOL_HINT).filter((k) =>
      SCHEDULED_SYMBOL_HINT[k].includes('Perpetual'),
    );
    expect(perpetual).toEqual(['futures']);
  });
});

describe('지어낸 글자 0개 (§178)', () => {
  it('파생 코드 두 개는 PC `webhookSymbolHint` 와 글자가 같다', () => {
    // 같은 계좌를 PC 와 폰이 다른 코드로 예시하면 안 된다.
    expect(PC_HINT).toContain("kr_futures: '예: 101S3000'");
    expect(PC_HINT).toContain("kr_options: '예: 201S3320'");
  });

  it('파생 예시에는 괄호 종목명을 붙이지 않는다 — 월물 이름은 근거가 0건이다', () => {
    expect(scheduledSymbolHint('kr_futures')).not.toContain('(');
    expect(scheduledSymbolHint('kr_options')).not.toContain('(');
  });

  it('표의 키는 폰 자산군 이름표(`ASSET_CLASS_NAMES`)와 같은 일곱이다', () => {
    expect(Object.keys(SCHEDULED_SYMBOL_HINT).sort()).toEqual(Object.keys(ASSET_CLASS_NAMES).sort());
  });

  it('일곱 갈래 모두 「예: 」 로 시작하고 빈 글자가 0건이다', () => {
    for (const [ac, hint] of Object.entries(SCHEDULED_SYMBOL_HINT)) {
      expect(hint.startsWith('예: '), ac).toBe(true);
      expect(hint.length).toBeGreaterThan(4);
    }
  });
});

describe('모르는 자산군 — 지어내지 않는다', () => {
  it('못 읽은 회는 국내주식 예시다 — 코인 무기한이라고 단정하지 않는다', () => {
    for (const ac of [null, undefined, '', '   ', 'kr_bond', 'STOCK_FUTURE']) {
      expect(scheduledSymbolHint(ac as string | null | undefined)).toBe('예: 005930 (삼성전자)');
    }
  });

  it('대소문자가 섞여 와도 같은 예시다', () => {
    expect(scheduledSymbolHint('KR_FUTURES')).toBe('예: 101S3000');
    expect(scheduledSymbolHint('Us_Stock')).toBe('예: AAPL (Apple)');
  });
});

describe('폼이 실제로 이 한 벌을 쓴다', () => {
  it('종목칸 placeholder 가 `scheduledSymbolHint` 를 부른다', () => {
    /* ★경로를 조립해서 쓴다★ 이 파일 안에 import 꼴 문자열을 그대로 적으면
       `scripts/check_all.py` 의 「import 누락」 검사가 그것을 이 테스트 파일의
       실제 import 로 읽어 「없는 경로」로 센다(실측 2026-10-02 · 1건 실패). */
    const modulePath = ['..', 'src', 'lib', 'scheduledSymbolHint'].join('/');
    expect(FORM).toContain(`{ scheduledSymbolHint } from '${modulePath}'`);
    expect(FORM).toContain('placeholder={scheduledSymbolHint(selected?.asset_class)}');
  });

  it('★좁혀 캐스팅한 `assetClass` 상수로 부르지 않는다★ 그 값에는 파생이 없다', () => {
    expect(FORM).not.toContain('scheduledSymbolHint(assetClass)');
  });

  it('폼 안에 종전 ternary 사슬이 0건 남았다', () => {
    expect(FORM).not.toContain("assetClass === 'spot' ? '예: BTC/USDT'");
    expect(FORM).not.toContain("'예: BTC/USDT (Perpetual)'");
  });
});
