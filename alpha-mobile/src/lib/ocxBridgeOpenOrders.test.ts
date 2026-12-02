/**
 * 키움 OCX 브리지 계좌의 «어디서 보나» — 그 칸은 **답하지 못한다**
 * (2026-09-19, 조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ³ᵃ).
 *
 * ★지어낸 문제가 아니다 — 소스로 셌다★
 *   `GET /api/instances/{id}/open-orders` 는 키 검사보다 **먼저** 한 줄로 가른다
 *   (`alpha-backend/app/api/routes/instances.py`):
 *       `if ac == "stock" and connection_type == "ocx": return _empty("adapter_no_open_orders")`
 *   키움 OCX 브리지는 고객 PC 의 컨트롤이라 미체결 조회 메서드가 0개다. 그래서 그
 *   계좌의 「증권사 미체결 주문」 칸은 주문을 한 건도 못 그리고 사유 한 줄로만 답한다.
 *   그런데 주문 결과 문구 셋(`orderCheckLedgerText`·`orderNoOrderNumberText`·
 *   `orderAcceptedWhereText`)은 자산군이 `stock` 이라는 이유만으로 그 칸을 가리켰다 —
 *   접수됐는지 가장 모르는 회에 답 없는 칸으로 보내고, 거기서 아무것도 못 보면
 *   「안 나갔구나」로 읽어 한 번 더 낸다(실자금 이중주문).
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { describe, it, expect } from 'vitest';

import { openOrdersReasonNote } from './coinOpenOrders';
import {
  BRIDGE_PC_PENDING_TABLE_PANEL_TEXT,
  BRIDGE_PC_PENDING_TABLE_TEXT,
  ORDER_CHECK_LEDGER,
  bridgePanelPendingTableNote,
  bridgeOpenOrdersWhereText,
  openOrdersLookupMissing,
  orderAcceptedWhereText,
  orderCheckLedgerText,
  orderNoOrderNumberText,
  realAccountOpenOrdersWhereText,
} from './orderPlaceResult';
import { orderNetworkFailText, orderThrownFallback } from './orderResultWarning';

/** 키움 OCX 브리지 실계좌 — 이 회가 고쳐야 할 자리다. */
const BRIDGE = { assetClass: 'stock', isMock: false, connectionType: 'ocx' };
/** 같은 국내주식인데 서버가 증권사 API 로 붙은 계좌 — 한 글자도 바뀌면 안 된다. */
const OPENAPI = { assetClass: 'stock', isMock: false, connectionType: 'openapi' };

describe('openOrdersLookupMissing — 서버와 같은 조건으로 가른다', () => {
  it('국내주식 + ocx 실계좌만 참이다', () => {
    expect(openOrdersLookupMissing(BRIDGE)).toBe(true);
    expect(openOrdersLookupMissing({ ...BRIDGE, connectionType: 'OCX' })).toBe(true);
  });

  it('연결 방식을 «모르면» 종전 그대로다(§178)', () => {
    expect(openOrdersLookupMissing(OPENAPI)).toBe(false);
    expect(openOrdersLookupMissing({ assetClass: 'stock', isMock: false })).toBe(false);
    expect(openOrdersLookupMissing({ ...BRIDGE, connectionType: null })).toBe(false);
    expect(openOrdersLookupMissing(null)).toBe(false);
    expect(openOrdersLookupMissing()).toBe(false);
  });

  it('국내주식이 아닌 계좌는 이 갈래가 아니다 — 서버도 `stock` 일 때만 가른다', () => {
    for (const ac of ['crypto', 'spot', 'futures', 'us_stock', '']) {
      expect(openOrdersLookupMissing({ ...BRIDGE, assetClass: ac })).toBe(false);
    }
  });

  it('모의 계좌는 애초에 이 칸을 안 가리킨다 — 여기서도 안 본다', () => {
    expect(openOrdersLookupMissing({ ...BRIDGE, isMock: true })).toBe(false);
    expect(openOrdersLookupMissing({ ...BRIDGE, isMock: null })).toBe(false);
  });
});

describe('bridgeOpenOrdersWhereText — 새 낱말을 짓지 않는다', () => {
  const text = bridgeOpenOrdersWhereText('stock');

  it('그 칸이 스스로 쓰는 말과 같은 낱말로 사유를 적는다', () => {
    // 칸 쪽 문장: 「이 증권사 연결에는 미체결 조회가 없어 확인하지 못했습니다 — …」
    expect(openOrdersReasonNote('adapter_no_open_orders', 'stock')).toContain('미체결 조회가 없어');
    expect(text).toContain('미체결 조회가 없어');
  });

  it('칸 이름을 말하되 «거기에도 없다» 고 한다 — 고객이 그 칸으로 가지 않게', () => {
    expect(text).toContain('「증권사 미체결 주문」');
    expect(text).toContain('보여 주지 못합니다');
  });

  it('실제로 확인할 수 있는 곳을 가리킨다', () => {
    expect(text).toContain('증권사 앱에서');
  });

  it('★없다고 «안 나갔다» 가 아니라는 것까지 말한다★ — 그것이 이중주문의 방아쇠다', () => {
    expect(text).toContain('안 나간 것은 아닙니다');
  });
});

describe('세 갈래가 같은 순서로 가른다 — 한 계좌가 두 말을 듣지 않게', () => {
  it('«어디서 보나»(결과 불명)', () => {
    const t = orderCheckLedgerText(BRIDGE);
    expect(t).toContain(bridgeOpenOrdersWhereText('stock'));
    // 종전 문장(칸만 가리키던 말)으로 떨어지지 않는다.
    expect(t).not.toBe(ORDER_CHECK_LEDGER);
    expect(t).not.toContain('칸에서 확인해 주세요');
  });

  it('번호를 못 받은 접수', () => {
    const t = orderNoOrderNumberText(BRIDGE);
    expect(t).toContain('주문번호를 받지 못했습니다');
    expect(t).toContain(bridgeOpenOrdersWhereText('stock'));
    expect(t).not.toContain(realAccountOpenOrdersWhereText('stock'));
  });

  it('번호를 받은 접수', () => {
    expect(orderAcceptedWhereText(BRIDGE)).toBe(bridgeOpenOrdersWhereText('stock'));
  });

  it('예외로 끝난 회·답을 못 받은 회도 같이 갈린다(같은 한 벌을 쓴다)', () => {
    expect(orderThrownFallback(BRIDGE)).toContain(bridgeOpenOrdersWhereText('stock'));
    expect(orderNetworkFailText(BRIDGE)).toContain(bridgeOpenOrdersWhereText('stock'));
  });
});

describe('★다른 계좌는 0글자도 안 바뀐다★', () => {
  it('같은 국내주식이라도 openapi 연결은 종전처럼 그 칸을 가리킨다', () => {
    expect(orderCheckLedgerText(OPENAPI)).toBe(
      orderCheckLedgerText({ assetClass: 'stock', isMock: false }),
    );
    expect(orderAcceptedWhereText(OPENAPI)).toBe(realAccountOpenOrdersWhereText('stock'));
    expect(orderNoOrderNumberText(OPENAPI)).toContain(realAccountOpenOrdersWhereText('stock'));
  });

  it('코인·해외주식 실계좌는 연결 방식을 넘겨도 종전 그대로다', () => {
    for (const ac of ['crypto', 'us_stock', 'futures']) {
      expect(orderCheckLedgerText({ assetClass: ac, isMock: false, connectionType: 'ocx' })).toBe(
        orderCheckLedgerText({ assetClass: ac, isMock: false }),
      );
    }
  });

  it('모의 계좌는 종전 그대로다', () => {
    expect(orderCheckLedgerText({ ...BRIDGE, isMock: true })).toBe(
      orderCheckLedgerText({ assetClass: 'stock', isMock: true }),
    );
  });
});

/* ── 소스 대조 ───────────────────────────────────────────────────────────────
 * 문구·가름은 위에서 순수 함수로 잰다. 여기서 재는 것은 **값이 실제로 화면까지
 * 흘러오는가** 하나다 — 그 배선이 없으면 위 시험이 전부 통과해도 고객 화면은
 * 한 글자도 안 바뀐다(`orderLedgerAccountSource.test.ts` 와 같은 모양).
 */
const SRC = join(__dirname, '..', '..');

function codeOf(...parts: string[]): string {
  return readFileSync(join(SRC, ...parts), 'utf-8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '');
}

describe('★제품 안의 표를 가리킨다 — 밖으로만 보내지 않는다★ (조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ³ᵃ¹ᵇ)', () => {
  const text = bridgeOpenOrdersWhereText('stock');

  it('세 갈래 전부가 그 한 절을 달고 나간다 — 한 계좌가 두 말을 듣지 않게', () => {
    expect(text).toContain(BRIDGE_PC_PENDING_TABLE_TEXT);
    expect(orderCheckLedgerText(BRIDGE)).toContain(BRIDGE_PC_PENDING_TABLE_TEXT);
    expect(orderNoOrderNumberText(BRIDGE)).toContain(BRIDGE_PC_PENDING_TABLE_TEXT);
    expect(orderAcceptedWhereText(BRIDGE)).toContain(BRIDGE_PC_PENDING_TABLE_TEXT);
    expect(orderThrownFallback(BRIDGE)).toContain(BRIDGE_PC_PENDING_TABLE_TEXT);
    expect(orderNetworkFailText(BRIDGE)).toContain(BRIDGE_PC_PENDING_TABLE_TEXT);
  });

  it('두 표를 **둘 다** 적는다 — 시장가는 「미체결」 에 안 선다', () => {
    expect(BRIDGE_PC_PENDING_TABLE_TEXT).toContain('「미체결」 표');
    expect(BRIDGE_PC_PENDING_TABLE_TEXT).toContain('「체결」 표');
  });

  it('★단정하지 않는다(§178)★ — PC 앱이 «지금» 떠 있는지는 폰이 모르는 값이다', () => {
    expect(BRIDGE_PC_PENDING_TABLE_TEXT).toContain('닫아 두었다면 켠 뒤에 보입니다');
    // 「PC 앱에서 확인해 주세요」 처럼 **거기로 가라**고 시키지 않는다.
    expect(BRIDGE_PC_PENDING_TABLE_TEXT).not.toContain('PC 앱에서 확인');
  });

  it('제품 밖 안내는 그대로 남는다 — PC 가 꺼져 있어도 갈 수 있는 곳은 그쪽뿐이다', () => {
    expect(text).toContain('증권사 앱에서');
    expect(text).toContain('안 나간 것은 아닙니다');
  });

  it('다른 계좌에는 한 글자도 안 붙는다', () => {
    expect(orderCheckLedgerText(OPENAPI)).not.toContain(BRIDGE_PC_PENDING_TABLE_TEXT);
    expect(orderAcceptedWhereText(OPENAPI)).not.toContain(BRIDGE_PC_PENDING_TABLE_TEXT);
    expect(realAccountOpenOrdersWhereText('stock')).not.toContain(BRIDGE_PC_PENDING_TABLE_TEXT);
    expect(orderCheckLedgerText({ ...BRIDGE, isMock: true })).not.toContain(
      BRIDGE_PC_PENDING_TABLE_TEXT,
    );
  });
});

describe('연결 방식이 서버 → 폰 화면까지 흘러온다 (소스 대조)', () => {
  it('`InstanceDto` 가 `connection_type` 을 받는다', () => {
    expect(codeOf('src', 'api', 'client.ts')).toMatch(/connection_type\?:\s*string\s*\|\s*null/);
  });

  it('주문 화면이 접수·예외·「미체결 주문」 칸·재로그인 안내 네 갈래에 **전부** 넘긴다', () => {
    const code = codeOf('app', 'order.tsx');
    const passed = code.match(/connectionType:\s*activeInstance\?\.connection_type/g) ?? [];
    // 셋째는 2026-09-19 에 늘었다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ³ᵃ¹ᵇ³) — 알림을 «안 읽고» 탭을 직접
    // 연 고객이 보는 「증권사 미체결 주문」 칸의 사유 줄이다. 안 넘기면 그 칸만
    // 종전처럼 고객을 제품 밖으로 보낸다.
    // 넷째도 2026-09-19 에 늘었다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ¹ᵈ²ᵇ) — 세션이 만료돼 다시 로그인하고
    // 돌아온 회의 안내 줄이다(`orderReturnNotice`). 안 넘기면 그 줄만 계좌 모름
    // 갈래로 떨어져, 브리지 계좌인데 「증권사 미체결 주문」 칸을 가리키게 된다.
    // 다섯째는 2026-10-28 에 늘었다(WO-B5) — 미체결 표를 `open-orders` 로 읽다가 «못 물어본» 회의
    // 사유 문장 끝에 브리지 안내를 잇는 자리(`fetchPendingRaw`)다. 안 넘기면 표가 영웅문만 가리킨다.
    expect(passed.length, '접수 갈래 + 예외 갈래 + 미체결 칸 + 재로그인 안내 + 인스턴스 표').toBe(5);
  });

  it('★목록이 헛돌지 않는다★ — 백엔드가 지금도 그 한 줄로 가른다', () => {
    const route = readFileSync(
      join(SRC, '..', 'alpha-backend', 'app', 'api', 'routes', 'instances.py'),
      'utf-8',
    );
    expect(route).toContain('adapter_no_open_orders');
    // ★이 한 줄은 2026-09-20 `952d3c597`(조각 ᵈʳᵛ-l)이 모양을 바꿨다★ 같은 값을
    // `conn_type` 으로 한 번 뽑아 `is_paper_instance` 에 넘기려던 것이고 가르는 사실은
    // 그대로다 — 옛 모양을 그대로 찾던 이 줄만 낡아서 폰 전수가 붉었다(2026-09-20 확인).
    expect(route).toMatch(/conn_type = str\(getattr\(inst, "connection_type"/);
    expect(route).toMatch(/ac == "stock" and conn_type\.lower\(\) == "ocx"/);
  });
});

/* ── 목록이 헛돌지 않게 — PC 쪽이 바뀌면 이 문구가 옛 이름을 가리킨다 ────────── */
describe('★PC 의 두 표 이름을 폰이 베껴 적었다 — 갈라지면 막는다★', () => {
  const pcSrc = readFileSync(
    join(SRC, '..', 'alpha-desktop', 'src', 'lib', 'orderListState.ts'),
    'utf-8',
  );

  it('PC 탭 이름이 지금도 「체결」·「미체결」 이다', () => {
    expect(pcSrc).toMatch(/filled:\s*'체결'/);
    expect(pcSrc).toMatch(/pending:\s*'미체결'/);
  });

  it('PC 가 그 두 표를 실제로 브리지 장부로 채운다', () => {
    const hook = readFileSync(
      join(SRC, '..', 'alpha-desktop', 'src', 'hooks', 'useBridgePortfolio.ts'),
      'utf-8',
    );
    expect(hook).toContain('/executions');
    expect(hook).toContain("'pending'");
  });
});


/**
 * 「증권사 미체결 주문」 칸 자체 — 알림을 «안 읽고» 탭을 직접 연 고객
 * (2026-09-19, 조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ³ᵃ¹ᵇ³).
 *
 * ★앞 회차(`6c138488e`)가 고친 것은 주문 결과 알림 한 자리다★ 고객이 그 알림을
 *   닫고(또는 나중에) 「주문 → 정정/취소」 탭을 열면 이 칸은 종전 그대로 사유 한 줄
 *   뿐이었고, 그 한 줄은 고객을 **제품 밖**(영웅문)으로만 보냈다.
 */
describe('★칸의 사유 문장도 그 표를 가리킨다★ (조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ³ᵃ¹ᵇ³)', () => {
  it('키움 브리지 계좌 + `adapter_no_open_orders` 에만 한 절이 선다', () => {
    expect(bridgePanelPendingTableNote('adapter_no_open_orders', BRIDGE)).toBe(
      BRIDGE_PC_PENDING_TABLE_PANEL_TEXT,
    );
  });

  it('★주어가 다르다★ — 칸은 주문 하나가 아니라 이 계좌를 두고 말한다', () => {
    expect(BRIDGE_PC_PENDING_TABLE_PANEL_TEXT).toContain('이 계좌로 낸 주문은');
    expect(BRIDGE_PC_PENDING_TABLE_TEXT).toContain('이 주문은');
  });

  it('★사실은 한 벌이다★ — 두 판이 같은 두 표·같은 단서를 적는다', () => {
    for (const t of [BRIDGE_PC_PENDING_TABLE_TEXT, BRIDGE_PC_PENDING_TABLE_PANEL_TEXT]) {
      expect(t).toContain('「미체결」 표');
      expect(t).toContain('「체결」 표');
      expect(t).toContain('닫아 두었다면 켠 뒤에 보입니다');
      expect(t).not.toContain('PC 앱에서 확인');
    }
  });

  it('★그 사유일 때만 붙인다(§178)★ — 브리지에 닿았는지 모르는 회는 그대로다', () => {
    for (const r of [null, '', 'no_keys', 'no_adapter', 'mock_adapter', 'error: timeout']) {
      expect(bridgePanelPendingTableNote(r, BRIDGE), `사유 ${String(r)}`).toBeNull();
    }
  });

  it('다른 계좌에는 한 글자도 안 붙는다 — 알림과 **같은 가름**이다', () => {
    expect(bridgePanelPendingTableNote('adapter_no_open_orders', OPENAPI)).toBeNull();
    expect(bridgePanelPendingTableNote('adapter_no_open_orders', null)).toBeNull();
    expect(
      bridgePanelPendingTableNote('adapter_no_open_orders', { ...BRIDGE, isMock: true }),
    ).toBeNull();
    expect(
      bridgePanelPendingTableNote('adapter_no_open_orders', { ...BRIDGE, assetClass: 'crypto' }),
    ).toBeNull();
  });

  it('칸이 스스로 쓰는 사유 문장 뒤에 이어도 한 문장이 두 번 서지 않는다', () => {
    const base = openOrdersReasonNote('adapter_no_open_orders', 'stock');
    const tail = bridgePanelPendingTableNote('adapter_no_open_orders', BRIDGE)!;
    expect(base).not.toContain(tail);
    expect(`${base} ${tail}`).toContain('증권사 앱에서 보세요.');
  });

  it('주문 화면이 그 절을 **사유 줄 끝에** 잇는다 — 줄을 새로 세우지 않는다 (소스 대조)', () => {
    const code = codeOf('app', 'order.tsx');
    expect(code).toMatch(/bridgePanelPendingTableNote\(/);
    // 사유 줄 하나에 이어 붙인다(`<Text>` 를 하나 더 세우지 않는다).
    expect(code).toMatch(/bridgePcNote\s*\?\s*`\$\{oo\.note\}\s\$\{bridgePcNote\}`\s*:\s*oo\.note/);
  });
});
