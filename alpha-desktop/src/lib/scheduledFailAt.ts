/**
 * 「마지막 실패 사유」 옆에 붙일 **거절 시각** 한 조각.
 *
 * ★왜 필요한가★ 긴급정지(연속실패) 카드는 여태 브로커가 준 사유 문자열만
 * 그대로 찍었다(`last_fail_reason`). 그런데 그 문자열에는 시각이 거의 들어 있지
 * 않아서, 고객도 우리도 **「장중에 거절당한 것인지, 15:30 이후에 거절당한 것인지」**
 * 를 가릴 수 없었다. 그 둘은 원인이 전혀 다르다 —
 *   · 장중 거절   → 증거금·호가·종목 문제. 고치고 재개해야 한다.
 *   · 15:30 이후  → 그 시간대에 주문을 받는 거래소가 아니라서 난 거절.
 *                   같은 설정으로 재개하면 내일 또 3연속으로 정지된다.
 * 시각이 없으면 카드의 「원인 확인 후 재개하세요」 는 확인할 방법이 없는 말이다.
 *
 * ★시간대★ 서버는 두 자리 모두 `datetime.now(timezone.utc)` 로 **UTC** 를 넣는다
 * (`scheduled_strategy_engine.py` — 장 미개장 갈래·연속실패 갈래). 그런데 컬럼이
 * `TIMESTAMP`(offset 없음)라 응답 문자열에 `+00:00` 가 없을 수 있다. 그대로
 * `new Date()` 에 넣으면 브라우저가 **현지시각으로 오해**해 9시간 어긋난 시각을
 * 적는다 — 틀린 시각은 없는 것만 못하다(§178). 그래서 offset 이 없으면 UTC 로
 * 읽고, 한국 거래소 시간(KST)으로 되돌려 적는다.
 *
 * ★모르는 것은 적지 않는다★ 값이 없거나(옛 행 · 실패 이력 없음) 날짜로 읽히지
 * 않으면 **빈 문자열**을 돌려준다. 화면은 빈 문자열이면 괄호째 그리지 않는다.
 */

/** `Z` · `+09:00` · `-0500` 처럼 시간대가 붙어 있는가. */
const HAS_OFFSET = /(?:Z|[+-]\d{2}:?\d{2})$/i

const KST = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

const KST_TIME = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

const KST_DAY = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Seoul',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

/** 서버가 준 ISO 문자열 → Date. 못 읽으면 null(지어내지 않는다). */
export function parseFailAt(iso?: string | null): Date | null {
  if (typeof iso !== 'string') return null
  const raw = iso.trim()
  if (!raw) return null
  // 'YYYY-MM-DD HH:MM:SS'(공백 구분) 도 서버가 낼 수 있다 → 'T' 로 맞춘다.
  const t = raw.replace(' ', 'T')
  const d = new Date(HAS_OFFSET.test(t) ? t : `${t}Z`)
  return Number.isNaN(d.getTime()) ? null : d
}

/** `09/11 15:42 KST` — 못 읽으면 빈 문자열. */
export function scheduledFailAtLabel(iso?: string | null): string {
  const d = parseFailAt(iso)
  if (!d) return ''
  const p: Record<string, string> = {}
  for (const part of KST.formatToParts(d)) p[part.type] = part.value
  if (!p.month || !p.day || !p.hour || !p.minute) return ''
  return `${p.month}/${p.day} ${p.hour}:${p.minute} KST`
}

/**
 * `15:42 KST` — 날짜 없이 시:분만. 못 읽으면 빈 문자열.
 *
 * ★왜 여기에 더하나(2026-09-24 · `git grep` 으로 셌다 · 추측 0건)★ 전략 카드의
 * 「🔍 점검 진단」 옆 시각은 두 화면(`ScheduledStrategyPanel`·`StrategyRunList`)이
 * `new Date(x).toLocaleTimeString('ko-KR', …)` 으로 **기기 시간대**에 찍고 있었다.
 * 그런데 그 값(`last_check_at`)은 컬럼이 naive `TIMESTAMP` 라(`db/runtime_migrations.py`)
 * offset 없이 올 수 있고, 그때 JS 는 UTC 를 **기기 로컬**로 읽어 KST PC 에서도 9시간
 * 이르게 찍었다 — 멀쩡히 도는 엔진이 9시간째 멈춘 것처럼 보인다(§178). 게다가 같은
 * 카드의 바로 위 두 줄(만료·거절)은 이미 KST 라 **한 카드 안에 두 시간대가 섞였다**.
 * 규칙을 화면 안에 두 벌 만들지 않으려고 이 파일 한 벌에 더한다.
 *
 * ★날짜를 빼는 자리에만 쓴다★ 「지금 도는 전략의 최근 점검」이라 하루 안의 일이다.
 * 폰 `src/lib/kstLabel.ts` 의 같은 이름 함수와 **글자까지 같은 꼴**을 낸다.
 */
export function kstTimeLabel(iso?: string | null): string {
  const d = parseFailAt(iso)
  if (!d) return ''
  const p: Record<string, string> = {}
  for (const part of KST_TIME.formatToParts(d)) p[part.type] = part.value
  if (!p.hour || !p.minute) return ''
  return `${p.hour}:${p.minute} KST`
}

const KST_CLOCK = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
})

/**
 * `15:42:07 KST` — 초까지 도는 **벽시계** 한 칸. 못 읽으면 빈 문자열.
 *
 * ★왜 여기에 더하나(2026-09-24 · 소스로 셌다 · 추측 0건)★ 상태바(`StatusBar`)는
 * 한 줄 안에 **두 시간대를 섞어** 놓고 있었다 ::
 *   · 왼쪽 장 상태 배지 — `getKstMarketState()` 가 `timeZone: 'Asia/Seoul'` 로
 *     **못 박아** 계산한다(그 함수 주석이 「OS timezone 무관」이라고 적어 둔 그대로다).
 *     서버가 준 배지(`marketBadgeView`)도 KRX 시간표라 마찬가지로 KST 다.
 *   · 오른쪽 시계 — `time.toLocaleTimeString('ko-KR', …)` 이라 **기기 시간대**다.
 * 기기 시간대가 KST 가 아니면 「장중」 옆에 새벽 두 시가 선다. 장 상태는 한국거래소의
 * 사실이므로(ⓐ) 그 옆 시계도 KST 여야 한 줄이 한 말을 한다.
 *
 * ★`kstTimeLabel` 과 왜 나누나★ 저쪽은 **서버가 준 ISO 문자열**을 받아 분까지 적는
 * 「일어난 때」다. 이쪽은 **지금**을 1초마다 다시 그리는 벽시계라 초가 있어야 하고
 * 받는 것이 `Date` 다. 포맷 규칙은 이 파일 한 벌에 그대로 둔다 —
 * 화면 안에 사본을 만들지 않는다.
 */
export function kstClockLabel(at: Date | number): string {
  const d = at instanceof Date ? at : new Date(at)
  if (Number.isNaN(d.getTime())) return ''
  const p: Record<string, string> = {}
  for (const part of KST_CLOCK.formatToParts(d)) p[part.type] = part.value
  if (!p.hour || !p.minute || !p.second) return ''
  return `${p.hour}:${p.minute}:${p.second} KST`
}

const KST_STAMP = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul',
  year: '2-digit',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

/**
 * `26/09/24 13:38 KST` — 날짜까지 붙은 **일어난 때** 한 칸. 못 읽으면 빈 문자열.
 *
 * ★왜 여기에 더하나(2026-09-24 · 소스로 셌다 · 추측 0건)★ 「이 PC 에서 최근에 뜬 오류」
 * 목록(`lib/recentErrors.ts`)의 시각은 `toLocaleString('ko-KR', …)` 이라 **기기
 * 시간대**로 찍히고, 게다가 **어느 시간대인지 한 글자도 안 적혀 있었다.**
 * 그 글자가 머무는 곳이 두 군데인데 둘 다 그러면 안 되는 자리다 ::
 *   · 설정 화면(`AccessibilitySettings`)의 「최근에 뜬 오류」 목록 — 고객이 읽는다.
 *   · **고객센터 오류신고 글 본문** — `recentErrorBlock` → `appendRecentErrorBlock` 으로
 *     글에 그대로 실려 **운영자에게 간다**(`SupportBoardPanel`). 운영자는 KST 로 본다.
 * 즉 고객 PC 의 시간대가 KST 가 아니면 고객과 운영자가 **같은 오류를 서로 다른 시각으로**
 * 놓고 이야기하게 된다. 시간대 표기가 없으니 어긋난 줄도 모른다. 오류가 언제 났는지는
 * 고객의 사정이 아니라 **우리 서버·거래소에서 일어난 일**이라 KST 가 맞다(ⓐ).
 *
 * ★`scheduledFailAtLabel` 과 왜 나누나★ 저쪽은 날짜에 **해(年)가 없다**(그날 안의
 * 일이라 필요 없다). 이쪽은 기록이 여러 날에 걸쳐 쌓이므로 해가 있어야 한다.
 * 포맷 규칙은 이 파일 한 벌에 그대로 둔다 — 화면·유틸 안에 사본을 만들지 않는다.
 *
 * ★**서버가 준 ISO 문자열**도 받는다(2026-09-24 · 조각 ᵈʳᵛ-h⁴ᵐ⁶²¹ᵃ¹¹ᴾ²)★ 고객센터
 * 게시판(`SupportBoardPanel`)이 글·답변의 `created_at` 을 화면 안에서 제 손으로
 * `new Date(iso).toLocaleString('ko-KR', …)` 해 찍고 있었다. 그 자리가 두 번 틀린다 ::
 *   · **시간대 표기가 0글자**라, 고객 PC 가 KST 가 아니면 고객과 운영자가 같은 글을
 *     서로 다른 시각으로 부르면서 **어긋난 줄도 모른다**(운영자는 KST 로 본다).
 *   · `created_at` 컬럼은 `DateTime(timezone=True)` 라 운영(Postgres)에서는 offset 이
 *     붙지만 SQLite 에서는 **안 붙는다** — 그때 `new Date(iso)` 는 UTC 를 **현지시각으로
 *     오해**해 KST PC 에서도 9시간 이르게 찍는다. `parseFailAt` 이 이미 그 갈래를 쥐고 있다.
 * 그래서 **글자 꼴이 같은 한 벌**을 문자열에도 열어 준다 — 같은 화면의 오류신고 본문이
 * 이미 이 함수로 `… KST` 를 적고 있어(`lib/recentErrors.ts`), 한 화면에 두 시간대가
 * 섞여 있던 것이 이것으로 한 벌이 된다. 받는 꼴만 늘고 **내는 글자는 한 글자도 안 바뀐다.**
 * 모르는 값(`null`·`undefined`·못 읽는 글자)은 여전히 **빈 문자열**이다(§178).
 */
export function kstStampLabel(at: Date | number | string | null | undefined): string {
  const d = typeof at === 'string' ? parseFailAt(at)
    : at instanceof Date ? at
      : typeof at === 'number' ? new Date(at)
        : null
  if (!d || Number.isNaN(d.getTime())) return ''
  const p: Record<string, string> = {}
  for (const part of KST_STAMP.formatToParts(d)) p[part.type] = part.value
  if (!p.year || !p.month || !p.day || !p.hour || !p.minute) return ''
  return `${p.year}/${p.month}/${p.day} ${p.hour}:${p.minute} KST`
}

/**
 * 두 시각이 **KST 로 같은 날**인가. 못 읽는 값이 하나라도 있으면 `false`.
 *
 * ★왜 여기에 더하나(2026-09-25 · 소스로 셌다 · 조각 ᵈʳᵛ-h⁴ᵐ⁶¹)★ 「오늘 것은 시:분,
 * 다른 날은 월/일 시:분」으로 가르는 자리(`instanceFills.instanceFillTimeText`)가
 * **기기 시간대의 날짜**로 갈랐다. 시각을 KST 로 적으면서 «오늘인가» 만 기기 날짜로
 * 재면, KST 자정 언저리 체결에 **KST 시각 + 기기 날짜** 라는 섞인 답이 나온다.
 * 날짜를 가르는 규칙도 시각을 적는 규칙과 **같은 한 벌**이어야 한다.
 *
 * `en-CA` 로케일은 `YYYY-MM-DD` 를 내므로 문자열 비교가 곧 날짜 비교다.
 */
export function isSameKstDay(
  a: Date | number | string | null | undefined,
  b: Date | number | string | null | undefined,
): boolean {
  const key = (at: Date | number | string | null | undefined): string => {
    const d = typeof at === 'string' ? parseFailAt(at)
      : at instanceof Date ? at
        : typeof at === 'number' ? new Date(at)
          : null
    if (!d || Number.isNaN(d.getTime())) return ''
    return KST_DAY.format(d)
  }
  const ka = key(a)
  return ka !== '' && ka === key(b)
}

const KST_LOG_STAMP = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Seoul',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
})

/**
 * `2026-09-25 09:05:07 KST` — **기록 표**의 한 칸. 못 읽으면 빈 문자열.
 *
 * ★왜 여기에 더하나(2026-09-27 · 소스로 셌다 · 조각 ᵈʳᵛ-ᵗˡⁱⁿᵉ² ⑵)★
 * 「📜 내 기록」 패널(`components/logs/MyLogsPanel`)의 세 탭(접속 기록·매매 로그·
 * 전략 · 체결 타임라인)이 패널 안의 사본 `fmtTime` 으로 시각을 찍고 있었다.
 * 그 사본은 두 번 틀린다 ::
 *   · `new Date(iso).getHours()` 라 **기기 시간대**다. 시간대 표기가 **0글자**라
 *     PC 가 KST 가 아닌 고객(해외 체류·기기 설정)은 어긋난 줄도 모른다. 폰은 같은
 *     타임라인을 `timelineTimeText`(KST 고정)로 적으므로, 같은 체결이 두 기기에서
 *     **다른 시각**으로 선다.
 *   · offset 이 없는 문자열을 **현지시각으로 오해**한다 — `parseFailAt` 이 쥐는 갈래다.
 *
 * ★`kstStampLabel` 과 왜 나누나★ 저쪽은 사람이 읽는 **한 줄 안의 때**라 분까지다
 * (`26/09/24 13:38 KST`). 이쪽은 **줄이 여럿 쌓이는 표**의 정렬 칸이라 ⓐ 해가 네 자리고
 * ⓑ 초가 있어야 같은 분 안의 순서를 가릴 수 있다 — 종전 `fmtTime` 이 내던 꼴
 * (`YYYY-MM-DD HH:MM:SS`)을 그대로 두고 **시간대만 KST 로 못 박고 `KST` 를 붙인다.**
 *
 * `en-CA` 로케일은 `YYYY-MM-DD` 를 낸다(`KST_DAY` 와 같은 까닭이다).
 */
export function kstLogStampLabel(iso?: string | null): string {
  const d = parseFailAt(iso)
  if (!d) return ''
  const p: Record<string, string> = {}
  for (const part of KST_LOG_STAMP.formatToParts(d)) p[part.type] = part.value
  if (!p.year || !p.month || !p.day || !p.hour || !p.minute || !p.second) return ''
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}:${p.second} KST`
}

/**
 * 「만료 09/30 15:30 KST」 의 값 한 칸 — **살아 있는 전략의 유효기간**. 모르면 빈 문자열.
 *
 * ★왜 여기에 더하나(2026-10-14 · 조각 ᵈʳᵛ-ᵉˣᵖᵃᵗˡˢᵗ · 소스로 셌다 · 추측 0건)★
 * 서버는 조회마다 `expires_at` 을 내려준다(`routes/scheduled_strategy.py` `_to_dict` ·
 * 컬럼은 `nullable=False` 라 등록된 전략에는 **언제나 있다** — `models.py:691`).
 * 폰 카드는 그 값을 「만료 · 09/30 15:30 KST」 로 적는데
 * (`alpha-mobile/app/(tabs)/scheduled.tsx:1980` → `src/lib/scheduledExpiresAt.ts`),
 * PC 세 화면은 ⟪돌고 있는 전략⟫ 의 유효기간을 **0글자**로 두었다 ::
 *   · 매매화면 「전략」 목록(`StrategyRunList.tsx`) `expires_at` grep **0건**
 *   · 「전략매매」 탭 전략 상세(`StrategyPanel.tsx`) · 예약매매 패널
 *     (`ScheduledStrategyPanel.tsx`) 은 `expires_at` 을 쥐지만 **멈춘 전략의
 *     ⟪유효기간은 그동안에도 흐른다⟫ 한 줄**(`scheduledPausedExpiry`)에서만 쓴다 —
 *     그 한 벌은 `status === 'paused'` 이고 재개 대상이 `pending_entry` 인 회에만
 *     열린다(`scheduledPausedExpiry.ts:100`·`:102`). 돌고 있는 전략에는 0픽셀이다.
 *     예약매매 패널의 「유효기간」 칸은 **등록 폼의 입력칸**(일 단위)이라 이미 등록된
 *     전략이 언제 끝나는지는 말하지 않는다(`ScheduledStrategyPanel.tsx:1758`).
 * 그래서 같은 전략을 폰으로 보면 만료 시각이 있고 PC 로 보면 없었다.
 * ★그 날이 와도 청산 사유 열은 0글자다(2026-10-15 에 쟀다)★ 엔진의 그 자리
 * (`scheduled_strategy_engine.py:4301`)는 `status = "expired"` 만 적고 `exit_reason`
 * 을 ★한 글자도 안 적는다★ — `license_service.py:273` → `exit_reason='expired'` 는
 * ⟪라이선스·체험 만료·어드민 정지로 계정이 잠긴⟫ 갈래의 말이고 이 날짜와 무관하다.
 * ⇒ 고객이 **그 날을 읽을 자리는 이 줄뿐이다.**
 *
 * ★새 꼴·새 어휘 0개★ 글자는 `scheduledFailAtLabel` 이 내는 `09/30 15:30 KST` 그대로이고
 * 폰의 `scheduledExpiresText` 도 같은 꼴을 낸다 — 두 기기가 한 글자도 다르지 않다.
 *
 * ★폰과 다른 한 자리를 적어 둔다(§178)★ 폰은 값이 없으면 `-` 를 찍는다(고정 칸이라
 * 자리를 비워 두지 않는다). PC 목록·상세는 **모르면 0픽셀** 이 규약이라 빈 문자열을
 * 돌려준다 — `-` 는 「만료가 없다」로 읽히는데 그것은 사실이 아니다.
 * 값이 있는데 날짜로 못 읽히면 폰과 같이 **원문 그대로** 남긴다(덮으면 무엇 때문에
 * 끝날 전략인지 영영 못 본다).
 */
export function scheduledExpiresLabel(iso?: string | null): string {
  return kstStampOrRaw(iso)
}

/**
 * ISO 한 칸을 KST 로 적되, **날짜로 못 읽히면 원문 그대로** 돌려준다.
 *
 * ★두 벌로 갈라지지 않게 여기로 뺐다★ 만료 시각(`scheduledExpiresLabel`)과 진입
 * 체결 시각(`scheduledFilledAtLabel`)이 **같은 규약**을 쓴다 — 모르면 빈 문자열(0픽셀),
 * 읽히면 `09/30 15:30 KST`, 못 읽히면 원문. 꼴을 내는 자리는 `scheduledFailAtLabel`
 * **한 곳뿐** 이고 이 함수는 폴백만 얹는다(새 포맷 규칙 0개).
 */
function kstStampOrRaw(iso?: string | null): string {
  const raw = typeof iso === 'string' ? iso.trim() : ''
  if (!raw) return ''
  return scheduledFailAtLabel(raw) || raw
}

/**
 * 「진입」 — 이 포지션이 **언제 시작됐는가**. (2026-10-14 · 조각 `ᵈʳᵛ-ᵉⁿᵗʳᶠˡᵈᵃᵗ`)
 *
 * ★서버는 진작부터 싣고 있었고 그리는 화면이 0곳이었다(소스로 셌다 · 추측 0건)★
 * 조회마다 `entry_filled_at` 이 함께 내려온다(`routes/scheduled_strategy.py` `_to_dict`
 * :287 · 스키마 :179). 그런데 `grep -rn entry_filled_at` 를 PC·폰 전부에 돌리면
 * **그리는 자리가 0곳** 이다 — 양쪽 다 타입 선언(`backend.ts:1907` ·
 * 폰 `client.ts:2204`)에만 있다. 고객은 평단·투입금·수익률은 보는데
 * **이 포지션을 언제부터 들고 있는지** 는 두 기기 어디서도 읽을 수 없었다.
 *
 * ★무슨 시각인가 — 엔진 소스대로 적는다(§178)★ 엔진이 진입을 기록한 그 순간이다
 * (`scheduled_strategy_engine.py:2395` — 접수/체결 확인 직후 · UTC).
 * ★분할매수는 ⟪첫 조각⟫ 의 시각이다★ `:3730` 이 `if first:` 안에서만 적는다 —
 * 마지막 조각이 아니라 **이 포지션이 시작된 때** 다. 들고 있은 기간을 세는 기준이
 * 그쪽이 맞다(남은 차수는 같은 카드의 「분할매수 중 n/N」 줄이 따로 말한다).
 *
 * ★체결 확정 여부로 가리지 않는다 — 같은 카드의 「평단」 과 같은 규약이다★
 * 접수만 된 회(`entry_fill_confirmed === false`)에 「평단」 은 값을 숨기지 않고
 * 「약 」 을 앞에 붙여 적는다(`lib/entryFillPending`). 값 자체는 ⟪엔진이 그때 적은 것⟫
 * 으로 참이고, 숨기면 고객이 언제 시작됐는지를 영영 못 본다. 시각은 접수 시점이라
 * 재확정돼도 **바뀌지 않는다** — 「약」 을 붙일 이유가 없다(엔진은 `_sync_strategy_fill`
 * 로 `entry_fill_price` 만 되쓴다).
 *
 * ★모르면 침묵한다★ 아직 진입 전인 전략(`pending_entry`)은 이 칸이 `null` 이라
 * **0픽셀** 이다 — 「-」 로 덮지 않는다(「진입한 적 없다」와 「모른다」는 다르다).
 */
export function scheduledFilledAtLabel(iso?: string | null): string {
  return kstStampOrRaw(iso)
}

/**
 * 「청산」 — 이 포지션이 **언제 끝났는가**. (2026-10-15 · 조각 `ᵈʳᵛ-ᵉˣᵗᶠˡᵈᵃᵗ`)
 *
 * ★서버는 진작부터 싣고 있었고 그리는 화면이 0곳이었다(소스로 셌다 · 추측 0건)★
 * 조회마다 `exit_filled_at` 이 함께 내려온다(`routes/scheduled_strategy.py` `_to_dict`
 * :290 · 스키마 :182). 그런데 `grep -rn exit_filled_at` 를 PC·폰 전부에 돌리면
 * **그리는 자리가 0곳** 이다 — 양쪽 다 타입 선언(`backend.ts:1910` ·
 * 폰 `client.ts:2210`)이나 주석에만 있다. 고객은 청산된 전략의 실현손익·수익률·
 * 청산 사유까지 읽는데 **언제 팔렸는지** 는 두 기기 어디서도 읽을 수 없었다 —
 * 증권사 명세서와 대사할 때 먼저 찾는 수다(형제 조각 `ᵈʳᵛ-ᵉⁿᵗʳᶠˡᵈᵃᵗ ㊃` 가
 * 「남은 두 칸」 으로 적어 둔 그 자리다).
 *
 * ★무슨 시각인가 — 엔진 소스대로 적는다(§178)★ 엔진이 청산을 기록한 그 순간이다
 * (`scheduled_strategy_engine.py:2689`·`:3539`·`:3955` — 접수/체결 확인 직후 · UTC).
 *
 * ★상태로 거를 필요가 0줄이다 — 엔진이 제 손으로 비운다★ 반복매매가 재무장하는
 * 자리(`:4919` `s.exit_filled_at = None`)에서 이 칸이 `None` 으로 돌아간다 ⇒
 * 다시 도는 전략에 ⟪지난 사이클의 청산 시각⟫ 이 남아 서는 회가 없다.
 *
 * ★체결 확정 여부로 가리지 않는다 — 시각은 재확정돼도 바뀌지 않는다★
 * 접수만 된 회(`exit_fill_confirmed === false`)의 **가격** 은 그 시점 현재가를
 * 가정한 값이라 단정하면 안 되지만(`lib/scheduledExitPending` 머리말), 시각은
 * 엔진이 그때 적은 것으로 참이다 — 그 회의 실현손익에는 같은 줄 아래
 * `exitPnlUnconfirmedNote` 가 이미 ⚠ 로 따로 말한다.
 *
 * ★모르면 침묵한다★ 아직 청산 전인 전략은 이 칸이 `null` 이라 **0픽셀** 이다 —
 * 「-」 로 덮지 않는다(「청산한 적 없다」와 「모른다」는 다르다). 잔량 소진 갈래처럼
 * `exit_fill_price` 를 안 채우고 시각만 채우는 회도 이 줄은 **참** 이다.
 */
export function scheduledExitFilledAtLabel(iso?: string | null): string {
  return kstStampOrRaw(iso)
}
