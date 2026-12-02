// 폰 '시세 연결 실패' 빈상태의 둘째 줄 (2026-08-28)
//
// ★왜 이 파일이 생겼나★ 시세 탭에서 티커까지 실패하면 폰은 사유와 무관하게
// "시세 연결 실패 / 백엔드 연결을 확인해 주세요." 한 마디만 했다.
// `useLivePrice.ts` 의 `tick()` 이 `catch { setStatus('error') }` 로 예외를
// **통째로 버렸기** 때문이다. 그런데 그 예외는 이미 사유를 들고 있다:
//   · 백엔드 503/500 본문 `detail` (`API Error: {status} — {detail}`)
//   · 우리 클라이언트가 지은 말 — `인증 만료`,
//     `서버가 응답하지 않습니다 (110초 대기). … 절전에서 깨어나는 중일 수 있습니다`
//   · 갈래별 판정 — `현물 심볼을 알 수 없음`, `{거래소}: 실시세 아님`
// 이 중 어느 것도 "백엔드 연결을 확인해 주세요" 가 아니다. 세션이 만료됐는데
// 통신을 의심하게 만들고, 서버가 깨어나는 중인데 다시 눌러도 소용없다고 읽힌다(§178).
//
// 호가 빈상태는 `orderbookFailNote.ts` 가 같은 일을 이미 한다 — 사유를 꺼내는
// `apiErrorReason()` 은 그 한 벌을 그대로 쓴다(규칙을 두 벌로 두지 않는다).
//
// ★사유를 해석하지 않는다★ 문자열을 읽어 '기다리면 풀린다/아니다' 를 추측하지
// 않는다. 받은 말을 그대로 전하고, 어느 요청이 실패했는지만 덧붙인다.

import { apiErrorReason } from './orderbookFailNote';
import { NETWORK_FAIL_TEXT, isNetworkFailMessage, isNotLoggedInMessage } from './apiErrorText';

/** 사유를 한 마디도 못 얻었을 때의 기존 문구 — 바꾸지 않는다. */
export const DEFAULT_QUOTE_FAIL_HINT = '서버 연결을 확인해 주세요.';

// ── 아직 로그인하지 않은 갈래 (2026-09-16) ──────────────────────────────────
// ★고객이 «앱이 깨졌다» 고 읽던 자리★ 회장님이 v1.0.4 를 열어 보시고 "열리긴
// 열려 근데 안에 내용들이 많이 깨져보여" 라고 하셨다. 로그인 전 화면이었고,
// 홈·계좌·시세가 저마다 이렇게 적고 있었다:
//
//     자산을 불러오지 못했습니다
//     Not authenticated
//     요청: 인스턴스 목록 /api/instances
//
// 셋 다 사실이지만 **처음 앱을 연 고객에게는 고장으로 보인다.** 게다가
// `Not authenticated` 는 우리가 지은 말도 아니다 — 인증 헤더가 아예 없을 때
// FastAPI 가 자동으로 내는 영어 기본 문구다. 고객이 할 수 있는 일은 「로그인」
// 하나뿐인데 화면은 그 말을 안 했고, 대신 API 경로를 보여 줬다.
//
// ★이 파일의 원칙을 어기지 않는다★ 「사유를 해석하지 않는다」는 규칙은 **모르는
// 것을 추측하지 말라**는 뜻이지, 아는 것도 숨기라는 뜻이 아니다. 바로 위
// `NETWORK_FAIL_TEXT` 갈래가 같은 결이다 — 요청이 서버에 닿지도 못한 것을 아니까
// 영어 원문 대신 한국어로 말한다. 여기도 **아는 갈래**다: 인증 정보가 없으면
// 로그인 말고는 길이 없다.
//
// ★라우트 줄도 붙이지 않는다★ `요청: … /api/instances` 는 문의가 왔을 때 어디가
// 막혔는지 가리려고 붙이는 단서다. 그런데 이 갈래는 **고장이 아니라서** 문의할
// 것이 없다 — 붙이면 고객을 겁줄 뿐이다.
//
// ★세션 만료와는 다른 말이다★ 백엔드가 「세션이 만료되었습니다. 다시
// 로그인해주세요.」 처럼 한국어로 말해 주는 갈래는 종전대로 그 말을 그대로
// 전한다(한 번 들어왔던 고객에게 「로그인하시면」 은 어색하다).

/** 로그인 전 빈상태에 적을 말. */
export const NOT_LOGGED_IN_TEXT = '로그인하시면 볼 수 있습니다.';

/* ★판정은 `apiErrorText.ts` 로 옮겼다 — 여기서 다시 내보낸다★ (2026-09-16)
   같은 규칙이 **오류 알림창**에도 필요해졌다: 세션이 없는 채로 「인스턴스 추가」를
   누르면 「등록 실패 / Not authenticated」라는 영어가 그대로 떴다(실측). 그 자리는
   `apiErrorText()` 가 짓는데, 그 파일은 이 파일을 import 할 수 없다 — 이 파일이
   그쪽을 import 하고 있어 순환이 된다.
   그래서 낮은 쪽(`apiErrorText.ts`)에 두고 여기서 다시 내보낸다. 부르는 쪽은
   종전 그대로 이 이름을 쓰면 된다 — `isNetworkFailMessage` 와 같은 짜임이다. */
export { isNotLoggedInMessage } from './apiErrorText';

/** 마지막으로 두드린 라우트. 갈래가 넷이라 사유만으로는 어디가 막혔는지 안 읽힌다. */
export interface QuoteRoute {
  /** 고객이 읽는 이름 — '코인 시세', '국내주식 호가' 등. */
  label: string;
  /** 실제 경로. 문의가 오면 이 한 줄로 어느 라우트인지 바로 갈린다. */
  path: string;
}

/**
 * 던져진 값에서 사람이 읽을 문자열만 꺼낸다. 없으면 null — 지어내지 않는다.
 * ★한 벌로 둔다★ 저장소 실패처럼 라우트가 없는 자리(`watchlistScopeNote.ts`)도
 * 사유를 꺼내는 규칙은 같아야 한다.
 */
export function rawErrorText(err: unknown): string | null {
  const msg = err instanceof Error ? err.message : typeof err === 'string' ? err : '';
  const t = msg.trim();
  return t || null;
}

// 한글이 한 자라도 있으면 **사람에게 보이라고 지은 말**이다(백엔드 detail 이거나
// 우리 클라이언트가 지은 한국어 메시지). 서버에 닿지도 못한 갈래는 판정이
// 따로 있다 — `apiErrorText.isNetworkFailMessage`(판정도 문장도 한 벌).
// 그 밖에 한글이 한 자도 없으면 `API Error: 500` 같은 기술 문자열이라, 그것만
// 띄우면 고객이 할 수 있는 일이 없다 — 그때만 기존 문구를 앞세우고 기술 문자열은
// 뒷줄로 내린다(상태코드는 문의할 때 유일한 단서라 지우지 않는다).
// ★뜻을 읽는 게 아니라 글자 종류만 본다★ 사유를 해석하지 않는다는 규칙을 지킨다.
const HAS_HANGUL = /[가-힣]/;

/**
 * '시세 연결 실패' 빈상태에 적을 안내문.
 *
 * 첫 줄은 **받은 말 그대로**(또는 아무 말도 없으면 기존 문구),
 * 둘째 줄은 `요청: {라벨} {경로}` — 라우트를 모르면 둘째 줄이 없다.
 */
/**
 * 둘째 줄의 `요청: …` 한 벌. 사유가 종목마다 갈려 본문이 여러 줄이 되는 자리
 * (`mockTradingLoadState.quickQuoteFailNote`)도 **같은 글자**를 내야 해서
 * 여기서만 짓는다.
 */
export function quoteRouteLine(route: QuoteRoute): string {
  return `요청: ${route.label} ${route.path}`;
}

export function quoteFailNote(route: QuoteRoute | null, err: unknown): string {
  const detail = apiErrorReason(err);
  const raw = rawErrorText(err);

  // ★로그인 전이면 «고장» 이 아니다★ 사유도 라우트도 적지 않고, 고객이 할 수 있는
  //   일 하나만 말한다(위 NOT_LOGGED_IN_TEXT 주석 참조). 아래 `detail` 가지가
  //   영어 원문을 그대로 앞세우므로 **여기서 먼저** 걸러야 한다.
  if (isNotLoggedInMessage(detail) || isNotLoggedInMessage(raw)) {
    return NOT_LOGGED_IN_TEXT;
  }

  let head: string;
  let technical: string | null = null;
  if (detail) {
    head = detail;
  } else if (raw && isNetworkFailMessage(raw)) {
    // ★서버에 닿지도 못한 갈래★ 이때 `raw` 는 런타임이 던진 영어 그대로
    // (`Network request failed`)라서 아래 기술 문자열 갈래로 떨어졌고, 고객은
    // 「백엔드 연결을 확인해 주세요. / 요청: … · Network request failed」를 읽었다.
    // 이 갈래는 **사유를 아는** 갈래다 — 지어내는 게 아니라 이미 아는 한 가지
    // (요청이 서버까지 가지 못했다)를 한국어로 말한다. 문장은 `apiErrorText` 와
    // 같은 한 벌이고, 영어 원문은 덧붙이지 않는다(같은 말을 두 번 하는 것이다).
    head = NETWORK_FAIL_TEXT;
  } else if (raw && HAS_HANGUL.test(raw)) {
    head = raw;
  } else {
    head = DEFAULT_QUOTE_FAIL_HINT;
    technical = raw;
  }

  const tail = [
    route ? quoteRouteLine(route) : null,
    technical,
  ].filter((s): s is string => !!s).join(' · ');

  return tail ? `${head}\n${tail}` : head;
}
