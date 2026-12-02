import { useState, useEffect } from 'react'
import { saveExchangeKey, listExchangeKeys, deleteExchangeKey, getAuthToken } from '../../api/backend'
import { toastError, toastSuccess } from '../Toast'
import { apiErrorText, NETWORK_FAIL_RETRY_ADVICE } from '../../lib/apiErrorText'
import {
  exchangeKeyListView,
  exchangeKeyHintText,
  exchangeKeyDateText,
  exchangeKeyUnreadableText,
  type ExchangeKeyEntry,
} from '../../lib/exchangeKeyList'

interface Props {
  onClose: () => void
}

const EXCHANGES = [
  { id: 'upbit',   name: '업비트',   ko: '업비트' },
  { id: 'bithumb', name: '빗썸',     ko: '빗썸' },
  { id: 'coinone', name: '코인원',   ko: '코인원' },
] as const

type ExchangeId = (typeof EXCHANGES)[number]['id']

export default function CryptoExchangeModal({ onClose }: Props) {
  const [exchange, setExchange] = useState<ExchangeId>('upbit')
  const [accessKey, setAccessKey] = useState('')
  const [secretKey, setSecretKey] = useState('')
  const [registered, setRegistered] = useState<ExchangeKeyEntry[]>([])
  // ★§178★ 조회 실패를 삼키면 '못 읽었다' 가 '등록된 것이 없다' 로 보인다.
  //   키를 이미 걸어 둔 고객이 그걸 지워졌다고 읽고 같은 키를 다시 등록한다.
  const [listLoaded, setListLoaded] = useState(false)
  // ★사유를 버리지 않는다★ 종전에는 `catch` 가 예외를 통째로 삼켜서, 목록 블록이
  //   갈래와 무관하게 「네트워크를 확인하라」고만 했다. 이 라우트는
  //   로그인이 필요하므로(`app/api/routes/crypto.py:370`) 세션이 끝난 회·서버가
  //   500 을 낸 회가 전부 그 말로 합류했고, 서버가 답을 한 날에도 고객이 제
  //   공유기를 붙잡았다. 문장은 여기서 짓지 않는다 — `apiErrorText` 한 벌이 짓는다.
  const [listErr, setListErr] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [msg, setMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null)
  const authed = !!getAuthToken()

  const refresh = async () => {
    if (!authed) return
    try {
      const list = await listExchangeKeys()
      setRegistered(list)
      setListLoaded(true)
      setListErr(null)
    } catch (e) {
      // 사유는 아래 목록 블록이 말한다. 이미 읽어 둔 목록은 지우지 않는다.
      setListLoaded(false)
      setListErr(apiErrorText(e, NETWORK_FAIL_RETRY_ADVICE))
    }
  }

  useEffect(() => { refresh() }, [])

  const listView = exchangeKeyListView({ loaded: listLoaded, entries: registered, authed, reason: listErr })
  const exchangeLabel = (id: string) =>
    EXCHANGES.find((e) => e.id === id)?.ko ?? id

  const handleSave = async () => {
    if (!accessKey || !secretKey) {
      setMsg({ kind: 'err', text: 'Access/Secret 둘 다 입력 필요' })
      return
    }
    setLoading(true)
    setMsg(null)
    try {
      const r = await saveExchangeKey({ exchange, access_key: accessKey, secret_key: secretKey })
      setMsg({ kind: 'ok', text: r.message })
      setAccessKey('')
      setSecretKey('')
      refresh()
    } catch (e) {
      // ★조각 ㋖ᶜ★ `apiFetch`(`api/backend.ts:248`)는 실패를 늘
      //   `` `${path} → ${status}: ${본문}` `` 으로 던진다. 그대로 찍으면 고객이
      //   `/api/crypto/exchange-key → 400: {"detail":"지원 거래소: …"}` 를 읽는다.
      //   ★접두사는 남긴다★ 이 상자에는 제목이 없어 무엇이 실패했는지 말하는 것이
      //   이 한 마디뿐이다. 사유가 없으면 상태코드가 괄호로 남는다(문의 단서).
      setMsg({ kind: 'err', text: `저장 실패: ${apiErrorText(e, '잠시 후 다시 시도해주세요.')}` })
    } finally {
      setLoading(false)
    }
  }

  const handleDelete = async (ex: string) => {
    // 목록·오류 문구는 한글 거래소명을 쓰는데 여기만 `upbit` 였다 — 같은 말로 맞춘다.
    if (!confirm(`${exchangeLabel(ex)} API 키를 삭제하시겠습니까?`)) return
    try {
      await deleteExchangeKey(ex)
      toastSuccess(`${exchangeLabel(ex)} 키 삭제됨`)
      refresh()
    } catch (e) {
      // 토스트에도 제목이 없다 — 어느 거래소의 무엇이 실패했는지 여기서 말한다.
      toastError(`${exchangeLabel(ex)} 키 삭제 실패: ${apiErrorText(e, '잠시 후 다시 시도해주세요.')}`)
    }
  }

  return (
    <div
      className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50"
      onClick={onClose}
    >
      {/* ★조각 ㋸⁗³ᵐ²ᵍ³ — `max-h-full overflow-y-auto` 두 개는 장식이 아니다★
          이 오버레이는 `items-center` 라 카드가 뷰포트보다 크면 **위아래로 똑같이** 밀려
          나가고, 어디에도 스크롤 조상이 없어 밀려난 부분에 닿을 방법이 아예 없었다.
          실측(`_preview_cryptoexchange.html`, 로컬 Pretendard 적재 확인):
          창높이 2(720=`electron/main.ts:326` minHeight · 900=기본) × 배율 4 × 굵은글씨 2
          × 상태 5 = **80행 중 6행이 유죄**였다. 최악은 창720·145%·거래소 3곳 등록 +
          저장 실패 문구 — 카드 837.3px 가 720px 안에 들어가려다 **위로 58.7px · 아래로
          58.7px** 잘렸다. 위 58.7px 은 제목줄과 **[×] 닫기 버튼**이고, 아래 58.7px 은
          마지막 거래소 줄과 그 **[삭제] 버튼**이다 — 즉 키를 세 개 걸어 둔 고객이
          큰글씨를 켜면 등록한 키를 지울 수가 없었다.
          `frame:false`(`:328`)라 창높이가 곧 뷰포트 높이다 — 720 은 고객이 실제로 만들 수
          있는 가장 작은 창이다. 고친 뒤 같은 80행에서 유죄 **0**. */}
      <div
        className="bg-navy-900 border border-navy-700 rounded-2xl p-6 w-full max-w-md shadow-2xl max-h-full overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between mb-4">
          <div>
            <h2 className="text-lg font-bold text-bright">코인 거래소 연결</h2>
            <p className="text-xs text-slate-500 mt-1">AES-256 암호화로 서버에 저장됩니다</p>
          </div>
          <button onClick={onClose} className="text-slate-500 hover:text-slate-300 text-xl">×</button>
        </div>

        {!authed && (
          <div className="bg-warn/10 border border-warn/20 text-warn text-xxs rounded p-2 mb-3">
            로그인이 필요합니다.
          </div>
        )}

        {/* ★어느 키인지 못박는다★ 서버에는 키가 두 자리 있다 — 여기(계정 단위,
            `ExchangeCredential`)와 매매화면 인스턴스(인스턴스 단위). 여기 등록한 키는
            코인 잔고 조회(`/api/crypto/balance`)와 코인 전략 실행이 쓰고, 인스턴스 주문은
            인스턴스에 등록한 키를 쓴다. 안 적으면 여기 걸고 주문이 되기를 기다린다. */}
        <div className="bg-navy-800/60 border border-navy-700 text-slate-400 text-[0.625rem] leading-relaxed rounded p-2 mb-3">
            여기 등록한 키는 <span className="text-slate-300">코인 잔고 조회</span>와{' '}
            <span className="text-slate-300">코인 전략 실행</span>에 쓰입니다.
            매매화면의 인스턴스 주문은 인스턴스에 등록한 키를 사용합니다.
        </div>

        {/* 거래소 선택 */}
        <div className="grid grid-cols-3 gap-1 mb-3">
          {EXCHANGES.map((ex) => (
            <button
              key={ex.id}
              onClick={() => setExchange(ex.id)}
              className={`py-2 rounded-lg text-xs font-medium transition-colors ${
                exchange === ex.id
                  ? 'bg-blue-600/30 border border-blue-500/50 text-blue-300'
                  : 'bg-navy-800 border border-navy-600 text-slate-400 hover:border-navy-500'
              }`}
            >
              {ex.ko}
            </button>
          ))}
        </div>

        <div className="space-y-2">
          <input
            type="text"
            value={accessKey}
            onChange={(e) => setAccessKey(e.target.value)}
            placeholder="Access Key"
            className="w-full bg-navy-800 border border-navy-600 rounded-lg px-3 py-2 text-xs text-slate-100 font-mono focus:outline-none focus:border-alpha-500"
            autoComplete="off"
          />
          <input
            type="password"
            value={secretKey}
            onChange={(e) => setSecretKey(e.target.value)}
            placeholder="Secret Key"
            className="w-full bg-navy-800 border border-navy-600 rounded-lg px-3 py-2 text-xs text-slate-100 font-mono focus:outline-none focus:border-alpha-500"
            autoComplete="off"
          />
        </div>

        {msg && (
          <div
            className={`text-xxs px-2 py-1.5 rounded-md mt-2 ${
              msg.kind === 'ok'
                ? 'bg-profit/10 text-profit border border-profit/30'
                : 'bg-loss/10 text-loss border border-loss/30'
            }`}
          >
            {msg.text}
          </div>
        )}

        <button
          onClick={handleSave}
          disabled={loading || !authed}
          className="w-full mt-3 py-2 bg-alpha-500 hover:bg-alpha-600 disabled:opacity-50 text-white text-xs font-semibold rounded-lg transition-colors"
        >
          {loading ? '저장 중...' : '저장'}
        </button>

        {/* 등록된 거래소 — 못 읽은 것과 읽었고 없는 것을 가른다(§178) */}
        <div className="mt-4 pt-3 border-t border-navy-700">
          <div className="text-xxs text-slate-500 mb-2">등록된 거래소</div>
          {listView.kind === 'ready' ? (
            <div className="space-y-1">
              {listView.entries.map((r) => {
                const hint = exchangeKeyHintText(r)
                const day = exchangeKeyDateText(r)
                const unreadable = exchangeKeyUnreadableText(r)
                return (
                  <div key={r.exchange} className="flex items-center justify-between gap-2 bg-navy-800 rounded px-3 py-2">
                    <div className="min-w-0">
                      <div className="text-xs text-slate-200">{exchangeLabel(r.exchange)}</div>
                      {/* 없는 값에 자리를 만들지 않는다 — 힌트·등록일은 있을 때만 찍는다 */}
                      {/* ★조각 ㋿⁵⁶ — 이 줄만 px 고정이라 큰글씨(115/130/145%)가 안 걸렸다★
                          어느 키가 걸려 있는지를 말하는 화면 안 유일한 글자인데(서버는 평문을
                          절대 안 준다 — `crypto.py:256` 이 앞 6자+`***`), 윗줄 거래소명(`text-xs`)과
                          옆 [삭제](`text-xxs`)는 rem 이라 이미 커져서 **주변만 커지고 힌트만 제자리**였다.
                          실측(`_measure_exkeyhint.cjs`, 빌드된 실제 CSS · Pretendard/JetBrains Mono 적재 확인):
                          창폭 2종(1280=`electron/main.ts:325` minWidth · 1920) × 배율 4 × px/rem ×
                          내용 3종(힌트+등록일 / 힌트만 / 등록일만) = **48케이스, 잘림 0건.**
                          이 칸은 `min-w-0` flex 자식이라 **내용 폭으로 잡힌다**(`truncate` 는 발동 안 하는
                          안전망) — 행 안쪽 여유가 최악(145%)에도 310.11px 남는다. `max-w-md`(28rem)는
                          145% 에서도 649.59px 라 1280 창폭에 **한 번도 안 물었다**(1280·1920 동일).
                          100% 는 px 와 소수점까지 동일 = 기본 화면 0픽셀 변화.
                          §178 비용은 세로다 — 행 높이가 145% 에서 67.19→73.94px. 거래소 3곳·창높이 720
                          (`main.ts:326` minHeight)에서 카드 408.67→428.92px 로, 뷰포트 720 안에 291px
                          남기고 들어간다(밀려 잘린 케이스 0/8). */}
                      {(hint || day) && (
                        <div className="text-[0.625rem] text-slate-500 font-mono truncate">
                          {[hint, day].filter(Boolean).join(' · ')}
                        </div>
                      )}
                      {/* ★서버가 이 키를 못 읽는 회 — 종전에는 이 줄이 0글자였다★
                          안 풀린 행은 `access_key_hint` 가 null 로 와서 위 줄에 **등록일만**
                          찍혔다 ⟹ 2026-09-02 에 걸어 둔 멀쩡한 업비트와 한 픽셀도 다르지
                          않았다. 그런데 그 거래소의 잔고·보유·주문은 전부 409 로 막혀 있다
                          (`api/routes/crypto.py:443` · `credential_error_text.py`).
                          [삭제] 는 바로 옆에 있는데 **어느 줄을 눌러야 하는지 말하는 글자가
                          없었다** — 그 한 줄을 여기 적는다.
                          ★`truncate` 를 걸지 않는다★ 이 문장의 끝(「삭제하고 다시 등록해
                          주세요」)이 고객이 할 일이다. 잘리면 적은 값이 0이 된다. */}
                      {unreadable && (
                        <div className="text-[0.625rem] text-warn mt-0.5 leading-snug">
                          ⚠ {unreadable}
                        </div>
                      )}
                    </div>
                    <button
                      onClick={() => handleDelete(r.exchange)}
                      className="shrink-0 text-xxs text-loss hover:underline"
                    >
                      삭제
                    </button>
                  </div>
                )
              })}
            </div>
          ) : (
            <div className="text-xxs text-slate-500 bg-navy-800/60 rounded px-3 py-2">
              {listView.message}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
