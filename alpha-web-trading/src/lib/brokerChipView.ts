/**
 * brokerChipView.ts — 상단 툴바의 ★증권사 점등 칩★ 이 ⟪못 잰 회⟫ 에 ★직전 값을 그대로
 * 들고 서 있지 않는다⟫ 는 계약(§178).
 *
 * ★종전 결함 셋(2026-10-15 에 소스로 셌다 · 추측 0건)★
 *  ⑴ ★못 잰 회를 ⟪직전 값⟫ 으로 메웠다★ `TopToolbar.tsx` 의 `checkBrokerSession` 은
 *    `if (res.ok)` 안에서만 상태를 썼고 `catch {}` 가 비어 있었다 ⇒ 브릿지가 붙어
 *    있다가 ★꺼지면 아무도 상태를 내리지 않아★ 칩이 「✅ 연결됨」 으로 ⟪영원히⟫
 *    남았다. 같은 화면 하단 상태바는 그 회에 「브리지 끊김」 이라고 적는다 ⇒
 *    ★한 화면이 서로 반대를 말했다★.
 *  ⑵ ★판정이 이 앱의 한 벌과 달랐다★ 칩은 `data.connected` 만 읽었다. 이 앱의 규칙은
 *    `ok && connected`(`bridgeLinkView`·`bridgeGateView`·`bridgeApi.checkBridge`)다 —
 *    갈라 두면 바로 앞 조각(`16b6f6ded`)이 막에서 걷어 낸 ⟪또는⟫ 거짓이 칩에 남는다.
 *  ⑶ ★없는 칸을 읽었다★ 칩 글자는 `data.broker_code` 로 지었는데 브릿지 `/health`
 *    본문에 그 칸이 ★0건★ 이다(`bridge_server.py` 전체에서 `broker_code` 0회) ⇒
 *    늘 `undefined` 로 떨어져, 붙어 있어도 칩이 ⟪어느 증권사인지⟫ 를 말한 적이 없다.
 *    이 브릿지는 ★키움 OCX 한 곳★ 이므로(`kiwoom.get_quote`…) 붙은 회엔 「키움」 이다.
 *
 * ★판정·사유 글자는 짓지 않고 상태바 한 벌(`bridgeLinkView`)을 그대로 쓴다★ —
 * 두 자리가 갈라지면 한쪽이 또 거짓을 말한다.
 */
import { bridgeLinkView, type BridgeLinkKind } from "./statusBarView.ts";

export interface BrokerChipView {
  /** 붙었는가. ⟪`ok && connected`⟫ 인 회에만 참이다. */
  connected: boolean;
  kind: BridgeLinkKind;
  icon: string;
  label: string;
  /** 왜 이 꼴인지. 하단 상태바와 ★같은 문장★ 이다. */
  title: string;
}

/** 붙지 않은 회의 칩 글자 — 「연결됨」 과 헷갈리지 않게 ⟪할 일⟫ 을 적는다. */
export const CHIP_OFF_LABEL = "증권사";
export const CHIP_OFF_ICON = "🔐";

/** 이 브릿지가 무는 증권사. `/health` 는 이 이름을 보내지 않는다 — 여기서 안다. */
export const BRIDGE_BROKER_LABEL = "키움";
export const CHIP_ON_ICON = "✅";

/**
 * 증권사 점등 칩 한 벌.
 *
 * @param reached `/health` 응답을 받아 본문을 읽었는가(닿지 못하면 거짓)
 * @param body    `/health` 본문. ★브릿지는 실패도 HTTP 200 으로 답한다★
 */
export function brokerChipView(reached: boolean, body: unknown): BrokerChipView {
  const link = bridgeLinkView(reached, body);
  if (link.kind === "connected") {
    return {
      connected: true,
      kind: link.kind,
      icon: CHIP_ON_ICON,
      label: BRIDGE_BROKER_LABEL,
      title: link.title,
    };
  }
  return {
    connected: false,
    kind: link.kind,
    icon: CHIP_OFF_ICON,
    label: CHIP_OFF_LABEL,
    title: link.title,
  };
}
