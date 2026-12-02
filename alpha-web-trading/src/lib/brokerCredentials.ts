/**
 * brokerCredentials.ts — ⟪증권사 자동로그인⟫ 창(`BrokerLoginModal`)이 ★저장을
 * 못 한 회⟫·⟪목록을 못 받은 회⟫ 를 ⟪아무 일도 없었다⟫ 로 감추지 않는다는 계약(§178).
 *
 * ★왜 있는가(2026-10-16 에 소스로 셌다 · 추측 0건)★
 *  ⑴ ★그 창은 토큰을 한 번도 싣지 않았다★ 세 길(`POST`·`GET`·`DELETE /api/broker/
 *    credentials`)을 ⟪맨 `fetch`⟫ 로 두드렸다 — 이 앱의 인증은 `authFetch` 가
 *    `Authorization: Bearer …` 를 붙이는 것이고, 맨 `fetch` 에는 그 머리가 0건이다.
 *    ⇒ 백엔드 세 라우트는 전부 `get_current_user` 를 끼고 있어(`broker_auth.py`)
 *    ★로그인한 고객이 눌러도 401★ 이었다.
 *  ⑵ ★그 401 이 ⟪한 글자도⟫ 화면에 서지 않았다★ `handleSave` 는 `data.status === 'ok'`
 *    일 때만 글자를 적었다 — 아니면 `message` 가 빈 글자 그대로라, 고객은 HTS 아이디·
 *    비밀번호·공인인증서 비밀번호를 적어 넣고 [자격증명 저장] 을 눌러도 ★화면이
 *    0픽셀 바뀌는★ 것을 봤다(저장 중… 이 사라지는 것이 전부다).
 *  ⑶ ★목록은 ⟪0건⟫ 과 ⟪못 받았다⟫ 가 같은 모양이었다★ 「저장된 계정」 영역이
 *    `credentials.length > 0` 하나로 갈려, 조회가 실패한 회에는 ★영역이 통째로
 *    사라졌다★ — 고객에게는 ⟪등록한 적 없다⟫ 와 구별이 안 됐다.
 *  ⑷ ★[삭제] 도 같았다★ `catch { console.error }` 라 실패가 ⟪지워진 것처럼⟫ 보였다.
 *
 * ★어휘를 새로 짓지 않았다★ 갈래별 사유 글자는 이 앱이 이미 쓰는 두 벌
 * (`settingsBridge.settingsLoadFailText` · `subStrategyList.subStrategyListFailText`)
 * 과 같은 꼴이다 — 401·403 → 다시 로그인 · 404 → 서버 버전 · 5xx → HTTP 수 ·
 * `null` → 네트워크.
 *
 * ★이 한 벌이 ⟪하지 않는 일⟫★ 여기에 `fetch`·주문 전송·크리덴셜 저장이 ★0건★ 이다.
 * 판정과 글자만 낸다. ★고객이 적어 넣은 값(아이디·비밀번호·인증서 비밀번호)은 이
 * 파일의 어느 글자에도 실리지 않는다★ — 싣는 것은 HTTP 상태 수뿐이다(보안 원칙).
 */

/** 조회·전송이 지금 어느 회인가. `status` 가 `null` 이면 응답 자체를 못 받았다. */
export type BrokerCredLoad =
  /** 아직 받아 오는 중(창을 연 직후). */
  | { kind: "loading" }
  /** 받아 왔다 — `rows` 는 서버가 준 저장된 계정 수다. */
  | { kind: "ok"; rows: number }
  /** 못 받아 왔다. */
  | { kind: "failed"; status: number | null }
  /** 받았는데 ⟪목록 칸⟫ 이 없었다 — 0건과 ★다르다★(§178). */
  | { kind: "badShape" };

/** 받아 오는 중. */
export const BROKER_CRED_NOTE_LOADING = "저장된 계정을 불러오는 중…";
/** 정말 0건인 회 — ⟪아직 등록한 적이 없다⟫ 는 고장이 아니다. */
export const BROKER_CRED_NOTE_EMPTY = "저장된 계정이 없습니다 — 위에서 증권사를 골라 등록해주세요.";
/** 받았는데 목록 칸이 없던 회 — ⟪0건⟫ 이라 단정하지 않는다. */
export const BROKER_CRED_NOTE_BAD_SHAPE =
  "서버 응답에서 저장된 계정 목록을 찾지 못했습니다 — 잠시 후 다시 시도해주세요.";

/** ⟪증권사 목록⟫(`GET /api/broker/list`)을 못 받은 회 — 고를 칸이 비어 있는 사유다. */
export function brokerListFailText(status: number | null): string {
  if (status === null) return "서버에 닿지 못해 증권사 목록을 불러오지 못했습니다 — 네트워크를 확인해주세요.";
  if (status === 401 || status === 403) return "로그인이 만료되어 증권사 목록을 불러오지 못했습니다 — 다시 로그인해주세요.";
  if (status === 404) return "서버에 증권사 목록 경로가 없습니다(404) — 서버 버전을 확인해주세요.";
  return `서버가 증권사 목록을 내주지 못했습니다(HTTP ${status}) — 잠시 후 다시 시도해주세요.`;
}

/** ⟪저장된 계정⟫ 목록을 못 받은 회. */
export function brokerCredListFailText(status: number | null): string {
  if (status === null) return "서버에 닿지 못해 저장된 계정을 불러오지 못했습니다 — 네트워크를 확인해주세요.";
  if (status === 401 || status === 403) return "로그인이 만료되어 저장된 계정을 불러오지 못했습니다 — 다시 로그인해주세요.";
  if (status === 404) return "서버에 저장된 계정 경로가 없습니다(404) — 서버 버전을 확인해주세요.";
  return `서버가 저장된 계정을 내주지 못했습니다(HTTP ${status}) — 잠시 후 다시 시도해주세요.`;
}

/**
 * ★저장이 안 된 회★ — ⟪저장됐는지 모른다⟫ 고 하지 않는다. 이 길은 서버가
 * 2xx 로 답하고 `status: "ok"` 를 실을 때만 저장된 것이라(`broker_auth.save_credentials`
 * 는 `db.commit()` 뒤에 그 칸을 싣는다), 그 밖은 ⟪저장되지 않았다⟫ 가 맞다.
 */
export function brokerCredSaveFailText(status: number | null): string {
  if (status === null) return "서버에 닿지 못해 저장하지 못했습니다 — 네트워크를 확인하고 다시 눌러주세요.";
  if (status === 401 || status === 403) return "로그인이 만료되어 저장하지 못했습니다 — 다시 로그인한 뒤 저장해주세요.";
  if (status === 404) return "서버에 자격증명 저장 경로가 없습니다(404) — 서버 버전을 확인해주세요.";
  if (status === 422) return "서버가 입력값을 받지 못했습니다(422) — 증권사·아이디·비밀번호를 다시 확인해주세요.";
  return `서버가 저장을 끝내지 못했습니다(HTTP ${status}) — 잠시 후 다시 시도해주세요.`;
}

/** 2xx 를 받았는데 `status: "ok"` 가 없던 회 — ⟪저장됐다⟫ 고 적지 않는다(§178). */
export const BROKER_CRED_SAVE_BAD_SHAPE =
  "서버가 저장 결과를 알려주지 않았습니다 — 아래 「저장된 계정」 목록에서 등록됐는지 확인해주세요.";

/** ★삭제가 안 된 회★ — 목록에서 사라진 것처럼 보이게 두지 않는다. */
export function brokerCredDeleteFailText(status: number | null): string {
  if (status === null) return "서버에 닿지 못해 삭제하지 못했습니다 — 네트워크를 확인하고 다시 눌러주세요.";
  if (status === 401 || status === 403) return "로그인이 만료되어 삭제하지 못했습니다 — 다시 로그인한 뒤 삭제해주세요.";
  if (status === 404) return "이미 삭제된 계정입니다 — 목록을 새로 불러왔습니다.";
  return `서버가 삭제를 끝내지 못했습니다(HTTP ${status}) — 잠시 후 다시 시도해주세요.`;
}

export interface BrokerCredListView {
  /** `"rows"` 면 줄을 그린다. `"note"` 면 ★사유 한 줄★ 만 적는다. */
  kind: "rows" | "note";
  /** `kind === "rows"` 면 빈 글자다. */
  note: string;
  /** 사유가 ⟪고장⟫ 인가 — 색을 고르는 몫이다(⟪0건⟫·⟪받는 중⟫ 은 고장이 아니다). */
  failed: boolean;
}

/**
 * 「저장된 계정」 영역이 그릴 것. ★⟪받는 중⟫·⟪못 받았다⟫·⟪0건⟫ 이 서로 다른 글자다★
 * ⇒ 어느 회에도 영역이 ⟪통째로 사라지지⟫ 않는다(종전엔 셋 다 0픽셀이었다).
 */
export function brokerCredListView(load: BrokerCredLoad): BrokerCredListView {
  if (load.kind === "loading") return { kind: "note", note: BROKER_CRED_NOTE_LOADING, failed: false };
  if (load.kind === "failed")
    return { kind: "note", note: brokerCredListFailText(load.status), failed: true };
  if (load.kind === "badShape")
    return { kind: "note", note: BROKER_CRED_NOTE_BAD_SHAPE, failed: true };
  if (load.rows <= 0) return { kind: "note", note: BROKER_CRED_NOTE_EMPTY, failed: false };
  return { kind: "rows", note: "", failed: false };
}

/**
 * ── 가입 2/3 단계(`BrokerSetup`) 몫 ─────────────────────────────────────────
 *
 * `brokerSetupSaveOutcome` — 그 화면이 고객의 AppKey·AppSecret 을
 * ★서버에 실제로 저장했는지⟫ 로만 문구를 가른다는 계약(순수 · §178).
 *
 * ★왜 같은 파일인가★ 위 한 벌과 ⟪같은 세 라우트⟫(`POST`·`GET`·`DELETE
 * /api/broker/credentials`)를 말하고, 실패 사유 글자를 ★그대로 부른다★ —
 * 갈라 두면 두 화면이 같은 401 을 다른 말로 적게 된다.
 *
 * ★왜 있는가(2026-10-17 에 소스로 셌다 · 추측 0건 · 눈으로 본 적 0회)★
 *  ⑴ ★그 화면은 고객의 키를 ⟪버렸다⟫★ [시작하기] 가 부르는 `onConnect` 이 하는 일은
 *    `localStorage.setItem("alpha_broker", brokerId)` ★하나⟫ 다(`App.tsx:99`〜`:103`)
 *    — 고객이 적어 넣은 AppKey·AppSecret·계좌번호는 ★어디에도 담기지 않았다★.
 *    ⇒ 다음에 접속하면 ⟪키를 또 넣어야 했다⟫.
 *  ⑵ ★담을 칸은 처음부터 있었다★ `BrokerCredential.encrypted_app_key`·
 *    `encrypted_app_secret`·`trading_mode`(`models/broker_credential.py:30`) 다.
 *    그런데 쓰는 길이 ★0개★ 였다(`grep encrypted_app_key alpha-backend/app` →
 *    모델 선언·`example_usage.py`·`go_live_service` 의 ⟪읽는⟫ 줄뿐).
 *  ⑶ ★그 0개가 고객을 막고 있었다★ `go_live_service:143` 은 그 두 칸과 `account_no`
 *    가 ⟪다 차 있는 것⟫ 을 실전 전환 준비의 조건으로 읽는다 — 쓰는 길이 없는 동안
 *    어느 고객도 그 조건을 채울 수 없었다.
 *
 * ★어휘를 새로 짓지 않았다★ 실패 사유 글자는 이 앱이 이미 쓰는 한 벌
 * (`brokerCredentials.brokerCredSaveFailText` · `BROKER_CRED_SAVE_BAD_SHAPE`)을
 * ★그대로★ 부른다 — 401·403 → 다시 로그인 · 404 → 서버 버전 · 5xx → HTTP 수 ·
 * `null` → 네트워크.
 *
 * ★이 한 벌이 ⟪하지 않는 일⟫★ 여기에 `fetch`·저장·주문 전송이 ★0건★ 이다.
 * 판정과 글자만 낸다. ★고객이 적어 넣은 키는 이 파일의 어느 글자에도 실리지 않는다★
 * — 싣는 것은 HTTP 상태 수와 서버가 한 말뿐이다(`brokerCredentials` 와 같은 규율).
 */


/** 저장이 끝난 회 — ⟪암호화⟫ 는 서버가 실제로 하는 일이다(`BrokerCredential.encrypt`). */
export const BROKER_SETUP_SAVE_OK =
  '✅ API 키를 내 계정에 저장했습니다 — 다음 접속부터는 다시 넣지 않아도 됩니다.';

/**
 * 서버가 ⟪입력값을 못 받았다⟫ 고 답한 회(422).
 *
 * ★`brokerCredentials` 의 422 글자를 그대로 쓰지 않는 까닭★ 그 줄은 ⟪아이디·
 * 비밀번호⟫ 를 말한다(HTS 창의 몫이다). 이 화면이 보내는 것은 AppKey·AppSecret 이라
 * 그 글자를 쓰면 ★고객이 없는 칸을 찾게 된다★.
 */
export const BROKER_SETUP_SAVE_UNPROCESSABLE =
  '서버가 입력값을 받지 못했습니다(422) — AppKey·AppSecret 을 다시 확인해주세요.';

/** 저장이 안 된 회에 [시작하기] 를 ⟪한 번 더⟫ 누르면 하는 일. */
export const BROKER_SETUP_SAVE_SKIP_LABEL = '저장 없이 계속';

/**
 * 저장이 안 된 회에 덧붙는 한 줄. ★길을 막지 않는다★ 가입 필수 단계라, 서버가
 * 깨어나지 못한 회에 가입을 못 끝내게 하면 그것이 더 큰 손해다 — 대신 ⟪키가
 * 저장되지 않았다⟫ 는 사실과 ⟪어디서 다시 넣는가⟫ 를 적는다.
 */
export const BROKER_SETUP_SAVE_SKIP_NOTE =
  '키는 저장되지 않았습니다 — 이대로 계속하려면 [저장 없이 계속] 을 눌러주세요. ' +
  '나중에 「증권사 자동로그인」 에서 다시 넣을 수 있습니다.';

/**
 * 머리말 아래 ⟪지금 참인 것⟫ 한 줄. ★갈래마다 다르다★
 *
 * ★두 글자 다 ⟪잰 말⟫ 이다(§178)★ REST 갈래는 [시작하기] 가 `POST /api/broker/
 * credentials` 를 부르고 서버가 `BrokerCredential.encrypt`(= `app.core.encryption`
 * 의 AES-256-GCM)로 담는다 · 지우는 길은 `DELETE /api/broker/credentials/{id}` 이고
 * 「증권사 자동로그인」 창이 그 길을 쓴다. COM·모의투자 갈래는 AppKey 를 받는 칸이
 * 0개라 ★저장되는 것이 없다★ — 종전 글자 그대로다.
 */
export const BROKER_SETUP_KEY_NOTE_SAVED =
  '🔒 입력한 API 키는 [시작하기] 를 누를 때 암호화되어 내 계정에 저장됩니다 — ' +
  '「증권사 자동로그인」 에서 지울 수 있습니다';
export const BROKER_SETUP_KEY_NOTE_NOT_SAVED =
  '🔒 입력한 API 키는 연결 확인에만 쓰이고 이 화면에서는 저장되지 않습니다';

/** 지금 화면이 적어야 하는 그 한 줄. */
export function brokerSetupKeyNote(input: { isRest: boolean }): string {
  return input.isRest ? BROKER_SETUP_KEY_NOTE_SAVED : BROKER_SETUP_KEY_NOTE_NOT_SAVED;
}

export interface BrokerSetupSaveOutcome {
  /** 서버가 ⟪저장했다⟫ 고 말한 회만 `true` 다. */
  saved: boolean;
  /** 결과 상자에 그대로 펴는 글자. */
  text: string;
}

/** 2xx 인가. `status` 가 `null` 이면 응답 자체를 못 받았다. */
function isOkStatus(status: number | null): boolean {
  return typeof status === 'number' && status >= 200 && status < 300;
}

/** 서버가 `{"status":"ok"}` 를 실었는가 — 그 칸이 없으면 ⟪저장됐다⟫ 고 적지 않는다. */
function bodySaysOk(body: unknown): boolean {
  if (!body || typeof body !== 'object') return false;
  return (body as { status?: unknown }).status === 'ok';
}

/**
 * 저장 결과의 판정. ★2xx 와 `status: "ok"` 가 ⟪둘 다⟫ 있는 회만 저장이다★
 * (`broker_auth.save_credentials` 는 `db.commit()` 뒤에 그 칸을 싣는다).
 */
export function brokerSetupSaveOutcome(input: {
  status: number | null;
  body: unknown;
}): BrokerSetupSaveOutcome {
  const { status, body } = input;
  if (isOkStatus(status)) {
    if (bodySaysOk(body)) return { saved: true, text: BROKER_SETUP_SAVE_OK };
    return { saved: false, text: BROKER_CRED_SAVE_BAD_SHAPE };
  }
  if (status === 422) return { saved: false, text: BROKER_SETUP_SAVE_UNPROCESSABLE };
  return { saved: false, text: brokerCredSaveFailText(status) };
}

/**
 * 이 화면이 ⟪저장을 시도해야 하는 회⟫ 인가 (순수).
 *
 * ★COM(키움·대신·이베스트)·모의투자 갈래는 `false` 다★ 그 둘은 AppKey 를 받는 칸이
 * 애초에 0개다 — 빈 쌍을 보내면 서버가 422 로 돌려보낸다(`CREDENTIAL_PAIR_REQUIRED`).
 */
export function brokerSetupShouldSave(input: {
  isRest: boolean;
  appKey: string;
  appSecret: string;
}): boolean {
  return input.isRest && !!input.appKey && !!input.appSecret;
}

/* ─────────────────────────────────────────────────────────────────────────────
 * ⟪이 계정에 API 키가 들어 있는가⟫ — 「저장된 계정」 줄의 한 줄
 *
 * ★왜 있는가(2026-10-17 에 소스로 셌다 · 추측 0건)★
 *  ⑴ ★그 창은 AppKey 를 받는 칸이 0개다★ `handleSave` 가 싣는 것은 HTS 갈래
 *    (`login_id`·`password`·`cert_pw`·`account_no`·`auto_login`)뿐이다
 *    (`BrokerLoginModal.tsx:145`〜`:155`) — AppKey·AppSecret 를 적어 넣는 자리는
 *    ★가입 2/3 단계 「증권사 API 연동 설정」★ 하나다(`App.tsx:145` · `BrokerSetup`).
 *  ⑵ ★그런데 목록은 두 계정을 ⟪같은 모양⟫ 으로 그렸다★ 줄에 선 것은 증권사 이름 ·
 *    AUTO 배지 · 「계좌: …」 셋이라, ⟪HTS 아이디만 저장된 계정⟫ 과 ⟪API 키가
 *    저장된 계정⟫ 이 ★0픽셀 다르지 않았다★.
 *  ⑶ ★그 차이가 고객을 막고 있었다★ `go_live_service` 가 ⟪실전 전환 준비⟫ 의
 *    조건으로 읽는 것은 `encrypted_app_key`·`encrypted_app_secret` 쪽이다 ⇒
 *    HTS 만 저장된 고객은 ⟪무엇이 모자라 그 조건이 안 차는가⟫ 를 가릴 길이 0곳이었다.
 *
 * ★보안 — 값·앞자리를 한 글자도 적지 않는다★ 이 한 벌이 받는 것은 서버가 센
 * ⟪참거짓 둘⟫ 이고(`has_api_key`·`has_hts_login`), 내는 것은 그 둘로 가른 글자다.
 * AppKey·AppSecret·아이디·비밀번호는 이 파일의 어느 글자에도 실리지 않는다.
 *
 * ★모르는 회에는 ⟪0픽셀⟫ 이다(§178)★ 두 칸이 없는 응답(옛 서버)에 「API 키가
 * 없습니다」 라고 적으면 ★지어내는 것★ 이다 — 그 회는 침묵한다.
 * ───────────────────────────────────────────────────────────────────────────── */

/** API 키가 담긴 계정. ⟪실전 전환 준비⟫ 가 보는 두 칸이 다 차 있는 회다. */
export const BROKER_CRED_KEY_PRESENT = "API 키 저장됨 — 암호화되어 내 계정에 보관됩니다.";

/**
 * ★HTS 아이디만 담긴 계정★ 가리키는 자리를 ⟪이 창 위⟫ 로 적지 않는다 — 이 창에는
 * AppKey 칸이 0개다(위 ⑴). 그 칸이 서는 화면은 로그아웃 뒤 다시 로그인했을 때
 * 열리는 「증권사 API 연동 설정」 이다(`App.tsx` 의 `handleLogout` 이
 * `alpha_broker` 를 지우고, `handleLoginSuccess` 가 그 칸이 비면 그 화면을 연다).
 */
export const BROKER_CRED_KEY_HTS_ONLY =
  "HTS 아이디만 저장됨 — API 키는 없습니다. 로그아웃 뒤 다시 로그인하면 " +
  "「증권사 API 연동 설정」 에서 넣을 수 있습니다.";

/** 두 쌍 다 비어 있던 옛 행. ⟪HTS 가 있다⟫ 고 단정하지 않는다. */
export const BROKER_CRED_KEY_NONE =
  "API 키가 저장되지 않았습니다 — 로그아웃 뒤 다시 로그인하면 " +
  "「증권사 API 연동 설정」 에서 넣을 수 있습니다.";

/** 이 줄이 ⟪무엇을 말하는 회⟫ 인가. `kind: 'silent'` 는 0픽셀이다. */
export type BrokerCredKeyNote =
  | { kind: 'silent'; text: '' }
  | { kind: 'present'; text: string }
  | { kind: 'hts-only'; text: string }
  | { kind: 'none'; text: string };

/**
 * 「저장된 계정」 한 줄이 ⟪API 키⟫ 에 대해 적을 글자 (순수 · `fetch` 0건).
 *
 * `has_api_key` 가 참거짓이 아닌 회(옛 서버 · 칸 없음)는 ★침묵★ 이다.
 */
export function brokerCredKeyNote(cred: {
  has_api_key?: unknown;
  has_hts_login?: unknown;
}): BrokerCredKeyNote {
  if (typeof cred?.has_api_key !== 'boolean') return { kind: 'silent', text: '' };
  if (cred.has_api_key) return { kind: 'present', text: BROKER_CRED_KEY_PRESENT };
  if (cred.has_hts_login === true) return { kind: 'hts-only', text: BROKER_CRED_KEY_HTS_ONLY };
  return { kind: 'none', text: BROKER_CRED_KEY_NONE };
}
