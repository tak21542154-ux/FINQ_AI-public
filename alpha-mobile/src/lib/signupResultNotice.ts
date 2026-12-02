/**
 * signupResultNotice — 가입이 «실패» 인지 «모름» 인지 가르는 판정 (순수 · 폰)
 *
 * ★왜 있나 — 2026-09-09 실측(BACKLOG 조각 ⓐ-3ᵖ³⁸ᵈ³ˣ¹ᶜ⁵ᵉ‴¹ᵃ′). 추측 0건, 소스로 셌다★
 *
 * 폰 `timedFetch` 는 20초 안에 답이 없으면 요청을 한 번 더 보낸다. 주문 POST 는
 * 앞 조각(`requestResend.ts`)이 막았지만 **`/api/auth/trial-signup` 은 일부러
 * 허용 목록에 남겼다** — 그 길이 정확히 콜드스타트가 물리는 첫 요청이라, 재전송을
 * 없애면 2026-08-17 에 고친 「첫 고객은 항상 실패한다」가 그대로 돌아온다.
 *
 * 그래서 남은 갈래가 이것이다 — 서버가 **1차 요청을 받아 계정을 만든 뒤 답만 못 준**
 * 회에는 2차가 중복으로 걸린다. 백엔드 `register_user`(auth_service.py:45)는
 * HTTP **400** + `detail` **「이미 사용 중인 아이디입니다.」**(또는 이메일)를 준다.
 * 화면은 그 문장을 그대로 띄웠고 고객은 **가입 실패로 읽었다** — 계정은 이미
 * 만들어져 있는데 들어갈 방법을 못 찾는다.
 *
 * ★그래도 «가입됐습니다» 라고 단정하지 않는다(§178)★ 재전송이 있었더라도 그 아이디를
 * **다른 사람이 먼저 쓰고 있었을** 가능성이 남는다. 서버 응답만으로는 둘을 못 가른다.
 * 그래서 이 판정은 두 갈래를 **둘 다 적고**, 가르는 방법(방금 넣은 아이디·비밀번호로
 * 로그인해 보기)을 준다. 아는 것만 말하고, 모르는 것은 모른다고 적는다.
 *
 * ★재전송이 없었던 회는 종전 그대로다★ 그냥 아이디가 겹친 것이고, 그때 「이미
 * 가입됐을 수 있다」고 말하면 **없던 계정을 있다고 말하는 것**이 된다.
 */

import { LOGIN_DEFAULT_ROUTE, loginReturnTarget } from './loginRedirect';
import { SUPPORT_BOARD_PATH, SUPPORT_WRITE_PARAM, supportOpensWrite } from './supportOpenRequest';
// 도착 버튼이 가리키는 게시판 이름 — 손으로 적지 않는다(2026-09-25, 조각 `ᵈʳᵛ-h⁴ᵐ⁶¹`).
// 여태 「고객 게시판」이라 적혀 있었고 그 글자가 선 폰 화면은 0곳이었다.
import { SUPPORT_BOARD_NAME } from './supportBoardView';

/** 백엔드가 중복으로 거절할 때 쓰는 문장(`auth_service.register_user`). */
const DUPLICATE_DETAILS = [
  '이미 사용 중인 아이디입니다.',
  '이미 사용 중인 이메일입니다.',
];

/** 이 사유가 «중복이라 거절» 인가. 서버 문장이 조금 달라져도 견디도록 부분일치. */
export function isDuplicateAccountDetail(detail?: string | null): boolean {
  const d = (detail || '').trim();
  if (!d) return false;
  return DUPLICATE_DETAILS.some((s) => d.includes(s) || d.includes(s.replace(/\.$/, '')));
}

export interface SignupFailureView {
  /** 알림 제목. */
  title: string;
  /** 알림 본문. */
  message: string;
  /** 「로그인하러 가기」를 권할 갈래인가. */
  offerLogin: boolean;
}

export interface SignupFailureInput {
  /** 화면이 받은 오류 문장(= 서버 `detail` 이거나 네트워크 오류 문구). */
  detail?: string | null;
  /** HTTP 상태코드. 서버까지 못 갔으면 없다. */
  status?: number | null;
  /** 이 요청이 타임아웃 뒤에 **다시 나갔는가.** */
  resent?: boolean;
}

/**
 * 가입 실패 회에 고객이 읽을 말.
 *
 * 「이미 가입돼 있을 수 있다」는 **세 가지가 전부 맞을 때만** 한다 —
 * ⑴ 요청이 실제로 재전송됐고, ⑵ 서버가 400 으로 답했고, ⑶ 그 사유가 중복이다.
 * 하나라도 어긋나면 종전 그대로 「가입 실패」 + 서버 사유만 적는다.
 */
export function signupFailureView(input: SignupFailureInput): SignupFailureView {
  const detail = (input.detail || '').trim();
  const plain: SignupFailureView = {
    title: '가입 실패',
    message: detail || '가입 처리 중 오류가 발생했습니다.',
    offerLogin: false,
  };
  if (!input.resent) return plain;
  if (input.status !== 400) return plain;
  if (!isDuplicateAccountDetail(detail)) return plain;

  return {
    title: '가입 결과 확인 필요',
    message:
      '서버 응답이 늦어 가입 요청을 한 번 더 보냈습니다. ' +
      '첫 번째 요청으로 계정이 이미 만들어졌을 수 있습니다.\n\n' +
      `서버가 답한 사유: ${detail}\n\n` +
      '방금 입력하신 아이디와 비밀번호로 로그인해 보세요. ' +
      '로그인이 되지 않으면 그 아이디는 다른 분이 쓰고 있는 것이니 ' +
      '다른 아이디로 다시 가입해 주세요.',
    offerLogin: true,
  };
}

/* ──────────────────────────────────────────────────────────────────────────
 * 가입에 «성공» 했을 때 — 문구가 도착지를 말한다 (2026-09-12, 조각 ⓐ-2ᵐᵒᵇ²ᵇ¹ᵃ¹″)
 *
 * ★지어낸 문제가 아니다 — 소스로 셌다★ 앞 회차(`dbbf3d3bb`)가 가입 화면의 도착지를
 * `router.replace('/(tabs)')` **하나**에서 `loginReturnHref(params)` 로 바꿨다. 크래시 →
 * 게시판 → [로그인하고 돌아오기] → 「계정이 없네」 → [회원가입] 으로 온 고객은 이제
 * 가입을 마치면 **글쓰기 칸이 열린 게시판**에 도착한다. 그런데 알림은 그대로였다 —
 * 제목 「가입 완료」, 본문 「7일 무료체험이 시작됩니다」, 버튼 **「시작하기」**.
 * 즉 **버튼이 가는 곳과 다른 말을 한다.** 고객은 첫 화면이 열릴 줄 알고 누르는데
 * 글쓰기 칸이 열리고, 반대로 「오류를 접수하러 왔다」는 것을 기억하는 고객은
 * 「시작하기」가 그 길인지 몰라 [닫기] 를 찾는다(이 알림에는 [닫기] 가 없다).
 *
 * ★§178 — 도착지를 «다시 판정하지» 않는다★ 어디로 가는지는 `loginReturnHref` 가
 * 정한다. 여기서는 **같은 함수**(`loginReturnTarget`·`supportOpensWrite`)에 물어
 * 그 답에 맞는 말을 고를 뿐이다. 판정을 한 벌 더 만들면 버튼이 가는 곳과 문구가
 * 조용히 어긋나는 일이 **또** 생긴다 — 지금 고치는 것이 정확히 그 일이다.
 *
 * ★모르는 길에는 아무 말도 덧붙이지 않는다★ 돌아갈 곳이 없거나(= 첫 화면),
 * 길은 아는데 할 말을 안 적어 뒀으면 **종전 그대로의 문구 한 글자까지 같다.**
 * 「아마 이런 화면일 것이다」로 지어내지 않는다.
 * ────────────────────────────────────────────────────────────────────────── */


export interface SignupSuccessView {
  /** 알림 제목. */
  title: string;
  /** 알림 본문. */
  message: string;
  /** 하나뿐인 버튼의 이름 — **이 버튼이 실제로 가는 곳**을 말해야 한다. */
  confirmLabel: string;
}

/** 종전 그대로의 제목·본문·버튼. 돌아갈 곳이 없으면 이것이다. */
export const SIGNUP_SUCCESS_TITLE = '가입 완료';
export const SIGNUP_SUCCESS_BASE_MESSAGE =
  '회원가입이 완료되었습니다.\n7일 무료체험이 시작됩니다.';
export const SIGNUP_SUCCESS_DEFAULT_LABEL = '시작하기';

/**
 * 돌아갈 곳별로 **버튼 이름과 한 줄**. 키는 `LOGIN_RETURN_ROUTES` 의 경로다.
 * `write*` 는 그 길에 「글쓰기를 열어 달라」가 함께 실려 온 회의 말이다.
 *
 * ★여기 없는 경로는 종전 그대로다★ `LOGIN_RETURN_ROUTES` 를 늘리면서 이 표를
 * 안 늘리면 문구만 옛말이 된다 — 테스트가 두 표를 대조해 깨뜨린다.
 */
export const SIGNUP_ARRIVAL_NOTICES: Readonly<
  Record<string, { label: string; line: string; writeLabel?: string; writeLine?: string }>
> = {
  [SUPPORT_BOARD_PATH]: {
    // ★바로 아래 `line` 은 이미 실재하는 이름을 쓰고 있었다 — 버튼만 갈려 있었다.★
    label: `「${SUPPORT_BOARD_NAME}」로 가기`,
    line: `이어서 「${SUPPORT_BOARD_NAME}」 게시판이 열립니다.`,
    writeLabel: '오류 접수하러 가기',
    writeLine:
      '이어서 「오류신고·건의」 글쓰기 칸이 열립니다. 방금 난 오류를 [붙이기] 한 번으로 담아 보내실 수 있습니다.',
  },
  // 2026-09-16(BACKLOG ˢᵉ-a) — 주문 화면에서 세션이 만료된 고객이 로그인 화면에서
  // [회원가입] 으로 건너가면 `next=/order` 가 그대로 따라온다. 그 회에도 버튼은
  // **가는 곳**을 말해야 한다.
  // ★§178 — 겁주지도, 안심시키지도 않는다★ 여기서 말하는 것은 확실한 사실 하나다:
  // 가입은 주문이 아니다. 주문은 고객이 그 화면에서 확인창까지 눌러야 나간다
  // (`app/order.tsx` → `OrderConfirmModal`).
  '/order': {
    label: '주문 화면으로 가기',
    line:
      '이어서 「주문」 화면이 열립니다. 가입만으로는 아무 주문도 나가지 않습니다 — ' +
      '주문은 그 화면에서 직접 확인하고 누르셔야 전송됩니다.',
  },
};

/**
 * 가입 성공 회에 고객이 읽을 말. `all` 은 가입 화면이 받은 라우트 파라미터 전부다.
 *
 * 도착지는 `loginReturnHref` 와 **같은 판정**으로 구한다 — 버튼 이름과 실제 도착지가
 * 갈릴 자리를 만들지 않는다.
 */
export function signupSuccessView(
  all: Record<string, unknown> | null | undefined,
): SignupSuccessView {
  const plain: SignupSuccessView = {
    title: SIGNUP_SUCCESS_TITLE,
    message: SIGNUP_SUCCESS_BASE_MESSAGE,
    confirmLabel: SIGNUP_SUCCESS_DEFAULT_LABEL,
  };
  const bag = all && typeof all === 'object' && !Array.isArray(all) ? all : null;
  if (!bag) return plain;

  const target = loginReturnTarget(bag.next);
  // 첫 화면으로 가는 회 — 문구도 종전 그대로다.
  if (target === LOGIN_DEFAULT_ROUTE) return plain;

  const arrival = SIGNUP_ARRIVAL_NOTICES[target];
  // 아는 길이지만 할 말을 안 적어 둔 회 — 지어내지 않는다.
  if (!arrival) return plain;

  const wantsWrite = supportOpensWrite(bag[SUPPORT_WRITE_PARAM]);
  const label = (wantsWrite && arrival.writeLabel) || arrival.label;
  const line = (wantsWrite && arrival.writeLine) || arrival.line;
  return {
    title: SIGNUP_SUCCESS_TITLE,
    message: `${SIGNUP_SUCCESS_BASE_MESSAGE}\n\n${line}`,
    confirmLabel: label,
  };
}
