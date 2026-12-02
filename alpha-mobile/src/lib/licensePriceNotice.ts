/**
 * licensePriceNotice(폰) — 서버가 공개하는 라이선스 요금표를 화면 문구로 옮기는 규칙.
 *
 * ★왜 있나(실측 2026-09-07)★ 폰 설정 「라이센스 / 구독 등급」은 눌러도
 * **하드코딩된 안내 한 덩어리**만 띄웠다(`app/settings.tsx` `handleLicense`) —
 * 등급 이름과 인스턴스 수만 있고 **금액이 한 줄도 없었고**, 결제 방법은
 * 「어드민 또는 영업팀에 문의하세요」였다. '어드민' 은 사내 화면 이름이라
 * 고객이 갈 곳이 아니다. 즉 폰에서는 **얼마인지도, 어떻게 내는지도** 알 수 없었다.
 *
 * 그런데 백엔드는 둘 다 이미 공개하고 있다 — `GET /api/payment/prices`
 * (`payment.py:180`, 인증 불필요)가 등급별 금액과 「현재 수기 처리 모드 —
 * 계좌이체 후 어드민에서 수동 연장」이라는 **결제 방식 안내**를 함께 준다.
 * PC 는 이미 그 값을 읽는다(`alpha-desktop/src/lib/licensePriceNotice.ts`).
 * **폰만 안 읽고 있었다.** 규칙을 새로 만들지 않고 그 규칙을 그대로 옮긴다 —
 * 두 앱이 같은 서버를 쓰는데 금액 표기가 갈리면 그 자체가 사고다.
 *
 * ★§178★ 서버가 안 주면 아무 말도 하지 않는다(`null`). 금액이 양수가 아니면
 * 그 줄을 버린다 — 「0원」은 지어낸 값이다. 안내 문구는 **서버가 쓴 문장** 그대로
 * 옮기고 우리가 고쳐 쓰지 않는다.
 *
 * ★등급 어휘가 두 벌인 것을 여기서 합치지 않는다★ 요금표는
 * gold/platinum/diamond 인데 라이선스 쪽은 starter/pro/vip 다. 어느 쪽이 파는
 * 상품인지는 아직 확정되지 않았다(BACKLOG P00 ③, ★회장님 확인 필요★) —
 * 화면이 임의로 이어 붙이면 과금 사고가 된다. 그래서 **금액 줄은 서버가 준
 * 등급만** 적고, 인스턴스 수 안내는 종전 문구를 그대로 둔다.
 */

import { licensePurchaseGuide } from './licensePurchaseGuide';

export interface LicensePricesDto {
  prices?: Record<string, unknown> | null;
  note?: string | null;
}

export interface LicensePriceRow {
  grade: string;
  /** 한국어 등급명. 모르는 등급은 서버가 준 문자열 그대로(지어내지 않는다). */
  label: string;
  /** '5,000,000원' */
  amountText: string;
  amount: number;
}

export interface LicensePriceNotice {
  rows: LicensePriceRow[];
  /** 서버가 쓴 안내. 없으면 빈 문자열 — 그때는 그리지 않는다. */
  note: string;
}

/** 백엔드 `LICENSE_PRICES` 의 표기 순서. 값이 아니라 **순서만** 안다. */
const GRADE_ORDER = ['gold', 'platinum', 'diamond'];

const GRADE_LABEL: Record<string, string> = {
  gold: '골드',
  platinum: '플래티넘',
  diamond: '다이아',
};

/**
 * 등급 이름 한 벌. 요금 줄과 등급 비교표(`planCompare`)가 **같은 말**을 쓰게 한다.
 * ★모르는 등급은 지어내지 않는다★ 서버가 준 코드를 그대로 적는다.
 */
export function licenseGradeLabel(grade: string | null | undefined): string {
  const key = (grade ?? '').trim();
  if (!key) return '';
  return GRADE_LABEL[key.toLowerCase()] ?? key;
}

export function licensePriceNotice(
  dto: LicensePricesDto | null | undefined,
): LicensePriceNotice | null {
  const prices = dto?.prices;
  if (!prices || typeof prices !== 'object' || Array.isArray(prices)) return null;

  const rows: LicensePriceRow[] = [];
  for (const [grade, raw] of Object.entries(prices)) {
    const key = String(grade || '').trim();
    if (!key) continue;
    const amount = typeof raw === 'number' ? raw : Number(raw);
    // 0·음수·NaN·Infinity 는 값이 아니다 — 「0원」이라고 적지 않는다.
    if (!Number.isFinite(amount) || amount <= 0) continue;
    rows.push({
      grade: key,
      label: licenseGradeLabel(key),
      amount,
      amountText: `${Math.round(amount).toLocaleString('ko-KR')}원`,
    });
  }
  if (rows.length === 0) return null;

  rows.sort((a, b) => {
    const ia = GRADE_ORDER.indexOf(a.grade);
    const ib = GRADE_ORDER.indexOf(b.grade);
    // 아는 등급이 먼저(서버 표기 순서), 모르는 등급은 뒤에 금액 오름차순.
    if (ia !== -1 && ib !== -1) return ia - ib;
    if (ia !== -1) return -1;
    if (ib !== -1) return 1;
    return a.amount - b.amount;
  });

  const note = typeof dto?.note === 'string' ? dto.note.trim() : '';
  return { rows, note };
}

/**
 * 폰 설정의 「라이센스 / 구독 등급」에 띄울 본문.
 *
 * ★앱 안에서 결제가 일어나지 않는다는 사실을 적는다★ 실측: 폰·PC·어드민 어디에도
 * 결제 API 를 부르는 곳이 0곳이고, 운영이 광고하는 방식은 서버 `note` 그대로
 * 계좌이체 뒤 수기 연장이다. 고객이 앱 안에서 결제 수단을 찾다 헤매지 않도록
 * **여기서 결제하지 않는다**는 것을 먼저 말한다.
 *
 * ★못 읽었으면 금액을 대신 적지 않는다(§178)★ 실패했을 때는 사유만 적고,
 * 등급 안내는 그대로 남긴다(그 부분은 서버와 무관한 종전 문구다).
 *
 * ★「어디에 말하면 되나」를 손으로 적지 않는다 — 한 벌을 부른다
 *   (2026-09-24, 조각 `ᵈʳᵛ-h⁴ᵐ⁶¹` ⑴ · PC↔폰 export 대조에서 났다)★
 *
 * ★지어낸 문제가 아니다 — 소스로 셌다(추측 0건)★ 폰에서 「어떻게 사나」를 말하는
 * 자리는 **둘**인데 서로 다른 말을 했다 ::
 *   · `app/my-license.tsx:252` — `licensePurchaseGuide()` 를 부른다. 그래서
 *     **홈페이지 1:1 상담(요금 안내) 창구**와 **고객센터 번호**가 함께 선다.
 *   · `app/settings.tsx` 의 이 Alert — 여기서 손으로 적은 두 줄이라
 *     「설정 › 고객 지원에 남겨 주세요」 **하나뿐**이었다. 홈페이지 창구도,
 *     고객센터 번호도 0곳이다.
 * 결제는 지금 **수기(계좌이체 후 어드민 연장)** 라 고객이 사람에게 닿아야 시작된다
 * (`payment.py` 의 `note`). 그런데 설정에서 들어온 고객은 **게시판에 글을 남기고
 * 기다리는 길 하나**만 알게 됐다 — `licensePurchaseGuide` 머리말이 「누구에게
 * 말해야 그 수기 처리가 시작되는지」를 없던 것으로 적어 둔 바로 그 구멍이다.
 *
 * ★새 어휘를 0줄 지었다★ 문장은 `licensePurchaseGuide()` 가 이미 쓰는 그대로고
 * (헤드라인은 **한 글자도 같아** 종전 시험이 그대로 통과한다), 이 파일은 글자를
 * 하나도 만들지 않는다. 한쪽을 고치면 두 자리가 같이 움직인다.
 *
 * ★서버 `note` 를 두 번 적지 않는다★ `licensePurchaseGuide(serverNote)` 에는
 * 아무것도 넘기지 않는다 — 그 문장은 위 요금표 칸이 이미 그렸다(그 함수의
 * `@param` 이 「이미 화면 위쪽에 그려진 문장이면 넘기지 마라」고 적어 둔 그대로다).
 */
export function licenseAlertBody(args: {
  /** 등급별 인스턴스 수 등 종전부터 화면에 있던 안내(서버와 무관). */
  tiersText: string;
  notice: LicensePriceNotice | null;
  /** 요금표를 못 읽었을 때의 한 줄. 성공했으면 `null`. */
  failText: string | null;
}): string {
  const parts: string[] = [args.tiersText.trim()];

  if (args.notice) {
    const lines = args.notice.rows.map((r) => `· ${r.label} ${r.amountText}`);
    parts.push(['라이선스 요금', ...lines].join('\n'));
    if (args.notice.note) parts.push(args.notice.note);
  } else if (args.failText) {
    parts.push(args.failText);
  }

  // 앱에서 결제를 받지 않는다는 사실은 요금표를 못 읽어도 변하지 않는다.
  // ★문장·창구·번호를 여기서 짓지 않는다★ `licensePurchaseGuide` 한 벌이 정한다 —
  //   「내 라이선스」 화면(`app/my-license.tsx`)이 쓰는 그것과 **같은 값**이다
  //   (위 머리말 — 이 Alert 만 창구와 번호를 빠뜨리고 있었다).
  const guide = licensePurchaseGuide();
  parts.push([guide.headline, ...guide.lines, guide.phoneText].join('\n'));

  return parts.filter((p) => p).join('\n\n');
}

/**
 * 요금표를 못 읽었을 때 화면에 적을 한 줄.
 *
 * ★금액을 대신 적지 않는다★ 못 읽었으면 못 읽었다고만 한다. 어느 경로가
 * 실패했는지는 고객이 문의할 때 우리가 찾을 단서라서 함께 남긴다.
 *
 * `reason` 은 화면이 `apiErrorText()` 로 이미 사람 말로 바꾼 사유다 — 이 파일은
 * `API Error:` 접두사 규칙을 다시 두지 않는다(그 규칙은 한 곳에만 있어야 한다).
 */
export function licensePriceFailText(reason: string | null | undefined): string {
  const text = (reason ?? '').trim() || '사유를 알 수 없습니다';
  return `라이선스 요금 정보를 불러오지 못했습니다 · ${text}`;
}
