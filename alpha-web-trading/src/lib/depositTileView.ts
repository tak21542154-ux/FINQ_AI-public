/**
 * depositTileView.ts — 웹 「수익현황」 탭의 ⟪예수금⟫ 타일이 ★모르는 것을 모른다고,
 * ⟪사유와 함께⟫ 적는다★ 는 계약(§178).
 *
 * ★왜 있는가 — 같은 줄 네 칸 중 ⟪이 한 칸만⟫ 입을 다물고, 게다가 빨갛게 칠해졌다★
 * (2026-10-16 에 소스로 셌다 · 추측 0건)
 *  ⑴ ★사유가 0글자였다★ `Portfolio.tsx` 의 그 타일 줄은 형제 셋(평가손익·수익률·
 *    보유종목)이 전부 `note: summary.<...>Known ? "" : summary.title` 로 ⟪왜 못
 *    적는지⟫ 를 쥐는데 ⟪예수금⟫ 만 `note: ""` ★고정★ 이었다 — 타일 상자는 그 값을
 *    `title={note || undefined}` 로 쓰므로, 이 칸만 ⟪설명이 영원히 없는 칸⟫ 이었다.
 *  ⑵ ★모르는 값을 ⟪상승 빨강⟫ 으로 칠했다★ `cls: "text-[#FF231F]"` 가 ★고정★ 이라
 *    값이 비어 있는 회에도 빨강이었다 — 이것은 형제 한 벌(`balanceSummaryView`)이
 *    `NEUTRAL_CLASS` 를 만든 ★바로 그 까닭(머리말 ⑵)⟫ 이고, 그 자리만 남아 있었다.
 *  ⑶ ★⟪모른다⟫ 를 형제와 다른 글자로 적었다★ 형제 셋은 `BALANCE_UNKNOWN_TEXT`(`—`)
 *    인데 이 칸만 `"-"`(하이픈)이었다 — 한 줄 안에서 두 글자가 같은 뜻을 말했다.
 *  ⑷ ★다섯 갈래가 한 글자로 뭉개졌다★ 화면은 `if (d?.ok && d.deposit != null)` 일
 *    때만 값을 세우므로 ⒜ 아직 기다리는 회 ⒝ 브릿지가 안 떠 있는 회 ⒞ 브릿지가
 *    `{"ok":false}` 로 거절한 회 ⒟ `ok` 는 참인데 `deposit` 칸이 없는 회 가 전부
 *    같은 `-` 였다. ★바로 아래 표 셋은 그 넷을 이미 다른 글자로 적는다★
 *    (`bridgeTableState.bridgeTableView`) — 이 칸만 그 한 벌 밖에 있었다.
 *
 * ★사유 문장은 ⟪형제 한 벌의 꼴⟫ 을 그대로 쓴다 — 새 말투 0개★ 「… 0원이라는 뜻이
 * 아닙니다.」 꼬리는 표 셋이 쓰는 「… 0건이라는 뜻이 아닙니다.」 와 같은 자리다
 * (세는 단위만 다르다). 브릿지 이름도 `BRIDGE_NAME` 그 한 벌이다.
 *
 * ★⟪잰 0원⟫ 은 삼키지 않는다★ 브릿지가 `deposit: 0` 으로 ⟪답한⟫ 회는 ★참으로 0원★
 * 이다 — 종전 그대로 `0원` 을 빨강으로 적는다(이 파일이 가리는 것은 ⟪안 답한 회⟫ 다).
 *
 * ★주소·헤더·요청 0글자★ 이 파일에 `fetch` 가 0건이고 실자금 주문 경로를 0줄 건드리지
 * 않는다 — 하는 일은 ⟪이미 손에 쥔 응답을 읽어 글자를 고르는 것⟫ 하나다.
 */

import { BALANCE_UNKNOWN_TEXT, NEUTRAL_CLASS, UP_CLASS } from "./balanceSummaryView.ts";
import { BRIDGE_NAME, type BridgeLoad } from "./bridgeTableState.ts";

/** 이 칸이 세는 것의 이름 — 사유 문장에 쓴다. */
const SUBJECT = "예수금";

/** ⟪0원이 아니다⟫ 를 매번 말한다. 표 셋의 「0건이라는 뜻이 아닙니다.」 와 같은 자리다. */
const TAIL = "0원이라는 뜻이 아닙니다.";

/** 아직 응답을 기다리는 회. */
export const DEPOSIT_LOADING_NOTE =
  `${BRIDGE_NAME}의 응답을 기다리고 있습니다. ${TAIL}`;

/** 브릿지에 닿지 못한 회(안 떠 있거나 타임아웃). */
export const DEPOSIT_OFFLINE_NOTE =
  `${BRIDGE_NAME}에 연결되지 않았습니다 — 브릿지를 실행한 뒤 다시 열어 주세요. ${TAIL}`;

/** 브릿지가 거절했는데 사유를 적어 보내지 않은 회. ★사유를 지어내지 않는다★ */
export const DEPOSIT_REFUSED_NOTE =
  `${BRIDGE_NAME}가 ${SUBJECT}을 내주지 않았습니다. ${TAIL}`;

/** `ok` 는 참인데 `deposit` 칸이 없거나 수가 아닌 회. */
export const DEPOSIT_NO_FIELD_NOTE =
  `${BRIDGE_NAME}가 답했지만 응답에 ${SUBJECT} 칸이 없습니다 — 아직 조회되지 않았을 수 있습니다. ${TAIL}`;

/** 브릿지가 거절하며 적어 보낸 사유가 있는 회의 글자. */
export function depositRefusedNote(reason: string): string {
  return `브릿지가 답한 사유: ${reason}. ${TAIL}`;
}

export interface DepositTileView {
  /** 수를 적어도 되는가. 거짓이면 `text` 는 `BALANCE_UNKNOWN_TEXT` 다. */
  known: boolean;
  text: string;
  /** 모르는 회는 ⟪중립색⟫ 이다 — 상승 빨강으로 떨어지지 않는다. */
  cls: string;
  /** 모르는 회에만 사유를 쥔다 — 아는 회는 `''`. */
  note: string;
}

function unknown(note: string): DepositTileView {
  return { known: false, text: BALANCE_UNKNOWN_TEXT, cls: NEUTRAL_CLASS, note };
}

/**
 * ⟪예수금⟫ 타일 한 칸이 그릴 것.
 *
 * @param load 같은 응답(`/balance`)을 읽은 표 상태. ⟪왜 못 받았는지⟫ 가 여기 있다.
 * @param deposit 그 응답의 `deposit` 칸. 수가 아니면 ⟪못 받았다⟫ 로 읽는다.
 */
export function depositTileView(
  load: BridgeLoad<unknown>,
  deposit: number | null | undefined,
): DepositTileView {
  if (load.kind === "loading") return unknown(DEPOSIT_LOADING_NOTE);
  if (load.kind === "offline") return unknown(DEPOSIT_OFFLINE_NOTE);
  if (load.kind === "refused") {
    const reason = typeof load.reason === "string" ? load.reason.trim() : "";
    return unknown(reason ? depositRefusedNote(reason) : DEPOSIT_REFUSED_NOTE);
  }
  // `unreadable` 은 ⟪답은 왔는데 그 칸을 못 읽었다⟫ 다 — `deposit` 칸이 없는 회와
  // 고객에게는 같은 사실이므로 같은 글자를 쓴다(새 문장 0줄).
  if (load.kind === "unreadable") return unknown(DEPOSIT_NO_FIELD_NOTE);
  if (typeof deposit !== "number" || !Number.isFinite(deposit)) {
    return unknown(DEPOSIT_NO_FIELD_NOTE);
  }
  return {
    known: true,
    text: `${deposit.toLocaleString("ko-KR")}원`,
    cls: UP_CLASS,
    note: "",
  };
}
