/**
 * EnvSettingsModal — 구 알파시스템 '환경설정' 모달 재현 (file_116, spec C)
 *
 * 2단 그리드: 좌열(매수금 제한 · 매수전략 · 시스템매매) / 우열(회차별 매도전략 · 기본설정).
 * 색/브랜드는 핀큐AI 유지(크림슨 alpha-*, 네이비 배경). 활성 탭·[적용] 버튼 = 크림슨.
 *
 * ⚠️ 값은 실제로 저장한다(가짜 데이터 금지) — useEnvSettingsStore(localStorage 영속).
 *    저장된 값은 전략매매 폼(StrategyForm)의 기본값으로 활용된다.
 *    이 모달은 주문 API 를 호출하지 않는다(UI 선호/기본값 저장 전용).
 */
import { useEffect, useState } from 'react'
import {
  useEnvSettingsStore, DEFAULT_ENV_SETTINGS,
  type EnvSettings, type FontMode, type ColorMode,
} from '../../store/useEnvSettingsStore'
import { toastSuccess, toastError } from '../Toast'
import { envSplitIntervalNotes } from '../../lib/envSplitIntervalEntry'
import { envSplitCountNotes } from '../../lib/envSplitCountEntry'
import { ENV_EXIT_PCT, envExitPctNotes, envSentExitPct } from '../../lib/envExitPctEntry'
import { envTotalBuyLimitNotes } from '../../lib/envTotalBuyLimitEntry'
import { envBasicToggleNotes } from '../../lib/envBasicToggleEntry'
import { envConsecutiveTierNotes } from '../../lib/envConsecutiveTierEntry'
import { envHoldQtyFractionNotes } from '../../lib/envHoldQtyFractionNote'
import { envRecursiveMaxHelp, envRecursiveSentLabel, envSentRecursive } from '../../lib/envRecursiveEntry'
/* ★조각 `ᵈʳᵛ-ᵉⁿᵛᵈⁱˢᵖᶜˡʳ`(2026-10-09)★ 「기본설정」의 ⟪화면 꼴⟫ 두 행은 읽히는 자리가
   0곳이었다. 「색상모드」는 1:1 로 포개지므로 ★배선★ 으로 닫고(아래 `setTheme`),
   포개지지 않는 「글꼴」은 ⟪무슨 일이 일어나는지⟫ 만 말한다 — 근거는 그 한 벌의
   머리주석에 전부 적어 두었다. */
import { envColorModeOf, envColorModeTheme, envFontModeNotes } from '../../lib/envDisplayEntry'
import { useAccessibilityStore } from '../../store/useAccessibilityStore'
import { FORM_SAVE_SPLIT_COUNT, splitBoldParts } from '../../lib/scheduledEntry'
import {
  canAskOcxSetup, canRetryOcxSetup, ocxStatusText, ocxSetupResultText, ocxSetupThrowText,
  canOpenOcxDownload, needsOcxDownload, ocxDownloadHintText, OCX_DOWNLOAD_URL,
  type OcxStatus, type OcxSetupResult,
} from '../../lib/ocxSetup'

function Help({ text }: { text: string }) {
  return (
    <span title={text}
      className="ml-1 inline-flex w-3.5 h-3.5 rounded-full bg-navy-700 text-slate-300 text-[0.5625rem] font-bold items-center justify-center cursor-help align-middle"
    >?</span>
  )
}

const inputCls =
  'min-w-0 bg-navy-800 border border-navy-600 rounded-md px-2 py-1 text-xs font-mono text-slate-100 focus:outline-none focus:border-alpha-500'
const selCls =
  'min-w-0 bg-navy-800 border border-navy-600 rounded-md px-2 py-1 text-xs text-slate-100 focus:outline-none focus:border-alpha-500'

/* 라벨(고정폭) + 컨트롤 행
   ★조각 ㋸⁗³ᶠ★ 폭을 px 로 박으면 글씨 배율(`useAccessibilityStore` 가 root font-size 를 %로
   키운다)을 안 따라가서, 글자만 커지고 칸은 그대로라 라벨이 접히고 입력값이 잘린다.
   Electron 오프스크린 실측(한 열 344px = 모달 760px − px-6 − gap-x-6 ÷ 2, 배율 4개,
   `_preview_envmodal2.*`): px 였을 때 **라벨 접힘 8건**(145% 에서 `총 매수금액 제한`·
   `종목당 매수금액 제한`·`연속 차수 매수금지`·`추천 종목수 제한` 4개)·**입력값 잘림 24건**
   (최대 22px). 아래 폭을 전부 rem 으로 바꾸니 4배율 전부 접힘 0 · 잘림 0 · 가로넘침 0.
   100% 화면은 한 픽셀도 안 변한다(6.5rem=104px · 4.5rem=72px · 3.25rem=52px).
   `분할매수/매도 간격` 만 3.25→3.75rem 으로 넓혔다 — 초 단위 세 자리(`600`)가 **100%
   에서도 4px 잘리고 있었다**(배율 병이 아니라 원래 좁았다).
   `holdQty` 의 `w-[92px]` 는 같은 실측에서 4배율 전부 잘림 0 이라 안 건드렸다. */
function Row({ label, help, children }: { label: string; help?: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-2 min-h-[30px]">
      <label className="w-[6.5rem] shrink-0 text-xxs text-slate-400 leading-tight">
        {label}{help && <Help text={help} />}
      </label>
      <div className="flex-1 min-w-0 flex items-center gap-1.5">{children}</div>
    </div>
  )
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return <div className="text-xs font-semibold text-alpha-300 mb-1.5">{children}</div>
}

// 온/오프 토글형 버튼(구 알파 [소리]/[사용] 스타일 — 활성=크림슨)
function ToggleBtn({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick}
      className={`px-3 py-1 rounded-md text-xxs font-semibold transition-colors ${on ? 'bg-alpha-500 text-white' : 'bg-navy-800 border border-navy-600 text-slate-400 hover:border-alpha-500/60'}`}
    >{children}</button>
  )
}

/**
 * 조각 ㋙′ — 키움 OpenAPI+(국내주식 OCX) 연결 모듈을 여기서 다시 설치한다.
 *
 * 부팅 때 뜨는 '간편 설치' 안내는 최초 1회뿐이라, [나중에] 를 한 번 누르면
 * `ocx_setup.json` 에 declined 가 박히고 다시 묻지 않았다. 그 뒤로 국내주식을
 * 영웅문 OCX 방식으로 쓰려면 고객이 %APPDATA% 의 파일을 직접 지우는 수밖에 없었다.
 *
 * §178 — main 이 채널을 열어 주지 않은 실행(브라우저 dev · 구버전 preload)에서는
 * 이 줄 자체를 그리지 않는다. 이미 설치돼 있으면 상태만 적고 버튼은 안 그린다.
 */
function KiwoomOcxRow() {
  const api = typeof window !== 'undefined' ? window.electronAPI : undefined
  const [status, setStatus] = useState<OcxStatus | null>(null)
  const [busy, setBusy] = useState(false)
  // 방금 누른 결과 — `no-source` 면 상태 조회가 늦어도 바로 내려받기 자리를 준다(조각 ㋙″).
  const [lastResult, setLastResult] = useState<OcxSetupResult | null>(null)

  useEffect(() => {
    if (!canAskOcxSetup(api)) return
    let alive = true
    void api?.getOcxStatus?.()
      .then((s) => { if (alive) setStatus(s) })
      .catch(() => { if (alive) setStatus(null) })
    return () => { alive = false }
  }, [api])

  if (!canAskOcxSetup(api)) return null

  const run = async () => {
    setBusy(true)
    try {
      const r = (await api?.setupOcxAgain?.()) ?? null
      setLastResult(r)
      if (r?.ok) toastSuccess(ocxSetupResultText(r))
      else toastError(ocxSetupResultText(r))
      const next = await api?.getOcxStatus?.()
      setStatus(next ?? null)
    } catch (e) {
      toastError(ocxSetupThrowText(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Row label="국내주식 연결" help="키움 OpenAPI+(영웅문 OCX) 모듈. 미국주식·코인은 이 설치 없이 사용합니다.">
      <div className="flex-1 min-w-0">
        <div className="text-xxs text-slate-400 leading-tight break-keep">{ocxStatusText(status)}</div>
        {canRetryOcxSetup(status) && (
          <button type="button" onClick={() => void run()} disabled={busy}
            className="mt-1 px-3 py-1 rounded-md text-xxs font-semibold bg-navy-800 border border-navy-600 text-slate-300 hover:border-alpha-500/60 disabled:opacity-50 transition-colors"
          >{busy ? '설치 중…' : '🔌 설치 다시 시도'}</button>
        )}
        {/* 조각 ㋙″ — 설치본이 PC 에 없으면 다시 눌러도 같은 자리다. 다음에 할 일을 준다.
            링크는 앱이 증권사 '?' 가이드에서 이미 쓰는 공식 주소를 그대로 재사용한다(§178). */}
        {needsOcxDownload(status, lastResult) && canOpenOcxDownload(api) && (
          <div className="mt-1">
            <div className="text-xxs text-slate-500 leading-tight break-keep">{ocxDownloadHintText()}</div>
            <button type="button" onClick={() => api?.openExternal?.(OCX_DOWNLOAD_URL)}
              className="mt-1 px-3 py-1 rounded-md text-xxs font-semibold bg-navy-800 border border-alpha-500/50 text-alpha-300 hover:border-alpha-500 transition-colors"
            >⬇ 키움 OpenAPI+ 내려받기</button>
          </div>
        )}
      </div>
    </Row>
  )
}

export default function EnvSettingsModal() {
  const { settings, setShowEnvModal, saveSettings, resetSettings } = useEnvSettingsStore()
  const close = () => setShowEnvModal(false)

  /* ★「색상모드」의 정본은 `useAccessibilityStore.theme` 다(조각 `ᵈʳᵛ-ᵉⁿᵛᵈⁱˢᵖᶜˡʳ`)★
     `settings.colorMode` 는 이 모달의 편집 버퍼가 남긴 그림자일 뿐이라, 열 때는
     ★실제 테마★ 로 버튼을 세운다 — 「⚙ 설정」에서 라이트로 바꿔 둔 고객이 여기서
     ⟪다크모드⟫ 가 켜진 것을 보고 [적용]을 눌러 화면이 되돌아가는 일을 막는다. */
  const theme = useAccessibilityStore((s) => s.theme)
  const setTheme = useAccessibilityStore((s) => s.setTheme)
  const fontScale = useAccessibilityStore((s) => s.fontScale)

  // 로컬 편집 버퍼 — [적용] 눌러야 저장(취소 시 원복)
  const [draft, setDraft] = useState<EnvSettings>({ ...settings, colorMode: envColorModeOf(theme) })
  const set = <K extends keyof EnvSettings>(k: K, v: EnvSettings[K]) => setDraft((d) => ({ ...d, [k]: v }))

  // 회차별 매도 탭(2줄) — UI 재현(전 회차 공통값 편집)
  const [activeTier, setActiveTier] = useState(1)

  /* ★조각 ᵈʳᵛ-m²ᵇ★ 「초 간격」 두 칸은 상한이 없는데(`max` 속성 0건) 그 값을 전략 폼을
     거치지 않고 그대로 싣는 화면이 셋 있다(조건검색식 등록·이미지 제안·AI 추천). 백엔드는
     `ge=0, le=3600` 이라 여기에 7200 을 적어 두면 그 셋에서 **422** 가 떨어졌고, 고객은
     환경설정을 고쳐야 한다는 것을 알 길이 없었다. 값이 새는 곳은 여기 하나이므로
     여기서 막는다 — 모달 셋은 한 줄도 안 바꾼다. */
  const rejectNotes = envSplitIntervalNotes(draft)

  /* ★조각 `ᵈʳᵛ-ᵉⁿᵛˢᵖᶜⁿᵗ`(2026-10-08)★ 「회」 두 칸도 상·하한이 없는데(`max`·`min` 0건)
     위 셋은 그 값을 `clamp(…, 1, 20)` 로 **말없이 고쳐서** 싣는다
     (`RegisterConfirmModal.tsx:204`·`206` 등) — 「50」 을 적어 둔 고객에게 ★20회★ 가,
     빈칸으로 둔 고객에게 ★1회★ 가 등록됐고 그 사실을 적는 자리가 ★0곳★ 이었다.
     ★간격 칸과 달리 [적용]은 막지 않는다★ 서버가 거절하는 것이 아니라 등록은 되고 수만
     달라지므로, 막으면 ⟪될 일을 못 하게⟫ 된다. 이 상자는 말만 한다. */
  const countNotes = envSplitCountNotes(draft)

  /* ★조각 `ᵈʳᵛ-ᵉⁿᵛᵉˣᵗᵖᶜᵗ`(2026-10-08)★ 「목표선」·「손절선」 두 칸도 상·하한이 없는데
     위 셋은 그 값을 `clamp(… || 5|7, 0.1, 100)` 로 **말없이 고쳐서** 싣는다
     (`RegisterConfirmModal.tsx:132`·`133` 등). 여기는 ★「회」 칸보다 무겁다★ —
     ⑴ 「0」 을 적어 ⟪끄려 한⟫ 고객에게 ⟪켜진 5%·7%⟫ 가 실리고(`0` 이 falsy 라 기본값으로
     떨어진다) ⑵ 손절선 안내가 「평균단가 대비 **-N%**」 라 빼기를 같이 적기 쉬운데 「-3」 은
     기본값으로 안 떨어지고 `clamp(-3, 0.1, 100)` = **0.1** 이 된다 ⟹ -0.1% 에 전량 손절.
     ★백엔드는 이 두 칸에 상·하한이 0건이다★(`scheduled_strategy.py:115`·`116`) — 즉 서버
     거절이 아니라 ⟪이 세 화면 자신이⟫ 고치는 것이므로 [적용]은 막지 않고 말만 한다. */
  const exitNotes = envExitPctNotes(draft)

  /* ★조각 `ᵈʳᵛ-ᵉⁿᵛᵗᵒᵗᶜᵃᵖ`(2026-10-08)★ 「총 매수금액 제한」 칸은 위 칸들과 다른 꼴로
     조용하다 — ⟪말없이 고쳐져 실리는⟫ 것이 아니라 ★실리는 자리가 아예 0곳★ 이다.
     저장소 밖에서 `totalBuyLimit` 를 읽는 코드가 0건이고(전략 폼·세 경로·백엔드 설정
     모델·엔진 전부) 바로 아래 이웃 칸 `perStockBuyLimit` 은 일곱 화면이 읽는다.
     placeholder 가 「0 (무제한)」 이라 ⟪0 이 아닌 수 = 한도가 걸린다⟫ 로 읽히는데
     매수 총액은 그 수와 무관하게 쌓였고, 그 사실을 적는 자리가 0곳이었다.
     ★한도를 여기서 만들지 않는다★ 총액 한도는 서버가 투입액 합을 세야 하는 일이고
     ⟪돈이 나가는 자리⟫ 라 사람의 판단이다 — 이 상자는 말만 한다. */
  const totalCapNotes = envTotalBuyLimitNotes(draft)

  /* ★조각 `ᵈʳᵛ-ᵉⁿᵛᵈᵉᵃᵈᵗᵒᵍ`(2026-10-08)★ 「기본설정」의 토글 둘은 위 칸들과 또 다른 꼴로
     조용하다 — ⟪읽는 자리가 0곳⟫ 인데 ★기본값이 둘 다 켜짐★ 이다. 이 상자는 말만 한다 —
     소리를 울리게 하는 것은 별도 조각이고, 주문 확인창을 ⟪끄게⟫ 만드는 것은 실자금 주문
     앞의 마지막 문이라 사람이 정할 몫이다.
     ★근거는 `lib/envBasicToggleEntry.ts` 맨 앞에 전부 써 두었다★ — 그 한 벌을 지키는
     시험(`envBasicToggleEntry.test.ts`)이 그 말이 지금도 사실인가를 소스로 다시 센다. */

  const basicToggleNotes = envBasicToggleNotes(draft)

  /* ★조각 `ᵈʳᵛ-ᵉⁿᵛᶜᵒⁿˢᵉᶜ`(2026-10-09)★ 「매수전력 설정 › 연속 차수 매수금지」 도 위 토글
     둘과 같은 줌— ⟪읽는 자리가 0곳⟫ 이다. 전략 폼이 이 값으로 「연」 단추의 색을
     가르기만 하고(`StrategyForm.tsx:518`) 뒱록 페이로드에 들어가는 자리가 0곳이고,
     예약전략 엔진은 「하락폭」 하나로만 다음 차수를 가른다(`_dca_should_add`).
     ★기능을 여기서 만들지 않는다★ ⟪무엇을 연속으로 볼 것인가⟫ 를 정해 엔진의
     매수 판정에 문을 더 세우는 일은 ⟪돈이 나가는 자리⟫ 라 사람이 정할 못이다 —
     이 상자는 말만 한다. 근거는 `lib/envConsecutiveTierEntry.ts` 맨 앞에 전부 쓰였다. */
  const consecutiveTierNotes = envConsecutiveTierNotes(draft)

  /* ★조각 `ᵈʳᵛ-ʰˢᶠʳᵃᶜ`(2026-10-09)★ 위 「목표선」 행의 「보유수량」 셀렉트는 네 값을
     고르게 하는데 ⟪25 냐 75 냐⟫ 가 서버로 가는 자리는 0곳이다 — 폼은 그 칸으로
     `half_sell_pct` 의 ⟪켜짐/꺼짐⟫ 만 가르고(`StrategyForm.tsx:649`), 엔진
     `_execute_half_sell` 은 언제나 `int(total / 2)` 를 판다. ⟹ 25%·75% 를 고른 고객은
     적어 둔 것과 ★다른 수량★ 이 나가는데 그 사실을 적는 자리가 0곳이었다.
     ★수는 ⟪실리는 목표선⟫ 으로 묻는다★ `envSentExitPct` 한 벌 — 세 등록 경로의
     `clamp(…||5, 0.1, 100)` 과 같은 결과다(원값으로 묻으면 빈칸인 고객에게 침묵한다).
     ★엔진을 여기서 고치지 않는다★ `total / 2` 는 ⟪실계좌에서 나가는 수량⟫ 이고
     선택지를 둘로 줄이는 쪽이 맞을 수도 있어 사람이 정할 몫이다 — 이 상자는 말만 한다.
     근거는 `lib/envHoldQtyFractionNote.ts` 맨 앞에 전부 써 두었다. */
  const holdQtyFractionNotes = envHoldQtyFractionNotes(
    draft,
    envSentExitPct(draft.targetPct, ENV_EXIT_PCT.targetFallback),
  )

  /** 말만 하는 상자에 들어갈 줄 — ⟪막힌 것⟫(위 경고)과 섞지 않는다. */
  /* ★「글꼴」은 포갤 수 없어 배선하지 않는다 — 대신 말한다(조각 `ᵈʳᵛ-ᵉⁿᵛᵈⁱˢᵖᶜˡʳ`)★
     구 알파 세 낱말(선명·보통·크게)과 실제 네 단계(보통 100%·크게 115%·아주 크게
     130%·최대 145%)는 1:1 이 아니고 `선명` 은 크기가 아니다. 기본값인 고객에게는
     0픽셀이다. 「색상모드」는 이제 실제로 바뀌므로 할 말이 0줄이다. */
  const fontModeNotes = envFontModeNotes(draft, fontScale)

  const silentNotes = [...totalCapNotes, ...countNotes, ...exitNotes, ...holdQtyFractionNotes, ...consecutiveTierNotes, ...basicToggleNotes, ...fontModeNotes]

  const apply = () => {
    if (rejectNotes.length > 0) {
      toastError(splitBoldParts(rejectNotes[0]).map((part) => part.text).join(''))
      return
    }
    saveSettings(draft)
    /* ★「색상모드」를 실제로 적용한다(조각 `ᵈʳᵛ-ᵉⁿᵛᵈⁱˢᵖᶜˡʳ`)★ 모르는 값이면 `null` 이고
       그때는 테마를 건드리지 않는다 — 옛 저장본이 고객 화면을 멋대로 바꾸지 않는다. */
    const nextTheme = envColorModeTheme(draft.colorMode)
    if (nextTheme && nextTheme !== theme) setTheme(nextTheme)
    toastSuccess('새로운 환경이 설정되었습니다')
    close()
  }
  const doReset = () => {
    resetSettings()
    setDraft(DEFAULT_ENV_SETTINGS)
    /* ★[초기화]도 화면에 닿는다★ 버튼만 다크로 세우고 화면은 라이트로 남기면
       ⟪켜진 값⟫ 과 ⟪보이는 화면⟫ 이 갈라진다 — 기본값(다크모드)을 실제로 적용한다. */
    const resetTheme = envColorModeTheme(DEFAULT_ENV_SETTINGS.colorMode)
    if (resetTheme && resetTheme !== theme) setTheme(resetTheme)
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={close} />

      {/* ★조각 ㋿⁷³★ 상자 폭도 rem 이어야 한다. `w-[760px]` 고정이던 시절엔 안쪽 `px-6`·
          `gap-x-6` 만 rem 이라 배율을 올릴수록 한 열이 **좁아졌다**(343 → 335.6 → 330.2 →
          324.8px). 라벨은 rem 이라 104 → 150.8px 로 커지니 컨트롤 몫이 239 → 174px 로 깎여,
          145% 에서 `분할매수/분할매도` 간격 칸이 shrink 로 87 → 37.03px 까지 쭈그러들어
          값 `600` 이 **37px 잘렸다**(130% 에서도 15px). `글꼴` 3버튼 행은 2px 넘쳤다.
          47.5rem = 100% 에서 정확히 760px 이라 **기본 배율 화면은 한 픽셀도 안 바뀐다**.
          배율을 올리면 상자가 874 → 988 → 1102px 로 같이 커져 한 열이 392.6 → 444.2 →
          495.8px 로 **늘어난다** — 4배율 전부 잘림 0 · 행넘침 0 · 화면밖 0(창 1280).
          `92vw` 는 1280 보다 좁은 창을 위한 보험이다. 백테스트 모달(`c670145bc`)과 같은 길. */}
      <div className="relative z-10 w-[min(47.5rem,92vw)] max-h-[92vh] flex flex-col bg-navy-900 border border-navy-700 rounded-2xl shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-3.5 border-b border-navy-700 shrink-0">
          <h2 className="text-base font-bold text-bright">환경설정</h2>
          <button onClick={close}
            className="w-8 h-8 flex items-center justify-center rounded-full text-slate-500 hover:text-slate-200 hover:bg-navy-700 transition-colors">✕</button>
        </div>

        {/* Body — 2단 그리드 */}
        <div className="flex-1 overflow-auto px-6 py-4 grid grid-cols-2 gap-x-6 gap-y-5">
          {/* ── 좌열 ─────────────────────────────────────────── */}
          <div className="space-y-5">
            {/* 매수금 제한설정 */}
            <section>
              <SectionTitle>매수금 제한설정 <Help text="전체·종목당 최대 매수 금액을 제한" /></SectionTitle>
              <div className="space-y-1.5">
                <Row label="총 매수금액 제한">
                  <input type="number" step="100000" value={draft.totalBuyLimit} placeholder="0 (무제한)"
                    onChange={(e) => set('totalBuyLimit', e.target.value)} className={`${inputCls} flex-1`} />
                  <span className="text-xxs text-slate-500 shrink-0">원</span>
                </Row>
                <Row label="종목당 매수금액 제한">
                  <input type="number" step="100000" value={draft.perStockBuyLimit} placeholder="0 (무제한)"
                    onChange={(e) => set('perStockBuyLimit', e.target.value)} className={`${inputCls} flex-1`} />
                  <span className="text-xxs text-slate-500 shrink-0">원</span>
                </Row>
              </div>
            </section>

            {/* 매수전략 설정 */}
            <section>
              <SectionTitle>매수전략 설정</SectionTitle>
              <div className="space-y-1.5">
                <Row label="하락폭">
                  <select value={draft.dropPct} onChange={(e) => set('dropPct', e.target.value)} className={`${selCls} flex-1`}>
                    {['0.5', '1.0', '2.0', '3.0', '5.0', '7.0', '10.0'].map((v) => <option key={v} value={v}>-{v}%</option>)}
                  </select>
                </Row>
                <Row label="배수">
                  <select value={draft.multiplier} onChange={(e) => set('multiplier', e.target.value)} className={`${selCls} flex-1`}>
                    {['1', '2', '3', '4', '5'].map((v) => <option key={v} value={v}>{v}배수</option>)}
                  </select>
                </Row>
                <Row label="회차">
                  <select value={String(draft.maxTiers)} onChange={(e) => set('maxTiers', Number(e.target.value))} className={`${selCls} flex-1`}>
                    {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((v) => <option key={v} value={v}>{v}차</option>)}
                  </select>
                </Row>
                <Row label="연속 차수 매수금지">
                  <ToggleBtn on={draft.blockConsecutive} onClick={() => set('blockConsecutive', !draft.blockConsecutive)}>
                    {draft.blockConsecutive ? '사용' : '미사용'}
                  </ToggleBtn>
                </Row>
              </div>
            </section>

            {/* 시스템매매설정 */}
            <section>
              <SectionTitle>시스템매매설정</SectionTitle>
              <div className="space-y-1.5">
                <Row label="전략 모드" help="전략 실행/정지 기본 상태">
                  <select value={draft.strategyMode} onChange={(e) => set('strategyMode', e.target.value as EnvSettings['strategyMode'])} className={`${selCls} flex-1`}>
                    <option value="실행">실행</option>
                    <option value="정지">정지</option>
                  </select>
                </Row>
                <Row label="AI 모드" help="AI 추천 포착/정지">
                  <select value={draft.aiMode} onChange={(e) => set('aiMode', e.target.value as EnvSettings['aiMode'])} className={`${selCls} flex-1`}>
                    <option value="포착">포착</option>
                    <option value="정지">정지</option>
                  </select>
                </Row>
                <Row label="추천 종목수 제한" help="AI 추천을 몇 종목까지 받을지">
                  <input type="number" step="1" value={draft.recommendLimit}
                    onChange={(e) => set('recommendLimit', e.target.value)} className={`${inputCls} flex-1`} />
                  <span className="text-xxs text-slate-500 shrink-0">개</span>
                </Row>
              </div>
            </section>
          </div>

          {/* ── 우열 ─────────────────────────────────────────── */}
          <div className="space-y-5">
            {/* 회차별 매도전략 설정 */}
            <section>
              <SectionTitle>회차별 매도전략 설정</SectionTitle>
              {/* 회차 탭 2줄 [1~5][6~10] (활성 크림슨) */}
              <div className="space-y-1 mb-2">
                {[[1, 2, 3, 4, 5], [6, 7, 8, 9, 10]].map((rowTiers, ri) => (
                  <div key={ri} className="flex gap-1">
                    {rowTiers.map((n) => (
                      <button key={n} type="button" onClick={() => setActiveTier(n)}
                        className={`flex-1 py-1 rounded-md text-xxs font-semibold ${activeTier === n ? 'bg-alpha-500 text-white' : 'bg-navy-800 border border-navy-600 text-slate-400 hover:border-alpha-500/60'}`}>{n}차</button>
                    ))}
                  </div>
                ))}
              </div>
              <div className="text-[0.625rem] text-slate-500 mb-2">현재 전 회차 공통 적용 — 회차별 개별저장은 후속</div>
              <div className="space-y-1.5">
                <Row label="목표선">
                  <input type="number" step="0.5" min={0} max={ENV_EXIT_PCT.max} value={draft.targetPct} onChange={(e) => set('targetPct', e.target.value)}
                    className={`${inputCls} w-[4.5rem] text-profit`} />
                  <span className="text-xxs text-slate-500">%</span>
                  <select value={draft.holdQty} onChange={(e) => set('holdQty', e.target.value)} className={`${selCls} ml-auto w-[92px]`}
                    title="보유수량 (100 미만이면 절반익절)">
                    {['100', '75', '50', '25'].map((v) => <option key={v} value={v}>{v}%</option>)}
                  </select>
                </Row>
                <Row label="보유선">
                  <select value={draft.holdLineMode} onChange={(e) => set('holdLineMode', e.target.value as EnvSettings['holdLineMode'])} className={`${selCls} flex-1`}>
                    <option value="목표가보유선">목표가보유</option>
                    <option value="손절선사용">손절선사용</option>
                  </select>
                  <ToggleBtn on={draft.holdLineDone} onClick={() => set('holdLineDone', !draft.holdLineDone)}>완</ToggleBtn>
                </Row>
                <Row label="분할매수">
                  <input type="number" step="1" min={FORM_SAVE_SPLIT_COUNT.min} max={FORM_SAVE_SPLIT_COUNT.max} value={draft.splitBuyCount} onChange={(e) => set('splitBuyCount', e.target.value)} className={`${inputCls} w-[3.25rem]`} />
                  <span className="text-xxs text-slate-500">회</span>
                  <input type="number" step="1" value={draft.splitBuyInterval} onChange={(e) => set('splitBuyInterval', e.target.value)} className={`${inputCls} w-[3.75rem]`} />
                  <span className="text-xxs text-slate-500">초 간격</span>
                </Row>
                <Row label="분할매도">
                  <input type="number" step="1" min={FORM_SAVE_SPLIT_COUNT.min} max={FORM_SAVE_SPLIT_COUNT.max} value={draft.splitSellCount} onChange={(e) => set('splitSellCount', e.target.value)} className={`${inputCls} w-[3.25rem]`} />
                  <span className="text-xxs text-slate-500">회</span>
                  <input type="number" step="1" value={draft.splitSellInterval} onChange={(e) => set('splitSellInterval', e.target.value)} className={`${inputCls} w-[3.75rem]`} />
                  <span className="text-xxs text-slate-500">초 간격</span>
                </Row>
                <Row label="손절선" help="(최종매수 후) 평균단가 대비 -N% 손절">
                  <input type="number" step="0.5" min={0} max={ENV_EXIT_PCT.max} value={draft.stopLossPct} onChange={(e) => set('stopLossPct', e.target.value)}
                    className={`${inputCls} w-[4.5rem] text-loss`} />
                  <span className="text-xxs text-slate-500">%</span>
                </Row>
                {/* 반복매매 + 최대 반복 횟수 — ★조각 `ᵈʳᵛ-ʳᶜʸᶜᵉⁿᵛ`(2026-10-08)★
                    `recursive` 는 저장소 타입에 진작부터 있었고 그 값을 읽어 전략을
                    등록하는 화면이 ★넷★ 인데(`StrategyForm`·`RegisterConfirmModal`·
                    `ImageProposeModal`·`AIRecommendations`) ⟪이 모달에 칸이 0개⟫ 였다 —
                    즉 저장값이 기본 `사용안함` 에서 영원히 움직이지 않았고, 뒤 셋에는
                    반복매매 컨트롤이 따로도 0개라 그 세 경로로 등록한 고객은 반복매매를
                    켤 길이 ★0곳★ 이었다. 한도 칸은 타입에조차 0개여서 전략 폼의 그 칸이
                    열 때마다 빈칸(=무제한)으로 돌아갔다.
                    ★기본값을 안 바꿨다★ `사용안함` 그대로다 — 켜지 않은 고객의 등록은
                    어제와 한 바이트도 같다(§178). */}
                <Row label="반복매매" help="청산 후 만료 전까지 자동으로 다시 시작합니다. 전략 등록 폼의 기본값이자 조건검색식 등록·이미지 제안·AI 추천이 그대로 싣는 값입니다.">
                  <select value={draft.recursive} onChange={(e) => set('recursive', e.target.value as EnvSettings['recursive'])}
                    className={`${selCls} flex-1`}>
                    <option value="사용안함">사용안함</option>
                    <option value="사용">사용</option>
                  </select>
                </Row>
                {/* ★켠 고객에게만 보인다★ 꺼 둔 화면은 이 행이 0픽셀이다 — 등록도 그때는
                    0 을 고정으로 싣는다(`envSentRecursiveMaxCycles`). 옆 한 줄은 ⟪적은
                    값⟫ 이 아니라 ★실리는 값★ 을 말한다(전략 폼의 같은 자리와 한 벌). */}
                {envSentRecursive(draft) && (
                  <Row label="최대 반복 횟수" help={envRecursiveMaxHelp()}>
                    <input type="number" step="1" min={0} max={100}
                      value={draft.recursiveMaxCycles ?? ''} onChange={(e) => set('recursiveMaxCycles', e.target.value)}
                      placeholder="0" className={`${inputCls} w-[3.75rem]`} />
                    <span className="text-xxs text-slate-500">회</span>
                    <span className="text-xxs text-slate-500">{envRecursiveSentLabel(draft)}</span>
                  </Row>
                )}
              </div>
            </section>

            {/* 기본설정 */}
            <section>
              <SectionTitle>기본설정</SectionTitle>
              <div className="space-y-1.5">
                <Row label="알림설정">
                  <ToggleBtn on={draft.alertSound} onClick={() => set('alertSound', !draft.alertSound)}>소리</ToggleBtn>
                </Row>
                <Row label="주문확인">
                  <ToggleBtn on={draft.orderConfirm} onClick={() => set('orderConfirm', !draft.orderConfirm)}>사용</ToggleBtn>
                </Row>
                <Row label="글꼴">
                  <div className="flex gap-1">
                    {(['선명', '보통', '크게'] as FontMode[]).map((f) => (
                      <ToggleBtn key={f} on={draft.fontMode === f} onClick={() => set('fontMode', f)}>{f}</ToggleBtn>
                    ))}
                  </div>
                </Row>
                <Row label="색상모드">
                  <div className="flex gap-1">
                    {(['다크모드', '라이트모드'] as ColorMode[]).map((c) => (
                      <ToggleBtn key={c} on={draft.colorMode === c} onClick={() => set('colorMode', c)}>{c}</ToggleBtn>
                    ))}
                  </div>
                </Row>
                <KiwoomOcxRow />
              </div>
            </section>
          </div>
        </div>

        {/* 서버가 거절할 값이면 누르기 전에 말한다 — 이 상자가 뜨면 [적용]은 막힌다. */}
        {rejectNotes.length > 0 && (
          <ul className="mx-6 mb-3 bg-warn/10 border-2 border-warn/30 rounded-md px-2.5 py-1.5 text-xxs text-warn font-medium leading-relaxed space-y-1 shrink-0">
            {rejectNotes.map((n) => (
              <li key={n}>
                {splitBoldParts(n).map((part, i) => (
                  part.bold ? <b key={i}>{part.text}</b> : <span key={i}>{part.text}</span>
                ))}
              </li>
            ))}
          </ul>
        )}

        {/* ★말만 하는 상자★ 적은 값과 ⟪실리는 값⟫ 이 다를 때만 선다 — [적용]은 안 막는다.
            위 경고 상자(서버 거절)와 색을 달리해 ⟪막힌 것⟫ 과 ⟪달라지는 것⟫ 을 가른다. */}
        {silentNotes.length > 0 && (
          <ul className="mx-6 mb-3 bg-navy-800/60 border border-navy-600 rounded-md px-2.5 py-1.5 text-xxs text-slate-300 font-medium leading-relaxed space-y-1 shrink-0">
            {silentNotes.map((n) => (
              <li key={n}>
                {splitBoldParts(n).map((part, i) => (
                  part.bold ? <b key={i} className="text-slate-100">{part.text}</b> : <span key={i}>{part.text}</span>
                ))}
              </li>
            ))}
          </ul>
        )}

        {/* Footer — 우측 [적용] 크림슨 */}
        <div className="flex items-center justify-between px-6 py-3.5 border-t border-navy-700 bg-navy-950/50 shrink-0">
          <button onClick={doReset}
            className="px-3 py-2 text-xxs text-slate-500 hover:text-slate-300 transition-colors">🔄 기본값으로 초기화</button>
          <div className="flex items-center gap-2">
            <button onClick={close}
              className="px-5 py-2 text-xs rounded-lg bg-navy-800 hover:bg-navy-700 border border-navy-600 text-slate-300 transition-colors">취소</button>
            <button onClick={apply} disabled={rejectNotes.length > 0}
              title={rejectNotes.length > 0 ? '서버가 거절할 값이 적혀 있습니다 — 위 안내를 먼저 고쳐 주세요.' : undefined}
              className={`px-6 py-2 text-xs font-bold rounded-lg text-white transition-colors ${rejectNotes.length > 0 ? 'bg-navy-700 cursor-not-allowed opacity-60' : 'bg-alpha-500 hover:bg-alpha-600'}`}>적용</button>
          </div>
        </div>
      </div>
    </div>
  )
}
