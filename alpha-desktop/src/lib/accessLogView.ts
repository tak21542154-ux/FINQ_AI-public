/**
 * 접속 기록(내 기록 › 접속) 표기 규칙 — 이벤트 이름표·색·[구분] 갈래 한 벌.
 *
 * ★왜 생겼나★ 백엔드 `GET /api/access-logs` 는 `event` 로 좁혀 주고
 * (`app/api/routes/access_logs.py:222`), PC API 클라이언트도 그 칸을 이미 보낸다
 * (`api/backend.ts` `FetchMyAccessLogsParams.event`). 그런데 **화면이 그 칸을 한 번도
 * 안 채웠다** — 실측(2026-09-14): `MyLogsPanel.tsx` 의 `fetchMyAccessLogs(...)` 호출은
 * `days`·`limit`·`offset` 만 넘긴다. 그래서 「누가 내 계정으로 들어오려 했나」를
 * 보려는 고객이 로그인·토큰 갱신에 파묻힌 실패 줄을 50건씩 [더 보기] 로 훑어야 했다.
 * 토큰 갱신은 앱이 알아서 내는 기록이라 **가장 많고**, 정작 봐야 할 줄을 가린다.
 *
 * ★§178★ 표에 없는 값을 지어내지 않는다 — 모르는 이벤트는 원문을 그대로 적는다.
 * 갈래도 **백엔드가 실제로 적는 것만** 올린다(아래 주석 참고).
 */
import { tradeDaysAtMax } from './tradeLogView'

/** 이벤트 → 고객이 읽는 이름·색. 표에 없으면 원문(§178 — 지어내지 않는다). */
export function accessEventLabel(ev: string): { label: string; cls: string } {
  switch (ev) {
    case 'login': return { label: '로그인', cls: 'text-profit' }
    // 백엔드가 적는 값은 'login_fail'. 'login_failed' 는 종전 표기 호환으로 함께 받는다.
    case 'login_failed': case 'login_fail': return { label: '로그인 실패', cls: 'text-loss' }
    case 'token_refresh': case 'refresh': return { label: '토큰 갱신', cls: 'text-slate-400' }
    case 'logout': return { label: '로그아웃', cls: 'text-slate-400' }
    // 재설정 «코드를 보내 달라» 고 요청한 것. 코드를 맞혀 실제로 바꾼
    // 'password_reset' 과 다른 사건이다 — 탈취자가 못 맞히면 그쪽은 끝까지 안 적히니
    // 이 줄이 계정 탈취의 가장 이른 신호다(조각 ᵈʳᵛ-ᵖʷʳᵛᵉᑫ · `password_reset.py` 의
    // `reset_request`(이메일)·`reset_by_phone_request`(SMS) 둘이 적는다).
    case 'password_reset_request': return { label: '비밀번호 재설정 요청', cls: 'text-loss' }
    case 'password_reset': return { label: '비밀번호 재설정', cls: 'text-slate-400' }
    // 로그인 상태에서 «현재 비밀번호를 알고» 바꾼 것. 재설정과 다른 값이다
    // (`password_reset.py` `change_password` 가 적는다 — 조각 ᵈʳᵛ-ᵖʷᵃᶜˡᵒᵍ).
    case 'password_change': return { label: '비밀번호 변경', cls: 'text-slate-400' }
    // 마이페이지에서 «이메일 주소» 를 바꾼 것(`auth.py` `change_my_email` 이 적는다 —
    // 조각 ᵈʳᵛ-ᵉᵐᵃⁱˡᵃᶜˡ). 그 주소는 비밀번호 재설정 코드가 가는 곳이라 보안 화면에서
    // 비밀번호 변경과 같은 무게의 줄이다. 이 창(`MyPageModal`)에서 바꾼다.
    case 'email_change': return { label: '이메일 변경', cls: 'text-slate-400' }
    default: return { label: ev || '-', cls: 'text-slate-400' }
  }
}

/**
 * 접속 기록 [기간] 칩에 서는 날수. 서버로 `days` 로 나간다.
 *
 * ★`1일` 이 왜 필요했나(2026-09-28 · 조각 ᵈʳᵛ-ᵃᶜˡᵈᵃʸˢ)★ 여기는 **보안 화면**이다.
 * 모르는 기기의 로그인이나 「로그인 실패」 알림을 보고 이 탭을 연 고객이 가장 먼저
 * 묻는 것은 「**오늘** 내 계정에 무슨 일이 있었나」인데, 종전 하한은 `7일` 이라
 * 그 답을 낼 자리가 0곳이었다. 「총 N건」은 고른 **기간 전체**를 세므로
 * [로그인 실패] 로 좁혀도 그 수는 «이레 동안 몇 번» 이지 «오늘 몇 번» 이 아니다 —
 * 오늘치를 세려면 표를 눈으로 짚어야 했다.
 * 이웃 [📈 매매일지] 탭은 이미 `1일` 을 갖고 있다(`TRADE_DAYS_OPTIONS` · `218cd2c2e`).
 *
 * ★라우트가 받는다 — 셌다(추측 0건)★ `GET /api/access-logs` 의
 * `days: Optional[int] = Query(None, ge=1, le=365)`(`access_logs.py:223`) — `1` 을 받는다.
 * 아래 시험이 그 파이썬 줄을 직접 읽어 못 박는다.
 *
 * ★칩을 하나 더 세워도 필터 바는 1줄 그대로다★ 오프스크린 실측
 * (`_measure_aclbar.cjs` · 서랍 560px · 100/115/130/145%): 줄 수 1 → 1,
 * barH 19.00/19.65/18.61/19.16 **그대로**, 표에서 보이는 줄 7.19/6.93/7.34/7.12
 * **그대로**(네 배율 전부 · [기기] 셀렉트가 선 회도 같다) — 고객이 잃는 것이 0이다.
 *
 * ★`MyLogsPanel` 의 `DAYS_OPTIONS` 와 갈라 둔다★ 그 상수는 이웃 [🕒 타임라인] 탭도
 * 같이 보는데 그 바는 이 회차에 **안 쟀다** — 거기 칩을 하나 늘리면 두 줄로 접히는지
 * 모른다(§178). 잰 탭만 바꾼다.
 */
export const ACCESS_DAYS_OPTIONS = [1, 7, 30, 90] as const

/**
 * 접속 기록 [구분] 셀렉트에 뜨는 갈래. `''` = 전체.
 *
 * ★실측 — 추측 0건★ 백엔드 `auth.py` 가 실제로 적는 이벤트는 셋뿐이다:
 * `login`(`:56,224,249`) · `login_fail`(`:245`) · `token_refresh`(`:256`).
 * ★2026-09-30(조각 ᵈʳᵛ-ˡᵒᵍᵒᵘᵗᵃᶜˡ) — `logout` 은 이제 **적힌다**★ 백엔드에
 * `POST /api/auth/logout` 이 서고 **폰**이 그것을 부른다. 그래서 폰을 같이 쓰는
 * 고객은 이 화면 [전체] 에서 「로그아웃」 줄을 본다(기록은 계정 단위다).
 * ★2026-09-30(조각 ᵈʳᵛ-ˡᵒᵍᵒᵘᵗᵃᶜˡ¹) — PC 도 부른다. 그래서 셀렉트에 올렸다★
 * `clearAuth('logout')` 이 토큰을 버리기 전에 `recordLogout()` 을 부른다
 * (`api/backend.ts`). 앞 조각이 이 값을 안 올린 까닭은 **PC 가 부르는 자리가
 * 0건**이어서 PC 만 쓰는 고객이 고르면 반드시 0건이었기 때문인데(§178), 그 까닭이
 * 사라졌다. `clearAuth` 의 다른 두 사유(`expired`·`account_deleted`)는 고객이
 * 누른 회가 아니라 일부러 안 적는다 — 그래서 이 갈래로 좁히면 **내가 [로그아웃]
 * 을 누른 회만** 선다.
 * ★2026-09-30 — `password_reset`·`password_change` 를 올렸다(조각 ᵈʳᵛ-ᵖʷᵃᶜˡᵒᵍ¹)★
 * 그 둘은 앞 조각(ᵈʳᵛ-ᵖʷᵃᶜˡᵒᵍ)부터 **실제로 적힌다**(`password_reset.py` 의 세 자리:
 * `reset_confirm`·`reset_by_phone_confirm`·`change_password`). 백엔드 `VALID_EVENTS`
 * 도 둘 다 이미 받는다(`access_logs.py:33`) — 고르면 0건이 되는 갈래가 아니다.
 * 안 올린 동안 고객은 [전체] 에서 **눈으로** 그 줄을 찾아야 했다. 토큰 갱신이 가장 많은
 * 화면이라 그게 정확히 이 화면이 없애려던 고생이다(위 `ACCESS_DAYS_OPTIONS` 주석).
 *
 * ★두 갈래를 한 칩 「비밀번호」 로 묶지 않았다★ 폰을 재 보면 묶는 쪽이 줄을 덜 먹지만
 * (`_measure_mobevbar.cjs` 의 `grp` 회), 묶으면 ⓐ 백엔드가 `AccessLog.event == event`
 * 한 값만 받으므로 라우트를 `.in_()` 으로 고쳐야 하고 ⓑ **「비밀번호 변경」만 좁혀 보는
 * 길이 사라진다** — 그 줄이야말로 «현재 비밀번호를 아는 누군가가 바꿨다» 는 뜻이라
 * 보안 화면에서 가장 급한 한 줄이다. ⓒ 칩 이름과 줄 이름표가 갈려 아래 시험이 못 박는
 * 규칙도 깨진다. 그래서 값 그대로 둘을 세웠다.
 *
 * ★2026-09-30 — `email_change` 를 올렸다(조각 ᵈʳᵛ-ᵉᵐᵃⁱˡᵃᶜˡ)★ 이메일 주소를 바꾸는
 * 라우트는 `PATCH /api/auth/me/email` 하나뿐이고, 그것을 부르는 화면도 **이 앱의
 * `MyPageModal` 하나뿐**이다(`git grep changeMyEmail` — 폰·어드민 0건). 즉 여기서
 * 바꾼 것을 여기서 되짚는 것이라 PC 고객에게 가장 필요한 갈래다. 그 자리는 이 조각
 * 전까지 `_log_access` 호출이 **0건**이었고, 이제 적는다(`auth.py` `change_my_email`).
 * ★왜 비밀번호와 같은 무게인가★ 그 주소는 `password_reset.py` 가 **재설정 코드를
 * 보내는 곳**이다 — 세션을 쥔 누군가가 갈아 끼우면 이후의 「비밀번호 찾기」가 전부
 * 그 사람에게 간다. 보안 화면에서 그 줄만 좁혀 볼 길이 있어야 한다.
 * 폰 칩은 이 조각에서 **안 올렸다** — 일곱 → 여덟을 아직 안 쟀다(§178).
 *
 * ★2026-09-30 — `password_reset_request` 를 올렸다(조각 ᵈʳᵛ-ᵖʷʳᵛᵉᑫ)★ 여태 이 화면에
 * 서던 「비밀번호 재설정」은 **코드를 맞혀 실제로 비밀번호가 바뀐 회**만이다
 * (`reset_confirm`·`reset_by_phone_confirm`). 즉 탈취자가 코드를 요청해 놓고 못
 * 맞히면 이 화면에는 **한 줄도 안 남았다** — 그런데 「누군가 내 비밀번호를 되찾으려
 * 한다」는 계정 탈취의 **가장 이른 신호**다. 이제 `password_reset.py` 의 두 요청
 * 자리가 적는다(이메일 `reset_request` · SMS `reset_by_phone_request`).
 * ★`password_reset` **앞**에 세운 까닭★ 일이 벌어지는 차례가 «요청 → 재설정» 이고,
 * 「비밀번호 변경」 뒤의 자리는 「이메일 변경」이 이미 쓴다(폰 시험이 그 차례를 PC
 * 파일에서 직접 읽어 못 박는다 — 사이에 끼면 그 규칙이 깨진다).
 * ★색을 `text-loss` 로 둔 까닭★ 이 줄은 «내가 안 했으면 지금 당장 봐야 하는» 회다 —
 * 「로그인 실패」와 같은 무게다. 실제로 바뀐 뒤(`password_reset`)에는 이미 늦었다.
 *
 * ★PC 는 셀렉트(드롭다운)라 줄이 한 줄도 안 늘어난다★ 늘어나는 쪽은 폰 칩 줄이고,
 * 그 값은 폰 파일 주석에 실측으로 적었다(`alpha-mobile/src/lib/accessLogView.ts`).
 */
export const ACCESS_EVENT_FILTERS: { value: string; label: string }[] = [
  { value: '', label: '전체' },
  { value: 'login', label: '로그인' },
  { value: 'login_fail', label: '로그인 실패' },
  { value: 'token_refresh', label: '토큰 갱신' },
  { value: 'logout', label: '로그아웃' },
  { value: 'password_reset_request', label: '비밀번호 재설정 요청' },
  { value: 'password_reset', label: '비밀번호 재설정' },
  { value: 'password_change', label: '비밀번호 변경' },
  { value: 'email_change', label: '이메일 변경' },
]

/**
 * [구분] 셀렉트에 **실제로** 뜨는 갈래 — 서버가 말해 준 «이 고객의 기록에 있는 것» 만.
 *
 * ★왜 생겼나(2026-09-30 · 조각 ᵈʳᵛ-ᵃᶜˡᵉᵛᵖʳᵉˢ · 소스로 셌다 · 추측 0건)★ 바로 아래
 * [기기] 칸은 이미 이 규칙을 지킨다 — 「다섯 값을 통째로 박아 두면 폰을 한 번도 안 쓴
 * 고객에게 「모바일」이 뜨고, 고를 때마다 반드시 0건이 된다 — §178」
 * (`accessDeviceFilters` 주석). 그런데 **[구분] 은 위 `ACCESS_EVENT_FILTERS` 여덟
 * 갈래를 통째로 박아 두고 있었다.** 여덟 중 고객이 실제로 겪는 것은 보통 셋
 * (`login`·`login_fail`·`token_refresh`)뿐이고, 비밀번호를 한 번도 안 바꿨거나
 * 이메일을 안 갈아 본 고객은 「비밀번호 재설정」·「비밀번호 변경」·「이메일 변경」을
 * 고를 수 있는데 **그 다섯은 반드시 0건**이다. [기기] 에서 §178 로 막았던 것과
 * **같은 결함**이 옆 칸에 남아 있었다.
 *
 * ★차례는 이 파일이 쥔다★ 서버도 `_EVENT_ORDER` 로 차례를 주지만(`access_logs.py`),
 * 화면에 뜨는 차례는 위 `ACCESS_EVENT_FILTERS` 표가 정한다 — 이름표와 차례가 한
 * 자리에 있어야 둘이 갈리지 않는다. 서버가 주는 `events` 는 **있음/없음만** 쓴다.
 *
 * ★표에 없는 값도 올린다(§178 — 있는 것을 감추지 않는다)★ `record_access` 는
 * `VALID_EVENTS` 밖의 값을 `unknown` 으로 적는다(`access_logs.py`). 그 줄도 고객의
 * 기록이라 좁혀 볼 길을 없애지 않고, 이름표는 `accessEventLabel` 이 내는 **원문**
 * 그대로 둔다 — 표 안의 그 줄도 같은 글자로 그려지고 있다(지어내지 않는다).
 *
 * ★지금 고른 갈래는 목록에서 빠져도 칸을 남긴다★ `events` 는 **기간을 적용한 뒤** 센
 * 값이라 기간을 좁히면 고른 구분이 목록에서 사라지는데 `event` 는 그대로 서버에
 * 나간다. 그 회에 칸을 안 남기면 셀렉트가 빈칸으로 보이고 「전체」로 되돌아갈 길이
 * 없다 — [기기] 가 같은 자리에서 먼저 겪은 일이다(조각 ᵈʳᵛ-h⁴ᵐ⁶¹ᵃᵈᶠ).
 *
 * ★안 넘기면 종전과 한 글자도 같다★ 서버가 이 칸을 안 주는 옛 백엔드면 `undefined`
 * 가 와서 여덟 갈래를 그대로 세운다 — «모른다» 를 «없다» 로 읽지 않는다(§178).
 */
export function accessEventFilters(
  present: string[] | undefined,
  selected = '',
): { value: string; label: string }[] {
  // 서버가 안 말해 줬으면 종전 그대로(모르는 것을 «0건이다» 로 단정하지 않는다).
  if (present === undefined) return ACCESS_EVENT_FILTERS
  const sel = (selected || '').trim()
  const have = new Set<string>()
  for (const e of present) {
    const v = (e || '').trim()
    if (v) have.add(v)
  }
  if (sel) have.add(sel)
  const opts: { value: string; label: string }[] = [{ value: '', label: '전체' }]
  const placed = new Set<string>()
  // ① 화면 표의 차례 그대로, 있는 것만.
  for (const f of ACCESS_EVENT_FILTERS) {
    if (!f.value || !have.has(f.value)) continue
    opts.push(f)
    placed.add(f.value)
  }
  // ② 표에 없는데 기록에는 있는 값(`unknown`·옛 행)은 뒤에 붙인다.
  for (const v of [...have].filter((v) => !placed.has(v)).sort()) {
    opts.push({ value: v, label: accessEventLabel(v).label })
  }
  return opts
}

/**
 * 기기 종류 → 고객이 읽는 이름. 표에 없으면 원문(§178 — 지어내지 않는다).
 *
 * 백엔드 `parse_device_type()`(`analytics.py:78`)이 내는 값은
 * `mobile|tablet|desktop|bot|unknown` 다섯이다. `web` 은 그 함수가 내지 않지만
 * 옛 행 호환으로 남긴다(`MyLogsPanel` 표에 이미 있던 갈래).
 *
 * ★`MyLogsPanel.tsx` 에서 여기로 옮겼다★ — [기기] 로 좁힌 빈 상태 문구가 셀렉트에
 * 뜬 것과 **같은 글자**를 되읊어야 해서 사본을 두 벌로 만들지 않는다.
 */
export function accessDeviceLabel(d: string): string {
  switch ((d || '').toLowerCase()) {
    case 'desktop': return '데스크톱'
    case 'mobile': return '모바일'
    case 'tablet': return '태블릿'
    case 'web': return '웹'
    case 'bot': return '봇/스크립트'
    case 'unknown': return '알 수 없음'
    default: return d || '-'
  }
}

/**
 * 어느 앱에서 들어왔나 → 고객이 읽는 이름. 모르는 값이면 원문(§178 — 지어내지 않는다).
 *
 * ★왜 필요했나(2026-10-13 · 조각 ᵈʳᵛ-ʷᵉᵇʳᵉᵃᶜʰ)★ 바로 왼쪽 [기기] 칸이 내는 값은
 * `desktop|mobile|tablet|bot|unknown` 다섯인데, **PC 프로그램(Electron)도 웹
 * 브라우저도 둘 다 `desktop`** 이다. 여긴 보안 화면이고 고객이 이 표를 여는 까닭은
 * 「이 로그인이 나였나」 하나인데, ⟪내가 쓰는 PC 프로그램⟫ 과 ⟪누군가 브라우저로
 * 들어온 것⟫ 이 **같은 한 글자 「데스크톱」** 으로 그려졌다 — 가릴 단서가 0개였다.
 * 백엔드가 이제 `client_app` 을 적는다(`access_logs.py` `parse_client_app`).
 *
 * ★`web-trading` 이라는 이름을 안 만들었다★ 백엔드가 그 값을 **안 낸다** — 그 앱의
 * 운영 Origin 이 `CORS_ORIGINS` 에 0개라 브라우저 중에서 가를 근거가 없다. 서버가
 * 모르는 것을 화면이 아는 척하지 않는다(§178).
 */
export function accessClientAppLabel(v: string): string {
  switch ((v || '').toLowerCase()) {
    case 'pc-app': return 'PC 프로그램'
    case 'mobile-app': return '휴대폰 앱'
    case 'admin-web': return '어드민 웹'
    case 'homepage': return '홈페이지'
    case 'browser': return '웹 브라우저'
    case 'unknown': return '알 수 없음'
    default: return v || '-'
  }
}

/**
 * 표의 [기기] 칸에 **실제로 적히는** 글자 — 앱을 알면 앱 이름, 모르면 종전 기기 이름.
 *
 * ★옛 행은 한 글자도 안 바뀐다★ `client_app` 은 이 조각 **이후의 접속**부터 적히므로
 * 그 전 기록은 `null`·`''` 로 온다 — 그 줄은 종전 그대로 「데스크톱」이다. 빈 칸을
 * 「알 수 없음」으로 덮으면 **어제까지 멀쩡히 보이던 글자가 사라진다**(§178).
 * 옛 백엔드(이 칸을 아예 안 주는)에 붙어도 같은 이유로 종전과 같다.
 */
export function accessDeviceCellLabel(deviceType: string, clientApp?: string | null): string {
  const app = (clientApp || '').trim()
  if (app) return accessClientAppLabel(app)
  return accessDeviceLabel(deviceType)
}

/**
 * 접속 기록 [기기] 셀렉트에 뜨는 갈래. `''` = 전체.
 *
 * ★갈래를 여기서 짓지 않는다★ 서버가 «이 고객의 기록에 실제로 있는» 기기만
 * `device_types` 로 내려준다(`access_logs.py` `my_access_logs`). 다섯 값을 통째로
 * 박아 두면 폰을 한 번도 안 쓴 고객에게 「모바일」이 뜨고, 고를 때마다 반드시
 * 0건이 된다 — §178. 서버가 그 칸을 안 주는 옛 백엔드면 빈 배열이 와서
 * [전체] 하나만 남고, 그때 화면은 셀렉트를 감춘다.
 *
 * ★지금 고른 갈래는 목록에서 빠져도 칸을 남긴다 (2026-09-26, 조각 ᵈʳᵛ-h⁴ᵐ⁶¹ᵃᵈᶠ)★
 * `device_types` 는 **기간을 적용한 뒤** 센 값이라(`access_logs.py:241~248`)
 * 기간을 좁히면 고른 기기가 목록에서 사라지는데 `device` 는 그대로 서버에 나간다.
 * 그 회에 칸을 안 남기면 셀렉트가 빈칸으로 보이고 「전체」로 되돌아갈 길이 없다.
 * ★화면에서 짓던 것을 여기로 옮겼다★ 여태 `MyLogsPanel` 이 인자를 손으로 이어
 * 붙였고(`:162`), 폰은 그 줄이 없어 실제로 칩이 사라졌다 — 판정은 한 벌이어야 한다.
 * ★안 넘기면 종전과 한 글자도 같다★
 */
export function accessDeviceFilters(
  present: string[] | undefined,
  selected = '',
): { value: string; label: string }[] {
  const seen = new Set<string>()
  const opts: { value: string; label: string }[] = [{ value: '', label: '전체' }]
  const sel = (selected || '').trim()
  const list = sel && !(present ?? []).some((d) => (d || '').trim() === sel)
    ? [...(present ?? []), sel]
    : present
  for (const d of list ?? []) {
    const v = (d || '').trim()
    if (!v || seen.has(v)) continue
    seen.add(v)
    opts.push({ value: v, label: accessDeviceLabel(v) })
  }
  return opts
}

/**
 * 접속 기록 [앱] 셀렉트에 뜨는 갈래. `''` = 전체. [기기]·[구분] 과 **같은 한 벌**이다.
 *
 * ★왜 필요했나(2026-10-13 · 조각 ᵈʳᵛ-ʷᵉᵇʳᵉᵃᶜʰ ㊂)★ 서버는 `client_app` 을 적기
 * 시작하면서 `?client_app=` 과 `client_apps` 갈래를 **같이** 내려주는데
 * (`access_logs.py` `my_access_logs`) 화면에는 그걸로 좁히는 칸이 0곳이었다.
 * 그래서 표의 [기기] 칸에 「웹 브라우저」가 섞여 뜨는 것은 보면서도, **그 줄만 골라
 * 보는 길**이 없었다 — 보안 화면에서 고객이 하려는 일이 정확히 그것이다
 * (「내 PC 프로그램 말고 브라우저로 들어온 것만 보여 달라」).
 *
 * ★갈래를 여기서 짓지 않는다★ 여섯 값(`pc-app`…`unknown`)을 통째로 박아 두면 브라우저로
 * 들어온 적이 없는 고객에게 「웹 브라우저」가 떠서 고를 때마다 **반드시 0건**이다(§178).
 * 서버가 그 칸을 안 주는 옛 백엔드면 빈 배열이 와서 [전체] 하나만 남고, 그때 화면은
 * `accessFilterVisible` 로 칸을 감춘다 — **종전과 한 픽셀도 다르지 않다.**
 *
 * ★옛 행은 이 목록에 안 들어온다★ `client_app` 은 그 칸을 심은 커밋 **이후의 접속**부터
 * 적히므로 그 전 기록은 `null` 이고, 서버가 그걸 갈래로 세지 않는다. 그래서 이 칸으로
 * 좁히면 옛 줄은 빠진다 — 「0건」을 「그 앱으로 들어온 적이 없다」로 읽으면 안 되는
 * 까닭이고, 그래서 이 칸은 **갈래가 둘 이상 실제로 있을 때만** 선다.
 *
 * ★지금 고른 갈래는 목록에서 빠져도 칸을 남긴다★ `accessDeviceFilters` 와 같은 까닭이다
 * (기간을 좁혀 그 앱 기록이 사라져도 `client_app` 은 그대로 서버에 나간다 — 그 회에
 * 칸을 지우면 「전체」로 되돌아갈 길이 없다).
 */
export function accessClientAppFilters(
  present: string[] | undefined,
  selected = '',
): { value: string; label: string }[] {
  const seen = new Set<string>()
  const opts: { value: string; label: string }[] = [{ value: '', label: '전체' }]
  const sel = (selected || '').trim()
  const list = sel && !(present ?? []).some((a) => (a || '').trim() === sel)
    ? [...(present ?? []), sel]
    : present
  for (const a of list ?? []) {
    const v = (a || '').trim()
    if (!v || seen.has(v)) continue
    seen.add(v)
    opts.push({ value: v, label: accessClientAppLabel(v) })
  }
  return opts
}

/**
 * 좁히기 칸(칩 줄·셀렉트)을 **그릴 회인가** — [구분]·[기기] 가 같은 한 벌을 쓴다.
 *
 * ★왜 생겼나(2026-09-30 · 조각 ᵈʳᵛ-ᵃᶜˡᵈᵛᵛⁱˢ · 소스로 셌다 · 추측 0건)★ 규칙은 둘이다 ::
 * ⓐ **좁힐 것이 하나뿐이면 안 그린다** — 목록이 `[전체] + 한 갈래` 면 그 갈래를 골라도
 *    결과가 [전체] 와 **한 줄도 다르지 않다.** 고를 수는 있는데 아무 일도 안 일어나는
 *    칸이라, 좁은 폰에서는 그것이 줄 하나를 통째로 먹는다(§178 — 지킬 수 있는 것만
 *    시킨다). [구분] 은 이 규칙을 지켰는데 **[기기] 는 아니었다** — 폰은
 *    `deviceChips.length > 1` 이라 「제 주석이 적어 둔 뜻」(「갈래가 하나뿐이면 줄을 안
 *    그린다」)과 코드가 갈려 있었고, 기기를 하나만 쓰는 **흔한 계정**에서 [기기] 줄이
 *    늘 섰다.
 * ⓑ **고른 것이 있으면 반드시 그린다** — 서버의 `events`·`device_types` 는 기간을 적용한
 *    뒤 센 값이라 기간을 좁히면 고른 갈래가 목록에서 사라질 수 있는데, `event`·`device` 는
 *    그대로 서버에 나간다. 그 회에 칸을 지우면 무엇으로 좁혀져 있는지도, [전체] 로
 *    되돌아갈 길도 사라진다. **PC [기기] 셀렉트가 정확히 이 구멍이었다** —
 *    `deviceOptions.length > 2` 만 봐서, 기기로 좁힌 뒤 기간을 좁혀 그 기간에 기록이
 *    0건이면 셀렉트가 사라지고 빈 상태 안내만 「기기를 「전체」로 되돌리거나」라고
 *    적는다. 되돌릴 칸이 화면에 없는데 되돌리라고 시킨 것이다.
 *
 * 판정을 한 곳에 둬야 네 자리(PC·폰 × [구분]·[기기])가 갈리지 않는다 — [기기] 가 갈린
 * 채로 남은 까닭이 «같은 규칙을 네 곳에 손으로 적었기» 때문이다.
 *
 * @param options `accessEventFilters`·`accessDeviceFilters` 가 돌려준 목록([전체] 포함).
 * @param selected 지금 고른 값. 빈 문자열이면 전체.
 */
export function accessFilterVisible(
  options: readonly { value: string }[],
  selected = '',
): boolean {
  if ((selected || '').trim() !== '') return true
  return options.length > 2
}

/**
 * 접속 기록이 «0건» 일 때 화면이 할 말 — 구분으로 좁혀서인지 아닌지를 가른다.
 *
 * 여긴 **보안 화면**이라 그 차이가 특히 크다. 「로그인 실패」로 좁혀 0건인 것은
 * 「아무도 내 계정을 두드리지 않았다」는 **답**인데, 기간이 짧아 0건인 것과 같은
 * 문장으로 말하면 고객은 그 답을 못 얻는다(§178 — 0건의 «이유» 를 말한다).
 *
 * ★ 2026-09-28 — 네 갈래가 전부 모든 회에 「기간을 넓혀 보세요」를 적었다(조각 ᵈʳᵛ-ᵃᶜˡᵈᵃʸˢᶠ) ★
 * 기간 칩의 상한은 `90`(`ACCESS_DAYS_OPTIONS` 의 최댓값)이다 — 그 칩에 서서
 * 0건을 본 고객에게도 그 말을 적으면 **넓힐 칩이 한 개도 없는 일**을 시키는 것이다.
 * 보안 화면에서는 특히 나쁘다 — 「로금인 실패 0건」이라는 **답**을 받은 고객이
 * 그 답을 못 믿고 넓힐 곳을 헤맨다. 그래서 `period` 를 받아, 이미 상한이면 그 말을
 * **적지 않고** 대신 왜 못 넓힐는지를 적는다(§178 — 지킬 수 있는 것만 시킨다).
 *
 * ★ 2026-10-13 — 좁히는 칸이 **셋**이 되었다(조각 ᵈʳᵛ-ʷᵉᵇʳᵉᵃᶜʰ ㊂) ★
 * [앱] 셀렉트가 서면서 「되돌려 보세요」가 가리켜야 할 칸이 하나 늘었다. 여태 네 갈래를
 * 손으로 적어 두었는데 셋이 되면 꼴이 여덟이라, **되읊는 규칙 하나**로 접었다 —
 * ⓐ 이름은 셀렉트에 뜬 그대로, ⓑ 되돌릴 칸이 하나면 그 칸 이름을, 둘이면 「둘 중
 * 하나」, 셋이면 「셋 중 하나」. ★종전 네 꼴은 한 글자도 안 바뀐다★(시험이 지킨다).
 *
 * @param event 실제 적용된(서버로 나간) 구분 값. 빈 문자열이면 전체.
 * @param deviceType 실제 적용된(서버로 나간) 기기 값. 빈 문자열이면 전체.
 * @param period 실제 적용된 `days` 와 칩이 주는 최댓값. **안 주면 종전과 똑같이
 *   동작한다**(모르는 것을 «가장 긴 기간이다» 로 단정하지 않는다).
 * @param clientApp 실제 적용된(서버로 나간) 앱 값. **안 주면 종전과 똑같이 동작한다.**
 */
export function accessLogsEmptyState(
  event: string,
  deviceType = '',
  period?: { days?: number | null; maxDays?: number | null },
  clientApp = '',
): { text: string; hint: string } {
  const ev = (event || '').trim()
  const dv = (deviceType || '').trim()
  const ap = (clientApp || '').trim()
  // ★「기간을 넓혀 보세요」를 적어도 되는 회인가★ 잣대는 매매일지와 **같은 한 벌**
  //  (`tradeDaysAtMax`)이고, 상한만 이 화면의 칩 표에서 뽑는다 — 둘 중 하나라도 수가
  //  아니면 «모르는 것»이라 종전 문장을 그대로 둔다.
  const atMax = tradeDaysAtMax(period)
  // ★되읊는 글자는 이 화면의 칩에 적힌 그대로다★ 칩은 `{d}일`(`MyLogsPanel.tsx`) —
  //  매매일지 셀렉트의 「최근 N일」이 아니다. 새 어휘를 짓지 않는다.
  const maxNote = atMax ? ` 기간은 이미 가장 긴 「${period!.maxDays as number}일」입니다.` : ''
  // ★좁혀 둔 칸을 «화면에 선 차례» 그대로 모은다★ 필터 바가 [기기] → [앱] → [구분]
  //  순이라(`MyLogsPanel.tsx`) 되읊는 차례도 같아야 고객이 눈으로 짚어 갈 수 있다.
  //  이름은 셀렉트에 뜬 그대로 되읊는다(모르는 값이면 원문 — 지어내지 않는다).
  const narrows: { reset: string; label: string }[] = []
  if (dv) narrows.push({ reset: '기기를', label: accessDeviceLabel(dv) })
  if (ap) narrows.push({ reset: '앱을', label: accessClientAppLabel(ap) })
  if (ev) {
    narrows.push({
      reset: '구분을',
      label: ACCESS_EVENT_FILTERS.find((f) => f.value === ev)?.label
        ?? accessEventLabel(ev).label,
    })
  }
  if (narrows.length > 0) {
    // ★되돌릴 칸을 «있는 그대로» 센다★ 하나면 그 칸 이름, 둘·셋이면 그 수를 말한다 —
    //  칸이 둘인데 「기기를 되돌려 보세요」라고 적으면 되돌려도 0건인 일을 시킨다(§178).
    const whichOne = narrows.length === 1
      ? narrows[0].reset
      : (narrows.length === 2 ? '둘 중 하나를' : '셋 중 하나를')
    const reset = atMax
      ? `${whichOne} 「전체」로 되돌려 보세요.`
      : `${whichOne} 「전체」로 되돌리거나 기간을 넓혀 보세요.`
    const joined = narrows.map((n) => `「${n.label}」`).join(' + ')
    // ★제목은 「구분」이 섞였는지로 갈린다★ 「로그인 실패」는 **사건**이라 「…의 ⟪사건⟫
    //  기록이 없습니다」로 읽히고, 기기·앱은 **들어온 자리**라 「…에서 들어온 기록이
    //  없습니다」다. 종전 네 꼴이 그렇게 적혀 있었고 그 글자를 그대로 지킨다.
    const text = ev
      ? (narrows.length === 1
        ? `「${narrows[0].label}」 기록이 없습니다`
        : `${narrows.slice(0, -1).map((n) => `「${n.label}」`).join(' + ')}의 「${narrows[narrows.length - 1].label}」 기록이 없습니다`)
      : `${joined} 에서 들어온 기록이 없습니다`
    return {
      text,
      hint: `서버 조회에 성공했고, ${joined} 로 좁힌 결과가 선택한 기간 안에 0건입니다. ${reset}${maxNote}`,
    }
  }
  return {
    text: '접속 기록이 없습니다',
    hint: atMax
      ? `서버 조회에 성공했고, 선택한 기간에 로그인·토큰 갱신 기록이 0건입니다.${maxNote}`
      : '서버 조회에 성공했고, 선택한 기간에 로그인·토큰 갱신 기록이 0건입니다. 기간을 넓혀 다시 보실 수 있습니다.',
  }
}

// ── [더 보기] 합치기 — 같은 줄을 두 번 그리지 않는다 (2026-09-14, 조각 ㋐-2ᵃ⁵ᵃ′ᵃ¹ᵇ²ᵃ³ᵃ³ᵃ²ᵃ²ᵃ¹ᵃ) ──
//
// ★왜 필요했나(실측)★ `MyLogsPanel.tsx` 의 접속 탭은 다음 페이지를
// `offset === 0 ? resp.items : [...s.items, ...resp.items]` 로 **그냥 이었다**.
// 이 라우트는 `offset` 페이징이고 `token_refresh` 는 앱이 알아서 내는 기록이라 고객이
// 이 표를 보고 있는 동안에도 새 줄이 생긴다 — 그러면 머리에 한 줄이 끼어들어 2페이지가
// 1페이지의 마지막 줄을 **다시 준다**. 그대로 이으면 같은 접속이 두 번 그려진다.
// 보안 화면에서 「로그인 실패 2건」과 「같은 실패가 두 번 그려진 것」은 다른 말이다(§178).
//
// ★폰과 같은 규칙이다★ `alpha-mobile/src/lib/accessLogView.ts` 의
// `accessLogKey`·`appendAccessLogs` 와 값·판정이 같아야 한다 — 두 앱은 서로 다른
// 패키지라 소스를 공유하지 않는다(`brokerBrand.ts` ↔ 폰 `brokerLabel.ts` 와 같은 꼴).
// 규칙이 갈리면 같은 기록이 두 화면에서 다르게 읽힌다.

/** 합치는 데 필요한 최소한의 모양. 화면의 `AccessLogItem` 이 이걸 만족한다. */
export interface HasAccessLogIdentity {
  event: string
  device_type?: string | null
  ip_prefix?: string | null
  created_at?: string | null
}

/**
 * 한 줄을 가리키는 열쇠. 겹침을 거를 수 있으면 문자열, 못 거르면 `null`.
 *
 * ★매매 로그와 다른 자리다★ `_serialize_self`(`access_logs.py:196`)는 **`id` 를 안 준다** —
 * 「최소 정보만」이 그 함수의 규칙이라 열쇠를 얻자고 백엔드를 바꾸지 않는다. 대신 서버가
 * 주는 네 칸을 그대로 이어 붙인다. `created_at` 은 파이썬 `datetime.now(timezone.utc)`
 * (`access_log.py:_utcnow`)의 **마이크로초까지** 실린 ISO 문자열이라 서로 다른 두 insert 가
 * 같은 값을 갖는 일은 사실상 없다.
 *
 * ★확신이 없으면 안 거른다(§178)★ `created_at` 이 비면 열쇠를 못 만든다 — 그 줄은
 * **거르지 않고 그대로 그린다.** 겹쳐 보이는 것보다 보안 기록 한 줄이 조용히 사라지는
 * 쪽이 나쁘다.
 */
export function accessLogKey(it: HasAccessLogIdentity): string | null {
  const at = (it.created_at || '').trim()
  if (!at) return null
  return [at, it.event ?? '', it.device_type ?? '', it.ip_prefix ?? ''].join('|')
}

/**
 * 읽던 목록 뒤에 다음 페이지를 잇되 **이미 손에 든 줄은 빼고** 잇는다.
 *
 * 먼저 받은 것을 남긴다(감사 기록은 사후에 바뀌지 않는다). 순서는 서버가 준 차례
 * 그대로 둔다(`created_at desc, id desc`).
 */
export function appendAccessLogs<T extends HasAccessLogIdentity>(prev: T[], incoming: T[]): T[] {
  if (prev.length === 0) return [...incoming]
  if (incoming.length === 0) return [...prev]
  const seen = new Set<string>()
  for (const r of prev) {
    const k = accessLogKey(r)
    if (k) seen.add(k)
  }
  return [...prev, ...incoming.filter((r) => {
    const k = accessLogKey(r)
    // 열쇠를 못 만든 줄은 거르지 않는다 — 판단이 안 서면 남긴다(§178).
    return k === null || !seen.has(k)
  })]
}

/**
 * 표의 행 `key` — 겹침을 거른 뒤라 열쇠가 있는 줄끼리는 서로 다르다.
 * 열쇠를 못 만든 줄만 자리(index)로 가른다. ★`key={i}` 로 두면 안 되는 이유★ 그러면
 * 겹친 줄이 겹쳐 보이지도 않고, 앞에 새 줄이 끼어들 때 React 가 엉뚱한 행을 재활용한다.
 */
export function accessLogRowKey(it: HasAccessLogIdentity, index: number): string {
  return accessLogKey(it) ?? `#${index}`
}

// ── 「모르는 기기가 보이면 무엇을 해야 하나」 — PC 접속 기록은 한 글자도 안 말했다 ──
//
// ★지어낸 문제가 아니다(2026-09-26 · 소스로 셌다 · 추측 0건)★ 폰 접속 기록
// (`alpha-mobile/app/access-logs.tsx:230~242`)은 표 위에 **무엇을 봐야 하는지**를 적고,
// 바로 아래에 **[비밀번호 변경]** 손잡이를 둔다(직전 회차 `3e0b4e02d` 가 그 손잡이를
// 달았다). PC 같은 자리(`components/logs/MyLogsPanel.tsx` 접속 기록 탭)에는
//   · 안내 문장이 **0줄** — 표는 시각·이벤트·기기·IP 넉 줄뿐이고, 「로그인 실패」가
//     이어지는 것이 무엇을 뜻하는지도, IP 가 왜 앞자리뿐인지도 말하지 않는다.
//   · 비밀번호를 바꿀 손잡이가 **0곳** — `ChangePasswordModal` 을 여는 자리는 앱 전체에
//     `MyPageModal:190` **하나뿐**이라(`git grep ChangePasswordModal` 으로 셌다),
//     모르는 기기의 로그인을 본 고객은 이 창을 닫고 마이페이지를 찾아 들어가야 한다.
// 즉 보안 화면인데 **보고 나서 할 일**이 화면에 없었다. 폰에는 있다 — 한 벌이 갈라져 있었다.
//
// ★새 어휘를 0줄 지었다★ 세 문장은 폰 원문과 **한 글자도 다르지 않다**(시험이 폰
// 소스에서 그 글자를 직접 확인한다). 같은 사실을 두 기기가 다르게 말하면 둘 중 하나가
// 곧 거짓이 된다.
//
// ★사실이 아닌 말을 더하지 않았다★ 「IP 는 앞자리만 보관」은 PC 표가 실제로 그리는 칸이
// `it.ip_prefix` 인 것과 같은 사실이다(`MyLogsPanel` 의 IP 열).

/** 접속 기록 표 위에 적는 안내 — 폰 `app/access-logs.tsx` 의 `styles.intro` 와 같은 글자. */
export const ACCESS_LOG_INTRO_LINES: readonly string[] = [
  '내 계정으로의 로그인·로그인 실패·토큰 갱신 기록입니다.',
  '모르는 기기나 「로그인 실패」가 이어진다면 비밀번호를 바꾸세요.',
  'IP 는 개인정보 보호를 위해 앞자리만 보관합니다.',
]

/** 그 안내가 시키는 일을 **그 자리에서** 할 손잡이. 폰 버튼과 같은 글자. */
export const ACCESS_LOG_CHANGE_PW_LABEL = '비밀번호 변경'
