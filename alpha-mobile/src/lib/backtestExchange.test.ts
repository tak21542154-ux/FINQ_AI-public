import { describe, it, expect } from 'vitest';
import {
  backtestExchange,
  backtestSourceNote,
  backtestShortfallSourceNote,
} from './backtestExchange';
import { BROKERS, brokerAssetClass } from '../api/client';
import { backtestAssetOf, buildTemplateSimRequest } from './marketplace';

// ★이 표가 못박는 것★ 「빗썸·코인원 계좌 고객의 코인 미리보기가 폰에서 업비트 캔들로
// 돌던 자리」가 되돌아오지 않게 한다. 실측 근거는 `backtestExchange.ts` 머리주석.
describe('backtestExchange — 폰 백테스트가 물어볼 거래소', () => {
  it('국내 코인 계좌는 제 거래소를 싣는다', () => {
    expect(backtestExchange('crypto', 'bithumb')).toBe('bithumb');
    expect(backtestExchange('crypto', 'coinone')).toBe('coinone');
    expect(backtestExchange('crypto', 'upbit')).toBe('upbit');
  });

  it('대소문자·공백이 달라도 같은 거래소로 읽는다', () => {
    expect(backtestExchange('crypto', 'BITHUMB')).toBe('bithumb');
    expect(backtestExchange('crypto', ' coinone ')).toBe('coinone');
  });

  it('선물 갈래에는 국내 코인 거래소를 싣지 않는다 — ccxt 가 모르는 이름이다', () => {
    expect(backtestExchange('futures', 'bithumb')).toBeUndefined();
    expect(backtestExchange('futures', 'binance')).toBeUndefined();
  });

  it('주식 갈래에는 아무것도 싣지 않는다', () => {
    expect(backtestExchange('stock', 'kiwoom')).toBeUndefined();
    expect(backtestExchange('stock', 'bithumb')).toBeUndefined();
  });

  it('국내 원화 거래소가 아닌 코인 계좌는 «모른다»로 둔다(백엔드 기본값에 맡긴다)', () => {
    // 여기서 upbit 이라고 적어 보내면 화면이 모르는 사실을 단정하는 것이 된다(§178).
    expect(backtestExchange('crypto', 'binance_spot')).toBeUndefined();
    expect(backtestExchange('crypto', 'bybit_spot')).toBeUndefined();
    expect(backtestExchange('crypto', 'okx_spot')).toBeUndefined();
    expect(backtestExchange('crypto', undefined)).toBeUndefined();
    expect(backtestExchange('crypto', null)).toBeUndefined();
    expect(backtestExchange('crypto', '')).toBeUndefined();
    expect(backtestExchange('crypto', 'mock')).toBeUndefined();
    expect(backtestExchange('crypto', '없는거래소')).toBeUndefined();
  });

  it('표에 `crypto` 로 적힌 계좌는 전부 실리고, 그 밖은 하나도 안 실린다', () => {
    // 표(`BROKERS`)가 이 판정의 유일한 출처다 — 목록을 한 벌 더 적지 않는다.
    for (const b of BROKERS) {
      const got = backtestExchange('crypto', b.id);
      if (brokerAssetClass(b.id) === 'crypto') expect(got).toBe(b.id);
      else expect(got).toBeUndefined();
    }
  });

  it('지금 그 표의 `crypto` 는 백엔드가 아는 세 값이다', () => {
    // 백엔드 `_fetch_crypto` 가 가르는 값과 같은 집합이어야 한다. 표가 늘면 이 줄이
    // 먼저 깨져, 백엔드도 받는지 확인하게 한다.
    expect(BROKERS.filter((b) => b.assetClass === 'crypto').map((b) => b.id))
      .toEqual(['upbit', 'bithumb', 'coinone']);
  });
});

describe('전략마켓 미리보기 요청에 거래소가 실린다', () => {
  const payload = { entry_condition_type: 'market', take_profit_pct: 3, stop_loss_pct: 2 };
  const base = { templateType: 'strategy' as const, payload, symbol: 'KRW-BTC' };

  it('빗썸 계좌면 `exchange: bithumb` 이 실린다', () => {
    const req = buildTemplateSimRequest({ ...base, assetClass: 'crypto', brokerType: 'bithumb' });
    expect(req?.exchange).toBe('bithumb');
    expect(req?.asset_class).toBe('crypto');
  });

  it('계좌를 모르면 칸을 비운다 — 종전 동작(백엔드 기본값)', () => {
    const req = buildTemplateSimRequest({ ...base, assetClass: 'crypto' });
    expect(req).not.toBeNull();
    expect('exchange' in (req as object)).toBe(false);
  });

  it('주식 템플릿에는 코인 계좌여도 안 싣는다', () => {
    const req = buildTemplateSimRequest({
      templateType: 'strategy', payload, symbol: '005930', assetClass: 'stock', brokerType: 'bithumb',
    });
    expect(req?.asset_class).toBe('stock');
    expect('exchange' in (req as object)).toBe(false);
  });

  it('종목코드가 마켓 포맷이면 자산군 판정과 같은 갈래를 쓴다', () => {
    // `backtestAssetOf` 가 'KRW-BTC' 를 crypto 로 접는 그 한 벌을 그대로 본다.
    expect(backtestAssetOf(undefined, 'KRW-BTC')).toBe('crypto');
    const req = buildTemplateSimRequest({ ...base, brokerType: 'coinone' });
    expect(req?.exchange).toBe('coinone');
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 소스 대조 — 순수 함수만으로는 못 잡는 자리
// ─────────────────────────────────────────────────────────────────────────────
// 위 표가 전부 통과해도 **화면이 `brokerType` 을 안 넘기면** 종전 동작(언제나 업비트)
// 으로 조용히 되돌아간다. 타입도 맞고(선택 인자다) 화면도 정상으로 그려져 tsc·vitest
// 가 못 잡는다. 그래서 소스에서 직접 센다.
import { readFileSync } from 'fs';
import { join } from 'path';

describe('전략마켓 상세 화면이 실제로 계좌를 넘기는가 (소스 대조)', () => {
  const src = readFileSync(join(__dirname, '..', '..', 'app', 'marketplace-detail.tsx'), 'utf-8');

  it('미리보기 요청을 만들 때 활성 계좌의 `broker_type` 을 넘긴다', () => {
    expect(src).toContain('brokerType: activeInstance?.broker_type');
  });

  it('그 값을 받는 쪽은 `buildTemplateSimRequest` 한 벌이다', () => {
    expect(src).toContain('buildTemplateSimRequest({');
  });
});


// ── 결과 화면이 «어느 거래소 캔들인지» 를 적는다 (조각 ᶜ⁴ᵃ) ──────────────────
// PC(`alpha-desktop/src/lib/backtestExchange.test.ts`)와 **같은 값을 못박는다** —
// 두 앱이 같은 거래소를 다르게 부르면 고객이 같은 화면을 두 번 읽어야 한다.
describe('backtestSourceNote — 백엔드가 에코한 값만 적는다', () => {
  it('국내 셋은 계좌 카드와 같은 이름으로 부른다', () => {
    expect(backtestSourceNote('upbit')).toBe('업비트 캔들');
    expect(backtestSourceNote('bithumb')).toBe('빗썸 캔들');
    expect(backtestSourceNote('coinone')).toBe('코인원 캔들');
  });

  it('이름표는 `brokerLabel` 한 벌을 그대로 쓴다 — 두 벌로 두면 갈린다', () => {
    // 표(`BROKERS`)가 늘거나 이름이 바뀌면 이 줄이 함께 따라간다.
    for (const b of BROKERS) {
      expect(backtestSourceNote(b.id)).toBe(`${b.name} 캔들`);
    }
  });

  it('선물 갈래(ccxt id)도 이름이 있다 — 요청을 비우면 백엔드가 binance 로 돈다', () => {
    expect(backtestSourceNote('binance')).toBe('바이낸스 캔들');
    expect(backtestSourceNote('bybit')).toBe('바이비트 캔들');
    expect(backtestSourceNote('okx')).toBe('OKX 캔들');
  });

  it('★모르는 회차에 지어내지 않는다★ 주식 갈래·구버전 백엔드는 칸이 없다 → 줄을 안 그린다', () => {
    expect(backtestSourceNote(undefined)).toBeNull();
    expect(backtestSourceNote(null)).toBeNull();
    expect(backtestSourceNote('')).toBeNull();
    expect(backtestSourceNote('   ')).toBeNull();
  });

  it('처음 보는 거래소 id 는 «업비트» 로 접지 않고 id 그대로 적는다', () => {
    // 접으면 화면이 모르는 사실을 단정한다(§178). 이름이 없으면 id 가 참말이다.
    expect(backtestSourceNote('newex')).toBe('newex 캔들');
  });

  it('대소문자·공백이 섞여 와도 같은 이름이다', () => {
    expect(backtestSourceNote(' Bithumb ')).toBe('빗썸 캔들');
  });
});

// ★배선은 순수 함수가 못 본다★ — 화면이 이 함수를 부르고, **제가 보낸 값이 아니라
// 응답이 에코한 값**을 넘기는지는 소스로 대조한다. `request.exchange` 를 넘기면
// 저장된 전략 갈래·요청을 비운 회차에서 화면이 거짓을 적게 된다(§178).
describe('폰 결과 화면이 그 줄을 실제로 그리는가 (소스 대조)', () => {
  const src = readFileSync(join(__dirname, '..', '..', 'app', 'marketplace-detail.tsx'), 'utf-8');

  it('`backtestSourceNote` 를 **응답의** `result.exchange` 로 부른다', () => {
    expect(src).toContain('backtestSourceNote(result?.exchange)');
  });

  it('기간 줄에 붙인다 — 모르면 안 그린다', () => {
    expect(src).toContain("{sourceNote ? ` · ${sourceNote}` : ''}");
  });
});

// ── 「데이터 부족」 화면도 «어느 거래소에 물었는지» 를 적는다 (조각 ᶜ⁴ᵃ¹) ────────
//
// ★이 표가 못박는 것★ 빗썸에만 있는 코인(APE 등 197종)을 업비트 캔들로 물어 0봉이
// 났을 때, 화면이 「오타가 없는지 … 상장폐지·거래정지」만 적고 **업비트에 물었다는
// 사실을 감추던 자리**가 되돌아오지 않게 한다.
describe('backtestShortfallSourceNote — 0봉일 때만, 원인은 단정하지 않는다', () => {
  it('0봉이면 물어본 거래소를 적는다', () => {
    expect(backtestShortfallSourceNote('upbit', 0)).toBe(
      '업비트 캔들로 조회했습니다 — 이 종목이 다른 거래소에만 상장돼 있으면 봉이 한 건도 오지 않습니다.',
    );
    expect(backtestShortfallSourceNote('bithumb', 0)).toContain('빗썸 캔들로 조회했습니다');
  });

  it('이름표는 `backtestSourceNote` 한 벌을 그대로 쓴다 — 두 벌로 두면 갈린다', () => {
    for (const id of ['upbit', 'bithumb', 'coinone', 'binance', 'bybit', 'okx', 'newex']) {
      expect(backtestShortfallSourceNote(id, 0)).toBe(
        `${backtestSourceNote(id)}로 조회했습니다 — 이 종목이 다른 거래소에만 상장돼 있으면 봉이 한 건도 오지 않습니다.`,
      );
    }
  });

  it('★봉이 몇 개라도 왔으면 안 적는다★ 그 거래소에 종목이 있다는 뜻이라 참말이 아니다', () => {
    expect(backtestShortfallSourceNote('upbit', 1)).toBeNull();
    expect(backtestShortfallSourceNote('upbit', 29)).toBeNull();
  });

  it('★모르면 아무 말도 하지 않는다(§178)★ 거래소도·봉수도', () => {
    expect(backtestShortfallSourceNote(undefined, 0)).toBeNull();
    expect(backtestShortfallSourceNote(null, 0)).toBeNull();
    expect(backtestShortfallSourceNote('', 0)).toBeNull();
    expect(backtestShortfallSourceNote('   ', 0)).toBeNull();
    expect(backtestShortfallSourceNote('upbit', undefined)).toBeNull();
    expect(backtestShortfallSourceNote('upbit', null)).toBeNull();
  });

  it('★원인을 단정하지 않는다★ 「거래소 때문」·「상장폐지가 아니다」 라고 말하지 않는다', () => {
    const t = backtestShortfallSourceNote('upbit', 0)!;
    expect(t).not.toContain('때문');
    expect(t).not.toContain('아닙니다');
    expect(t).not.toContain('상장폐지');
    expect(t).toContain('있으면');
  });

  it('대소문자·공백이 섞여 와도 같은 이름이다', () => {
    expect(backtestShortfallSourceNote(' Bithumb ', 0)).toContain('빗썸 캔들로');
  });

  // ★PC 와 갈리는 날 깨진다★ 같은 화면이 앱마다 다른 말을 하면 안 된다.
  it('PC 원문(`alpha-desktop/src/lib/backtestExchange.ts`)과 문구가 같다', () => {
    const pcSrc = readFileSync(
      join(__dirname, '..', '..', '..', 'alpha-desktop', 'src', 'lib', 'backtestExchange.ts'),
      'utf-8',
    );
    const m = pcSrc.match(/const SHORTFALL_SOURCE_CLAUSE =\s*'([^']+)'/);
    expect(m).not.toBeNull();
    expect(backtestShortfallSourceNote('upbit', 0)).toBe(`업비트 캔들로 조회했습니다 — ${m![1]}`);
  });
});

// ★배선은 순수 함수가 못 본다★ — 「데이터 부족」 갈래가 이 함수를 부르고, **응답이
// 에코한 값과 응답의 봉수**를 넘기는지 소스로 대조한다(vitest 가 이 화면을
// 컴포넌트로 두지 않는다).
describe('폰 「데이터 부족」 갈래가 그 줄을 실제로 그리는가 (소스 대조)', () => {
  const src = readFileSync(join(__dirname, '..', '..', 'app', 'marketplace-detail.tsx'), 'utf-8');

  it('응답이 에코한 거래소와 응답의 봉수를 넘긴다', () => {
    expect(src).toContain('backtestShortfallSourceNote(result?.exchange, result?.period?.bars)');
  });

  it('모르면 줄을 안 그린다', () => {
    expect(src).toContain('{shortfallSourceNote && (');
  });

  it('기간 줄에도 거래소가 붙는다 — 0봉이 아닌 부족에도 어느 거래소인지가 남는다', () => {
    const dataShort = src.slice(
      src.indexOf('데이터 부족 — 정직한 빈 상태'),
      src.indexOf('정상 결과'),
    );
    expect(dataShort).toContain("{sourceNote ? ` · ${sourceNote}` : ''}");
  });
});
