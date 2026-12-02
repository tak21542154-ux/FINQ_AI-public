// marketplaceDcaTotalRow — 「전략마켓 템플릿 상세의 ⟪차수 물타기⟫ 행이 ★받아쓰면
// 얼마가 들어가는가★ 를 말한다」 회귀 (조각 `ᵈʳᵛ-ᵈᶜᵃᶜᵃᵖᵐᵏᵗ`)
//
// ★왜 있는가 — 그 행은 ⟪회차·배수⟫ 만 말했다★ 폰 상세는 「1회 투입 200,000 원」 과
// 「최대 3차 · 하락 -5% 마다 · 2배수」 를 따로 적어 두고, 그 둘을 곱해 실제로 나가는
// 1,400,000원은 ★0곳★ 이었다. 복제를 누르기 전의 고객은 ⟪20만원짜리 전략⟫ 으로 읽고
// 받아쓴 뒤 **등록 폼에 와서야** 같은 함수(`dcaPlanNote`)가 적어 주는 총액을 읽었다.
//
// ★이 시험이 못박는 것 둘★
//  ⑴ 행 값과 note 가 ⟪같은 게이트⟫ 를 쓴다 — 하락 트리거가 비면 행 값은 「2차 이후는
//     매수되지 않습니다」 라고 적는데 `dcaPlanNote` 는 그 회에도 총액을 적는다. 그대로
//     이으면 한 행이 서로를 부정하며 ★없는 지출을 지어낸다★(§178).
//  ⑵ 문장이 등록 폼·목록 카드와 ★한 글자도 다르지 않다★.
import { describe, it, expect } from 'vitest';
import { strategyRows } from './marketplace';
import { dcaPlanNote, dcaTemplateTotalNote } from './dcaPlan';

const rowsOf = (extra: Record<string, unknown>) => strategyRows({ ...extra } as never);
const dcaRow = (extra: Record<string, unknown>) =>
  rowsOf(extra).find((r) => r.label === '차수 물타기');

const KRW3 = {
  asset_class: 'stock',
  entry_size_type: 'krw',
  entry_size_value: 200000,
  dca_max_tiers: 3,
  dca_drop_pct: 5,
  dca_multiplier: 2,
};

describe('전략마켓 상세 ⟪차수 물타기⟫ 행 — 받아쓰면 들어가는 총액', () => {
  it('회차·배수 아래에 총액 한 줄이 선다', () => {
    const row = dcaRow(KRW3);
    expect(row?.value).toBe('최대 3차 · 하락 -5% 마다 · 2배수');
    expect(row?.note).toBe(
      '3차까지 다 채우면 최대 1,400,000원이 들어갑니다 — 1차 200,000원 · 차수마다 ×2',
    );
  });

  it('★문구는 등록 폼·목록 카드와 한 벌이다★ `dcaPlanNote` 와 글자가 같다', () => {
    expect(dcaRow(KRW3)?.note).toBe(
      dcaPlanNote({
        entrySizeType: 'krw',
        entrySizeValue: 200000,
        tiers: 3,
        multiplier: 2,
        dropPct: 5,
        assetClass: 'stock',
      }),
    );
  });

  it('달러 정산 자산군은 달러로 적는다 — 원을 달러에 들이밀지 않는다', () => {
    const row = dcaRow({
      ...KRW3, asset_class: 'us_stock', entry_size_type: 'usdt', entry_size_value: 100,
    });
    expect(row?.note).toContain('$700.00');
  });
});

describe('★행 값과 같은 게이트로 침묵한다 — 한 행이 서로를 부정하지 않는다★', () => {
  it('하락 트리거 0 — 행 값이 「1차만 실행」 인 회에 총액을 적지 않는다', () => {
    const row = dcaRow({ ...KRW3, dca_drop_pct: 0 });
    expect(row?.value).toContain('1차만 실행');
    expect(row?.note).toBeUndefined();
  });

  it('★하락 트리거가 아예 없는 옛 템플릿(null)도 침묵한다★ `dcaPlanNote` 단독은 적는다', () => {
    const row = dcaRow({ ...KRW3, dca_drop_pct: null });
    expect(row?.value).toContain('2차 이후는 매수되지 않습니다');
    expect(row?.note).toBeUndefined();
    // 게이트가 없으면 어떻게 어긋나는지 — 그 함수 단독은 총액을 적는다(모르면 판단 안 함).
    expect(
      dcaPlanNote({ entrySizeType: 'krw', entrySizeValue: 200000, tiers: 3, multiplier: 2, dropPct: null }),
    ).toContain('1,400,000원');
  });

  it('칸이 통째로 빠진 옛 템플릿(undefined)도 침묵한다', () => {
    expect(dcaRow({ ...KRW3, dca_drop_pct: undefined })?.note).toBeUndefined();
  });
});

describe('★모르면 말하지 않는다(§178)★ 금액이 아닌 투입·빈 투입금', () => {
  it('계약 수·잔고 비율은 금액이 아니라 총액을 못 센다', () => {
    for (const st of ['shares', 'percent_balance']) {
      expect(dcaRow({ ...KRW3, entry_size_type: st })?.note).toBeUndefined();
    }
  });

  it('1회 투입금이 게시본에 없으면(=「1회 투입」 행도 없다) 침묵한다', () => {
    const rows = rowsOf({ ...KRW3, entry_size_value: null });
    expect(rows.find((r) => r.label === '1회 투입')).toBeUndefined();
    expect(rows.find((r) => r.label === '차수 물타기')?.note).toBeUndefined();
  });

  it('1회 투입금이 0 이하면 침묵한다', () => {
    expect(dcaRow({ ...KRW3, entry_size_value: 0 })?.note).toBeUndefined();
  });

  it('1차뿐인 템플릿은 ★행 자체가 없다★ — PC 와 같은 게이트', () => {
    expect(dcaRow({ ...KRW3, dca_max_tiers: 1 })).toBeUndefined();
  });
});

describe('dcaTemplateTotalNote — 단독 판정', () => {
  it('하락 트리거가 있으면 `dcaPlanNote` 를 그대로 돌려준다', () => {
    const input = { entrySizeType: 'krw', entrySizeValue: 100000, tiers: 2, multiplier: 2, dropPct: 3 };
    expect(dcaTemplateTotalNote(input)).toBe(dcaPlanNote(input));
  });

  it('하락 트리거가 0·빈칸·숫자 아님이면 null', () => {
    const base = { entrySizeType: 'krw', entrySizeValue: 100000, tiers: 3, multiplier: 2 };
    for (const d of [0, null, undefined, NaN, -1] as const) {
      expect(dcaTemplateTotalNote({ ...base, dropPct: d as number })).toBeNull();
    }
  });
});
