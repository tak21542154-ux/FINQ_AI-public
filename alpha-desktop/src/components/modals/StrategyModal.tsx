/**
 * StrategyModal — 전략매매 등록 (구 알파 '환경설정' 폼 → 실동작 예약매매 엔진)
 *
 * 2026-07 재배선: 폼 본문을 공용 `StrategyForm` 으로 추출(중복 제거).
 *   이 모달은 StrategyForm(modal 모드)을 감싸는 얇은 팝업 쉘 — 헤더 + 스크롤 컨테이너.
 *   등록/취소 버튼과 모든 폼 로직(createScheduled 사전동의 예약매매)은 StrategyForm 이 담당.
 *   동일 폼을 OrderPanel/CoinOrderPanel 전략매매 탭(inline 모드)에서도 재사용.
 * 자본시장법: 사용자 사전 동의(체크+서명) 필수 — StrategyForm 내부에서 강제.
 */
import { useMemo } from 'react'
import { useAppStore } from '../../store/useAppStore'
import { brokerAssetClass, type AssetClass } from '../../types'
import { getAuthToken } from '../../api/backend'
import { strategyModalSubtitle } from '../../lib/strategyModalSubtitle'
import StrategyForm from '../trading/StrategyForm'

export default function StrategyModal() {
  const { setShowStrategyModal, instances, activeInstanceId } = useAppStore()
  const close = () => setShowStrategyModal(false)

  const activeInst = useMemo(
    () => instances.find((i) => i.id === activeInstanceId) ?? instances[0],
    [instances, activeInstanceId],
  )
  const assetClass: AssetClass = activeInst
    ? (activeInst.assetClass ?? brokerAssetClass(activeInst.brokerType))
    : 'stock'

  // 부제는 `activeInst` 유무가 아니라 **등록을 막는 것이 무엇인지**를 말한다.
  // `InstanceAddModal` 은 미로그인 시 `backendId` 없는 로컬 인스턴스를 만들므로,
  // `activeInst` 가 있다고 등록할 수 있는 것이 아니다 — 판정 순서를
  // `StrategyForm.handleSave`(로그인 → 계좌 연결)와 같게 맞춘다.
  const subtitle = strategyModalSubtitle({
    loggedIn: !!getAuthToken(),
    hasAccount: !!activeInst?.backendId,
    brokerName: activeInst?.brokerName,
    assetClass: activeInst ? assetClass : undefined,
  })

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm">
      <div className="bg-navy-900 border border-navy-700 rounded-2xl w-[720px] max-h-[88vh] flex flex-col shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-navy-700 shrink-0">
          <div>
            <h2 className="text-base font-bold text-bright">전략매매 등록 — 환경설정</h2>
            <p className={`text-xxs mt-0.5 ${subtitle.blocked ? 'text-warn' : 'text-slate-400'}`}>
              {subtitle.text}
            </p>
          </div>
          <button onClick={close} className="text-slate-400 hover:text-bright hover:bg-navy-700 w-8 h-8 flex items-center justify-center rounded-lg transition-colors">✕</button>
        </div>

        {/* 폼 본문 (공용 StrategyForm — 등록/취소 버튼 포함) */}
        <div className="flex-1 overflow-auto p-6">
          <StrategyForm mode="modal" onDone={close} />
        </div>
      </div>
    </div>
  )
}
