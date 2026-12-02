/**
 * bridgeGateView.ts — 트레이딩 화면을 통째로 덮는 ★전면 안내막★ 이 ⟪무엇이 아직인지⟫ 를
 * 사실대로 적는다는 계약(§178).
 *
 * ★고친 것 둘★
 *  ⑴ ★판정이 ⟪또는⟫ 이었다★ `App.tsx` 가 `Boolean(d.ok || d.connected)` 로 읽어서,
 *    브릿지 프로세스만 떠 있으면(`ok:true` · `connected:false`) ★안내막이 걷혔다★ —
 *    키움 OpenAPI 로그인 전이라 시세·호가·잔고·주문 조회는 전부 `not connected` 인데
 *    고객은 ⟪연결됐다⟫ 고 읽고, `—` 로 가득한 화면 앞에 ⟪무엇을 더 해야 하는지 모른 채⟫
 *    남았다. 판정은 이 앱의 한 벌(`bridgeLinkView` = `ok && connected`)로 통일한다.
 *  ⑵ ★안내막이 ⟪브릿지와 무관한 화면⟫ 까지 잠갔다★ 그 막은 `position:absolute` +
 *    `zIndex:9999` 인데 위치지정 조상이 0개라 ⟪뷰포트 전체⟫ 를 덮는다 — 상단 툴바 ·
 *    「🔵 서브전략」 탭 버튼 · 하단 상태바까지 가린다. 그 아래에는 브릿지가 아니라
 *    ★백엔드★ 로 도는 자리가 있다(`StrategyPanel`·`InfoTabs`·`SubStrategy`·
 *    `MultiInstancePanel`) ⇒ 브릿지가 없는 회에 고객이 ⟪볼 수 있는 화면까지⟫ 못 봤다.
 *    그래서 막은 ★서 있되 닫을 수 있게★ 한다(걷어 버리지 않는다 — 걷으면 할 일을 모른다).
 */
import { bridgeLinkView, type BridgeLinkKind } from "./statusBarView.ts";

export interface BridgeGateView {
  /** 막을 세울 회인가. ⟪연결됨⟫ 에서만 거짓이다. */
  show: boolean;
  kind: BridgeLinkKind;
  heading: string;
  detail: string;
  /**
   * 실행 명령 한 줄. ★브릿지가 아직 안 떠 있는 회에만★ 쥔다 —
   * 떠 있는데 또 「실행해 주세요」 라고 적으면 그것이 거짓이다.
   */
  command: string;
  /** 막을 닫고 백엔드로 도는 화면을 볼 수 있다는 글자. 닫아도 ⟪상태바⟫ 가 계속 사실을 적는다. */
  dismissLabel: string;
  /** 닫은 뒤에도 무엇이 비어 있는지. */
  dismissNote: string;
}

/** 막을 닫는 버튼의 글자 — 화면이 제가 짓지 않는다. */
export const GATE_DISMISS_LABEL = "안내 닫고 화면 보기";
export const GATE_DISMISS_NOTE =
  "닫아도 시세·호가·잔고 칸은 브릿지가 연결될 때까지 비어 있습니다.";

/**
 * 전면 안내막 한 벌.
 *
 * @param reached `/health` 응답을 받아 본문을 읽었는가
 * @param body    `/health` 본문. ★브릿지는 실패도 HTTP 200 으로 답한다★
 */
export function bridgeGateView(reached: boolean, body: unknown): BridgeGateView {
  const link = bridgeLinkView(reached, body);
  if (link.kind === "connected") {
    return {
      show: false,
      kind: link.kind,
      heading: "",
      detail: "",
      command: "",
      dismissLabel: "",
      dismissNote: "",
    };
  }
  if (link.kind === "idle") {
    // 브릿지는 떠 있다 — 남은 것은 ⟪키움 OpenAPI 로그인⟫ 이고, 그것은 브릿지 창에서 한다
    // (브릿지 HTTP 갈래에 로그인 라우트가 ★0개★ 다 — 이 화면에서 띄울 수 없다).
    return {
      show: true,
      kind: link.kind,
      heading: "브릿지 로그인 대기 중",
      detail: "브릿지는 실행 중입니다 — 브릿지 창에서 키움 OpenAPI 로그인을 완료해 주세요",
      command: "",
      dismissLabel: GATE_DISMISS_LABEL,
      dismissNote: GATE_DISMISS_NOTE,
    };
  }
  return {
    show: true,
    kind: link.kind,
    heading: "브릿지 연결 대기 중",
    detail: "키움 OpenAPI 브릿지를 실행해 주세요",
    command: "bridge_server.py --ws",
    dismissLabel: GATE_DISMISS_LABEL,
    dismissNote: GATE_DISMISS_NOTE,
  };
}
