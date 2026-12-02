/**
 * stockCodeName.ts — 「종목코드」 칸에 6자리를 치면 ⟪종목명을 되찾는⟫ 한 벌.
 *
 * ★종전 결함★ 직전 조각(`ᵈʳᵛ-ˢᵘᵖˢʸᵐˢʳᶜʰ` · `6e23d6fe9`)이 「종목명」 칸을
 * ⟪이름으로 찾는 칸⟫ 으로 만들었는데, ★반대 방향은 0줄★ 이었다 — 고객이 아는 것이
 * ⟪6자리 코드⟫ 뿐이면(HTS·증권사 앱이 코드로 적는다) 코드를 치고 ★종목명은
 * 손으로 적거나 비워 둬야★ 했다. 비워 두면 서버가 그대로 받고
 * (`strategy_main_sub.py:379` `"hname": data.hname or ""`) 좌측 목록에
 * ⟪이름 없는 전략 카드⟫(`SubStrategy.tsx:510` `{item.hname}` 가 빈 줄)가 섰다.
 *
 * ★서버에 ⟪코드로 찾는 길⟫ 이 이미 있다★ `kr_stock_search.search`
 * (`app/services/kr_stock_search.py:220`)가 6자리 질의를 ⟪코드 정확일치⟫ 로
 * 받아 그 종목 한 줄을 돌려준다. ⇒ ★새 라우트 0개 · 백엔드 0파일★ 이고
 * 경로·응답 해석도 `lib/stockSearch` 한 벌 그대로다.
 *
 * ★이 한 벌이 지키는 것★
 *  · ⟪채울지⟫ 와 ⟪적을 글자⟫ 를 같은 함수에서 낸다. 갈라지면 화면이 거짓을 말한다.
 *  · ★고객이 적은 이름을 덮지 않는다★ 비어 있을 때만 채운다 — 어긋나면
 *    ⟪상장 종목명⟫ 을 적어 주고 고칠지는 고객이 누른다.
 *  · 이름을 지어내지 않는다. 상장목록을 못 받은 회·코드를 못 찾은 회에는
 *    ★사유만★ 적고 칸은 0글자 그대로 둔다(§178).
 */
import { SEARCH_UNREACHED_NOTE, type StockSearchServer } from "./stockSearch.ts";

const CODE_RE = /^\d{6}$/;

/** 서버가 ⟪코드를 모른다⟫ 고만 답한 회에 쓰는 글자. */
export const CODE_UNKNOWN_NOTE = "해당 종목코드를 상장목록에서 찾지 못했습니다.";

export function isStockCode(v: string): boolean {
  return CODE_RE.test((v || "").trim());
}

export interface StockCodeNameView {
  /** 「종목명」 칸에 채울 글자. `""` = ★채우지 않는다★. */
  fill: string;
  /** 코드 칸 아래 한 줄. `""` = 0픽셀. */
  note: string;
  /** 고객이 적은 이름과 상장 종목명이 다른 회에만 글자가 있다(채우기 버튼용). */
  listedName: string;
}

const EMPTY: StockCodeNameView = { fill: "", note: "", listedName: "" };

const trim = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

/**
 * 판정과 글자를 ★한자리에서★ 낸다.
 *
 * · 코드가 6자리가 아니면 아무 일도 없다(0픽셀 · 서버에 0회 묻는다).
 * · 아직 묻고 있는 회(`loading`·`idle`)에는 ★아무 말도 안 한다★ — 타이핑 중에
 *   경고를 띄우지 않는다.
 * · 상장목록을 못 받은 회 — 사유를 적고 ★채우지 않는다★(이름을 지어내지 않는다).
 * · 코드를 못 찾은 회 — 사유를 적고 채우지 않는다.
 * · 찾은 회 — 이름 칸이 비어 있으면 ★그 이름을 채운다★. 이미 적혀 있으면
 *   같으면 아무 말도 안 하고, 다르면 ⟪상장 종목명⟫ 을 적어 준다(덮지 않는다).
 */
export function stockCodeNameView(input: {
  code: string;
  name: string;
  server: StockSearchServer;
}): StockCodeNameView {
  const code = trim(input.code);
  if (!CODE_RE.test(code)) return EMPTY;

  const server = input.server;
  if (!server || server.kind === "idle" || server.kind === "loading") return EMPTY;

  if (server.kind === "fail" || server.available !== true) {
    return { fill: "", note: trim(server.reason) || SEARCH_UNREACHED_NOTE, listedName: "" };
  }

  const hit = (server.items || []).find((r) => r.code === code);
  if (!hit || !hit.name) {
    return { fill: "", note: trim(server.reason) || CODE_UNKNOWN_NOTE, listedName: "" };
  }

  const typed = trim(input.name);
  if (!typed) return { fill: hit.name, note: "", listedName: "" };
  if (typed === hit.name) return EMPTY;
  return {
    fill: "",
    note: `종목코드 ${code} 의 상장 종목명은 「${hit.name}」 입니다.`,
    listedName: hit.name,
  };
}
