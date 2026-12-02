/**
 * InstanceAddModal — 멀티 인스턴스 추가 모달 (2026-07 계층형 브로커 선택으로 재구성)
 *
 * 사용자가 새 증권사/거래소 인스턴스를 추가하는 폼.
 * 대분류→소분류→거래소→로그인방식 선택은 공용 <BrokerPicker/> 가 담당한다.
 * 회장님 지시: 처음부터 앱키/시크릿을 요구하지 않는다 — 로그인 방식을 고른 뒤,
 * 그 방식이 needsKey=true 일 때만 키 입력 필드를 노출한다.
 * 완료 시 useAppStore.addInstance() 호출 후 닫힘.
 */

import { useEffect, useRef, useState } from 'react'
import { useAppStore } from '../../store/useAppStore'
import type { TradingInstance, AssetClass } from '../../types'
import { BROKERS } from '../../types'
import { createInstance, fetchMyLicense, getAuthToken, getCryptoBalance, type MyLicenseInfo } from '../../api/backend'
import BrokerPicker, {
  EMPTY_SELECTION,
  type BrokerSelection,
} from '../common/BrokerPicker'
import { LOGIN_METHODS } from '../../lib/brokerCatalog'
import { paperModeInfo, isAlwaysPaperBroker } from '../../lib/paperMode'
import {
  canVerifyOnCreate,
  connectButtonLabel,
  localOnlyVerdict,
  unverifiedVerdict,
  verdictFromCryptoBalance,
  verdictFromCryptoBalanceError,
  type ConnectVerdict,
} from '../../lib/connectCheck'
import {
  applyCoinBalanceOutcomes, outcomeFromCryptoBalance, succeededOutcomeIds,
} from '../../lib/coinBalanceStorePatch'
import { defaultInstanceName } from '../../lib/instanceDefaultName'
import { apiErrorText } from '../../lib/apiErrorText'
import { instanceAddLicenseNotice } from '../../lib/instanceAddLicenseNotice'
import { brokerKeyToSend, brokerKeyPasteNotes } from '../../lib/brokerKeyPaste'

export default function InstanceAddModal() {
  const { addInstance, setShowInstanceAddModal } = useAppStore()

  // ── 폼 상태 ────────────────────────────────────────────────────────────────
  const [sel, setSel] = useState<BrokerSelection>(EMPTY_SELECTION)
  const [apiKey, setApiKey] = useState('')
  const [apiSecret, setApiSecret] = useState('')
  const [isMock, setIsMock] = useState(false)
  // v16 — 자동 시작 토글
  const [autoStart, setAutoStart] = useState<boolean>(true)

  /** ★치기 전에 읽는다 — 등급 제약(2026-10-03 · 조각 `ᵈʳᵛ-ⁱⁿˢᵗᵃᵈᵈᵍᵃᵗᵉ`)★
   *  이 폼은 백엔드가 계좌 등록을 막는 세 문(자산군·모의전용·개수)을 ★0자★ 로
   *  두어, 고객이 증권사에서 App Key·Secret 을 받아 붙여넣은 ★뒤에야★ 「쓸 수
   *  없습니다」를 읽었다. 규칙·글자는 `lib/instanceAddLicenseNotice` 한 벌이고
   *  그 한 벌은 「내 라이선스」(`myLicenseView`)에 되묻는다 — 새 낱말 0개.
   *  ★실패는 삼킨다(§178)★ 못 읽은 회는 `null` → 상자가 ★0픽셀★ 이라 고침 전과
   *  같다. 라이선스를 못 읽었다는 사유는 이 창이 할 말이 아니다(「내 라이선스」가 한다). */
  const [license, setLicense] = useState<MyLicenseInfo | null>(null)
  useEffect(() => {
    let alive = true
    fetchMyLicense()
      .then((dto) => { if (alive) setLicense(dto) })
      .catch(() => { if (alive) setLicense(null) })
    return () => { alive = false }
  }, [])
  const licenseNotice = instanceAddLicenseNotice(license)

  const [step, setStep] = useState<'form' | 'testing' | 'success' | 'error'>(
    'form',
  )
  const [errorMsg, setErrorMsg] = useState('')
  // ★[연결 테스트] 가 실제로 확인한 것★ 종전에는 등록 200 을 그대로 「연결 테스트
  //   성공」이라 적었는데, `POST /api/instances` 는 증권사·거래소에 붙지 않는다
  //   (connectCheck.ts 실측). 이제 확인된 것만 확인됐다고 말한다.
  const [verdict, setVerdict] = useState<ConnectVerdict | null>(null)
  const backendIdRef = useRef<number | null>(null)
  /** 등록 직후 읽은 `crypto-balance` 응답 원문 — **계좌 줄에 얹을 근거**다.
   *  ★왜 들고 있나(2026-09-12 조각 ᵃ²ᵇ¹)★ 종전에는 이 응답을 판정 문구로만 쓰고
   *  버렸다. 그런데 계좌가 스토어에 들어가는 것은 [추가] 를 누르는 `handleAdd`
   *  시점이라, 그때 얹지 않으면 방금 「예수금 …원을 읽었습니다」라고 말한 계좌가
   *  계좌 목록에서 `totalAsset 0` · 플래그 0개 — 「아직 못 받음」으로 선다.
   *  ★둘째 계좌는 다시 물어볼 사람도 없다★ `useInstanceHydrate` 는 매매 화면
   *  **마운트 때 한 번만** 도는 훅인데, 이 모달을 여는 고객은 이미 그 화면 안에 있다.
   *  `undefined` = 코인 실계좌가 아니라 **묻지 않았다**(그때는 아무 말도 하지 않는다). */
  const balanceRef = useRef<{ total_eval_krw?: number | null; reason?: string | null } | null | undefined>(undefined)

  // ── 선택 파생값 ────────────────────────────────────────────────────────────
  const selectedBroker = BROKERS.find((b) => b.id === sel.brokerId)
  const loginMethod = sel.loginMethod ? LOGIN_METHODS[sel.loginMethod] : null
  // 모의투자를 켰을 때 이 자산군이 **실제로 무엇에 붙는지**(백엔드 실측 기준).
  // 종전엔 `needsSecret = needsKey && !isMock` 이라 모의를 켜면 Secret 칸이 사라졌는데,
  // 국내주식 OpenAPI·해외주식·코인 글로벌은 모의(모의서버/페이퍼/테스트넷)도 시크릿을
  // 쓴다 — 넣을 자리가 없어 백엔드가 조용히 로컬 목으로 떨어졌다. paperMode.ts 참고.
  // ★토글과 무관하게 늘 가상체결인 브로커가 있다(BACKLOG ㋐-2ᵃ¹ᵃ‴¹ᵐ¹)★ `mock` 은
  // 백엔드가 `broker_type` 만 보고 `MockBroker` 로 보낸다 — 토글을 끄면 `needsKey` 가
  // 켜져 있지도 않은 앱키를 받으러 가라고 시키게 된다(§178).
  const alwaysPaper = isAlwaysPaperBroker(sel.assetClass, sel.brokerId)
  // ★이 등록이 «실제로» 모의인가★ 토글만 보면 `mock` 계좌에 「입력하신 앱키/시크릿이
  //   증권사에서 통하는지…」 같은, 넣지도 않은 것을 말하는 문구가 나간다(§178).
  const effectiveMock = isMock || alwaysPaper
  const paper = effectiveMock ? paperModeInfo(sel.assetClass, sel.loginMethod, sel.brokerId) : null
  const needsKey = paper ? paper.needsKey : (loginMethod?.needsKey ?? false)
  // OCX 안내 박스는 '연결방식이 OCX' 일 때만 — 모의라서 키가 면제된 경우와 섞지 않는다.
  const useOcx = !!loginMethod && !loginMethod.needsKey
  const needsSecret = paper ? paper.needsSecret : needsKey

  const selectionReady = !!sel.brokerId && !!sel.loginMethod
  const keyFilled = !needsKey || (!!apiKey.trim() && (!needsSecret || !!apiSecret.trim()))
  // ★공백은 화면에서 안 보인다★ 빈칸 가드는 `.trim()` 으로 세는데 보내는 값은 원본이라,
  //   줄바꿈이 따라온 키가 「입력했다」로 통과한 뒤 증권사에서 거절됐다. 말로 알린다.
  const pasteNotes = needsKey && loginMethod
    ? brokerKeyPasteNotes({
        keyLabel: loginMethod.keyLabel,
        secretLabel: loginMethod.secretLabel,
        apiKey,
        apiSecret,
        needsSecret,
      })
    : []

  // 인스턴스 이름은 입력칸 없이 자동 생성 (회장님 지시: 이름·계좌번호 입력칸 제거).
  //   예) "키움증권 실계좌", "바이비트 현물 실계좌". 거래소 미선택 시 임시명.
  // ★한 브랜드가 여러 시장에 연 계좌는 이름도 갈라야 한다(조각 ㋕)★ 예전 규칙
  // (`name.split(' ')[0]`)은 바이낸스 선물/현물·바이비트 선물/현물·한국투자 해외주식/
  // 선물옵션에 **글자까지 같은 이름**을 줬다. 배지가 없는 화면(오늘의 출발 모달·통합
  // 대시보드 표)에서는 그 둘을 구별할 방법이 없다. 규칙은 instanceDefaultName 로 옮겼다.
  const defaultName = defaultInstanceName(selectedBroker, effectiveMock)

  // ── 핸들러 ─────────────────────────────────────────────────────────────────
  const handleTest = async () => {
    if (!selectionReady) {
      setErrorMsg('연결 방식까지 선택하세요.')
      return
    }
    if (needsKey && (!apiKey.trim() || (needsSecret && !apiSecret.trim()))) {
      const kl = loginMethod?.keyLabel ?? 'App Key'
      setErrorMsg(`${kl} 를 입력하세요. 발급은 증권사/거래소 홈페이지에서.`)
      return
    }
    setErrorMsg('')
    setStep('testing')
    // 이 회차에 «물어봤는가» 를 처음부터 다시 센다 — 지난 회차의 답을 다음 계좌에
    // 얹지 않는다(§178: 다른 계좌의 잔고를 이 계좌의 값처럼 말하지 않는다).
    balanceRef.current = undefined

    const connectionType = loginMethod?.connectionType ?? 'openapi'

    // 백엔드 인증되어있으면 실제 인스턴스 생성 시도, 아니면 로컬 only
    if (getAuthToken()) {
      try {
        const created = await createInstance({
          name: defaultName,
          broker_type: sel.brokerId,
          account_no: '',
          // ★붙여넣기에 따라온 앞뒤 공백·줄바꿈을 떼어낸다★ 폰(`instance-add.tsx`)·
          //   「🔑 API 키 다시 넣기」가 이미 쓰는 그 규칙이고, 이 자리만 원본을 보냈다.
          //   서버도 키는 `.strip()` 하지 않아(`instances.py:414`) 그대로 암호화됐다.
          api_key: needsKey ? brokerKeyToSend(apiKey) : '',
          api_secret: needsKey ? brokerKeyToSend(apiSecret) : '',
          // ★실제로 도는 값을 적는다(§178)★ `mock` 은 토글이 꺼져 있어도 백엔드가
          //   `MockBroker` 로 보낸다 — `false` 로 저장하면 계좌 표에 「실계좌」가 뜬다.
          is_mock: effectiveMock,
          asset_class: sel.assetClass as AssetClass,
          connection_type: connectionType,
          auto_start: autoStart,
        })
        if (created?.id) backendIdRef.current = created.id
        // 코인 계좌는 여기서 **실제로** 확인할 수 있다 — 저장된 키로 잔고를 한 번
        // 읽어 본다(READ-ONLY · 주문 0건). 주식은 그런 경로가 없어 확인했다고
        // 말하지 않는다. connectCheck.ts 참고.
        if (created?.id && canVerifyOnCreate(sel.assetClass as AssetClass, effectiveMock)) {
          try {
            const resp = await getCryptoBalance(created.id)
            balanceRef.current = resp
            setVerdict(verdictFromCryptoBalance(resp))
          } catch (e) {
            // 확인에 실패해도 계좌는 이미 만들어졌다 — 없앤 척하지 않는다.
            // ★서버가 사유를 적어 보낸 회에는 그 문장을 앞에 세운다★ (`ᵈʳᵛ-h⁴ᵐ¹ᵍ`)
            //   종전에는 `e` 를 **받지도 않고** 버려서, 404·400·401·503 의 한국어
            //   `detail` 이 사라지고 늘 「API 키/시크릿과 IP 허용을 확인해 주세요」로만
            //   갔다 — 우리 서버가 못 한 회에 고객이 제 거래소 키를 뒤졌다.
            balanceRef.current = null
            setVerdict(verdictFromCryptoBalanceError(e))
          }
        } else {
          setVerdict(unverifiedVerdict(sel.assetClass as AssetClass, sel.loginMethod, effectiveMock))
        }
        setStep('success')
        return
      } catch (e) {
        // ㋕ᵈ: 실패 사유만 싣는다. `apiFetch` 는 `/api/instances → 400: {"detail":"…"}` 로
        //      던지는데 그 앞뒤(내부 경로·JSON 껍데기)는 고객이 읽을 말이 아니다.
        setErrorMsg(`계좌 등록 실패: ${apiErrorText(e, '잠시 후 다시 시도해주세요')}`)
        setStep('error')
        return
      }
    }

    // 백엔드 미인증 — 로컬 인스턴스만 추가 (UI 동작 보장)
    await new Promise((r) => setTimeout(r, 600))
    setVerdict(localOnlyVerdict())
    setStep('success')
  }

  const handleAdd = () => {
    const broker = BROKERS.find((b) => b.id === sel.brokerId)
    const newInstance: TradingInstance = {
      id: `inst_${Date.now()}`,
      backendId: backendIdRef.current ?? undefined,
      name: defaultName || (broker?.name ?? sel.brokerId),
      brokerType: sel.brokerId,
      brokerName: broker?.name ?? sel.brokerId,
      assetClass: sel.assetClass as AssetClass,
      accountNo: '',
      isMock: effectiveMock,
      status: 'stopped',
      totalAsset: 0,
      todayProfit: 0,
      todayProfitRate: 0,
      runningStrategies: 0,
      createdAt: new Date().toISOString(),
    }
    addInstance(newInstance)
    // ★등록 직후 읽은 그 답을 계좌 줄에 얹는다★ (2026-09-12 조각 ᵃ²ᵇ¹)
    //   얹는 규칙도 꺼내는 규칙도 여기 적지 않는다 — 하이드레이트·통합 대시보드
    //   폴링과 **같은 한 벌**(`coinBalanceStorePatch`)이다. 실패 회차는 금액을
    //   건드리지 않고 사유만 실어, 탭줄·표가 「지금 값이 아니다」라고 말한다.
    //   물어보지 않은 계좌(주식·선물옵션·모의)는 `undefined` 라 **아무 말도 안 한다**.
    if (balanceRef.current !== undefined) {
      const cur = useAppStore.getState().instances
      const outcomes = [outcomeFromCryptoBalance(newInstance.id, balanceRef.current)]
      const patched = applyCoinBalanceOutcomes(cur, outcomes)
      if (patched !== cur) useAppStore.getState().setInstances(patched)
      // 읽은 «시각» 도 같이 적는다(조각 ᵃ²ᵇ¹ᵇ) — 둘째 계좌를 만든 고객은 이미 매매
      // 화면 안이라, 통합 대시보드를 열기 전까지 이 값을 다시 물어볼 사람이 없다.
      useAppStore.getState().markCoinBalanceRead(succeededOutcomeIds(outcomes), Date.now())
      useAppStore.getState().recomputeDashboard?.()
    }
    setShowInstanceAddModal(false)
  }

  const handleClose = () => setShowInstanceAddModal(false)

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/70 backdrop-blur-sm"
        onClick={handleClose}
      />

      {/* Modal card */}
      {/* 상자 폭 — `30rem` 은 기본 배율에서 정확히 480px 이라 100% 화면은 한 픽셀도 안 바뀐다.
          고정 px 이면 큰글씨(접근성) 배율을 올릴 때 안쪽 `grid-cols-3` 한 칸이 오히려
          136.66 → 127.06px 로 **줄어들어** 증권사 이름이 두 줄로 갈라졌다(조각 ㋿⁷⁴ 실측,
          `_measure_instance.cjs`). rem 으로 두면 칸이 199.06px 로 늘어 한 줄을 지킨다.
          `92vw` 는 1280 보다 좁은 창을 위한 보험. 백테스트·환경설정 모달과 같은 방식이다. */}
      <div className="relative z-10 w-[min(30rem,92vw)] max-h-[90vh] flex flex-col bg-navy-900 border border-navy-700 rounded-2xl shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-navy-700 shrink-0">
          <div>
            <h2 className="text-base font-bold text-bright">증권사 인스턴스 추가</h2>
            <p className="text-xxs text-slate-500 mt-0.5">
              거래할 자산과 증권사/거래소를 고르면 연결 방식을 안내합니다.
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
          {/* ★내 등급이 무엇을 열어 주는가 — 고르기 **전에** 선다★
              (2026-10-03 · 조각 `ᵈʳᵛ-ⁱⁿˢᵗᵃᵈᵈᵍᵃᵗᵉ`)
              ★글자는 「내 라이선스」 그대로다★ 「이용 가능 자산군」·「모의」 꼬리표·
                「모의투자 전용 (실전 주문 불가)」·「트레이딩 인스턴스」 는
                `MyLicenseModal:289~301` 이 쓰는 말 그대로고, 새 낱말은 0개다.
              ★단추를 잠그지 않는다★ `_check_license_limit` 는 `is_admin` 이면 세 문을
                전부 건너뛰는데 이 응답에 `is_admin` 칸이 없다 — 모르는 것으로 운영자의
                등록을 막지 않는다(머리말 §178). 그래서 「거절됩니다」도 적지 않는다. */}
          {licenseNotice && (
            <div className="panel px-3 py-2.5 space-y-1.5">
              <p className="text-xxs text-slate-500 font-medium">내 등급으로 할 수 있는 것</p>
              {licenseNotice.assetLabels && (
                <p className="text-xs text-slate-400 leading-relaxed">
                  이용 가능 자산군{' '}
                  <span className="text-slate-200">{licenseNotice.assetLabels.join(' · ')}</span>
                </p>
              )}
              {licenseNotice.mockAssetsNote && (
                <p className="text-xxs text-slate-500 leading-relaxed">{licenseNotice.mockAssetsNote}</p>
              )}
              {licenseNotice.mockOnlyText && (
                <p className="text-xs text-slate-400">{licenseNotice.mockOnlyText}</p>
              )}
              {licenseNotice.instanceText && (
                <p className="text-xs text-slate-400">
                  {licenseNotice.instanceLabel}{' '}
                  <span className={licenseNotice.instanceReached ? 'text-warn font-semibold' : 'text-slate-200'}>
                    {licenseNotice.instanceText}
                  </span>
                </p>
              )}
              {licenseNotice.instanceReachedText && (
                <p className="text-xxs text-warn leading-relaxed">{licenseNotice.instanceReachedText}</p>
              )}
            </div>
          )}

          {/* 계층형 브로커 선택 (대분류→소분류→거래소→로그인방식)
              — 인스턴스 이름·계좌번호 입력칸은 제거(자동 처리). */}
          <BrokerPicker value={sel} onChange={setSel} dense />

          {/* 계좌번호 입력칸 제거 — HTS/OCX 는 로그인 시 자동 확인, 코인은 불필요.
              (OpenAPI 실주문에 계좌가 필요하면 백엔드가 API로 조회) */}

          {/* OCX(키 불필요) — 자체 로그인 안내 박스 */}
          {useOcx && (
            <div className="bg-blue-600/10 border border-blue-500/30 rounded-lg px-3 py-3">
              <div className="text-sm font-semibold text-blue-200 mb-1.5">🔌 OCX 자체 로그인 방식</div>
              <ul className="text-xxs text-blue-100/80 leading-relaxed space-y-0.5">
                <li>✅ <b>App Key 발급 불필요</b> — 평소 쓰시는 영웅문/HTS 그대로</li>
                <li>✅ 본인 PC 에 HTS 설치 + Bridge 가동 (실행_*.bat)</li>
                <li>✅ 공인인증서/PIN 은 HTS 가 직접 처리 (저희는 안 봅니다)</li>
                <li>✅ 모의/실전은 HTS 로그인 창에서 선택</li>
              </ul>
              <div className="mt-2 pt-2 border-t border-blue-500/20 text-xxs text-blue-300/60">
                ※ 모바일에서는 매매 X (조회만). 실주문은 PC에서.
              </div>
            </div>
          )}

          {/* 키 입력 — 로그인 방식이 needsKey 일 때만 노출 */}
          {needsKey && loginMethod && (
            <>
              {/* 모의 전용 키 경고 — 실계좌 키를 넣으면 붙지 않는 자산군에만 */}
              {paper?.keyWarning && (
                <p className="text-xxs text-warn bg-warn/10 border border-warn/20 rounded-lg px-3 py-2 leading-relaxed">
                  ⚠️ {paper.keyWarning}
                </p>
              )}

              {/* App Key / Access Key */}
              <div>
                <label className="block text-xs text-slate-400 mb-1.5 font-medium">
                  {loginMethod.keyLabel} <span className="text-loss">*</span>
                </label>
                <input
                  type="text"
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  placeholder={`발급받은 ${loginMethod.keyLabel} 입력`}
                  className="w-full bg-navy-950 border border-navy-600 rounded-lg px-3 py-2 text-sm text-bright placeholder-slate-600 focus:outline-none focus:border-alpha-500 transition-colors font-mono"
                />
              </div>

              {/* App Secret / Secret Key (실계좌 모드만) */}
              {needsSecret && (
                <div>
                  <label className="block text-xs text-slate-400 mb-1.5 font-medium">
                    {loginMethod.secretLabel} <span className="text-loss">*</span>
                  </label>
                  <input
                    type="password"
                    value={apiSecret}
                    onChange={(e) => setApiSecret(e.target.value)}
                    placeholder={`발급받은 ${loginMethod.secretLabel} 입력`}
                    className="w-full bg-navy-950 border border-navy-600 rounded-lg px-3 py-2 text-sm text-bright placeholder-slate-600 focus:outline-none focus:border-alpha-500 transition-colors font-mono"
                  />
                </div>
              )}

              {/* 붙여넣은 값에 공백이 섞인 회에만 — 깨끗하면 0픽셀. ★막지 않는다★ */}
              {pasteNotes.map((t) => (
                <p
                  key={t}
                  className="text-xxs text-warn bg-warn/10 border border-warn/20 rounded-lg px-3 py-2 leading-relaxed break-words"
                >
                  ⚠️ {t}
                </p>
              ))}
            </>
          )}

          {/* 모의투자 토글 */}
          <div className="flex items-center justify-between py-1">
            <div>
              <p className="text-xs text-slate-300 font-medium">모의투자 모드</p>
              <p className="text-xxs text-slate-500 mt-0.5">
                실계좌 대신 모의투자로 테스트합니다.
              </p>
            </div>
            <button
              onClick={() => setIsMock((v) => !v)}
              className={[
                'relative w-10 h-5 rounded-full transition-colors',
                isMock ? 'bg-warn' : 'bg-navy-600',
              ].join(' ')}
            >
              <span
                className={[
                  'absolute top-0.5 left-0 w-4 h-4 bg-white rounded-full shadow transition-transform',
                  isMock ? 'translate-x-5' : 'translate-x-0.5',
                ].join(' ')}
              />
            </button>
          </div>

          {/* 모의투자가 이 자산군에서 실제로 무엇에 붙는지 (§178 — 뭉뚱그리지 않는다) */}
          {paper && (
            <div
              className={[
                'rounded-lg px-3 py-2 border',
                paper.kind === 'no-order'
                  ? 'bg-loss/10 border-loss/25 text-loss'
                  : 'bg-warn/10 border-warn/25 text-warn',
              ].join(' ')}
            >
              <p className="text-xxs leading-relaxed">
                {paper.kind === 'no-order' ? '⛔ ' : '🧪 '}
                {alwaysPaper && !isMock ? '이 계좌는 모의투자 토글과 무관하게 ' : ''}
                {paper.text}
              </p>
            </div>
          )}

          {/* v16 — 자동 시작 토글 */}
          <div className="flex items-center justify-between py-1">
            <div>
              <p className="text-xs text-slate-300 font-medium">자동 시작 (v16)</p>
              <p className="text-xxs text-slate-500 mt-0.5">
                백엔드 시작 시 자동으로 인스턴스 가동 — 매번 직접 클릭 불필요
              </p>
            </div>
            <button
              onClick={() => setAutoStart((v) => !v)}
              className={[
                'relative w-10 h-5 rounded-full transition-colors',
                autoStart ? 'bg-profit' : 'bg-navy-600',
              ].join(' ')}
            >
              <span
                className={[
                  'absolute top-0.5 left-0 w-4 h-4 bg-white rounded-full shadow transition-transform',
                  autoStart ? 'translate-x-5' : 'translate-x-0.5',
                ].join(' ')}
              />
            </button>
          </div>

          {/* Error message */}
          {errorMsg && (
            <p className="text-xs text-loss bg-loss/10 border border-loss/20 rounded-lg px-3 py-2">
              ⚠️ {errorMsg}
            </p>
          )}

          {/* 등록 결과 — ★확인한 것만 확인했다고 적는다(§178)★
              'verified'  = 거래소가 이 키로 잔고를 실제로 돌려줬다
              'unverified'= 계좌만 만들어졌다(확인 경로가 없는 자산군·모의)
              'unreachable'= 물어봤는데 답을 못 받았다 — 그래도 계좌는 만들어졌다 */}
          {step === 'success' && verdict && (
            <div
              className={[
                'rounded-lg px-3 py-2 border',
                verdict.kind === 'verified'
                  ? 'bg-profit/10 border-profit/20 text-profit'
                  : verdict.kind === 'unreachable'
                    ? 'bg-loss/10 border-loss/20 text-loss'
                    : 'bg-warn/10 border-warn/20 text-warn',
              ].join(' ')}
            >
              <p className="text-xs font-semibold">
                {verdict.kind === 'verified' ? '✅ ' : verdict.kind === 'unreachable' ? '⚠️ ' : 'ℹ️ '}
                {verdict.title}
              </p>
              <p className="text-xxs leading-relaxed mt-1 opacity-90">{verdict.detail}</p>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-6 py-4 border-t border-navy-700 bg-navy-950/50 shrink-0">
          <button
            onClick={handleClose}
            className="px-4 py-2 text-xs text-slate-400 hover:text-slate-200 transition-colors"
          >
            취소
          </button>

          <div className="flex items-center gap-2">
            {/* 연결 테스트 버튼 */}
            {step !== 'success' && (
              <button
                onClick={handleTest}
                disabled={step === 'testing' || !selectionReady || !keyFilled}
                className="px-4 py-2 text-xs border border-blue-600/40 text-blue-400 hover:bg-blue-600/10 rounded-lg transition-all disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {step === 'testing' ? (
                  <span className="flex items-center gap-1.5">
                    <span className="w-3 h-3 border-2 border-blue-400/30 border-t-blue-400 rounded-full animate-spin" />
                    확인 중...
                  </span>
                ) : (
                  connectButtonLabel(sel.assetClass as AssetClass, effectiveMock)
                )}
              </button>
            )}

            {/* 추가 버튼 */}
            <button
              onClick={step === 'success' ? handleAdd : handleTest}
              disabled={step === 'testing' || (step !== 'success' && (!selectionReady || !keyFilled))}
              className={[
                'px-5 py-2 text-xs font-semibold rounded-lg transition-all disabled:opacity-50 disabled:cursor-not-allowed',
                step === 'success'
                  ? 'bg-profit text-navy-950 hover:bg-profit/90'
                  : 'bg-blue-600 text-white hover:bg-blue-500',
              ].join(' ')}
            >
              {step === 'success' ? '✓ 인스턴스 추가' : '추가'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
