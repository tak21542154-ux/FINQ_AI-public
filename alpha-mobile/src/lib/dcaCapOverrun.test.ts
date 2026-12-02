// dcaCapOverrun — 「차수 물타기 총액이 고객이 적어 둔 상한을 넘는다」 회귀
//
// ★왜 있는가★ 폰은 `dcaPlanNote` 로 **총액만** 적고, 환경설정의 「종목당 매수금액
// 제한」(`store/settings.perStockCap`)과 견주는 자리가 ★0곳★ 이었다. PC 는 목록·상세
// 두 자리에서 그것을 말한다(`alpha-desktop/src/lib/dcaPreviewText.ts` 의
// `dcaCapOverrunShort`/`dcaCapOverrunNote`). 상한은 클라이언트 쪽 설정이고
// ⟪엔진은 총액을 막지 않는다⟫ — 폰만 쓰는 고객은 자기가 적어 둔 상한이 지켜지는
// 줄 알았다. 이 시험이 그 한 줄과 **침묵 조건**을 못박는다.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect } from 'vitest';
import {
  DCA_CAP_FIX_FORM,
  DCA_CAP_FIX_REGISTERED,
  dcaCapComparable,
  dcaCapOverrunNote,
  dcaPlannedTotal,
} from './dcaPlan';

const base = {
  entrySizeType: 'krw',
  entrySizeValue: 200000,
  tiers: 3,
  multiplier: 2,
  dropPct: 5,
  assetClass: 'kr_stock',
};

describe('dcaCapOverrunNote — 판정', () => {
  it('총액이 상한을 넘으면 상한과 ⟪상한 안 회차⟫ 를 적는다', () => {
    // 20만 + 40만 + 80만 = 140만. 상한 50만 → 2차에서 이미 넘는다(1차만 상한 안).
    expect(dcaPlannedTotal({ perTierAmount: 200000, multiplier: 2, tiers: 3 })).toBe(1400000);
    const note = dcaCapOverrunNote({ ...base, perStockCap: '500000' });
    expect(note).toContain('종목당 매수금액 제한 500,000원');
    expect(note).toContain('3회차 중 1회차까지가 상한 안입니다');
    expect(note).toContain('엔진은 총액을 막지 않습니다');
  });

  it('★총액을 되풀이하지 않는다★ 바로 위 `dcaPlanNote` 줄이 이미 적는다', () => {
    const note = dcaCapOverrunNote({ ...base, perStockCap: '500000' }) as string;
    // 총액(1,400,000원)은 위 줄의 몫이다 — 같은 수를 두 줄이 적지 않는다.
    expect(note).not.toContain('1,400,000');
  });

  it('1차부터 넘으면 그렇게 적는다', () => {
    const note = dcaCapOverrunNote({ ...base, perStockCap: '100000' }) as string;
    expect(note).toContain('1회차부터 이미 상한을 넘습니다');
  });

  it('상한 안이면 `null` — 넘지 않는다', () => {
    expect(dcaCapOverrunNote({ ...base, perStockCap: '2000000' })).toBeNull();
    // 경계: 총액과 상한이 같은 회는 초과가 아니다.
    expect(dcaCapOverrunNote({ ...base, perStockCap: '1400000' })).toBeNull();
  });

  it('쉼표가 섞인 값도 읽는다', () => {
    expect(dcaCapOverrunNote({ ...base, perStockCap: '500,000' })).toContain('500,000원');
  });
});

describe('dcaCapOverrunNote — 모르면 말하지 않는다(§178)', () => {
  it('★상한을 못 읽은 회는 침묵한다★ 기본값(무제한)으로 떨어뜨리지 않는다', () => {
    expect(dcaCapOverrunNote({ ...base, perStockCap: '500000', capReadFailed: true })).toBeNull();
  });

  it('상한이 빈칸·0·숫자 아님이면 무제한 — 침묵한다', () => {
    for (const cap of ['', '0', '   ', 'abc', null, undefined]) {
      expect(dcaCapOverrunNote({ ...base, perStockCap: cap })).toBeNull();
    }
  });

  it('1차 투입금이 0 이하면 침묵한다 — 아직 셀 것이 없다', () => {
    expect(dcaCapOverrunNote({ ...base, entrySizeValue: 0, perStockCap: '500000' })).toBeNull();
  });

  it('★계약 수·잔고 비율은 금액이 아니다★ 견주지 않는다', () => {
    for (const st of ['shares', 'percent_balance']) {
      expect(dcaCapOverrunNote({ ...base, entrySizeType: st, perStockCap: '500000' })).toBeNull();
    }
  });

  it('★달러 정산 계좌에는 환율을 지어내지 않는다★ 상한은 원 금액이다', () => {
    for (const ac of ['us_stock', 'spot', 'futures']) {
      expect(dcaCapOverrunNote({ ...base, assetClass: ac, perStockCap: '500000' })).toBeNull();
      expect(dcaCapComparable('krw', ac)).toBe(false);
    }
    expect(dcaCapComparable('krw', 'kr_stock')).toBe(true);
    expect(dcaCapComparable('usdt', 'coin')).toBe(true);
  });
});

describe('dcaCapOverrunNote — 하락 트리거 0 (들어가지 않을 돈으로 경고를 만들지 않는다)', () => {
  it('하락 0 이면 1차만 센다 — 1차가 상한 안이면 침묵한다', () => {
    // 1차 20만은 상한 50만 안이다. 3차 총액 140만으로 경고하면 없는 지출이다.
    expect(dcaCapOverrunNote({ ...base, dropPct: 0, perStockCap: '500000' })).toBeNull();
  });

  it('하락 0 인데 ★1차만으로도 넘으면★ 총액까지 적는다(위에 총액 줄이 없는 회다)', () => {
    const note = dcaCapOverrunNote({ ...base, dropPct: 0, perStockCap: '100000' }) as string;
    expect(note).toContain('1차 매수 200,000원 만으로');
    expect(note).toContain('2차 이후는 실행되지 않습니다');
  });

  it('하락폭을 ★모르는 회★(구버전 서버)는 종전 판단을 바꾸지 않는다', () => {
    const note = dcaCapOverrunNote({ ...base, dropPct: undefined, perStockCap: '500000' }) as string;
    expect(note).toContain('3회차 중 1회차까지가 상한 안입니다');
  });
});

describe('배선 — 목록 카드가 이 판정을 부른다', () => {
  const screen = readFileSync(resolve(__dirname, '..', '../app/(tabs)/scheduled.tsx'), 'utf-8');

  it('카드가 `dcaCapOverrunNote` 를 부르고 상한·읽기실패를 함께 넘긴다', () => {
    const at = screen.indexOf('dcaCapOverrunNote({');
    expect(at).toBeGreaterThan(0);
    const call = screen.slice(at, at + 500);
    expect(call).toContain('perStockCap,');
    expect(call).toContain('capReadFailed: perStockCapFailed,');
    expect(call).toContain('assetClass: s.asset_class,');
    expect(call).toContain('dropPct: s.dca_drop_pct,');
  });

  it('★그 줄이 실제로 그려진다★ 판정만 부르고 안 그리면 고객 화면은 0픽셀이다', () => {
    // 되돌려 깨뜨리는 회(`{false && capNote ? …}`)를 이 시험이 잡는다 —
    // 호출과 스타일만 세면 꺼 둔 줄도 통과한다(2026-10-16 실측).
    expect(screen).toContain('{capNote ? <Text style={[styles.dcaTotalNote, dcaTotalLH]}>⚠️ {capNote}</Text> : null}');
    expect(screen).toContain('return (note || capNote) ? (');
  });

  it('★총액 줄과 같은 문(끝난 전략엔 안 적는다) 안에 있다★', () => {
    const plan = screen.indexOf('dcaPlanNote({');
    const cap = screen.indexOf('dcaCapOverrunNote({');
    expect(cap).toBeGreaterThan(plan);
    // 두 줄을 함께 감싸는 `isActive` 게이트가 앞에 있다.
    expect(screen.slice(Math.max(0, plan - 200), plan)).toContain('isActive');
  });

  it('★새 서버 조회를 0회 더했다★ 상한은 기기에 적힌 것을 읽는다', () => {
    const at = screen.indexOf('loadSystemSettingsResult()');
    expect(at).toBeGreaterThan(0);
    // 그 effect 안에서 `api.` 를 치지 않는다.
    expect(screen.slice(at, at + 600)).not.toContain('api.');
  });

  it('★실자금 주문 경로를 건드리지 않았다★ 새 lib 함수에 호출이 0건이다', () => {
    const lib = readFileSync(resolve(__dirname, 'dcaPlan.ts'), 'utf-8');
    for (const bad of ['fetch(', '_LIVE_ORDER_ENABLED']) {
      expect(lib).not.toContain(bad);
    }
    // ★`src/lib` 규약 — import 0개의 순수 모듈★ (주석의 낱말은 세지 않는다)
    const code = lib.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    expect(code).not.toMatch(/^\s*import\s/m);
    expect(code).not.toMatch(/api\./);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 등록 ⟪폼⟫ — 누르기 전에 같은 사실을 말한다 (조각 `ᵈʳᵛ-ᵈᶜᵃᶜᵃᵖᶠʳᵐ` · 2026-10-16)
//
// ★왜 더 넣는가★ 형제 조각 `ᵈʳᵛ-ᵈᶜᵃᶜᵃᵖᵖʰⁿ`(`cc8ee6fff`)이 목록 카드를 닫고 그 ㊁ 에
// 「★등록 폼은 아직 0곳이다 — 다음 회차가 집을 자리★」 를 적어 두었다. 폼은 같은
// 총액(`dcaPlanNote`)을 이미 적으면서 상한과 견주는 자리가 ★0곳★ 이라, 폰으로 거는
// 고객은 ⟪등록한 뒤 목록에서⟫ 비로소 그 사실을 읽고 취소-재등록을 왕복했다.
// ─────────────────────────────────────────────────────────────────────────────
describe('dcaCapOverrunNote — 등록 폼은 ⟪고칠 수 있는 길⟫ 이 다르다', () => {
  it('★판정은 한 글자도 갈리지 않는다★ 상한·상한 안 회차는 목록과 같다', () => {
    const list = dcaCapOverrunNote({ ...base, perStockCap: '500000' }) as string;
    const form = dcaCapOverrunNote({ ...base, perStockCap: '500000', where: 'form' }) as string;
    expect(form).toContain('종목당 매수금액 제한 500,000원');
    expect(form).toContain('3회차 중 1회차까지가 상한 안입니다');
    expect(form).toContain('엔진은 총액을 막지 않습니다');
    // 두 줄은 ⟪고칠 수 있는 길⟫ 한 토막만 다르다.
    expect(list.replace(DCA_CAP_FIX_REGISTERED, '')).toBe(form.replace(DCA_CAP_FIX_FORM, ''));
  });

  it('★폼에는 ⟪취소 후 다시 등록⟫ 이라고 적지 않는다(§178)★ 아직 등록한 것이 없다', () => {
    const form = dcaCapOverrunNote({ ...base, perStockCap: '500000', where: 'form' }) as string;
    expect(form).not.toContain('취소 후 다시 등록');
    expect(form).toContain(DCA_CAP_FIX_FORM);
  });

  it('1차만으로 넘는 회도 폼 꼴로 적는다 — 그 회는 위에 총액 줄이 없다', () => {
    const form = dcaCapOverrunNote({
      ...base, tiers: 1, multiplier: 1, dropPct: 0, perStockCap: '100000', where: 'form',
    }) as string;
    expect(form).toContain('1차 매수 200,000원 만으로');
    expect(form).toContain(DCA_CAP_FIX_FORM);
    expect(form).not.toContain('취소 후 다시 등록');
  });

  it('★침묵 갈래는 폼에서도 그대로다★ 못 읽음·무제한·상한 안', () => {
    const f = { ...base, where: 'form' as const };
    expect(dcaCapOverrunNote({ ...f, perStockCap: '500000', capReadFailed: true })).toBeNull();
    expect(dcaCapOverrunNote({ ...f, perStockCap: '' })).toBeNull();
    expect(dcaCapOverrunNote({ ...f, perStockCap: '2000000' })).toBeNull();
    // 달러 정산·계약 수는 견줄 수 없다(원 상한을 달러에 들이밀지 않는다).
    expect(dcaCapOverrunNote({ ...f, assetClass: 'us_stock', perStockCap: '500000' })).toBeNull();
    expect(dcaCapOverrunNote({ ...f, entrySizeType: 'shares', perStockCap: '500000' })).toBeNull();
  });

  it('★기본값은 목록 꼴이다★ `where` 를 안 넘긴 종전 부름이 0글자도 안 바뀐다', () => {
    const note = dcaCapOverrunNote({ ...base, perStockCap: '500000' }) as string;
    expect(note).toContain(DCA_CAP_FIX_REGISTERED);
  });
});

describe('배선 — 등록 폼이 이 판정을 부르고 ⟪그린다⟫', () => {
  const form = readFileSync(resolve(__dirname, '..', '../app/scheduled-new.tsx'), 'utf-8');

  it('폼이 `dcaCapOverrunNote` 를 `where: \'form\'` 으로 부른다', () => {
    const at = form.indexOf('dcaCapOverrunNote({');
    expect(at).toBeGreaterThan(0);
    const call = form.slice(at, at + 500);
    expect(call).toContain('perStockCap,');
    expect(call).toContain('capReadFailed: perStockCapFailed,');
    expect(call).toContain("where: 'form',");
  });

  it('★물타기를 끈 회는 1차만 센다★ 끈 채로 회차·배수를 싣지 않는다', () => {
    const at = form.indexOf('dcaCapOverrunNote({');
    const call = form.slice(at, at + 500);
    expect(call).toContain('tiers: dcaEnabled ? Number(dcaMaxTiers) : 1,');
    expect(call).toContain('dropPct: dcaEnabled ? Number(dcaDropPct) : 0,');
  });

  it('★그 줄이 실제로 그려진다★ 판정만 부르고 안 그리면 고객 화면은 0픽셀이다', () => {
    // 되돌려 깨뜨리는 회(`{false && dcaCapNote ? …}`)를 이 시험이 잡는다 —
    // 호출과 스타일만 세면 꺼 둔 줄도 통과한다(2026-10-16 실측).
    expect(form).toContain('{dcaCapNote ? <Text style={[styles.dcaTotalNote, dcaTotalLH]}>⚠️ {dcaCapNote}</Text> : null}');
  });

  it('★총액 줄 ⟪바로 아래⟫ 다★ 같은 자리에 잇달아 선다', () => {
    const total = form.indexOf('⚠️ {dcaTotalNote}');
    const cap = form.indexOf('{dcaCapNote ? <Text');
    expect(total).toBeGreaterThan(0);
    expect(cap).toBeGreaterThan(total);
    // 사이에 끼인 것은 주석뿐이다(다른 줄이 두 줄 사이로 들어오지 않는다).
    const between = form.slice(total, cap).replace(/\{\/\*[\s\S]*?\*\/\}/g, '');
    expect(between).not.toContain('<Text');
  });

  it('★새 서버 조회를 0회 더했다★ 상한은 기기에 적힌 것을 읽는다', () => {
    const at = form.indexOf('loadSystemSettingsResult()');
    expect(at).toBeGreaterThan(0);
    // ★그 effect 하나만 센다★ 뒤 effect 는 서버를 치는 자리다 — 창을 넓히면
    //   남의 호출을 제 것으로 세게 된다(2026-10-16 실측).
    const body = form.slice(at, form.indexOf('}, [focusEpoch]);', at));
    expect(body.length).toBeGreaterThan(100);
    expect(body).not.toContain('api.');
    expect(body).not.toContain('fetch(');
  });
});
