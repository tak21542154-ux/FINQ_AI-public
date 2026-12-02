/**
 * RemoteSupportModal — 원격 지원 요청 안내.
 *
 * 회장님 지시: 처음 쓰는 고객이 어려울 수 있으니 고객센터 전화번호 옆에 '원격요청'을
 * 두어, 상담원이 원격으로 초기 설정을 도와줄 수 있게 안내한다.
 * (정직 원칙: 존재하지 않는 원격 URL 을 지어내지 않고, 전화 상담 → 원격 프로그램
 *  실행 안내만 제공. 실제 원격 세션은 상담원이 발급하는 코드로 연결.)
 */
interface Props {
  onClose: () => void
}

export default function RemoteSupportModal({ onClose }: Props) {
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center">
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} />
      <div className="relative z-10 w-[460px] max-h-[88vh] flex flex-col bg-navy-900 border border-navy-700 rounded-2xl shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-navy-700 shrink-0">
          <h2 className="text-base font-bold text-bright">🖥️ 원격 지원 요청</h2>
          <button
            onClick={onClose}
            className="w-8 h-8 flex items-center justify-center rounded-full text-slate-500 hover:text-slate-200 hover:bg-navy-700 transition-colors"
          >
            ✕
          </button>
        </div>

        {/* Body */}
        <div className="px-6 py-5 space-y-4 overflow-y-auto">
          <p className="text-xs text-slate-300 leading-relaxed break-keep">
            처음 설정이 어려우시면 상담원이 원격으로 도와드립니다. 아래 순서로 진행해 주세요.
          </p>
          <ol className="space-y-2.5">
            {[
              '고객센터 010-4694-5203 로 전화해 원격 지원을 요청합니다.',
              '상담원이 안내하는 원격 지원 프로그램을 실행합니다.',
              '화면에 표시되는 접속 코드를 상담원에게 알려주면 원격으로 설정을 도와드립니다.',
            ].map((step, i) => (
              <li key={i} className="flex gap-2.5 items-start">
                <span className="w-5 h-5 shrink-0 flex items-center justify-center rounded-full bg-alpha-500/20 text-alpha-300 text-xxs font-bold">
                  {i + 1}
                </span>
                <span className="text-xs text-slate-300 leading-relaxed break-keep">{step}</span>
              </li>
            ))}
          </ol>

          <div className="bg-navy-950 border border-navy-700 rounded-lg px-4 py-3 text-xxs text-slate-400 leading-relaxed break-keep">
            ⏰ 상담 시간: 평일 09:00 ~ 18:00 (주말·공휴일 제외)<br />
            🔒 원격 지원 중에도 API 키·비밀번호는 화면에 노출되지 않도록 주의하세요.
          </div>

          <a
            href="tel:010-4694-5203"
            className="block w-full text-center px-4 py-2.5 text-sm font-bold text-white bg-alpha-500 hover:bg-alpha-400 rounded-lg transition-colors"
          >
            📞 고객센터 010-4694-5203 전화
          </a>
        </div>
      </div>
    </div>
  )
}
