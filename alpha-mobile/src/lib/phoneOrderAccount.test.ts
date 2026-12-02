import { describe, it, expect } from 'vitest';
import {
  orderAccountBlockReason,
  ORDER_ACCOUNT_CHANGE_LABEL,
  STOCK_ACCOUNT_CREATE_WHERE,
} from './phoneOrderAccount';
import { INSTANCE_ADD_WHERE } from './instanceStartGuide';
import { PICKER_NONE_SELECTABLE } from './orderAccountPicker';
import { orderBlockReason, orderTarget } from './phoneOrderTarget';
import { brokerSupport } from './brokerSupport';

describe('orderAccountBlockReason — 국내주식 폼은 국내주식 계좌로만 나간다', () => {
  it('국내주식 계좌면 막지 않는다', () => {
    expect(orderAccountBlockReason({ assetClass: 'stock', name: '키움 실계좌' })).toBeNull();
  });

  it('★고쳐진 병★ 코인 계좌가 활성인데 국내주식 종목을 내려던 것을 막는다', () => {
    const r = orderAccountBlockReason({ assetClass: 'crypto', name: '업비트' });
    expect(r).not.toBeNull();
    expect(r).toContain('업비트');
    expect(r).toContain('코인 KR');
    expect(r).toContain('국내주식 계좌를 골라 주세요');
  });

  // ── 「그래서 어디로 가라」 — 폰에 실재하는 자리만 짚는다(조각 ᵈʳᵛ-o¹ᵇ⁶) ──────────
  //
  // ★전제(2026-09-23 · `git grep` 으로 셌다 · 추측 0건)★ 폰에 「계좌 목록」 이라고
  //   그려지는 자리는 0곳이고(난 것은 전부 주석·시험·오류문구다), 하단 「계좌」 탭
  //   (`app/(tabs)/account.tsx`)에는 계좌를 만드는 길이 0건이다. 그래서 종전 꼬리말
  //   (「계좌 목록에서 …」·「계좌 탭에서 …다시 등록한 뒤」)은 둘 다 고객을 없는 자리로
  //   보냈다. 다시 새지 않게 여기서 못질한다.
  it('★고쳐진 병★ 없는 자리(「계좌 목록」·「계좌 탭」)로 보내지 않는다', () => {
    const 자리들 = [
      orderAccountBlockReason({ assetClass: 'crypto', name: '업비트' })!,
      orderAccountBlockReason({ assetClass: 'crypto', name: '업비트' }, 'formOnly')!,
      orderAccountBlockReason({ assetClass: 'kr_futures', name: 'KIS' })!,
      orderAccountBlockReason({ assetClass: 'stock', name: 'A', brokerType: 'yuanta' })!,
      orderAccountBlockReason({ assetClass: 'stock', name: 'A', brokerType: 'yuanta' }, 'formOnly')!,
    ];
    for (const r of 자리들) {
      expect(r).not.toContain('계좌 목록');
      expect(r).not.toContain('계좌 탭');
    }
  });

  it('주문 폼에서는 **같은 화면**의 「계좌 변경」 을 짚는다 — 이 폼을 버리게 하지 않는다', () => {
    const r = orderAccountBlockReason({ assetClass: 'crypto', name: '업비트' })!;
    expect(r).toContain(`「${ORDER_ACCOUNT_CHANGE_LABEL}」`);
    expect(r).not.toContain(INSTANCE_ADD_WHERE);
  });

  it('바꿀 계좌가 없는 회(`formOnly`)에는 «고르라» 가 아니라 «만들라» 고 한다', () => {
    const r = orderAccountBlockReason({ assetClass: 'crypto', name: '업비트' }, 'formOnly')!;
    expect(r).toContain(INSTANCE_ADD_WHERE);
    expect(r).toContain('먼저 만들어 주세요');
    // 없는 계좌를 고르라고 하면 빈 목록만 본다.
    expect(r).not.toContain(`「${ORDER_ACCOUNT_CHANGE_LABEL}」`);
  });

  it('고르개 줄(`row`)에는 «어디로 가라» 를 안 적는다 — 이미 그 목록을 보고 있다', () => {
    const r = orderAccountBlockReason({ assetClass: 'crypto', name: '업비트' }, 'row')!;
    expect(r).toContain('코인 KR');
    expect(r).not.toContain(`「${ORDER_ACCOUNT_CHANGE_LABEL}」`);
    expect(r).not.toContain(INSTANCE_ADD_WHERE);
    // 사유는 그대로 남는다 — 왜 못 고르는지는 줄마다 말해야 한다.
    expect(r).toContain('국내주식 주문 폼');
  });

  it('증권사가 안 붙는 계좌도 자리마다 다른 곳을 짚는다 — 셋 다 문장이 다르다', () => {
    const a = { assetClass: 'stock', name: 'A', brokerType: 'yuanta' } as const;
    const form = orderAccountBlockReason(a)!;
    const only = orderAccountBlockReason(a, 'formOnly')!;
    const row = orderAccountBlockReason(a, 'row')!;
    expect(form).toContain(`「${ORDER_ACCOUNT_CHANGE_LABEL}」`);
    expect(only).toContain('다시 등록해 주세요');
    // 줄에는 길안내가 안 붙는다 — 사유로 끝난다(사유 안의 «—» 는 brokerSupport 것이다).
    expect(row.endsWith('그래서 이 계좌로는 주문을 낼 수 없습니다.')).toBe(true);
    expect(new Set([form, only, row]).size).toBe(3);
    // 사유(brokerSupport 한 벌)는 셋 다 그대로 적는다.
    for (const r of [form, only, row]) expect(r).toContain(brokerSupport('yuanta').text!);
  });

  it('글로벌 현물·선물 계좌도 같은 이유로 막는다', () => {
    for (const ac of ['spot', 'futures'] as const) {
      expect(orderAccountBlockReason({ assetClass: ac, name: 'x' })).not.toBeNull();
    }
  });

  it('해외주식 계좌도 막는다 — 국내 종목코드를 보내는 자리가 아니다', () => {
    const r = orderAccountBlockReason({ assetClass: 'us_stock', name: 'KIS 해외' });
    expect(r).toContain('해외주식');
  });

  it('국내 선물·옵션은 «주문이 전송되지 않는다» 는 사실까지 말한다', () => {
    for (const ac of ['kr_futures', 'kr_options'] as const) {
      const r = orderAccountBlockReason({ assetClass: ac, name: 'KIS 선물옵션' });
      expect(r).toContain('전송되지 않습니다');
    }
    expect(orderAccountBlockReason({ assetClass: 'kr_futures' })).toContain('국내 선물');
    expect(orderAccountBlockReason({ assetClass: 'kr_options' })).toContain('국내 옵션');
  });

  it('★모르면 막지 않는다(§178)★ 자산군이 비어 있으면 백엔드가 국내주식으로 취급한다', () => {
    expect(orderAccountBlockReason({ assetClass: null, name: '이름' })).toBeNull();
    expect(orderAccountBlockReason({ assetClass: '  ', name: '이름' })).toBeNull();
    expect(orderAccountBlockReason({ name: '이름' })).toBeNull();
  });

  it('계좌가 아예 없으면 여기서는 말하지 않는다 — `hasInstance` 가 따로 말한다', () => {
    expect(orderAccountBlockReason(null)).toBeNull();
    expect(orderAccountBlockReason(undefined)).toBeNull();
  });

  it('표에 없는 자산군은 이름을 지어내지 않고 내부 코드를 그대로 적는다', () => {
    const r = orderAccountBlockReason({ assetClass: 'bond_kr', name: 'x' });
    expect(r).toContain('bond_kr');
  });

  it('계좌 이름이 없으면 이름 없이 적는다 — 빈 따옴표를 남기지 않는다', () => {
    const r = orderAccountBlockReason({ assetClass: 'crypto' }) ?? '';
    expect(r.startsWith('지금 고른 계좌는')).toBe(true);
    expect(r).not.toContain('「」');
  });

  it('대문자로 와도 같은 판정이다', () => {
    expect(orderAccountBlockReason({ assetClass: 'STOCK' })).toBeNull();
    expect(orderAccountBlockReason({ assetClass: 'CRYPTO' })).not.toBeNull();
  });
});

describe('orderBlockReason — 계좌 사유가 종목 사유보다 먼저다', () => {
  const target = orderTarget({ code: '005930', name: '삼성전자', assetClass: 'stock', price: 71900 });

  it('국내주식 계좌 + 정상 입력이면 종전대로 통과한다', () => {
    expect(
      orderBlockReason({
        target, qty: '1', price: '71900', isMarket: false, hasInstance: true,
        account: { assetClass: 'stock', name: '키움' },
      }),
    ).toBeNull();
  });

  it('★고쳐진 병★ 코인 계좌면 수량·가격이 멀쩡해도 누르지 못한다', () => {
    const r = orderBlockReason({
      target, qty: '1', price: '71900', isMarket: false, hasInstance: true,
      account: { assetClass: 'futures', name: '바이낸스' },
    });
    expect(r).toContain('바이낸스');
  });

  it('계좌가 못 받는데 종목이 안 골라졌으면 — 계좌를 먼저 말한다', () => {
    const none = orderTarget({ code: '', name: '', assetClass: 'stock', price: 0 });
    const r = orderBlockReason({
      target: none, qty: '1', price: '1', isMarket: true, hasInstance: true,
      account: { assetClass: 'crypto', name: '업비트' },
    });
    expect(r).toContain('업비트');
  });

  // ★계좌가 0개인 회에는 이 문장이 «자리를 짚는 유일한 줄» 이다(조각 ᵈʳᵛ-o¹ᵇ¹⁵ᵃ¹)★
  //   그 회에는 계좌 줄도, 「계좌 변경」도, 고르개도 안 서므로 여기서 자리를 안 적으면
  //   고객은 어디로 갈지 스스로 찾아야 한다.
  it('계좌가 아예 없으면 «어디서 만드는지» 를 짚는다', () => {
    const r = orderBlockReason({
      target, qty: '1', price: '71900', isMarket: false, hasInstance: false,
      account: { assetClass: 'crypto', name: '업비트' },
    });
    expect(r).toBe(`주문을 낼 계좌가 없습니다 — ${STOCK_ACCOUNT_CREATE_WHERE}`);
    // 실재하는 자리다 — 「시스템」 탭 › 「새 인스턴스」 한 벌을 그대로 짚는다.
    expect(r).toContain(INSTANCE_ADD_WHERE);
    // 「계좌 탭」 은 계좌를 만드는 자리가 0곳이라 짚지 않는다(`ᵈʳᵛ-o¹ᵇ⁵` 의 실측).
    expect(r).not.toContain('계좌 탭');
  });

  it('고르개의 「하나도 못 고른다」 안내와 **같은 자리**를 짚는다 — 사본을 두지 않는다', () => {
    expect(PICKER_NONE_SELECTABLE).toContain(STOCK_ACCOUNT_CREATE_WHERE);
  });

  it('`account` 를 안 넘기면 종전 동작 그대로다(하위호환)', () => {
    expect(
      orderBlockReason({ target, qty: '1', price: '71900', isMarket: false, hasInstance: true }),
    ).toBeNull();
  });

  it('계좌가 멀쩡하면 수량·가격 검사는 종전 순서대로 걸린다', () => {
    const acct = { assetClass: 'stock', name: '키움' };
    expect(
      orderBlockReason({ target, qty: '0', price: '71900', isMarket: false, hasInstance: true, account: acct }),
    ).toBe('수량을 1 이상으로 입력해 주세요.');
    expect(
      orderBlockReason({ target, qty: '1', price: '', isMarket: false, hasInstance: true, account: acct }),
    ).toContain('지정가 주문은 가격이 있어야 합니다');
  });
});

// ── 붙을 어댑터가 없는 증권사로 만들어진 «국내주식» 계좌 ────────────────────
//    (2026-09-19 · BACKLOG ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵇ¹ᵃ²ᵅ¹ 을 재다 옆에서 세었다)
describe('orderAccountBlockReason — 그 증권사로 주문이 나가는가', () => {
  it('유안타·KB 국내주식 계좌는 자산군이 맞아도 막는다 — 여태 그냥 지나갔다', () => {
    for (const bt of ['yuanta', 'kb']) {
      const r = orderAccountBlockReason({ assetClass: 'stock', name: '내 계좌', brokerType: bt });
      expect(r, bt).not.toBeNull();
      expect(r!, bt).toContain('지금 고른 계좌 「내 계좌」');
      expect(r!, bt).toContain('아직 연동되지 않았습니다');
      expect(r!, bt).toContain('이 계좌로는 주문을 낼 수 없습니다');
    }
  });

  it('삼성·미래에셋·대신·NH 도 막는다 — 두면 주문이 «키움 계좌로» 나갈 수 있다', () => {
    for (const bt of ['samsung', 'mirae', 'daishin', 'nh']) {
      const r = orderAccountBlockReason({ assetClass: 'stock', name: 'A', brokerType: bt });
      expect(r, bt).not.toBeNull();
      expect(r!, bt).toContain('키움 계좌로 나갈 수 있습니다');
    }
  });

  it('NXT 는 「증권사는 …」 으로 받지 않는다 — 「증권사는 증권사가 아니라」가 된다', () => {
    const r = orderAccountBlockReason({ assetClass: 'stock', name: 'A', brokerType: 'nxt' })!;
    expect(r).toContain('증권사가 아니라 대체거래소(ATS)입니다');
    expect(r).not.toContain('이 계좌의 증권사는 증권사가 아니라');
  });

  it('사유를 새로 짓지 않는다 — 계좌 탭 ⛔ 와 같은 한 벌(brokerSupport)을 쓴다', () => {
    const r = orderAccountBlockReason({ assetClass: 'stock', name: 'A', brokerType: 'yuanta' })!;
    expect(r).toContain(brokerSupport('yuanta').text!);
  });

  it('붙는 증권사는 종전대로 통과한다', () => {
    for (const bt of ['kiwoom', 'kis', 'ls', 'toss']) {
      expect(orderAccountBlockReason({ assetClass: 'stock', name: 'A', brokerType: bt }), bt).toBeNull();
    }
  });

  it('모르는 증권사·`brokerType` 없음은 막지 않는다 — 근거 없이 거절하지 않는다(§178)', () => {
    expect(orderAccountBlockReason({ assetClass: 'stock', name: 'A' })).toBeNull();
    expect(orderAccountBlockReason({ assetClass: 'stock', name: 'A', brokerType: '' })).toBeNull();
    expect(orderAccountBlockReason({ assetClass: 'stock', name: 'A', brokerType: '새증권' })).toBeNull();
  });

  it('자산군을 «먼저» 본다 — 해외주식 IBKR 은 종전 문장 그대로다', () => {
    const r = orderAccountBlockReason({ assetClass: 'us_stock', name: 'A', brokerType: 'ibkr' })!;
    expect(r).toContain('이 화면은 국내주식 주문 폼이라');
    expect(r).not.toContain('아직 연동되지 않은 해외 증권사');
  });

  it('★목록이 헛돌지 않게 못질★ brokerSupport 가 막는 국내 id 는 «전부» 이 문도 막는다', () => {
    const 막는_국내 = ['yuanta', 'kb', 'nxt', 'samsung', 'samsungpop', 'mirae', 'miraeasset',
      'daishin', 'cybos', 'nh', 'nhqv'];
    for (const bt of 막는_국내) {
      expect(brokerSupport(bt).selectable, bt).toBe(false);
      expect(orderAccountBlockReason({ assetClass: 'stock', brokerType: bt }), bt).not.toBeNull();
    }
  });
});
