/**
 * brokerSetupTestOutcome.ts — 가입 2/3 단계 「증권사 API 연결」의 [연결 테스트] 가
 * ★잰 적 없는 성공⟫·⟪누구의 것도 아닌 잔고⟫ 를 적지 않는다는 계약(§178).
 *
 * ★왜 있는가(2026-10-17 에 소스로 셌다 · 추측 0건)★
 *  ⑴ ★REST 갈래는 ⟪시늉⟫ 이었다 — 네트워크 호출이 0건이다★
 *    `BrokerSetup.tsx` 의 그 블록이 하던 일은 `setTimeout(1500)` 하나였고, 그 뒤에
 *    「✅ 연결 성공! 잔고: 12,450,000원」 을 적었다. 고객이 적어 넣은 `appKey`·
 *    `appSecret` 은 ★그 블록의 어느 줄에도 실리지 않았다★(빈 칸 검사 말고는 0곳).
 *  ⑵ ★그 「12,450,000원」 은 ⟪누구의 잔고도 아니다⟫★ 글자로 박힌 수다 — 어떤
 *    응답도 그 수를 주지 않는다. 모의투자 갈래의 「가상 잔고: 100,000,000원」 도 같다.
 *  ⑶ ★닿는 고객이 ⟪전부⟫ 다★ `App.tsx` 가 그 화면을 「2/3 단계」 로 띄운다 —
 *    로그인 뒤 ★반드시 지나는 자리★ 고, 여섯 증권사(한국투자·NH·삼성·미래에셋·
 *    토스·DB금융투자)가 그 갈래다.
 *  ⑷ ★그래서 고객이 겪던 일★ ⟪틀린 키⟫ 를 넣어도 「✅ 연결 성공」 이라 들리고,
 *    ⟪제 것이 아닌 잔고⟫ 를 보고 연결됐다고 믿고, 다음 화면에서 ⟪왜 내 계좌가
 *    안 보이는가⟫ 를 겪었다 — ★원인을 알 단서가 0개였다★.
 *
 * ★어휘를 새로 짓지 않았다★ 글자는 PC 가 이미 쓰는 한 벌
 * (`alpha-desktop/src/lib/brokerTestOutcome.ts`)과 같은 꼴이고, 갈래별 사유 글자는
 * 이 앱의 `brokerCredentials.ts` 와 같은 규칙이다 — 401·403 → 다시 로그인 ·
 * 404 → 서버 버전 · 5xx → HTTP 수 · `null` → 네트워크.
 *
 * ★무엇을 봤는지는 ⟪서버만⟫ 안다★ 백엔드 `POST /api/broker/test` 는 `verified` 로
 * 그것을 말한다(`broker_auth.py` 의 `VERIFIED_ACCOUNT`·`VERIFIED_FORMAT`·
 * `VERIFIED_NONE`) — 이 한 벌은 ★그 값만 본다★. 문장 내용으로 가르지 않는다
 * (서버 문구가 바뀌면 조용히 틀린다).
 *
 * ★길을 막는 조각이 ⟪아니다⟫★ 이 화면은 가입 필수 단계다 — 서버에 닿지 못한 회에
 * 「시작하기」 를 잠그면 백엔드가 깨어나는 동안 고객이 ★가입을 못 끝낸다★. 그래서
 * ⟪확인하지 못했다⟫ 는 회에는 ★정직하게 그렇게 적고 길은 그대로 연다★(PC 가 세운
 * 같은 판정 — `brokerTestOutcome.ts` 의 「열리는 조건은 안 건드린다」).
 * ★막는 회는 하나뿐이다★ — ⟪서버가 「안 된다」 고 말한 회⟫.
 *
 * ★이 한 벌이 ⟪하지 않는 일⟫★ 여기에 `fetch`·주문 전송·크리덴셜 저장이 ★0건★ 이다.
 * 판정과 글자만 낸다. ★고객의 AppKey·AppSecret 은 이 파일의 어느 글자에도 실리지
 * 않는다★ — 싣는 것은 HTTP 상태 수와 서버가 한 말뿐이다(보안 원칙).
 */

/** 서버가 ⟪무엇을 확인했는지⟫. 이 세 글자 밖은 ⟪모른다⟫ 로 다룬다. */
export type BrokerSetupVerified = "account" | "format" | "none";

/** 결과 상자의 색. `warn` 은 초록(성공)도 빨강(실패)도 ★아니다★. */
export type BrokerSetupTone = "ok" | "warn" | "fail";

/** 서버에 물어본 결과 한 벌. `status` 가 `null` 이면 ★응답 자체를 못 받았다★. */
export interface BrokerSetupTestReply {
  status: number | null;
  /** 2xx 본문. 못 받았거나 JSON 이 아니면 `null`. */
  body: unknown;
}

export interface BrokerSetupTestOutcome {
  tone: BrokerSetupTone;
  /** 「시작하기」 가 열리는가 — ★`warn` 도 열린다★(막는 조각이 아니다). */
  canProceed: boolean;
  text: string;
}

/** 서버가 ⟪안 된다⟫ 고 말했는데 사유를 안 실은 회. */
export const BROKER_TEST_FAIL_NO_REASON =
  "연결 실패 — 서버가 사유를 알려주지 않았습니다. 입력한 칸을 다시 확인해주세요.";

/** 2xx 를 받았는데 ⟪결과 칸⟫ 이 없던 회 — ⟪성공⟫ 이라 적지 않는다(§178). */
export const BROKER_TEST_BAD_SHAPE =
  "서버가 확인 결과를 알려주지 않아 실계좌는 확인하지 못했습니다 — 키가 틀렸다는 뜻은 " +
  "아닙니다. 계좌를 만든 뒤 메인 화면에서 확인해주세요.";

/** 서버가 ⟪실계좌를 봤다⟫ 고 말한 ★유일한★ 회. */
export const BROKER_TEST_ACCOUNT_OK = "✅ 연결 성공! 실계좌가 확인되었습니다.";

/** 서버가 ⟪형식까지만⟫ 봤다고 말한 회 — 「성공」 이라는 말을 쓰지 않는다. */
export const BROKER_TEST_FORMAT_ONLY =
  "입력 «형식»까지만 확인했습니다 — 실계좌는 아직 확인되지 않았습니다. " +
  "계좌를 만든 뒤 메인 화면에서 확인해주세요.";

/** 모의투자 — ★확인할 실계좌가 없다★. 그래서 잔고를 말하지 않는다(§178). */
export const BROKER_TEST_MOCK =
  "🎮 모의투자 모드로 시작합니다 — 가상 자금으로만 거래하고 실계좌에는 주문이 나가지 않습니다.";

/**
 * ★확인하지 못한 회의 사유★ — ⟪키가 틀렸다⟫ 고 말하지 않는다.
 * 서버에 닿지 못했거나 서버가 답을 내주지 못한 것은 ★고객의 키 이야기가 아니다★.
 */
export function brokerSetupTestUnverifiedText(status: number | null): string {
  if (status === null) {
    return "서버에 닿지 못해 실계좌를 확인하지 못했습니다 — 네트워크를 확인해주세요. " +
      "키가 틀렸다는 뜻은 아닙니다.";
  }
  if (status === 401 || status === 403) {
    return "로그인이 만료되어 실계좌를 확인하지 못했습니다 — 다시 로그인한 뒤 확인해주세요. " +
      "키가 틀렸다는 뜻은 아닙니다.";
  }
  if (status === 404) {
    return "서버에 연결 확인 경로가 없습니다(404) — 서버 버전을 확인해주세요. " +
      "키가 틀렸다는 뜻은 아닙니다.";
  }
  return `서버가 확인을 끝내지 못했습니다(HTTP ${status}) — 잠시 후 다시 시도해주세요. ` +
    "키가 틀렸다는 뜻은 아닙니다.";
}

/** 본문에서 `verified` 를 읽는다. ★세 글자 밖은 `null`(모른다)★ 이다. */
export function readBrokerSetupVerified(body: unknown): BrokerSetupVerified | null {
  if (body === null || typeof body !== "object") return null;
  const v = (body as { verified?: unknown }).verified;
  if (v === "account" || v === "format" || v === "none") return v;
  return null;
}

/** 본문에서 `ok` 를 읽는다. ★`boolean` 이 아니면 `null`(모른다)★ 이다. */
export function readBrokerSetupOk(body: unknown): boolean | null {
  if (body === null || typeof body !== "object") return null;
  const v = (body as { ok?: unknown }).ok;
  return typeof v === "boolean" ? v : null;
}

/** 본문에서 서버가 한 말을 읽는다. 없으면 빈 글자다. */
export function readBrokerSetupMessage(body: unknown): string {
  if (body === null || typeof body !== "object") return "";
  const v = (body as { message?: unknown }).message;
  return typeof v === "string" ? v.trim() : "";
}

/**
 * 결과 상자에 적을 한 줄과 ⟪길이 열리는가⟫.
 *
 * ★잔고를 말하는 갈래가 0개다★ — 이 한 벌의 어느 글자에도 금액이 없다.
 */
export function brokerSetupTestOutcome(reply: BrokerSetupTestReply): BrokerSetupTestOutcome {
  const { status, body } = reply;

  // 응답을 못 받았거나 2xx 가 아닌 회 — ★아무것도 확인하지 못했다★.
  //   ⟪키가 틀렸다⟫ 고 적지 않고, 길도 막지 않는다(가입 필수 단계다).
  if (status === null || status < 200 || status >= 300) {
    return { tone: "warn", canProceed: true, text: brokerSetupTestUnverifiedText(status) };
  }

  const ok = readBrokerSetupOk(body);

  // 2xx 인데 결과 칸이 없다 — ⟪성공⟫ 이라 적지 않는다(§178).
  if (ok === null) {
    return { tone: "warn", canProceed: true, text: BROKER_TEST_BAD_SHAPE };
  }

  // ★서버가 「안 된다」 고 말한 회 — 여기만 길을 막는다★
  //   사유는 ★서버가 한 말을 그대로 싣는다★ — 지어낸 안내로 덮지 않는다.
  //   (「입력값을 확인해주세요」 는 이 갈래에서 틀린 지시가 될 수 있다.)
  if (ok === false) {
    const said = readBrokerSetupMessage(body);
    return {
      tone: "fail",
      canProceed: false,
      text: said ? `연결 실패 — ${said}` : BROKER_TEST_FAIL_NO_REASON,
    };
  }

  // ★서버가 ⟪실계좌를 봤다⟫ 고 말한 경우에만 그렇게 적는다(§178)★
  if (readBrokerSetupVerified(body) === "account") {
    return { tone: "ok", canProceed: true, text: BROKER_TEST_ACCOUNT_OK };
  }

  // 형식만 봤거나(`format`), 무엇을 봤는지 서버가 말하지 않은 회.
  //   둘 다 실계좌에는 닿지 않았다 — 서버가 덧붙인 말이 있으면 같이 싣는다.
  const said = readBrokerSetupMessage(body);
  return {
    tone: "warn",
    canProceed: true,
    text: said ? `${BROKER_TEST_FORMAT_ONLY} (서버: ${said})` : BROKER_TEST_FORMAT_ONLY,
  };
}
