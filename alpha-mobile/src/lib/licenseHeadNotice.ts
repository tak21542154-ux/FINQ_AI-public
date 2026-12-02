// 「내 라이선스」 등급 카드가 무슨 말을 할지 정하는 규칙 (2026-09-07, 조각 ㉡-3ᵇ)
//
// ★왜 이 파일이 생겼나(실측 2026-09-07 — 추측 0건, 소스로 셌다)★
//   `app/my-license.tsx:129` 는 `has_license:false` 일 때 이렇게 적고 있었다:
//
//       활성 라이선스 없음 — 무료체험 진행 중
//
//   뒤쪽 절반은 **서버가 한 적 없는 말**이다. 그때 서버가 주는 것은
//   (`alpha-backend/app/api/routes/account.py:236`)
//     · `has_license: false` · `status: "no_license"`
//     · `end_date: null` · `days_left: null`
//   뿐이고, **체험이 진행 중인지 아닌지는 한 글자도 말하지 않는다.**
//   체험이 이미 끝난 고객도, 체험을 받은 적이 없는 고객도 똑같이 이 응답을 받는다.
//   그런데 화면은 「진행 중」이라 말하고 만료일도 D-day 도 안 그렸다 —
//   고객은 **아직 기간이 남은 줄 알고** 기다리다가 한도에 막히고 나서야 알게 된다
//   (§178 가짜 성공).
//
// ★그러면 무엇이 참인가★ 라이선스 행이 없어도 서버는 요청을 막지 않고
//   **`trial` 등급의 한도를 그대로 먹인다** —
//   `instance_manager.get_user_license_type()` 는 활성 행이 없으면 `"trial"` 을
//   돌려주고(606행), 같은 응답의 `limits` 도 그 등급으로 계산해 내려온다.
//   즉 아래 한도 칸은 **거짓이 아니다** — 지금 실제로 적용되는 값이다.
//   거짓이었던 것은 그것을 「진행 중인 무료체험」이라고 부른 것뿐이다.
//   그래서 이 규칙은 등급 이름은 서버가 준 그대로 두고, **기간이 있는 것처럼
//   말하는 부분만** 없앤다.
//
// ★§178 — 모르면 아무 말도 하지 않는다★
//   · 서버가 `has_license` 를 아예 안 주면(옛 서버·부분 응답) 있다고도 없다고도
//     하지 않는다 — 그 줄을 안 그린다.
//   · 만료일을 못 읽으면 「—」 같은 자리표시자를 그리지 않고 줄을 뺀다.
//   · 남은 일수는 서버가 준 숫자일 때만 배지로 그린다. 우리가 세지 않는다.
//   · 등급 이름은 서버가 쓴 그대로 옮기고, 안 주면 지어내지 않는다.

/** `GET /api/account/license` 응답 중 이 규칙이 쓰는 칸만. 전부 없을 수 있다. */
export interface LicenseHeadDto {
  has_license?: boolean | null;
  /** 서버가 쓴 등급 이름('🎯 무료체험' 등). */
  license_label?: string | null;
  license_type?: string | null;
  /** ISO 문자열. 못 읽으면 만료일 줄만 빠진다. */
  end_date?: string | null;
  /**
   * ISO 문자열. 「이 등급이 언제부터인가」 — 수기 연장(계좌이체 후 어드민)이라
   * 고객이 낸 돈이 언제부터 세어지는지 묻는 자리가 여기다. 못 읽으면 줄이 빠진다.
   */
  start_date?: string | null;
  /**
   * 라이선스 키 원문. ★화면에는 가려 적는다★ (`licenseKeyMasked`) — PC 와 같은 자다.
   * 없으면 줄이 빠진다(키를 지어내지 않는다).
   */
  license_key?: string | null;
  /** 서버가 KST 기준으로 센 남은 일수. `null` = 모른다 → 배지를 안 그린다. */
  days_left?: number | null;
}

export type LicenseHeadTone =
  /** 활성 라이선스가 있다. */
  | 'active'
  /** 활성 라이선스가 없다(= 아래 한도는 라이선스 없이 적용되는 기본값). */
  | 'none'
  /** 서버가 말해 주지 않았다 — 있다고도 없다고도 하지 않는다. */
  | 'unknown';

export interface LicenseHeadNotice {
  /** 카드 맨 위 작은 글씨. */
  caption: string;
  /** 큰 글씨(등급 이름). */
  planLabel: string;
  /** 그 아래 문장들. 없을 수 있다 — 없으면 아무것도 안 그린다. */
  lines: string[];
  /** 'D-5' · '오늘 만료' · 'D+2 (만료됨)'. `null` = 그리지 않는다. */
  daysBadge: string | null;
  tone: LicenseHeadTone;
}

/** 등급 이름을 서버가 안 줄 때 쓰는 말. 등급을 지어내지 않기 위한 자리다. */
const FALLBACK_PLAN_LABEL = '라이선스';

const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

/**
 * 날짜를 **KST 로** 적는다. 남은 일수를 서버가 KST 로 세므로
 * (`license_service.days_left_kst`), 날짜도 같은 자로 적어야 "D-1 인데 날짜는
 * 오늘" 같은 어긋남이 안 생긴다. 못 읽으면 `null` — 그 줄을 안 그린다.
 * (종전 화면은 `toLocaleDateString('ko-KR')` 라 폰 시간대가 KST 가 아니면
 *  D-day 와 하루 어긋났다.)
 */
export function licenseDateTextKst(raw: string | null | undefined): string | null {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  const ms = Date.parse(raw);
  if (!Number.isFinite(ms)) return null;
  const kst = new Date(ms + KST_OFFSET_MS);
  return `${kst.getUTCFullYear()}년 ${kst.getUTCMonth() + 1}월 ${kst.getUTCDate()}일`;
}

/** 남은 일수 배지. 서버가 준 숫자일 때만 나온다. */
export function licenseDaysBadgeText(daysLeft: number | null | undefined): string | null {
  if (typeof daysLeft !== 'number' || !Number.isFinite(daysLeft)) return null;
  const d = Math.trunc(daysLeft);
  if (d > 0) return `D-${d}`;
  if (d === 0) return '오늘 만료';
  return `D+${-d} (만료됨)`;
}

/**
 * 라이선스 키를 **가려서** 적는다 — PC 「🔑 내 라이선스」와 ★같은 규칙★ 이다
 * (`alpha-desktop/src/lib/myLicenseView.ts` · `licenseKeyMasked`).
 *
 * 앞 4자 + `…` + 뒤 4자. 12자 이하는 가릴 자리가 없어 그대로 적는다(그 길이에서
 * 앞뒤 4자를 떼면 원문과 거의 같아 가린 척만 하는 꼴이 된다).
 * 고객이 고객센터에 「내 키가 이것이다」를 댈 수 있을 만큼은 보이고, 어깨 너머로
 * 통째로 읽히지는 않는 자리다. 못 읽으면 `null` — 줄을 그리지 않는다.
 */
export function licenseKeyMasked(raw: string | null | undefined): string | null {
  const s = typeof raw === 'string' ? raw.trim() : '';
  if (!s) return null;
  if (s.length <= 12) return s;
  return `${s.slice(0, 4)}…${s.slice(-4)}`;
}

/**
 * 활성 라이선스가 **없을 때** 하는 말. 여기에 '무료체험 진행 중' 은 없다 —
 * 서버가 그 말을 한 적이 없기 때문이다. 대신 지금 실제로 적용되는 것과
 * 등급을 받는 방법(폰 안에 실제로 있는 자리)만 적는다.
 */
export const NO_LICENSE_LINES: readonly string[] = [
  '활성 라이선스가 없습니다.',
  '아래 한도는 라이선스 없이 적용되는 기본 한도입니다.',
  '요금과 결제 방법은 [설정 › 라이센스 / 구독 등급] 에서 볼 수 있습니다.',
];

export function licenseHeadNotice(dto: LicenseHeadDto | null | undefined): LicenseHeadNotice {
  const d = dto ?? {};
  const planLabel =
    (d.license_label ?? '').trim() || (d.license_type ?? '').trim() || FALLBACK_PLAN_LABEL;

  if (d.has_license === true) {
    // ★서버가 말한 칸만 줄이 된다★ 못 읽은 칸은 「—」 를 그리지 않고 줄 자체가 없다.
    //   순서는 PC 와 같다 — 만료일(언제 끊기나) → 시작일(언제부터인가) → 키.
    const lines: string[] = [];
    const endText = licenseDateTextKst(d.end_date);
    if (endText) lines.push(`만료일: ${endText}`);
    const startText = licenseDateTextKst(d.start_date);
    if (startText) lines.push(`시작일: ${startText}`);
    const keyText = licenseKeyMasked(d.license_key);
    if (keyText) lines.push(`라이선스 키: ${keyText}`);
    return {
      caption: '현재 등급',
      planLabel,
      lines,
      daysBadge: licenseDaysBadgeText(d.days_left),
      tone: 'active',
    };
  }

  if (d.has_license === false) {
    return {
      caption: '지금 적용되는 등급',
      planLabel,
      lines: [...NO_LICENSE_LINES],
      // 라이선스가 없으면 만료일도 남은 일수도 없다 — 기간이 있는 것처럼 말하지 않는다.
      daysBadge: null,
      tone: 'none',
    };
  }

  // 서버가 말해 주지 않았다 — 있다고도 없다고도 하지 않는다.
  return { caption: '현재 등급', planLabel, lines: [], daysBadge: null, tone: 'unknown' };
}
