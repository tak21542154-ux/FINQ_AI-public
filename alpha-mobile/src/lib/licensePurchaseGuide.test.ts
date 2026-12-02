import { describe, it, expect } from 'vitest';
import {
  licensePurchaseGuide,
  shouldShowPurchaseGuide,
  PURCHASE_CONSULT_URL,
  PURCHASE_HEADLINE,
  SUPPORT_BOARD_NAME,
} from './licensePurchaseGuide';
import { SUPPORT_PHONE } from './accountDeleteNotice';

describe('licensePurchaseGuide', () => {
  it('막다른 길(홈페이지 루트)이 아니라 요금 상담 주소를 가리킨다', () => {
    // 종전 폰 버튼은 `https://한국ai투자센터.com/` 루트를 열었고 그 페이지엔 요금·결제가
    // 없었다. 이 단언이 깨지면 그 막다른 길로 되돌아간 것이다.
    expect(PURCHASE_CONSULT_URL).toBe(
      'https://alphakai.cafe24.com/consult.php?cat=pricing',
    );
    expect(PURCHASE_CONSULT_URL).toContain('cat=pricing');
    expect(PURCHASE_CONSULT_URL.endsWith('.com/')).toBe(false);
  });

  it('결제 방식을 서버가 안 말했으면 우리가 지어내지 않는다', () => {
    const g = licensePurchaseGuide();
    expect(g.headline).toBe(PURCHASE_HEADLINE);
    expect(g.lines).toHaveLength(1);
    expect(g.lines[0]).toContain(SUPPORT_BOARD_NAME);
    // 계좌이체·카드 같은 결제 수단을 우리 입으로 말하지 않는다(§178)
    expect(g.lines.join('\n')).not.toMatch(/계좌이체|카드|가상계좌/);
  });

  it('서버가 준 결제 방식 문장은 그대로 옮긴다', () => {
    const note = '현재 수기 처리 모드: 계좌이체 후 어드민에서 수동 연장';
    const g = licensePurchaseGuide(note);
    expect(g.lines[0]).toBe(note);
    expect(g.lines).toHaveLength(2);
  });

  it('빈 문자열·공백·null 은 서버가 말하지 않은 것으로 본다', () => {
    for (const bad of ['', '   ', null, undefined]) {
      expect(licensePurchaseGuide(bad).lines).toHaveLength(1);
    }
  });

  it('있는 통로만 가리킨다 — 폰의 게시판 이름은 PC 의 것이 아니다', () => {
    expect(SUPPORT_BOARD_NAME).toBe('설정 › 고객 지원');
    expect(licensePurchaseGuide().lines.join('\n')).not.toContain('오류신고·건의');
  });

  it('고객센터 번호는 앱이 이미 쓰는 정본 하나뿐이다', () => {
    expect(licensePurchaseGuide().phoneText).toBe(`고객센터 ${SUPPORT_PHONE}`);
  });

  it('버튼 문구가 앱이 하지 않는 일을 약속하지 않는다', () => {
    const { cta } = licensePurchaseGuide();
    expect(cta.label).toBe('요금·결제 문의하기');
    expect(cta.url).toBe(PURCHASE_CONSULT_URL);
    // 「결제하기」·「구매」처럼 앱 안에서 되는 것처럼 들리는 말은 쓰지 않는다
    expect(cta.label).not.toMatch(/결제하기|구매하기|바로 결제/);
  });
});

describe('shouldShowPurchaseGuide — 라이선스 내용으로 가르지 않는다(㉡-3ᵃ⁷ · ᵈʳᵛ-h⁴ᵐ⁶¹)', () => {
  it('★핵심★ 라이선스를 «못 읽은» 회에도 창구가 선다', () => {
    // 운영 DB 가 죽은 2026-09-22~ 의 그 회다 — `GET /api/license/my` 가 실패해도
    // 결제는 수기(계좌이체 후 어드민 연장)라 이 창구가 곧 결제 수단이다.
    // 종전 규칙(`!!license`)은 바로 그때 창구를 감췄다.
    expect(shouldShowPurchaseGuide(true)).toBe(true);
  });

  it('첫 응답 전에는 그리지 않는다 — 칸이 튀어오르지 않게 하는 것뿐이다', () => {
    expect(shouldShowPurchaseGuide(false)).toBe(false);
  });

  it('등급 이름도, 라이선스 객체도 묻지 않는다', () => {
    // 종전에 창구가 감춰지던 사람들(서버 표에 없는 등급 = 「모의투자만 가능합니다」가
    // 뜨는 유일한 경우)에게도, 보이던 사람에게도 같은 값이다 — 인자가 등급이 아니다.
    expect(shouldShowPurchaseGuide.length).toBe(1);
    expect(String(shouldShowPurchaseGuide)).not.toMatch(/license_type/);
  });

  it('등급 이름을 다시 손으로 적는 것을 막는다', () => {
    // 이 규칙이 등급 이름을 보고 갈리기 시작하면 ㉡-3ᵃ⁷ 로 되돌아간 것이다.
    expect(String(shouldShowPurchaseGuide)).not.toMatch(/trial|starter|gold|platinum|diamond/);
  });
});
