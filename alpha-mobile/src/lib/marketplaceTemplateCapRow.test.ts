// marketplaceTemplateCapRow — 「폰 전략마켓 ⟪템플릿 상세⟫ 가 ★그 템플릿이 내 상한을
// 넘는다★ 는 사실을 받아쓰기 ⟪전에⟫ 말한다」 회귀 (조각 `ᵈʳᵛ-ᵈᶜᵃᶜᵃᵖᵗᵐᵖˡᵖʰⁿ` · 2026-10-16)
//
// ★왜 있는가 — PC 는 말하고 폰은 0글자였다★ PC 상세는 2026-10-16 에 이 두 줄을
// 세웠다(`5bf2efebb` 차수 물타기 행 · `7b613af0b` 1회 투입 행). 폰 상세는 같은
// 템플릿을 「1회 투입 500,000 원」·「최대 3차 … 1,400,000원이 들어갑니다」 까지
// 적어 두고도 ★그것이 고객이 「시스템」 탭에 적어 둔 「종목당 매수금액 제한」을
// 넘는지는 한 글자도 없었다★ — 폰만 쓰는 고객은 받아쓴 뒤 등록 폼에 와서야 알았다.
//
// ★이 시험이 못박는 것 넷★
//  ⑴ 두 행이 ⟪겹쳐 적지 않는다⟫ — 물타기가 있는 템플릿은 「차수 물타기」 행만,
//     1차짜리는 「1회 투입」 행만 말한다(겹치면 고객은 ⟪다른 두 초과⟫ 로 읽는다).
//  ⑵ 판정이 ⟪한 벌⟫ 이다 — 폰 목록·등록 폼이 쓰는 `dcaCapOverrunNote` 그대로이고
//     ★고치는 길(한 토막)만★ 갈린다.
//  ⑶ 모르면 말하지 않는다(§178) — 못 읽은 상한·무제한·투입금 0·금액 아닌 투입·
//     해외 정산·상한 안, 그리고 ★상한을 안 넘긴 화면★ 에서 전부 침묵한다.
//  ⑷ 그 줄이 실제로 그려진다 — 화면이 상한을 읽어 `strategyRows` 에 넘긴다
//     (판정만 있고 배선이 없으면 고객 화면은 0픽셀이다).
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { strategyRows } from './marketplace';
import {
  DCA_CAP_FIX_FORM,
  DCA_CAP_FIX_REGISTERED,
  DCA_CAP_FIX_TEMPLATE,
  dcaCapOverrunNote,
  dcaPlanNote,
  templateDcaCapNote,
  templateEntryCapNote,
} from './dcaPlan';

const CAP = { perStockCap: '100000', capReadFailed: false };
const rowsOf = (extra: Record<string, unknown>, cap: unknown = CAP) =>
  strategyRows({ ...extra } as never, cap as never);
const rowOf = (label: string, extra: Record<string, unknown>, cap: unknown = CAP) =>
  rowsOf(extra, cap).find((r) => r.label === label);

/** 물타기 없는(1차짜리) 템플릿 — 1회 500,000원 · 상한 100,000원의 다섯 배. */
const SINGLE = {
  asset_class: 'stock',
  entry_size_type: 'krw',
  entry_size_value: 500000,
};
/** 3차·배수2 템플릿 — 총 1,400,000원. */
const TIERED = {
  asset_class: 'stock',
  entry_size_type: 'krw',
  entry_size_value: 200000,
  dca_max_tiers: 3,
  dca_drop_pct: 5,
  dca_multiplier: 2,
};

describe('⟪1회 투입⟫ 행 — 물타기 없는 템플릿의 한 번이 상한을 넘는다', () => {
  it('그 행 바로 아래에 상한 초과 한 줄이 선다', () => {
    const row = rowOf('1회 투입', SINGLE);
    expect(row?.value).toBe('500,000 원');
    expect(row?.note).toBe(
      '이 전략은 1차 매수 500,000원 만으로 환경설정의 종목당 매수금액 제한 100,000원을 넘습니다. '
      + '그 상한을 올리거나, 받아쓴 뒤 등록 폼에서 1회 투입금·차수를 줄여 주세요.',
    );
  });

  it('★그 템플릿엔 「차수 물타기」 행이 아예 없다★ — 이 줄이 없으면 0픽셀이었다', () => {
    expect(rowOf('차수 물타기', SINGLE)).toBeUndefined();
  });

  it('상한 안이면 침묵한다 — 상한을 올린 고객에게 경고하지 않는다', () => {
    expect(rowOf('1회 투입', SINGLE, { perStockCap: '1000000' })?.note).toBeUndefined();
  });

  it('★물타기가 있는 템플릿에는 겹쳐 적지 않는다★ 아래 행이 같은 사실을 말한다', () => {
    expect(rowOf('1회 투입', TIERED)?.note).toBeUndefined();
  });

  it('`dca_max_tiers` 가 없는/1 인 옛 템플릿도 1차짜리로 센다', () => {
    for (const t of [undefined, null, 1]) {
      expect(rowOf('1회 투입', { ...SINGLE, dca_max_tiers: t })?.note).toContain('1차 매수 500,000원');
    }
  });
});

describe('⟪차수 물타기⟫ 행 — 총액이 상한을 넘는다', () => {
  it('총액 줄 다음에 ⟪새로운 사실만⟫ 덧붙는다(같은 총액을 두 줄이 되풀이하지 않는다)', () => {
    const row = rowOf('차수 물타기', TIERED, { perStockCap: '500000' });
    const total = dcaPlanNote({
      entrySizeType: 'krw', entrySizeValue: 200000, tiers: 3, multiplier: 2, dropPct: 5, assetClass: 'stock',
    });
    expect(row?.note).toBe(
      `${total}\n`
      + '그 금액은 환경설정의 종목당 매수금액 제한 500,000원을 넘습니다'
      + '(3회차 중 1회차까지가 상한 안입니다) — 엔진은 총액을 막지 않습니다. '
      + '그 상한을 올리거나, 받아쓴 뒤 등록 폼에서 1회 투입금·차수를 줄여 주세요.',
    );
    // 총액(1,400,000원)은 ★한 번만★ 적힌다.
    expect(row?.note?.match(/1,400,000원/g)?.length).toBe(1);
  });

  it('상한 안이면 총액 줄만 남는다 — 줄 수가 늘지 않는다', () => {
    const row = rowOf('차수 물타기', TIERED, { perStockCap: '2000000' });
    expect(row?.note).not.toContain('넘습니다');
    expect(row?.note?.split('\n').length).toBe(1);
  });

  it('★하락 트리거 0 — 총액 줄이 없는 회에는 이 줄이 혼자 서고 1차만 실행됨을 함께 적는다★', () => {
    const row = rowOf('차수 물타기', { ...TIERED, entry_size_value: 500000, dca_drop_pct: 0 });
    expect(row?.value).toContain('1차만 실행');
    expect(row?.note).toBe(
      '이 전략은 1차 매수 500,000원 만으로 환경설정의 종목당 매수금액 제한 100,000원을 넘습니다. '
      + '하락 트리거가 0 이라 3회차로 등록돼 있어도 2차 이후는 실행되지 않습니다. '
      + '그 상한을 올리거나, 받아쓴 뒤 등록 폼에서 1회 투입금·차수를 줄여 주세요.',
    );
  });
});

describe('★판정은 한 벌이고 ⟪고치는 길⟫ 만 갈린다★', () => {
  const base = {
    entrySizeType: 'krw', entrySizeValue: 200000, tiers: 3, multiplier: 2, dropPct: 5,
    assetClass: 'stock', perStockCap: '500000',
  } as const;

  it('템플릿 줄은 `dcaCapOverrunNote({ where: "template" })` 그대로다', () => {
    expect(templateDcaCapNote(base)).toBe(dcaCapOverrunNote({ ...base, where: 'template' }));
  });

  it('세 화면의 문장은 ★꼬리 한 토막만★ 다르다(상한·회차 셈이 갈리지 않는다)', () => {
    const head = (t: string | null, fix: string) => {
      expect(t).not.toBeNull();
      expect(t!.endsWith(fix)).toBe(true);
      return t!.slice(0, t!.length - fix.length);
    };
    const list = head(dcaCapOverrunNote(base), DCA_CAP_FIX_REGISTERED);
    const form = head(dcaCapOverrunNote({ ...base, where: 'form' }), DCA_CAP_FIX_FORM);
    const tmpl = head(templateDcaCapNote(base), DCA_CAP_FIX_TEMPLATE);
    expect(form).toBe(list);
    expect(tmpl).toBe(list);
  });

  it('★템플릿 상세에 없는 길을 가리키지 않는다★ 「취소 후 재등록」·「이 화면에서」 가 0건', () => {
    // 남의 템플릿을 보는 화면이다 — 등록한 적도 없고 고칠 칸도 없다(§178).
    expect(DCA_CAP_FIX_TEMPLATE).not.toContain('취소');
    expect(templateDcaCapNote(base)).not.toContain(DCA_CAP_FIX_REGISTERED);
    const entry = templateEntryCapNote({ ...base, tiers: 1, perStockCap: '100000' });
    expect(entry).toContain(DCA_CAP_FIX_TEMPLATE);
    expect(entry).not.toContain(DCA_CAP_FIX_REGISTERED);
  });
});

describe('★모르면 말하지 않는다(§178)★', () => {
  it('상한을 읽지 못한 회에는 침묵한다 — ⟪무제한⟫ 으로 떨어뜨리지 않는다', () => {
    expect(rowOf('1회 투입', SINGLE, { perStockCap: '', capReadFailed: true })?.note).toBeUndefined();
    expect(rowOf('1회 투입', SINGLE, { perStockCap: '100000', capReadFailed: true })?.note).toBeUndefined();
  });

  it('상한이 빈칸·0·숫자 아님이면 무제한이라 침묵한다', () => {
    for (const c of ['', '0', 'abc', null, undefined]) {
      expect(rowOf('1회 투입', SINGLE, { perStockCap: c })?.note).toBeUndefined();
    }
  });

  it('★상한을 안 넘긴 화면은 0픽셀이다★ — 쥐지 않은 자리에서 꼴이 안 바뀐다', () => {
    // 둘째 인자를 아예 안 주는 호출(= 상한을 모르는 화면)이다.
    const bare = (extra: Record<string, unknown>) => strategyRows({ ...extra } as never);
    expect(bare(SINGLE).find((r) => r.label === '1회 투입')?.note).toBeUndefined();
    expect(bare(TIERED).find((r) => r.label === '차수 물타기')?.note).toBe(
      dcaPlanNote({
        entrySizeType: 'krw', entrySizeValue: 200000, tiers: 3, multiplier: 2, dropPct: 5, assetClass: 'stock',
      }),
    );
  });

  it('금액이 아닌 투입(계약 수·잔고 비율)은 원 상한과 견줄 수 없다', () => {
    for (const st of ['shares', 'percent_balance']) {
      expect(rowOf('1회 투입', { ...SINGLE, entry_size_type: st })?.note).toBeUndefined();
      expect(rowOf('차수 물타기', { ...TIERED, entry_size_type: st })?.note ?? '').not.toContain('넘습니다');
    }
  });

  it('★원 상한을 달러에 들이밀지 않는다★ 해외 정산 자산군은 침묵한다', () => {
    for (const ac of ['us_stock', 'spot', 'futures']) {
      expect(
        rowOf('1회 투입', { ...SINGLE, asset_class: ac, entry_size_type: 'usdt' })?.note,
      ).toBeUndefined();
    }
  });

  it('1회 투입금이 0 이하거나 없으면 침묵한다(=그 행도 없다)', () => {
    expect(rowOf('1회 투입', { ...SINGLE, entry_size_value: 0 })?.note).toBeUndefined();
    expect(rowOf('1회 투입', { ...SINGLE, entry_size_value: null })).toBeUndefined();
  });
});

describe('배선 — 폰 템플릿 상세가 상한을 읽어 넘긴다', () => {
  const screen = readFileSync(resolve(__dirname, '..', '../app/marketplace-detail.tsx'), 'utf-8');

  it('★새 서버 조회를 0회 더했다★ 상한은 기기에 적힌 것을 읽는다', () => {
    const at = screen.indexOf('loadSystemSettingsResult()');
    expect(at).toBeGreaterThan(0);
    // 그 effect 안에서 `api.` 를 치지 않는다(창은 그 문 하나로 끊는다).
    expect(screen.slice(at, screen.indexOf('}, []);', at))).not.toContain('api.');
  });

  it('읽기 실패를 따로 들고 넘긴다 — 기본값으로 떨어뜨리지 않는다', () => {
    expect(screen).toContain('setPerStockCapFailed(r.readFailed);');
    expect(screen).toContain('const rowsCap = { perStockCap, capReadFailed: perStockCapFailed };');
  });

  it('★두 표가 그 상한을 쓴다★ — 상세 표와 복제 직후 표', () => {
    expect(screen).toContain('strategyRows(stratPayload, rowsCap)');
    expect(screen).toContain('strategyRows(clonedPayload, rowsCap)');
    // 상한을 안 넘기는 `strategyRows(` 호출이 이 화면에 남아 있지 않다.
    expect(screen.match(/strategyRows\(/g)?.length).toBe(2);
  });

  it('★행 값·note 를 그리는 자리가 있다★ 판정만 있고 안 그리면 0픽셀이다', () => {
    expect(screen.match(/\{r\.note \? <Text/g)?.length).toBe(2);
  });

  it('★실자금 주문 경로를 건드리지 않았다★ 새 판정에 호출이 0건이다', () => {
    const lib = readFileSync(resolve(__dirname, 'dcaPlan.ts'), 'utf-8');
    for (const bad of ['fetch(', '_LIVE_ORDER_ENABLED']) expect(lib).not.toContain(bad);
    // ★`src/lib` 규약 — import 0개의 순수 모듈★ (주석의 낱말은 세지 않는다)
    const code = lib.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    expect(code).not.toMatch(/^\s*import\s/m);
    expect(code).not.toMatch(/api\./);
  });
});
