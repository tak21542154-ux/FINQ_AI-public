// 화면이 오류로 멈췄을 때 **고객이 읽을 화면**의 규칙 (2026-09-10)
//
// ★지어낸 문제가 아니다 — 소스로 셌다★
// · 폰은 흰 화면이 되지 않는다. `app/_layout.tsx:21` 이 `export { ErrorBoundary } from
//   'expo-router'` 로 expo-router 의 기본 경계를 쓰고 있어 오류는 실제로 잡힌다.
//   ★그런데 그 화면이 고객에게 하는 말이 문제다★
//   `node_modules/expo-router/build/views/ErrorBoundary.js` 를 읽어 확인한 그대로,
//   운영 빌드(`NODE_ENV !== 'development'`)에서 고객이 보는 것은
//     · "Something went wrong"      ← 영어
//     · "Error: <자바스크립트 원문>"  ← 영어 + 내부 메시지 그대로
//     · "Retry"                     ← 영어
//   셋뿐이고, 스택 자리는 `<View style={{flex:1}}/>`(빈 칸)이다.
//   돈을 낸 한국어 고객에게 **무슨 일이 났는지도, 무엇을 하면 되는지도** 안 알려 준다.
// · 알릴 곳으로 가는 길이 그 화면에 **0곳**이다. 앱 안에는 「고객 지원 › 오류신고·건의」
//   게시판이 이미 있는데(`app/settings.tsx:934` → `app/support.tsx`), 오류 화면에서
//   거기를 가리키는 줄이 없다.
// · 오류를 서버로 보내는 코드도 **0곳**이다(`sendBeacon`·`/api/track` grep 0건).
//   그러니 「접수되었습니다」는 이 앱에서 **거짓말**이다.
//
// ★이 파일이 하는 일★ 「무엇을 말할지」만 정한다. 그리기는 `AppErrorBoundary` 가 한다.
// 순수 함수라 화면 없이 테스트로 못박을 수 있다.
// ★PC 와 한 벌★ `alpha-desktop/src/lib/appCrashNotice.ts` 와 같은 규칙·같은 문장이다.
// 같은 사고를 기기마다 다르게 설명하지 않는다. 갈리는 것은 **복사 방법 한 가지**다
// (폰에는 클립보드 패키지가 없다 — 아래 `CRASH_COPY_HINT` 참조).

import { apiErrorText } from './apiErrorText';
// 게시판 이름을 손으로 적지 않는다 — 화면에 없는 이름을 불렀던 자리다
// (2026-09-25, 조각 `ᵈʳᵛ-h⁴ᵐ⁶¹`). 정의와 근거는 `supportBoardView.SUPPORT_BOARD_NAME`.
import { SUPPORT_BOARD_NAME, SUPPORT_CONTENT_MAX } from './supportBoardView';

export const CRASH_TITLE = '화면을 그리다가 오류가 나서 멈췄습니다';

/**
 * ★단정하지 않는다★ 폰에서 매매를 돌리는 자리는 없다 — 주문은 서버로 요청하고
 * (`src/services/api`), 예약매매·인스턴스 엔진도 서버에서 돈다(폰의 `setInterval`
 * 중 주문을 내는 것은 **0건**, 실측). 그러니 「전부 멈췄으니 안심하라」고 하면
 * **거짓**이고, 「아무 일도 없다」고 할 근거도 이 화면에는 없다. 아는 것만 적는다.
 */
export const CRASH_TRADING_NOTE =
  '멈춘 것은 이 화면입니다 — 매매 판단과 주문은 서버에서 이뤄지므로, 예약매매·인스턴스가 이 화면과 함께 멈추지는 않습니다. 보유 중인 포지션은 앱을 다시 연 뒤 확인해 주세요.';

/**
 * ★"접수되었습니다" 라고 하지 않는다★ 보내는 코드가 없다(§178).
 * 대신 고객이 실제로 할 수 있는 일을 적는다 — 앱 안에 게시판이 이미 있다.
 */
export const CRASH_REPORT_NOTE =
  '이 오류는 자동으로 접수되지 않습니다. 아래 내용을 설정 › 고객 지원 › 「오류신고·건의」에 붙여 넣어 주시면 원인을 찾을 수 있습니다.';

/**
 * ★복사했다고 먼저 말하지 않는다★ 이 앱에는 클립보드 패키지가 없다
 * (`expo-clipboard`·`@react-native-clipboard/clipboard` 둘 다 미설치 — 실측).
 * 그래서 「복사되었습니다」라고 말하지 않고, 원문을 **고를 수 있는 칸**에 그대로
 * 펼쳐 두고 고객이 직접 고르게 한다.
 */
export const CRASH_COPY_HINT = '아래 내용을 길게 눌러 전체 선택한 뒤 복사해 주세요.';

/**
 * ★「고객 지원 › 오류신고·건의」라고 **길만 읊고 끝냈다**(조각 ⓐ-2)★
 *
 * 그 게시판은 폰에서는 라우트다(`app/support.tsx`). 그런데 이 화면이 떠 있는 동안
 * `<Stack>` 은 **언마운트된 상태**라(expo-router 가 루트 레이아웃 라우트를 `Try` 로
 * 감싼다 — `useScreens.js:74`, `views/Try.js`) 여기서 바로 이동시킬 수 없다. 그래서
 * 가는 길은 **다시 그리는 것**뿐이다: 쪽지를 남기고(`lib/supportOpenRequest`)
 * `retry()` 를 부르면, 다시 뜬 트리가 그 쪽지를 집어 `/support` 로 보낸다.
 *
 * 버튼 이름에 「다시 시도」가 들어가는 이유 — 화면이 다시 그려진다는 사실을 **먼저
 * 알리고** 누르게 한다(§178: 조용히 되돌리지 않는다).
 *
 * ★거기까지 가면 고객이 실제로 할 수 있는 일이 하나 는다★ 그 게시판은 방금 난 오류를
 * **한 번 눌러 글에 붙이는 칸**을 이미 들고 있고(`support.tsx` 의 `appendRecentErrorBlock`),
 * 이 화면이 그 오류를 이미 `recentErrors` 에 담아 둔다. 길게 눌러 복사하지 않아도 된다.
 *
 * ★이름을 여기서 짓지 않는다(2026-09-25, 조각 `ᵈʳᵛ-h⁴ᵐ⁶¹`)★ 여태 이 버튼은
 * 「고객 게시판」이라고 적혀 있었는데 그 글자가 선 폰 화면은 **0곳**이다 — 바로 위
 * `CRASH_REPORT_NOTE` 는 같은 자리를 「오류신고·건의」라고 제대로 부르는데 버튼만
 * 갈려 있었다. 근거는 `supportBoardView.SUPPORT_BOARD_NAME` 머리말에 있다.
 */
export const CRASH_BOARD_BUTTON = `다시 시도하고 「${SUPPORT_BOARD_NAME}」 열기`;

export type CrashDetail = {
  /** 오류 이름(`TypeError` 등). 없으면 null. */
  name?: string | null;
  /** 오류 메시지 원문. 없으면 null. */
  message?: string | null;
  /** 자바스크립트 스택. 없으면 null. */
  stack?: string | null;
  /** React 가 준 컴포넌트 스택. 없으면 null. */
  componentStack?: string | null;
  /** 앱 버전(`Constants.expoConfig?.version`). 못 읽었으면 null. */
  appVersion?: string | null;
  /** 오류가 난 시각(ISO). 없으면 null. */
  at?: string | null;
};

function clean(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  let s: string;
  try {
    s = String(v).trim();
  } catch {
    return null;
  }
  if (!s || s === '[object Object]' || s === 'undefined' || s === 'null') return null;
  return s;
}

/**
 * 사유가 **상태코드 하나뿐**일 때 그 앞에 세우는 말 (조각 ⓐ-1ᵃ¹″).
 *
 * ★지어낸 문제가 아니다★ 이 파일은 `apiErrorText(err, '')` 로 부른다 — 화면이 줄
 * `fallback` 이 **빈 문자열**이다. 그런데 그 함수의 ② 갈래(상태코드는 있는데 본문에
 * 사유가 없는 실패)는 `` `${fallback} (${status})` `` 를 돌려주므로, 비워 두면 사유가
 * 글자 그대로 **`(500)`** 이 된다. 그래서 멈춘 화면과 배너가 「… — (500)」 이라고
 * 떴다 — 괄호 안의 세 자리 숫자 하나가 사유란 자리에 들어앉은 것이라, 고객은
 * 무슨 일이 난 것인지도 읽을 수 없다.
 *
 * ★§178 — 아는 것만 적는다★ 이 갈래에서 우리가 아는 것은 「오류 상태코드가 달린
 * 응답이 돌아왔고, 그 본문에는 고객에게 옮길 사유가 없었다」 하나뿐이다. 서버가
 * 왜 그랬는지를 고르지 않는다. ★상태코드는 그대로 남긴다★ 고객이 문의할 때
 * 그 숫자가 유일한 단서다(`apiErrorText` ② 가 적어 둔 그대로).
 *
 * ★PC 와 한 벌★ `alpha-desktop/src/lib/appCrashNotice.ts` 의 같은 이름 상수와
 * **글자가 같다** — 같은 실패를 두 기기가 다르게 말하지 않는다.
 */
export const CRASH_STATUS_ONLY_REASON = '서버에서 오류가 돌아왔습니다';

/**
 * 사유가 `(500)` 처럼 **상태코드만** 남은 꼴. `apiErrorText` 의 ② 갈래에서
 * `fallback` 이 빈 문자열이라 남는 것이다(`.trim()` 후).
 * ★오로지 이 꼴만 갈아낸다★ 서버가 준 사유에 괄호가 들어 있는 것(예:
 * `한도 초과 (일일 100건)`)은 전체가 이 꼴이 아니므로 안 걸린다.
 */
const STATUS_ONLY_REASON = /^\((\d{3})\)$/;

/**
 * 오류 → 고객이 읽을 사유 한 줄. **모르면 `null`**(화면이 그 줄을 안 그린다).
 *
 * "알 수 없는 오류가 발생했습니다" 같은 말로 빈칸을 채우지 않는다(§178).
 * API 실패가 렌더 중에 던져진 경우까지 생각해 `apiErrorText` 를 거친다 —
 * 내부 경로(`/api/…`)와 JSON 껍데기를 고객에게 보이지 않기 위해서다.
 * 그 함수가 아무 말도 못 만들면 **원문 메시지 그대로** 쓴다(있는 것을 버리지 않는다).
 */
export function crashReason(err: unknown): string | null {
  const anyErr = err as { message?: unknown } | null | undefined;
  const raw = anyErr && typeof anyErr === 'object' ? anyErr.message : err;
  const msg = clean(raw);
  if (!msg) return null;
  const cleaned = apiErrorText(err, '').trim();
  // 상태코드 하나만 남은 사유는 고객이 읽을 문장이 아니다 — 숫자는 그대로 두고
  // 그것이 무엇인지만 앞에 적는다(조각 ⓐ-1ᵃ¹″).
  const only = STATUS_ONLY_REASON.exec(cleaned);
  if (only) return `${CRASH_STATUS_ONLY_REASON} (${only[1]})`;
  return cleaned || msg;
}

/** 오류 객체 → `CrashDetail`. 흩어진 조각을 한 자리에 모은다. */
export function crashDetail(
  err: unknown,
  componentStack?: string | null,
  appVersion?: string | null,
  at?: string | null,
): CrashDetail {
  const anyErr = err as { name?: unknown; message?: unknown; stack?: unknown } | null | undefined;
  const isObj = anyErr !== null && typeof anyErr === 'object';
  return {
    name: isObj ? clean(anyErr?.name) : null,
    message: isObj ? clean(anyErr?.message) : clean(err),
    stack: isObj ? clean(anyErr?.stack) : null,
    componentStack: clean(componentStack),
    appVersion: clean(appVersion),
    at: clean(at),
  };
}

/**
 * 게시판에 붙여 넣을 원문.
 *
 * ★모르는 줄은 아예 안 적는다★ `앱 버전: 알 수 없음` 같은 줄은 정보가 아니라 잡음이다.
 * ★길이를 자른다★ 「오류신고·건의」 본문 한도가 {@link SUPPORT_CONTENT_MAX} 자다
 *   (`src/lib/supportBoardView.ts`). 넘겨서 붙여 넣으면 고객이 다 적은 글을 거절당한다 —
 *   그래서 여기서 미리 맞추고, **잘랐다는 사실을 마지막 줄에 적는다**(조용히 버리면
 *   개발자가 잘린 스택을 온전한 것으로 읽는다).
 */
export function crashCopyText(d: CrashDetail): string {
  const lines: string[] = ['[핀큐AI 앱 오류 보고]'];
  if (d.at) lines.push(`시각: ${d.at}`);
  if (d.appVersion) lines.push(`앱 버전: ${d.appVersion}`);
  if (d.name) lines.push(`오류: ${d.name}`);
  if (d.message) lines.push(`메시지: ${d.message}`);
  if (d.stack) lines.push('', '--- 스택 ---', d.stack);
  if (d.componentStack) lines.push('', '--- 컴포넌트 ---', d.componentStack);
  const text = lines.join('\n');
  if (text.length <= SUPPORT_CONTENT_MAX) return text;

  const tail = '\n… (길어서 이 아래는 잘렸습니다)';
  return text.slice(0, SUPPORT_CONTENT_MAX - tail.length) + tail;
}

/**
 * ★[다시 시도] 로 돌아간 뒤에도 무슨 일이었는지 말할 수 있어야 한다★
 *
 * 여기까지 온 오류는 지금까지 **아무 데도 안 담겼다**(실측: 이 줄이 생기기 전
 * `src/ui/AppErrorBoundary.tsx` 안에 `recentErrors` grep 0건). 이 화면에는 폰에
 * 클립보드 패키지가 없어 [오류 내용 복사] 버튼조차 없고 **길게 눌러 직접 고르는**
 * 칸뿐이다 — 그것을 안 하고 [다시 시도] 를 누른 고객은 게시판에 「그냥 안 됩니다」
 * 밖에 적을 수 없었다. 배너 쪽은 `installGlobalErrorNotice` 가 담는데(`53f1a0799`)
 * 정작 **화면이 통째로 멈춘 쪽**이 안 담겼다.
 *
 * ★없는 것을 약속하지 않는다(§178)★ 담기는 것은 **이 한 줄**이지 스택이 아니다.
 * 그 한 줄은 이 폰에 7일간 남지만(조각 ⓑ-1‴, `recentErrorsStore`) 아래 칸의 스택은
 * 이번 실행에만 있어 앱을 끄면 사라진다. 아래 문구가 그 둘을 갈라 그대로 적는다.
 * ★PC 와 갈리는 자리★ 폰에는 [오류 내용 복사]·[앱 새로고침] 버튼이 없다. 그래서
 * PC 문구의 그 두 이름 자리에 **폰에 실제로 있는 것**(아래 칸 · 앱 종료)을 적는다.
 */
export const CRASH_KEPT_NOTE =
  '[다시 시도] 로 돌아간 뒤에도 설정 › 고객 지원 › 「오류신고·건의」 글쓰기에서 이 오류를 한 줄로 다시 꺼낼 수 있습니다. 그 한 줄은 이 폰에만 7일간 남습니다. 스택 같은 자세한 내용은 아래 칸에만 있어, 앱을 끄면 사라집니다.';

/** 「최근 오류」 목록에 담을 한 줄. */
export type CrashLogEntry = {
  /** 같은 사고를 묶는 열쇠. 시각·앱 버전은 넣지 않는다 — 넣으면 같은 사고가 매번 새 줄이 된다. */
  key: string;
  /** 고객이 게시판에 옮겨 적을 문장. 화면에 뜬 사유와 **같은 글자**다. */
  text: string;
};

/**
 * 오류 → 「최근 오류」 한 줄.
 *
 * ★사유를 몰라도 담는다★ 배너 쪽(`globalErrorNotice`)은 할 말이 없으면 `null` 을
 * 돌려주고 아무것도 안 띄우지만, 여기는 다르다 — 경계가 잡았다는 것 자체가 「화면이
 * 멈췄다」는 **일어난 사실**이다. 사유를 못 뽑았다고 그 사실까지 지우면, 고객은
 * 앱이 통째로 멈춘 일을 게시판에 적을 수단이 없다.
 *
 * ★열쇠는 원문으로 묶는다★ 화면에 적는 문장(`crashReason`)은 `apiErrorText` 를
 * 거쳐 다듬어지므로 서로 다른 오류가 같은 문장이 될 수 있다. 묶는 기준은 다듬기 전
 * 이름·메시지다.
 *
 * ★PC 와 한 벌★ `alpha-desktop/src/lib/appCrashNotice.ts` 의 같은 함수와 **같은
 * 열쇠·같은 문장**을 만든다. 같은 사고가 기기에 따라 다른 줄로 보이면 안 된다.
 */
export function crashLogEntry(err: unknown): CrashLogEntry {
  const d = crashDetail(err);
  const raw = [d.name, d.message].filter(Boolean).join(': ');
  const reason = crashReason(err);
  return {
    key: raw ? `crash:${raw}` : 'crash',
    text: reason ? `${CRASH_TITLE} — ${reason}` : CRASH_TITLE,
  };
}

/**
 * ★「N번째」가 화면에 뜬 사유와 **다른 것**을 세고 있었다 (조각 ⓐ-1ᵃ¹)★
 *
 * ★실측 — 추측 0건, `apiErrorText` 의 분기를 셌다★ 담는 열쇠는 다듬기 전 이름·메시지
 * (`crashLogEntry.key`)인데 화면이 적는 사유는 다듬은 문장(`crashReason` → `apiErrorText`)
 * 이다. 그 함수의 갈래 **넷 중 셋이 정보를 버린다**:
 *  ① 네트워크 실패 — `Network request failed`(RN) · `Failed to fetch`(웹) · `Load failed` ·
 *     그 앞에 `TypeError: ` 가 붙은 꼴까지 **하나의** `NETWORK_FAIL_TEXT` 로 모은다
 *     (대소문자 무시라 실제로는 더 많다). Expo 는 네이티브·웹 둘 다 도므로 한 앱에서
 *     두 문구가 다 나온다.
 *  ② 상태코드 실패 — 사유(`— …`)만 남기므로 **오류 이름이 다른 같은 실패**가
 *     (`TypeError` / `Error`) 같은 한 문장이 된다. 열쇠는 이름을 넣으므로 갈린다.
 * 즉 **서로 다른 열쇠가 같은 문장으로 화면에 뜨는 일은 실제로 일어난다.**
 *
 * ★PC 와 갈리는 것 하나 — 경로★ PC 는 던지는 꼴이 `<경로> → <코드>: <본문>` 이라
 * **경로만 다른 두 실패**까지 같은 문장이 된다. 폰의 꼴(`API Error: <코드> — <사유>`)에는
 * 경로가 없으므로 그 갈래는 **여기서 일어나지 않는다** — 있는 것처럼 적지 않는다(§178).
 *
 * ★그래서 고객이 무엇을 못 받았나★ `crashRepeatNote` 는 `count < 2` 면 **아무 말도
 * 하지 않는다**. 같은 문장을 두 번 본 고객도 열쇠가 갈리면 양쪽이 1 이라, 되풀이 줄이
 * 아예 안 뜬다 — 앱을 껐다 켜라는 안내·「고객 게시판」으로 가는 길을 **한 줄도 못
 * 받는다.** 세 번째로 보면서 「2번째입니다」를 읽는 일도 같은 자리다.
 *
 * ★열쇠 규칙은 **안 건드린다**★ 열쇠를 다듬은 문장으로 바꾸면 이 폰에 이미 담긴
 * 7일치(`recentErrorsStore`)가 통째로 딴 줄이 되고 PC 와도 갈린다. 고칠 자리는 담는
 * 쪽이 아니라 **되읽는 쪽**이다 — 화면이 「이 오류」라고 부르는 것은 고객이 읽는
 * 그 문장이므로, 같은 문장인 줄을 모아 센다.
 *
 * ★배너 쪽 기록과 섞이지 않는다★ 같은 `recentErrors` 를 배너(`installGlobalErrorNotice`)
 * 도 쓰지만 그쪽 문장은 `GLOBAL_ERROR_TITLE` 로 시작한다 — {@link CRASH_TITLE} 로
 * 시작하는 이 줄과 **글자가 같아질 수 없다.**
 *
 * ★§178 — 지어내지 않는다★
 * · 같은 문장이 **한 줄도 없으면 `null`** 이다(화면이 그 줄을 안 그린다).
 * · 횟수가 숫자가 아닌 줄은 **더하지 않는다** — 모르는 값을 1로 세면 없던 되풀이가
 *   생긴다.
 *
 * ★PC 판과 한 벌★ `alpha-desktop/src/lib/appCrashNotice.ts` 의 같은 이름 함수와 같은
 * 값을 돌려준다.
 */
export function crashRepeatCount(
  items: readonly { text: string; count: number }[] | null | undefined,
  text: string,
): number | null {
  if (!items) return null;
  let total = 0;
  let matched = false;
  for (const it of items) {
    if (!it || it.text !== text) continue;
    matched = true;
    const n = it.count;
    if (typeof n === 'number' && Number.isFinite(n) && n > 0) total += Math.floor(n);
  }
  return matched ? total : null;
}

/**
 * ★[다시 시도] 가 안 통하는 고객에게 할 말이 0줄이었다(조각 ⓐ-1)★
 *
 * 이 화면의 [다시 시도] 는 expo-router 의 `retry` 그대로다 — 같은 오류가 곧바로 다시
 * 나면 **같은 화면이 그대로 돌아온다.** 그때 화면은 처음과 한 글자도 다르지 않아서,
 * 고객은 자기가 잘못 눌렀나 싶어 같은 버튼을 계속 누른다. 앞 회차가 이 안내를 못 적은
 * 이유는 「몇 번인지 세는 코드가 없어서」였는데, 그 뒤 `recentErrors` 가 같은 열쇠의
 * **횟수를 실제로 센다**(`RecentError.count`, 조각 ⓑ-1‴ 로 앱을 껐다 켜도 남는다).
 * 그러니 이제는 **세어 둔 값이 있어서** 말할 수 있다.
 *
 * ★§178 — 지어내지 않는다★
 * · 처음이면(`count < 2`) `null` 이다. **한 번 난 것을 「반복됩니다」라고 하지 않는다.**
 * · 「[다시 시도] 로는 안 풀립니다」라고 **단정하지 않는다.** 이 횟수는 최근 7일치라
 *   (`RECENT_ERRORS_MAX_AGE_MS`) 어제 한 번·오늘 한 번이어도 2가 된다. 그래서
 *   「돌아온다면」이라는 **조건**으로만 적는다.
 * · 세어 둔 값을 아직 못 읽었으면(`hydrate` 가 비동기다) 화면이 이 줄을 그리지
 *   않는다 — 모르는 것을 1번이라고 우기지 않는다.
 * · 폰에 **없는 버튼 이름을 적지 않는다.** PC 의 [앱 새로고침] 대신 폰에서 실제로
 *   할 수 있는 것(앱을 완전히 껐다 다시 열기)을 적는다 — `CRASH_KEPT_NOTE` 와 같은 규칙.
 */
export function crashRepeatNote(
  count: number | null | undefined,
  opts: { restartFailed?: boolean } = {},
): string | null {
  if (typeof count !== 'number' || !Number.isFinite(count)) return null;
  const n = Math.floor(count);
  if (n < 2) return null;
  // ★이미 앱을 껐다 켜고 온 회에는 그것을 또 시키지 않는다(조각 ᵈʳᵛ-h⁴ᵐ⁶¹)★
  //   무엇을 하면 되는지는 `crashRestartFailedNote` 한 줄이 이어서 말한다
  //   (말을 두 번 하지 않는다 — PC `crashRepeatNote` 와 같은 규칙이다).
  if (opts.restartFailed) {
    return `이 오류는 이 폰에서 최근 7일 동안 ${n}번째입니다.`;
  }
  return `이 오류는 이 폰에서 최근 7일 동안 ${n}번째입니다. [다시 시도] 를 눌러도 같은 화면이 돌아온다면, 앱을 완전히 껐다 다시 열어 주세요. 그래도 같으면 아래 내용을 「오류신고·건의」에 남겨 주세요.`;
}

/**
 * ★시킨 대로 앱을 껐다 켰는데 또 터진 고객에게 할 말이 0줄이었다
 *  (2026-09-24 · 조각 ᵈʳᵛ-h⁴ᵐ⁶¹)★
 *
 * ★실측 — 추측 0건, 소스로 셌다★ 위 {@link crashRepeatNote} 가 시키는 다음 손잡이는
 * 「앱을 완전히 껐다 다시 열어 주세요」 하나뿐인데, 그 길로 돌아온 고객을 가려내는
 * 자리가 폰에 **0곳**이었다. 담아 둔 횟수(`recentErrorsStore` 의 7일치)는 **무엇 때문에
 * 올랐는지**를 모르므로 어제 두 번 터진 것과 구별되지 않는다. 그래서 다시 뜬 앱의
 * 오류 화면은 처음과 한 글자도 다르지 않게 또 같은 것을 시켰다.
 * 이제는 `crashSeenMark` 가 「이 오류 화면을 **다른 판에서** 봤다」만 담아 두므로
 * 가려낼 수 있다.
 *
 * ★§178 — 지어내지 않는다★
 * · **쪽지를 실제로 집어 든 경우에만** 뜬다. 저장소가 막혀 못 담았으면 이 줄은
 *   없다 — 안 한 일을 했다고 적지 않는다.
 * · 「껐다 켰다」고 **단정하지 않는다.** 우리가 아는 것은 「이 오류 화면을 본 판과
 *   **다른 판**에서 같은 오류가 또 났다」 하나다. 그래서 「앱이 다시 뜬 뒤에도」다.
 * · 「고쳐지지 않는 오류입니다」라고 **단정하지 않는다.** 다시 열어도 그 한 번은
 *   안 풀렸다는 **일어난 사실**만 적고, 다음 손잡이를 가리킨다.
 * · 「접수됐다」고 하지 않는다 — 고객이 직접 남기는 길만 적는다.
 * · **폰에 없는 버튼 이름을 적지 않는다.** PC 는 [오류 내용 복사] 를 가리키지만
 *   폰에는 그 버튼이 없어(클립보드 패키지 미설치) 여태 쓰던 말
 *   (「아래 내용을 …」)을 그대로 쓴다 — `CRASH_KEPT_NOTE` 와 같은 규칙이다.
 *
 * ★PC 와 한 벌★ `alpha-desktop/src/lib/appCrashNotice.ts` 의 같은 이름 상수·함수와
 * 같은 판정이다(글자는 기기에 실재하는 손잡이로 갈린다).
 */
export const CRASH_RESTART_FAILED_NOTE =
  '앱이 다시 뜬 뒤에도 같은 오류가 또 났습니다 — 앱을 다시 여는 것으로는 풀리지 않았습니다. 아래 내용을 「오류신고·건의」에 남겨 주시면 저희가 이 화면을 보고 고치겠습니다.';

export function crashRestartFailedNote(restartFailed: boolean | null | undefined): string | null {
  return restartFailed === true ? CRASH_RESTART_FAILED_NOTE : null;
}
