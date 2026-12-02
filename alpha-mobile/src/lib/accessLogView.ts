// 접속 기록(폰 「보안 › 접속 기록」) 표기 규칙 — 이벤트·기기 이름표와 0건 사유 한 벌.
//
// ★왜 생겼나★ 백엔드 `GET /api/access-logs` 는 이미 한 벌로 돌고 있고 PC 는 「내 기록 ›
// 접속」에서 그것을 읽는다. 그런데 폰에는 그 화면이 **통째로 없었다**(실측 2026-09-14:
// `alpha-mobile/` 전체에 `/api/access-logs` 0건, node_modules 제외). 폰만 쓰는 고객은
// 「내 계정에 누가 로그인했나」를 **앱 안 어디서도** 볼 수 없었다.
//
// ★PC 의 `alpha-desktop/src/lib/accessLogView.ts` 와 같은 규칙이다★ 두 앱은 서로 다른
// 패키지라 소스를 공유하지 않는다(폰 `brokerLabel.ts` ↔ PC `brokerBrand.ts` 와 같은 꼴).
// 규칙이 갈리면 같은 기록이 두 화면에서 다른 이름으로 읽히므로, 값·문구를 그대로 맞춘다.
//
// ★§178★ 표에 없는 값을 지어내지 않는다 — 모르는 이벤트·기기는 원문을 그대로 적는다.

import { accessLogsFailNote } from './recordsFailNote';
import { serverLogTime } from './serverLogTime';
import { tradeDaysAtMax } from './tradeLogView';

/** 이벤트 강조 갈래. 색은 화면이 정한다(폰·PC 의 색 이름이 다르다). */
export type AccessTone = 'good' | 'bad' | 'muted';

/** 이벤트 → 고객이 읽는 이름. 표에 없으면 원문(§178 — 지어내지 않는다). */
export function accessEventLabel(ev: string): string {
  switch (ev) {
    case 'login': return '로그인';
    // 백엔드가 적는 값은 'login_fail'. 'login_failed' 는 종전 표기 호환으로 함께 받는다.
    case 'login_failed': case 'login_fail': return '로그인 실패';
    case 'token_refresh': case 'refresh': return '토큰 갱신';
    case 'logout': return '로그아웃';
    // 재설정 «코드를 보내 달라» 고 요청한 것. 코드를 맞혀 실제로 바꾼
    // 'password_reset' 과 다른 사건이다 — 탈취자가 못 맞히면 그쪽은 끝까지 안 적히니
    // 이 줄이 계정 탈취의 가장 이른 신호다(조각 ᵈʳᵛ-ᵖʷʳᵛᵉᑫ). 기록은 **계정 단위**라
    // 폰만 쓰는 고객도 이 줄을 본다 — 이름표가 없으면 영문 원문이 뜬다.
    // ★칩도 선다(조각 ᵈʳᵛ-ᵖʷʳᵛᵉᑫ¹ · 2026-09-30)★ 여덟 → 아홉을 재 보니 **접어서는**
    // 안 됐고(360·130%↑ 에서 4줄), 접는 것을 그만두니 32꼴 전부 1줄이 됐다.
    // 자세한 값은 아래 `ACCESS_EVENT_FILTERS` 주석에 있다.
    case 'password_reset_request': return '비밀번호 재설정 요청';
    case 'password_reset': return '비밀번호 재설정';
    // 로그인 상태에서 «현재 비밀번호를 알고» 바꾼 것. 재설정과 다른 값이다
    // (`password_reset.py` `change_password` 가 적는다 — 조각 ᵈʳᵛ-ᵖʷᵃᶜˡᵒᵍ).
    case 'password_change': return '비밀번호 변경';
    // 마이페이지에서 «이메일 주소» 를 바꾼 것(`auth.py` `change_my_email` 이 적는다 —
    // 조각 ᵈʳᵛ-ᵉᵐᵃⁱˡᵃᶜˡ). 폰에는 그 주소를 바꾸는 화면이 아직 0곳이지만(PC
    // `MyPageModal` 뿐이다), 기록은 **계정 단위**라 폰만 쓰는 고객도 이 줄을 본다 —
    // 「내 PC 가 아닌 어딘가에서 내 이메일이 갈렸다」가 바로 그 고객이 물어야 할 것이다.
    case 'email_change': return '이메일 변경';
    default: return ev || '-';
  }
}

/** 이벤트 → 강조 갈래. 로그인 실패만 눈에 띄어야 한다(보안 화면). */
export function accessEventTone(ev: string): AccessTone {
  switch (ev) {
    case 'login_failed': case 'login_fail': return 'bad';
    // ★PC 가 `text-loss` 로 둔 것과 같은 무게다★ «내가 안 했으면 지금 당장 봐야 하는»
    // 회라 「로그인 실패」와 같이 눈에 띄어야 한다(조각 ᵈʳᵛ-ᵖʷʳᵛᵉᑫ).
    case 'password_reset_request': return 'bad';
    case 'login': return 'good';
    default: return 'muted';
  }
}

/**
 * [구분] 칩에 뜨는 갈래. `''` = 전체.
 *
 * ★실측 — 추측 0건★ 백엔드 `auth.py` 가 실제로 적는 이벤트는 셋뿐이다:
 * `login`(`:56,224,249`) · `login_fail`(`:245`) · `token_refresh`(`:256`).
 * ★2026-09-30(조각 ᵈʳᵛ-ˡᵒᵍᵒᵘᵗᵃᶜˡ) — `logout` 은 이제 **적힌다**★ 백엔드에
 * `POST /api/auth/logout` 이 서고 `store/auth.ts` 의 `logout('user')` 가 그것을
 * 부른다. 그래서 고객은 [전체] 에서 「로그아웃」 줄을 본다.
 * ★2026-09-30 — 재고 올렸다(조각 ᵈʳᵛ-ˡᵒᵍᵒᵘᵗᵃᶜˡ²)★ 앞 조각은 「일곱일 때는 안 쟀다」로
 * 막아 두었었다. 이번에 `_measure_mobevbar.cjs` 에 `ship7`(끝에 붙인 회)·`grp7`
 * (「로그인」 바로 뒤로 당긴 회)·`pcord`(PC 차례 그대로) 셋을 더해 **32꼴 전부**를 쟀다:
 * 여섯 → 일곱에서 [구분] 줄이 는 자리는 **32꼴 중 4꼴뿐**이다
 * (360px·130%·±[기기] · 390px·145%·±[기기] — 거기서만 2줄 → 3줄, 보이는 줄
 * 5.69 → 5.24 · 5.21 → 4.76 · 5.12 → 4.66 · 4.64 → 4.18, 약 **0.45칸**).
 * **나머지 28꼴은 줄도 보이는 칸도 한 톨도 안 바뀐다.**
 * ★가장 나쁜 자리(360px·145%)는 그대로다★ 거기는 여섯일 때 이미 3줄이라 일곱이어도
 * **3줄·4.34칸 그대로** — 이 칩이 더 깎는 것이 **0**이다.
 * (여섯을 세울 때는 16꼴 중 13꼴에서 줄이 늘었다. 일곱은 그보다 훨씬 싸다.)
 * ★차례는 세 회가 **완전히 같았다**(32꼴 전부 한 꼴도 안 갈렸다)★ 그래서 줄 수로는
 * 고를 것이 없어 **PC 와 같은 차례**를 골랐다(`alpha-desktop/src/lib/accessLogView.ts`
 * — 「토큰 갱신」 뒤·「비밀번호 재설정」 앞). 두 기기의 칩·셀렉트 차례가 갈리면 같은
 * 화면을 옮겨 다니는 고객이 손잡이를 다시 찾아야 한다.
 * ★세운 까닭★ 「로그아웃」 줄은 이제 폰(`store/auth.ts`)·PC(`clearAuth`) 둘 다에서
 * **실제로 적힌다**. 적히는데 좁힐 칩이 0곳이면 고객은 토큰 갱신 수십 줄을 [더 보기] 로
 * 훑어야 한다 — 「아직 살아 있는 세션인가」를 가르려고 이 화면을 여는데 그 고생이
 * 잃는 0.45칸(그것도 4꼴에서만)보다 크다.
 * ★2026-09-30 — `email_change` 를 올렸다(조각 ᵈʳᵛ-ᵉᵐᵃⁱˡᵃᶜˡ¹)★ 앞 조각(ᵈʳᵛ-ᵉᵐᵃⁱˡᵃᶜˡ)은
 * PC 셀렉트에만 올리고 폰 칩은 「일곱 → 여덟을 안 쟀다」로 막아 두었었다. 이번에
 * `_measure_mobevbar.cjs` 에 `ship8`(PC 차례 그대로 끝에 붙인 회)을 더해 **32꼴 전부**
 * 를 다시 쟀다:
 * · ★가장 나쁜 자리(360px·145%)는 그대로다★ 거기는 일곱일 때 이미 3줄이라 여덟이어도
 *   **3줄·4.34칸 그대로**(±[기기] 둘 다) — 이 칩이 더 깎는 것이 **0**이다.
 * · ★32꼴 어디서도 3줄을 안 넘는다★ `ship8` 의 최대 줄 수가 **3**이다. 이것이 올려도
 *   되는지를 가른 문이었다(BACKLOG `ᵈʳᵛ-ᵉᵐᵃⁱˡᵃᶜˡ¹` ⓑ).
 * · ★값은 싸지 않다 — 숨기지 않고 적는다(§178)★ 일곱 → 여덟에서 2줄 → 3줄이 되는 자리가
 *   **32꼴 중 18꼴**이다(360px 100·115% · 390px 115·130% · 412px 115·130·145% ·
 *   430px 130·145% · 각각 ±[기기]). 거기서 보이는 줄이 7.44 → 6.99 · 6.43 → 5.98 ·
 *   6.72 → 6.26 · 5.69 → 5.24 · 5.12 → 4.66 · 4.64 → 4.18 — 약 **0.45칸**.
 *   나머지 14꼴은 줄도 칸도 한 톨도 안 바뀐다.
 *   (여섯 → 일곱은 4꼴뿐이었다. 여덟은 그보다 **네 배 비싸다**.)
 * · ★그래도 세운 까닭★ 폰에는 이메일을 바꾸는 화면이 **0곳**이다(PC `MyPageModal`
 *   뿐). 그래서 폰에 서는 「이메일 변경」 줄은 언제나 «내 폰이 아닌 어딘가에서 갈렸다»
 *   는 뜻이고, 그 주소가 바로 **비밀번호 재설정 코드가 가는 곳**이다 — 계정을 통째로
 *   넘기는 길의 첫 칸이라 이 화면에서 가장 급한 줄에 든다. 그것만 좁혀 볼 길이 0곳이면
 *   토큰 갱신 수십 줄을 [더 보기] 로 훑어야 한다. 잃는 0.45칸보다 그 고생이 크다.
 * · ★차례는 PC 셀렉트 그대로다★ 「비밀번호 변경」 뒤
 *   (`alpha-desktop/src/lib/accessLogView.ts`). 두 기기의 손잡이 차례가 갈리면 화면을
 *   옮겨 다니는 고객이 그것을 다시 찾아야 한다.
 * ★2026-09-30 — `password_reset_request` 를 올렸다(조각 ᵈʳᵛ-ᵖʷʳᵛᵉᑫ¹)★
 * 앞 조각(`fc5db5e1a`)이 이름표·색까지만 세워, 폰 고객은 계정 탈취의 **가장 이른 신호**를
 * 읽을 수는 있고 좁힐 수만 없었다(PC 셀렉트에는 이미 올라 있었다).
 * ★접어서는 세울 수 없었다 — 32꼴을 쟀다(`_measure_mobevbar.cjs`)★
 * 폭 360/390/412/430 × 배율 100/115/130/145% × [기기] 줄 유무. 여덟 → 아홉을 **접어서**
 * 세우면 14꼴에서 줄이 늘고, 360·130%·145% 와 390·145% 는 **4줄**이 되어 목록이
 * 3.40칸까지 깎였다. BACKLOG 가 미리 걸어 둔 조건(「가장 나쁜 자리가 3줄을 넘으면 세우지
 * 마라」)에 **걸렸다** — 그래서 그 모양으로는 세우지 않았다.
 * ★대안 둘도 쟀고 둘 다 안 됐다★ 칩 글자만 「재설정 요청」으로 줄인 회(`ship9s`)는
 * 412·430 의 100% 만 살리고 **360·145% 는 그대로 4줄**이며, 차례를 끝으로 옮긴 회
 * (`ship9e`)는 32꼴이 `ship9` 와 **한 꼴도 다르지 않았다**.
 * ★그래서 접는 것을 그만뒀다(`scroll9`)★ [구분] 줄을 옆으로 미는 줄로 바꾸니
 * **32꼴 전부 1줄**이 되고, 목록에서 보이는 줄이 한 꼴도 줄지 않고 전부 늘었다
 * (+0.36 ~ +0.84칸). 즉 아홉째 칩이 고객에게서 빼앗는 것이 **0칸**이다.
 * 줄을 미는 쪽은 화면이 한다(`app/access-logs.tsx` — 그 주석에 남은 위험까지 적었다).
 * ★차례는 PC 셀렉트 그대로다★ `password_reset` **바로 앞**
 * (`alpha-desktop/src/lib/accessLogView.ts`) — 「요청 → 재설정」이 실제로 일어나는 차례다.
 * ★2026-09-30 — `password_reset`·`password_change` 를 올렸다(조각 ᵈʳᵛ-ᵖʷᵃᶜˡᵒᵍ¹)★
 * 그 둘은 앞 조각(ᵈʳᵛ-ᵖʷᵃᶜˡᵒᵍ)부터 **실제로 적힌다**(`password_reset.py` 의 세 자리)이고
 * 백엔드 `VALID_EVENTS` 도 둘 다 이미 받는다(`access_logs.py:33`).
 * PC 의 `ACCESS_EVENT_FILTERS` 와 값이 같아야 한다.
 *
 * ★줄이 한 줄 는다 — 재고 세웠다(`_measure_mobevbar.cjs`)★ 오프스크린 실측
 * (폭 360/390/412/430 × 배율 100/115/130/145% × [기기] 줄 유무 = 32꼴 전부):
 * [구분] 줄 **1줄 → 2줄**(16꼴 중 13꼴에서 한 줄 는다. 나머지 셋은 넷일 때도 이미
 * 2줄이라 **그대로**), 목록에서 보이는 줄 7.90 → 7.44 · 6.15 → 5.69 — 약 **0.46칸**.
 * ★가장 나쁜 자리는 360px·145%★ 거기서만 **3줄**이 되고 보이는 줄이 4.80 → 4.34 다.
 *
 * ★그래도 세운 까닭★ 여기는 «좁혀 보는» 것이 일의 전부인 보안 화면이고, 이 화면의
 * 안내 둘째 줄이 고객에게 시키는 일이 바로 「비밀번호를 바꾸세요」다
 * (`ACCESS_LOG_INTRO_LINES` · 바로 옆에 [비밀번호 변경] 손잡이까지 선다).
 * 그 일을 한 기록만 좁힐 길이 0곳이면, 토큰 갱신 수십 줄을 눈으로 헤쳐야 한다 —
 * 잃는 반 칸보다 그 고생이 크다.
 *
 * ★한 칩 「비밀번호」 로 묶지 않았다 — 그 회도 같이 쟀다(`grp`)★ 묶으면 줄을 덜 먹지만
 * (16꼴 중 11꼴만 2줄 · 360px·145% 도 2줄 유지) ⓐ 백엔드가 `AccessLog.event == event`
 * 한 값만 받아 라우트를 `.in_()` 으로 고쳐야 하고 ⓑ **「비밀번호 변경」만 좁혀 보는 길이
 * 사라진다** — 그 줄이야말로 «현재 비밀번호를 아는 누군가가 바꿨다» 는 뜻이라 보안
 * 화면에서 가장 급하다. ⓒ 칩 이름과 줄 이름표가 갈려 아래 시험이 못 박는 규칙도 깨진다.
 */
/**
 * 접속 기록 기간 칩에 뜨는 갈래.
 *
 * ★왜 상수로 올렸나(2026-09-28 · 조각 ᵈʳᵛ-ᵃᶜˡᵈᵃʸˢᶠ)★ 이 표는 화면에
 * `{[7, 30, 90].map(...)}` 로 **손으로 적혀** 있었다(`app/access-logs.tsx`). 그래서 0건
 * 문구가 「기간을 넓혀 보세요」를 적어도 되는지 가르려면 상한(`90`)을 **또 손으로 적어야**
 * 했고, 둘이 갈리는 순간 화면은 없는 칩을 가리킨다. 이제 한 곳에서 뽑는다.
 *
 * ★2026-09-28 — PC 와 갈려 있던 값을 맞췄다(조각 ᵈʳᵛ-ᵃᶜˡᵈᵃʸˢᶠ²)★ 폰 표는 `[7, 30, 90]`
 * 이었고 PC 는 `1일` 칩을 따로 갖고 있었다(`alpha-desktop/src/lib/accessLogView.ts`).
 * 그래서 **폰만 쓰는 고객은 「오늘 내 계정에 무슨 일이 있었나」를 좁혀 볼 손잡이가 0곳**
 * 이었다 — 모르는 로그인을 의심해 이 화면을 여는 고객에게 그 하루가 가장 급한데,
 * 가장 짧은 칩이 `7일` 이라 토큰 갱신 수십 줄을 헤치고 오늘 줄을 눈으로 찾아야 했다.
 *
 * ★라우트가 받는다 — 셌다(추측 0건)★ `GET /api/access-logs` 의
 * `days: Optional[int] = Query(None, ge=1, le=365)`(`access_logs.py`) — `1` 을 받는다.
 * 아래 시험이 그 파이썬 줄을 직접 읽어 못 박는다.
 *
 * ★칩을 하나 더 세워도 [기간] 줄은 1줄 그대로다 — 폰을 쟀다(`_measure_mobaclbar.cjs`)★
 * 오프스크린 실측(폰 폭 360/390/412/430 × 배율 100/115/130/145% × [기기] 줄 유무 =
 * **32꼴 전부**): [기간] 줄 **1줄 → 1줄**, 줄 높이 33/35/37/39px **그대로**,
 * 목록에서 보이는 줄 수도 **한 칸도 안 줄었다**(360px·145% 에서 4.80 → 4.80).
 * 이 화면에서 접히는 줄은 [기간]이 아니라 [구분](칩 넷 · 「로그인 실패」·「토큰 갱신」)
 * 이다 — 360px 130% 부터 2줄이다. 고객이 잃는 것이 0이라 세웠다.
 *
 * ★기본값은 그대로 30일이다★ 보안 확인은 「이번 달에 이상한 게 있었나」가 보통이라
 * 첫 화면을 `1일` 로 좁히지 않는다(`app/access-logs.tsx` `useState(30)`).
 * 상한(`90`)도 그대로라 0건 문구의 「넓혀」 판정은 한 글자도 안 바뀐다.
 */
export const ACCESS_DAYS_OPTIONS: ReadonlyArray<number> = [1, 7, 30, 90];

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
];

/**
 * [구분] 칩 줄에 **실제로** 뜨는 갈래 — 서버가 말해 준 «이 고객의 기록에 있는 것» 만.
 *
 * ★왜 폰에 더 급했나(2026-09-30 · 조각 ᵈʳᵛ-ᵃᶜˡᵉᵛᵖʳᵉˢ¹)★ PC 는 셀렉트라 «반드시 0건인
 * 다섯» 이 자리를 안 먹지만, **폰은 옆으로 미는 줄**이라 그 다섯이 **폭을 먹는다** —
 * 실측(`_measure_mobevbar.cjs`)으로 아홉 칩 중 한 번에 온전히 보이는 것이 **3~5개**고
 * 넘치는 폭이 **368~679px** 였다. 고객 대부분이 실제로 겪는 갈래는 셋
 * (`login`·`login_fail`·`token_refresh`)뿐이라, 없는 것을 빼면 그 줄이 대개 안 넘친다.
 *
 * ★PC 와 **같은 판정** 한 벌이다★ 두 앱은 패키지가 갈려 소스를 공유하지 않으므로
 * (`accessLogKey`·`appendAccessLogs` 와 같은 사정) 시험이 PC 파일
 * (`alpha-desktop/src/lib/accessLogView.ts`)을 직접 읽어 값이 같은지 본다.
 *
 * ★차례는 이 파일이 쥔다★ 서버도 `_EVENT_ORDER` 로 차례를 주지만, 뜨는 차례는 위
 * `ACCESS_EVENT_FILTERS` 표가 정한다 — 이름표와 차례가 한 자리에 있어야 갈리지 않는다.
 * 서버가 주는 `events` 는 **있음/없음만** 쓴다.
 *
 * ★표에 없는 값도 올린다(§178 — 있는 것을 감추지 않는다)★ `record_access` 는
 * `VALID_EVENTS` 밖의 값을 `unknown` 으로 적는다. 그 줄도 고객의 기록이라 좁혀 볼 길을
 * 없애지 않고, 이름표는 `accessEventLabel` 이 내는 **원문** 그대로 둔다.
 *
 * ★지금 고른 갈래는 목록에서 빠져도 칩을 남긴다★ `events` 는 **기간을 적용한 뒤** 센
 * 값이라 30일에서 「비밀번호 변경」을 고른 뒤 1일로 좁히면 그 갈래가 사라지는데
 * `event` 는 그대로 서버에 나간다. 칩이 없으면 무엇으로 좁혀져 있는지도 [전체] 로
 * 돌아갈 길도 사라진다 — [기기] 가 같은 자리에서 먼저 겪은 일이다(조각 ᵈʳᵛ-h⁴ᵐ⁶¹ᵃᵈᶠ).
 *
 * ★안 넘기면 종전과 한 글자도 같다★ 서버가 이 칸을 안 주는 옛 백엔드면 `undefined`
 * 가 와서 아홉 갈래를 그대로 세운다 — «모른다» 를 «없다» 로 읽지 않는다(§178).
 */
export function accessEventFilters(
  present: string[] | undefined,
  selected = '',
): { value: string; label: string }[] {
  // 서버가 안 말해 줬으면 종전 그대로(모르는 것을 «0건이다» 로 단정하지 않는다).
  if (present === undefined) return ACCESS_EVENT_FILTERS;
  const sel = (selected || '').trim();
  const have = new Set<string>();
  for (const e of present) {
    const v = (e || '').trim();
    if (v) have.add(v);
  }
  if (sel) have.add(sel);
  const opts: { value: string; label: string }[] = [{ value: '', label: '전체' }];
  const placed = new Set<string>();
  // ① 화면 표의 차례 그대로, 있는 것만.
  for (const f of ACCESS_EVENT_FILTERS) {
    if (!f.value || !have.has(f.value)) continue;
    opts.push(f);
    placed.add(f.value);
  }
  // ② 표에 없는데 기록에는 있는 값(`unknown`·옛 행)은 뒤에 붙인다.
  for (const v of [...have].filter((v) => !placed.has(v)).sort()) {
    opts.push({ value: v, label: accessEventLabel(v) });
  }
  return opts;
}

/**
 * 기기 종류 → 고객이 읽는 이름. 표에 없으면 원문(§178).
 *
 * 백엔드 `parse_device_type()`(`analytics.py:78`)이 내는 값은
 * `mobile|tablet|desktop|bot|unknown` 다섯이다. `web` 은 그 함수가 내지 않지만
 * 옛 행 호환으로 남긴다(PC 표에 이미 있던 갈래).
 */
export function accessDeviceLabel(d: string): string {
  switch ((d || '').toLowerCase()) {
    case 'desktop': return '데스크톱';
    case 'mobile': return '모바일';
    case 'tablet': return '태블릿';
    case 'web': return '웹';
    case 'bot': return '봇/스크립트';
    case 'unknown': return '알 수 없음';
    default: return d || '-';
  }
}

/**
 * 어느 앱에서 들어왔나 → 고객이 읽는 이름. 모르는 값이면 원문(§178 — 지어내지 않는다).
 *
 * ★왜 필요했나(2026-10-13 · 조각 ᵈʳᵛ-ʷᵉᵇʳᵉᵃᶜʰ ㊁)★ 바로 위 `accessDeviceLabel` 이 내는
 * 값은 `desktop|mobile|tablet|bot|unknown` 다섯인데, **PC 프로그램(Electron)도 웹
 * 브라우저도 둘 다 `desktop`** 이다. 여긴 보안 화면이고 고객이 이 목록을 여는 까닭은
 * 「이 로그인이 나였나」 하나인데, ⟪내가 쓰는 PC 프로그램⟫ 과 ⟪누군가 브라우저로
 * 들어온 것⟫ 이 **같은 한 글자 「데스크톱」** 으로 그려졌다 — 가릴 단서가 0개였다.
 * 백엔드가 그 칸을 적고(`routes/access_logs.py` `parse_client_app`) 줄마다 내려주는데
 * (`:334`·`:349`) **폰은 그것을 한 번도 안 읽었다** — PC 표는 2026-10-13 부터 읽는다
 * (`alpha-desktop/src/lib/accessLogView.ts` `accessClientAppLabel`). 같은 기록을 두
 * 기기가 다르게 읽던 자리다.
 *
 * ★글자는 PC 와 한 글자도 다르지 않다★ 같은 고객이 같은 접속을 PC 와 폰에서 보는데
 * 이름이 갈리면 「이게 나였나」를 맞춰 볼 수 없다 — 시험이 두 파일을 대조한다.
 *
 * ★`web-trading` 이라는 이름을 안 만들었다★ 백엔드가 그 값을 **안 낸다** — 그 앱의
 * 운영 Origin 이 `CORS_ORIGINS` 에 0개라 브라우저 중에서 가를 근거가 없다. 서버가
 * 모르는 것을 화면이 아는 척하지 않는다(§178).
 */
export function accessClientAppLabel(v: string): string {
  switch ((v || '').toLowerCase()) {
    case 'pc-app': return 'PC 프로그램';
    case 'mobile-app': return '휴대폰 앱';
    case 'admin-web': return '어드민 웹';
    case 'homepage': return '홈페이지';
    case 'browser': return '웹 브라우저';
    case 'unknown': return '알 수 없음';
    default: return v || '-';
  }
}

/**
 * [기기] 칩에 뜨는 갈래. `''` = 전체.
 *
 * ★갈래를 화면이 짓지 않는다★ 서버가 «이 고객의 기록에 실제로 있는» 기기만
 * `device_types` 로 내려준다(`access_logs.py` `my_access_logs`). 다섯 값을 통째로
 * 박아 두면 폰만 쓰는 고객에게 「데스크톱」이 뜨고 고를 때마다 반드시 0건이 된다.
 * 갈래가 하나뿐이면(=[전체] 만 남으면) 화면은 그 줄을 아예 안 그린다 — 좁힐 것이
 * 없는데 칩만 늘면 좁은 폰에서 필터가 한 줄 더 접힌다.
 *
 * ★지금 고른 갈래는 목록에서 빠져도 칩을 남긴다 (2026-09-26, 조각 ᵈʳᵛ-h⁴ᵐ⁶¹ᵃᵈᶠ)★
 * 서버가 주는 `device_types` 는 **기간을 적용한 뒤** 센 값이다
 * (`access_logs.py:241~248` — `days` 로 좁힌 `base` 에서 `distinct()` 한다).
 * 그래서 「모바일」로 좁혀 둔 고객이 기간을 30일 → 7일로 줄이면 그 기기 기록이
 * 기간 밖으로 밀려나 **고른 칩 자체가 사라진다.** `device` 상태는 그대로라 서버에는
 * 계속 그 값이 나가므로, 고객은 0건을 보면서 무엇으로 좁혀져 있는지도 · 어떻게
 * 되돌리는지도 칩 줄에서 읽을 수 없다. 남은 갈래가 없으면 칩 줄이 통째로 안 그려져
 * (`length > 1` 조건) **[전체] 로 돌아갈 손잡이가 0곳**이 된다.
 * `selected` 를 넘기면 그 값을 목록 끝에 남긴다 — PC 는 이 일을 화면에서 하고 있었다
 * (`MyLogsPanel.tsx:162`). ★안 넘기면 종전과 한 글자도 같다★
 */
export function accessDeviceFilters(
  present: string[] | undefined,
  selected = '',
): { value: string; label: string }[] {
  const seen = new Set<string>();
  const opts: { value: string; label: string }[] = [{ value: '', label: '전체' }];
  const sel = (selected || '').trim();
  const list = sel && !(present ?? []).some((d) => (d || '').trim() === sel)
    ? [...(present ?? []), sel]
    : present;
  for (const d of list ?? []) {
    const v = (d || '').trim();
    if (!v || seen.has(v)) continue;
    seen.add(v);
    opts.push({ value: v, label: accessDeviceLabel(v) });
  }
  return opts;
}

/**
 * [앱] 칩에 뜨는 갈래. `''` = 전체. [기기]·[구분] 과 **같은 한 벌**이다.
 *
 * ★왜 필요했나(2026-10-13 · 조각 ᵈʳᵛ-ʷᵉᵇʳᵉᵃᶜʰ ㊂-ⓑ)★ 어제부터 폰 카드의 「어디서」 가
 * ⟪PC 프로그램⟫ 과 ⟪웹 브라우저⟫ 를 갈라 적는다(`accessLogWhere` · `04091af2c`).
 * 그런데 **그 줄만 골라 보는 길이 폰에는 0곳**이었다 — 보안 화면에서 고객이 하려는
 * 일이 정확히 그것이다(「내 PC 프로그램 말고 브라우저로 들어온 것만 보여 달라」).
 * 서버는 `?client_app=` 과 `client_apps` 갈래를 **진작 같이** 내려주고 있었고
 * (`routes/access_logs.py:362`·`:426`), PC 는 2026-10-13 부터 그 칸을 세웠다
 * (`alpha-desktop/src/lib/accessLogView.ts` `accessClientAppFilters` · `c45d9a873`).
 *
 * ★갈래를 화면이 짓지 않는다★ 여섯 값(`pc-app`…`unknown`)을 통째로 박아 두면 브라우저로
 * 들어온 적이 없는 고객에게 「웹 브라우저」가 떠서 고를 때마다 **반드시 0건**이다(§178).
 * 서버가 그 칸을 안 주는 옛 백엔드면 빈 배열이 와서 [전체] 하나만 남고, 그때 화면은
 * `accessFilterVisible` 로 줄을 안 그린다 — **종전과 한 픽셀도 다르지 않다.**
 *
 * ★옛 행은 이 목록에 안 들어온다★ `client_app` 은 그 칸을 심은 커밋 **이후의 접속**부터
 * 적히므로 그 전 기록은 `null` 이고, 서버가 그걸 갈래로 세지 않는다. 그래서 이 칸으로
 * 좁히면 옛 줄은 빠진다 — 「0건」을 「그 앱으로 들어온 적이 없다」로 읽으면 안 되는
 * 까닭이고, 그래서 이 줄은 **갈래가 둘 이상 실제로 있을 때만** 선다.
 *
 * ★지금 고른 갈래는 목록에서 빠져도 칩을 남긴다★ `accessDeviceFilters` 와 같은 까닭이다
 * (기간을 좁혀 그 앱 기록이 사라져도 `client_app` 은 그대로 서버에 나간다 — 그 회에
 * 칩을 지우면 「전체」로 되돌아갈 길이 없다).
 */
export function accessClientAppFilters(
  present: string[] | undefined,
  selected = '',
): { value: string; label: string }[] {
  const seen = new Set<string>();
  const opts: { value: string; label: string }[] = [{ value: '', label: '전체' }];
  const sel = (selected || '').trim();
  const list = sel && !(present ?? []).some((a) => (a || '').trim() === sel)
    ? [...(present ?? []), sel]
    : present;
  for (const a of list ?? []) {
    const v = (a || '').trim();
    if (!v || seen.has(v)) continue;
    seen.add(v);
    opts.push({ value: v, label: accessClientAppLabel(v) });
  }
  return opts;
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
  if ((selected || '').trim() !== '') return true;
  return options.length > 2;
}

/**
 * 접속 기록이 «0건» 일 때 화면이 할 말 — 좁혀서인지 아닌지를 가른다.
 *
 * 여긴 **보안 화면**이라 그 차이가 특히 크다. 「로그인 실패」로 좁혀 0건인 것은
 * 「아무도 내 계정을 두드리지 않았다」는 **답**인데, 기간이 짧아 0건인 것과 같은
 * 문장으로 말하면 고객은 그 답을 못 얻는다(§178 — 0건의 «이유» 를 말한다).
 *
 * ★2026-09-28 — 네 갈래가 전부 못 지킬 말을 했다(조각 ᵈʳᵛ-ᵃᶜˡᵈᵃʸˢᶠ)★ 기간 칩의 상한은
 * `90`(`ACCESS_DAYS_OPTIONS` 의 최댓값)인데, 그 칩에 서서 0건을 본 고객에게도 네 갈래
 * 전부 「기간을 넓혀 보세요」라고 적었다 — 넓힐 칩이 한 개도 없는 일을 시킨 것이다.
 * 그래서 `period` 를 받아, 이미 상한이면 그 말을 **적지 않고** 왜 못 넓히는지를 적는다
 * (§178 — 지킬 수 있는 것만 시킨다). PC 와 같은 규칙이다.
 *
 * ★2026-10-13 — 좁히는 칸이 **셋**이 되었다(조각 ᵈʳᵛ-ʷᵉᵇʳᵉᵃᶜʰ ㊂-ⓑ)★ [앱] 칩 줄이
 * 서면서 「되돌려 보세요」가 가리켜야 할 칸이 하나 늘었다. 여태 네 갈래를 손으로 적어
 * 두었는데 셋이 되면 꼴이 여덟이라, **되읊는 규칙 하나**로 접었다 — ⓐ 이름은 칩에 뜬
 * 그대로, ⓑ 되돌릴 칸이 하나면 그 칸 이름을, 둘이면 「둘 중 하나」, 셋이면 「셋 중
 * 하나」. 안 접으면 [앱] 으로 좁혀 0건인 회에 ⟪되돌릴 칩이 화면에 서 있는데도⟫
 * 「기간을 넓혀 보세요」만 떠서 못 지킬 일을 시킨다(§178). **PC 와 같은 규칙이다**
 * (`alpha-desktop/src/lib/accessLogView.ts` `accessLogsEmptyState`).
 * ★종전 네 꼴은 한 글자도 안 바뀐다★(시험이 그 글자를 사본으로 들고 못 박는다.)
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
): { title: string; description: string } {
  const ev = (event || '').trim();
  const dv = (deviceType || '').trim();
  const ap = (clientApp || '').trim();
  // ★「기간을 넓혀 보세요」를 적어도 되는 회인가★ 잣대는 매매일지와 **같은 한 벌**
  //  (`tradeDaysAtMax`)이고 상한만 이 화면의 칩 표에서 뽑는다 — 둘 중 하나라도 수가
  //  아니면 «모르는 것»이라 종전 문장을 그대로 둔다.
  const atMax = tradeDaysAtMax(period);
  // 되읊는 글자는 칩에 적힌 그대로(`{d}일`)다 — 새 어휘를 짓지 않는다.
  const maxNote = atMax ? ` 기간은 이미 가장 긴 「${period!.maxDays as number}일」입니다.` : '';
  // ★좁혀 둔 칸을 모은다 — 차례는 [기기] → [앱] → [구분] 이다★ 종전 두 칸 꼴이
  //  「기기」+「구분」 으로 적혀 있었고(그 글자를 지킨다), 새 [앱] 은 그 사이에 든다 —
  //  PC 의 되읊는 차례와 **같은 차례**다(같은 접속을 두 기기에서 맞춰 보는 고객이
  //  글자를 짚어 갈 수 있어야 한다). 이름은 칩에 뜬 그대로(모르는 값이면 원문).
  const narrows: { reset: string; label: string }[] = [];
  if (dv) narrows.push({ reset: '기기를', label: accessDeviceLabel(dv) });
  if (ap) narrows.push({ reset: '앱을', label: accessClientAppLabel(ap) });
  if (ev) {
    narrows.push({
      reset: '구분을',
      label: ACCESS_EVENT_FILTERS.find((f) => f.value === ev)?.label ?? accessEventLabel(ev),
    });
  }
  if (narrows.length > 0) {
    // ★되돌릴 칸을 «있는 그대로» 센다★ 하나면 그 칸 이름, 둘·셋이면 그 수를 말한다 —
    //  칸이 둘인데 「기기를 되돌려 보세요」라고 적으면 되돌려도 0건인 일을 시킨다(§178).
    const whichOne = narrows.length === 1
      ? narrows[0].reset
      : (narrows.length === 2 ? '둘 중 하나를' : '셋 중 하나를');
    const reset = atMax
      ? `${whichOne} 「전체」로 되돌려 보세요.`
      : `${whichOne} 「전체」로 되돌리거나 기간을 넓혀 보세요.`;
    const joined = narrows.map((n) => `「${n.label}」`).join(' + ');
    // ★제목은 「구분」이 섞였는지로 갈린다★ 「로그인 실패」는 **사건**이라 「…의 ⟪사건⟫
    //  기록이 없습니다」로 읽히고, 기기·앱은 **들어온 자리**라 「…에서 들어온 기록이
    //  없습니다」다. 종전 네 꼴이 그렇게 적혀 있었고 그 글자를 그대로 지킨다.
    const title = ev
      ? (narrows.length === 1
        ? `「${narrows[0].label}」 기록이 없습니다`
        : `${narrows.slice(0, -1).map((n) => `「${n.label}」`).join(' + ')}의 「${narrows[narrows.length - 1].label}」 기록이 없습니다`)
      : `${joined} 에서 들어온 기록이 없습니다`;
    return {
      title,
      description: `서버 조회에 성공했고, ${joined} 로 좁힌 결과가 선택한 기간 안에 0건입니다. ${reset}${maxNote}`,
    };
  }
  return {
    title: '접속 기록이 없습니다',
    description: atMax
      ? `서버 조회에 성공했고, 선택한 기간에 로그인·토큰 갱신 기록이 0건입니다.${maxNote}`
      : '서버 조회에 성공했고, 선택한 기간에 로그인·토큰 갱신 기록이 0건입니다. 기간을 넓혀 다시 보실 수 있습니다.',
  };
}

/**
 * 한 줄에 적을 시각 — **KST 로 못 박아** `MM/DD HH:MM KST`. 없으면 `-`(§178).
 *
 * ★종전에는 ISO 문자열을 잘라 썼다★ 서버가 UTC 오프셋을 붙여 주는데 그것을 버려서
 * 아홉 시간 이른 시각을 그렸다 — 사정은 `serverLogTime` 머리말에 적었다.
 * 매매 탭도 같은 한 벌을 쓴다(두 벌로 갈리지 않게 여기서 위임한다).
 */
export function accessLogTime(iso: string | null | undefined): string {
  return serverLogTime(iso);
}

/**
 * 한 줄의 「어디서」 — 기기 + IP 앞자리. 서버는 IP 를 **앞 2옥텟까지만** 준다
 * (`_serialize_self` — 원문·해시는 내려오지 않는다). 없으면 그 조각을 뺀다(§178).
 *
 * ★서버가 준 값을 그대로 적는다 — 가림표를 여기서 덧붙이지 않는다★
 * 서버의 `ip_prefix()` 는 이미 가려서 준다(`routes/access_logs.py:102` —
 * IPv4 는 `1.2.x.x`, IPv6 은 `2001:db8:x`). 여기서 `.*` 를 또 붙이면 화면에
 * `203.0.x.x.*`·`2001:db8:x.*` 라는 **서버가 준 적 없는 모양**이 선다. 그러면
 * 「이게 내 접속인가」를 IP 앞자리로 가리려는 고객이 제 IP 와 맞춰 볼 수 없다.
 * PC 는 이 자리를 처음부터 원문 그대로 적는다(`MyLogsPanel.tsx:242`) — PC 가 맞다.
 *
 * ★`clientApp` 을 넘기면 기기 이름 자리에 ⟪앱 이름⟫ 이 선다(2026-10-13 · ᵈʳᵛ-ʷᵉᵇʳᵉᵃᶜʰ ㊁)★
 * ★옛 행은 한 글자도 안 바뀐다★ `client_app` 은 그 조각 **이후의 접속**부터 적히므로
 * 그 전 기록은 `null`·`''` 로 온다 — 그 줄은 종전 그대로 「데스크톱」이다. 빈 칸을
 * 「알 수 없음」으로 덮으면 **어제까지 멀쩡히 보이던 글자가 사라진다**(§178).
 * 옛 백엔드(이 칸을 아예 안 주는)에 붙어도 같은 이유로 종전과 같다. ★안 넘기면
 * 종전과 한 글자도 같다★
 */
export function accessLogWhere(
  deviceType: string | null | undefined,
  ipPrefix: string | null | undefined,
  clientApp?: string | null,
): string {
  const parts: string[] = [];
  const app = (clientApp || '').trim();
  const d = (deviceType || '').trim();
  // ★앱을 알면 앱 이름, 모르면 종전 기기 이름★ 둘을 같이 적지 않는다 — 「PC 프로그램」
  // 은 이미 ⟪데스크톱⟫ 을 말하고 있어 한 줄에 겹쳐 적으면 좁은 폰에서 IP 앞자리가
  // 둘째 줄로 밀린다. PC 표의 `accessDeviceCellLabel` 과 같은 규칙이다.
  if (app) parts.push(accessClientAppLabel(app));
  else if (d) parts.push(accessDeviceLabel(d));
  const ip = (ipPrefix || '').trim();
  if (ip) parts.push(ip);
  return parts.join(' · ');
}

// ── [더 보기] — 100건 너머 (2026-09-14, 조각 ㋐-2ᵃ⁵ᵃ′ᵃ¹ᵇ²ᵃ³ᵃ³ᵃ²ᵃ²ᵃ) ─────────────
//
// ★왜 필요했나(실측)★ 화면은 `limit=100` 고정이고 `offset` 을 **안 썼다**. 라우트는
// `offset` 을 받고 `total` 도 이미 돌려준다(`access_logs.py:225`·`:255`). API 메서드도
// 그 칸을 이미 보낸다(`getMyAccessLogs(..., offset)`). 그래서 화면은 「총 N건 중 최근
// 100건」이라고 **말하기만** 하고 그 뒤는 어떤 길로도 못 봤다 — `token_refresh` 는 앱이
// 알아서 내는 기록이라 가장 많아 90일이면 100건을 쉽게 넘는다. 그럼 [구분]으로 좁히지
// 않는 한 **오래된 「로그인 실패」를 못 본다**. 보안 화면에서 그게 가장 보고 싶은 줄이다.
//
// ★규칙을 새로 짓지 않는다★ 판정 갈래(hidden·loading·failed·more·end)와 "다음 페이지가
// 막혀도 읽던 목록은 지우지 않는다" 는 형제 `tradeLogView.tradeLogMoreView`(조각 ㋐…ᵃ²)가
// 이미 못박은 것이다. 그 파일을 그대로 못 쓰는 것은 실패 사유가 매매일지 라우트로
// 고정돼 있고(`tradeLogsFailNote`) 줄에 `id` 가 있다고 전제해서다 — 여기는 둘 다 다르다.
// ★자동 무한스크롤이 아니라 버튼이다★ 저사양 기기·모바일 데이터 때문에 이 폴더가
// 계속 지켜 온 선택이다(같은 이유로 폴링도 안 쓴다).

/**
 * 한 번에 받아 오는 건수. 라우트 상한은 1000 이지만(`access_logs.py:224` `le=1000`)
 * 종전 화면이 쓰던 수를 그대로 둔다 — 폰에서 한 번에 그리는 카드 수이기도 하다.
 */
export const ACCESS_LOG_PAGE_SIZE = 100;

/** 병합에 필요한 최소한의 모양. 화면의 `AccessLogItem` 이 이걸 만족한다. */
export interface HasAccessLogIdentity {
  event: string;
  device_type?: string | null;
  ip_prefix?: string | null;
  created_at?: string | null;
}

/**
 * 한 줄을 가리키는 열쇠. 겹침을 거를 수 있으면 문자열, 못 거르면 `null`.
 *
 * ★매매일지와 다른 자리다★ `_serialize_self`(`access_logs.py:196`)는 **`id` 를 내려주지
 * 않는다** — 「최소 정보만」이 그 함수의 규칙이라 열쇠를 얻자고 백엔드를 바꾸지 않는다.
 * 대신 서버가 주는 네 칸을 그대로 이어 붙인다. `created_at` 은 파이썬
 * `datetime.now(timezone.utc)`(`access_log.py:_utcnow`)의 **마이크로초까지** 실린
 * ISO 문자열이라, 서로 다른 두 insert 가 같은 값을 갖는 일은 사실상 없다.
 *
 * ★확신이 없으면 안 거른다(§178)★ `created_at` 이 비어 있으면 그 줄은 열쇠를 못 만든다 —
 * 그때는 **거르지 않고 그대로 그린다.** 겹쳐 보이는 것보다 보안 기록 한 줄이 조용히
 * 사라지는 쪽이 나쁘다.
 */
export function accessLogKey(it: HasAccessLogIdentity): string | null {
  const at = (it.created_at || '').trim();
  if (!at) return null;
  return [at, it.event ?? '', it.device_type ?? '', it.ip_prefix ?? ''].join('|');
}

/**
 * 읽던 목록 뒤에 다음 페이지를 **덮지 않고 잇는다.**
 *
 * ★왜 합치기가 필요한가★ 서버는 `offset` 페이징이라, 읽는 도중 새 기록이 하나 생기면
 * (토큰 갱신은 앱이 알아서 낸다 — 이 화면을 보는 동안에도 생긴다) 2페이지가 1페이지의
 * 마지막 줄을 **다시 준다**. 그대로 이으면 같은 줄이 두 번 그려지고 `key` 도 겹친다.
 * 이미 손에 든 열쇠는 버린다(먼저 받은 것을 남긴다 — 감사 기록은 사후에 바뀌지 않는다).
 * 순서는 **서버가 준 차례 그대로** 둔다(`created_at desc, id desc`).
 */
export function appendAccessLogs<T extends HasAccessLogIdentity>(prev: T[], incoming: T[]): T[] {
  if (prev.length === 0) return [...incoming];
  if (incoming.length === 0) return [...prev];
  const seen = new Set<string>();
  for (const r of prev) {
    const k = accessLogKey(r);
    if (k) seen.add(k);
  }
  return [...prev, ...incoming.filter((r) => {
    const k = accessLogKey(r);
    // 열쇠를 못 만든 줄은 거르지 않는다 — 판단이 안 서면 남긴다(§178).
    return k === null || !seen.has(k);
  })];
}

/**
 * 목록 아래에 무엇을 그릴지.
 * · `hidden`  — 그릴 줄이 없다(첫 조회 실패·빈 목록은 본문이 이미 말한다).
 * · `loading` — 다음 페이지를 불러오는 중.
 * · `failed`  — 다음 페이지가 막혔다. ★읽던 줄은 그대로 남는다★
 * · `more`    — 더 있다. 누르면 한 페이지 더.
 * · `end`     — 여기가 끝이다.
 */
export type AccessLogMoreStage = 'hidden' | 'loading' | 'failed' | 'more' | 'end';

export interface AccessLogMoreView {
  stage: AccessLogMoreStage;
  /** 버튼·문구에 그대로 쓸 한 줄. `hidden` 이면 null. */
  label: string | null;
  /** 실패 사유. `failed` 일 때만 붙는다 — 목록을 지우는 대신 이 줄로 알린다. */
  note: string | null;
}

export interface AccessLogMoreInput {
  /** 지금 화면에 그려진 줄 수 */
  shown: number;
  /** 서버가 준 기간 내 전체 건수. 못 받았으면 null — 지어내지 않는다. */
  total: number | null;
  /** 마지막으로 받은 페이지의 줄 수. 아직 없으면 null. */
  lastPageCount: number | null;
  /** 다음 페이지를 부르는 중인가 */
  loadingMore: boolean;
  /** 다음 페이지가 던진 값. 없으면 null */
  error: unknown;
}

export function accessLogMoreView(input: AccessLogMoreInput): AccessLogMoreView {
  // 그릴 줄이 없으면 아래에 아무것도 안 붙인다 — 실패·빈 목록은 본문의 몫이다.
  if (input.shown <= 0) return { stage: 'hidden', label: null, note: null };

  if (input.loadingMore) return { stage: 'loading', label: '불러오는 중…', note: null };

  // ★목록을 지우지 않는다★ 다음 페이지가 막혀도 손에 든 줄은 그대로 두고
  // 사유만 한 줄 붙인다(§178 — 사유를 해석하지 않고 그대로 전한다).
  if (input.error) {
    return { stage: 'failed', label: '다시 시도', note: accessLogsFailNote(input.error) };
  }

  // 방금 받은 페이지가 비었으면 더 물어봐야 소용없다 — 아무 일도 안 하는 버튼을
  // 남기지 않는다(`total` 이 뭐라 하든 실제로 못 받았다).
  if (input.lastPageCount === 0) {
    return { stage: 'end', label: `${input.shown.toLocaleString()}건을 모두 보고 있습니다`, note: null };
  }

  if (input.total !== null) {
    if (input.shown < input.total) {
      return {
        stage: 'more',
        label: `더 보기 (기간 내 ${input.total.toLocaleString()}건 중 ${input.shown.toLocaleString()}건)`,
        note: null,
      };
    }
    return { stage: 'end', label: `기간 내 ${input.total.toLocaleString()}건을 모두 보고 있습니다`, note: null };
  }

  // 서버가 `total` 을 안 줬다 — 건수를 지어내지 않고, 마지막 페이지가 가득 찼는지로만
  // 더 있는지를 가른다. 가득 찼으면 더 있을 수 있으니 물어볼 길을 남긴다.
  if (input.lastPageCount !== null && input.lastPageCount >= ACCESS_LOG_PAGE_SIZE) {
    return { stage: 'more', label: '더 보기', note: null };
  }
  return { stage: 'end', label: `${input.shown.toLocaleString()}건을 모두 보고 있습니다`, note: null };
}

// ── 당겨서 새로고침 (2026-09-14, 조각 ㋐-2ᵃ⁵ᵃ′ᵃ¹ᵇ²ᵃ³ᵃ³ᵃ²ᵃ²ᵃ¹) ──────────────────
//
// ★왜 필요했나(실측)★ 위의 [더 보기] 가 생기면서 드러난 자리다. 화면의 `onRefresh` 는
// `load()` 를 그대로 부르고 `load` 는 1페이지만 받아 `setItems` 로 **덮는다**. 그래서
// 300건까지 펼쳐 놓은 고객이 한 번 당기는 순간 100건으로 되돌아간다.
// ★규칙을 새로 짓지 않는다★ 형제 `tradeLogView.refreshTradeLogs` 가 이미 못박은 꼴이다.
// 그 파일을 그대로 못 쓰는 것은 줄에 `id` 가 있다고 전제해서다 — 여기는 열쇠가
// `accessLogKey`(네 칸)이고 **열쇠를 못 만드는 줄이 있을 수 있다.**

/** 당겨서 새로고침 한 번의 입력. */
export interface AccessLogRefreshInput<T extends HasAccessLogIdentity> {
  /** 지금 화면이 들고 있는 줄 — [더 보기] 로 펼친 뒷페이지까지 전부. */
  prev: T[];
  /** 방금 다시 받은 **1페이지**. */
  firstPage: T[];
  /** 지금까지의 「마지막으로 받은 페이지의 줄 수」. */
  prevLastPageCount: number | null;
}

export interface AccessLogRefreshResult<T extends HasAccessLogIdentity> {
  items: T[];
  /** 갱신 뒤의 `lastPageCount` — 「여기가 끝인가」 판정이 그대로 이어지게 한다. */
  lastPageCount: number | null;
  /** 앞이 안 이어져 뒷페이지를 버리고 1페이지로 되돌아갔는가. */
  reset: boolean;
  /** 손에 들고 있다가 사라진 줄 수. 0 이 아니면 고객에게 말해야 한다(§178). */
  dropped: number;
}

/**
 * 당겨서 새로고침 — **읽던 뒷페이지를 지우지 않는다.**
 *
 * ★합치는 규칙★ 목록은 `created_at desc, id desc` 라 **새 줄은 머리에 붙는다.**
 * 그래서 「다시 받은 1페이지」를 그대로 앞에 두고, 그 안에 없는 옛 줄만 뒤에 잇는다 —
 * 새 줄 · 겹치는 줄 · 뒷페이지가 순서 그대로 남는다.
 *
 * ★앞이 안 이어지면 버린다★ 다시 받은 1페이지가 손에 든 줄과 **하나도 안 겹치면**
 * 그 사이에 무엇이 있었는지 알 길이 없다. 구멍 난 목록을 그리는 대신 1페이지로
 * 되돌아가고 `dropped` 로 몇 줄을 버렸는지 말한다(§178 — 조용히 지우지 않는다).
 *
 * ★여기만의 조심★ 시각이 빈 줄은 열쇠를 못 만든다. 그 줄은 **겹침 판정에서 빼고
 * 그대로 남긴다** — 판단이 안 서면 남긴다. 그리고 손에 든 줄이 **전부** 그런 줄이면
 * 「하나도 안 겹쳤다」로 읽지 않는다. 잴 수 없었던 것을 「끊겼다」로 보고
 * 보안 기록을 통째로 버리는 쪽이 나쁘다(§178).
 */
export function refreshAccessLogs<T extends HasAccessLogIdentity>(
  input: AccessLogRefreshInput<T>,
): AccessLogRefreshResult<T> {
  const { prev, firstPage, prevLastPageCount } = input;

  // 1페이지가 비었다 = 지금 이 기간·구분에는 기록이 없다. 옛 줄을 남기면 거짓이 된다.
  if (firstPage.length === 0) {
    return { items: [], lastPageCount: 0, reset: prev.length > 0, dropped: prev.length };
  }
  if (prev.length === 0) {
    return { items: [...firstPage], lastPageCount: firstPage.length, reset: false, dropped: 0 };
  }

  const fresh = new Set<string>();
  for (const r of firstPage) {
    const k = accessLogKey(r);
    if (k) fresh.add(k);
  }

  // 열쇠가 있는 옛 줄 중 몇 개가 방금 받은 1페이지에 다시 들어왔나.
  let keyable = 0;
  let overlap = 0;
  const tail: T[] = [];
  for (const r of prev) {
    const k = accessLogKey(r);
    if (k === null) {
      // 잴 수 없는 줄 — 거르지도, 겹침 판정에 세지도 않는다.
      tail.push(r);
      continue;
    }
    keyable += 1;
    if (fresh.has(k)) overlap += 1;
    else tail.push(r);
  }

  // 잴 수 있는 줄이 하나라도 있었는데 그중 아무것도 안 겹쳤다 — 사이가 비었다.
  if (keyable > 0 && overlap === 0) {
    return {
      items: [...firstPage],
      lastPageCount: firstPage.length,
      reset: true,
      dropped: prev.length,
    };
  }

  const items = [...firstPage, ...tail];
  // 손에 든 게 1페이지 분량뿐이었다면 방금 받은 1페이지가 곧 마지막 페이지다.
  const lastPageCount = prev.length > firstPage.length ? prevLastPageCount : firstPage.length;
  return { items, lastPageCount, reset: false, dropped: 0 };
}
