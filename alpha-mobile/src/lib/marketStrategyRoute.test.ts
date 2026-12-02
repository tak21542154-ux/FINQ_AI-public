import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { marketStrategyNav, MARKET_STRATEGY_ROUTE } from './marketStrategyRoute';

/**
 * ★폰 「시세」 ‹전략› 단추가 눌려도 0픽셀이었다 — 그 배선을 센다★
 *
 * 이 파일이 재는 것은 다섯이다 ::
 *   ⑴ 보고 있는 종목을 ★그대로★ 들고 간다(코드·이름·자산군).
 *   ⑵ ★진입 가격은 0건★ — 이 화면의 현재가는 0이거나 일봉 종가일 수 있고, 폼의
 *      그 칸은 진입 조건이 된다(§178 · 머리주석).
 *   ⑶ 모르는 칸은 ★안 보낸다★ — 빈 코드·빈 이름·자산군 모름.
 *   ⑷ ★화면이 실제로 부르는가★ — 배선이 빠지면 고객 화면은 그대로 죽은 단추다.
 *      폰은 vitest 렌더 대상이 아니라 소스를 읽는다. 못 찾으면 던진다(§178).
 *   ⑸ 가는 곳이 ★폼이 실재하는 경로★ 인가 — 조건검색이 쓰는 그 경로와 같은 글자.
 */

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

/** 통짜 경로를 적지 않는다 — `scripts/check_tracked_imports.py` 가 import 로 읽는다. */
const SCREEN = ['app', '(tabs)', 'market.tsx'].join('/');
const FORM = ['app', 'scheduled-new.tsx'].join('/');
const COND = ['app', 'condition-search.tsx'].join('/');

describe('marketStrategyNav — 보고 있는 종목을 들고 등록 폼으로 간다', () => {
  it('코드·이름·자산군 셋을 그대로 싣는다', () => {
    const nav = marketStrategyNav({ code: '005930', name: '삼성전자', assetClass: 'stock' });
    expect(nav.pathname).toBe(MARKET_STRATEGY_ROUTE);
    expect(nav.params).toEqual({
      preset_symbol: '005930',
      preset_symbol_name: '삼성전자',
      preset_asset_class: 'stock',
    });
  });

  it('★진입 가격을 0건 싣는다★ — 0이거나 일봉 종가일 수 있는 값이다(§178)', () => {
    const nav = marketStrategyNav({ code: 'BTC/USDT:USDT', name: 'BTC', assetClass: 'futures' });
    expect(Object.keys(nav.params)).not.toContain('preset_entry_price');
    expect(Object.keys(nav.params)).not.toContain('preset_stop_loss_pct');
    expect(Object.keys(nav.params)).not.toContain('preset_take_profit_pct');
  });

  it('이름을 모르면 코드를 적는다 — 지어내지 않는다', () => {
    expect(marketStrategyNav({ code: '000390', name: '', assetClass: 'stock' }).params)
      .toEqual({ preset_symbol: '000390', preset_symbol_name: '000390', preset_asset_class: 'stock' });
    expect(marketStrategyNav({ code: '000390', name: '   ', assetClass: 'stock' }).params.preset_symbol_name)
      .toBe('000390');
  });

  it('코드를 모르면 종목 칸을 아예 안 보낸다 — 그래도 폼은 열린다', () => {
    const nav = marketStrategyNav({ code: '', name: '삼성전자', assetClass: 'us_stock' });
    expect(nav.pathname).toBe(MARKET_STRATEGY_ROUTE);
    expect(nav.params).toEqual({ preset_asset_class: 'us_stock' });
  });

  it('자산군을 모르면 계좌 고르개를 안 흔든다', () => {
    expect(marketStrategyNav({ code: '005930', name: '삼성전자', assetClass: null }).params)
      .toEqual({ preset_symbol: '005930', preset_symbol_name: '삼성전자' });
    expect(marketStrategyNav({}).params).toEqual({});
  });

  it('다섯 자산군 전부 그대로 넘어간다 — 표를 새로 짓지 않는다', () => {
    for (const ac of ['stock', 'us_stock', 'crypto', 'spot', 'futures'] as const) {
      expect(marketStrategyNav({ code: 'X', assetClass: ac }).params.preset_asset_class).toBe(ac);
    }
  });
});

describe('배선 — 시세 화면이 이 한 벌을 실제로 부른다', () => {
  const screen = src(SCREEN);

  it('‹전략› 단추에 onPress 가 생겼다 — 종전에는 0개였다', () => {
    // ‹전략› 글자를 담은 TouchableOpacity 블록을 잘라 본다.
    // ★`outlineBtnText` 로 집는다★ 이 화면에는 「전략」 글자가 왼쪽 칩에도 있어
    //   (`styles.chipText`) 글자만으로 집으면 엉뚱한 블록을 센다.
    const i = screen.indexOf('styles.outlineBtnText}>전략</Text>');
    expect(i).toBeGreaterThan(0);
    const block = screen.slice(screen.lastIndexOf('<TouchableOpacity', i), i);
    expect(block).toContain('onPress');
    expect(block).toContain('marketStrategyNav');
  });

  it('프리셋을 화면이 직접 짜지 않는다 — preset_ 글자가 이 화면에 0건이다', () => {
    expect(screen).not.toContain('preset_symbol');
    expect(screen).not.toContain('preset_asset_class');
    expect(screen).toContain("from '../../src/lib/marketStrategyRoute'");
  });
});

describe('가는 곳이 실재한다 — 경로·칸 이름을 저쪽 소스에서 센다', () => {
  it('폼이 그 세 칸을 실제로 읽는다', () => {
    const form = src(FORM);
    expect(form).toContain('preset_symbol');
    expect(form).toContain('preset_symbol_name');
    expect(form).toContain('preset_asset_class');
  });

  it('조건검색이 쓰는 경로와 같은 글자다 — 두 벌로 적지 않는다', () => {
    expect(src(COND)).toContain(MARKET_STRATEGY_ROUTE);
  });
});
