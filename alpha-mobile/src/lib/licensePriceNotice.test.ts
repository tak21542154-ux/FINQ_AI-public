import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  licensePriceNotice,
  licensePriceFailText,
  licenseAlertBody,
} from './licensePriceNotice';
import { licensePurchaseGuide } from './licensePurchaseGuide';
import { SUPPORT_PHONE } from './accountDeleteNotice';

const TIERS = '체험 (1개) / 스타터 (2개)';

describe('licensePriceNotice', () => {
  it('서버가 준 등급을 표기 순서(골드→플래티넘→다이아)대로 한국어·원 표기로 옮긴다', () => {
    const n = licensePriceNotice({
      prices: { diamond: 11000000, gold: 5000000, platinum: 8000000 },
      note: '현재 수기 처리 모드 — 계좌이체 후 어드민에서 수동 연장',
    });
    expect(n?.rows.map((r) => r.grade)).toEqual(['gold', 'platinum', 'diamond']);
    expect(n?.rows.map((r) => r.label)).toEqual(['골드', '플래티넘', '다이아']);
    expect(n?.rows[0].amountText).toBe('5,000,000원');
    expect(n?.note).toBe('현재 수기 처리 모드 — 계좌이체 후 어드민에서 수동 연장');
  });

  it('서버가 안 주면 아무 말도 하지 않는다(§178)', () => {
    expect(licensePriceNotice(null)).toBeNull();
    expect(licensePriceNotice(undefined)).toBeNull();
    expect(licensePriceNotice({})).toBeNull();
    expect(licensePriceNotice({ prices: null })).toBeNull();
    expect(licensePriceNotice({ prices: {} })).toBeNull();
  });

  it('0·음수·숫자가 아닌 금액은 「0원」이라 적지 않고 버린다', () => {
    const n = licensePriceNotice({
      prices: { gold: 0, platinum: -1, diamond: 11000000, weird: 'abc' },
    });
    expect(n?.rows.map((r) => r.grade)).toEqual(['diamond']);
  });

  it('모르는 등급은 이름을 지어내지 않고 서버 문자열 그대로 뒤에 붙인다', () => {
    const n = licensePriceNotice({ prices: { gold: 5000000, ruby: 2000000 } });
    expect(n?.rows.map((r) => r.label)).toEqual(['골드', 'ruby']);
  });

  it('note 가 없으면 빈 문자열 — 우리가 결제 방식을 지어내지 않는다', () => {
    const n = licensePriceNotice({ prices: { gold: 5000000 } });
    expect(n?.note).toBe('');
  });
});

describe('licenseAlertBody', () => {
  it('요금표를 읽었으면 금액과 서버가 쓴 안내를 그대로 싣는다', () => {
    const body = licenseAlertBody({
      tiersText: TIERS,
      notice: licensePriceNotice({
        prices: { gold: 5000000 },
        note: '현재 수기 처리 모드 — 계좌이체 후 어드민에서 수동 연장',
      }),
      failText: null,
    });
    expect(body).toContain(TIERS);
    expect(body).toContain('· 골드 5,000,000원');
    expect(body).toContain('현재 수기 처리 모드 — 계좌이체 후 어드민에서 수동 연장');
  });

  it('못 읽었으면 금액을 지어내지 않고 사유만 적는다(§178)', () => {
    const body = licenseAlertBody({
      tiersText: TIERS,
      notice: null,
      failText: licensePriceFailText('인터넷 연결을 확인해 주세요'),
    });
    expect(body).toContain('라이선스 요금 정보를 불러오지 못했습니다 · 인터넷 연결을 확인해 주세요');
    expect(body).not.toMatch(/[0-9],[0-9]{3}원/);
    // 등급 안내는 서버와 무관한 종전 문구라 실패해도 남는다.
    expect(body).toContain(TIERS);
  });

  it('앱에서 결제하지 않는다는 사실은 성공·실패 어느 쪽에서도 빠지지 않는다', () => {
    for (const notice of [licensePriceNotice({ prices: { gold: 5000000 } }), null]) {
      const body = licenseAlertBody({ tiersText: TIERS, notice, failText: '실패' });
      expect(body).toContain('이 앱 안에서는 결제가 이루어지지 않습니다.');
      expect(body).toContain('설정 › 고객 지원');
    }
  });

  it('실패 문구가 없으면 실패했다는 말도 하지 않는다', () => {
    const body = licenseAlertBody({ tiersText: TIERS, notice: null, failText: null });
    expect(body).not.toContain('불러오지 못했습니다');
  });
});

describe('licensePriceFailText', () => {
  it('사유가 없으면 지어내지 않고 모른다고 적는다', () => {
    expect(licensePriceFailText('')).toBe(
      '라이선스 요금 정보를 불러오지 못했습니다 · 사유를 알 수 없습니다',
    );
    expect(licensePriceFailText(null)).toContain('사유를 알 수 없습니다');
    expect(licensePriceFailText(undefined)).toContain('사유를 알 수 없습니다');
  });
});

/* ──────────────────────────────────────────────────────────────────────────
 * 설정 Alert 이 「내 라이선스」와 **같은 창구**를 말하는가
 * (2026-09-24, 조각 ᵈʳᵛ-h⁴ᵐ⁶¹ ⑴)
 *
 * ★무엇이 났나 — 소스로 셌다★ 폰에서 「어떻게 사나」를 말하는 자리가 둘인데
 * `app/my-license.tsx` 는 `licensePurchaseGuide()`(홈페이지 1:1 상담 창구 +
 * 고객센터 번호)를 쓰고, `app/settings.tsx` 의 Alert 만 손으로 적은 두 줄이라
 * 「설정 › 고객 지원에 남겨 주세요」 하나뿐이었다. 결제가 수기라 고객은 사람에게
 * 닿아야 시작되는데, 설정에서 들어온 고객은 그 길을 몰랐다.
 * ────────────────────────────────────────────────────────────────────────── */
describe('licenseAlertBody — 「어떻게 사나」는 한 벌이다', () => {
  const body = () => licenseAlertBody({ tiersText: TIERS, notice: null, failText: null });

  it('「내 라이선스」 화면이 쓰는 그 한 벌을 글자까지 그대로 싣는다', () => {
    const guide = licensePurchaseGuide();
    const b = body();
    expect(b).toContain(guide.headline);
    for (const line of guide.lines) expect(b).toContain(line);
    expect(b).toContain(guide.phoneText);
  });

  it('홈페이지 요금·결제 창구를 말한다 — 게시판 하나만 가리키지 않는다', () => {
    // 종전에는 이 줄이 「설정 › 고객 지원에 남겨 주세요」 하나뿐이었다.
    expect(body()).toContain('홈페이지 1:1 상담');
  });

  it('고객센터 번호가 빠지지 않는다 — 수기 결제는 사람에게 닿아야 시작된다', () => {
    expect(body()).toContain(SUPPORT_PHONE);
  });

  it('요금표를 못 읽어도 창구·번호는 그대로 선다(§178 — 금액만 못 적는 것이다)', () => {
    const b = licenseAlertBody({
      tiersText: TIERS,
      notice: null,
      failText: licensePriceFailText('인터넷 연결을 확인해 주세요'),
    });
    expect(b).toContain('홈페이지 1:1 상담');
    expect(b).toContain(SUPPORT_PHONE);
  });

  it('서버 안내(note)를 두 번 적지 않는다 — 요금표 칸이 이미 그렸다', () => {
    const note = '현재 수기 처리 모드 — 계좌이체 후 어드민에서 수동 연장';
    const b = licenseAlertBody({
      tiersText: TIERS,
      notice: licensePriceNotice({ prices: { gold: 5000000 }, note }),
      failText: null,
    });
    expect(b.split(note).length - 1).toBe(1);
  });
});

/* 부르는 자리까지 잇는다 — 본문이 말한 창구로 갈 손잡이가 실제로 있는가.
   (`supportOpenPostWiring.test.ts` 와 같은 꼴 — 소스를 읽어 대조한다.) */
describe('설정 Alert 의 [요금·결제 문의] 손잡이', () => {
  const src = readFileSync(
    resolve(__dirname, '../../app/settings.tsx'),
    'utf-8',
  );

  it('단추가 한 벌의 주소를 연다 — 주소를 화면에 손으로 적지 않는다', () => {
    // ★경로를 문자열로 그대로 적지 않는다★ `scripts/check_tracked_imports.py` 는
    //   시험 안에 적힌 상대경로 import 구문까지 **실제 import 로 읽어** 깨진 경로로
    //   센다. 그래서 여기서는 정규식으로 «꼴» 만 본다.
    expect(src).toMatch(
      /import \{[^}]*licensePurchaseGuide[^}]*\} from '[^']*lib\/licensePurchaseGuide'/,
    );
    expect(src).toContain('licensePurchaseGuide()');
    expect(src).toContain('Linking.openURL(purchaseGuide.cta.url)');
    // 주소를 화면 코드에 박아 두면 한 벌이 갈린다.
    expect(src).not.toContain('consult.php?cat=pricing');
  });

  it('브라우저를 못 여는 기기에는 주소와 번호를 눈으로 남긴다', () => {
    expect(src).toContain('purchaseGuide.phoneText');
  });
});
