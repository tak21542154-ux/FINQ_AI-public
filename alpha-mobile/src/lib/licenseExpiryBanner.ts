// 폰 홈 화면에 「라이선스가 곧 끝난다」를 띄우는 규칙 (2026-09-07, 조각 ㉡-3)
//
// ★왜 이 파일이 생겼나(실측 2026-09-07 — 추측 0건, 소스로 셌다)★
//   · PC 는 **창을 열면 늘 보이는 자리**에 만료 배지가 있다
//     (`alpha-desktop/src/components/TitleBar.tsx:56` — `license.days_left`).
//   · 폰은 만료일을 말하는 곳이 `app/my-license.tsx` **한 곳뿐**이고, 거기까지
//     가려면 설정 → 「내 라이선스 현황」으로 **두 번 들어가야** 한다
//     (`my-license` 를 여는 곳은 설정과 코파일럿 두 곳뿐 — grep 확인).
//   · 홈 화면(`app/(tabs)/index.tsx`)에는 license 라는 낱말이 한 번도 안 나온다.
//   즉 **폰만 쓰는 고객은 체험이 끝나 가는 것을 앱 안에서 볼 자리가 없었다.**
//   어느 날 갑자기 등급 한도에 막히고 나서야 알게 된다.
//
// ★이 머리말은 «틀린 근거» 를 달고 있었다 — 2026-09-16 에 바로잡았다★
//   종전에는 「D-7 은 우리가 지어낸 기준이 아니다 — 서버가 이미 그 날짜에 만료
//   알림을 보낸다」고 적고, 그 증거로 **`my-license.tsx` 화면 문구를 인용**했다.
//   그런데 그 화면 문구("D-7 / D-3 / D-1 / D-0 / D+3") 자체가 사실이 아니었다.
//   서버가 실제로 보내는 시점은 **D-3 · D-1 · 만료** 셋뿐이다
//   (`alpha-backend/app/services/trial_expiry_scheduler.py` — 발송 갈래를 소스로 셌다).
//   즉 화면이 지어낸 말을 코드가 사실로 믿고 있었다.
//
// ★그래도 D-7 문턱은 그대로 둔다★ 다만 이유가 다르다. 이 배너는 **알림이 아니라
//   화면**이다 — 첫 메일(D-3)보다 며칠 먼저 앱 안에서 보이는 것이 고객에게 이롭고,
//   메일을 못 받는 고객(주소 미등록)에게는 이것이 유일한 예고다. 서버 발송일과
//   맞추려고 문턱을 D-3 으로 좁히면 그 고객에게 남는 예고가 이틀로 준다.
//   ★발송 시점을 말하는 문구는 여기 두지 않는다★ 그 한 벌은
//   `lib/licenseExpiryNotice.ts` 에 있고 백엔드 시험과 짝이다.
//
// ★§178 — 모르면 아무 말도 하지 않는다★ 서버가 남은 일수를 주지 않으면
//   (`days_left: null` — 활성 라이선스 행이 없을 때가 그렇다) 배너를 **그리지
//   않는다.** 남은 날짜를 우리가 계산해 채우지 않는다. "아직 넉넉합니다" 같은
//   안심도 하지 않는다 — 넉넉할 때는 아무것도 그리지 않는 쪽이 정직하다.

/** `GET /api/account/license` 응답 중 이 규칙이 쓰는 칸만. 전부 없을 수 있다. */
export interface LicenseExpiryDto {
  ok?: boolean;
  has_license?: boolean;
  /** 서버가 쓴 등급 이름('🎯 무료체험' 등). 없으면 등급을 지어내지 않는다. */
  license_label?: string | null;
  license_type?: string | null;
  /** ISO 문자열. 못 읽으면 날짜 줄만 빠진다(배너 자체는 남는다). */
  end_date?: string | null;
  /** 서버가 KST 기준으로 센 남은 일수. `null` = 모른다 → 그리지 않는다. */
  days_left?: number | null;
}

export type LicenseExpiryTone =
  /** 이미 지났다. */
  | 'expired'
  /** 오늘 만료 ~ D-3. */
  | 'urgent'
  /** D-4 ~ D-7. */
  | 'warn';

export interface LicenseExpiryBanner {
  tone: LicenseExpiryTone;
  /** '🎯 무료체험 만료 D-5' */
  title: string;
  /** '2026년 9월 12일까지 · 눌러서 등급 · 요금 보기' */
  sub: string;
  /** 서버가 준 값 그대로(정수). 음수 = 이미 지났다. */
  daysLeft: number;
}

/** 이 날부터 홈에 띄운다. 서버가 첫 만료 알림을 보내는 날과 같은 자다. */
export const LICENSE_EXPIRY_NOTICE_DAYS = 7;

/** 눌렀을 때 가는 곳(등급·요금·업그레이드가 모여 있는 화면). */
export const LICENSE_EXPIRY_ROUTE = '/my-license';

const LICENSE_EXPIRY_CTA = '눌러서 등급 · 요금 보기';

/** 등급 이름을 서버가 안 주면 쓰는 말. 등급을 지어내지 않기 위한 자리다. */
const FALLBACK_PLAN_LABEL = '라이선스';

const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

/**
 * 만료일을 **KST 날짜**로 적는다. 남은 일수를 서버가 KST 로 세므로
 * (`license_service.days_left_kst`), 날짜도 같은 자로 적어야 "D-1 인데 날짜는
 * 오늘" 같은 어긋남이 안 생긴다. 못 읽으면 `null` — 그 줄을 안 그린다.
 */
export function licenseEndDateText(raw: string | null | undefined): string | null {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  const ms = Date.parse(raw);
  if (!Number.isFinite(ms)) return null;
  const kst = new Date(ms + KST_OFFSET_MS);
  return `${kst.getUTCFullYear()}년 ${kst.getUTCMonth() + 1}월 ${kst.getUTCDate()}일까지`;
}

/**
 * 홈 배너를 그릴지, 그린다면 무슨 말을 할지 정한다.
 *
 * 아무것도 그리지 않는 경우(전부 §178):
 *   · 응답이 없다(요청 실패) · `ok:false` · 활성 라이선스가 없다
 *   · `days_left` 가 숫자가 아니다(모른다)
 *   · 아직 D-7 보다 멀다 — 급하지 않은 말로 홈을 채우지 않는다
 */
export function licenseExpiryBanner(
  dto: LicenseExpiryDto | null | undefined,
): LicenseExpiryBanner | null {
  if (!dto) return null;
  if (dto.ok === false) return null;
  if (dto.has_license === false) return null;

  const raw = dto.days_left;
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return null;
  const daysLeft = Math.trunc(raw);
  if (daysLeft > LICENSE_EXPIRY_NOTICE_DAYS) return null;

  const plan = (dto.license_label ?? '').trim() || FALLBACK_PLAN_LABEL;

  const tone: LicenseExpiryTone =
    daysLeft < 0 ? 'expired' : daysLeft <= 3 ? 'urgent' : 'warn';

  // 폰이 이미 쓰는 말투 그대로다(`app/my-license.tsx` 의 D-day 배지).
  const title =
    daysLeft > 0 ? `${plan} 만료 D-${daysLeft}`
    : daysLeft === 0 ? `${plan} 오늘 만료`
    : `${plan} 만료됨 (D+${-daysLeft})`;

  const dateText = licenseEndDateText(dto.end_date);
  const sub = dateText ? `${dateText} · ${LICENSE_EXPIRY_CTA}` : LICENSE_EXPIRY_CTA;

  return { tone, title, sub, daysLeft };
}
