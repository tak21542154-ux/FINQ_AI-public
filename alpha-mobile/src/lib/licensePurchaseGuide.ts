/**
 * licensePurchaseGuide — 폰의 「그래서 어디서 어떻게 사나」 (2026-09-09, 조각 ㉡-3ᵃ⁶)
 *
 * ★왜 필요했나(실측 — 추측 0건, 소스로 셌다)★
 * 「내 라이선스」의 업그레이드 버튼(`app/my-license.tsx:210`)이 여는 곳은
 * `https://한국ai투자센터.com/` **루트**였다. 그 페이지에 요금·결제가 있는지 셌더니
 * **없었다.**
 *   · 루트(`_homepage_cafe24/index.php`)의 링크는 `trial.php`(무료체험 신청) ·
 *     `download.php`(내려받기) · `doc/consultant.php` 셋뿐이고, 「요금」·「결제」라는
 *     말이 한 번도 안 나온다. 이미 앱을 쓰고 있는 고객에게는 **막다른 길**이었다 —
 *     무료체험을 다시 신청하거나 앱을 다시 받으라는 페이지다.
 *   · 홈페이지가 **실제로 광고하는** 결제·요금 문의 경로는 `finqai.php` 의 요금 FAQ 가
 *     잇는 `/consult.php?cat=pricing`(요금 안내)이다. 그 칩(`consult.php:211`)과
 *     `?cat=` 프리필(`consult.php:371`)이 실재한다.
 *   · 운영 실측(읽기 전용 GET, 2026-09-09):
 *     `alphakai.cafe24.com/consult.php?cat=pricing` **200**.
 *
 * ★PC 가 먼저 이 길로 갔다★ 직전 회차(`13f507249`)가 데스크톱
 * `src/lib/licensePurchaseGuide.ts` 에 같은 주소를 심었다. 두 기기가 **같은 곳**을
 * 가리켜야 한다 — 문의가 어디로 가는지가 기기마다 다르면 수기 처리가 엇갈린다.
 *
 * ★있는 통로만 가리킨다(§178)★ 폰의 왕복 게시판은 「설정 › 고객 지원」
 * (`app/support.tsx`, 실재)이다. PC 의 「🛟 오류신고·건의」가 아니다 —
 * 같은 사실이라도 **기기마다 실재하는 이름**으로 적는다.
 *
 * ★값을 지어내지 않는다★ 금액·등급 이름은 이 파일이 한 글자도 만들지 않는다
 * (그건 `planCompare`·`licensePriceNotice` 몫이다). 결제 방식도 우리가 말하지 않는다 —
 * 서버 note(`/api/payment/prices`)가 있을 때만 그대로 옮긴다.
 */

import { SUPPORT_PHONE } from './accountDeleteNotice';

/** 홈페이지가 실제로 광고하는 결제·요금 문의 창구. 루트가 아니다. */
export const PURCHASE_CONSULT_URL =
  'https://alphakai.cafe24.com/consult.php?cat=pricing';

/** 폰에 실재하는 왕복 게시판의 이름(`app/support.tsx`). PC 의 이름과 다르다. */
export const SUPPORT_BOARD_NAME = '설정 › 고객 지원';

/** 앱이 결제를 받지 않는다는 사실 — 요금표를 못 읽어도 변하지 않는다. */
export const PURCHASE_HEADLINE = '이 앱 안에서는 결제가 이루어지지 않습니다.';

export interface LicensePurchaseGuide {
  headline: string;
  /** 무엇을 하면 되는지. 한 줄씩. */
  lines: string[];
  /** 홈페이지 문의 창구. 항상 있다(주소가 상수라서). */
  cta: { label: string; url: string };
  /** 고객센터 번호 한 줄. */
  phoneText: string;
}

/**
 * 「어떻게 사나」 안내 한 벌.
 *
 * @param serverNote 서버가 준 결제 방식 문장(`/api/payment/prices` 의 `note`).
 *   **이미 화면 위쪽에 그려진 문장이면 넘기지 마라** — 같은 말을 두 번 적지 않는다.
 *   서버가 안 줬으면 우리가 결제 방식을 대신 설명하지 않는다(§178).
 */
export function licensePurchaseGuide(serverNote?: string | null): LicensePurchaseGuide {
  const lines: string[] = [];

  const note = typeof serverNote === 'string' ? serverNote.trim() : '';
  if (note) lines.push(note);

  lines.push(
    `등급 변경·결제 문의는 홈페이지 1:1 상담(요금 안내)으로 남기시거나, ${SUPPORT_BOARD_NAME}에 적어 주세요.`,
  );

  return {
    headline: PURCHASE_HEADLINE,
    lines,
    cta: { label: '요금·결제 문의하기', url: PURCHASE_CONSULT_URL },
    phoneText: `고객센터 ${SUPPORT_PHONE}`,
  };
}

/**
 * 이 안내를 그릴지 말지 (2026-09-09, 조각 ㉡-3ᵃ⁷).
 *
 * ★왜 필요했나(실측 — 추측 0건, 소스로 셌다)★ 폰의 이 안내는
 * `app/my-license.tsx:214` 에서 **손으로 적은 등급 이름**으로 갈렸다 —
 * `license_type === 'trial' || license_type === 'starter'`.
 *   · 서버가 **파는** 등급은 골드·플래티넘·다이아다(`/api/payment/plans`).
 *     「스타터」는 결제하면 발급되는 라이선스 종류의 이름이라 어휘가 두 벌이고
 *     (BACKLOG P00 ③), 조건절이 그중 한 벌만 알고 있었다.
 *   · 가장 나쁜 자리 — `instance_manager.LICENSE_TIERS` 에 `mock_only: True` 인
 *     등급은 **0개**다(grep). 즉 「모의투자만 가능합니다」 경고가 뜨는 유일한 경우는
 *     `is_mock_only()` 의 **기본값 True** 가 먹히는 때, 곧 표에 없는 등급 이름일
 *     때다. 그때 `license_type` 은 당연히 `trial`·`starter` 가 아니므로
 *     **버튼이 아예 안 그려졌다** — 「실계좌를 쓰려면 …를 사세요」라는 줄만 보이고
 *     살 길은 없는 화면이 된다. 사야 할 사람에게만 창구가 안 보였다.
 *   · 결제는 지금 **수기(계좌이체 후 어드민 연장)** 다 — 등급을 올리는 사람만이
 *     아니라 **갱신하는 모든 고객**이 이 창구를 지난다. 상위 등급 고객에게서
 *     창구를 감추면 갱신할 곳이 화면에서 사라진다.
 *   · PC 는 이미 등급으로 가르지 않는다 — `MyLicenseModal.tsx:263` 은
 *     `loaded && license` 뿐이다. 두 기기가 같은 창구를 **같은 사람에게** 보여야
 *     수기 처리가 엇갈리지 않는다.
 *
 * ★그래서 등급을 묻지 않는다★ 라이선스를 읽었으면 보여 준다.
 *
 * ★라이선스를 «못 읽은» 회도 보여 준다 (2026-09-25, 조각 `ᵈʳᵛ-h⁴ᵐ⁶¹` PC↔폰 대조에서 났다)★
 * 종전에는 `!!license` 였다 — 「못 읽었으면 화면이 이미 로딩·빈 상태다」가 이유였다.
 * ★그것이 틀렸다는 것을 운영에서 쟀다(2026-09-25 · 추측 0건)★ 운영 DB 가
 * 2026-09-22 16:00 부터 죽어 있어(`GET /health` → `db:"error"` · Neon 쿼터 초과)
 * `GET /api/license/my` 가 실패한다. 그러면 ::
 *   · 폰 `app/my-license.tsx:120` 은 `if (!lic)` 로 **먼저 돌아가** 버려
 *     이 판정에 닿지도 않는다 — 창구가 0곳이다.
 *   · PC `MyLicenseModal` 도 `loaded && license` 로 같이 감췄다.
 * 그런데 결제는 지금 **수기(계좌이체 후 어드민 연장)** 라 **이 창구가 곧 결제 수단**
 * 이다. 서버가 아픈 회는 고객이 사람에게 닿아야 하는 바로 그 회인데, 그때 창구를
 * 감췄다. 게다가 이 안내가 쓰는 값은 **주소·번호 상수**뿐이라(`PURCHASE_CONSULT_URL`·
 * `SUPPORT_PHONE`) 라이선스를 한 글자도 안 쓴다 — 감출 이유가 애초에 없었다.
 *
 * @param loaded 첫 응답이 왔는가(성공이든 실패든). 읽는 중에는 그리지 않는다 —
 *   곧 나올 화면 위에서 칸이 튀어오르게 하지 않으려는 것뿐이고, 라이선스 내용과는
 *   무관하다.
 */
export function shouldShowPurchaseGuide(loaded: boolean): boolean {
  return loaded === true;
}
