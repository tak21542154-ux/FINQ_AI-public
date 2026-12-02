/**
 * PaymentModal — 증권사 추가 결제화면 (#2)
 *
 * 상품 기획(회장님 확정):
 *   - 증권사 연동창은 '최초 1회 온보딩'에서만 자동 표시.
 *   - 이후 증권사(계좌)를 추가하려면: 메인의 '+ 증권사 추가' 버튼
 *     → (이 결제화면) → 결제 완료 시 증권사 연동창(InstanceAddModal) 오픈.
 *   - 과금 모델 = 증권사 1개 추가당 결제. 단가는 미확정이라
 *     '월 ○○,○○○원 / 계좌' placeholder 로 표기한다.
 *
 * 동작(2026-09-06 고침):
 *   [증권사 연동 계속하기] → setShowPaymentModal(false) + setShowInstanceAddModal(true).
 *
 * ★고친 것 — 금액이 자리표시자였고, 결제하지 않는 결제를 '처리' 했다★
 *   · 결제 금액 칸이 **「월 ○○,○○○원 / 계좌」라는 글자 그대로**였다. 고객은
 *     증권사를 하나 더 붙이려다 금액을 알 수 없는 결제창 앞에서 멈췄다.
 *   · [결제하기(모의)] 는 700ms 스피너를 돌린 뒤 성공 처리했다. 서버로 가는
 *     요청은 0건이다(프론트 전체에서 결제 API 호출부 0곳 — 실측). 아무 일도
 *     하지 않으면서 「결제 처리 중…」이라고 말하는 자리였다(§178).
 *   · 지금은 요금을 **서버에서 읽어** 보여 준다(GET /api/payment/prices).
 *     못 읽으면 금액을 지어내지 않고 못 읽었다고 적는다.
 *   ★증권사 추가 단가는 서버에 없다★ 그래서 라이선스 요금표로 그 자리를 채우지
 *     않는다 — 두 상품은 다르다. 지금 추가에 요금이 청구되지 않는다는 사실만
 *     적는다(PG 미연동이라 실제로 청구되지 않는다).
 *   실제 PG(결제대행) 연동은 후속 작업 — 연동되면 이 자리에 결제가 들어간다.
 *
 * 디자인: 브랜드 크림슨(alpha) CTA · navy 다크 UI · 어르신 가독성(text-sm~base).
 *   ⚠️ 매매 데이터색(profit/loss)은 건드리지 않는다. 브랜드 강조만 alpha 사용.
 */

import { useEffect, useState } from 'react'
import { useAppStore } from '../../store/useAppStore'
import { fetchLicensePrices } from '../../api/backend'
import {
  licensePriceNotice, licensePriceFailText, type LicensePriceNotice,
} from '../../lib/licensePriceNotice'
import { licensePurchaseGuide } from '../../lib/licensePurchaseGuide'

/** 바깥 주소는 기본 브라우저로 연다(`MyLicenseModal`·`LoginScreen` 과 같은 방식). */
const openExternal = (url: string) => {
  if (window.electronAPI?.openExternal) window.electronAPI.openExternal(url)
  else window.open(url, '_blank', 'noopener')
}

export default function PaymentModal() {
  // 스토어: 결제 모달 on/off, 연동창 오픈용 setter (이미 추가돼 있음 — 사용만)
  const setShowPaymentModal = useAppStore((s) => s.setShowPaymentModal)
  const setShowInstanceAddModal = useAppStore((s) => s.setShowInstanceAddModal)

  // 서버가 공개하는 라이선스 요금표. 못 읽으면 사유만 남기고 금액은 비운다(§178).
  const [priceNotice, setPriceNotice] = useState<LicensePriceNotice | null>(null)
  const [priceFail, setPriceFail] = useState<string | null>(null)

  useEffect(() => {
    let alive = true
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
    return () => { alive = false }
  }, [])

  const handleClose = () => setShowPaymentModal(false)

  // 증권사 연동 계속하기 — 결제창을 닫고 증권사 연동창(InstanceAddModal)을 연다.
  // ★결제를 흉내내지 않는다★ 청구되는 것이 없으므로 기다릴 것도 없다.
  const handleContinue = () => {
    setShowPaymentModal(false)
    setShowInstanceAddModal(true)
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/70 backdrop-blur-sm"
        onClick={handleClose}
      />

      {/* 결제 카드 */}
      <div className="relative z-10 w-[440px] max-h-[90vh] flex flex-col bg-navy-900 border border-navy-700 rounded-2xl shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-navy-700 shrink-0">
          <div>
            <h2 className="text-base font-bold text-bright">증권사 추가</h2>
            <p className="text-xxs text-slate-500 mt-0.5">
              계좌 1개를 추가로 연동합니다.
            </p>
          </div>
          <button
            onClick={handleClose}
            className="w-8 h-8 flex items-center justify-center rounded-full text-slate-500 hover:text-slate-200 hover:bg-navy-700 transition-colors"
          >
            ✕
          </button>
        </div>

        {/* Body */}
        <div className="px-6 py-5 space-y-4 overflow-y-auto">
          {/* 상품명 + 요약 */}
          <div className="panel px-4 py-4">
            <div className="flex items-center gap-2 mb-1.5">
              <span className="text-xl italic font-bold text-alpha-400 leading-none">α</span>
              <h3 className="text-base font-bold text-bright">핀큐AI 증권사 추가</h3>
            </div>
            <p className="text-xs text-slate-400">
              증권사(계좌) 1개를 추가 연동하여 시스템트레이딩을 확장합니다.
            </p>
          </div>

          {/* 포함 내역 */}
          <div>
            <p className="text-xs text-slate-400 mb-2 font-medium">포함 내역</p>
            <ul className="space-y-2">
              {[
                '증권사 계좌 1개 추가 연동',
                '시스템트레이딩(자동 주문 실행) 이용',
                '실시간 대시보드 · 잔고/체결 조회',
                '전략 실행 및 스케줄링',
              ].map((item) => (
                <li key={item} className="flex items-start gap-2 text-sm text-slate-200">
                  <span className="text-profit shrink-0 mt-0.5" aria-hidden>✓</span>
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* 증권사 추가 요금 — 서버에 단가가 없다. 지어내지 않고 사실만 적는다. */}
          <div className="panel px-4 py-3">
            <div className="flex items-baseline justify-between">
              <span className="text-sm text-slate-300">증권사 추가 요금</span>
              <span className="text-base font-bold text-bright">미정</span>
            </div>
            <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">
              증권사(계좌) 추가 단가는 아직 정해지지 않았습니다.
              <b className="text-slate-200"> 지금 추가하셔도 요금이 청구되지 않습니다</b> —
              앱에서 결제가 이루어지는 곳은 아직 없습니다. 요금제가 확정되면 안내드립니다.
            </p>
          </div>

          {/* 라이선스 요금 — 서버(GET /api/payment/prices)가 줄 때만 그린다 */}
          {priceNotice && (
            <div className="panel px-4 py-3">
              <p className="text-xs text-slate-400 mb-2 font-medium">
                라이선스 등급 요금 <span className="text-slate-500">(증권사 추가 요금과 별개입니다)</span>
              </p>
              <ul className="space-y-1.5">
                {priceNotice.rows.map((r) => (
                  <li key={r.grade} className="flex items-baseline justify-between text-sm">
                    <span className="text-slate-300">{r.label}</span>
                    <span className="text-bright font-semibold">{r.amountText}</span>
                  </li>
                ))}
              </ul>
              {priceNotice.note && (
                <p className="text-xs text-slate-400 mt-2.5 leading-relaxed">
                  {priceNotice.note}
                </p>
              )}
            </div>
          )}

          {/* 요금표를 못 읽었을 때 — 금액을 대신 적지 않는다(§178) */}
          {priceFail && (
            <div className="bg-warn/10 border border-warn/25 rounded-lg px-3 py-2.5">
              <p className="text-xs text-warn leading-relaxed break-all">{priceFail}</p>
            </div>
          )}

          {/* ★그래서 누구에게 말해야 하나(2026-09-25, 조각 `ᵈʳᵛ-h⁴ᵐ⁶¹` PC↔폰 대조에서 났다)★
              이 모달은 「어떻게 사나」를 말하는 PC 의 자리 **둘 중 하나**인데, 창구가
              한 곳도 없었다(grep 실측 — 이 파일에 `consult`·`1533`·「문의」 0건).
                · `MyLicenseModal:274` 은 `licensePurchaseGuide()` 를 불러 홈페이지
                  1:1 상담(요금 안내) 버튼과 고객센터 번호를 함께 세운다.
                · 이 모달은 서버 요금표와 `note`(「계좌이체 후 어드민에서 수동 연장」)를
                  **그리기만** 했다. 그 문장은 «어떻게» 만 말하고 «누구에게» 는 말하지
                  않는다(`licensePurchaseGuide` 머리말이 적어 둔 그 구멍 그대로다).
              ★이 자리가 값이 큰 이유★ 이 모달이 서는 길은 다섯이고 그중 둘이
              **모의 → 실계좌 전환**(`PaperGoLive:70`)과 **온보딩 체크리스트**
              (`OnboardingChecklist:67`)다 — 등급을 올려야 하는 사람이 정확히 여기서 멈춘다.
              ★새 어휘를 0줄 지었다★ 문장·주소·번호는 `lib/licensePurchaseGuide.ts`
              한 벌 그대로고, 헤드라인은 위 「증권사 추가 요금」 칸이 이미 같은 사실을
              적었으므로 **다시 적지 않는다**(같은 말을 두 번 하지 않는다).
              서버 `note` 도 넘기지 않는다 — 위 요금 칸이 이미 그렸다(그 함수의
              `@param` 이 못박아 둔 그대로다). */}
          {(() => {
            const guide = licensePurchaseGuide()
            return (
              <div className="panel px-4 py-3 space-y-2">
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
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-6 py-4 border-t border-navy-700 bg-navy-950/50 shrink-0">
          <button
            onClick={handleClose}
            className="px-4 py-2 text-xs text-slate-400 hover:text-slate-200 transition-colors"
          >
            취소
          </button>

          {/* 계속하기 — 브랜드 크림슨 CTA. 결제가 아니므로 결제라 적지 않는다. */}
          <button
            onClick={handleContinue}
            className="px-5 py-2.5 text-sm font-semibold rounded-lg bg-alpha-500 text-white hover:bg-alpha-600 transition-all"
          >
            증권사 연동 계속하기
          </button>
        </div>
      </div>
    </div>
  )
}
