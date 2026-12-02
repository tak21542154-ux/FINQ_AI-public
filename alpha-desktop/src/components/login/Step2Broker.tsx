import { useEffect, useState } from 'react'
import type { AssetClass, TradingInstance } from '../../types'
import { BROKERS } from '../../types'
import { useAppStore } from '../../store/useAppStore'
import { testBroker, checkBackendHealth, createInstance, getAuthToken, listInstances, getCryptoBalance } from '../../api/backend'
import type { BrokerTestVerified } from '../../api/backend'
import { planMockOnboard, type MockOnboardRow } from '../../lib/mockOnboardInstance'
import BrokerPicker, {
  type BrokerSelection,
  EMPTY_SELECTION,
} from '../common/BrokerPicker'
import { LOGIN_METHODS } from '../../lib/brokerCatalog'
import { isEffectivePaperRegistration } from '../../lib/paperMode'
import { defaultInstanceName } from '../../lib/instanceDefaultName'
import { apiErrorText } from '../../lib/apiErrorText'
import { brokerDraftNote } from '../../lib/brokerDraft'
import { brokerTestHint } from '../../lib/brokerTestHint'
import { brokerTestOutcome, type BrokerTestPath } from '../../lib/brokerTestOutcome'
import { brokerKeyToSend, brokerKeyPasteNotes } from '../../lib/brokerKeyPaste'
import {
  canVerifyOnCreate,
  unverifiedVerdict,
  verdictFromCryptoBalance,
  verdictFromCryptoBalanceError,
  type ConnectVerdict,
} from '../../lib/connectCheck'
import {
  applyCoinBalanceOutcomes, outcomeFromCryptoBalance, succeededOutcomeIds,
} from '../../lib/coinBalanceStorePatch'

interface Props {
  /** 연동 완료 시 선택된 자산군 전달 — 코인 계열은 Step3(계좌비번) 없이 바로 메인 진입.
   *
   *  ★2026-08-17★ '나중에 연동하기(모의)' 는 `skipped=true` 로 알린다.
   *  예전에는 인자 없이 호출해 호출부가 실연동과 구분하지 못했고, 그래서
   *  모의투자만 쓰려는 사람에게도 **계좌 비밀번호 입력(Step3)** 이 떴다.
   *  모의투자는 증권사 계좌 자체가 없으므로 넣을 비밀번호도 없다. */
  onNext: (assetClass?: AssetClass | '', skipped?: boolean) => void
  onBack: () => void
  /** 가입을 마치고 바로 넘어온 고객에게 적을 한 줄 (`lib/signupDoneNote`). 없으면 `null`.
   *  ★문구를 여기서 만들지 않는다★ 쪽지를 들고 있는지는 `LoginScreen` 만 안다. */
  doneNote?: string | null
  /** [뒤로] 로 물러나기 전에 고르셨던 것 (조각 ⓐ-2ᵐᵒᵇ²ᵇ¹ᵃ¹″ᵃ³ᵃ¹ᵃ¹).
   *
   *  ★왜 밖에서 들고 있나★ 이 컴포넌트는 [뒤로] 로 **언마운트된다** — `useState` 로
   *  들고 있으면 고른 것이 그대로 사라져, 「이어서 연동하기」로 되돌아온 고객이
   *  대분류부터 네 칸을 다시 짚어야 했다.
   *  ★키는 여기 없다★ `apiKey`·`apiSecret` 은 아래 `useState` 에 그대로 두어
   *  화면을 떠날 때 사라지게 한다(`lib/brokerDraft` 주석). */
  draft?: BrokerSelection
  /** 고른 것이 바뀔 때마다 밖에 알린다 — 그래야 [뒤로] 뒤에도 남는다. */
  onDraftChange?: (s: BrokerSelection) => void
}

export default function Step2Broker({
  onNext, onBack, doneNote = null, draft, onDraftChange,
}: Props) {
  const [sel, setSel] = useState<BrokerSelection>(draft ?? EMPTY_SELECTION)
  /** 되살렸다는 말은 **되살린 그 순간에만** 맞다 — 고객이 다시 고르면 지운다(§178). */
  const [resumedNote, setResumedNote] = useState<string | null>(
    () => brokerDraftNote(draft ?? EMPTY_SELECTION),
  )
  const [apiKey, setApiKey] = useState('')
  const [apiSecret, setApiSecret] = useState('')
  const [testing, setTesting] = useState(false)
  const [testResult, setTestResult] = useState<'success' | 'fail' | null>(null)
  /** 그 결과가 «어느 길»로 났는지 (조각 ⓐ-2ᵐᵒᵇ²ᵇ¹ᵃ¹″ᵃ³ᵃ¹ᵃ¹ᵃ²).
   *  백엔드가 답한 성공과 fallback 이 글자 수만 보고 적은 성공은 **같은 말이 아니다**(§178). */
  const [testPath, setTestPath] = useState<BrokerTestPath | null>(null)
  /** 백엔드가 실패 사유를 말했으면 그 문장 (조각 ㋐-2ᵃ⁵ᵃ′).
   *  ★서버가 한 말만 담는다★ `testBroker` 가 스스로 지어낸 두 문장(「백엔드 응답 오류」·
   *  「백엔드 미연결: Failed to fetch」)은 `source` 로 갈라 담지 않는다 — 고객이 읽을 말이 아니다. */
  const [testMessage, setTestMessage] = useState<string | null>(null)
  /** 백엔드가 **무엇을 확인했는지** (조각 ㋐-2ᵃ⁵ᵃ′ᵃ).
   *  ★「백엔드가 답했다」 ≠ 「실계좌를 봤다」★ 그 라우트는 키움을 뺀 모든 증권사에서
   *  글자 수와 빈 칸만 본다 — 그 성공을 「실계좌가 확인되었습니다」라고 적으면 §178 이다.
   *  서버가 그 칸을 안 보내면 `null` 로 둔다(모르는 것은 모르는 채로). */
  const [testVerified, setTestVerified] = useState<BrokerTestVerified | null>(null)
  const [skipping, setSkipping] = useState(false)
  // 모의투자 모드 안내 팝업 (2026-07-11 무료체험 정책) — '나중에 연동하기' 클릭 시 표시
  const [showMockNotice, setShowMockNotice] = useState(false)
  const [creating, setCreating] = useState(false)
  const [createError, setCreateError] = useState('')
  /** 만들어진 계좌가 **실제로 무엇까지 확인됐는지** (조각 ⓐ-2ᵐᵒᵇ²ᵇ¹ᵃ¹″ᵃ³ᵃ¹ᵃ¹ᵃ²ᵇ).
   *  `null` 이면 아직 만들기 전이다 — 종전 화면과 한 글자도 다르지 않다.
   *  값이 차면 계좌는 **이미 만들어졌고**, 버튼은 «메인으로 가기»만 남는다. */
  const [verdict, setVerdict] = useState<ConnectVerdict | null>(null)
  /** 그 계좌를 **무슨 자산군으로** 만들었는지. 판정을 읽는 동안에도 아래 고르는 칸은
   *  살아 있어, 여기서 `sel` 을 다시 읽으면 만들지도 않은 자산군으로 메인에 들어간다
   *  (코인 계열만 Step3 를 건너뛴다 — `LoginScreen`). 만들 때 잡아 둔 값을 쓴다. */
  const [createdAsset, setCreatedAsset] = useState<AssetClass | ''>('')
  /** 그 확인(READ-ONLY 잔고 조회)을 하고 있는 중 */
  const [verifying, setVerifying] = useState(false)
  const addInstance = useAppStore((s) => s.addInstance)
  const setActiveInstance = useAppStore((s) => s.setActiveInstance)
  const setInstances = useAppStore((s) => s.setInstances)
  const recomputeDashboard = useAppStore((s) => s.recomputeDashboard)

  // 선택된 로그인 방식(있으면) — 키 입력 노출 여부를 결정
  const method = sel.loginMethod ? LOGIN_METHODS[sel.loginMethod] : null
  // ★이 화면에는 모의투자 토글이 0곳인데, 고객은 여기서 국내주식 「모의투자」를
  //   고를 수 있다★ (`types/index.ts` 의 `BROKERS` 에 `mock` 이 있다 · `BrokerPicker`
  //   가 연결 방식을 안 묻고 `openapi` 로 자동으로 채운다.) 그래서 `method.needsKey`
  //   만 보면 **쓰지도 않는 App Key/Secret 을 받으러 가라고 시키고**, 그렇게 만든
  //   계좌를 `is_mock:false` 로 저장해 계좌 표에 「실계좌」로 세운다(§178).
  //   백엔드는 `broker_type='mock'` 만 보고 `MockBroker` 로 보낸다 — 실제로는
  //   가상체결이다. 판정은 `InstanceAddModal` 과 한 벌을 쓴다.
  const alwaysPaper = isEffectivePaperRegistration(sel.assetClass, sel.brokerId, false)
  const needsKey = alwaysPaper ? false : (method?.needsKey ?? false)
  const needsSecret = alwaysPaper ? false : (method?.needsSecret ?? false)
  // ★공백은 화면에서 안 보인다★ 깨끗하면 0줄이다(`lib/brokerKeyPaste`).
  const pasteNotes = method && needsKey
    ? brokerKeyPasteNotes({
        keyLabel: method.keyLabel,
        secretLabel: method.secretLabel,
        apiKey,
        apiSecret,
        needsSecret,
      })
    : []

  /** 등록 직후 읽은 `crypto-balance` 응답을 **그 계좌 줄에** 얹는다.
   *  ★판정도 꺼내는 규칙도 여기 적지 않는다★ 하이드레이트·통합 대시보드 폴링과
   *  **같은 한 벌**(`coinBalanceStorePatch`)이다 — 갈리면 화면마다 다른 말을 한다.
   *  실패 회차는 금액을 건드리지 않고 사유만 싣는다(지난 값을 지우지 않는다). */
  const applyBalanceToStore = (
    instanceId: string,
    resp: { total_eval_krw?: number | null; reason?: string | null } | null,
  ) => {
    const cur = useAppStore.getState().instances
    const outcomes = [outcomeFromCryptoBalance(instanceId, resp)]
    const patched = applyCoinBalanceOutcomes(cur, outcomes)
    if (patched !== cur) setInstances(patched)
    // 읽은 «시각» 도 같이 적는다 — 이 값이 얼마나 오래 서 있게 되는지는
    // 고객이 언제 통합 대시보드를 여는가에 달렸다(조각 ᵃ²ᵇ¹ᵇ).
    useAppStore.getState().markCoinBalanceRead(succeededOutcomeIds(outcomes), Date.now())
    recomputeDashboard?.()
  }

  // 선택이 바뀌면 이전 테스트 결과를 무효화
  const handleSelect = (next: BrokerSelection) => {
    setSel(next)
    onDraftChange?.(next)
    setResumedNote(null)
    setTestResult(null)
    setTestPath(null)
    setTestMessage(null)
    setTestVerified(null)
  }

  // 모의투자로 계속 — 프로그램 내장 모의투자 인스턴스를 만들고 바로 메인으로.
  //
  // ★고친 문제 1 (2026-08-19)★ 예전에는 `onNext()` 를 **인자 없이** 불렀다.
  //   `onNext(assetClass?, skipped?)` 의 skipped 가 undefined 라 LoginScreen 의
  //   "모의는 계좌 비밀번호 단계를 건너뛴다" 분기를 타지 못하고, 모의투자를
  //   골랐는데도 **증권사 계좌 비밀번호 화면**이 떴다.
  //   (handleConfirm 경로는 skipping 을 제대로 넘기고 있었다 — 이 팝업 버튼만 빠졌다.)
  //
  // ★고친 문제 2★ 인스턴스를 하나도 만들지 않고 메인으로 보냈다. 인스턴스가
  //   없으면 매매할 대상 자체가 없어 모의투자 화면이 뜨지 않는다. 증권사 계정
  //   없이 바로 연습하라고 만든 기능인데 정작 시작점이 비어 있었다.
  //   → broker_type='mock'(프로그램 내장 페이퍼 브로커) 인스턴스를 만들어 준다.
  //     실시세로 가상 체결되고, 주문은 밖으로 나가지 않는다.
  const proceedMock = async () => {
    setShowMockNotice(false)
    setSkipping(true)
    setCreateError('')
    try {
      if (getAuthToken()) {
        // ★고친 문제 3 (2026-09-02 · 조각 ㋕′)★ 만들기 **전에 서버 목록을 한 번 더 본다.**
        //   Step2 를 띄울지 정하는 `LoginScreen.goStep2()` 는 목록 조회 실패를 `catch {}` 로
        //   삼키고 로컬 플래그로만 판단한다. 백엔드가 깨어나는 최대 2분(`BackendWakingNotice`)
        //   안에 **플래그가 없는 상태**(재설치·다른 PC)로 로그인하면 이미 모의투자 계좌가
        //   있는 고객에게도 이 화면이 뜬다. 그러면 이름이 같은 `모의투자` 가 둘 생겨
        //   어느 쪽에 자기 연습 기록이 있는지 알 수 없다.
        //   여기서 다시 보는 시점은 안내 팝업을 읽은 뒤라 서버가 깨어 있을 때다.
        let rows: MockOnboardRow[] | null = null
        try {
          rows = await listInstances()
        } catch {
          // 여기서도 실패하면 아는 게 없다 — 고객을 막지 않고 기본 이름으로 만든다.
          rows = null
        }
        const plan = planMockOnboard(rows)
        const row = plan.action === 'reuse'
          ? plan.existing
          : await createInstance({
            name: plan.name,
            broker_type: 'mock',
            account_no: '',
            api_key: '',
            api_secret: '',
            is_mock: true,
            asset_class: 'stock',
            connection_type: 'openapi',
          })
        const inst: TradingInstance = {
          id: `inst_${row?.id ?? Date.now()}`,
          backendId: row?.id,
          name: row?.name ?? plan.name,
          brokerType: 'mock',
          brokerName: '모의투자 (증권사 계정 불필요)',
          assetClass: 'stock',
          accountNo: row?.account_no ?? '',
          isMock: true,
          status: (row?.status as TradingInstance['status']) || 'stopped',
          totalAsset: 0,
          todayProfit: 0,
          todayProfitRate: 0,
          runningStrategies: 0,
          createdAt: new Date().toISOString(),
        }
        // 이미 스토어에 있는 계좌(persist 로 남은 것)면 또 담지 않는다 — 화면에 같은 줄이 둘 뜬다.
        const already = useAppStore.getState().instances.find(
          (l) => (inst.backendId !== undefined && l.backendId === inst.backendId) || l.id === inst.id,
        )
        if (already) setActiveInstance(already.id)
        else {
          addInstance(inst)
          setActiveInstance(inst.id)
        }
      }
    } catch (e) {
      // 인스턴스 생성이 실패해도 **모의투자 진입 자체를 막지는 않는다.**
      // 메인에서 직접 추가할 수 있으므로, 사유만 남기고 진행한다(§178).
      // ★2026-09-02 · 조각 ㋕ᵉ¹★ `createInstance` 는 `apiFetch`(`api/backend.ts:1016`)라
      //   실패를 `` `/api/instances → 400: {"detail":"…"}` `` 로 던진다. 그대로 실으면
      //   고객이 읽는 것은 내부 API 경로와 JSON 껍데기고 사유는 그 안에 묻힌다.
      //   접두사는 **무엇이 실패했고 어떻게 하면 되는지** 이미 말하므로 그대로 둔다.
      setCreateError(
        `모의투자 계정 준비 실패(메인에서 추가할 수 있습니다): ${apiErrorText(e, '잠시 후 다시 시도해주세요')}`,
      )
    }
    setSkipping(false)
    onNext(undefined, true)
  }

  // ESC 로 안내 팝업 닫기 (브로커 연동 화면 유지)
  useEffect(() => {
    if (!showMockNotice) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowMockNotice(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [showMockNotice])

  const handleTest = async () => {
    if (!sel.brokerId || !sel.loginMethod) return
    if (needsKey && !apiKey) return
    setTesting(true)
    setTestResult(null)
    setTestPath(null)
    setTestMessage(null)
    setTestVerified(null)

    try {
      // 백엔드 가동 시 백엔드 broker test 엔드포인트 사용 (정확한 검증)
      const backendOk = await checkBackendHealth()
      if (backendOk) {
        const r = await testBroker({
          broker_code: sel.brokerId,
          // ★붙여넣기에 따라온 공백을 떼어낸 값으로 묻는다★ 원본으로 물으면
          //   ⟪테스트도 실패⟫ 하고 고객은 제 키를 의심한다(공백은 안 보인다).
          api_key: brokerKeyToSend(apiKey),
          api_secret: brokerKeyToSend(apiSecret),
        })
        setTesting(false)
        setTestPath('backend')
        // ★사유를 버리지 않는다★ 서버가 답한 갈래(`source === 'server'`)에서만 싣는다.
        setTestMessage(r.source === 'server' && r.message.trim() ? r.message.trim() : null)
        // 서버가 답한 갈래에서만 받는다 — 지어낸 값을 근거 자리에 놓지 않는다.
        setTestVerified(r.source === 'server' ? (r.verified ?? null) : null)
        setTestResult(r.ok ? 'success' : 'fail')
        return
      }

      // 백엔드 다운 fallback
      // OCX 등 키 불요 방식은 키 검증 없이 성공 처리(설치·HTS 로그인으로 연결)
      if (!needsKey) {
        await new Promise((r) => setTimeout(r, 400))
        setTesting(false)
        setTestPath('offline')
        setTestResult('success')
        return
      }
      // 키 필요 방식 — 키 형식 검증
      if (!apiKey || (needsSecret && !apiSecret)) {
        setTesting(false)
        setTestPath('offline')
        setTestResult('fail')
        return
      }
      // ★공백을 글자로 세지 않는다★ 종전에는 줄바꿈 둘이 붙은 14자 키가 16자로
      //   세어져 백엔드 없이 「success」가 됐다.
      const looksValid = brokerKeyToSend(apiKey).length >= 16
      await new Promise((r) => setTimeout(r, 400))
      setTesting(false)
      setTestPath('offline')
      setTestResult(looksValid ? 'success' : 'fail')
    } catch {
      // 어느 길에서 터졌는지 모른다 — 모르는 채로 적는다(§178).
      setTesting(false)
      setTestPath('unknown')
      setTestResult('fail')
    }
  }

  /**
   * 연결 테스트 성공 후 "메인 화면으로 진입" —
   * 키 기반(apikey) 연동이면 백엔드에 인스턴스를 실제 생성하고,
   * 생성 성공 시에만 메인으로 진입한다. (키·거래소 선택이 저장되지 않던 버그 수정)
   */
  const handleConfirm = async () => {
    // ★한 번 만든 계좌를 두 번 만들지 않는다★ 판정이 떠 있다는 것은 `createInstance`
    //   가 이미 200 을 받았다는 뜻이다. 여기서 다시 누르는 것은 「읽었다」는 뜻이다.
    if (verdict) {
      onNext(createdAsset)
      return
    }
    if (testResult !== 'success' && !skipping) return

    // '나중에 연동하기(모의)' 또는 키 불요 방식(예: 국내주식 OCX) — 기존 흐름 유지
    // ★「모의투자」를 고른 회는 여기서 빠져나가면 안 된다★ 위에서 키를 면제했다고
    //   계좌를 안 만들고 보내면, 고객이 고른 것이 한 줄도 안 남아 메인에 계좌가 0개다.
    if (skipping || (!needsKey && !alwaysPaper)) {
      onNext(sel.assetClass, skipping)
      return
    }

    const broker = BROKERS.find((b) => b.id === sel.brokerId)
    const displayName = broker?.name ?? sel.brokerId
    // ★계좌 이름은 「인스턴스 추가」와 **같은 한 벌**로 짓는다(조각 ᵈʳᵛ-h⁴ᵐ⁶¹ᵐⁱˢ⁽¹⁾)★
    //   여태 이 화면은 `displayName`(= `BROKERS[].name`)을 계좌 이름으로 그대로 썼다.
    //   그래서 **같은 증권사 계좌가 만든 자리에 따라 다른 이름**으로 목록에 섰다 ::
    //     · 첫 로그인(이 화면) → `업비트 (Upbit)` · `바이낸스 (Binance)` · `키움증권`
    //     · 메인 「인스턴스 추가」(`InstanceAddModal:96` → `defaultInstanceName`)
    //       → `업비트 실계좌` · `바이낸스 선물 실계좌` · `키움증권 실계좌`
    //   그 한 벌이 하는 일이 둘이다 — ⑴ 괄호 안 영문명을 떼고 ⑵ **모의/실계좌를 이름에
    //   적는다**(`instanceDefaultName.ts` 가 왜 그러는지 적어 둔 그대로: 배지가 없는
    //   화면에서는 이름이 유일한 단서다). 이 화면만 둘 다 안 했다.
    // ★`BROKERS` 에 없는 id 는 종전 그대로 둔다★ `defaultInstanceName` 은 브로커를
    //   못 찾으면 「새 인스턴스」를 주는데, 그것은 여기서 **아는 것을 버리는** 것이다(§178).
    // ★`brokerName` 은 안 바꿨다★ 그 칸은 계좌 이름이 아니라 증권사 표시명이다.
    const instanceName = broker ? defaultInstanceName(broker, alwaysPaper) : displayName
    const connectionType = method?.connectionType ?? 'openapi'

    setCreating(true)
    setCreateError('')
    try {
      let backendId: number | undefined
      if (getAuthToken()) {
        const created = await createInstance({
          name: instanceName,
          broker_type: sel.brokerId,
          account_no: '',
          api_key: needsKey ? brokerKeyToSend(apiKey) : '',
          api_secret: needsKey ? brokerKeyToSend(apiSecret) : '',
          // ★실제로 도는 값을 적는다(§178)★ `mock` 은 이 화면에 토글이 없어도 백엔드가
          //   `MockBroker` 로 보낸다 — `false` 로 저장하면 계좌 표에 「실계좌」가 뜬다.
          is_mock: alwaysPaper,
          asset_class: sel.assetClass as AssetClass,
          connection_type: connectionType,
        })
        backendId = created?.id
      } else {
        // 백엔드 미인증 상태에서 여기까지 올 수 없어야 하나, 정직하게 차단
        throw new Error('로그인 세션이 없어 인스턴스를 저장할 수 없습니다. 다시 로그인해주세요.')
      }

      // 스토어에 즉시 반영 + 활성 인스턴스로 선택 (메인 진입 시 인스턴스 탭에 표시)
      const inst: TradingInstance = {
        id: `inst_${backendId ?? Date.now()}`,
        backendId,
        name: instanceName,
        brokerType: sel.brokerId,
        brokerName: displayName,
        assetClass: sel.assetClass as AssetClass,
        accountNo: '',
        isMock: alwaysPaper,
        status: 'stopped',
        totalAsset: 0,
        todayProfit: 0,
        todayProfitRate: 0,
        runningStrategies: 0,
        createdAt: new Date().toISOString(),
      }
      addInstance(inst)
      setActiveInstance(inst.id)
      setCreating(false)

      // ★2026-09-12 · 조각 ⓐ-2ᵐᵒᵇ²ᵇ¹ᵃ¹″ᵃ³ᵃ¹ᵃ¹ᵃ²ᵇ★ 종전에는 여기서 곧장 메인으로 보냈다.
      //   그런데 위의 「연결 테스트」는 백엔드가 깨어나는 동안이면 fallback 으로 내려가
      //   **글자 수만** 보고 success 를 적을 수 있다(`brokerTestOutcome` 이 화면에서는
      //   갈라 말하지만, 고객은 그 상태로 계좌를 만들고 메인에 들어갔다).
      //   ★여기서는 확인할 수 있다★ `createInstance` 가 200 을 줬다는 것은 그 순간
      //   백엔드가 **깨어 있었다**는 뜻이다. 코인 실계좌는 이미 있는 READ-ONLY 라우트
      //   `GET /api/instances/{id}/crypto-balance` 가 저장된 키를 복호화해 거래소에
      //   **실제로 잔고를 물어본다**(주문·체결 0건).
      //   ★판정 문구는 새로 만들지 않는다★ 둘째 계좌를 만드는 `InstanceAddModal` ·
      //   폰(`alpha-mobile/app/instance-add.tsx`)이 쓰는 `lib/connectCheck` 그대로다 —
      //   같은 일에 다른 말을 하지 않는다.
      const assetClass = sel.assetClass as AssetClass
      setCreatedAsset(assetClass)
      let v: ConnectVerdict
      if (backendId && canVerifyOnCreate(assetClass, alwaysPaper)) {
        setVerifying(true)
        try {
          const resp = await getCryptoBalance(backendId)
          v = verdictFromCryptoBalance(resp)
          // ★읽은 값을 계좌에도 싣는다★ (2026-09-12 조각 ᵃ²ᵇ¹)
          //   종전에는 이 응답을 **화면 문구로만** 썼다. 그래서 방금 「예수금 …원을
          //   읽었습니다」라고 말한 계좌가, 메인에 들어가면 `totalAsset 0` · 플래그
          //   0개 — 탭줄 「전체」·통합 대시보드 표가 「아직 못 받음」이라 적었다(§178:
          //   한 화면에서 같은 계좌를 두 가지로 말한다). 거절된 키도 마찬가지로,
          //   여기서 받은 사유가 계좌 쪽에는 한 글자도 안 남았다.
          applyBalanceToStore(inst.id, resp)
        } catch (e) {
          // 확인에 실패해도 계좌는 이미 만들어졌다 — 없앤 척하지 않는다.
          // ★서버가 사유를 적어 보낸 회에는 그 문장을 앞에 세운다★ (`ᵈʳᵛ-h⁴ᵐ¹ᵍ`)
          //   `getCryptoBalance` 는 `apiFetch` 라 **2xx 가 아닌 모든 응답**을 던진다 —
          //   여기서 `e` 를 버리면 그 한국어 `detail` 이 고객에게 한 글자도 안 간다.
          v = verdictFromCryptoBalanceError(e)
          applyBalanceToStore(inst.id, null)
        } finally {
          setVerifying(false)
        }
      } else {
        // 주식·선물옵션·OCX 는 방금 만든 계좌를 읽을 경로가 없다(`stock-balance` 는
        // **가동 중인** 런타임만 읽는다). 확인했다고 말하지 않는다.
        v = unverifiedVerdict(assetClass, sel.loginMethod, alwaysPaper)
      }
      setVerdict(v)
    } catch (e) {
      setCreating(false)
      // ★2026-09-02 · 조각 ㋕ᵉ¹★ 같은 `createInstance` 실패다. fallback 은 같은 동작을
      //   하는 `modals/InstanceAddModal.tsx:97`(계좌 등록 실패)과 **같은 어휘**를 쓴다.
      setCreateError(`인스턴스 생성 실패: ${apiErrorText(e, '잠시 후 다시 시도해주세요')}`)
    }
  }

  // 연결 테스트 활성 조건: 브로커+방식 선택, 키 필요 시 키 입력됨
  const canTest =
    !!sel.brokerId && !!sel.loginMethod && (!needsKey || !!apiKey) && !testing

  /** 확인 버튼이 열리기까지 «남은 한 걸음» (조각 ⓐ-2ᵐᵒᵇ²ᵇ¹ᵃ¹″ᵃ³ᵃ¹ᵃ¹ᵃ).
   *  결과가 나왔거나 도는 중이면 `null` 이라 아래 결과 칸과 **같이 뜨지 않는다**. */
  const testHint = brokerTestHint({
    loginMethod: sel.loginMethod, apiKey, apiSecret, testing, testResult,
  })

  /** 결과 칸에 적을 한 줄 (조각 ⓐ-2ᵐᵒᵇ²ᵇ¹ᵃ¹″ᵃ³ᵃ¹ᵃ¹ᵃ²).
   *  ★같은 'success' 라도 근거가 다르면 다른 말을 한다★ 백엔드가 답했으면 실계좌를
   *  확인한 것이고, fallback 이면 글자 수나 아무것도 안 본 것이다(§178). */
  const outcome = brokerTestOutcome({
    result: testResult, path: testPath, needsKey,
    serverMessage: testMessage, serverVerified: testVerified,
  })

  return (
    <div className="bg-navy-900 border border-navy-700 rounded-2xl p-8 shadow-2xl">
      <div className="flex items-center gap-3 mb-6">
        <button onClick={onBack} className="text-slate-400 hover:text-slate-200 transition-colors">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <polyline points="15,18 9,12 15,6"/>
          </svg>
        </button>
        <div>
          <h2 className="text-lg font-bold text-bright">증권사 연동</h2>
          <p className="text-xs text-slate-400">거래하실 자산과 연결 방식을 선택하세요</p>
        </div>
      </div>

      {/* 본문 — BrokerPicker 가 길어질 수 있어 스크롤.
          min(26rem, 100vh-20rem) — 26rem 은 rem 이라 배율을 올리면 창보다 커졌다.
          1366x768 노트북(창 730)에서 115%부터 카드가 위 단계표시(1-2-3)와 아래
          이용약관·개인정보처리방침을 덮었고(115% 41.2/33px · 145% 146.9/136.5px),
          145%에서는 카드가 창 위아래로 36.8px씩 잘렸다 — 바깥이 overflow-hidden 이라
          스크롤로도 못 되돌린다. 20rem = 위 단계표시 띠(4.75rem)+아래 고지 띠(4rem)+헤더 몫.
          이 칸은 원래도 overflow-y-auto 라 줄여도 고객이 잃는 것은 없다. */}
      <div className="space-y-4 max-h-[min(26rem,calc(100vh-20rem))] overflow-y-auto pr-1">
        {/* ★가입을 마친 고객에게 «무엇이 끝났고 다음이 무엇인지»를 말한다
            (조각 ⓐ-2ᵐᵒᵇ²ᵇ¹ᵃ¹″ᵃ³)★ 종전에는 가입창이 소리 없이 사라지고 이 화면이
            대신 떠 있었다 — 가입이 됐다는 말조차 없었다.
            ★카드 높이를 늘리지 않는다★ 이 칸은 이미 제 몫의 overflow-y-auto 를 갖고
            있고 바깥 카드 칸은 2단계에서 스크롤을 안 건 자리다(`LoginScreen` 주석).
            그래서 바깥이 아니라 **이 안**에 넣는다 — 1280×720 에서 본문이 잘리지 않는다. */}
        {doneNote && (
          <div
            role="status"
            className="rounded-xl border border-profit/40 bg-navy-950 px-4 py-3
                       text-xxs leading-relaxed text-slate-300"
          >
            {doneNote}
          </div>
        )}

        {/* ★[뒤로] 로 물러났다 되돌아온 고객에게 «무엇을 되살렸고 무엇은 안 되살렸는지»
            말한다 (조각 ⓐ-2ᵐᵒᵇ²ᵇ¹ᵃ¹″ᵃ³ᵃ¹ᵃ¹)★ 고른 칸은 이미 다시 채워져 있지만, 키 칸은
            일부러 비워 둔다 — 그 사실을 안 적으면 「다 기억했네」 하고 빈 칸인 채로
            [연결 테스트] 를 눌러 실패한다. 문구 판정은 순수 함수가 한다.
            ★카드 높이를 늘리지 않는다★ `doneNote` 와 같은 칸(이 안은 overflow-y-auto)이다. */}
        {resumedNote && (
          <div
            role="status"
            className="rounded-xl border border-navy-700 bg-navy-950 px-4 py-3
                       text-xxs leading-relaxed text-slate-400"
          >
            {resumedNote}
          </div>
        )}

        {/* 계층형 브로커 선택 (공용) */}
        <BrokerPicker value={sel} onChange={handleSelect} />

        {/* 키 입력 — 로그인 방식이 needsKey 일 때만 노출 */}
        {method && needsKey && (
          <div className="space-y-4">
            <div>
              <label className="text-xs text-slate-400 mb-1.5 block">{method.keyLabel}</label>
              <input
                type="text"
                value={apiKey}
                onChange={(e) => { setApiKey(e.target.value); setTestResult(null) }}
                placeholder={`${method.keyLabel} 입력`}
                className="w-full bg-navy-800 border border-navy-600 rounded-lg px-4 py-2.5 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-alpha-500 font-mono transition-colors"
              />
            </div>
            {needsSecret && (
              <div>
                <label className="text-xs text-slate-400 mb-1.5 block">{method.secretLabel}</label>
                <input
                  type="password"
                  value={apiSecret}
                  onChange={(e) => { setApiSecret(e.target.value); setTestResult(null) }}
                  placeholder={`${method.secretLabel} 입력`}
                  className="w-full bg-navy-800 border border-navy-600 rounded-lg px-4 py-2.5 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-alpha-500 font-mono transition-colors"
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
          </div>
        )}

        {/* 키 불요(OCX) 방식 — 짧은 안내만 */}
        {method && !needsKey && (
          <div className="bg-blue-600/10 border border-blue-500/30 rounded-lg px-3 py-2 text-xxs text-blue-200">
            설치 후 HTS 로그인으로 연결됩니다. 앱키 입력은 필요하지 않습니다.
          </div>
        )}

        {/* Test result — ★백엔드가 꺼져 있을 때의 「성공」은 실계좌를 본 것이 아니다
            (조각 ⓐ-2ᵐᵒᵇ²ᵇ¹ᵃ¹″ᵃ³ᵃ¹ᵃ¹ᵃ²)★
            종전에는 `testResult === 'success'` 하나로 초록 「실계좌가 확인되었습니다」를
            적었다. 그런데 fallback 은 `apiKey.length >= 16` 글자 수만(키 불요 방식은
            아무것도) 보고 success 를 적으므로, 증권사에 한 번도 닿지 않은 채 확인했다고
            말하고 있었다 — §178 위반이다. 이제 결과와 «근거»를 함께 받아 순수 함수가
            문구·색을 고른다. 열리는 조건(`disabled`)은 **0줄 안 건드렸다.** */}
        {outcome && (
          <div className={`flex items-center gap-2 rounded-lg px-3 py-2 ${
            outcome.tone === 'ok' ? 'bg-profit/10 border border-profit/20'
              : outcome.tone === 'fail' ? 'bg-loss/10 border border-loss/20'
                : 'bg-amber-500/10 border border-amber-500/30'
          }`}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className={`shrink-0 ${
              outcome.tone === 'ok' ? 'text-profit' : outcome.tone === 'fail' ? 'text-loss' : 'text-amber-300'
            }`}>
              {outcome.tone === 'ok' ? (
                <polyline points="20,6 9,17 4,12"/>
              ) : (
                <>
                  <circle cx="12" cy="12" r="10"/>
                  <line x1="12" y1="8" x2="12" y2="12"/>
                  <line x1="12" y1="16" x2="12" y2="16"/>
                </>
              )}
            </svg>
            <span className={`text-xs leading-relaxed ${
              outcome.tone === 'ok' ? 'text-profit' : outcome.tone === 'fail' ? 'text-loss' : 'text-amber-200'
            }`}>{outcome.text}</span>
          </div>
        )}

        {/* ★「메인 화면으로 진입」 이 왜 회색인지 말한다 (조각 ⓐ-2ᵐᵒᵇ²ᵇ¹ᵃ¹″ᵃ³ᵃ¹ᵃ¹ᵃ)★
            종전에는 `testResult === null` 인 동안 이 자리가 통째로 비어 있어, 잠긴
            이유를 적는 곳이 화면에 0곳이었다. 특히 [뒤로] 로 물러났다 돌아온 고객은
            고른 것이 다 되살아나 있는데(ᵃ³ᵃ¹ᵃ¹) 초록 표시만 없고 버튼이 회색이라,
            다 해 놓은 화면이 그냥 안 눌리는 것으로 보였다.
            ★결과를 되살리지 않는다(§178)★ 지난 성공은 지금 없는 키로 통과한 것이다 —
            그래서 결과가 아니라 **다음에 할 일**을 적는다. 문구 판정은 순수 함수가 한다.
            ★카드 높이★ 위 결과 칸과 배타다(`brokerTestHint` 가 결과가 있으면 `null`).
            이 안은 `overflow-y-auto` 라 밀려도 잘리지 않는다. */}
        {testHint && (
          <p role="status" className="text-xxs leading-relaxed text-slate-500 px-1">
            {testHint}
          </p>
        )}

        <button
          onClick={handleTest}
          disabled={!canTest}
          className="w-full bg-navy-800 hover:bg-navy-700 disabled:opacity-40 border border-navy-600 text-slate-300 text-sm py-2.5 rounded-lg transition-colors flex items-center justify-center gap-2"
        >
          {testing ? (
            <>
              <svg className="animate-spin w-4 h-4" viewBox="0 0 24 24" fill="none">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/>
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"/>
              </svg>
              연결 테스트 중...
            </>
          ) : '연결 테스트'}
        </button>

        {/* ★만들어진 계좌가 무엇까지 확인됐는지 (조각 ⓐ-2ᵐᵒᵇ²ᵇ¹ᵃ¹″ᵃ³ᵃ¹ᵃ¹ᵃ²ᵇ)★
            색·아이콘·문구는 둘째 계좌를 만드는 `InstanceAddModal` 과 **한 벌**이다.
            'verified'   = 거래소가 이 키로 잔고를 실제로 돌려줬다
            'unverified' = 계좌만 만들어졌다(확인 경로가 없는 자산군)
            'unreachable'= 물어봤는데 답을 못 받았다 — 그래도 계좌는 만들어졌다 */}
        {verdict && (
          <div
            role="status"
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

        {/* 인스턴스 생성 실패 — 정직한 에러 표시(진행 차단) */}
        {createError && (
          <div className="flex items-center gap-2 bg-loss/10 border border-loss/20 rounded-lg px-3 py-2">
            <span className="text-xs text-loss">{createError}</span>
          </div>
        )}

        <button
          onClick={handleConfirm}
          disabled={(testResult !== 'success' && !skipping && !verdict) || creating || verifying}
          className="w-full bg-alpha-500 hover:bg-alpha-600 disabled:opacity-40 text-white font-semibold py-2.5 rounded-lg transition-colors text-sm flex items-center justify-center gap-2"
        >
          {verifying ? (
            <>
              <svg className="animate-spin w-4 h-4" viewBox="0 0 24 24" fill="none">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/>
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"/>
              </svg>
              거래소에 연결 확인 중...
            </>
          ) : verdict ? '확인했습니다 — 메인 화면으로' : creating ? (
            <>
              <svg className="animate-spin w-4 h-4" viewBox="0 0 24 24" fill="none">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/>
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"/>
              </svg>
              인스턴스 생성 중...
            </>
          ) : '메인 화면으로 진입'}
        </button>

        <button
          onClick={() => setShowMockNotice(true)}
          className="w-full text-xs text-slate-500 hover:text-slate-300 py-1 transition-colors"
        >
          나중에 연동하기 (모의투자 모드)
        </button>
      </div>

      {/* 모의투자 모드 안내 팝업 (2026-07-11) — 두 계좌의 «차이»만 적는다(권유 아님) */}
      {showMockNotice && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
          onClick={() => setShowMockNotice(false)}
        >
          <div
            className="w-[380px] max-w-[92vw] bg-navy-900 border border-navy-700 rounded-2xl shadow-2xl p-6"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-labelledby="mock-notice-title"
          >
            <div className="flex items-center gap-2.5 mb-3">
              <div className="w-9 h-9 rounded-full bg-alpha-500/15 border border-alpha-500/30 flex items-center justify-center shrink-0">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-alpha-400">
                  <circle cx="12" cy="12" r="10"/>
                  <line x1="12" y1="8" x2="12" y2="13"/>
                  <line x1="12" y1="16.5" x2="12" y2="16.5"/>
                </svg>
              </div>
              <h3 id="mock-notice-title" className="text-base font-bold text-bright">모의투자 모드 안내</h3>
            </div>

            <p className="text-sm text-slate-300 leading-relaxed">
              모의투자는 실계좌 매매와 <b className="text-slate-100">호가·체결·슬리피지</b> 등에서
              차이가 있을 수 있습니다. 실제 체결 환경은{' '}
              <b className="text-alpha-300">실계좌에서만 그대로 재현됩니다.</b>
            </p>
            <p className="mt-2 text-xs text-slate-500 leading-relaxed">
              모의투자로 시작하셔도 언제든 실계좌를 연동해 전환할 수 있습니다.
            </p>

            <div className="mt-5 flex items-center gap-2">
              <button
                type="button"
                onClick={proceedMock}
                className="flex-1 py-2.5 bg-navy-800 hover:bg-navy-700 border border-navy-600 text-slate-300 text-sm rounded-lg transition-colors"
              >
                모의투자로 계속
              </button>
              <button
                type="button"
                onClick={() => setShowMockNotice(false)}
                className="flex-1 py-2.5 bg-alpha-500 hover:bg-alpha-600 text-white text-sm font-semibold rounded-lg transition-colors"
              >
                실계좌 연동하기
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
