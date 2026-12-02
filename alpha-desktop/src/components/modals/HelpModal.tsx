/**
 * HelpModal — 궁금사항(FAQ) + 기기 변경 시 데이터 이전(백업/복원).
 *
 * 회장님 지시: 처음 쓰는 고객이 어려울 수 있으니 '궁금사항' 메뉴를 추가하고,
 * 기기 이동 시 로컬 데이터(전략 종목·설정)를 옮기는 방법을 안내한다.
 * 로컬 백업/복원은 lib/localBackup 유틸 사용(민감정보 제외).
 */
import { useState } from 'react'
import { exportLocalData, importLocalDataFromFile } from '../../lib/localBackup'
import { toastSuccess, toastError } from '../Toast'

interface Props {
  onClose: () => void
}

const FAQ: { q: string; a: string }[] = [
  {
    q: '거래소/증권사는 어떻게 등록하나요?',
    a: '상단 인스턴스 줄의 [+ 추가] 또는 대시보드의 [포트폴리오 추가]에서 거래소/증권사와 연결 방식(앱키 또는 HTS 로그인)을 선택해 등록합니다. 코인은 API 키, 키움 등은 HTS(영웅문) 로그인 방식이 편리합니다.',
  },
  {
    q: '예수금·평가금액이 0으로 보여요.',
    a: '연결된 계좌의 실제 잔고가 0이면 정직하게 0으로 표시됩니다(가짜 금액을 만들지 않습니다). 거래소 앱에서 예수금을 입금하거나, 자산이 있는 계좌의 API 키가 맞는지 확인해 주세요.',
  },
  {
    q: '전략(예약매매)은 어떻게 등록하나요?',
    a: '실시간 매매 화면에서 종목을 선택하고 주문창의 [전략매매] 탭에서 조건을 설정해 등록합니다. 등록된 전략은 사전에 설정한 조건을 감시하다 자동으로 진입/청산합니다.',
  },
  {
    q: '매일 나오는 동의 팝업은 무엇인가요?',
    a: '시스템트레이딩 이용에 대한 법적 안내와 그날의 매매 시작 동의입니다. 하루 1회만 표시되며, 동의해야 매매 화면을 이용할 수 있습니다.',
  },
  {
    q: '기기를 바꾸면 등록한 설정이 사라지나요?',
    a: '레이아웃·탭 순서·즐겨찾기 등 로컬 설정은 이 기기에 저장됩니다. 기기를 바꾸기 전 아래 [데이터 내보내기]로 백업 파일을 만들어 새 기기에서 [데이터 불러오기]로 복원하세요. 전략·인스턴스는 계정에 연동되어 로그인 시 함께 복원됩니다.',
  },
]

export default function HelpModal({ onClose }: Props) {
  const [open, setOpen] = useState<number | null>(0)

  const doExport = () => {
    try {
      const n = exportLocalData()
      toastSuccess(`백업 파일을 저장했습니다 (${n}개 항목). 새 기기에서 [불러오기] 하세요.`)
    } catch {
      toastError('백업 내보내기에 실패했습니다.')
    }
  }

  const doImport = () => {
    importLocalDataFromFile((r) => {
      if (r.ok) {
        toastSuccess(`복원 완료 (${r.count}개 항목). 잠시 후 새로고침합니다.`)
        setTimeout(() => window.location.reload(), 1200)
      } else {
        toastError(r.error || '복원에 실패했습니다.')
      }
    })
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center">
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} />
      <div className="relative z-10 w-[35rem] max-h-[88vh] flex flex-col bg-navy-900 border border-navy-700 rounded-2xl shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-navy-700 shrink-0">
          <h2 className="text-base font-bold text-bright">❓ 궁금사항 · 도움말</h2>
          <button
            onClick={onClose}
            className="w-8 h-8 flex items-center justify-center rounded-full text-slate-500 hover:text-slate-200 hover:bg-navy-700 transition-colors"
          >
            ✕
          </button>
        </div>

        {/* Body */}
        <div className="px-6 py-5 space-y-5 overflow-y-auto">
          {/* 기기 변경 시 데이터 이전 */}
          <section className="bg-navy-950 border border-alpha-500/30 rounded-xl px-4 py-4">
            <h3 className="text-sm font-bold text-alpha-300 mb-1.5">📦 기기 변경 시 데이터 이전</h3>
            <p className="text-xxs text-slate-400 leading-relaxed break-keep mb-3">
              레이아웃·탭 순서·즐겨찾기 등 <b className="text-slate-200">로컬 설정</b>은 이 기기에 저장됩니다.
              기기를 바꾸기 전 <b className="text-slate-200">[데이터 내보내기]</b>로 백업 파일(.json)을 만들어,
              새 기기의 같은 메뉴에서 <b className="text-slate-200">[데이터 불러오기]</b>로 복원하세요.
              전략·인스턴스는 계정에 연동되어 로그인 시 함께 복원됩니다.
            </p>
            <div className="flex gap-2">
              <button
                onClick={doExport}
                className="flex-1 px-3 py-2 text-xs font-semibold text-white bg-alpha-500 hover:bg-alpha-400 rounded-lg transition-colors"
              >
                ⬇ 데이터 내보내기 (백업)
              </button>
              <button
                onClick={doImport}
                className="flex-1 px-3 py-2 text-xs font-semibold text-slate-200 border border-navy-600 hover:bg-navy-800 rounded-lg transition-colors"
              >
                ⬆ 데이터 불러오기 (복원)
              </button>
            </div>
          </section>

          {/* FAQ */}
          <section>
            <h3 className="text-sm font-bold text-bright mb-2">자주 묻는 질문</h3>
            <div className="space-y-1.5">
              {FAQ.map((item, i) => (
                <div key={i} className="border border-navy-700 rounded-lg overflow-hidden">
                  <button
                    onClick={() => setOpen(open === i ? null : i)}
                    className="w-full flex items-center justify-between gap-2 px-3 py-2 text-left text-xs text-slate-200 hover:bg-navy-800 transition-colors"
                  >
                    <span className="font-medium break-keep">{item.q}</span>
                    <span className="text-slate-500 shrink-0">{open === i ? '−' : '+'}</span>
                  </button>
                  {open === i && (
                    <div className="px-3 py-2 text-xxs text-slate-400 leading-relaxed break-keep border-t border-navy-800 bg-navy-950">
                      {item.a}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </section>

          <p className="text-xxs text-slate-600 text-center break-keep">
            추가 문의는 고객센터 <b className="text-slate-400">010-4694-5203</b> 또는 [원격요청]을 이용하세요.
          </p>
        </div>
      </div>
    </div>
  )
}
