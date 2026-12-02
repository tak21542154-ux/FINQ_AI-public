// PC 창 맨 위(TitleBar)의 라이선스 배지가 무슨 말을 할지 정하는 규칙
// (2026-09-07, 조각 ㉡-3ᵇ″)
//
// ★왜 이 파일이 생겼나(실측 2026-09-07 — 추측 0건, 소스로 셌다)★
//   · 백엔드 `GET /api/account/license`(`account.py:236`)는 활성 라이선스 행이
//     없으면 `has_license:false` · `status:"no_license"` · `end_date:null` ·
//     **`days_left:null`** 을 준다(`days_left_kst(None, …)` → `None`).
//   · 그런데 `TitleBar.tsx:56` 의 조건은 `license.days_left !== undefined` 였다.
//     JSON `null` 은 `undefined` 가 **아니므로** 배지가 그려졌고, 바로 다음 줄
//     `const d = license.days_left ?? 999` 가 그 `null` 을 **999** 로 바꿨다.
//     → 라이선스가 없는 고객의 창 맨 위에 **초록 ✅ 「D-999 만료」** 가 떴다.
//     서버는 "없다"고 말했는데 화면이 "999일 남았다"고 한 것이다(§178).
//   · 같은 자리에 갈래 하나가 죽어 있었다 — `d <= 0 ? … : d === 0 ? '오늘 만료'`
//     는 `d === 0` 이 앞 갈래에 먼저 걸려 **영영 안 나온다.** 그래서 만료 당일에
//     「오늘 만료」가 아니라 「만료 +0일」이라고 적었다.
//   · 툴팁은 `라이센스 ${license.license_type}` 였다 — 등급을 못 받으면
//     「라이센스 undefined」가 그대로 떴다.
//
// ★폰은 이미 고쳐져 있었다★ `alpha-mobile/src/lib/licenseHeadNotice.ts`
//   (조각 ㉡-3ᵇ, `df7360dcb`)가 `has_license:false` 를 「활성 라이선스가
//   없습니다」로 갈라냈다. **PC 만 남아 있었다.**
//
// ★§178 — 모르면 아무 말도 하지 않는다★ 응답을 못 받았거나 `ok:false` 면
//   그리지 않는다. 남은 일수를 못 받았고 `has_license` 도 안 준 응답(옛 서버·
//   부분 응답)이면 있다고도 없다고도 하지 않는다. 남은 날짜를 우리가 계산해
//   채우지 않는다.

/** `GET /api/account/license` 응답 중 이 규칙이 쓰는 칸만. 전부 없을 수 있다. */
export interface LicenseBadgeDto {
  ok?: boolean
  /** 서버가 활성 라이선스 행을 찾았는지. `false` = 없다고 **말한** 것이다. */
  has_license?: boolean
  /** 서버가 쓴 등급 이름('🎯 무료체험' 등). 없으면 등급을 지어내지 않는다. */
  license_label?: string | null
  license_type?: string | null
  /** 서버가 KST 기준으로 센 남은 일수. `null` = 모른다(또는 라이선스가 없다). */
  days_left?: number | null
}

export type LicenseBadgeTone =
  /** 활성 라이선스가 없다고 서버가 말했다. */
  | 'none'
  /** 만료일이 지났다. */
  | 'expired'
  /** 오늘 만료 ~ D-3. */
  | 'urgent'
  /** D-4 ~ D-7. */
  | 'warn'
  /** D-8 ~ D-30. */
  | 'soon'
  /** D-31 이상. */
  | 'ok'

export interface LicenseBadge {
  tone: LicenseBadgeTone
  icon: string
  /** 배지에 적히는 말. */
  label: string
  /** 마우스를 올렸을 때 나오는 말. */
  title: string
}

/** 등급 이름을 서버가 안 주면 쓰는 말. 등급을 지어내지 않기 위한 자리다. */
const FALLBACK_PLAN_LABEL = '라이센스'

/** 서버가 준 등급 이름을 그대로 옮긴다. 없으면 지어내지 않는다. */
function planLabel(dto: LicenseBadgeDto): string {
  const label = (dto.license_label ?? '').trim()
  if (label) return label
  const type = (dto.license_type ?? '').trim()
  if (type) return type
  return FALLBACK_PLAN_LABEL
}

/**
 * 배지를 그릴지, 그린다면 무슨 말을 할지 정한다.
 *
 * 아무것도 그리지 않는 경우(전부 §178):
 *   · 응답이 없다(요청 실패·미인증 — `fetchMyLicense` 가 `null` 을 준다)
 *   · `ok` 가 `true` 가 아니다
 *   · 남은 일수가 숫자가 아니고, `has_license` 도 안 왔다(모른다)
 */
export function licenseBadge(dto: LicenseBadgeDto | null | undefined): LicenseBadge | null {
  if (!dto) return null
  if (dto.ok !== true) return null

  const raw = dto.days_left
  if (typeof raw !== 'number' || !Number.isFinite(raw)) {
    // 남은 일수를 모른다. 서버가 "없다"고 **말했을 때만** 그렇게 적는다.
    if (dto.has_license === false) {
      return {
        tone: 'none',
        icon: '⛔',
        label: '라이센스 없음',
        title:
          '활성 라이센스가 없습니다 — 지금은 라이센스 없이 적용되는 기본 한도로 동작합니다.',
      }
    }
    return null
  }

  const d = Math.trunc(raw)
  const plan = planLabel(dto)

  const tone: LicenseBadgeTone =
    d < 0 ? 'expired'
    : d <= 3 ? 'urgent'
    : d <= 7 ? 'warn'
    : d <= 30 ? 'soon'
    : 'ok'

  const icon =
    tone === 'expired' ? '🔴'
    : tone === 'urgent' ? '🚨'
    : tone === 'warn' ? '⚠️'
    : tone === 'soon' ? '🟡'
    : '✅'

  // 만료 당일(D-0)은 「오늘 만료」다 — 종전엔 이 갈래가 죽어 「만료 +0일」이었다.
  const label =
    d < 0 ? `만료 +${-d}일`
    : d === 0 ? '오늘 만료'
    : `D-${d} 만료`

  return { tone, icon, label, title: `${plan} · ${label}` }
}
