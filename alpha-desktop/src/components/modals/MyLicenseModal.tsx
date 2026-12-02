/**
 * MyLicenseModal — PC 「내 라이선스」 (2026-09-07, 조각 ㉡-3ᵇ′)
 *
 * ★왜 생겼나(실측 — 추측 0건, 소스로 셌다)★
 *   · 폰에는 `app/my-license.tsx` 가 있어 등급·만료일·한도·사용량·요금을 본다.
 *   · **PC 에는 그 화면이 없었다.** 데스크톱이 `GET /api/account/license` 에서
 *     읽던 칸은 창 맨 위 배지의 `days_left` 하나뿐이고, 서버가 같이 주는
 *     `limits`·`usage` 를 읽는 곳은 0곳이었다.
 *   · 그래서 PC 고객은 인스턴스를 몇 개까지 띄울 수 있는지, AI 를 이번 달에
 *     몇 번 썼는지를 **한도에 막히고 나서야** 알았다. 등급을 올리려 해도
 *     요금이 얼마인지 볼 자리가 PC 에는 결제창(증권사 추가) 안쪽뿐이었다.
 *
 * 무슨 말을 할지는 `lib/myLicenseView.ts` 와 `lib/licensePriceNotice.ts`(PaymentModal 과
 * 같은 규칙 한 벌)가 정한다. 이 파일은 그 결과만 그린다.
 *
 * ★§178★ 서버가 안 준 칸은 그리지 않는다. 사용량·남은 날짜를 우리가 계산해
 *   채우지 않는다. 요금을 못 읽으면 금액을 지어내지 않고 못 읽었다고만 적는다.
 *
 * ★2026-09-07(조각 ㉡-3ᵃ) — 등급 비교★ 이 화면은 **내 등급의 한도만** 말했고 요금은
 *   금액 세 줄뿐이라, 「500만원과 800만원이 무엇이 다른지」를 볼 자리가 없었다.
 *   이번 회차에 백엔드 `GET /api/payment/plans` 를 새로 내고 그 표를 여기에 붙인다.
 *   규칙은 `lib/planCompare.ts` 에 있다.
 */

import { useEffect, useState } from 'react'
import {
  fetchMyLicense, fetchLicensePrices, fetchLicensePlans, type MyLicenseInfo,
} from '../../api/backend'
import {
  myLicenseHead,
  licenseUsageRows,
  licenseAssetClassLabels,
  licenseMockAssetsNote,
  licenseMockOnlyText,
  licenseDateText,
  licenseKeyMasked,
  licenseOrderLimitRows,
  licenseDailyBuyUsedNote,
  licenseUnknownGradeNote,
  licenseUnknownTierNote,
} from '../../lib/myLicenseView'
import {
  licensePriceNotice, licensePriceFailText, type LicensePriceNotice,
} from '../../lib/licensePriceNotice'
import { myLicenseFailText, MY_LICENSE_FAIL_NO_REASON } from '../../lib/myLicenseFailText'
import { licenseMailUnreachableNote } from '../../lib/licenseMailUnreachable'
import { licenseExpiryNoticeLine } from '../../lib/licenseExpiryNoticePc'
import {
  planCompare, planCompareFailText, liveUpgradeHint, PLAN_COMPARE_SECTION_NAME, type PlansResponse,
} from '../../lib/planCompare'
import { licensePurchaseGuide } from '../../lib/licensePurchaseGuide'

/** 바깥 주소는 기본 브라우저로 연다(`LoginScreen` 과 같은 방식). */
const openExternal = (url: string) => {
  if (window.electronAPI?.openExternal) window.electronAPI.openExternal(url)
  else window.open(url, '_blank', 'noopener')
}

interface Props {
  onClose: () => void
}

export default function MyLicenseModal({ onClose }: Props) {
  const [license, setLicense] = useState<MyLicenseInfo | null>(null)
  // ★'아직 안 읽었다' 와 '읽었는데 못 받았다' 는 다른 말이다★
  const [loaded, setLoaded] = useState(false)
  // ★'못 받았다' 안에서도 갈래가 다르다★ 세션이 끝난 회에 「잠시 후 다시 열어 주세요」
  //   라고 하면 고객은 창만 여닫는다. 서버가 말한 사유가 있으면 그것을 싣는다.
  const [licenseFail, setLicenseFail] = useState<string>(MY_LICENSE_FAIL_NO_REASON)
  const [priceNotice, setPriceNotice] = useState<LicensePriceNotice | null>(null)
  const [priceFail, setPriceFail] = useState<string | null>(null)
  // 등급 비교(㉡-3ᵃ) — 못 읽으면 한도를 대신 적지 않는다.
  const [plansRaw, setPlansRaw] = useState<PlansResponse | null>(null)
  const [plansFail, setPlansFail] = useState<string | null>(null)
  // ★'아직 안 읽었다' 와 '읽었는데 못 받았다' 는 다른 말이다★ 읽는 중에 「확인하지
  //   못했습니다」라고 하면, 잠시 뒤 나올 등급 이름을 없다고 말해 버리는 셈이다.
  const [plansLoaded, setPlansLoaded] = useState(false)

  useEffect(() => {
    let alive = true
    fetchMyLicense()
      .then((r) => {
        if (!alive) return
        setLicense(r)
        setLicenseFail(MY_LICENSE_FAIL_NO_REASON)
        setLoaded(true)
      })
      .catch((e: unknown) => {
        if (!alive) return
        setLicense(null)
        setLicenseFail(myLicenseFailText(e))
        setLoaded(true)
      })
    fetchLicensePrices()
      .then((dto) => {
        if (!alive) return
        setPriceNotice(licensePriceNotice(dto))
        setPriceFail(null)
      })
      .catch((e: unknown) => {
        if (!alive) return
        setPriceNotice(null)
        setPriceFail(licensePriceFailText(e))
      })
    fetchLicensePlans()
      .then((dto) => {
        if (!alive) return
        setPlansRaw(dto)
        setPlansFail(null)
        setPlansLoaded(true)
      })
      .catch((e: unknown) => {
        if (!alive) return
        setPlansRaw(null)
        setPlansFail(planCompareFailText(e))
        setPlansLoaded(true)
      })
    return () => { alive = false }
  }, [])

  const head = myLicenseHead(license)
  const rows = licenseUsageRows(license)
  // ★주문 한도를 «막히고 나서» 알던 것을 멈춘다 (2026-10-01, 조각 `ᵈʳᵛ-ᵘⁿᵍʳᵈⁿᵒᵗᵉ¹` ㈐)★
  //   이 화면의 「한도와 사용량」은 인스턴스·AI·백테스트뿐이었다. 돈을 낸 회원이
  //   종목당 50만원에 막히는 그 수를 PC 어디에서도 미리 볼 수 없었다.
  const orderLimits = licenseOrderLimitRows(license)
  // ★그 경고가 가리킨 자리에 ⟪오늘 쓴 금액⟫ 이 0글자였다 (2026-10-09 · ᵈʳᵛ-ˡᶜᵈˡʸᵘˢᵉᵈ)★
  //   등록 전 경고(`lib/strategyOrderLimitNote`)는 「한도는 「🔑 내 라이선스」에서
  //   볼 수 있습니다.」 로 **이 창**을 가리키는데, 이 창은 한도 네 줄만 그렸다 —
  //   `used_today` grep **0건**. 그래서 「일일 매수 한도 초과」로 막힌 고객이
  //   ⟪얼마 남았는가⟫ 를 볼 자리가 0곳이었다. 수는 서버가 진작 주고 있었고
  //   그것은 **엔진이 막을 때 세는 그 수**다(`services/daily_buy_usage`).
  const dailyBuyUsedNote = licenseDailyBuyUsedNote(license)
  // ★만료 안내 메일이 «영영» 못 오는 회원에게 그 사실과 고칠 자리를 적는다
  //   (2026-10-03 · 조각 ᵈʳᵛ-ᵉˣᵖᵐᵃⁱˡᵈᵏ)★ 서버는 `expiry_mail_reachable` 를 진작부터
  //   싣고 있었는데 PC 는 grep **0건**이었다. 가입 경로 다섯이 빈 메일 칸을 `.local`
  //   자리채움으로 채우므로(`services/placeholder_email`) ★돈을 낸 회원
  //   (`@payment.alpha.local`)★ 도 갱신 안내 메일을 한 통도 못 받는다 — 그리고 그 주소를
  //   고칠 수 있는 화면은 **이 앱의 「👤 마이페이지」 하나뿐**이다(폰에는 0곳).
  const mailUnreachableNote = licenseMailUnreachableNote(license)
  // ★「만료일」 은 보여 주면서 «그 전에 누가 알려 주는가» 는 0글자였다
  //   (2026-10-03 · 조각 ᵈʳᵛ-ᵉˣᵖⁿᵒᵖᶜ · BACKLOG ᵈʳᵛ-ᵉˣᵖᵐᵃⁱˡᵈᵏ ㊁)★ 폰에는 그 한 줄이
  //   2026-09-16 부터 있었는데 PC 는 `안내가 갑니다` grep **0건**이었다. 시점 셋은
  //   발송기(`trial_expiry_scheduler`)의 갈래를 센 것이고, 채널은 ★PC 가 실제로
  //   보여 줄 수 있는 둘★ 만 적는다(푸시는 0글자 — PC 는 푸시를 받지 않는다).
  const expiryNoticeLine = licenseExpiryNoticeLine(license)
  const unknownGradeNote = licenseUnknownGradeNote(license)
  // ★돈을 낸 고객에게 «업그레이드하세요» 라고 말하지 않는다 (2026-10-01 · ᵈʳᵛ-ᵘⁿᵍʳᵈᵗⁱᵉʳ²)★
  //   아래 `isMockOnly` 줄은 여태 **왜** 막혔는지 묻지 않고 「실계좌 매매가 되는
  //   등급 — 스타터 …」 를 권했다. `"paid"`(월요금 결제·이관 유료회원)는 권한표에
  //   없어 `mock_only=true` 로 떨어진 것이라, 그 고객이 읽는 것은 ★이미 낸 돈을
  //   또 내라는 말★ 이다. 커밋 `fab6f9924` 가 거부 사유에서 없앤 바로 그 문장이다.
  const unknownTierNote = licenseUnknownTierNote(license)
  const assets = licenseAssetClassLabels(license)
  // ★가진 것을 «없다» 고 말하지 않는다★ 무료체험 등급은 실계좌 목록이 국내주식·코인 KR
  //   둘뿐이지만, 해외주식·코인 현물·코인 선물이 **모의투자에서는 열려 있다**
  //   (`LICENSE_TIERS['trial']['asset_classes_mock']` · 홈페이지가 약속한 다섯 개).
  //   폰은 2026-09-16 에 이 셋을 「모의」 꼬리표로 그렸는데 PC 만 여태 빼고 있었다.
  const mockAssetsNote = licenseMockAssetsNote(license)
  const mockOnly = licenseMockOnlyText(license)
  const startText = licenseDateText(license?.start_date)
  const endText = licenseDateText(license?.end_date)
  const keyText = licenseKeyMasked(license?.license_key)
  const daysLeft = typeof license?.days_left === 'number' ? license.days_left : null
  // ★내 등급을 모르면 아무 칸도 칠하지 않는다★ 엉뚱한 칸이 「지금 등급」이 되면
  //   고객이 이미 산 것을 또 사거나, 살 것을 안 산다.
  const plans = planCompare(plansRaw, license?.license_type)
  // ★고지는 서버가 '모의투자 전용'이라고 **말했을 때만**★ `mock_only` 가 불리언이
  //   아니면 제한이 걸렸는지 자체를 모르므로 살 것을 권하지 않는다(`licenseMockOnlyText`
  //   와 같은 규칙). 실전이 이미 되는 등급에 업그레이드를 권하지도 않는다.
  const isMockOnly = license?.limits?.mock_only === true

  const headCls =
    head?.tone === 'none' ? 'text-loss'
      : head?.tone === 'unknown' ? 'text-slate-300'
        : 'text-bright'

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} />

      <div className="relative z-10 w-[460px] max-h-[88vh] flex flex-col bg-navy-900 border border-navy-700 rounded-2xl shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-navy-700 shrink-0">
          <div>
            <h2 className="text-base font-bold text-bright">🔑 내 라이선스</h2>
            <p className="text-xxs text-slate-500 mt-0.5">등급 · 만료일 · 한도와 사용량</p>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 flex items-center justify-center rounded-full text-slate-500 hover:text-slate-200 hover:bg-navy-700 transition-colors"
            aria-label="닫기"
          >
            ✕
          </button>
        </div>

        <div className="px-6 py-5 space-y-4 overflow-y-auto">
          {/* 등급·상태 — 서버가 말한 것만 */}
          {head && (
            <div className="panel px-4 py-4">
              <p className={`text-base font-bold ${headCls}`}>{head.text}</p>
              <div className="mt-2 space-y-1 text-xs text-slate-400">
                {endText && (
                  <p>
                    만료일 <span className="text-slate-200 font-medium">{endText}</span>
                    {daysLeft !== null && (
                      <span className="text-slate-500"> · {daysLeft <= 0 ? `${-daysLeft}일 지남` : `${daysLeft}일 남음`}</span>
                    )}
                  </p>
                )}
                {startText && <p>시작일 <span className="text-slate-300">{startText}</span></p>}
                {keyText && <p>라이선스 키 <span className="text-slate-300 font-mono">{keyText}</span></p>}
              </div>
              {/* ★「만료일」 바로 아래다 — 「언제 끊기는가」를 읽은 눈이 「그 안내가 나에게
                  오는가」를 바로 이어 읽는 자리다★ 두 줄 다 이 창이 이미 쓰는 색이다
                  (시점은 `text-slate-500` · 메일 경고는 `text-warn`).
                  ★선이 하나다★ 종전엔 경고 줄이 제 몫의 `border-t` 를 들고 있었는데,
                  이제 둘이 한 묶음이라 테두리를 바깥 상자가 한 번만 그린다.
                  ★둘 다 «서버가 말했을 때만» 선다★ 그 밖은 0픽셀이다(§178). */}
              {(expiryNoticeLine || mailUnreachableNote) && (
                <div className="mt-2 pt-2 border-t border-navy-700 space-y-1.5">
                  {expiryNoticeLine && (
                    <p className="text-xxs text-slate-500 leading-relaxed">{expiryNoticeLine}</p>
                  )}
                  {mailUnreachableNote && (
                    <p className="text-xxs text-warn leading-relaxed">{mailUnreachableNote}</p>
                  )}
                </div>
              )}
            </div>
          )}

          {/* 아직 못 읽었다 / 읽었는데 못 받았다 — 둘을 구분해 적는다(§178) */}
          {!head && (
            <div className="panel px-4 py-4">
              <p className="text-sm text-slate-400">
                {loaded ? licenseFail : '라이선스 정보를 불러오는 중…'}
              </p>
            </div>
          )}

          {/* 한도와 사용량 — 서버가 준 줄만 */}
          {rows.length > 0 && (
            <div>
              <p className="text-xs text-slate-400 mb-2 font-medium">한도와 사용량</p>
              <ul className="space-y-2.5">
                {rows.map((r) => (
                  <li key={r.key} className="panel px-4 py-3">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-sm text-slate-300">{r.label}</span>
                      <span className={`text-sm font-semibold ${r.reached ? 'text-loss' : 'text-bright'}`}>
                        {r.usedText ?? '—'}
                        {r.limitText && <span className="text-slate-500 font-normal"> / {r.limitText}</span>}
                      </span>
                    </div>
                    {/* 막대는 분모를 알 때만 그린다 — 비율이 없으면 숫자만 남긴다 */}
                    {r.ratio !== null && (
                      <div className="mt-2 h-1.5 rounded-full bg-navy-700 overflow-hidden">
                        <div
                          className={`h-full ${r.reached ? 'bg-loss' : 'bg-alpha-500'}`}
                          style={{ width: `${Math.round(r.ratio * 100)}%` }}
                        />
                      </div>
                    )}
                    {r.reached && (
                      <p className="text-xxs text-loss mt-1.5">한도를 모두 사용했습니다.</p>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* 주문 한도 — 서버가 준 칸만. 주문 검증이 실제로 쓰는 수 그대로다. */}
          {orderLimits.length > 0 && (
            <div>
              <p className="text-xs text-slate-400 mb-2 font-medium">주문 한도</p>
              <div className="panel px-4 py-3 space-y-1.5">
                {orderLimits.map((r) => (
                  <div key={r.key}>
                    <div className="flex items-baseline justify-between gap-2 text-xs">
                      <span className="text-slate-400">{r.label}</span>
                      <span className="text-slate-200 font-semibold">{r.valueText}</span>
                    </div>
                    {/* ★이 한도가 실제로 어디에 걸리는지(조각 ᵈʳᵛ-ˡᵛᵐⁿᵏᵐᵗ)★ 네 줄이
                        같은 꼴로 서지만 거는 자리가 다르다 — 숨기지 않는다(§178). */}
                    <p className="text-xxs text-slate-500 leading-snug">{r.scopeNote}</p>
                  </div>
                ))}
                {/* ★오늘 얼마 썼고 얼마 남았는가 — 한도 네 줄 바로 아래★ 서버가
                    `used_today` 를 줬고 `daily` 가 양수인 회에만 선다(§178). 수는
                    엔진이 막을 때 세는 그 수이고, 남은 금액은 그 두 수로만 뺀다. */}
                {dailyBuyUsedNote && (
                  <p className="text-xxs text-slate-400 leading-relaxed break-words pt-1.5 border-t border-navy-700">
                    {dailyBuyUsedNote}
                  </p>
                )}
                {/* ★«등급이 안 적혀 있어 체험판 한도가 걸렸다»를 숨기지 않는다(§178)★
                    문장은 서버가 주문 거부 사유에 쓰는 것과 **같은 한 벌**이다. */}
                {unknownGradeNote && (
                  <p className="text-xxs text-warn leading-relaxed pt-1.5 border-t border-navy-700">
                    {unknownGradeNote}
                  </p>
                )}
              </div>
            </div>
          )}

          {/* 이 등급으로 다룰 수 있는 것 */}
          {(assets || mockOnly) && (
            <div className="panel px-4 py-3 space-y-1.5">
              {assets && (
                <p className="text-xs text-slate-400">
                  이용 가능 자산군 <span className="text-slate-200">{assets.join(' · ')}</span>
                </p>
              )}
              {/* 「모의」가 하나라도 붙었을 때만 그 뜻을 적는다. 없으면 줄 자체가 없다(§178). */}
              {mockAssetsNote && (
                <p className="text-xxs text-slate-500 leading-relaxed">{mockAssetsNote}</p>
              )}
              {mockOnly && <p className="text-xs text-slate-400">{mockOnly}</p>}
              {/* ★무엇을 사야 그 제한이 풀리는가(조각 ㉡-3ᵃ⁗)★ 종전 PC 는
                  「모의투자 전용 (실전 주문 불가)」 한 줄로 끝나서, 고객이 아래
                  등급 비교표의 '실전 매매' 줄을 스스로 훑어야 살 것을 알 수 있었다.
                  폰은 ㉡-3ᵃ‴ 에서 이미 이 줄을 갖췄다 — 같은 사실을 기기마다 다르게
                  말하지 않는다. 이름은 `liveUpgradeHint` 가 서버 표에서 고르기만
                  하고, 못 읽었으면 지어내지 않는다(§178). */}
              {/* ★어느 말을 할지는 «왜 막혔나»가 가른다 (2026-10-01 · ᵈʳᵛ-ᵘⁿᵍʳᵈᵗⁱᵉʳ²)★
                  등급이 권한표에 **없어** 떨어진 회는 살 것을 권하지 않고
                  원인을 말한다 — 이미 돈을 낸 고객이다. 문장은 서버가 인스턴스 생성
                  거부 사유에 쓰는 것과 **같은 한 벌**이다(`unknown_grade_tier_note`). */}
              {isMockOnly && (unknownTierNote ? (
                <p className="text-xs text-warn leading-relaxed">{unknownTierNote}</p>
              ) : (
                <p className="text-xs text-warn leading-relaxed">
                  {plansLoaded
                    ? liveUpgradeHint(plans).text
                    : '실계좌를 쓸 수 있는 등급을 확인하는 중…'}
                </p>
              ))}
            </div>
          )}

          {/* 등급 요금 — PaymentModal 과 같은 규칙(서버가 줄 때만) */}
          {priceNotice && (
            <div className="panel px-4 py-3">
              <p className="text-xs text-slate-400 mb-2 font-medium">라이선스 등급 요금</p>
              <ul className="space-y-1.5">
                {priceNotice.rows.map((r) => (
                  <li key={r.grade} className="flex items-baseline justify-between text-sm">
                    <span className="text-slate-300">{r.label}</span>
                    <span className="text-bright font-semibold">{r.amountText}</span>
                  </li>
                ))}
              </ul>
              {priceNotice.note && (
                <p className="text-xs text-slate-400 mt-2.5 leading-relaxed">{priceNotice.note}</p>
              )}
            </div>
          )}

          {priceFail && (
            <div className="bg-warn/10 border border-warn/25 rounded-lg px-3 py-2.5">
              <p className="text-xs text-warn leading-relaxed break-all">{priceFail}</p>
            </div>
          )}

          {/* ★그래서 어디서 어떻게 사나(조각 ㉡-3ᵃ⁵)★ 직전 회차가 「무엇을 사야
              실계좌가 풀리는지」까지는 적게 했는데, **어디서 사는지는 PC 어디에도
              없었다.** 폰은 요금표 본문에 이 안내가 있고(`licensePriceNotice.ts:132`),
              데스크톱 같은 파일에는 그 한 벌만 빠져 있었다(grep 0건).
              ★폰 버튼을 베끼지 않는다★ 폰은 홈페이지 **루트**를 여는데, 루트에는
              요금·결제라는 말이 한 번도 없다(index.php 링크는 무료체험·내려받기·
              상담원 소개 셋뿐). 홈페이지가 실제로 광고하는 결제 경로인
              `/consult.php?cat=pricing` 로 잇는다. 규칙·근거는
              `lib/licensePurchaseGuide.ts`. */}
          {/* ★라이선스를 «못 읽은» 회에도 남긴다(2026-09-25, 조각 `ᵈʳᵛ-h⁴ᵐ⁶¹` PC↔폰 대조)★
              종전 조건은 `loaded && license` 였다 — 라이선스를 못 받으면 이 칸이
              통째로 사라졌다. ★운영에서 쟀다(2026-09-25 · 추측 0건)★ 운영 DB 가
              2026-09-22 16:00 부터 죽어 있어(`GET /health` → `db:"error"` · Neon
              쿼터 초과) `fetchMyLicense()` 가 실패한다. 그러면 이 모달은 위쪽에
              「라이선스 정보를 확인하지 못했습니다 · <사유>」와 **요금표(금액)** 는
              그리면서(`/api/payment/prices` 는 DB 를 안 타 200 이다 — 직접 찔렀다)
              정작 **그 돈을 어디로 보내는지는 한 글자도** 안 적었다.
              결제는 지금 **수기(계좌이체 후 어드민 연장)** 라 이 창구가 곧 결제
              수단이고, 서버가 아픈 회가 바로 고객이 사람에게 닿아야 하는 회다.
              이 칸이 쓰는 값은 주소·번호 상수뿐이라(`lib/licensePurchaseGuide.ts`)
              라이선스를 한 글자도 안 쓴다 — 감출 이유가 애초에 없었다.
              ★`loaded` 는 남긴다★ 첫 응답 전에 칸이 튀어오르지 않게 하는 것뿐이다.
              형제 자리(`PaymentModal`)는 이미 아무 조건 없이 그린다. */}
          {loaded && (() => {
            // 서버 결제 방식 문장은 위 요금 블록이 이미 그렸으면 다시 적지 않는다.
            const guide = licensePurchaseGuide(priceNotice?.note ? null : plans?.note)
            return (
              <div className="panel px-4 py-3 space-y-2">
                <p className="text-xs text-slate-300 font-medium">{guide.headline}</p>
                {guide.lines.map((line) => (
                  <p key={line} className="text-xs text-slate-400 leading-relaxed">{line}</p>
                ))}
                <div className="flex items-center gap-3 pt-0.5">
                  <button
                    type="button"
                    onClick={() => openExternal(guide.cta.url)}
                    className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-alpha-600/20 border border-alpha-500/50 text-alpha-200 hover:bg-alpha-600/30 hover:text-alpha-100 transition-colors"
                  >
                    {guide.cta.label}
                  </button>
                  <span className="text-xxs text-slate-500">{guide.phoneText}</span>
                </div>
              </div>
            )
          })()}

          {/* 등급 비교 — 「500만원과 800만원이 무엇이 다른가」 (조각 ㉡-3ᵃ)
              ★서버가 준 칸만 그린다★ 모르는 칸은 흐린 「—」다. 「무제한」이라 적으면
              없는 권리를 약속하는 셈이라, 그 둘을 규칙(`planCompare`)이 갈라 놓는다. */}
          {plans && plans.rows.length > 0 && (
            <div className="panel px-4 py-3">
              <p className="text-xs text-slate-400 mb-2 font-medium">{PLAN_COMPARE_SECTION_NAME}</p>
              <div className="overflow-x-auto -mx-1 px-1">
                <table className="w-full text-xxs border-collapse">
                  <thead>
                    <tr>
                      <th className="text-left font-normal text-slate-500 py-1 pr-2 align-bottom">등급</th>
                      {plans.columns.map((c) => (
                        <th
                          key={c.grade}
                          className={`text-right py-1 pl-2 align-bottom ${c.isCurrent ? 'text-alpha-300' : 'text-slate-300'}`}
                        >
                          <div className="font-semibold">{c.label}</div>
                          <div className={c.isCurrent ? 'text-alpha-400' : 'text-slate-400'}>
                            {c.priceText}
                            {c.periodText && <span className="text-slate-600"> / {c.periodText}</span>}
                          </div>
                          {c.isCurrent && (
                            <div className="text-alpha-400 font-semibold">지금 등급</div>
                          )}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {plans.rows.map((r) => (
                      <tr key={r.key} className="border-t border-navy-800">
                        <td className="text-slate-400 py-1.5 pr-2 whitespace-nowrap">{r.label}</td>
                        {r.cells.map((cell, i) => (
                          <td
                            key={plans.columns[i].grade}
                            className={`text-right py-1.5 pl-2 ${
                              cell === null
                                ? 'text-slate-600'
                                : plans.columns[i].isCurrent ? 'text-alpha-200' : 'text-slate-200'
                            }`}
                            title={cell === null ? '서버가 이 칸을 주지 않았습니다' : undefined}
                          >
                            {cell ?? '—'}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {/* 한도의 기준이 무엇인지는 서버가 말한 그대로 옮긴다 */}
              {plans.limitsNote && (
                <p className="text-xxs text-slate-500 mt-2 leading-relaxed">{plans.limitsNote}</p>
              )}
              {plans.rows.some((r) => r.cells.some((c) => c === null)) && (
                <p className="text-xxs text-slate-600 mt-1">「—」는 서버가 값을 주지 않은 칸입니다.</p>
              )}
            </div>
          )}

          {plansFail && (
            <div className="bg-warn/10 border border-warn/25 rounded-lg px-3 py-2.5">
              <p className="text-xs text-warn leading-relaxed break-all">{plansFail}</p>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end px-6 py-4 border-t border-navy-700 bg-navy-950/50 shrink-0">
          <button
            onClick={onClose}
            className="px-5 py-2.5 text-sm font-semibold rounded-lg bg-navy-700 text-slate-200 hover:bg-navy-600 transition-all"
          >
            닫기
          </button>
        </div>
      </div>
    </div>
  )
}
