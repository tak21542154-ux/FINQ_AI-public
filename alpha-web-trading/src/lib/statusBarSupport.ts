/**
 * statusBarSupport — 하단 상태바 오른쪽의 ⟪원격지원⟫·⟪고객센터⟫ 두 손잡이가
 * **정말로 대답하는** 자리 (2026-10-15, BACKLOG 조각 `ᵈʳᵛ-ᑫᵏᵉˣᵈᵉᵃᵈ ㊁`)
 *
 * ★왜 필요했나(실측 — 소스로 셌다 · 추측 0건)★
 *   · `StatusBar.tsx:170`·`:197` 의 두 `<button>` 은 `onClick`·`type="submit"` 이
 *     **둘 다 0개**였다(앞 회차가 `<button>` 전수를 떠서 셌고, 이 둘만 남겼다).
 *     그런데 둘 다 `onMouseEnter` 로 **글자색이 흰색으로 밝아진다** — 눌리는 것처럼
 *     보이게 만들어 두고 누르면 **아무 일도 일어나지 않았다.**
 *   · 그 자리는 고객이 ⟪막혔을 때 가장 먼저 찾는 곳⟫ 이다. 상태바는 로그인한 뒤
 *     **늘 서 있고**, 브리지가 끊겼다는 빨간 점이 그 왼쪽에 함께 떠 있다.
 *
 * ★새 주소·새 번호·새 낱말을 0개 지었다 — 전부 이 제품에 이미 있는 값이다★
 *   · 번호·톡톡·1:1 상담 주소는 **이 앱의 한 벌**(`loginRecoveryGuide`)을 그대로
 *     가져온다 — 이 파일에 번호 리터럴이 **0글자**다(시험이 못 박는다).
 *   · 원격지원 세 단계·상담 시간·보안 주의는 **PC 앱이 이미 고객에게 하는 말**이다
 *     (`alpha-desktop/src/components/modals/RemoteSupportModal.tsx` — 회장님 지시로
 *     만든 그 창이다). 같은 제품이 기기마다 다른 절차를 말하지 않게 글자를 맞춘다.
 *
 * ★없는 길을 짓지 않는다(§178)★
 *   · 이 앱에 원격 지원 **세션을 여는 코드는 0곳**이다(`grep -rn "원격" src/` →
 *     상태바의 그 글자 하나뿐이었다). 그래서 「지금 원격으로 연결합니다」 같은 말을
 *     하지 않고, **상담원에게 닿는 길과 그 뒤 순서**만 적는다.
 *   · 브라우저에서 `tel:` 이 안 먹는 PC 가 있다 — 그래서 번호를 **눈으로 읽을 수
 *     있게** 함께 적는다(`phoneText`). 「전화가 걸립니다」로 단정하지 않는다.
 *   · 수익보장·투자자문·일임·'자동매매' 어휘 **0단어**(컴플라이언스).
 */

// ★확장자를 적는다★ `node --test` 가 타입만 걷어내고 그대로 부른다
// (`__tests__/statusBarSupport.contract.test.mjs`) — 형제 lib 들과 같은 규약이다.
import {
  SUPPORT_PHONE,
  RECOVERY_CONSULT_URL,
  RECOVERY_TALK_URL,
} from "./loginRecoveryGuide.ts";

/** 어느 손잡이에서 열렸는가. 상태바의 두 글자와 그대로 짝이다. */
export type SupportDeskKind = "remote" | "center";

export interface SupportDeskLink {
  label: string;
  url: string;
}

export interface SupportDeskGuide {
  kind: SupportDeskKind;
  /** 창 제목 — 누른 손잡이의 글자와 **같은 이름**으로 적는다. */
  heading: string;
  /** 이 창이 할 수 있는 일을 있는 그대로. 원인·효과를 짓지 않는다. */
  title: string;
  /** 무엇을 하면 되는지. 위가 먼저다. */
  steps: string[];
  /** 상담 시간 — PC 앱이 이미 적고 있는 그 줄. */
  hoursNote: string;
  /** 눈으로 읽고 직접 걸 수 있게. `tel:` 이 안 먹는 PC 가 있다. */
  phoneText: string;
  /** 걸기 손잡이. */
  telHref: string;
  /** 네이버 톡톡 — 로그인 없이, 전화 없이 닿는다. */
  talk: SupportDeskLink;
  /** 홈페이지 1:1 상담. */
  consult: SupportDeskLink;
}

/** 상담 시간 — PC 앱 `RemoteSupportModal` 과 **같은 글자**다. */
const SUPPORT_HOURS = "상담 시간: 평일 09:00 ~ 18:00 (주말·공휴일 제외)";

/**
 * 원격지원 절차 — PC 앱이 이미 고객에게 하는 그 세 줄.
 * ★번호를 리터럴로 적지 않는다★ 제품 한 벌(`SUPPORT_PHONE`)을 끼워 넣는다.
 */
const REMOTE_STEPS = [
  `고객센터 ${SUPPORT_PHONE} 로 전화해 원격 지원을 요청합니다.`,
  "상담원이 안내하는 원격 지원 프로그램을 실행합니다.",
  "화면에 표시되는 접속 코드를 상담원에게 알려주면 원격으로 설정을 도와드립니다.",
  "원격 지원 중에도 API 키·비밀번호는 화면에 노출되지 않도록 주의하세요.",
];

/** 고객센터 — 어느 창구가 무엇을 받는지. 세 창구 모두 이 앱에 **실재하는 주소**다. */
const CENTER_STEPS = [
  "전화가 가장 빠릅니다 — 아래 번호를 눌러 주세요. 브라우저에서 전화 걸기가 안 되는 PC 라면 번호를 보고 직접 걸어 주세요.",
  "통화가 어려우시면 네이버 톡톡으로 글을 남겨 주세요 — 로그인 없이 닿습니다.",
  "결제·이용 조건처럼 기록이 남아야 하는 문의는 홈페이지 1:1 상담이 좋습니다.",
];

/**
 * 상태바의 두 손잡이가 눌렸을 때 고객이 읽는 것 한 벌.
 *
 * 화면은 이 함수 하나만 그린다 — `if` 를 화면에 흩어 두지 않는다
 * (같은 규약: `loginRecoveryGuide()`).
 */
export function statusBarSupportGuide(kind: SupportDeskKind): SupportDeskGuide {
  const remote = kind === "remote";
  return {
    kind,
    heading: remote ? "원격지원" : "고객센터",
    title: remote
      ? "처음 설정이 어려우시면 상담원이 원격으로 도와드립니다. 아래 순서로 진행해 주세요."
      : "막히신 자리를 상담원에게 알려 주세요. 아래 세 창구가 열려 있습니다.",
    steps: remote ? REMOTE_STEPS : CENTER_STEPS,
    hoursNote: SUPPORT_HOURS,
    phoneText: `고객센터 ${SUPPORT_PHONE}`,
    telHref: `tel:${SUPPORT_PHONE}`,
    talk: { label: "네이버 톡톡 상담", url: RECOVERY_TALK_URL },
    consult: { label: "1:1 상담으로 문의하기", url: RECOVERY_CONSULT_URL },
  };
}
