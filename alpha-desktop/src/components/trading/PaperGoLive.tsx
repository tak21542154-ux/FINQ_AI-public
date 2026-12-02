import { useEffect, useState } from 'react'
import {
  fetchGoLiveReadiness,
  markGoLive,
  unmarkGoLive,
  type GoLiveMarket,
  type GoLiveReadiness,
  type GoLiveRequirement,
  type PaperMarket,
} from '../../api/backend'
import { apiErrorText } from '../../lib/apiErrorText'
import { useAppStore } from '../../store/useAppStore'
import {
  goLiveOpensLicenseWindow, GO_LIVE_LICENSE_ACTION_LABEL,
} from '../../lib/goLiveLicenseAction'

/**
 * 서버가 준 행동 지점 → 이 앱에서 실제로 여는 창.
 *
 * ★증권사·거래소 연결은 이 앱에서 한 갈래다★ '+ 증권사 추가'(InstanceTabBar)와
 * 온보딩 '실계좌 연동'(OnboardingChecklist)이 쓰는 길과 **같은 길**로 보낸다 —
 * 결제화면(PaymentModal)을 거쳐 연동창(InstanceAddModal)이 열린다. 여기서만
 * 다른 문으로 보내면 과금 규칙(증권사 1개 추가당 결제)을 우회하게 된다.
 *
 * ★모르는 값이면 버튼을 만들지 않는다★ 서버가 나중에 새 행동 지점을 추가해도
 * 구버전 앱이 없는 화면으로 고객을 보내지 않도록.
 *
 * ★이 표 밖에 예외가 한 줄 있다 — 라이선스★ 서버는 그 줄에 `action:""`(열어 줄 곳
 * 없음)을 넣는데, 까닭은 **서버가 각 앱의 창 이름을 모르기 때문**이다. PC 에는 그
 * 창이 실재한다(「🔑 내 라이선스」) — 판정·글자는 `lib/goLiveLicenseAction.ts` 한 벌.
 */
const ACTION_LABEL: Record<string, string> = {
  connect_broker: '증권사 연결하기',
  connect_exchange: '거래소 연결하기',
}

/**
 * PaperGoLive — 모의로 만져 본 다음 **실전까지 무엇이 남았는지**.
 *
 * ★왜 필요한가★ 모의투자는 "실전 전환을 결정하기 전에 만져 보라"고 있는 것인데,
 * 만져 본 다음 넘어갈 길이 화면에 없었다. 고객은 증권사 키를 넣어야 하는지,
 * 라이선스가 남았는지, 그 자산군에 실거래 연결 수단이 있기는 한지조차 알 수
 * 없었고 — 키를 다 넣고 주문을 낸 뒤에야 "라이선스 만료" 를 만났다.
 *
 * ★이 화면은 사실 보고이지 투자 판단 제안이 아니다★
 *   · "지금 실전 가세요 / 준비됐으니 시작하세요" 같은 말을 붙이지 않는다.
 *     `ready` 는 **준비물이 갖춰졌다**는 뜻일 뿐이다.
 *   · 자산군을 수익률로 줄 세우지 않는다 — 순위를 매기면 추천으로 읽힌다.
 *   · 서버 `notice`(수익 미보장·모의와 실전의 차이)를 **그대로** 띄운다.
 *
 * ★§178★ 실거래 연결 수단이 아직 없는 자산군(글로벌 현물·선물)은 서버가 준
 * 사유를 그대로 보여준다 — "준비 중" 으로 덮지 않는다. 못 불러오면 사유를 낸다.
 *
 * ★여기서 실자금 주문이 나가지 않는다★ '실전으로 전환함' 은 **고객이 남기는
 * 기록**일 뿐이고, 그 표시로 열리는 주문 권한은 하나도 없다(실주문 가능 여부는
 * 라이선스·증권사 실전 키가 정한다). 표시해 두면 이미 넘어간 자산군에 같은
 * "다음 할 일" 을 계속 들이밀지 않고, 나중에 언제 넘어갔는지도 남는다.
 */
export default function PaperGoLive({
  onPick,
  // ★전용 창에서 열 때는 곧바로 펼쳐 둔다★ PaperDisclosures와 같은 이유
  // (2026-11-02, `PaperDisclosures.tsx` 머리말 참고).
  defaultOpen = false,
}: {
  /** 자산군 이름을 누르면 해당 모의계좌로 전환. */
  onPick?: (m: PaperMarket) => void
  defaultOpen?: boolean
}) {
  const setShowPaymentModal = useAppStore((s) => s.setShowPaymentModal)
  // 「🔑 내 라이선스」 창 — 타이틀바 배지가 여는 그 창과 **같은 한 칸**이다
  //   (`store/useAppStore.ts` 의 `showMyLicense` · 조각 ᵈʳᵛ-h⁴ᵐ⁶²ᵉ¹⑴).
  const setShowMyLicense = useAppStore((s) => s.setShowMyLicense)
  const [data, setData] = useState<GoLiveReadiness | null>(null)
  const [error, setError] = useState('')
  const [open, setOpen] = useState(defaultOpen)
  const [expanded, setExpanded] = useState<PaperMarket | null>(null)
  //: 전환 표시를 처리 중인 자산군 — 두 번 눌러 두 번 보내지 않도록.
  const [busy, setBusy] = useState<PaperMarket | null>(null)
  //: 서버가 준 결과 문구(성공이든 거절 사유든) — 그대로 띄운다.
  const [notice, setNotice] = useState('')

  // 서버가 아는 행동 지점만 연다. 모르는 값이면 null — 버튼이 생기지 않는다.
  const openFor = (action: string) =>
    ACTION_LABEL[action] ? () => setShowPaymentModal(true) : null

  const openLicense = () => setShowMyLicense(true)

  // 펼칠 때만 조회한다 — 안 쓰는 사람에게 부담이 없도록(저사양 PC 대응).
  useEffect(() => {
    if (!open) return
    let alive = true
    void (async () => {
      try {
        const r = await fetchGoLiveReadiness()
        if (alive) { setData(r); setError('') }
      } catch (e) {
        // §178: 못 불러온 것을 '준비 안 됨'처럼 보여주지 않는다.
        // ★사유만 남긴다★ `fetchGoLiveReadiness` 는 `apiFetch` 라 실패를
        // `/api/paper-trading/go-live/readiness → 403: {"detail":"…"}` 로 던진다 —
        // 내부 주소와 JSON 껍데기를 걷어내고 서버가 준 사유만 싣는다(조각 ㋕ᶠ⁷).
        if (alive) {
          setData(null)
          setError(apiErrorText(e, '준비 상태를 가져오지 못했습니다.'))
        }
      }
    })()
    return () => { alive = false }
  }, [open])

  /**
   * 실전 전환 표시를 바꾸고 **서버 응답으로** 화면을 다시 그린다.
   *
   * ★서버가 거절하면 거절한 대로 보여준다★ 낙관적으로 먼저 켜 두면, 준비물이
   * 모자라 거절당한 고객이 "전환됨" 을 본 채로 남는다 — 그게 성공 위장이다.
   */
  const toggleLive = async (row: GoLiveMarket) => {
    setBusy(row.market)
    setNotice('')
    try {
      const r = row.went_live ? await unmarkGoLive(row.market) : await markGoLive(row.market)
      setNotice(r.ok ? (r.message || '') : (r.reason || '표시하지 못했습니다.'))
      setData(await fetchGoLiveReadiness())
    } catch (e) {
      // 위 `r.reason` 은 서버가 고객에게 하라고 준 말이라 그대로 쓰지만, 여기는
      // 통신 자체가 깨진 자리다 — 경로·상태코드·JSON 을 걷어낸다(조각 ㋕ᶠ⁷).
      setNotice(apiErrorText(e, '표시하지 못했습니다.'))
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="rounded-lg bg-navy-800">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="w-full flex items-center justify-between px-3 py-2 text-xxs text-slate-400 hover:text-slate-200 transition-colors"
      >
        <span>실전 전환 준비 상태</span>
        <span className="text-slate-600">{open ? '접기' : '펼치기'}</span>
      </button>

      {open && (
        <div className="px-3 pb-3 space-y-1">
          {error && <p role="alert" className="text-xxs text-loss">{error}</p>}
          {!error && !data && <p className="text-xxs text-slate-500">불러오는 중…</p>}

          {data?.markets.map((m) => (
            <MarketRow
              key={m.market}
              row={m}
              expanded={expanded === m.market}
              onToggle={() => setExpanded((v) => (v === m.market ? null : m.market))}
              onPick={onPick}
              openFor={openFor}
              openLicense={openLicense}
              busy={busy === m.market}
              onToggleLive={() => void toggleLive(m)}
            />
          ))}

          {/* ★서버가 준 결과 문구를 그대로★ 거절 사유를 성공처럼 꾸미지 않는다. */}
          {notice && (
            <p role="status" className="text-[0.625rem] text-slate-400 pt-0.5">{notice}</p>
          )}

          {/* ★서버 문구를 그대로★ — 해석을 덧붙이면 투자자문이 된다. */}
          {data && data.notice && (
            <p className="text-xxs text-slate-600 border-t border-navy-700 pt-1.5">
              {data.notice}
            </p>
          )}
        </div>
      )}
    </div>
  )
}

/** 자산군 한 줄 + 펼치면 준비물 세 가지. */
function MarketRow({
  row,
  expanded,
  onToggle,
  onPick,
  openFor,
  openLicense,
  busy,
  onToggleLive,
}: {
  row: GoLiveMarket
  expanded: boolean
  onToggle: () => void
  onPick?: (m: PaperMarket) => void
  /** 행동 지점을 여는 함수. 열 곳이 없으면 null 을 준다. */
  openFor: (action: string) => (() => void) | null
  /** 「🔑 내 라이선스」 창을 여는 곳 — 라이선스 준비물 줄이 쓴다. */
  openLicense: () => void
  /** 이 자산군의 전환 표시를 처리 중인가 — 처리 중엔 다시 못 누른다. */
  busy: boolean
  onToggleLive: () => void
}) {
  const remaining = row.requirements.filter((r) => !r.done).length

  return (
    <div className="rounded-md bg-navy-900/40">
      <div className="flex items-center justify-between px-2 py-1.5">
        <button
          type="button"
          onClick={() => onPick?.(row.market)}
          className="text-xxs text-slate-300 hover:text-slate-100 transition-colors text-left"
        >
          {row.label}
          {row.leveraged && <span className="ml-1 text-[0.5625rem] text-amber-400">레버리지</span>}
        </button>

        <button
          type="button"
          onClick={onToggle}
          aria-expanded={expanded}
          className="flex items-center gap-2"
        >
          <StatusBadge row={row} remaining={remaining} />
          <span className="text-[0.625rem] text-slate-600">{expanded ? '접기' : '자세히'}</span>
        </button>
      </div>

      {expanded && (
        <div className="px-2 pb-2 space-y-1">
          {/*
            ★실거래 연결 수단이 없는 자산군★ 사유는 서버가 준 연결 준비물의
            문구 그대로다 — 여기서 고쳐 쓰거나 '준비 중' 으로 덮지 않는다.
            준비물을 다 갖춰도 못 가므로 그 줄만 눈에 띄게 세운다.
          */}
          {row.requirements.map((r) => (
            <RequirementLine
              key={r.key}
              req={r}
              highlight={!row.supported && r.key === 'connection'}
              openFor={openFor}
              openLicense={openLicense}
            />
          ))}

          {/*
            남은 준비물의 첫 항목. ★다음에 할 일 한 가지일 뿐★ —
            "이걸 하면 실전 가도 된다" 는 뜻이 아니다.
          */}
          {row.supported && row.next_step && (
            <div className="border-t border-navy-700 pt-1 space-y-1">
              <p className="text-[0.625rem] text-slate-400">다음 할 일: {row.next_step}</p>
              {/*
                ★글로 알려주는 데서 끝내지 않는다★ 지금까지 고객은 이 문장을 읽고
                연결 화면을 스스로 찾아가야 했다. 갈 곳을 서버가 아는 경우에만
                버튼을 낸다 — 라이선스·연습 기록처럼 창 하나로 끝나지 않는 일은
                문구만 남는다.
              */}
              <ActionButton action={row.next_step_action} openFor={openFor} />
            </div>
          )}

          {/*
            ★넘어간 사실을 고객이 남긴다★ 지금까지 제품은 준비 상태를 매번 새로
            계산할 뿐 고객이 실제로 넘어갔는지 몰랐다 — 그래서 이미 실전을 쓰는
            사람에게도 같은 "다음 할 일" 이 계속 남았고, 언제 넘어갔는지 물어도
            답할 근거가 없었다.

            ★이 버튼은 주문을 내지 않는다★ 기록일 뿐이며 어떤 주문 권한도 열지
            않는다. 그래서 문구도 권유가 아니라 사실 확인형이다.
          */}
          {row.supported && (
            <GoLiveMark row={row} busy={busy} onToggle={onToggleLive} />
          )}
        </div>
      )}
    </div>
  )
}

/**
 * 실전 전환 표시 한 줄 — 표시 전에는 확인 버튼, 표시 후에는 **언제 넘어갔는지**.
 *
 * ★준비가 안 됐으면 버튼을 내지 않는다★ 눌러도 서버가 거절할 것을 눌러 보게
 * 하는 대신, 무엇이 남았는지는 위의 준비물 줄이 이미 말하고 있다.
 */
function GoLiveMark({
  row,
  busy,
  onToggle,
}: {
  row: GoLiveMarket
  busy: boolean
  onToggle: () => void
}) {
  if (row.went_live) {
    return (
      <div className="border-t border-navy-700 pt-1 flex items-center justify-between gap-2">
        <span className="text-[0.625rem] text-slate-400">
          실전 전환함 — {row.went_live_at || '시각 기록 없음'}
        </span>
        <button
          type="button"
          onClick={onToggle}
          disabled={busy}
          className="text-[0.625rem] text-slate-500 hover:text-slate-300 underline underline-offset-2 disabled:opacity-50"
        >
          {busy ? '처리 중…' : '표시 해제'}
        </button>
      </div>
    )
  }
  if (!row.ready) return null
  return (
    <div className="border-t border-navy-700 pt-1">
      <button
        type="button"
        onClick={onToggle}
        disabled={busy}
        className="text-[0.625rem] text-alpha-400 hover:text-alpha-300 underline underline-offset-2 disabled:opacity-50"
      >
        {busy ? '처리 중…' : '이 자산군은 실전으로 전환했습니다 (기록만 남깁니다)'}
      </button>
    </div>
  )
}

/**
 * 상태 배지. ★'준비됨' 은 준비물이 갖춰졌다는 사실 보고다★ —
 * 권유로 읽힐 문구('시작하세요' 등)를 쓰지 않는다.
 */
function StatusBadge({ row, remaining }: { row: GoLiveMarket; remaining: number }) {
  if (!row.supported) {
    return <span className="text-[0.625rem] text-slate-500">실거래 미지원</span>
  }
  if (row.went_live) {
    // ★사실 보고다★ 잘 되고 있다는 뜻이 아니라 고객이 넘어갔다고 남긴 것이다.
    // ★넘어갔어도 막힌 것은 막혔다고 말한다★ 라이선스가 만료되면 실주문이
    //   안 나간다 — '실전 전환함' 으로 덮으면 주문을 낼 때가 되어서야 안다.
    return (
      <span className="text-[0.625rem] text-alpha-400">
        실전 전환함
        {remaining > 0 && <span className="ml-1 text-loss">남은 준비물 {remaining}개</span>}
      </span>
    )
  }
  if (row.ready) {
    return <span className="text-[0.625rem] text-profit">준비됨</span>
  }
  return <span className="text-[0.625rem] text-slate-400">남은 준비물 {remaining}개</span>
}

/**
 * 준비물 한 줄 — 갖춰졌으면 사실, 아니면 사유와 방법.
 * `highlight` 는 갖춰도 전환할 수 없는 줄(실거래 미지원 자산군의 연결)에 쓴다.
 */
function RequirementLine({
  req,
  highlight = false,
  openFor,
  openLicense,
}: {
  req: GoLiveRequirement
  highlight?: boolean
  openFor: (action: string) => (() => void) | null
  /** 「🔑 내 라이선스」 창을 여는 곳. 라이선스 줄에서만 쓴다. */
  openLicense: () => void
}) {
  const text = req.done ? req.detail : (req.detail || req.how)
  return (
    <div className="flex items-start gap-1.5">
      <span
        aria-hidden
        className={`mt-[1px] text-[0.625rem] ${req.done ? 'text-profit' : 'text-slate-600'}`}
      >
        {req.done ? '✓' : '○'}
      </span>
      <span className="text-[0.625rem] leading-snug">
        <span className={req.done ? 'text-slate-400' : 'text-slate-300'}>{req.label}</span>
        {text && <span className={highlight ? 'text-amber-400' : 'text-slate-500'}> — {text}</span>}
        {/* 아직 안 갖춰졌고 사유와 방법이 다르면 방법도 함께 보여준다. */}
        {!req.done && req.detail && req.how && (
          <span className="block text-slate-600">{req.how}</span>
        )}
        {/* 아직 안 갖춰졌고 여는 창이 있으면, 그 줄에서 바로 간다. */}
        {!req.done && (
          <ActionButton action={req.action} openFor={openFor} className="mt-0.5" />
        )}
        {/*
          ★서버가 열 곳을 모르는 줄 하나 — 라이선스★ 종전에는 「갱신 후 실전 거래를
          연결할 수 있습니다」라고만 적히고, **어디서 갱신하는지 물을 자리가 이
          화면에 0곳**이었다(라이선스는 준비물 첫 줄이라 만료되면 자산군 다섯 줄에
          전부 선다). PC 에서 그 말을 하는 창은 「🔑 내 라이선스」 하나다.
          ★여기서도 권유하지 않는다★ 「사세요」가 아니라 갈 곳만 적는다.
        */}
        {goLiveOpensLicenseWindow(req) && (
          <button
            type="button"
            onClick={openLicense}
            className="block text-[0.625rem] text-alpha-400 hover:text-alpha-300 underline underline-offset-2 mt-0.5"
          >
            {GO_LIVE_LICENSE_ACTION_LABEL} →
          </button>
        )}
      </span>
    </div>
  )
}

/**
 * 행동 버튼 — **서버가 아는 곳에만** 생긴다.
 *
 * ★여기서 실전 전환이 일어나지 않는다★ 연결 창을 열 뿐이고, 실자금 주문 경로는
 * 건드리지 않는다. 권유 문구('지금 시작하세요')도 붙이지 않는다 — 어디로 가면
 * 되는지만 말한다.
 */
function ActionButton({
  action,
  openFor,
  className = '',
}: {
  action: string
  openFor: (action: string) => (() => void) | null
  className?: string
}) {
  const open = action ? openFor(action) : null
  if (!open) return null
  return (
    <button
      type="button"
      onClick={open}
      className={`block text-[0.625rem] text-alpha-400 hover:text-alpha-300 underline underline-offset-2 ${className}`}
    >
      {ACTION_LABEL[action]} →
    </button>
  )
}
