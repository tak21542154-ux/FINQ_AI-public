/**
 * 모의투자 «계좌»(인스턴스) 되돌리기 — 물어볼 말과 결과를 읽는 규칙 한 벌.
 * 화면에서 판정을 만들지 않는다.
 *
 * ★PC(`alpha-desktop/src/lib/mockResetVerdict.ts`)와 같은 한 벌이다★
 * 같은 서버 응답(`POST /api/instances/{id}/reset-mock`)을 두 앱이 다르게 말하지
 * 않게 한다. 다른 것은 **멈추라고 가리키는 버튼 이름뿐**이라 그것만 인자로 받는다.
 *
 * ★왜 폰에 필요한가 (2026-09-10 실측 · 백로그 ㋐-2ᵃ¹ᵃ‴¹ᵐ³ᵃ)★
 * 「폰에는 되돌리는 길이 0곳」이라던 앞 회차의 단정은 **틀렸다** — 부르는 곳은
 * `app/mock-trading.tsx:338` 에 있었다(앞 회차의 grep 이 `alpha-mobile/src` 만
 * 훑어 `app/` 을 못 봤다). 실제 구멍은 다른 것이었다:
 *   ⑴ 누르는 자리가 헤더의 **이름 없는 새로고침 아이콘**이라(`Ionicons "refresh"`),
 *      같은 화면에 당겨서 새로고침이 따로 있는데도 그것과 구별되지 않았다.
 *   ⑵ 물어보는 말이 「잔고/보유/체결을 초기화합니다」 한 줄뿐 — **되살릴 수 없다**는
 *      것도, **가동 중이면 멈추지 않고 곧바로 다시 매매한다**는 것도 안 적었다.
 *   ⑶ `{ok:false}` 본문이 와도 예외가 안 났으니 「완료 — 잔고 10,000,000원」을
 *      **단정**했다(§178).
 *
 * ★내장 모의투자 주문판의 초기화와 다른 것이다★ 그쪽은
 * `POST /api/paper-trading/reset` 으로 **사용자 단위·자산군별** 연습 계좌를
 * 되돌린다. 이쪽은 `broker_type='mock'` 으로 만든 **계좌 한 건**의
 * `config['mock_state']` 다 — 예약매매·전략이 쌓아 온 잔고·보유·주문이 여기 있다.
 *
 * ★실계좌에는 애초에 뜨지 않는다★ 백엔드도 `if not inst.is_mock` 이면 400 으로
 * 막지만(`instances.py:1194`), 막힐 버튼을 그려 놓고 눌렀을 때 거절하는 것은
 * 고객에게 「될 수도 있는 일」로 읽힌다. 화면에서 먼저 가른다.
 */

export interface MockResetTargetLike {
  /** 모의투자 계좌인가 — 서버가 준 `is_mock`. 모르면(undefined) 실계좌로 본다. */
  isMock?: boolean | null;
  /** 백엔드 인스턴스 번호 — 없으면 부를 경로가 없다. */
  backendId?: number | null;
}

/** 이 계좌에 [초기화] 버튼을 그려도 되는가. */
export function canResetMockInstance(inst: MockResetTargetLike | null | undefined): boolean {
  return inst?.isMock === true && typeof inst?.backendId === 'number';
}

/** 멈추라고 가리킬 버튼 이름의 기본값 — PC 계좌 표의 행동칸 이름이다. */
export const DEFAULT_STOP_LABEL = '[⏹ 중지]';

/**
 * 모의 계좌가 «계좌 설정»이 아니라 **서버의 모의투자 계좌**(DB)에 사는 자산군인가
 * (2026-09-20, ᵈʳᵛ-a⁴).
 *
 * ★ 지어낸 갈래가 아니다 — 백엔드가 이미 그 이름으로 가르고 있다 ★
 * `app/api/routes/instances.py:1986` 의 `DB_BACKED_MOCK_ASSET_CLASSES = {"crypto"}` 다.
 * 그 자산군의 계좌는 `config['mock_state']` 가 아니라 `PaperAccountState`
 * (사용자·자산군 단위 DB 행)에 살아서 **런타임 어댑터가 서 있을 때만** 되돌릴 수 있다 —
 * 멈춰 있는 계좌에 `reset-mock` 을 부르면 라우트가 아무것도 안 지우고 `ok:false` 로
 * 거절한다(`instances.py:2052`).
 */
export function isDbBackedMockAccount(assetClass?: string | null): boolean {
  return String(assetClass ?? '').trim().toLowerCase() === 'crypto';
}

/**
 * 가동 중인 **코인** 모의 계좌에 「멈춘 뒤 되돌려라」고 말하면 안 되는 이유를 적은 꼬리.
 *
 * ★ 고치기 전에 무엇이 틀렸나(2026-09-20 실측 · 소스로 셌다 · 추측 0건) ★
 * 확인창은 가동 중이면 늘 「멈춘 뒤 되돌리려면 {stopLabel} 를 먼저 눌러 주세요」라고
 * 했다. 그런데 코인 모의 계좌에서 그 말을 따르면 **되돌릴 수 있는 유일한 상태를 스스로
 * 없애는** 것이다 — 멈춘 계좌는 위 라우트가 거절하고, 서버가 되돌려 주는 말은
 * 「계좌를 [시작] 한 뒤 다시 [초기화] 를 눌러 주세요」(`MOCK_RESET_NEEDS_RUNNING`)다.
 * 즉 제품이 시킨 대로 한 고객일수록 «중지 → 거절 → 시작 → 다시 초기화» 로 한 바퀴
 * 돌았고, 그 사이 되돌리려던 계좌는 다시 돌기 시작한다.
 *
 * ★ PC(`alpha-desktop/src/lib/mockResetVerdict.ts`)와 같은 한 벌이다 ★ 폰의 코인 모의
 * 계좌를 되돌리는 길은 `app/(tabs)/instances.tsx` 하나다(모의투자 매매 화면은
 * `asset_class === 'stock'` 만 걸러 낸다) — 그 한 곳이 PC 와 다른 말을 하면 안 된다.
 */
export function mockResetStopFirstBreaksIt(stopLabel: string = DEFAULT_STOP_LABEL): string {
  const where = stopLabel.trim() || DEFAULT_STOP_LABEL;
  return (
    `다만 코인 모의 계좌는 멈춰 있는 동안에는 되돌릴 수 없으므로(예수금·보유가 계좌 설정이 ` +
    `아니라 서버의 모의투자 계좌에 있습니다), ${where} 를 먼저 누르면 이 초기화가 ` +
    '거절됩니다 — 되돌린 뒤에 멈춰 주세요.'
  );
}

/** 멈춰 있는 계좌를 다시 돌리는 버튼 이름 — 인스턴스 카드 「제어」 칸의 글자 그대로다. */
export const DEFAULT_START_LABEL = '[시작]';

/**
 * 멈춰 있는 «DB 계좌» 모의 계좌에서 [초기화] 를 누른 회에 물을 말
 * (2026-09-20, 조각 ᵈʳᵛ-a⁴ᵃ).
 *
 * ★ 고치기 전에 무엇이 틀렸나(2026-09-20 실측 · 소스로 셌다 · 추측 0건) ★
 * 앞 조각(`ᵈʳᵛ-a⁴`)은 **가동 중** 갈래만 고쳤다. 멈춰 있는 코인 모의 계좌에서
 * [초기화] 를 누르면 확인창은 여전히 「보유 종목과 주문 내역이 모두 지워지고 예수금이
 * 10,000,000원으로 돌아갑니다. 되돌린 뒤에는 되살릴 수 없습니다.」 라고 말했다.
 * 그런데 라우트는 그 회에 **지우기 전에** 되돌아서서(`instances.py:2052`) 한 줄도
 * 안 지우고 `ok:false` 로 거절한다 — 세 문장이 **전부 일어나지 않는다**(§178).
 *
 * ★ 말만 바꾼다 — 막지도, 물음을 없애지도 않았다 ★ [초기화] 는 그대로 눌리고,
 * 눌렀을 때 서버가 하는 일도 종전과 **한 줄도 다르지 않다**. 확인창을 알림창으로
 * 바꾸거나 그 계좌에서 버튼을 흐리게 그리는 것은 화면 규약이라 사람이 정할 자리다.
 *
 * ★ 새 사실을 짓지 않았다 ★ 괄호 안의 사정과 「[시작] 한 뒤 다시 [초기화]」는
 * 백엔드가 이 회에 이미 고객에게 하는 그 말이다(`MOCK_RESET_NEEDS_RUNNING`).
 *
 * `startLabel` 은 **그 앱에서 실제로 누를 수 있는 것**을 적는다 — 없는 버튼을
 * 누르라고 하면 그 안내 자체가 막다른 길이 된다(`stopLabel` 과 같은 규칙).
 */
export function mockResetStoppedRefusedText(
  name: string,
  startLabel: string = DEFAULT_START_LABEL,
): string {
  const who = name.trim() || '이 계좌';
  const go = startLabel.trim() || DEFAULT_START_LABEL;
  return (
    `${who} 모의투자 계좌는 지금 멈춰 있어 되돌릴 수 없습니다.\n` +
    '코인 모의 계좌는 예수금·보유가 계좌 설정이 아니라 서버의 모의투자 계좌에 있어, ' +
    '멈춰 있는 동안 누른 [초기화] 는 거절됩니다 — 보유 종목도 주문 내역도 지워지지 않습니다.\n' +
    `${go} 을 누른 뒤 다시 [초기화] 를 눌러 주세요.`
  );
}

/**
 * 누르기 전에 물어볼 말.
 *
 * ★지워지는 것을 백엔드가 실제로 지우는 것과 같게 적는다(§178)★
 * `reset_mock_state` 는 `balance=10,000,000` · `holdings={}` · `orders=[]` ·
 * `config['mock_state']` 제거 · 가동 중이면 런타임 `broker._mock` 까지 되돌린다.
 *
 * ★가동 중이면 그 사실을 한 줄 더 적는다★ 백엔드는 running 이어도 막지 않고
 * 런타임까지 되돌린다 — 즉 **계좌는 계속 돌고**, 걸어 둔 전략이 되돌아간 잔고에서
 * 곧바로 다시 매매한다. 그걸 안 적으면 고객은 「초기화했으니 멈췄겠지」로 읽는다.
 * (막지는 않는다 — 백엔드가 허용하는 일을 화면이 임의로 금지하면, 되돌리려면
 *  계좌를 먼저 내려야 한다는 규칙을 우리가 지어낸 것이 된다.)
 *
 * `stopLabel` 은 **그 앱에서 실제로 누를 수 있는 것**을 적는다. PC 는 같은 줄에
 * [⏹ 중지] 가 있고, 폰의 이 화면에는 없어서 「인스턴스 화면의 [중지]」로 가리킨다 —
 * 없는 버튼을 누르라고 하면 그 안내 자체가 막다른 길이 된다.
 */
export function mockResetConfirmText(
  name: string,
  isRunning: boolean,
  stopLabel: string = DEFAULT_STOP_LABEL,
  assetClass?: string | null,
  /** 멈춰 있는 DB 계좌에 가리킬 «다시 켜는» 버튼 이름. 그 앱에 실제로 있는 것. */
  startLabel: string = DEFAULT_START_LABEL,
): string {
  const who = name.trim() || '이 계좌';
  const where = stopLabel.trim() || DEFAULT_STOP_LABEL;
  // ★멈춰 있는 DB 계좌에는 «지워진다»고 약속하지 않는다★ (2026-09-20 조각 ᵈʳᵛ-a⁴ᵃ)
  //   그 회는 라우트가 지우기 **전에** 거절하므로 아래 세 문장이 하나도 안 일어난다.
  if (!isRunning && isDbBackedMockAccount(assetClass)) {
    return mockResetStoppedRefusedText(name, startLabel);
  }
  const head =
    `${who} 모의투자 계좌를 처음 상태로 되돌릴까요?\n` +
    '보유 종목과 주문 내역이 모두 지워지고 예수금이 10,000,000원으로 돌아갑니다.\n' +
    '되돌린 뒤에는 되살릴 수 없습니다.';
  if (!isRunning) return head;
  const running =
    `${head}\n\n※ 이 계좌는 지금 실행중입니다 — 초기화해도 멈추지 않고, 걸어 둔 전략이 ` +
    '되돌아간 예수금으로 곧바로 다시 매매합니다.';
  // ★멈추라고 시키면 되돌릴 «길» 이 사라지는 자산군이 있다★ 위 `mockResetStopFirstBreaksIt`.
  return isDbBackedMockAccount(assetClass)
    ? `${running} ${mockResetStopFirstBreaksIt(where)}`
    : `${running} 멈춘 뒤 되돌리려면 ${where} 를 먼저 눌러 주세요.`;
}

export interface MockResetResultLike {
  ok?: unknown;
  message?: unknown;
}

export interface MockResetVerdict {
  /** 서버가 실제로 되돌렸는가 */
  reset: boolean;
  /** 고객에게 띄울 한 줄 */
  text: string;
}

/**
 * 되돌아갔는지 **모를 때** 할 말 — 머리 한 마디 + «어디를 보나» 한 줄.
 *
 * ★없는 칸을 가리키던 자리다(2026-09-19, 조각 cpn-b6a4y2a''1a)★
 * 이 문장은 여태 한 벌이었고 그 끝이 「목록을 새로고침해 잔고를 확인해 주세요」
 * 였다. 그런데 이 말을 띄우는 폰 화면은 **둘**이고, 한쪽에는 그 「목록」이 없다:
 *   · `app/mock-trading.tsx` — 계좌 하나를 열어 둔 화면이다. 잔고는 「잔고」 카드의
 *     「총자산」 한 칸에 서고, 목록이라 부를 표는 그 화면에 **없다**.
 *   · `app/(tabs)/instances.tsx` — 카드가 늘어선 탭이 맞다. 다만 그 카드가 쓰는
 *     이름은 「잔고」가 아니라 「평가」이고(`Stat label="평가"`), 화면 어디에도
 *     「목록」이라고 적힌 글자는 없다(주석 뺀 소스에 0건).
 * 즉 둘 다 **없는 이름**을 불렀다 — 같은 파일의 `mockResetConfirmText` 가 `stopLabel`
 * 을 받는 이유(「없는 버튼을 누르라고 하면 그 안내 자체가 막다른 길」)와 같은 병이다.
 *
 * ★문장을 화면이 짓지 않는다★ 가리킬 곳만 고르게 하고 말은 여기서 만든다 —
 * `if` 를 화면에 흩어 두면 한쪽만 고쳐지는 날이 온다.
 */
export const MOCK_RESET_UNKNOWN_HEAD = '되돌리기 결과를 알 수 없습니다.';

/** 되돌리기를 부르는 폰 화면들 — 각자 자기 화면에 **실제로 서 있는** 칸을 가리킨다. */
export const MOCK_RESET_WHERE = {
  /** `app/mock-trading.tsx` — 「잔고」 카드의 「총자산」(`myInstance.asset`). */
  mockTrading: '이 화면 「잔고」 카드의 「총자산」을 확인해 주세요.',
  /** `app/(tabs)/instances.tsx` — 그 계좌 카드의 「평가」(`Stat label="평가"`). */
  instanceList: '이 계좌 카드의 「평가」를 확인해 주세요.',
} as const;

export type MockResetWhere = keyof typeof MOCK_RESET_WHERE;

/**
 * 알림을 띄우기 직전에 앱이 그 화면을 **다시 읽었는가** (2026-09-20, 조각
 * ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ″¹ᵃ²).
 *
 * ★없는 문제가 아니다 — 소스로 셌다★ 위 `MOCK_RESET_WHERE` 는 화면에 **서 있는
 * 숫자 한 칸**을 가리킨다. 그런데 그 숫자가 지금 것이라는 보장이 두 화면 다 없었다:
 *   · `app/mock-trading.tsx` — 다시 읽기(`load()`)를 **기다리지 않고** 알림을 띄웠다.
 *     알림을 닫는 순간 「총자산」은 아직 되돌리기 **전** 값일 수 있다.
 *   · `app/(tabs)/instances.tsx` — `await refresh()` 는 하지만 그 함수는 실패를
 *     삼키고 목록을 **비운다**(`store/instances.tsx`). 그러면 가리킨 「평가」 칸이
 *     달린 카드 자체가 화면에서 사라진다.
 * 되돌아갔는지 모른다고 해 놓고 **낡았을 수도 있는 숫자**를 보라고 하면, 고객은 그
 * 숫자를 「안 되돌아갔다」로 읽고 한 번 더 누르거나 그 잔고로 전략 성적을 잰다(§178).
 *
 * `'unknown'` 은 **안 재 본 회**다 — 종전 문장 그대로 나간다(모르는 것을 지어내
 * 말하지 않는다).
 */
export type MockResetReread = 'ok' | 'failed' | 'unknown';

/** 다시 읽기가 끝난 회 — 그래서 가리키는 숫자가 지금 것이다. */
export const MOCK_RESET_REREAD_OK = '앱이 방금 다시 읽었습니다.';

/**
 * 다시 읽기가 실패한 회 — **칸을 가리키지 않는다.** 화면에 남은 숫자가 낡았을 수
 * 있다는 사실만 적는다(어디를 보라고 하면 그 자리가 곧 두 번째 거짓말이 된다).
 */
export const MOCK_RESET_REREAD_FAILED =
  '지금 화면에 보이는 숫자는 되돌리기 전 값일 수 있습니다 — 앱이 방금 다시 읽으려 했지만 실패했습니다.';

/**
 * 가리킨 칸이 **채워지는가** — 계좌가 도는지로 갈린다
 * (2026-09-25, 조각 ᵈʳᵛ-h⁴ᵐ⁶¹ · 소스로 셌다 · 추측 0건).
 *
 * ★지어낸 갈래가 아니다 — 폰은 «멈춘 계좌» 에 막다른 길을 가리키고 있었다★
 * 위 `MOCK_RESET_WHERE` 가 짚는 두 칸(「평가」·「총자산」)을 채우는 곳은 백엔드
 * 스냅샷 하나뿐이고(`instance_sync_engine` → `GET /api/instances` 의 `total_asset`),
 * 그 엔진이 도는 대상은 `status IN ('running','paused')` 다
 * (`app/services/instance_sync_engine.py:620`). 되돌리기 라우트
 * (`instances.py` `reset_mock_state`)는 `config['mock_state']` 만 지우고
 * **`total_asset` 을 한 번도 안 건드린다.** 즉 멈춰 있는 모의 계좌에서는 그 칸이
 * 되돌리기 **전** 숫자에 그대로 서 있고, 무엇을 눌러도 다시 안 채워진다.
 * 「확인해 주세요」를 그대로 띄우면 고객은 그 낡은 숫자를 「안 되돌아갔다」로 읽고
 * 한 번 더 누르거나, 그 잔고로 전략 성적을 잰다(§178).
 * 그 회의 서버 답도 그 사실을 이미 말한다 — 「다음 시작 때 기본 예수금으로
 * 시작합니다」(`runtime_cash is None` 갈래).
 *
 * ★PC 가 먼저 갈랐다★ `alpha-desktop/src/lib/mockResetVerdict.mockResetUnknownAction`
 * 의 `isRunning` 갈래다 — 꼬리 글자를 그대로 옮긴다. 다른 것은 **짚는 칸 이름과
 * 실제로 누를 수 있는 버튼 이름뿐**이라 화면마다 표에서 뜬다.
 *
 * ★안 넘기면 «모른다»(§178)★ 종전과 한 글자도 다르지 않은 문장이 나간다 —
 * 채워지는지 안 채워지는지를 지어내 말하지 않는다.
 */
const MOCK_RESET_CELL_TOPIC: Record<MockResetWhere, string> = {
  mockTrading: '이 화면 「잔고」 카드의 「총자산」은',
  instanceList: '이 계좌 카드의 「평가」는',
};

/**
 * 멈춘 계좌를 다시 돌리는 버튼을 **그 화면에서 실제로 누를 수 있는 이름**으로 짚는다.
 * `mockResetConfirmText` 의 `stopLabel` 규약과 같다 — 모의투자 매매 화면에는
 * [시작] 이 0곳이라 인스턴스 화면을 거쳐 가리킨다.
 */
const MOCK_RESET_START_WHERE: Record<MockResetWhere, string> = {
  mockTrading: `인스턴스 화면의 ${DEFAULT_START_LABEL}`,
  instanceList: DEFAULT_START_LABEL,
};

/** 가동 중인 회 — PC `mockResetUnknownAction` 의 그 꼬리 그대로다. */
export const MOCK_RESET_RUNNING_TAIL =
  '가동 중이라 1~3초 뒤 서버가 잰 값으로 다시 채워집니다.';

/** 멈춰 있는 회 — 칸을 짚되 «지금은 안 채워진다»와 되는 길을 함께 적는다. */
export function mockResetStoppedCellNote(where: MockResetWhere): string {
  return (
    `${MOCK_RESET_CELL_TOPIC[where]} 멈춰 있는 동안에는 서버가 채우지 않습니다 — ` +
    `${MOCK_RESET_START_WHERE[where]} 을 누른 뒤 그 칸을 확인해 주세요.`
  );
}

/**
 * «모름» 한 줄 — 머리는 한 벌, 꼬리만 화면·다시읽기 결과·계좌 상태마다 갈라진다.
 *
 * @param isRunning 그 계좌가 지금 도는가. ★안 넘기면 «모른다»★ 그 회는 종전 문장 그대로다.
 */
export function mockResetUnknownText(
  where: MockResetWhere,
  reread: MockResetReread = 'unknown',
  isRunning?: boolean | null,
): string {
  if (reread === 'failed') return `${MOCK_RESET_UNKNOWN_HEAD} ${MOCK_RESET_REREAD_FAILED}`;
  const fresh = reread === 'ok' ? `${MOCK_RESET_REREAD_OK} ` : '';
  // 멈춘 계좌에는 «확인해 주세요» 를 앞세우지 않는다 — 그 칸은 지금 안 채워진다.
  if (isRunning === false) {
    return `${MOCK_RESET_UNKNOWN_HEAD} ${fresh}${mockResetStoppedCellNote(where)}`;
  }
  const tail = isRunning === true ? ` ${MOCK_RESET_RUNNING_TAIL}` : '';
  return `${MOCK_RESET_UNKNOWN_HEAD} ${fresh}${MOCK_RESET_WHERE[where]}${tail}`;
}

/**
 * ★예외가 안 났다고 성공으로 읽지 않는다(§178)★ api 클라이언트는 HTTP `res.ok` 만
 * 보고 던지므로, 본문이 `{ok:false}` 여도 여기까지 온다. 서버가 준 `message` 를
 * 그대로 쓰고 — 없으면 지어내지 않고 모른다고 말한다.
 */
export function mockResetVerdict(
  res: MockResetResultLike | null | undefined,
  where: MockResetWhere,
  reread: MockResetReread = 'unknown',
  /** 그 계좌가 지금 도는가 — «모름» 갈래가 짚는 칸이 채워지는지 가른다. */
  isRunning?: boolean | null,
): MockResetVerdict {
  const msg = typeof res?.message === 'string' ? res.message.trim() : '';
  if (res?.ok === true) {
    return { reset: true, text: msg || '모의투자 계좌를 처음 상태로 되돌렸습니다.' };
  }
  return {
    reset: false,
    // 서버가 사유를 **준** 회는 한 글자도 안 바뀐다 — 모르는 회가 아니다.
    text: msg ? `되돌리지 못했습니다 — ${msg}` : mockResetUnknownText(where, reread, isRunning),
  };
}
