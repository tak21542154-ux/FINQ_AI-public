/**
 * licensePurchaseGuide — 「그래서 어디서 어떻게 사나」 (2026-09-09, 조각 ㉡-3ᵃ⁵)
 *
 * ★왜 필요했나(실측 2026-09-09 — 추측 0건, 소스로 셌다)★
 * 직전 회차(㉡-3ᵃ⁗ · `8db8759fd`)가 PC 「내 라이선스」에 **무엇을 사야 실계좌가
 * 풀리는지**를 서버 표에서 읽어 적게 했다. 그런데 거기서 끝이었다 —
 * **어디서 어떻게 사는지는 PC 어디에도 없었다.**
 *   · 폰은 `licensePriceNotice.ts:132` 에서 「이 앱 안에서는 결제가 이루어지지
 *     않습니다 / 등급 변경·결제 문의는 설정 › 고객 지원에 남겨 주세요.」를 요금표
 *     본문에 붙인다. **데스크톱 `licensePriceNotice.ts` 에는 그 문장이 없다**
 *     (grep 0건) — 같은 파일 이름인데 그 한 벌만 빠져 있었다.
 *   · 서버가 광고하는 결제 방식은 `계좌이체 후 어드민에서 수동 연장`
 *     (`payment.py:191`)인데, **누구에게 말해야 그 수기 처리가 시작되는지**는
 *     그 문장에 없다.
 *   · 결제 엔드포인트를 부르는 프론트는 여전히 0곳이다(P00 조각 1 실측 그대로).
 *
 * ★폰의 버튼을 그대로 베끼지 않는다(백로그가 못박은 조건)★
 * 폰 `app/my-license.tsx:210` 은 「등급 업그레이드」 버튼으로
 * `https://한국ai투자센터.com/` **루트**를 연다. 그 주소가 결제 안내 페이지인지
 * 먼저 셌다 — **아니었다.**
 *   · 루트(`_homepage_cafe24/index.php`)의 링크는 `trial.php`(무료체험 신청) ·
 *     `download.php`(내려받기) · `doc/consultant.php` **셋뿐**이다. 요금·결제라는
 *     말이 한 번도 안 나온다(grep). 이미 앱을 쓰고 있는 고객에게는 막다른 길이다.
 *   · 홈페이지가 **실제로 광고하는 결제 경로**는 `finqai.php` 의 요금 FAQ 가 잇는
 *     `/consult.php?cat=pricing`(요금 안내) · `?cat=billing`(결제 문의)이다.
 *     그 칩은 `consult.php:211,216` 에 실재하고, `?cat=` 프리필도 실재한다
 *     (`consult.php:364`). → **루트가 아니라 이 주소를 연다.**
 *   · 두 호스트 모두 이 페이지를 준다(2026-09-09 실측, 읽기 전용 GET):
 *     `alphakai.cafe24.com/consult.php?cat=pricing` **200** ·
 *     `xn--ai-ro2im86dohhp4oltbovl.com/…`(한국ai투자센터.com) **200**.
 *     데스크톱이 이미 쓰는 호스트(`LoginScreen.tsx:209` 이용약관·개인정보)와
 *     같은 ASCII 호스트를 쓴다 — IDN 은 Electron 바깥으로 넘길 때 변수를 늘린다.
 *
 * ★있는 통로만 가리킨다(§178)★ PC 의 왕복 게시판 이름은 폰과 **다르다.**
 * 폰은 「설정 › 고객 지원」, PC 는 상단 도구줄의 **「🛟 오류신고·건의」**
 * (`ToolTabsBar.tsx:182`)다. PC 에 「설정 › 고객 지원」이라고 적으면 없는 메뉴를
 * 찾게 만든다 — 같은 사실이라도 **기기마다 실재하는 이름**으로 적는다.
 *
 * ★값을 지어내지 않는다★ 금액·등급 이름은 이 파일이 한 글자도 만들지 않는다
 * (그건 `planCompare`·`licensePriceNotice` 몫이다). 여기서 하는 말은 전부
 * 코드로 확인된 사실뿐이다 — 앱이 결제를 받지 않는다는 것, 문의 통로가 어디인지.
 */

/** 홈페이지가 실제로 광고하는 결제·요금 문의 창구. 루트가 아니다. */
export const PURCHASE_CONSULT_URL =
  'https://alphakai.cafe24.com/consult.php?cat=pricing'

/**
 * 상태바가 이미 띄우고 있는 그 번호(`StatusBar.tsx`). 두 곳이 다르면 안 된다.
 *
 * ★옛 대표번호(1533-3151)를 치웠다(2026-10-18 · 토니 지시)★ 제품 전역의 대표번호를
 * 전부 없애면서, 백엔드 `instance_manager.SUPPORT_PHONE` 이 먼저 바뀐 그 번호로
 * 맞춘다 — 계정 잠금·라이선스 만료로 고객이 «갈 수 있는 유일한 길» 이라 번호
 * 자체를 지우지 않는다(이 파일 PURCHASE_HEADLINE·CTA 와 같은 이유).
 */
export const SUPPORT_PHONE = '010-4694-5203'

/**
 * PC 에 실재하는 왕복 게시판의 이름(상단 도구줄). 폰의 「설정 › 고객 지원」이 아니다.
 *
 * ★정의는 게시판 제 파일로 옮겼다(2026-09-20, 조각 `ᵈʳᵛ-n`)★ 오류·크래시 안내가
 * 같은 자리를 「고객 게시판」이라는 **화면에 없는 이름**으로 부르고 있었고, 그쪽이
 * 이 값을 쓰려면 라이선스 구매 안내를 import 해야 했다. 값은 한 글자도 안 바뀐다.
 */
export { SUPPORT_BOARD_NAME } from './supportBoardView'
import { SUPPORT_BOARD_NAME } from './supportBoardView'

export interface LicensePurchaseGuide {
  /** 앱이 결제를 받지 않는다는 사실 — 요금표를 못 읽어도 변하지 않는다. */
  headline: string
  /** 무엇을 하면 되는지. 한 줄씩. */
  lines: string[]
  /** 홈페이지 문의 창구. 항상 있다(주소가 상수라서). */
  cta: { label: string; url: string }
  /** 고객센터 번호 한 줄. */
  phoneText: string
}

export const PURCHASE_HEADLINE = '이 앱 안에서는 결제가 이루어지지 않습니다.'

/**
 * 「어떻게 사나」 안내 한 벌.
 *
 * @param serverNote 서버가 준 결제 방식 문장(`/api/payment/prices` 의 `note`).
 *   **이미 화면 위쪽에 그려진 문장이면 넘기지 마라** — 같은 말을 두 번 적지 않는다.
 *   서버가 안 줬으면 우리가 결제 방식을 대신 설명하지 않는다(§178).
 */
export function licensePurchaseGuide(serverNote?: string | null): LicensePurchaseGuide {
  const lines: string[] = []

  const note = typeof serverNote === 'string' ? serverNote.trim() : ''
  if (note) lines.push(note)

  lines.push(
    `등급 변경·결제 문의는 홈페이지 1:1 상담(요금 안내)으로 남기시거나, 상단 「${SUPPORT_BOARD_NAME}」에 적어 주세요.`,
  )

  return {
    headline: PURCHASE_HEADLINE,
    lines,
    cta: { label: '요금·결제 문의하기', url: PURCHASE_CONSULT_URL },
    phoneText: `고객센터 ${SUPPORT_PHONE}`,
  }
}
