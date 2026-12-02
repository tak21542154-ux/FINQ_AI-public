import PageHeader from '../components/ui/PageHeader'
import { useHealth } from '../hooks/useHealth'

/**
 * Settings — 시스템설정
 *
 * ★§178 정직 원칙 — 가짜 "정상" 표시 제거됨★
 *   과거 이 페이지는 어떤 점검도 하지 않은 채 API 서버/DB/FCM 을 초록불 "정상"·
 *   "연결됨" 으로 고정 표시했고, 보안 항목도 '2FA 활성 / 세션 30분 /
 *   IP 화이트리스트 3개 / 마지막 백업 2시간 전' 을 하드코딩했다.
 *   백엔드가 죽어 있어도 화면은 전부 정상으로 보였다(성공 위장).
 *   이제 API 서버 상태만 실제 /api/health 폴링 결과로 표시하고,
 *   점검 API 가 없는 항목은 '확인 불가'로 명시한다.
 *   거래·보안 파라미터도 설정 API 미연동이므로 값을 지어내지 않고 '—' 로 둔다.
 */

type Tone = 'ok' | 'warn' | 'muted'

function StatusLine({ label, value, tone = 'muted' }: { label: string; value: string; tone?: Tone }) {
  const dot = tone === 'ok' ? 'status-dot--online' : tone === 'warn' ? 'status-dot--degraded' : 'status-dot--offline'
  const color = tone === 'ok' ? 'text-profit' : tone === 'warn' ? 'text-warn' : 'text-slate-400'
  return (
    <div className="flex justify-between items-center">
      <span className="text-slate-400 text-sm">{label}</span>
      <span className={`inline-flex items-center gap-1.5 text-sm font-medium ${color}`}>
        <span className={`status-dot ${dot}`} />
        {value}
      </span>
    </div>
  )
}

function InfoLine({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between items-center">
      <span className="text-slate-400 text-sm">{label}</span>
      <span className="text-sm font-medium text-slate-400 tabular-nums">{value}</span>
    </div>
  )
}

const cardCls = 'rounded-xl p-6 bg-gradient-to-br from-navy-800 to-navy-850 border border-navy-700 shadow-card'
const noteCls = 'mt-4 text-xxs text-slate-500 leading-relaxed'

const DASH = '—'

export default function Settings() {
  const { status } = useHealth()

  const apiTone: Tone = status === 'online' ? 'ok' : status === 'checking' ? 'warn' : 'muted'
  const apiValue = status === 'online' ? '정상' : status === 'checking' ? '확인 중…' : '연결 끊김'

  return (
    <div className="p-6 min-h-screen">
      <PageHeader
        icon="⚙️"
        title="시스템설정"
        subtitle="서버·거래·알림·보안 운영 파라미터 (설정 API 미연동 — 조회 전용)"
      />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className={cardCls}>
          <h3 className="text-sm font-bold text-white mb-4 flex items-center gap-2">🖥️ 서버 설정</h3>
          <div className="space-y-3.5">
            <StatusLine label="API 서버" value={apiValue} tone={apiTone} />
            <StatusLine label="DB 상태" value="확인 불가" tone="muted" />
            <StatusLine label="FCM 푸시" value="확인 불가" tone="muted" />
            <StatusLine label="증권사 API" value="확인 불가" tone="muted" />
          </div>
          <p className={noteCls}>
            API 서버만 <code>/api/health</code> 실시간 폴링 결과입니다. DB·FCM·증권사는 점검 API가 없어
            상태를 알 수 없으며, 추정해서 '정상'으로 표시하지 않습니다.
          </p>
        </div>

        <div className={cardCls}>
          <h3 className="text-sm font-bold text-white mb-4 flex items-center gap-2">📈 거래 설정</h3>
          <div className="space-y-3.5">
            <InfoLine label="시스템 트레이딩 시간" value={DASH} />
            <InfoLine label="최대 동시 종목" value={DASH} />
            <InfoLine label="일일 손실한도" value={DASH} />
            <InfoLine label="수수료율" value={DASH} />
          </div>
          <p className={noteCls}>
            설정 조회·저장 API가 연동되지 않아 실제 운영값을 표시할 수 없습니다. 예시 값을 실제 설정처럼
            보여주지 않습니다.
          </p>
        </div>

        <div className={cardCls}>
          <h3 className="text-sm font-bold text-white mb-4 flex items-center gap-2">🔔 알림 설정</h3>
          <div className="space-y-3">
            {['신규 회원 가입', '대량 주문 감지', '손실 한도 도달', '서버 오류'].map((item) => (
              <InfoLine key={item} label={item} value={DASH} />
            ))}
          </div>
          <p className={noteCls}>알림 설정 API 미연동 — 현재 켜짐/꺼짐 상태를 알 수 없습니다.</p>
        </div>

        <div className={cardCls}>
          <h3 className="text-sm font-bold text-white mb-4 flex items-center gap-2">🔒 보안 설정</h3>
          <div className="space-y-3.5">
            <InfoLine label="2FA 필수" value={DASH} />
            <InfoLine label="세션 타임아웃" value={DASH} />
            <InfoLine label="IP 화이트리스트" value={DASH} />
            <InfoLine label="마지막 백업" value={DASH} />
          </div>
          <p className={noteCls}>보안 설정 조회 API 미연동 — 값을 지어내지 않습니다.</p>
        </div>
      </div>
    </div>
  )
}
