/**
 * scheduledStrategyList.ts — 「일반주문」 패널 ★「전략」 탭★ 이 ⟪손박음 가짜 전략⟫ 대신
 * ★고객이 실제로 등록한 시스템 트레이딩 전략★ 을 그린다는 계약(§178).
 *
 * ★왜 있는가(2026-10-15 에 소스로 셌다 · 추측 0건)★
 *  ⑴ ★목록이 손박음이었다★ `OrderPanel.tsx` 의 원문은
 *    `const strategies = [{ name: "RSI 역추세", active: true }, { name: "이평선 돌파",
 *    active: true }, { name: "볼밴 전략", active: false }, { name: "MACD 크로스",
 *    active: false }]` — ★서버·브릿지에서 받아 오는 자리가 0건★ 이었다
 *    (그 파일의 `fetch` 셋은 종목명·잔고·호가뿐이다).
 *  ⑵ ★화면은 그 `active` 를 ⟪지금 돌고 있다⟫ 고 단정했다★ `{s.active ? "● 실행중" :
 *    "○ 대기중"}` 에 초록 점(`#00cc88`)까지 붙어, ★돌지도 않는 전략 둘★ 을
 *    「실행중」 이라고 적었다 — §178 정면 위반이다.
 *  ⑶ ★길은 ⟪이미 있었다⟫ — 이 앱이 안 썼다★ 백엔드에 `GET /api/strategies/scheduled`
 *    (「내 예약 매매 목록」 · `scheduled_strategy.py:1815`)가 실재하고, 이 앱은
 *    `authFetch`(`src/lib/auth.ts`)로 Bearer 를 붙여 부를 수 있다 —
 *    그런데 ★이 앱 어디에서도 그 라우트를 부르는 자리가 0건★ 이었다(시험이 센다).
 *
 * ★이 한 벌이 ⟪하지 않는 일⟫★ 여기에 `fetch`·주문 전송·전략 변경이 ★0건★ 이다.
 *  전략을 ⟪멈추거나 시작하는 길⟫(`POST …/{id}/pause`·`/resume`)은 ★실자금이 걸린
 *  소유자 판단★ 이라 이 조각이 열지 않는다(형제 한 벌 `pendingCancelAction.ts`·
 *  `futuresOrderGate.ts` 와 같은 꼴 — ⟪가짜 성공⟫ 만 닫고 길은 사람이 연다).
 *  그래서 `canControl` 을 인자로 받는다 — 보내는 자리가 생기는 날 ★참을 넘기면
 *  그대로 종전 모양으로 돌아온다★(글자·색을 다시 짓지 않는다).
 *
 * ★어휘를 새로 짓지 않았다★ 상태 낱말 여덟은 ⟪데스크톱이 이미 쓰는 그 표⟫ 다
 *  (`alpha-desktop/src/components/trading/ScheduledStrategyPanel.tsx` `STATUS_LABEL`) —
 *  PC 와 웹이 같은 전략을 ★다른 말로★ 적지 않게 한다.
 */

import {
  kstShortStamp,
  kstShortStampOrRaw,
  kstTimeStamp,
  parseServerInstant,
} from "./kstStamp.ts";
import { SUPPORT_PHONE } from "./loginRecoveryGuide.ts";

/**
 * 서버 `status` → 화면 글자. ★데스크톱 `STATUS_LABEL` 과 한 글자도 같다★.
 * 서버가 쓰는 값은 `pending_entry`·`entered`·`entering`·`exiting`·`paused`·
 * `exited`·`expired`·`cancelled` 다.
 */
export const STRATEGY_STATUS_LABEL: Record<string, string> = {
  pending_entry: "진입 대기",
  entered: "진입 완료",
  entering: "분할매수 중",
  exiting: "분할매도 중",
  paused: "일시정지",
  exited: "청산 완료",
  expired: "만료",
  cancelled: "취소",
};

/**
 * ⟪서버 엔진이 아직 보고 있는⟫ 상태들 — 데스크톱의 `RUNNING_STATUSES` 와 같은 넷이다.
 * ★색과 단추 글자를 고르는 데만 쓴다★ — 이 값으로 「실행중」 같은 ⟪단정⟫ 을 적지 않는다.
 */
export const STRATEGY_WATCHING_STATUSES = [
  "pending_entry",
  "entered",
  "entering",
  "exiting",
] as const;

/** 상태 글자를 모르는 회에 적는 것 — 이 패널이 이미 ⟪모름⟫ 에 쓰는 글자다. */
export const STRATEGY_STATUS_UNKNOWN = "-";

export interface StrategyRow {
  /** 서버 전략 id. */
  id: number;
  /** 종목명(없으면 종목코드). ★이름을 지어내지 않는다★ */
  name: string;
  /** 서버가 준 `status` 날값. */
  status: string;
  /** 화면에 적는 상태 글자. */
  statusLabel: string;
  /** 엔진이 아직 보고 있는 회인가 — ★색·단추 글자 몫★ 이다. */
  watching: boolean;
  /**
   * 이 줄이 ⟪스스로 말해야 하는 사실⟫ 들. ★서버가 조회마다 실어 보내는 것★ 이고
   * 이 화면은 그대로 편다(아래 `strategyRowNotices` 머리말). 없으면 ★빈 배열★ 이다 —
   * 없는 경고를 띄우지 않는다.
   */
  notices: StrategyRowNotice[];
  /**
   * ⟪왜 끝났는가⟫ 한 마디 — 서버 `exit_reason` 을 고객 말로 바꿈 것이다.
   * 사유를 모를 회는 ★번 글자★ 다(화면은 그 자리를 0픽셀로 둔다).
   */
  exitReasonLabel: string;
  /**
   * ⟪라이선스 만료·계정 정지로 끝났으면 무엇을 해야 하는가⟫ 한 줄 — "다시
   * 등록해야 한다 · 고객센터 번호". 그 사유가 아니면 ★빈 글자★ 다(화면이
   * 0픽셀로 둔다).
   */
  expiredDetailNote: string;
  /**
   * ⟪진입이 아직 체결로 확인되지 않았다⟫ 를 상태 글자 옆에 적는 꼬리말 —
   * 「(체결 확인 중)」 또는 「(체결가 확인 중)」. 확정된 회·모르는 회(구버전 서버)는
   * ★빈 글자★ 다(화면이 0픽셀로 둔다).
   */
  entryFillHint: string;
  /**
   * ⟪청산이 아직 체결로 확인되지 않았다⟫ 를 상태 글자 옆에 적는 꼬리말 —
   * 「(청산 체결 확인 중)」 또는 「(청산 체결가 확인 중)」. 확정된 회·모르는 회
   * (구버전 서버)·끝나지 않은 줄은 ★빈 글자★ 다(화면이 0픽셀로 둔다).
   */
  exitFillHint: string;
  /**
   * ⟪그래서 얼마를 벌었는가⟫ — 끝난 줄의 실현손익 한 줄
   * (「실현손익 +12,300원 (+2.35%)」 · 확정 전이면 꼬리말이 붙는다).
   * 끝나지 않은 줄·두 수가 다 0인 회(⟪본전⟫ 과 ⟪안 적힘⟫ 을 가를 수 없다)·
   * 구버전 서버는 ★빈 글자★ 다(화면이 0픽셀로 둔다).
   */
  realizedPnlText: string;
  /**
   * ⟪서킷브레이커가 세운 줄⟫ 이 스스로 말하는 것. 그런 줄이 아니면 `null`(★0픽셀★).
   */
  circuit: StrategyCircuitView | null;
  /**
   * ⟪왜 아직 안 샀는지⟫ — 엔진이 마지막 점검에 적은 한 문장. 적을 것이 없으면
   * `null`(★0픽셀★) 이다.
   */
  checkNote: StrategyCheckNoteView | null;
  /**
   * ⟪엔진이 지금 살아 있는가⟫ — 🔍 줄 뒤에 이어 적는 한 토막. 서버가 나이를
   * 안 셌거나 못 센 회는 `null`(★0픽셀★) 이다 — 「정상」 을 지어내지 않는다.
   */
  enginePulse: StrategyEnginePulse | null;
  /**
   * ⟪이 전략이 언제 끝나는가⟫ — `09/30 15:30 KST`. ★살아 있는 전략에만★ 글자가 있고
   * 끝난 줄·값이 없는 옛 행은 ★빈 글자★ 다(화면이 0픽셀로 둔다).
   */
  expiresLabel: string;
  /**
   * ⟪유효기간이 지났는데 보유 중⟫ — ★추가 매수가 더 나가지 않는다★ 는 한 줄.
   * 그런 줄이 아니거나 시각을 못 읽으면 ★믈 글자★ 다(화면이 0픽셀로 둔다).
   */
  expiredHoldingText: string;
  /**
   * ⟪이 전략은 어떻게 파는가⟫ — 「⚠️ 청산 주문 — 지정가 (체결되지 않을 수 있음). …」
   * 한 줄. ★살아 있는 다섯★ 이고 서버가 `use_market_exit === false` 를 말한 회만
   * 글자가 있고, 시장가(기본값)·모르는 회(구버전 서버)·끝난 줄은 ★빈 글자★ 다.
   */
  exitOrderTypeText: string;
  /**
   * ⟪그 돈이 빌린 돈인가⟫ — 「⚠️ 신용융자 매수 (레버리지) — …」 한 줄.
   * ★살아 있는 전략★ 이고 서버가 `use_credit === true` 를 말한 회만 글자가 있고,
   * 모르는 회(구버전 서버)·끝난 줄은 ★빈 글자★ 다(화면이 0픽셀로 둔다).
   */
  creditText: string;
  /**
   * ⟪진입조건이 아니라 마감 시각에 시장가로 산다⟫ — 종가매수 한 줄.
   * ★진입 전(`pending_entry`)★ 이고 서버가 `buy_at_close === true` 를 말한 회만
   * 글자가 있고, 모르는 회(구버전 서버)·이미 산 줄·끝난 줄은 ★믌 글자★ 다.
   */
  buyAtCloseText: string;
  /**
   * ⟪마감 시각에 보유분 전량이 시장가로 나간다⟫ — 종가심산 한 줄.
   * ★살아 있는 전략(진입 전·보유 중)★ 이고 서버가 `sell_at_close === true` 를
   * 말한 회만 글자가 있고, 모르는 회(구버전 서버)·끝난 줄은 ★믌 글자★ 다.
   */
  sellAtCloseText: string;
  /**
   * ⟪전량이 아니라 절반이 먼저 나간다⟫ — 절반익절이 걸린 전략 한 줄.
   * `이 전략은 절반익절이 걸려 있습니다 — 평단보다 3% 오르면 그때 ⟪보유의 절반⟫ 이 …`
   * ★살아 있는 다섯★ 이고 서버가 `half_sell_pct` 를 수로 말한 회만 글자가 있다.
   * 이미 나간 회(`half_sold`)·자동보유선을 켠 회·모르는 회·끝난 줄은 ★빈 글자★ 다.
   */
  halfSellArmedText: string;
  /**
   * ⟪분할매수·분할매도의 다음 조각이 언제 나가는가⟫ —
   * `남은 분할매수 조각(2/3)은 10/03 14:05 KST 부터 이어집니다.`
   * 분할이 도는 중이 아니거나 남은 조각이 없으면 ★빈 글자★ 다.
   */
  splitNextAtLabel: string;
  /**
   * ⟪조각과 조각 사이가 몇 초인가⟫ — `분할매수 3회 · 30초 간격. 마지막 조각이 …`
   * ★바로 위 줄이 선 회에만★ 글자가 있고, 간격이 0·모르는 회는 ★빈 글자★ 다.
   */
  splitIntervalLabel: string;
  /**
   * ⟪청산한 뒤 또 들어가는가 · 몇 바퀴 남았는가⟫ — 반복매매 한 줄.
   * ★살아 있는 다섯★ 이고 서버가 `recursive === true` 와 바퀴 수 둘을 함께 말한
   * 회만 서고, 안 쓰는 전략·모르는 회(구버전 서버)·끝난 줄은 `null`(★0픽셀★)이다.
   */
  recursiveCycle: StrategyRecursiveCycleView | null;
  /**
   * ⟪켰다고 믿는 트레일링이 안 돈다 · 거꾸로 돈다⟫ — ⚠ 한 줄 + `title` 전문.
   * ★살아 있는 다섯★ 이고 발동·거리 중 0·음수가 저장된 회만 서고, 제대로 등록한
   * 전략·안 쓰는 전략·자동보유선을 켠 회·모르는 회(구버전 서버)·끝난 줄은
   * `null`(★0픽셀★)이다.
   */
  trailingGate: StrategyTrailingGateView | null;
  /**
   * ⟪엔진이 실제로 끊는 아래쪽 선⟫ — 보유선이 손절선을 대체한 전략 한 줄
   * (`보유선 -15% — 손절선 대신 이 선에서 끊음` + `title` 전문).
   * ★살아 있는 다섯★ 이고 서버가 `hold_line_pct` 를 0보다 큰 수로 말한 회만
   * 서고, 안 쓰는 전략·0·음수로 저장된 옛 행·자동보유선을 켠 회·모르는 회
   * (구버전 서버)·끝난 줄은 `null`(★0픽셀★)이다.
   */
  holdLineCut: StrategyHoldLineCutView | null;
  /**
   * ⟪내 돈이 몇 차까지 이밌 들어갔는가⟫ — 물하기 차수 진행 한 줄(+ 사유 줄).
   * ★살아 있는 다섯★ 이고 서버가 차수 둘을 수로 말한 회만 서고, 단발 진입·아직
   * 1차도 안 들어간 줄·못름으는 회(구버전 서버)·끝난 줄은 `null`(★0픽셀★)이다.
   */
  dcaTier: StrategyDcaTierView | null;
  /**
   * ⟪다음 차수 물타기가 얼마에 매수되는가⟫ — 「다음 2차 물타기는 63,650원 이하가 되면
   * 매수됩니다 (직전 차수 체결가 67,000원 에서 5% 하락).」 한 줄.
   * ★엔진이 그 문을 ⟪지금⟫ 평가하는 회(`entered` · 매수정지 아님 · 남은 차수 있음 ·
   * 하락 트리거 > 0 · 기준가를 읽은 회)에만 글자가 있고, 나머지는 ★빈 글자★ 다.
   */
  dcaNextTriggerText: string;
  /**
   * ⟪이 전략은 어떤 조건에서 사는가⟫ — 「진입 ≤ 70,000원」·「RSI ≤ 30」 한 마디.
   * ★아직 사지 않은 살아 있는 줄에만★ 글자가 있고, 이미 산 줄(진입 체결가가 있는 회)·
   * 끝난 줄·칸을 안 주는 회(구버전 서버)·표에 없는 조건 이름은 ★빈 글자★ 다.
   */
  entryConditionText: string;
  /**
   * ⟪이 전략은 어디서 파는가⟫ — 「TP +2% / SL -1.5%」·「TP +2% / 보유선 -15%」 한 마디.
   * ★살아 있는 다섯에만★ 글자가 있고, 끝난 줄·자동보유선을 켠 회(엔진이 정규 매도
   * 로직을 건너뛴다)·세 칸을 다 안 주는 회(구버전 서버)는 ★빈 글자★ 다.
   */
  exitGateText: string;
  /**
   * ⟪내 돈이 한 번에 얼마 나가는가⟫ — 「100,000원」·「$1,000.00」·「3계약」·「잔고 20%」 한 마디.
   * ★살아 있는 다섯에만★ 글자가 있고, 끝난 줄·값이 0·음수인 회(서버가 `or 0` 으로
   * 내려주는 ⟪모른다⟫)는 ★빈 글자★ 다(화면이 0픽셀로 둔다).
   */
  entrySizeText: string;
  /**
   * ⟪차수를 다 채우면 내 돈이 최대 얼마 들어가는가⟫ — 「3차까지 다 채우면
   * 최대 700,000원이 들어감니다 — 1차 100,000원 · 차수마다 ×2」 한 줄.
   * ★살아 있는 다섯에만★ 글자가 있고, 단발 진입·하락 트리거가 0 인 회(엔진이
   * 2차를 안 산다)·금액이 아닌 회(계약 수·잔고 %)·끝난 줄은 ★민 글자★ 다.
   */
  dcaPlanText: string;
}

// ── 줄마다 ⟪스스로 말해야 하는 사실⟫ ──────────────────────────────────────

/**
 * strategyRowNotices — ⟪감시 중이라고 적힌 줄⟫ 이 실제로는 주문을 못 내거나,
 * 거꾸로 ⟪멈춰 있다고 믿는 줄⟫ 이 계속 주문을 시도하는 사정을 그 줄이 말하게 한다 (순수)
 *
 * ★왜 있는가(2026-10-15 에 소스로 셌다 · 추측 0건)★
 *  ⑴ ★서버는 조회마다 두 사실을 함께 내려준다★ 목록 라우트
 *    (`alpha-backend/app/api/routes/scheduled_strategy.py` `list_scheduled:1815` →
 *    `_to_dict`)가 `live_order_supported`·`live_order_notice`(`:305`·`:306`)와
 *    `instance_status`·`instance_notice`(`:325`·`:326` · `_with_instance_state:462` 가
 *    채운다)를 싣는다. 그 자리 주석이 스스로 ★「등록 시점 고지만으로는 부족하다 —
 *    나중에 목록을 다시 열어본 고객도 알아야 한다(§178)」★ 고 적어 두었다.
 *  ⑵ ★그런데 이 화면은 그 둘을 0글자로 두었다★ 「전략」 탭의 줄은 종목명과 상태
 *    글자뿐이고, 감시 상태 넷(`STRATEGY_WATCHING_STATUSES`)이면 ★초록★ 으로 적는다 —
 *    국내 선물·옵션처럼 ⟪조건이 맞아도 주문이 전송되지 않는⟫ 전략도 초록
 *    「진입 대기」 한 줄이라 ⟪곧 사줄 것⟫ 으로 읽혔다.
 *  ⑶ ★두 사실은 서로 ⟪반대 방향⟫ 이라 하나로 묶을 수 없다★
 *    · 실주문 미지원 = 어댑터가 POST 전에 돌려보낸다(`kis_derivatives_broker.py`
 *      `_LIVE_ORDER_ENABLED = False`) — 감시·기록은 돌고 ★주문만★ 안 나간다.
 *    · 인스턴스 비가동 = 고객은 ⟪멈췄다⟫ 고 읽지만 예약매매 엔진은
 *      `TradingInstance.status` 를 ★보지 않는다★ — 계속 감시하고 주문을 시도한다.
 *    ⟹ 둘이 함께 서도 중복이 아니다(PC 예약매매 패널이 이미 그렇게 세운다).
 *  ⑷ ★PC 는 이미 세 화면에서 그린다★ `alpha-desktop/src/lib/scheduledRowLiveOrder.ts`
 *    (⚠ + 서버 전문) · `ScheduledStrategyPanel.tsx` 의 `⚠ {s.instance_notice}`.
 *    ⟹ 같은 전략을 ★어느 화면으로 보느냐로 갈려 있었다★.
 *  ⑸ ★세 번째 사실 — ⟪매수정지⟫ 도 같은 응답에 실려 온다★ 같은 `_to_dict` 가
 *    `buy_halted`(`:315`)를 싣는데 이 화면은 그것도 ★0글자★ 로 두었다.
 *    그 전략은 조건이 맞아도 ⟪새로 사지 않고⟫ 물타기·남은 분할 조각도 안 나가는데
 *    줄은 초록 「진입 대기」 하나였다. ★그 사실은 재개해도 남는다★ — 백엔드 `/pause`·
 *    `/resume`·`resume_strategy_row` 가 그 칸을 ⟪안 지우고⟫ `False` 로 되돌리는 자리는
 *    `/resume-buy` 하나다(시험이 백엔드 소스를 읽어 센다). PC·폰은 이미 그 줄을
 *    그린다(`strategyRunPausedSummary.buyHaltedLineText` — 네 화면이 쓰는 한 벌).
 *
 * ★문장을 화면에서 짓지 않는다★ 전문은 ⟪서버가 쓴다⟫. 여기 적힌 기본 문장 하나는
 *  구버전 서버가 플래그만 주고 문장을 비워 보낸 회를 위한 것이고, ★PC 가 쓰는 그
 *  문장 그대로★ 다(`SCHEDULED_ROW_LIVE_ORDER_FALLBACK` · 새 낱말 0글자).
 *
 * ★모르면 말하지 않는다(§178)★ `live_order_supported` 가 `false` 가 **아닌** 모든
 *  경우(`true`·없음)는 ⟪아무 말도 안 한다⟫ — 필드를 안 주는 구버전 서버에
 *  「주문이 안 나간다」 고 단정하면 그 자체가 거짓이다. 인스턴스 쪽도 같다 —
 *  서버가 `instance_notice` 를 비워 보내면 ★한 글자도 적지 않는다★(이 화면은
 *  `instance_status` 로 사정을 ⟪짐작해 짓지⟫ 않는다).
 */

/** 목록을 훑는 눈에 걸리는 표식 — ★PC 가 쓰는 그 글자다★(새 표식 0개). */
export const STRATEGY_NOTICE_MARK = "⚠";

/**
 * 구버전 서버가 `live_order_supported: false` 만 주고 문장을 비운 회에만 쓰는
 * 기본 문장 — ★PC `SCHEDULED_ROW_LIVE_ORDER_FALLBACK` 과 한 글자도 같다★.
 */
export const STRATEGY_LIVE_ORDER_FALLBACK =
  "실주문 전송 미지원 — 주문이 나가지 않습니다.";

/**
 * 매수정지 표식 — ★PC `BUY_HALTED_BADGE`·`BUY_HALTED_LINE` 이 쓰는 그 글자다★
 * (새 표식 0개). ⚠ 와 갈라 두는 까닭은 이 사실이 ⟪장애⟫ 가 아니라
 * ⟪고객이 스스로 눌러 둔 것⟫ 이기 때문이다 — PC 가 이미 그렇게 갈라 놓았다.
 */
export const STRATEGY_BUY_HALTED_MARK = "⏸";

/**
 * 매수정지 풀이 — ★PC `BUY_HALTED_HINT` 와 한 글자도 같다★(시험이 PC 소스를 읽어 견준다).
 * 엔진이 아직 이 줄을 보고 있는 회(`pending_entry`·`entered`·`entering`·`exiting`)에 쓴다.
 */
export const STRATEGY_BUY_HALTED_HINT =
  "매수정지 — 신규매수만 차단, 매도(청산)는 계속됩니다";

/**
 * 일시정지해 둔 전략의 매수정지 풀이 — ★PC `BUY_HALTED_PAUSED_HINT` 와 한 글자도 같다★.
 * 지금은 매수·매도가 둘 다 멈춘 것이 맞으므로 「신규매수만」 이라고 쓰지 않는다 —
 * 적는 것은 ★재개 뒤의 상태★ 다(§178).
 */
export const STRATEGY_BUY_HALTED_PAUSED_HINT =
  "매수정지 — 지금은 전체 정지(일시정지)입니다. 재개하면 매도는 돌아오지만 신규매수는 계속 막혀 있습니다";

/**
 * 이 줄이 ⟪매수정지⟫ 를 적어야 하는가, 적는다면 무슨 말인가 (순수)
 *
 * ★판정을 새로 짓지 않았다 — PC `buyHaltedHintText` 의 세 갈래 그대로다★
 *  · `buy_halted` 가 ★참이 아닌⟫ 모든 회(거짓·없음·날값)는 `''` — 모르면 말하지 않는다.
 *  · `paused` 면 ⟪재개 뒤의 상태⟫ 를 적는다. ★그 사실은 재개해도 남는다★ —
 *    백엔드 `/pause`·`/resume`·`resume_strategy_row` 가 `buy_halted` 를 ⟪안 지운다⟫ 와
 *    `False` 로 되돌리는 자리가 `/resume-buy` 하나라는 사실을 시험이 백엔드 소스로 센다.
 *  · 엔진이 아직 보고 있는 넷이면 종전 풀이, 끝난 셋(`exited`·`expired`·`cancelled`)은
 *    `''`(★0픽셀★) — 지나간 일을 지금 일처럼 적지 않는다.
 */
export function strategyBuyHaltedText(
  status: string | null | undefined,
  buyHalted: unknown,
): string {
  if (buyHalted !== true) return "";
  const st = String(status ?? "").trim();
  if (st === "paused") return STRATEGY_BUY_HALTED_PAUSED_HINT;
  return (STRATEGY_WATCHING_STATUSES as readonly string[]).includes(st)
    ? STRATEGY_BUY_HALTED_HINT
    : "";
}

// ── ⟪이 전략이 언제 끝나는가⟫ ─────────────────────────────

/**
 * ⟪서버 엔진이 되돌릴 수 있는⟫ 상태 다섯 — ★PC `scheduledGroup` 의 `ACTIVE_STATUSES`
 * (`alpha-desktop/src/lib/strategyRunPausedSummary.ts:311`)와 같은 다섯이다★
 * (감시 넷 + 되돌릴 수 있는 `paused`). 끝난 셋(`exited`·`expired`·`cancelled`)은 빠진다.
 * ★새 판정 0개★ — 시험이 PC 소스를 읽어 그 다섯이 갈리지 않았음을 센다.
 */
export const STRATEGY_LIVE_STATUSES = [
  ...STRATEGY_WATCHING_STATUSES,
  "paused",
] as const;

/** 「만료」 — ★PC 목록·전략 상세·예약매매 패널·폰 카드가 쓰는 그 낱말이다★(새 낱말 0글자). */
export const STRATEGY_EXPIRES_LABEL = "만료";

/**
 * 이 줄이 ⟪언제 끝나는가⟫ 를 적는가, 적는다면 무슨 글자인가 (순수)
 *
 * ★왜 있는가(2026-10-15 에 소스로 셌다 · 추측 0건)★
 *  ⑴ ★서버는 조회마다 싣고 있었다★ 목록 라우트(`scheduled_strategy.py` `list_scheduled`
 *    → `_to_dict`)가 `"expires_at": iso(s.expires_at)`(`:318`)를 넣고 스키마에도 있다
 *    (`:219`) — ★새 조회 0회 · 새 라우트 0개★ 다.
 *  ⑵ ★등록된 전략에는 언제나 있다★ 컬럼이 `nullable=False`
 *    (`alpha-backend/app/models/models.py:691` — 등록 시점 + N일).
 *  ⑶ ★그런데 이 화면은 0글자로 두었다★ `grep -rn "expires_at" alpha-web-trading/src`
 *    의 한 건은 ⟪로그인 토큰 만료⟫ 키(`lib/auth.ts:18`)이고 ★전략 유효기간을 읽는
 *    자리는 0건★ 이었다 — 같은 전략을 PC 세 화면(「전략」 목록 ·
 *    전략 상세 · 예약매매 패널)·폰 카드에서 보면 「만료 09/30 15:30 KST」 가 서는데
 *    ★웹으로 보면 ⟪언제까지 도는 전략인지⟫ 를 읽을 자리가 0곳★ 이었다.
 *  ⑷ ★그 날이 와도 청산 사유 열은 0글자다(2026-10-15 에 쟀다)★ 엔진의 그 자리
 *    (`scheduled_strategy_engine.py:4301`)는 `status = "expired"` 만 적고
 *    `exit_reason` 을 ★한 글자도 안 적는다★ — `license_service.py:273` →
 *    `exit_reason='expired'` 는 ⟪계정 잠금⟫ 갈래의 말이고 이 날짜와 무관하다.
 *    ⇒ ⟪그 날이 오기 전에⟫ 그 날을 말하는 자리는 ★이 줄뿐이다★.
 *
 * ★살아 있는 전략에만 적는다★ 판정은 위 `STRATEGY_LIVE_STATUSES` 하나이고 PC 와
 *  같은 다섯이다 — 청산·만료·취소된 줄에 「만료 …」 를 적으면 ⟪아직 남은 날이
 *  있는 것⟫ 처럼 읽히는데, 그 줄에는 같은 자리의 상황 글자(「만료」·「취소」)가
 *  이미 선다.
 *
 * ★모르면 침묵하고, 못 읽으면 서버 글자를 그대로 둔다(§178)★ 값이 없는 옛 행은
 *  ★빈 글자★ 다 — ★폰의 `-` 를 베끼지 않았다★(`-` 는 ⟪만료가 없다⟫ 로 읽히는데
 *  컬럼이 `nullable=False` 라 그것은 사실이 아니다). 날짜로 못 읽히면 원문 그대로다
 *  (`kstShortStampOrRaw`).
 *
 * ★꼴을 이 자리에서 짓지 않는다★ `lib/kstStamp` 한 벌을 그대로 부른다 — 그 한 벌이
 *  PC `scheduledExpiresLabel` 과 같은 규약이라 ★두 기기가 같은 시각을 같은 글자로★
 *  적는다(시험이 PC 소스를 읽어 견준다).
 */
export function strategyExpiresText(
  status: string | null | undefined,
  expiresAt: unknown,
): string {
  const st = String(status ?? "").trim();
  if (!(STRATEGY_LIVE_STATUSES as readonly string[]).includes(st)) return "";
  return kstShortStampOrRaw(typeof expiresAt === "string" ? expiresAt : null);
}

// ── ⟪만료됐는데 보유 중⟫ — 추가 매수는 더 나가지 않는다 ───────────────────

/**
 * 유효기간이 지난 뒤에도 ★보유분을 들고 살아 있는★ status 셋 — 엔진의
 * `ACTIVE_STATUSES`(`scheduled_strategy_engine.py:72`)에서 `pending_entry` 를 뺀 그
 * 집합이고 ★PC `scheduledExpiredHolding.ts` 의 `HOLDING_STATUSES` 와 같은 셋★ 이다
 * (새 판정 0개 · 시험이 PC 소스를 읽어 견준다).
 */
export const STRATEGY_HOLDING_STATUSES = ["entered", "entering", "exiting"] as const;

/** `[paused_from=X]` 마커 — 백엔드 `scheduled_resume_target`·PC `PAUSED_FROM` 과 같은 꼴. */
const STRATEGY_PAUSED_FROM = /\[paused_from=(\w+)\]/;

/**
 * 이 전략을 재개하면 ⟪어느 status 로 돌아가는가⟫ — 백엔드
 * `scheduled_resume_target`(`scheduled_strategy_engine.py:1995`)·PC
 * `scheduledPausedResumeTarget`(`alpha-desktop/src/lib/scheduledPausedExpiry.ts:73`)
 * 과 ★같은 규칙★ 이다(새 판정 0개 · 시험이 두 소스를 읽어 견준다).
 *
 * 마커가 없으면 ★보유 여부로 보정한다★ — 무조건 ⟪진입 대기⟫ 로 돌리면 이미 사 둔
 * 포지션을 ⟪매수가 막힌 줄⟫ 에서 빼 버린다(백엔드가 그렇게 적어 둔 그대로다).
 */
export function strategyPausedResumeTarget(
  note: unknown,
  entryFillQty: unknown,
): "pending_entry" | "entered" {
  const m = STRATEGY_PAUSED_FROM.exec(typeof note === "string" ? note : "");
  if (m && (m[1] === "pending_entry" || m[1] === "entered")) return m[1];
  const qty =
    typeof entryFillQty === "number" && Number.isFinite(entryFillQty) ? entryFillQty : 0;
  return qty > 0 ? "entered" : "pending_entry";
}

/**
 * 이 줄이 ⟪유효기간이 지났는데 보유 중⟫ 을 적는가, 적는다면 무슨 말인가 (순수)
 *
 * ★왜 있는가(2026-10-15 에 소스로 셌다 · 추측 0건)★
 *  ⑴ ★엔진의 자동 만료 문은 ⟪진입 전⟫ 에만 열린다★ `scheduled_strategy_engine.py:4296`
 *    은 `now >= expires_at and strategy.status == "pending_entry"` 인 회에만
 *    `status = "expired"` 를 적는다 ⇒ ★진입한 전략은 유효기간이 지나도 status 가
 *    안 바뀐다★(`entered`·`entering`·`exiting` 이 그대로 `ACTIVE_STATUSES` · `:72`).
 *  ⑵ ★그 회에 엔진은 매수를 전부 막는다★ `_expired_blocks_buy`(`:2133`)가
 *    진입(`:2335`)·차수 추가매수(`:3128`)·분할매수(`:3620`) ★세 자리★ 에 걸린다.
 *  ⑶ ★그래서 이 탭이 거짓말을 했다★ 바로 위 줄의 「만료 09/30 15:30 KST」
 *    (조각 `ᵈʳᵛ-ᵉˣᵖᵃᵗˡˢᵗ ㊃` · `40a5ffef9`)가 ⟪이미 지난 시각⟫ 을 멀쩡한 앞날처럼
 *    적었고, 상태 글자는 초록 「진입 완료」·「분할매수 중」 하나였다 — 고객은
 *    ⟪남은 조각이 나갈 것⟫ 으로 읽고 그 돈을 묶어 둔다.
 *  ⑷ ★PC 세 화면·폰 네 자리는 이미 이 줄을 그린다★
 *    `alpha-desktop/src/lib/scheduledExpiredHolding.ts`(조각 `ᵈʳᵛ-ᵉˣᵖᵃᵗˡˢᵗ ㊅` ·
 *    `2ec95bc87`) ⇒ 같은 전략을 ★웹으로 보느냐로 갈려 있었다★.
 *
 * ★말하는 집합을 엔진이 막는 집합과 같게 둔다★ 보유분을 든 셋
 * (`STRATEGY_HOLDING_STATUSES`) + `paused` 중 ★재개 자리가 `entered` 인 회만★ 이다.
 * `pending_entry`(멈추지 않은) 는 ★0글자★ 다 — 그 회는 엔진이 다음 평가에
 * `expired` 로 바꾼다(위 ⑴). 지나가는 한 틱을 경고로 적지 않는다.
 *
 * ★문장을 새로 짓지 않았다★ 낱말은 엔진의 `_expired_blocks_buy` 가 제 점검 사유에
 * 적는 그 말이고, PC 한 벌이 내는 글자와 ★한 글자도 다르지 않다★(새 어휘 0단어 ·
 * 시험이 PC 소스를 읽어 견준다).
 *
 * ★모르면 말하지 않는다(§178)★ `expires_at` 이 없거나 날짜로 안 읽히면 ★빈 글자★ 다 —
 * ★여기에는 ⟪원문 폴백⟫ 을 두지 않았다★ 이 줄은 ⟪그 시각이 이미 지났다⟫ 는 ★판정★
 * 이라 날짜로 읽히지 않는 값으로는 셀 수가 없다(위 「만료 …」 한 줄은 읽기만 하므로
 * 원문을 남긴다 — 둘이 다른 까닭이다).
 *
 * ★값을 바꾸지 않는다★ 이 한 벌은 ★문장만★ 만든다 — 단추를 잠그지도, 전략을
 * 세우지도 않는다. 막는 것은 엔진이고 이 줄은 그 사실을 옮긴다.
 *
 * @param now 재는 때. 안 넘기면 지금.
 */
export function strategyExpiredHoldingText(raw: unknown, now?: Date | number): string {
  if (!raw || typeof raw !== "object") return "";
  const o = raw as Record<string, unknown>;
  const st = typeof o.status === "string" ? o.status.trim() : "";
  const holding =
    (STRATEGY_HOLDING_STATUSES as readonly string[]).includes(st) ||
    (st === "paused" &&
      strategyPausedResumeTarget(o.note, o.entry_fill_qty) === "entered");
  if (!holding) return "";
  const expiresAt = typeof o.expires_at === "string" ? o.expires_at : null;
  const exp = parseServerInstant(expiresAt);
  if (!exp) return "";
  //: 꼴은 `lib/kstStamp` 한 벌 몫이다 — 이 자리에서 시각을 짓지 않는다.
  const stamp = kstShortStamp(expiresAt);
  if (!stamp) return "";
  const at = now === undefined ? Date.now() : now instanceof Date ? now.getTime() : now;
  if (!Number.isFinite(at)) return "";
  if (exp.getTime() > at) return "";
  return (
    `⏰ 유효기간이 지났습니다(만료 ${stamp}) — 추가 매수(진입·물타기·분할매수)는 ` +
    "더 나가지 않습니다. 보유분의 손절·익절은 계속 관리합니다."
  );
}

// ── ⟪정말 샀는가⟫ — 증권사가 접수만 한 진입 ───────────────────────────────

/** 접수만 확인된 회의 꼬리말 — ★PC `entryFillPending.ts` 와 같은 글자★. */
export const STRATEGY_ENTRY_FILL_PENDING_HINT = "(체결 확인 중)";

/** 체결은 확인됐고 ⟪가격만⟫ 모르는 회의 꼬리말 — ★PC 와 같은 글자★. */
export const STRATEGY_ENTRY_FILL_PRICE_ONLY_HINT = "(체결가 확인 중)";

/**
 * 확정 전인데도 ⟪체결 사실은 확인된⟫ 출처 셋 — ★PC
 * `ENTRY_FILL_QTY_CONFIRMED_SOURCES` 와 같은 셋★ 이다(새 판정 0개 · 시험이 PC
 * 소스를 읽어 견준다). 셋 다 엔진에서 `OrderExecution.status='filled'` 를 거친다.
 */
export const STRATEGY_ENTRY_FILL_QTY_CONFIRMED_SOURCES = [
  "broker",
  "balance",
  "reconcile",
] as const;

/**
 * 이 줄의 ⟪상태 글자⟫ 가 진입을 말하는 회 — 보유분을 든 셋에서 `exiting` 을 뺀 둘 +
 * ★재개 자리가 `entered` 인 `paused`★ 다.
 *
 * ★`exiting` 을 뺀 까닭을 적는다(§178)★ 그 줄의 상태 글자는 「분할매도 중」 —
 * ⟪파는 쪽⟫ 을 말한다. 그 뒤에 「(체결 확인 중)」 을 붙이면 고객은 ⟪매도 체결⟫ 을
 * 기다리는 말로 읽는데, 그것은 ★다른 칸★(`exit_fill_confirmed`)이고 PC·폰은 그 칸을
 * 따로 적는다(`scheduledExitPending.ts`). 이 자리에서 두 사실을 한 낱말로 뭉개지
 * 않는다 — 청산 쪽은 별개 조각이다.
 */
export const STRATEGY_ENTRY_FILL_STATUSES = ["entered", "entering"] as const;

/**
 * 이 줄이 ⟪진입이 아직 체결로 확인되지 않았다⟫ 를 상태 글자 옆에 적을 것인가,
 * 적으면 무슨 말인가 (순수)
 *
 * ★왜 있는가(2026-10-17 에 소스로 셌다 · 추측 0건)★
 *  ⑴ ★서버는 조회마다 두 칸을 함께 싣고 있었다★ 목록 라우트
 *    (`alpha-backend/app/api/routes/scheduled_strategy.py` `_to_dict`)가
 *    `entry_fill_confirmed`(`:297`)와 `entry_fill_source`(`:299`)를 싣는다
 *    (★새 조회 0회 · 새 라우트 0개★).
 *  ⑵ ★그런데 이 화면은 그 둘을 0글자로 두었다★ `grep "entry_fill_confirmed"
 *    alpha-web-trading/src` 가 ★0건★ 이었고, 줄은 `status` 하나로 초록
 *    「진입 완료」·「분할매수 중」 을 ★사실로 단정★ 했다.
 *  ⑶ ★그 회에 서버가 말하는 사실은 다르다★ 실전 엔진은 매수 주문이 ⟪접수(ack)만⟫
 *    된 회에도 행을 진입으로 적고 `entry_fill_price` 에 ★그 시점 현재가를 가정한
 *    값★ 을 넣는다 — `entry_fill_confirmed = False` · `entry_fill_source =
 *    'assumed_ack'`(`scheduled_strategy_engine.py` `_fill_confirmation`).
 *    ⟹ 지정가가 안 닿았으면 ★한 주도 안 산★ 상태인데 웹은 「진입 완료」 라 적었다.
 *  ⑷ ★그래서 무엇이 위험한가★ ⟪안 샀다⟫ 를 ⟪샀다⟫ 로 읽은 고객은 그 가정 가격을
 *    평단으로 믿는다. 거꾸로 ⟪샀다⟫ 를 보고 증권사 앱에서 한 번 더 사면
 *    ★실자금 이중매수★ 다 — 이 저장소가 가장 무겁게 보는 사고다.
 *  ⑸ ★PC·폰은 이미 갈라 적는다★ `alpha-desktop/src/lib/entryFillPending.ts` ·
 *    폰 사본 ⇒ 같은 전략을 ★웹으로 보느냐로 갈려 있었다★.
 *  ⑹ ★확정 전인데 ⟪산 것은 아는⟫ 갈래가 셋 있다★ `broker`·`balance`·`reconcile` —
 *    그 셋에서 모르는 것은 ★체결가 하나★ 라 꼬리말이 다르다(위 두 상수).
 *
 * ★새 낱말 0글자★ 두 꼬리말은 PC 가 2026-10 부터 쓰는 그 글자다.
 *
 * ★모르면 말하지 않는다(§178)★ `entry_fill_confirmed` 가 `false` 가 **아닌** 회
 * (`true`·안 주는 구버전 서버)는 ★0글자★ 다 — 「0개」 와 「모른다」 를 가를 근거가
 * 없다(PC 한 벌이 적어 둔 그 까닭 그대로다).
 *
 * ★값을 바꾸지 않는다★ 이 한 벌은 ★글자만★ 만든다 — 단추를 잠그지도, 수를
 * 고치지도 않는다.
 */
export function strategyEntryFillHint(raw: unknown): string {
  if (!raw || typeof raw !== "object") return "";
  const o = raw as Record<string, unknown>;
  if (o.entry_fill_confirmed !== false) return "";
  const st = typeof o.status === "string" ? o.status.trim() : "";
  const entrySide =
    (STRATEGY_ENTRY_FILL_STATUSES as readonly string[]).includes(st) ||
    (st === "paused" &&
      strategyPausedResumeTarget(o.note, o.entry_fill_qty) === "entered");
  if (!entrySide) return "";
  const src = typeof o.entry_fill_source === "string" ? o.entry_fill_source.trim() : "";
  return (STRATEGY_ENTRY_FILL_QTY_CONFIRMED_SOURCES as readonly string[]).includes(src)
    ? STRATEGY_ENTRY_FILL_PRICE_ONLY_HINT
    : STRATEGY_ENTRY_FILL_PENDING_HINT;
}

// ── ⟪정말 팔렸는가⟫ — 증권사가 접수만 한 청산 ─────────────────────────────

/**
 * 청산이 ⟪아직 체결로 확인되지 않은⟫ 회의 꼬리말 — ★PC·폰
 * `scheduledExitPending.EXIT_PNL_UNCONFIRMED_NOTE` 의 ⟪앞토막 그대로⟫★ 다
 * (「청산 체결 확인 중」 · 새 어휘 0단어 · 시험이 PC 소스를 읽어 견준다).
 *
 * ★뒷토막을 떼어 낸 까닭을 적는다(§178)★ PC·폰의 그 문장은 「… — 확정되면 이
 * 실현손익이 바뀔 수 있습니다.」 로 이어진다 — 그 둘은 ⟪실현손익을 수로 찍는 자리⟫
 * 옆이라 그 약속을 지킬 수 있다. 이 꼬리말을 세우던 2026-10-17 아침까지 ★이 탭에는
 * 실현손익을 적는 자리가 0곳★ 이었다 ⇒ 바뀔 수 없는 수를 가리켜 「바뀔 수 있습니다」
 * 라 적으면 ⟪없는 수⟫ 를 가리키는 말이 되므로 앞토막만 썼다.
 *
 * ★그 뒤로 바뀐 것 — 같은 날 `strategyRealizedPnlText` 가 그 수를 세웠다★ 이제
 * 뒷토막이 가리킬 수가 ⟪바로 아래 줄⟫ 에 있고, 그 한 벌이
 * `STRATEGY_REALIZED_PNL_UNCONFIRMED_TAIL` 로 ★그 뒷토막만★ 붙인다.
 * ⟹ PC·폰의 한 문장이 이 탭에서는 ★두 줄로 나뉘어★ 서고, 같은 말을 두 번 하지
 * 않는다(앞토막은 이 상수 · 뒷토막은 그 한 벌).
 */
export const STRATEGY_EXIT_FILL_PENDING_HINT = "(청산 체결 확인 중)";

/**
 * 매도는 체결됐고 ⟪가격만⟫ 모르는 회의 꼬리말 — ★PC·폰
 * `EXIT_PRICE_ONLY_UNCONFIRMED_NOTE` 의 앞토막 그대로★ 다(「청산 체결가 확인 중」).
 * 모르는 것을 ★이름으로★ 부른다(「체결」 → 「체결가」).
 */
export const STRATEGY_EXIT_FILL_PRICE_ONLY_HINT = "(청산 체결가 확인 중)";

/**
 * 확정 전인데도 ⟪매도 체결 사실은 확인된⟫ 출처 둘 — ★PC
 * `EXIT_FILL_QTY_CONFIRMED_SOURCES` 와 같은 둘★ 이다(새 판정 0개 · 시험이 PC
 * 소스를 읽어 견준다). 둘 다 엔진에서 `OrderExecution.status='filled'` 를 거친다.
 *
 * ★진입 쪽(셋)보다 하나 적은 까닭★ `balance`(잔고 교차확인)는 엔진에서
 * ★`BUY` + `boundary=='entry'` 에만★ 걸려(`scheduled_strategy_engine.py`
 * `:1477`~`:1480`) 청산에는 ★0회★ 다 — PC 머리말이 세어 둔 그대로다.
 */
export const STRATEGY_EXIT_FILL_QTY_CONFIRMED_SOURCES = ["broker", "reconcile"] as const;

/**
 * 이 줄의 ⟪상태 글자⟫ 가 청산을 ★사실로 단정하는★ 회 — `exited` 하나다.
 *
 * ★`exiting`(「분할매도 중」)을 뺀 까닭을 적는다(§178 · 엔진 소스로 셌다)★
 * 엔진이 이 두 칸에 글자를 적는 자리는 ★셋뿐★ 이고
 * (`grep -n "exit_fill_confirmed" app/engine/scheduled_strategy_engine.py` ⇒
 * `:956`(체결 확정 되쓰기) · `:2721`(전량 청산) · `:3546`(자동보유선 계단 종료)),
 * 셋 다 ⟪행이 `exited` 로 닫히는 회⟫ 다. ⟹ `exiting` 줄의 `exit_fill_confirmed`
 * 는 ⟪아직 아무도 안 적은 기본값(`models.py:648` `default=False`)⟫ 일 수 있어
 * ★「확인 중」 과 「안 적었다」 를 가를 근거가 0개★ 다 — 모르는 것을 말하지 않는다.
 * ★PC 가 고른 자리와도 같다★ `alpha-desktop/src/components/trading/StrategyPanel.tsx`
 * 가 `status === 'exited'` 에만 그 고지를 띄운다(시험이 그 소스를 읽어 견준다).
 */
export const STRATEGY_EXIT_FILL_STATUSES = ["exited"] as const;

/**
 * 이 줄이 ⟪청산이 아직 체결로 확인되지 않았다⟫ 를 상태 글자 옆에 적을 것인가,
 * 적으면 무슨 말인가 (순수)
 *
 * ★왜 있는가(2026-10-17 에 소스로 셌다 · 추측 0건)★
 *  ⑴ ★서버는 조회마다 두 칸을 함께 싣고 있었다★ 목록 라우트
 *    (`alpha-backend/app/api/routes/scheduled_strategy.py` `_to_dict`)가
 *    `exit_fill_confirmed`(`:298`)와 `exit_fill_source`(`:300`)를 줄마다 싣는다
 *    (★새 조회 0회 · 새 라우트 0개★).
 *  ⑵ ★그런데 이 화면은 그 둘을 0글자로 두었다★ `grep -rn "exit_fill_confirmed"
 *    alpha-web-trading/src` 가 ★주석 1건 · 읽는 자리 0건★ 이었고, 끝난 줄은
 *    「청산 완료」 한 글자로 ⟪판 것⟫ 을 사실로 단정했다.
 *  ⑶ ★그 회에 서버가 말하는 사실은 다르다★ 실전 엔진은 매도 주문이 ⟪접수(ack)만⟫
 *    된 회에도 행을 청산으로 닫고 `exit_fill_price` 에 ★그 시점 현재가를 가정한
 *    값★ 을 넣는다 — `exit_fill_confirmed = False` · `exit_fill_source =
 *    'assumed_ack'`(`scheduled_strategy_engine.py` `_fill_confirmation`).
 *    ⟹ 지정가가 안 닿았으면 ★한 주도 안 판★ 상태인데 이 탭은 「청산 완료」 였다.
 *  ⑷ ★그래서 무엇이 위험한가★ ⟪안 팔렸다⟫ 를 ⟪팔았다⟫ 로 읽은 고객은 ★아직 열려
 *    있는 포지션★ 을 끝난 매매로 치고 손절·익절을 안 지켜본다. 거꾸로 ⟪이미 팔린
 *    회⟫(아래 ⑸)에 「확인 중」 만 보고 증권사 앱에서 한 번 더 팔면 없는 수량을
 *    파는 주문이거나 ★반대 포지션이 열린다★ — 진입 쪽 꼬리말이 막은 ⟪실자금
 *    이중주문⟫ 의 청산 방향 짝이다(PC `scheduledExitPending.ts` 머리말).
 *  ⑸ ★확정 전인데 ⟪판 것은 아는⟫ 갈래가 둘 있다★ `broker`·`reconcile` — 그 둘에서
 *    모르는 것은 ★체결가 하나★ 라 꼬리말이 다르다(위 두 상수).
 *  ⑹ ★PC·폰은 이미 갈라 적는다★ `alpha-desktop/src/lib/scheduledExitPending.ts` ·
 *    폰 사본(2026-09-26 · 2026-10-15) ⇒ 같은 전략을 ★웹으로 보느냐로 갈려 있었다★.
 *
 * ★새 낱말 0글자★ 두 꼬리말은 PC·폰이 쓰는 두 문장의 ⟪앞토막 그대로⟫ 다.
 *
 * ★모르면 말하지 않는다(§178)★ `exit_fill_confirmed` 가 `false` 가 **아닌** 회
 * (`true`·안 주는 구버전 서버)는 ★0글자★ 다.
 *
 * ★값을 바꾸지 않는다★ 이 한 벌은 ★글자만★ 만든다 — 단추를 잠그지도, 수를
 * 고치지도 않는다.
 */
export function strategyExitFillHint(raw: unknown): string {
  if (!raw || typeof raw !== "object") return "";
  const o = raw as Record<string, unknown>;
  if (o.exit_fill_confirmed !== false) return "";
  const st = typeof o.status === "string" ? o.status.trim() : "";
  if (!(STRATEGY_EXIT_FILL_STATUSES as readonly string[]).includes(st)) return "";
  const src = typeof o.exit_fill_source === "string" ? o.exit_fill_source.trim() : "";
  return (STRATEGY_EXIT_FILL_QTY_CONFIRMED_SOURCES as readonly string[]).includes(src)
    ? STRATEGY_EXIT_FILL_PRICE_ONLY_HINT
    : STRATEGY_EXIT_FILL_PENDING_HINT;
}

// ── ⟪그래서 얼마를 벌었는가⟫ — 끝난 줄의 실현손익 ─────────────────────────

/**
 * 끝난 줄의 손익 칸 이름 — ★PC `StrategyRunList.tsx` 가 그 칸에 적는 그 낱말이다★
 * (「실현손익」 · 새 낱말 0글자 · 시험이 PC 소스를 읽어 견준다).
 */
export const STRATEGY_REALIZED_PNL_LABEL = "실현손익";

/**
 * 그 수가 ⟪아직 확정이 아닌⟫ 회의 꼬리말 — ★PC·폰 두 문장의 ⟪뒷토막 그대로⟫★ 다
 * (`scheduledExitPending.EXIT_PNL_UNCONFIRMED_NOTE` ·
 * `EXIT_PRICE_ONLY_UNCONFIRMED_NOTE` ★둘 다 이 한 문장으로 끝난다★ — 그래서
 * 갈래를 가르지 않는다 · 새 어휘 0단어 · 시험이 PC 소스를 읽어 견준다).
 *
 * ★앞토막은 여기서 다시 적지 않는다★ 「청산 체결 확인 중」·「청산 체결가 확인 중」
 * 은 ★바로 위 상태 줄★ 이 이미 적는다(`strategyExitFillHint` · 2026-10-17).
 * 같은 자리에서 두 줄이 같은 말을 두 번 하지 않는다.
 *
 * ★이 꼬리말은 2026-10-17 까지 ⟪붙일 수 없었다⟫★ 그 날 `STRATEGY_EXIT_FILL_PENDING_HINT`
 * 머리말이 까닭을 적어 두었다 — 「이 탭에는 실현손익을 적는 자리가 0곳이다 ⇒ 바뀔 수
 * 없는 수를 가리켜 『바뀔 수 있습니다』 라 적으면 ⟪없는 수⟫ 를 가리키는 말이 된다」.
 * ★이 한 벌이 그 수를 세우면서 그 말이 가리킬 자리가 생겼다★ 이다.
 */
export const STRATEGY_REALIZED_PNL_UNCONFIRMED_TAIL =
  "확정되면 이 실현손익이 바뀔 수 있습니다.";

/**
 * 이 줄이 ⟪그래서 얼마를 벌었는가⟫ 를 적을 것인가, 적으면 무슨 말인가 (순수)
 *
 * ★왜 있는가(2026-10-17 에 소스로 셌다 · 추측 0건)★
 *  ⑴ ★서버는 조회마다 두 칸을 함께 싣고 있었다★ 목록 라우트
 *    (`alpha-backend/app/api/routes/scheduled_strategy.py` `_to_dict`)가
 *    `realized_pnl`(`:316`)·`realized_pnl_pct`(`:317`)를 줄마다 싣는다
 *    (★새 조회 0회 · 새 라우트 0개 · 백엔드 0파일★ — 이웃 줄들이 쓰는 ⟪같은 응답⟫).
 *  ⑵ ★그런데 이 화면은 그 둘을 0글자로 두었다★ `grep -rn "realized_pnl"
 *    alpha-web-trading/src` 가 이 탭에서 ★0건★ 이었다(다른 화면의
 *    `unrealizedPnl`·`profitHistoryShape` 는 선물 잔고·수익 이력 쪽이다).
 *    ⇒ 끝난 줄은 「청산 완료 · 목표가 도달」 까지만 적고 ⟪그래서 얼마⟫ 는
 *    ★가릴 길이 0곳★ 이었다 — PC 두 화면(`StrategyRunList`·
 *    `ScheduledStrategyPanel`)은 같은 칸을 진작부터 두 수로 찍는다.
 *  ⑶ ★PC 와 같은 자리에만 적는다★ `s.status === 'exited'` ★하나★ 다
 *    (`StrategyRunList.tsx:1256`) — 이 파일의 `STRATEGY_EXIT_FILL_STATUSES`
 *    와 ⟪같은 한 벌⟫ 이라 꼬리말과 수가 서는 회가 어긋나지 않는다.
 *
 * ★두 수가 ⟪다 0⟫ 인 회는 0픽셀이다(§178 · 지어내지 않는다)★ 모델이
 *  `realized_pnl = Column(Float, default=0.0)`(`models/models.py:631`)이고
 *  라우트가 `s.realized_pnl or 0` 로 다시 접으므로 ★⟪진짜 본전 청산⟫ 과
 *  ⟪엔진이 아직 안 적은 행⟫ 을 가를 근거가 이 화면에 0개★ 다 — 「+0원」 을
 *  적으면 ⟪본전이었다⟫ 를 사실로 단정하는 것이다. 둘 중 하나라도 0이 아니면
 *  ⟪엔진이 적었다⟫ 가 확실하므로 그 회에만 적는다.
 *
 * ★표기를 새로 만들지 않는다★ 금액은 이 파일의 `strategyPlanMoneyText` 한 벌이고
 *  (PC `paperMoney` 의 그 규약 — 달러 두 자리·`$` · 원화 반올림·`원`), 부호와
 *  수익률 꼴은 PC `scheduledPnlText`·`StrategyRunList` 의 그 두 줄 그대로다
 *  (`pnl >= 0 ? '+' : '-'` · `pct.toFixed(2)`). ★자산군을 안 보면 안 된다★
 *  `realized_pnl` 은 정산 통화 그대로 쌓여서(미국주식=USD · 글로벌 현물/선물=USDT)
 *  「원」 을 붙이면 $50 을 50원이라 말하는 것이다(PC 머리말이 센 그 사고).
 *
 * ★값을 바꾸지 않는다★ 이 한 벌은 ★글자만★ 만든다 — 수를 다시 셈하지도,
 *  단추를 잠그지도 않는다.
 */
export function strategyRealizedPnlText(raw: unknown): string {
  if (!raw || typeof raw !== "object") return "";
  const o = raw as Record<string, unknown>;
  const st = typeof o.status === "string" ? o.status.trim() : "";
  if (!(STRATEGY_EXIT_FILL_STATUSES as readonly string[]).includes(st)) return "";

  const pnl = o.realized_pnl;
  const pct = o.realized_pnl_pct;
  // ★`Number()` 로 접지 않는다★ `null`·`""` 가 ★0★ 으로 접히면 ⟪서버가 안 준 회⟫ 가
  //   ⟪0원 벌었다⟫ 로 둔갑한다 — 구버전 서버·깨진 값은 ★0글자★ 다(§178).
  if (typeof pnl !== "number" || !Number.isFinite(pnl)) return "";
  if (typeof pct !== "number" || !Number.isFinite(pct)) return "";
  if (pnl === 0 && pct === 0) return "";

  const amount = `${pnl >= 0 ? "+" : "-"}${strategyPlanMoneyText(
    Math.abs(pnl),
    o.asset_class,
  )}`;
  const rate = `${pct >= 0 ? "+" : ""}${pct.toFixed(2)}%`;
  const head = `${STRATEGY_REALIZED_PNL_LABEL} ${amount} (${rate})`;

  // ★확정 전이면 그 사실을 수 옆에 적는다★ 확정된 회·안 주는 구버전 서버는 0글자다.
  return o.exit_fill_confirmed === false
    ? `${head} — ${STRATEGY_REALIZED_PNL_UNCONFIRMED_TAIL}`
    : head;
}

// ── ⟪그 돈이 누구 돈인가⟫ — 신용융자로 사는 전략 ─────────────────────────

/** 폰 등록 폼 스위치 제목 그대로 — ★PC `creditStrategyNote.ts` 와 같은 글자★. */
export const STRATEGY_CREDIT_LABEL = "신용융자 매수 (레버리지)";

/** 폰 등록 폼 스위치 경고 그대로 — ★PC 와 같은 글자★(⚠️ 는 화면이 붙인다). */
export const STRATEGY_CREDIT_RISK =
  "증거금 대비 초과 매수 — 손실 확대 위험. 실계좌 신용약정 필요";

/** 줄 앞에 서는 기호 — ★PC 목록 배지·PC 예약매매 패널·폰 카드가 쓰는 그 기호★. */
export const STRATEGY_CREDIT_MARK = "⚠️";

/**
 * 이 줄이 ⟪빌린 돈으로 산다⟫ 를 적는가, 적는다면 무슨 글자인가 (순수)
 *
 * ★왜 있는가(2026-10-16 에 소스로 셌다 · 추측 0건)★
 *  ⑴ ★엔진은 그 값으로 실제 신용융자 매수 주문을 낸다★
 *    `scheduled_strategy_engine.py` 세 자리가 `credit=bool(getattr(strategy,
 *    "use_credit", False))` 를 어댑터에 그대로 넘긴다.
 *  ⑵ ★서버는 조회마다 싣고 있었다★ 목록 라우트(`scheduled_strategy.py` `_to_dict`)가
 *    `"use_credit": getattr(s, "use_credit", False)` 를 넣는다 — ★새 조회 0회 ·
 *    새 라우트 0개★ 다(이 탭이 「만료 …」·⏰ 줄에 쓰는 ⟪같은 응답⟫ 이다).
 *  ⑶ ★그런데 이 화면은 0글자로 두었다★
 *    `grep -rn "use_credit\|신용융자" alpha-web-trading/src` 가 ★0건★ 이었다 —
 *    같은 전략을 PC 세 화면(「전략」 목록 · 전략 상세 · 예약매매 패널)·폰 카드에서
 *    보면 「⚠️ 신용융자 …」 가 서는데 ★웹으로 보면 ⟪그 돈이 빌린 돈인지⟫ 를 읽을
 *    자리가 0곳★ 이었다. 신용융자는 이자가 붙고 반대매매가 걸린다.
 *
 * ★살아 있는 전략에만 적는다★ 판정은 위 `STRATEGY_LIVE_STATUSES` ★그 하나★ 이고
 *  PC `creditStrategyBadgeText` 의 문(`scheduledGroup(...) === 'active'`)과 같은
 *  다섯이다(새 판정 0개 · 시험이 PC 소스를 읽어 견준다). ★일시정지에도 적는다★ —
 *  멈춰 둬도 빌린 돈으로 산 주식은 그대로 남아 이자가 붙고 반대매매 위험도 그대로다.
 *  끝난 셋(청산·만료·취소)에는 ★0글자★ 다 — 더 살 것이 없어 「매수」 를 앞날의
 *  이야기로 적으면 거짓이다.
 *
 * ★모르면 침묵한다(§178)★ 구버전 서버는 이 칸을 안 준다(`undefined`) — 그 회는
 *  ★아무 말도 하지 않는다★. `false` 로 가정해 「현금 매수」 라고 적으면 그것이 단정이다.
 *  `true`(boolean)만 참으로 본다 — `"true"`·`1`·`{}` 는 참이 아니다(PC 와 같은 잣대).
 *
 * ★이자율·기간·반대매매 시점을 0글자 쓴다★ 백엔드가 한 칸도 안 싣는다.
 * ★자산군으로 거르지 않는다★ 저장된 값은 폼이 보낸 그대로이고 엔진도 자산군을 다시
 *  보지 않는다 — 화면이 「주식이 아니니 신용이 아닐 것」 이라고 고쳐 읽으면 실제로
 *  신용으로 나가는 회를 숨긴다.
 */
export function strategyCreditText(
  status: string | null | undefined,
  useCredit: unknown,
): string {
  if (useCredit !== true) return "";
  const st = String(status ?? "").trim();
  if (!(STRATEGY_LIVE_STATUSES as readonly string[]).includes(st)) return "";
  return `${STRATEGY_CREDIT_MARK} ${STRATEGY_CREDIT_LABEL} — ${STRATEGY_CREDIT_RISK}`;
}

// ── ⟪이 전략은 어떻게 파는가⟫ — 청산 주문이 시장가인가 지정가인가 ────────

/** 전략마켓 상세 표의 그 행 이름 그대로 — ★PC·폰 `exitOrderTypeSaved.ts` 와 한 글자도 같다★. */
export const STRATEGY_EXIT_ORDER_TYPE_LABEL = "청산 주문";

/** 그 표의 값 칸 그대로 — ★PC·폰 `marketExitRowVerdict` 의 `limit` 값★(새 낱말 0글자). */
export const STRATEGY_EXIT_ORDER_LIMIT_VALUE = "지정가 (체결되지 않을 수 있음)";

/** 그 행 밑 고지 그대로 — ★PC·폰 한 벌과 한 글자도 같다★(시험이 두 소스를 읽어 견준다). */
export const STRATEGY_EXIT_ORDER_LIMIT_NOTE =
  "이 전략은 청산 주문을 시장가로 던지지 않고 그 시점의 조회가에 지정가로 걸어 둡니다 — 가격이 그 아래로 지나가면 체결되지 않고 보유가 그대로 남습니다. 익절·손절·트레일링·보유선·절반매도·자동보유선·분할매도·종가매도 청산이 모두 이 방식으로 나갑니다.";

/**
 * 줄 앞에 서는 기호 — ★새 표식 0개★. PC 예약매매 패널·PC 전략 상세가 이 줄에 붙이는
 * 그 기호이고, 바로 아래 설 수 있는 신용융자 줄이 쓰는 그것과 ★같은 하나★ 다.
 */
export const STRATEGY_EXIT_ORDER_MARK = STRATEGY_CREDIT_MARK;

/**
 * 이 줄이 ⟪청산 주문이 지정가다⟫ 를 적는가, 적는다면 무슨 글자인가 (순수)
 *
 * ★왜 있는가(2026-10-17 에 소스로 셌다 · 추측 0건)★
 *  ⑴ ★표시용 값이 아니다 — 엔진이 그 칸으로 주문 종류를 가른다★ 청산 네 자리가
 *    ★전부★ `"market" if strategy.use_market_exit else "limit"` 다
 *    (`scheduled_strategy_engine.py:2582`·`:3295`·`:3437`·`:3847`). 지정가 쪽
 *    한도가격은 ⟪그 시점의 `current_price`⟫ 라, 가격이 그 아래로 지나가면
 *    ★체결되지 않고 보유가 그대로 남는다★. 시장가는 즉시 나간다.
 *    ★빠지는 자산군이 0개다★ — 국내·해외주식·코인·글로벌 현물·선물이 다 같은 문이다.
 *  ⑵ ★그 한 칸이 청산 전부에 걸린다★ 그 네 자리는 전량청산(익절·손절·트레일링·
 *    보유선·종가매도·만료가 모두 여기로 온다)·절반매도·자동보유선 계단·분할매도
 *    조각이다. 매수(진입)는 이 값을 보지 않는다 — 그래서 이 줄은 ⟪청산⟫ 만 말한다.
 *  ⑶ ★서버는 조회마다 싣고 있었다★ 목록 라우트(`scheduled_strategy.py` `_to_dict`)가
 *    `"use_market_exit": s.use_market_exit`(`:247`)를 넣고 스키마에도 필수 칸으로
 *    있다(`:177`) — ★새 조회 0회 · 새 라우트 0개★ 다(이 탭이 「만료 …」·
 *    「⚠️ 신용융자 …」·「종가청산 …」 에 쓰는 ⟪같은 응답⟫ 이다).
 *  ⑷ ★그런데 이 화면은 0글자로 두었다★
 *    `grep -rn "use_market_exit\|청산 주문\|useMarketExit" alpha-web-trading/src` 가
 *    ★0건★ 이었다 — 같은 전략을 PC 세 화면(목록 배지 · 전략 상세 · 예약매매 패널)·
 *    폰 카드에서 보면 「⚠️ 청산 주문 — 지정가 …」 가 서는데 ★웹으로 보면 ⟪익절선에
 *    닿아도 안 팔릴 수 있는 전략⟫ 과 ⟪즉시 나가는 전략⟫ 이 한 글자도 다르지 않았다★.
 *
 * ★살아 있는 다섯에만 적는다★ 문은 위 `STRATEGY_LIVE_STATUSES` 하나이고 ★PC·폰이
 *  이 줄에 쓰는 그 다섯(`scheduledGroup(...) === 'active'`)과 같다★(새 판정 0개).
 *  ★일시정지에도 적는다★ — 멈춰 둬도 이미 산 보유분은 그대로 남아 재개하면 그
 *  방식으로 팔린다(PC·폰이 문을 넓힌 그 근거와 같다). 청산·만료·취소된 줄에는
 *  ★0픽셀★ 이다 — 더 팔 것이 없는 줄에 「이렇게 팔린다」 는 앞날의 이야기다.
 *
 * ★위험한 쪽이 켜진 회만 적는다(이웃 경고 줄들과 같은 규칙)★ 시장가(`true`)는
 *  ★0픽셀★ 이다 — 전략마켓 상세 ⟪표⟫ 는 둘 다 행을 세우지만(표는 침묵을 시장가로
 *  읽을 길이 없다) 이 자리는 경고 줄이다. ⇒ 거의 모든 고객 화면은 한 픽셀도 안 바뀐다.
 *
 * ★모르면 침묵한다(§178)★ 구버전 서버가 이 칸을 안 주면(`undefined`) ★0픽셀★ 이다 —
 *  서버 기본값이 `True`(`models.py:572`·`scheduled_strategy.py:119`)라는 사실로
 *  「시장가다」 라고 단정하면 그 기본값이 바뀌는 날 화면이 거짓말을 한다.
 *  `"false"`·`0`·`{}` 꼴도 ⟪모름⟫ 으로 센다 — boolean 만 서버가 준 값으로 본다.
 *
 * ★금액·수익률을 한 글자도 말하지 않는다★ 어떻게 파는가만 적는다.
 */
export function strategyExitOrderTypeText(
  status: string | null | undefined,
  useMarketExit: unknown,
): string {
  // ★`false`(boolean)만 ⟪지정가⟫ 로 본다★ — `"false"`·0·`{}` 는 서버가 준 값이 아니다.
  if (useMarketExit !== false) return "";
  const st = String(status ?? "").trim();
  if (!(STRATEGY_LIVE_STATUSES as readonly string[]).includes(st)) return "";
  return (
    `${STRATEGY_EXIT_ORDER_MARK} ${STRATEGY_EXIT_ORDER_TYPE_LABEL} — ` +
    `${STRATEGY_EXIT_ORDER_LIMIT_VALUE}. ${STRATEGY_EXIT_ORDER_LIMIT_NOTE}`
  );
}

// ── ⟪마감 시각에 보유분 전량이 시장가로 나간다⟫ — 종가청산 ──────────────

/** 백엔드 `_to_dict` 가 값이 없는 옛 행에 내려주는 마감 시각. ★PC·폰 한 벌과 같은 값★. */
export const STRATEGY_SELL_AT_CLOSE_DEFAULT_TIME = "15:20";

/** 종가청산이 도는 자산군 — 엔진의 `strategy.asset_class == "stock"` 그 한 가지다. */
export const STRATEGY_SELL_AT_CLOSE_ASSET_CLASS = "stock";

/** 진입 전·보유 중 둘이 함께 다는 꼬리 — ★PC `sellAtCloseSaved.ts` 와 한 글자도 같다★. */
export const STRATEGY_SELL_AT_CLOSE_HOLIDAY_TAIL =
  "휴장일에는 청산하지 않고 다음 개장일 같은 시각에 실행됩니다.";

/**
 * ★마감 시각은 ⟪저장된 그대로⟫ 쓰인다 — 그 날 실제 마감을 보지 않는다★
 * 엔진의 발동 판정(`_is_past_close_kst` → `_past_close_time_only`)은 `HH:MM` 을
 * 그대로 쪼개 쓰고, 그 앞은 주말·휴장일만 거른다 — 그 날만 다른 시간표를 보는
 * 자리는 ★0곳★ 이다. ⇒ 정규장 마감이 평소보다 늦은 날에는 ★장 한가운데★ 에서
 * 보유분 전량이 시장가로 나간다.
 * ★이 문장에 수가 0개다(시험이 못 박는다)★ — 어느 날이 그 날인지는 달력을 가진
 * 백엔드만 알고(`services/market_holidays`), 이 화면이 베끼면 해가 바뀔 때 낡는다(§178).
 */
export const STRATEGY_SELL_AT_CLOSE_FIXED_TIME_NOTE =
  "정규장 마감이 평소와 다른 날에도 이 시각은 그대로입니다 — 그 날 실제 마감에 맞춰 바뀌지 않습니다.";

/** 살아 있는 전략에만 할 이야기다 — ★PC·폰 두 파일이 쓰는 같은 둘★. */
export const STRATEGY_SELL_AT_CLOSE_STATUSES = ["pending_entry", "entered"] as const;

/**
 * 이 줄이 ⟪마감 시각에 보유분 전량이 시장가로 나간다⟫ 를 적는가 (순수)
 *
 * ★왜 있는가(2026-10-17 에 소스로 셌다 · 추측 0건)★
 *  ⑴ ★표시용 값이 아니다 — 엔진이 그 값으로 실제로 보유분 전량을 시장가 청산한다★
 *    `scheduled_strategy_engine.py:4767` :: `strategy.sell_at_close and
 *    strategy.asset_class == "stock" and _is_past_close_kst(strategy.close_time_kst)`
 *    → `exit_reason = "close_time"` → `_execute_exit(...)` → 「🔔 종가 청산」 알림.
 *    ★익절·손절보다 먼저 본다★ — 물타기(추가매수)·자동보유선 분기가 모두 이 아래다.
 *  ⑵ ★서버는 조회마다 싣고 있었다★ 목록 라우트(`scheduled_strategy.py` `_to_dict`)가
 *    `"sell_at_close"`(`:265`)·`"close_time_kst"`(`:267`)를 넣는다 — ★새 조회 0회 ·
 *    새 라우트 0개★ 다(이 탭이 「만료 …」·「신용융자 …」 에 쓰는 ⟪같은 응답⟫ 이다).
 *  ⑶ ★그런데 이 화면은 0글자로 두었다★
 *    `grep -rn "sell_at_close\|close_time_kst\|종가청산" alpha-web-trading/src` 가
 *    ★0건★ 이었다(2026-10-17 에 셌다) — 같은 전략을 PC 두 화면·폰 카드에서 보면 이
 *    사실이 한 줄로 서는데(`alpha-desktop/src/lib/sellAtCloseSaved.ts` ·
 *    `alpha-mobile/src/lib/sellAtCloseSaved.ts`) ★웹으로 보면 ⟪밤을 넘겨 들고 가는
 *    것이 아니라 마감에 팔린다⟫ 를 읽을 자리가 0곳★ 이었다. 등록 폼은 토글을 내주며
 *    그 사실을 말하는데, 등록을 마치면 이 탭에서는 아무도 말하지 않았다.
 *
 * ★새 낱말을 짓지 않는다(§178)★ 세 문장은 PC `sellAtCloseSavedVerdict` 의
 *  ⟪이름을 짚지 않는 갈래⟫(`ref === null`)와 ★한 글자도 다르지 않다★ — 시험이
 *  PC 소스를 읽어 견준다.
 * ★「위 목표선·손절선」 한 마디를 이 탭에서는 붙이지 않는다 — 세어 보고 그러한다★
 *  PC 목록은 그 두 칸이 줄에 실제로 서 있어서 짚지만, 이 탭은
 *  `grep -n "목표선\|손절선\|보유선" src/components/OrderPanel.tsx` 가 ★0건★ 이다 —
 *  ★화면에 없는 낱말을 짚으면 고객이 그 칸을 찾지 못한다★(PC 한 벌의 `exitLinesRef`
 *  머리말이 적은 그 원칙 그대로다).
 *
 * ★모르면 침묵한다(§178)★ 구버전 서버는 이 칸을 안 준다(`undefined`) — 그 회는
 *  ★아무 말도 하지 않는다★. `true`(boolean)만 참으로 본다 — `"true"`·`1`·`{}` 는
 *  참이 아니다(PC·폰과 같은 잣대) — ★없는 청산을 예고하지 않는다★.
 * ★끝난 전략에는 0글자다★ 반복매매 전략은 청산 뒤 다시 `pending_entry` 로 돌아온다.
 * ★자산군을 화면이 고쳐 읽지 않는다★ 국내주식이 아닌 회는 ⟪저장돼 있지만 돌지
 *  않는다⟫ 고 정직하게 적는다 — 엔진이 그 값을 무시하는 것도 고객이 알아야 하는
 *  사실이다(등록 폼은 자산군을 보지 않고 저장한다).
 * ★금액·수익을 한 글자도 말하지 않는다★ 언제 무엇이 도는가만 적는다.
 */
export function strategySellAtCloseText(
  status: string | null | undefined,
  sellAtClose: unknown,
  assetClass: unknown,
  closeTimeKst: unknown,
): string {
  if (sellAtClose !== true) return "";
  const st = String(status ?? "").trim();
  if (!(STRATEGY_SELL_AT_CLOSE_STATUSES as readonly string[]).includes(st)) return "";

  const tails =
    STRATEGY_SELL_AT_CLOSE_HOLIDAY_TAIL + " " + STRATEGY_SELL_AT_CLOSE_FIXED_TIME_NOTE;

  // ★엔진은 이 한 가지에서만 그 값을 본다★ 종가청산은 국내주식 전용이다.
  const cls = typeof assetClass === "string" ? assetClass.trim() : "";
  if (cls !== STRATEGY_SELL_AT_CLOSE_ASSET_CLASS) {
    return "이 전략에는 종가청산이 저장돼 있지만 국내주식이 아니라 돌지 않습니다.";
  }

  const at =
    (typeof closeTimeKst === "string" ? closeTimeKst.trim() : "") ||
    STRATEGY_SELL_AT_CLOSE_DEFAULT_TIME;

  // ★'진입한 날' 이라고 쓰지 않는다★ 엔진은 폴링마다 시각만 다시 보므로, 마감
  //   시각을 지나 진입하면 그 직후 폴링에서 곧바로 청산될 수 있다.
  if (st === "pending_entry") {
    return (
      "종가청산이 켜져 있습니다 — 진입한 뒤 " + at +
      " 이 지나면 보유분 전량을 시장가로 청산합니다. " + tails
    );
  }
  return (
    "종가청산으로 돌고 있습니다 — " + at +
    " 이 지나면 보유분 전량을 시장가로 청산합니다. " + tails
  );
}

// ── ⟪마감 시각에 시장가로 산다 · 진입조건은 평가되지 않는다⟫ — 종가매수 ──

/** 종가매수 창 길이(분) — 엔진 `_within_close_window` 의 기본값. ★PC·폰 한 벌과 같은 값★. */
export const STRATEGY_BUY_AT_CLOSE_WINDOW_MIN = 15;

/** 백엔드 `_to_dict` 가 값이 없는 옛 행에 내려주는 마감 시각. ★PC·폰 한 벌과 같은 값★. */
export const STRATEGY_BUY_AT_CLOSE_DEFAULT_TIME = "15:20";

/** 종가매수가 도는 자산군 — 엔진의 `strategy.asset_class == "stock"` 그 한 가지다. */
export const STRATEGY_BUY_AT_CLOSE_ASSET_CLASS = "stock";

/**
 * 종가매수는 ⟪진입에만⟫ 관여한다 — 엔진의 그 분기는 진입 전 갈래 ★안에만★ 있다
 * (`scheduled_strategy_engine.py:4468` 은 `status == "pending_entry"` 갈래 안이다).
 * 이미 산 전략에 「마감 시각에 삽니다」 는 지난 이야기다. ★반복매매 전략은 청산 뒤
 * 다시 `pending_entry` 로 돌아오므로 그때 이 줄이 다시 선다★.
 */
export const STRATEGY_BUY_AT_CLOSE_STATUS = "pending_entry";

/** 휴장일 꼬리 — ★PC·폰 `buyAtCloseSaved.ts` 와 한 글자도 같다★. */
export const STRATEGY_BUY_AT_CLOSE_HOLIDAY_TAIL =
  "휴장일에는 사지 않고 다음 개장일 같은 시각에 실행됩니다.";

/**
 * ★매수 창이 여는 시각도 ⟪저장된 그대로⟫ 다 — 그 날 실제 마감을 보지 않는다★
 * 엔진의 발동 판정(`_within_close_window` → `_within_close_time_only`)은 `HH:MM` 을
 * 그대로 쪼개 [마감시각, 마감시각+15분] 을 만들고, 그 앞의 `_kr_closed_reason()` 은
 * ★주말·휴장일만★ 거른다 — 그 날만 다른 시간표를 보는 자리는 ★0곳★ 이다.
 * ⇒ 정규장 마감이 평소보다 늦은 날에는 ★장 한가운데★ 에서 시장가 매수가 나간다.
 * ★이 문장에 수가 0개다★ 어느 날이 그 날인지는 달력을 가진 백엔드만 안다(§178).
 * ★청산 쪽 꼬리와 한 글자도 다르지 않다★ 그래도 ⟪상수는 둘로 둔다⟫ — 매수는
 * 「삽니다」·청산은 「청산합니다」 라 한쪽을 고칠 때 다른 쪽이 따라 바뀌면 안 된다
 * (PC 한 벌이 둘로 둔 그 까닭 그대로다).
 */
export const STRATEGY_BUY_AT_CLOSE_FIXED_TIME_NOTE =
  "정규장 마감이 평소와 다른 날에도 이 시각은 그대로입니다 — 그 날 실제 마감에 맞춰 바뀌지 않습니다.";

/**
 * 이 줄이 ⟪저장된 진입조건이 아니라 마감 시각에 시장가로 산다⟫ 를 적는가 (순수)
 *
 * ★왜 있는가(2026-10-17 에 소스로 셌다 · 추측 0건)★
 *  ⑴ ★표시용 값이 아니다 — 엔진은 이 칸이 참이면 ⟪진입조건을 한 번도 평가하지
 *    않는다⟫★ `scheduled_strategy_engine.py:4468` ::
 *    `if getattr(strategy, "buy_at_close", False) and strategy.asset_class == "stock":`
 *    → 그 안에서 `_within_close_window(strategy.close_time_kst)`(`:4500`) 가 참이면
 *    곧바로 `_execute_entry(...)` 를 하고 ★돌아오지 않는다★. 진입 가격도 보지 않는다 —
 *    `_entry_ot = "market" if getattr(strategy, "buy_at_close", False) else "limit"`
 *    (`:2355`). 즉 ⟪RSI 30 에서 사는 전략⟫ 으로 저장해 두어도 ★매일 마감 시각에
 *    시장가로★ 산다.
 *  ⑵ ★서버는 조회마다 두 칸을 싣고 있었다★ 목록 라우트(`scheduled_strategy.py`
 *    `_to_dict`)가 `"buy_at_close"`(`:266`)·`"close_time_kst"`(`:267`)를 넣는다 —
 *    ★새 조회 0회 · 새 라우트 0개★ 다(이 탭이 「종가청산 …」 에 쓰는 ⟪같은 응답⟫).
 *  ⑶ ★그런데 이 화면은 0글자로 두었다★
 *    `grep -rn "buy_at_close|종가매수" alpha-web-trading/src` 가 ★0건★ 이었다
 *    (2026-10-17 에 셌다) — 같은 전략을 PC 「전략」 목록
 *    (`alpha-desktop/src/lib/buyAtCloseSaved.ts` · `StrategyRunList.tsx:953`)·폰 카드
 *    (`alpha-mobile/src/lib/buyAtCloseSaved.ts` · `scheduled.tsx:1501`)에서 보면 이
 *    사실이 ⚠ 한 줄로 서는데 ★웹으로 보면 읽을 자리가 0곳★ 이었다.
 *  ⑷ ★⟪왜 아직 안 샀는지⟫ 줄도 이 회에는 비어 있다★ 서버는 이 전략에 조건식
 *    고지를 ★일부러 끈다★ — `not (d.get("buy_at_close") and d.get("asset_class") ==
 *    "stock")`(`scheduled_strategy.py:456`). ⇒ 이 줄이 없으면 고객이 그 사실을 알 수
 *    있는 자리가 웹에 ★한 군데도 없다★.
 *
 * ★「위 진입조건」 이라고 짚지 않는다 — 세어 보고 그러한다★ PC 목록·폰 카드는 그
 *  줄에 저장된 진입조건이 ⟪실제로 찍혀 있어서⟫ 「위 …」 로 짚지만, 이 탭은
 *  `grep -rn "진입조건|scheduledEntry" alpha-web-trading/src` 가 ★0건★ 이다 —
 *  ★화면에 없는 칸을 「위」 로 가리키면 고객이 그 칸을 찾지 못한다(§178)★. 그래서
 *  그 한 낱말만 ⟪PC·폰 한 벌이 이미 쓰는 그 글자⟫ 인 「저장된」 으로 바꿨다(PC 한 벌의
 *  `avgLabel`·`exitLinesRef` 가 같은 함정에 낸 그 답이다 · 새 낱말 0글자).
 *
 * ★모르면 침묵한다(§178)★ 구버전 서버는 이 칸을 안 준다(`undefined`) — 그 회는
 *  ★아무 말도 하지 않는다★. `true`(boolean)만 참으로 본다 — `"true"`·`1`·`{}` 는
 *  참이 아니다(PC·폰과 같은 잣대) — ★없는 매수를 예고하지 않는다★.
 * ★자산군을 화면이 고쳐 읽지 않는다★ 백엔드 등록 라우트는 자산군을 보지 않고 그
 *  값을 그대로 싣는다(`buy_at_close: bool = False`) — 코인 전략에 `true` 가 저장돼
 *  있을 수 있고, 그때 엔진은 그 값을 ⟪무시하고⟫ 진입조건대로 돈다. 그 사실도 고객이
 *  알아야 하므로 ⟪저장돼 있지만 돌지 않는다⟫ 고 정직하게 적는다.
 * ★매수정지 줄과 두 번 말하지 않는다★ `buy_halted` 가 켜져 있으면 엔진이 이 분기에
 *  ⟪닿지도 않는다⟫(`:4455` 가 먼저 `return`) — 그 사실은 이 탭의 고지 묶음
 *  (`strategyRowNotices` 의 매수정지 줄)이 이미 적는다. 그래서 이 줄은 그 칸을 보지
 *  않는다(PC·폰 한 벌이 고른 그 경계 그대로다).
 * ★종가청산 줄과 같은 회에 함께 서지 않는다★ 서버가 둘을 400 으로 막는다
 *  (`scheduled_strategy.py:1628`) — 시험이 그 자리를 읽어 못 박는다.
 * ★금액·수익을 한 글자도 말하지 않는다★ 언제 무엇이 도는가만 적는다.
 */
export function strategyBuyAtCloseText(
  status: string | null | undefined,
  buyAtClose: unknown,
  assetClass: unknown,
  closeTimeKst: unknown,
): string {
  if (buyAtClose !== true) return "";
  if (String(status ?? "").trim() !== STRATEGY_BUY_AT_CLOSE_STATUS) return "";

  // ★엔진은 이 한 가지에서만 그 값을 본다★ 종가매수는 국내주식 전용이다.
  const cls = typeof assetClass === "string" ? assetClass.trim() : "";
  if (cls !== STRATEGY_BUY_AT_CLOSE_ASSET_CLASS) {
    return (
      "이 전략에는 종가매수가 저장돼 있지만 국내주식이 아니라 돌지 않습니다 — " +
      "저장된 진입조건대로 감시합니다."
    );
  }

  const at =
    (typeof closeTimeKst === "string" ? closeTimeKst.trim() : "") ||
    STRATEGY_BUY_AT_CLOSE_DEFAULT_TIME;

  return (
    "종가매수로 돌고 있습니다 — 저장된 진입조건과 진입 가격은 평가되지 않습니다. " +
    at + " 부터 " + STRATEGY_BUY_AT_CLOSE_WINDOW_MIN +
    "분 안에 시장가로 삽니다. " +
    STRATEGY_BUY_AT_CLOSE_HOLIDAY_TAIL + " " +
    STRATEGY_BUY_AT_CLOSE_FIXED_TIME_NOTE
  );
}

// ── ⟪전량이 아니라 절반이 먼저 나간다⟫ — 절반익절(`half_sell_pct`) ────────

/**
 * 괄호 안의 그 한 마디 — ★PC `halfSellTriggerNote`·폰 `halfSellArmedNote` 와 한
 * 글자도 같다★(새 낱말 0글자 · 시험이 두 소스를 읽어 견준다). 엔진은 수량을
 * `int(total / 2)`(주식 꼴) 또는 `total / 2` 로 ★언제나 절반★ 을 계산한다
 * (`scheduled_strategy_engine.py:3244`) — 고객이 고를 칸이 0개다.
 */
export const STRATEGY_HALF_SELL_FIXED_HALF_NOTE = "수량은 언제나 절반이고 고를 수 없습니다";

/**
 * 꼬리 한 문장 — ★폰 한 벌의 그 꼬리와 한 글자도 같다★. 엔진은 절반매도가
 * ⟪성공한 자리에서⟫ `half_sold = True` 를 박고(`:3361`·`:3366`) 그 뒤로는 같은
 * 회차에 이 문을 다시 평가하지 않는다(문은 `:4823`).
 */
export const STRATEGY_HALF_SELL_ONCE_NOTE = "절반익절은 한 회차에 한 번만 나갑니다.";

/**
 * 이 줄이 ⟪절반이 먼저 나간다⟫ 를 적는가, 적는다면 무슨 글자인가 (순수)
 *
 * ★왜 있는가(2026-10-17 에 소스로 셌다 · 추측 0건)★
 *  ⑴ ★표시용 값이 아니다 — 엔진의 문(gate)이다★
 *    `if strategy.half_sell_pct and not strategy.half_sold and
 *    (strategy.entry_fill_price or 0) > 0:`(`scheduled_strategy_engine.py:4823`)
 *    가 참이고 `profit_pct >= strategy.half_sell_pct` 면 `_execute_half_sell` 이
 *    ★보유의 절반을 먼저 팔고 나머지는 계속 들고 간다★(`:3240`).
 *  ⑵ ★그 N% 는 ⟪파는 수량⟫ 이 아니라 ⟪나가는 자리⟫ 다★ 수량은 엔진이
 *    `int(total / 2)`(주식 꼴)·`total / 2` 로 정한다(`:3244`) — ★언제나 절반★ 이고
 *    고객이 고를 칸이 0개다. 「절반익절 50%」 를 ⟪50% 를 판다⟫ 로 읽으면
 *    ⟪평단 +50% 에서 절반이 나간다⟫ 는 실제와 두 번 어긋난다.
 *  ⑶ ★그래서 이 탭의 「진입 완료」 가 ⟪산 수량 그대로⟫ 가 아닌 회가 생긴다★
 *    절반이 나가면 엔진이 `entry_fill_qty` 를 그만큼 깎는다(`:3360` 자리) —
 *    폰 카드는 그 사실을 ✂ 줄로 적고 PC 상세는 「절반매도 N%」 칸 아래에 적는다.
 *  ⑷ ★서버는 조회마다 셋을 다 싣고 있었다★ `_to_dict` 의
 *    `half_sell_pct`(`scheduled_strategy.py:255`)·`half_sold`(`:272`)·
 *    `auto_hold_enabled`(`:250`) — ★새 조회 0회 · 새 라우트 0개★ 다(이 탭이
 *    「만료 …」·「청산 주문 …」·「종가청산 …」 에 쓰는 ⟪같은 응답⟫ 이다).
 *  ⑸ ★그런데 웹은 0글자였다★
 *    `grep -rn "half_sell_pct\|halfSell\|절반익절\|절반매도" alpha-web-trading/src`
 *    가 ★0건★ 이었다 — 같은 전략을 PC 세 화면·폰 카드에서 보면 이 줄이 서는데,
 *    웹으로 보면 ⟪목표가에서 전량이 나가는 전략⟫ 과 ⟪절반이 먼저 나가는 전략⟫ 이
 *    한 글자도 다르지 않았다.
 *
 * ★살아 있는 다섯에만 적는다★ 문은 위 `STRATEGY_LIVE_STATUSES` ★그 하나★ 이고
 *  PC `PRE_HALF_SELL_STATUS`·폰 `PRE_HALF_SELL_STATUS` 의 그 다섯과 같다
 *  (`pending_entry`·`entering`·`entered`·`exiting`·`paused` · 새 판정 0개).
 *  ★일시정지에도 적는다★ — 멈춰 둬도 다시 켜면 같은 문을 지난다(PC·폰과 같은 근거).
 *  청산·만료·취소된 줄에는 ★0픽셀★ 이다 — 앞으로 나갈 절반이 없다.
 *
 * ★이미 나간 회는 침묵한다(§178)★ `half_sold === true` 면 ★0픽셀★ 이다 — 엔진이
 *  그 회차에 이 문을 다시 평가하지 않으므로 「절반이 먼저 나갑니다」 는 ⟪앞으로
 *  일어나지 않는 일⟫ 이다(PC·폰이 그 회에 다른 줄을 세우는 그 까닭과 같다).
 *
 * ★자동보유선을 켠 회도 침묵한다(§178)★ `auto_hold_enabled === true` 면 엔진의
 *  자동보유선 분기가 매 폴링 그 자리에서 `return` 하므로(`:4820` 「자동보유선
 *  관리 중 — 정규 매도 로직 스킵」) 위 ⑴ 의 문(`:4823`)에 ★한 번도 닿지 않는다★ —
 *  그 회에 이 줄을 적으면 ⟪일어나지 않는 일⟫ 을 약속한다.
 *
 * ★모르면 침묵한다(§178)★ 수를 못 읽으면(`undefined`·`null`·`"3"`·`NaN`·0·음수)
 *  ★0픽셀★ 이다 — 지어낸 수를 적지 않는다. `true`(boolean)만 참으로 본다.
 *
 * ★금액·수익률·날짜를 한 글자도 말하지 않는다★ 무엇이 먼저 나가는가만 적는다.
 */
export function strategyHalfSellArmedText(
  status: string | null | undefined,
  halfSellPct: unknown,
  halfSold: unknown,
  autoHoldEnabled: unknown,
): string {
  // ★수를 못 읽으면 설명할 수도 없다★ 절반익절을 안 걸어 둔 전략이 대부분이고,
  //   그 회는 종전과 한 픽셀도 다르지 않다.
  const pct =
    typeof halfSellPct === "number" && Number.isFinite(halfSellPct) && halfSellPct > 0
      ? halfSellPct
      : null;
  if (pct === null) return "";

  // ★이미 나간 회★ — 엔진이 그 회차에 이 문을 다시 평가하지 않는다.
  if (halfSold === true) return "";

  // ★엔진이 이 문을 아예 안 지나는 전략★ — 자동보유선이 정규 매도를 전담한다.
  if (autoHoldEnabled === true) return "";

  const st = String(status ?? "").trim();
  if (!(STRATEGY_LIVE_STATUSES as readonly string[]).includes(st)) return "";

  // ★가리킬 글자가 이 탭에 없는 한 마디는 빼고, 나머지는 폰 한 벌과 한 글자도 같다★
  //   폰 꼬리의 「위 「매도조건」 은 그 뒤 남은 절반에 걸리고,」 는 ⟪그 줄이 찍혀
  //   있는 화면⟫ 의 말이다 — 이 탭에 「매도조건」·「목표선」·「손절선」 은 ★0글자★ 라
  //   그대로 걸면 가리킬 것이 없는 「위」 가 된다(형제 `halfSoldNote` 의 `exitClause`·
  //   `dcaNextTriggerNote` 의 `avgLabel: null` 이 간 그 길이다 · §178).
  return (
    `이 전략은 절반익절이 걸려 있습니다 — 평단보다 ${pct}% 오르면 그때 ⟪보유의 절반⟫ 이 ` +
    `먼저 나갑니다(${STRATEGY_HALF_SELL_FIXED_HALF_NOTE}). ` +
    STRATEGY_HALF_SELL_ONCE_NOTE
  );
}

// ── ⟪엔진이 실제로 끊는 아래쪽 선⟫ — 보유선(`hold_line_pct`)이 손절선을 대체한다 ──

/**
 * 「보유선」 — ★PC `exitSavedCutLabel`(`alpha-desktop/src/lib/exitGate.ts`)이 그 회에
 * 부르는 그 이름이다★(새 낱말 0글자). PC 목록·PC 예약매매 패널·폰 카드가 저장된
 * 전략의 아래쪽 선을 이 낱말로 부른다.
 */
export const STRATEGY_HOLD_LINE_LABEL = "보유선";

/**
 * 한 줄 요약의 꼬리. ★두 낱말의 출처는 PC 다★ — 「손절선 대체」 는 PC 등록 폼
 * (`StrategyForm.tsx` 보유선 셀렉트의 도움말 「목표가보유선: 진입가 -N%까지
 * 버팀(손절선 대체)」)의 그 낱말이고, 「끊」 은 PC `exitGate.ts` 한 벌이 같은 사실에
 * 쓰는 그 낱말이다(「엔진이 손절선 대신 보유선으로 끊는가」).
 * ★문장 자체는 이 탭이 처음 짓는다 — 세어 보고 적는다(§178)★ PC·폰은 이 사실을
 * ⟪라벨+숫자⟫(`보유선 -15%`)로만 찍고 ⟪왜 그 선인가⟫ 를 적는 문장이 ★0곳★ 이다.
 * 이 탭에는 그 라벨이 설 ⟪매도조건 줄⟫ 자체가 없어(아래 머리말 ⑷) 숫자만 띄우면
 * 무엇의 -15% 인지 읽을 자리가 없다.
 */
export const STRATEGY_HOLD_LINE_SHORT_TAIL = "손절선 대신 이 선에서 끊음";

/** 전문의 꼬리 — ★PC `exitSavedGateNote` 가 저장된 전략에 다는 그 한 마디다★. */
export const STRATEGY_HOLD_LINE_REREGISTER_TAIL =
  "값을 바꾸려면 이 전략을 취소하고 다시 등록하세요.";

/** 이 줄이 그릴 것 — 보이는 한 줄과 `title` 로 다는 전문. */
export interface StrategyHoldLineCutView {
  /** 엔진이 끊는 크기 — ★PC `exitSavedCutPctText` 와 같은 꼴★(`-15%`). */
  pctText: string;
  /** 보이는 글자(⚠ 뒤). */
  text: string;
  /** `title`(툴팁) 전문. */
  title: string;
}

/**
 * 서버가 준 값 → 수. ★안 내려준 값은 `null` 이라 판정하지 않는다★ —
 * ★PC `savedNumber`(`exitGate.ts`)와 같은 규약★ 이고, 수·글자가 아닌 값
 * (객체·배열·boolean)도 ⟪없는 것⟫ 으로 본다(§178 — 없는 보유선을 지어내지 않는다).
 */
function holdCutNum(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "string") {
    const s = v.trim();
    if (s === "") return null;
    const n = Number(s);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

/**
 * 이 줄이 ⟪엔진은 손절선이 아니라 보유선에서 끊는다⟫ 를 적는가 (순수)
 *
 * ★왜 있는가(2026-10-17 에 소스로 셌다 · 추측 0건)★
 *  ⑴ ★표시용 값이 아니다 — 엔진의 `if/elif` 다★
 *    `scheduled_strategy_engine.py` `_check_exit_condition` ::
 *    `hold_line = getattr(strategy, "hold_line_pct", None)` /
 *    `if hold_line and hold_line > 0:` → `change_pct <= -abs(hold_line)` →
 *    `"hold_line_stop"` / `elif change_pct <= -abs(strategy.stop_loss_pct or 999)`
 *    ⇒ ★보유선이 0보다 크면 손절선은 ⟪평가조차 되지 않는다⟫★.
 *  ⑵ ★두 값은 함께 저장된다★ 폰 등록 폼은 보유선을 켜도 손절률을 ⟪같이⟫ 보내고,
 *    서버 스키마의 기본값도 `stop_loss_pct: float = 1.5` 다
 *    (`api/routes/scheduled_strategy.py`) ⇒ 보유선 -15% / 손절 1.5% 로 저장된
 *    전략이 실제로 있다. 고객은 1.5% 에서 끊긴다고 믿지만 엔진은 15% 까지 버틴다.
 *  ⑶ ★서버는 조회마다 셋을 다 싣고 있었다★ `_to_dict` 의 `hold_line_pct` ·
 *    `stop_loss_pct` · `auto_hold_enabled` — ★새 조회 0회 · 새 라우트 0개★ 다
 *    (이 탭이 「만료 …」·「청산 주문 …」·「절반익절 …」·「트레일링 …」 에 쓰는
 *    ⟪같은 응답⟫ 이다).
 *  ⑷ ★그런데 웹은 0글자였다★ `grep -rn "hold_line" alpha-web-trading/src` 가
 *    ★0건★ 이었다 — 같은 전략을 PC 두 화면(`StrategyRunList` 매도조건 칸 ·
 *    `ScheduledStrategyPanel` 카드)·폰 카드에서 보면 아래쪽 선이 「SL」 이 아니라
 *    「보유선 -15%」 로 서는데(PC `exitSavedCutLabel`·`exitSavedCutPctText`),
 *    ★웹으로 보면 ⟪-1.5% 에서 끊는 전략⟫ 과 ⟪-15% 까지 버티는 전략⟫ 이 한 글자도
 *    다르지 않았다★. 이 탭에는 아래쪽 선을 적는 자리가 ★0곳★ 이다.
 *
 * ★살아 있는 다섯에만 적는다★ 문은 위 `STRATEGY_LIVE_STATUSES` ★그 하나★ 다
 *  (형제 줄들과 같은 다섯 · 새 판정 0개) — 청산·만료·취소된 줄은 ★0픽셀★ 이다.
 *
 * ★보유선을 안 쓴 고객의 화면은 한 픽셀도 안 바뀐다★ 서버 기본값이 `None` 이고,
 *  백엔드가 `Field(default=None, ge=0.1, le=90)` 로 막아 0·음수가 새로 저장되지도
 *  않는다 ⇒ 그 회는 `null` 이다. 구버전 서버가 칸을 안 줘도(`undefined`) 침묵한다.
 *  ★0·음수로 저장된 옛 행도 침묵한다★ 엔진이 그때는 손절선으로 되돌아가므로
 *  (⑴ 의 `hold_line and hold_line > 0`) 「보유선에서 끊는다」 는 ★거짓★ 이 된다 —
 *  ★PC `exitSavedCutsAtHoldLine` 과 같은 잣대다★(`!= null` 로 고르지 않는다).
 *
 * ★자동보유선을 켠 회는 침묵한다(§178)★ `auto_hold_enabled === true` 면 엔진이
 *  그 가지 끝에서 `return` 으로 정규 매도 로직을 통째로 건너뛰어(「자동보유선 관리
 *  중 — 정규 매도 로직 스킵」) ⑴ 의 `if/elif` 에 ★한 번도 닿지 않는다★. 그리고
 *  그 가지 ★안에는★ 급락 안전장치가 있어 `if strategy.stop_loss_pct and profit_pct
 *  <= -abs(strategy.stop_loss_pct)` 로 ★손절률을 그대로 쓴다★ ⇒ 그 전략에
 *  「손절률은 평가되지 않습니다」 는 ★정면으로 거짓★ 이다(형제 줄들·PC
 *  `AutoHoldBadge` 와 같은 침묵이다).
 *
 * ★모르는 손절률은 아는 척하지 않는다(§178)★ 서버가 `stop_loss_pct` 를 안 주거나
 *  0 이면 ⟪같이 저장된 손절률⟫ 한 마디를 ★통째로 뺀다★ — 0 은 엔진에서 `or 999`
 *  로 어차피 안 도는 값이라 「평가되지 않습니다」 가 새 사실이 아니다(PC
 *  `exitSavedGateReasons` 도 보유선이 켜진 회에는 `sl_off` 를 내지 않는다).
 *
 * ★금액·수익을 한 글자도 말하지 않는다★ 어디서 끊는가만 적는다.
 */
export function strategyHoldLineCutView(
  status: string | null | undefined,
  holdLinePct: unknown,
  stopLossPct: unknown,
  autoHoldEnabled: unknown,
): StrategyHoldLineCutView | null {
  // ★엔진이 이 `if/elif` 를 아예 안 지나는 전략★ — 자동보유선이 정규 매도를 전담한다.
  if (autoHoldEnabled === true) return null;

  const st = String(status ?? "").trim();
  if (!(STRATEGY_LIVE_STATUSES as readonly string[]).includes(st)) return null;

  // ★엔진과 같은 판정★ — `hold_line and hold_line > 0` 이 아니면 손절선으로 돌아간다.
  const hold = holdCutNum(holdLinePct);
  if (hold === null || hold <= 0) return null;

  const pctText = "-" + hold + "%";
  const sl = holdCutNum(stopLossPct);
  const slClause =
    sl !== null && sl !== 0
      ? " 같이 저장된 손절률 " + Math.abs(sl) + "% 는 이 전략에서 평가되지 않습니다."
      : "";

  return {
    pctText,
    text:
      STRATEGY_HOLD_LINE_LABEL + " " + pctText + " — " + STRATEGY_HOLD_LINE_SHORT_TAIL,
    title:
      "이 전략에는 보유선이 저장돼 있어 엔진이 손절선 대신 보유선으로 끊습니다 — 진입가보다 " +
      hold +
      "% 아래로 내려가면 그때 청산하고, 그 위에서는 버팁니다." +
      slClause +
      " " +
      STRATEGY_HOLD_LINE_REREGISTER_TAIL,
  };
}

// ── ⟪켰다고 믿는 트레일링이 안 돈다⟫ — `trailing_arm_pct`·`trailing_distance_pct` ──

/**
 * 한 줄 요약 셋 — ★PC `trailingSavedGateShort`(`alpha-desktop/src/lib/trailingGate.ts`)
 * 의 그 글자와 한 글자도 같다★(새 낱말 0글자 · 시험이 PC 소스에서 뽑아 견준다).
 */
export const STRATEGY_TRAILING_GATE_SHORT = {
  off: "트레일링 켜짐 — 발동·거리 중 0 이 있어 실행되지 않음",
  inverted_distance: "트레일링 거리가 음수 — 발동하는 순간 곧바로 청산됨",
  negative_arm: "트레일링 발동이 음수 — 진입 직후부터 고점 대비 손절로 돎",
} as const;

/**
 * 같은 사실의 전문 셋 — ★PC `trailingSavedGateNote` 의 그 문장과 한 글자도 같다★
 * (시험이 PC 소스에서 뽑아 견준다). 이 탭은 마우스가 있어 PC 와 같이 `title` 로 단다.
 */
export const STRATEGY_TRAILING_GATE_NOTE = {
  off:
    "트레일링 스탑이 켜진 채 저장됐지만 발동·거리 중 한쪽이 0 이라 실행되지 않습니다 — 이 전략에는 익절·손절만 적용됩니다. 트레일링을 받으려면 취소하고 두 값을 모두 0보다 크게 넣어 다시 등록하세요.",
  inverted_distance:
    "트레일링 거리가 음수로 저장돼 있어 거꾸로 돕니다 — 발동 수익률에 닿는 순간 곧바로 청산됩니다. 취소하고 거리를 부호 없이(예: 0.3) 다시 등록하세요.",
  negative_arm:
    "트레일링 발동 수익률이 음수로 저장돼 있어 진입 직후부터 발동합니다 — 수익이 나기 전에도 고점 대비 거리만큼 떨어지면 청산됩니다. 취소하고 발동을 부호 없이(예: 0.5) 다시 등록하세요.",
} as const;

/** 무엇이 어긋났는가 — ★PC `TrailingGateReason` 의 그 셋이다★(새 갈래 0개). */
export type StrategyTrailingGateReason = keyof typeof STRATEGY_TRAILING_GATE_SHORT;

/** 이 줄이 그릴 것 — 보이는 한 줄과 `title` 로 다는 전문. */
export interface StrategyTrailingGateView {
  reason: StrategyTrailingGateReason;
  /** 보이는 글자(⚠ 뒤) — ★PC 목록이 띄우는 그 한 줄★. */
  text: string;
  /** `title`(툴팁) 전문 — ★PC 목록이 그 자리에 다는 그 문장★. */
  title: string;
}

/**
 * 폼·서버 어느 쪽에서 와도 엔진이 받는 수로 — ★PC `asNumber` 와 같은 규약★
 * (`Number('') === 0` 과 같게 빈칸은 0, 못 읽으면 `NaN`).
 *
 * ★수·글자가 아닌 값은 ⟪없는 것⟫ 으로 본다(§178)★ JSON 이 객체·배열·boolean 을
 *  보내는 회는 ⟪고객이 트레일링에 넣은 값⟫ 이 아니다 — 그것을 `NaN` 으로 읽어
 *  「0 이 있어 실행되지 않음」 을 적으면 ★없는 결함을 지어내는 것★ 이다.
 */
function trailingNum(v: unknown): number {
  if (typeof v === "number") return Number.isFinite(v) ? v : NaN;
  if (typeof v === "string") {
    const n = Number(v.trim());
    return Number.isFinite(n) ? n : NaN;
  }
  return NaN;
}

/** 고객이 이 전략에 트레일링을 ⟪켜려고 했는가⟫ — ★PC `trailingSavedEnabled` 와 같다★. */
function trailingSaved(armPct: unknown, distancePct: unknown): boolean {
  const seen = (v: unknown) => typeof v === "number" || typeof v === "string";
  return seen(armPct) || seen(distancePct);
}

/**
 * 이 줄이 ⟪켰다고 믿는 트레일링이 안 돈다⟫ 를 적는가, 적는다면 무슨 글자인가 (순수)
 *
 * ★왜 있는가(2026-10-17 에 소스로 셌다 · 추측 0건)★
 *  ⑴ ★표시용 값이 아니다 — 엔진의 `and` 문(gate)이다★
 *    `if strategy.trailing_arm_pct and strategy.trailing_distance_pct and
 *    high_price > 0:`(`scheduled_strategy_engine.py` `_check_exit_condition`) ⇒
 *    ★발동·거리 중 한쪽이 0(빈칸 포함)이면 트레일링이 통째로 꺼진다★ — 그 전략에는
 *    익절·손절만 적용된다. 30일 미리보기도 같은 문이다(`scheduled_preview.py`).
 *  ⑵ ★음수는 꺼지는 것이 아니라 거꾸로 돈다★ 파이썬에서 음수는 참이라 문을
 *    통과한다 — 거리가 음수면 `trail_floor` 가 고점보다 ⟪위⟫ 라
 *    `current_price <= trail_floor` 가 사실상 항상 참이고, 발동 수익률에 닿는 첫
 *    점검에 ★남은 전량이 나간다★. 발동만 음수면 진입 직후부터 발동해 트레일링이
 *    아니라 ★고점 대비 손절★ 로 변한다.
 *  ⑶ ★막을 자리가 등록 때 없었다★ 백엔드 두 칸에는 `Field(ge=…)` 제약이 없어
 *    (`scheduled_strategy.py` — `half_sell_pct`·`hold_line_pct` 와 달리) 422 도
 *    나지 않는다 ⇒ ★이미 저장된 전략에 그 값이 남아 있다★.
 *  ⑷ ★서버는 조회마다 셋을 다 싣고 있었다★ `_to_dict` 의
 *    `trailing_arm_pct`·`trailing_distance_pct`·`auto_hold_enabled`
 *    — ★새 조회 0회 · 새 라우트 0개★ 다(이 탭이 「만료 …」·「청산 주문 …」·
 *    「종가청산 …」·「절반익절 …」 에 쓰는 ⟪같은 응답⟫ 이다).
 *  ⑸ ★그런데 웹은 0글자였다★
 *    `grep -rn "trailing_arm_pct|trailingArm" alpha-web-trading/src` 가 ★0건★
 *    이었다 — 같은 전략을 PC 두 화면(`StrategyRunList`·`ScheduledStrategyPanel`)·
 *    폰 카드(`scheduled.tsx`)에서 보면 이 ⚠ 줄이 서는데, ★웹으로 보면 ⟪켠 트레일링이
 *    한 번도 안 도는 전략⟫ 과 ⟪제대로 도는 전략⟫ 이 한 글자도 다르지 않았다★.
 *    이 탭은 트레일링을 ⟪숫자로도⟫ 찍지 않아 그 사실을 들을 자리가 0곳이었다.
 *
 * ★살아 있는 다섯에만 적는다★ 문은 위 `STRATEGY_LIVE_STATUSES` ★그 하나★ 이고
 *  PC 목록의 `scheduledGroup(s.status) === 'active'` 와 같은 다섯이다(새 판정 0개) —
 *  청산·만료·취소된 줄은 ★0픽셀★ 이다(이미 끝난 전략은 고칠 수 없다).
 *
 * ★제대로 등록한 고객의 화면은 한 픽셀도 안 바뀐다★ 둘 다 0 초과면 `null` 이다.
 *  트레일링을 안 쓴 전략도 두 칸이 `null` 이라 `null` — ★없는 결함을 지어내지
 *  않는다(§178)★. 구버전 서버가 칸을 안 줘도(`undefined`) 마찬가지로 침묵한다.
 *
 * ★자동보유선을 켠 회는 침묵한다(§178)★ `auto_hold_enabled === true` 면 엔진이
 *  그 가지 끝에서 `return` 으로 정규 매도 로직을 통째로 건너뛰므로
 *  (「자동보유선 관리 중 — 정규 매도 로직 스킵」) ⑴ 의 트레일링 문에 ★한 번도
 *  닿지 않는다★ — 그 전략에 「발동하는 순간 곧바로 청산됨」 은 ★거짓★ 이고,
 *  PC `AutoHoldBadge`·서버 그물(`scheduled_inverted_trailing_reason` 첫 줄)과
 *  정면으로 어긋난다. 판정은 ★한 벌 안★ 에 있다(PC 와 같은 자리).
 *
 * ★금액·수익률·날짜를 한 글자도 말하지 않는다★ 도는가 / 언제 도는가만 적는다.
 */
export function strategyTrailingGateView(
  status: string | null | undefined,
  armPct: unknown,
  distancePct: unknown,
  autoHoldEnabled: unknown,
): StrategyTrailingGateView | null {
  // ★엔진이 이 문을 아예 안 지나는 전략★ — 자동보유선이 정규 매도를 전담한다.
  if (autoHoldEnabled === true) return null;

  // ★안 쓰는 전략·구버전 서버는 침묵★ — 두 칸 다 없으면 결함이 아니다.
  if (!trailingSaved(armPct, distancePct)) return null;

  const st = String(status ?? "").trim();
  if (!(STRATEGY_LIVE_STATUSES as readonly string[]).includes(st)) return null;

  const arm = trailingNum(armPct);
  const dist = trailingNum(distancePct);
  const reason: StrategyTrailingGateReason | null =
    Number.isNaN(arm) || Number.isNaN(dist) || arm === 0 || dist === 0
      ? "off"
      : dist < 0
        ? "inverted_distance"
        : arm < 0
          ? "negative_arm"
          : null;
  if (reason === null) return null;

  return {
    reason,
    text: STRATEGY_TRAILING_GATE_SHORT[reason],
    title: STRATEGY_TRAILING_GATE_NOTE[reason],
  };
}

// ── ⟪청산한 뒤 또 들어가는가⟫ — 반복매매의 진행·한도 ─────────────────────

/** 「↻」 — ★PC 두 화면·폰 카드가 이 줄에 쓰는 그 글머리다★(새 표식 0개). */
export const STRATEGY_RECURSIVE_CYCLE_MARK = "↻";

/** 「✓」 — 한도를 다 채운 줄의 글머리. ★PC·폰이 쓰는 그것이다★. */
export const STRATEGY_RECURSIVE_CYCLE_DONE_MARK = "✓";

/**
 * 서버가 받는 범위와 같게 자른다 — `Field(default=0, ge=0, le=100)`.
 * ★PC·폰 `recursiveCycleNote.ts` 의 `normMax` 와 같은 잣대다★(새 판정 0개).
 */
function recursiveMaxOrNull(raw: unknown): number | null {
  if (typeof raw !== "number" || !Number.isFinite(raw)) return null;
  if (!Number.isInteger(raw) || raw < 0 || raw > 100) return null;
  return raw;
}

/**
 * 센 값이다 — 음수·소수는 서버가 낼 수 없는 값이라 ★반올림하지 않고 버린다★.
 * ★PC·폰 `normCount` 와 같은 잣대다★(새 판정 0개).
 */
function recursiveCountOrNull(raw: unknown): number | null {
  if (typeof raw !== "number" || !Number.isFinite(raw)) return null;
  if (!Number.isInteger(raw) || raw < 0) return null;
  return raw;
}

export interface StrategyRecursiveCycleView {
  /** 줄에 적는 문장 — ★PC·폰 `recursiveCycleNote` 와 한 글자도 같다★. */
  text: string;
  /**
   * 한도를 다 채웠는가 — 엔진이 더는 재진입하지 않는 회다. ★화면이 색·글머리를
   * 고르는 데만 쓴다★(문장을 다시 파싱하지 않게 하려는 것 — PC 와 같은 까닭이다).
   */
  exhausted: boolean;
  /** 글머리 — 위 두 상수 중 하나다(화면이 짓지 않는다). */
  mark: string;
}

/**
 * 이 줄이 ⟪청산한 뒤 또 들어가는가 · 몇 바퀴 남았는가⟫ 를 적는가 (순수)
 *
 * ★왜 있는가(2026-10-17 에 소스로 셌다 · 추측 0건)★
 *  ⑴ ★표시용 값이 아니다 — 엔진의 문(gate)이다★ 엔진은 청산 뒤 재무장할 때
 *    `cycle_count` 를 1 올리고, 그 값이 한도에 닿으면 ★다시 진입하지 않고 그대로
 *    끝낸다★(`scheduled_strategy_engine.py` ::
 *    `if s.recursive_max_cycles and s.cycle_count >= s.recursive_max_cycles: return`).
 *    ⇒ 한도 N 은 「N 번 더 재진입」 이 아니라 ★N 번째 청산에서 끝★ 이다.
 *  ⑵ ★0 은 「반복 0회」 가 아니다★ 위 문의 `and` 앞이 falsy 라 한도 비교를
 *    ⟪아예 하지 않는다⟫ — 청산할 때마다 ★만료일까지★ 다시 진입한다.
 *  ⑶ ★서버는 조회마다 셋을 다 싣고 있었다★ 목록 라우트(`scheduled_strategy.py`
 *    `_to_dict`)가 `"recursive"`(`:263`)·`"recursive_max_cycles"`(`:264`)·
 *    `"cycle_count"`(`:273`)를 넣는다 — ★새 조회 0회 · 새 라우트 0개★ 다(이 탭이
 *    「만료 …」·「⚠️ 신용융자 …」·「종가청산 …」 에 쓰는 ⟪같은 응답⟫ 이다).
 *  ⑷ ★그런데 이 화면은 0글자로 두었다★
 *    `grep -rn "recursive\|반복매매\|재진입" alpha-web-trading/src` 의 적중은
 *    ⟪전역 설정 창⟫ 의 기본값 칸(`SettingsModal.tsx:551`)과 그 동기화 머리말뿐이고
 *    ★등록된 전략의 바퀴 수를 읽는 자리는 0곳★ 이었다 — 같은 전략을 PC 두 화면·
 *    폰 카드에서 보면 이 줄이 서는데(`alpha-desktop/src/lib/recursiveCycleNote.ts` ·
 *    `alpha-mobile/src/lib/recursiveCycleNote.ts`) ★웹으로 보면 ⟪아직 도는 전략⟫ 과
 *    ⟪한도를 다 채워 영영 안 도는 전략⟫ 이 한 글자도 다르지 않았다★. 그 줄은 둘 다
 *    초록 「진입 대기」 한 줄이라 ⟪곧 또 사줄 것⟫ 으로 읽혔다.
 *
 * ★새 낱말을 짓지 않는다(§178)★ 세 문장은 PC·폰 `recursiveCycleNote` 와 ★한 글자도
 *  다르지 않다★ — 시험이 두 소스에서 뽑아 견준다. 「반복매매」 는 이 앱의 전역 설정
 *  창이 이미 쓰는 낱말이고(`SettingsModal.tsx:551`) 글머리 둘도 이 앱에 이미 있다.
 *
 * ★살아 있는 다섯에만 적는다★ 문은 위 `STRATEGY_LIVE_STATUSES` 하나이고 ★PC·폰이
 *  이 줄에 쓰는 그 다섯(`scheduledGroup(...) === 'active'`)과 같다★ — 일시정지는
 *  되돌릴 수 있는 정지라 한도가 그대로 남아 재개하면 이어진다(지금 멈춰 있다는
 *  사실은 같은 줄의 다른 자리가 적으니 겹쳐 말하지 않는다). 청산·만료·취소된 줄에는
 *  ★0픽셀★ 이다 — 다시 돌 일이 없는 줄에 「더 재진입합니다」 는 앞날의 이야기를
 *  지금 일처럼 적는 것이다.
 *
 * ★모르면 침묵한다(§178)★ 반복매매를 안 쓴 전략(`true` 가 아닌 모든 값)·`cycle_count`
 *  를 안 주는 구버전 서버·서버가 낼 수 없는 값은 ★한 글자도 안 적는다★ — 0 으로
 *  가정하면 「아직 한 번도 재진입 안 했다」 는 ⟪거짓⟫ 이 된다. 한도 0(무제한)에
 *  재진입이 0회면 적을 사실이 없어 침묵한다.
 *
 * ★만료일은 이 줄이 겹쳐 적지 않는다★ 엔진은 한도와 ⟪별개로⟫ 만료가 지나면 재무장을
 *  그만두는데, 만료는 같은 줄의 「만료 …」 가 적는 사실이다(PC·폰과 같은 까닭이다).
 * ★금액·수익을 한 글자도 말하지 않는다★ 몇 바퀴 남았는가만 적는다.
 */
export function strategyRecursiveCycleView(
  status: string | null | undefined,
  recursive: unknown,
  maxCycles: unknown,
  cycleCount: unknown,
): StrategyRecursiveCycleView | null {
  // ★`true`(boolean)만 참으로 본다★ — `"true"`·`1`·`{}` 는 참이 아니다(PC·폰과 같은 잣대).
  if (recursive !== true) return null;
  const st = String(status ?? "").trim();
  if (!(STRATEGY_LIVE_STATUSES as readonly string[]).includes(st)) return null;

  const done = recursiveCountOrNull(cycleCount);
  if (done === null) return null;
  const max = recursiveMaxOrNull(maxCycles);
  if (max === null) return null;

  const view = (text: string, exhausted: boolean): StrategyRecursiveCycleView => ({
    text,
    exhausted,
    mark: exhausted ? STRATEGY_RECURSIVE_CYCLE_DONE_MARK : STRATEGY_RECURSIVE_CYCLE_MARK,
  });

  // 한도 0 = 만료까지 무제한.
  if (max <= 0) {
    if (done <= 0) return null;
    return view(`반복매매 재진입 누적 ${done}회 — 만료 전까지 횟수 제한이 없습니다`, false);
  }
  if (done >= max) {
    return view(`반복매매 ${max}회를 다 채웠습니다 — 청산해도 다시 진입하지 않습니다`, true);
  }
  return view(`반복매매 ${max}회 중 ${done}회 끝 — ${max - done}회 더 재진입합니다`, false);
}

// ── ⟪분할매수·분할매도의 다음 조각이 언제 나가는가⟫ ───────────────────────

/**
 * 이 줄이 ⟪분할매수·분할매도의 다음 조각이 언제 나가는가⟫ 를 적는가 (순수)
 *
 * ★왜 있는가(2026-10-16 에 소스로 셌다 · 추측 0건)★
 *  ⑴ ★표시용 값이 아니다 — 엔진의 문(gate)이다★ 분할매수·분할매도가 도는 동안
 *    (`entering`·`exiting`) 엔진은 조각을 체결할 때마다 다음 조각 시각을 적고
 *    (`scheduled_strategy_engine.py:3609`·`:3842`) 그 시각에 닿기 전에는 아무것도
 *    내지 않는다(`:4558`·`:4586` → `_due` · `:3477`).
 *  ⑵ ★서버는 조회마다 싣고 있었다★ 목록 라우트(`scheduled_strategy.py` `_to_dict`)
 *    가 `split_buy_done`·`split_sell_done`·`split_next_at` 을 내려준다 —
 *    ★새 조회 0회 · 새 라우트 0개★ 다.
 *  ⑶ ★그런데 웹 「전략」 탭은 그 시각을 0글자로 두었다★ PC 목록·PC 예약매매 패널·
 *    PC 전략 상세·폰 카드는 이미 그리는데, 웹으로 본 전략에는 조각 수(1/3)만 있고
 *    「그래서 다음은 언제」를 읽을 자리가 0곳이었다.
 *  ⑷ ★만료된 분할매수 조각은 영영 나가지 않는다★ 엔진의 `_expired_blocks_buy`
 *    (`:2133`)가 `_split_buy_tranche`(`:3620`) 맨 앞에서 조각을 전부 막는다 —
 *    그 회에 시각을 적으면 거짓이다. 만료된 분할매도는 그대로 적는다(그 문은
 *    매수만 막는다).
 *
 * ★새 낱말을 짓지 않는다(§178)★ 「분할매수」·「분할매도」는 위 상태 배지
 *  (`STRATEGY_STATUS_LABEL`)이 이미 찍는 그 글자고, 「… 부터 이어집니다」는
 *  엔진이 휴장 회에 제 손으로 적는 그 문장이다.
 *
 * ★모르면 침묵한다★ 분할을 안 쓴 전략·구버전 서버(칸 없음)·못 읽는 시각·
 *  남은 조각이 없는 회·만료된 분할매수는 ★빈 글자★ 다.
 */
export function strategySplitNextAtText(
  status: string | null | undefined,
  splitNextAt: unknown,
  splitBuyDone: unknown,
  splitBuyCount: unknown,
  splitSellDone: unknown,
  splitSellCount: unknown,
  expiresAt: unknown,
): string {
  const st = String(status ?? "").trim();
  const isBuy = st === "entering";
  const isSell = st === "exiting";
  if (!isBuy && !isSell) return "";

  if (isBuy && splitBuyExpired(expiresAt)) return "";

  const rawDone = isBuy ? splitBuyDone : splitSellDone;
  const rawCount = isBuy ? splitBuyCount : splitSellCount;
  if (rawDone === null || rawDone === undefined) return "";
  if (rawCount === null || rawCount === undefined) return "";
  const done = Number(rawDone);
  const count = Number(rawCount);
  if (!Number.isFinite(done) || !Number.isFinite(count)) return "";
  const d = Math.trunc(done);
  const c = Math.trunc(count);
  if (d < 0 || c <= 1) return "";
  const next = d + 1;
  if (next > c) return "";

  const at = kstShortStamp(typeof splitNextAt === "string" ? splitNextAt : null);
  if (!at) return "";

  const what = isBuy ? "분할매수" : "분할매도";
  return `남은 ${what} 조각(${next}/${c})은 ${at} 부터 이어집니다.`;
}

/**
 * 유효기간이 ⟪이미 지났는가⟫ — 그러면 엔진이 분할매수 조각을 막는다.
 * ★모르면 막지 않는다★ 칸이 없거나(구버전 서버) 날짜로 안 읽히면 `false` 다.
 */
function splitBuyExpired(expiresAt: unknown): boolean {
  const exp = parseServerInstant(typeof expiresAt === "string" ? expiresAt : null);
  if (!exp) return false;
  return exp.getTime() <= Date.now();
}

// ── ⟪조각 사이가 몇 초인가⟫ — 분할매수·분할매도 간격 ────────────────────

/**
 * 이 줄이 ⟪조각과 조각 사이가 몇 초인가⟫ 를 적는가 (순수)
 *
 * ★왜 있는가(2026-10-17 에 소스로 셌다 · 추측 0건)★
 *  ⑴ ★표시용 값이 아니다 — 엔진이 다음 조각 시각을 ⟪이 수로⟫ 만든다★
 *    조각을 체결할 때마다
 *    `split_next_at = now + timedelta(seconds=max(0, strategy.split_buy_interval_sec or 0))`
 *    (`scheduled_strategy_engine.py:3738` · 분할매도는 같은 꼴로 `:3972`) 이고,
 *    그 시각에 닿기 전에는 아무것도 내지 않는다(`_due`) ⇒ 바로 위 줄이 적는
 *    ⟪다음 조각 시각⟫ 은 ★이 간격이 만든 수★ 다.
 *  ⑵ ★마지막 조각까지 ⟪간격 × (남은 조각)⟫ 이 걸린다 — 그 동안 익절·손절이
 *    ⟪평가조차 안 된다⟫★ 청산은 `status == "entered"` 갈래에서만 도는데
 *    (`:4727`) 분할매수가 도는 `entering` 갈래는 조각을 보내거나 못 보내거나
 *    ★언제나 `return`★ 이다(`:4694`〜`:4696`) ⇒ 20회 × 3600초로 걸어 둔 전략은
 *    ⟪일부만 든 포지션⟫ 을 손절선 없이 며칠 들고 있다(서버 상한이
 *    `split_*_interval_sec ≤ 3600` · 횟수 ≤ 20 이라 그 설정이 그대로 저장된다 —
 *    `routes/scheduled_strategy.py:145`·`:147`).
 *  ⑶ ★서버는 조회마다 싣고 있었다★ 목록 라우트 `_to_dict` 의
 *    `split_buy_interval_sec`(`scheduled_strategy.py:260`)·
 *    `split_sell_interval_sec`(`:262`) — ★새 조회 0회 · 새 라우트 0개 ·
 *    백엔드 0파일★ 다(바로 위 줄이 쓰는 ⟪같은 응답⟫ 이다).
 *  ⑷ ★그런데 웹은 0글자였다★ 두 칸을 읽는 웹 파일이 ★0개★ 였다
 *    (`split_buy_interval_sec` 웹 0 / PC 10 / 폰 8 · `split_sell_interval_sec`
 *    웹 0 / PC 9 / 폰 7 — BACKLOG `ᵈʳᵛ-ʷᵉᵇᶻᵉʳᵒᶠˡᵈ ㊄` 가 센 수). PC 는 마켓
 *    상세 설정 표가 「분할매수 N회 · M초 간격」 으로 그리고
 *    (`TemplateDetailModal.tsx:178`) 폰도 같은 글자다(`src/lib/marketplace.ts:268`).
 *
 * ★새 낱말 0글자(§178)★ 「분할매수 N회 · M초 간격」 은 PC·폰 마켓 상세가 쓰는
 *  ⟪한 글자도 같은⟫ 그 글자이고, 꼬리 한 문장은 PC 등록·마켓 상세가 분할매수에
 *  적는 그 문장이다(`alpha-desktop/src/lib/scheduledEntry.ts:393`).
 *
 * ★바로 위 줄이 선 회에만 적는다★ 간격은 ⟪다음 조각 시각⟫ 의 까닭이라 그 줄
 *  없이 혼자 서면 ⟪무엇의 간격인가⟫ 를 가리킬 이웃이 없다(BACKLOG 가 「그 이웃
 *  칸이 서 있는 줄에만 적을 것」 이라 못 박아 둔 그 까닭이다) ⇒ 문은
 *  `strategySplitNextAtText` 그 하나를 ★그대로★ 쓴다(새 판정 0개) — 분할을 안
 *  쓴 전략·도는 중이 아닌 줄·남은 조각이 없는 회·만료된 분할매수·못 읽는 시각은
 *  그 줄이 이미 침묵하고, 이 줄도 같이 ★빈 글자★ 다.
 *
 * ★0초·모르는 회는 침묵한다★ 간격이 0(=쉼 없이 이어 낸다)·음수·숫자 아님·칸
 *  없음(구버전 서버)은 ★빈 글자★ 다 — PC `splitInterval`
 *  (`scheduledEntry.ts:386`)이 「값이 없는 템플릿에 「0초 간격」 이라고 쓰면 모르는
 *  것을 단정하는 것이다」 라며 ⟪양수일 때만⟫ 적는 그 잣대 그대로다.
 */
export function strategySplitIntervalText(
  status: string | null | undefined,
  splitNextAt: unknown,
  splitBuyDone: unknown,
  splitBuyCount: unknown,
  splitSellDone: unknown,
  splitSellCount: unknown,
  expiresAt: unknown,
  splitBuyIntervalSec: unknown,
  splitSellIntervalSec: unknown,
): string {
  // ★문은 바로 위 줄 그 하나다★ — 그 줄이 침묵하면 이 줄도 침묵한다(새 판정 0개).
  const next = strategySplitNextAtText(
    status,
    splitNextAt,
    splitBuyDone,
    splitBuyCount,
    splitSellDone,
    splitSellCount,
    expiresAt,
  );
  if (!next) return "";

  const isBuy = String(status ?? "").trim() === "entering";
  const rawGap = isBuy ? splitBuyIntervalSec : splitSellIntervalSec;
  if (rawGap === null || rawGap === undefined) return "";
  const gapNum = Number(rawGap);
  if (!Number.isFinite(gapNum)) return "";
  // 엔진이 `max(0, …)` 로 읽는 정수다 — 양수일 때만 적는다(PC `splitInterval` 과 같다).
  const gap = Math.floor(gapNum);
  if (gap <= 0) return "";

  const c = Math.trunc(Number(isBuy ? splitBuyCount : splitSellCount));
  if (!Number.isFinite(c) || c <= 1) return "";

  const what = isBuy ? "분할매수" : "분할매도";
  // ★꼬리는 ⟪매수 분할⟫ 의 사실이다★ 분할매도는 이미 청산 중이라 평가할 익절·손절이
  //  없다 — 켠 쪽만 말한다(PC `scheduledEntry.ts:392` 가 같은 까닭으로 가른다).
  const tail = isBuy
    ? " 마지막 조각이 들어가기 전까지는 익절·손절을 평가하지 않습니다."
    : "";
  return `${what} ${c}회 · ${gap}초 간격.${tail}`;
}

// ── ⟪내 돈이 몇 차까지 이미 들어갔는가⟫ — 물타기 차수 진행 ────────────

/**
 * 서버가 받는 범위와 같게 자른다 — 등록 폼이 1~10 에서 고르게 하고 엔진도
 * `(dca_max_tiers or 1)` 로 읽는다. ★폰 `dcaTierProgressNote` 의 클램프와 같다★.
 */
function dcaTierClamp(raw: unknown): number {
  return Math.max(1, Math.min(10, Math.round(Number(raw) || 1)));
}

/**
 * 하락 트리거가 0 이라 ⟪엔진이 2차 이후를 평가조차 하지 않는⟫ 회인가.
 * ★폰 `dcaDropGateApplies` 와 같은 잣대다★(새 판정 0개) — 모르는 회(칸 없음)는
 * `false` 다(구버전 서버에 「안 산다」 고 단정하지 않는다).
 */
export function strategyDcaDropGateApplies(maxTiers: unknown, dropPct: unknown): boolean {
  if (dcaTierClamp(maxTiers) <= 1) return false;
  if (dropPct === null || dropPct === undefined) return false;
  return !(Number(dropPct) > 0);
}

/**
 * ⟪왜 2차가 안 오는가⟫ 한 문장 — ★폰 `dcaDropGateListNote` 와 한 글자도 같다★.
 */
export function strategyDcaDropGateText(requestedTiers: unknown): string {
  const n = Math.max(2, Math.min(10, Math.round(Number(requestedTiers) || 2)));
  return `하락 트리거가 0% 이라 ${n}차로 등록돼 있어도 2차 이후는 매수되지 않습니다 — 실제로 실행되는 것은 1차뿐입니다. 2차 이후를 받으려면 취소하고 하락 트리거를 0보다 크게 넣어 다시 등록하세요.`;
}

export interface StrategyDcaTierView {
  /** 차수 진행 한 줄 — ★폰 `dcaTierProgressNote` 와 한 글자도 같다★. */
  text: string;
  /**
   * ⟪왜 2차가 안 오는가⟫ — 하락 트리거가 0 으로 저장된 회만 글자가 있다.
   * 그 회의 `text` 는 꼬리를 ★일부러 떼고★ 사유를 이 줄에 맡긴다(폰과 같은 갈래).
   * 아닌 회는 ★빈 글자★ 다(화면이 0픽셀로 둔다).
   */
  gateText: string;
}

/**
 * 이 줄이 ⟪내 돈이 몇 차까지 이미 들어갔는가⟫ 를 적는가 (순수)
 *
 * ★왜 있는가(2026-10-17 에 소스로 셌다 · 추측 0건)★
 *  ⑴ ★표시용 값이 아니다 — 엔진의 문(gate)이다★ 다음 차수 물타기는
 *    `_dca_should_add`(`scheduled_strategy_engine.py:3108`)가 참일 때만 나가고 그
 *    함수는 ★이 두 칸을 그대로 견준다★ ::
 *      `if (dca_max_tiers or 1) <= 1 or (dca_drop_pct or 0) <= 0: return False` (`:3110`)
 *      `if (dca_current_tier or 0) >= (dca_max_tiers or 1): return False`       (`:3112`)
 *    ⇒ 차수를 다 채운 전략에는 ★더 들어갈 돈이 0원★ 이고, 하락 트리거가 0 이면
 *    3차로 등록해도 ★실제로 나가는 것은 1차뿐★ 이다.
 *  ⑵ ★서버는 조회마다 셋을 다 싣고 있었다★ 목록 라우트(`scheduled_strategy.py`
 *    `_to_dict`)가 `"dca_max_tiers"`(`:256`)·`"dca_drop_pct"`(`:257`)·
 *    `"dca_current_tier"`(`:270`)를 넣는다 — ★새 조회 0회 · 새 라우트 0개★ 다
 *    (이 탭이 「만료 …」·「↻ 반복매매 …」 에 쓰는 ⟪같은 응답⟫ 이다).
 *  ⑶ ★그런데 이 화면은 0글자로 두었다★ 2026-10-17 에
 *    `grep -rn "dca_current_tier\|dca_max_tiers\|물타기" alpha-web-trading/src` 는
 *    ★0건★ 이었다(코인 인스턴스의 「DCA 적립식」 은 이 칸과 무관한 다른 전략이다).
 *    PC 는 같은 칸을 목록·패널·전략 상세 세 곳에서 회차 점·`{tier}/{tiers}` 로
 *    그리고(`StrategyRunList.tsx:745` 묶음) 폰 카드는 이 문장을 그대로 적는데
 *    (`alpha-mobile/src/lib/dcaPlan.ts` `dcaTierProgressNote`) ★웹으로 보면
 *    3차 물타기 전략이 1차만 산 상태인지 3차까지 다 산 상태인지 가릴 길이 0곳★
 *    이었다 — 둘 다 초록 「진입 대기」·「보유 중」 한 줄이었다.
 *
 * ★새 낱말을 짓지 않는다(§178)★ 문장 넷은 폰 `dcaTierProgressNote` 와 ★한 글자도
 *  다르지 않다★(시험이 폰 소스에서 뽑아 견준다). 「물타기 {n}차」 는 엔진이 고객
 *  알림 제목에 쓰는 그 글자고(`scheduled_strategy_engine.py:1236`) 「분할매수」·
 *  「분할매도」 는 이 화면의 상태 배지(`STRATEGY_STATUS_LABEL`)가 이미 찍는다.
 *
 * ★살아 있는 다섯에만 적는다★ 문은 위 `STRATEGY_LIVE_STATUSES` 하나이고 ★폰이
 *  이 줄에 쓰는 그 다섯(`scheduledGroup(...) === 'active'`)과 같다★ — 일시정지는
 *  되돌릴 수 있는 정지라 이미 들어간 차수가 그대로 남고, 멈춰 있다는 사실은 같은
 *  줄의 다른 자리가 적는다. 청산·만료·취소된 줄에는 ★0픽셀★ 이다(지나간 일에
 *  「2차가 남았습니다」 를 적으면 앞날을 지금 일처럼 적는 것이다).
 *
 * ★상태마다 ⟪앞으로⟫ 를 달리 센다(폰과 같은 갈래)★
 *  · `entering`(분할매수 중) → 「체결」 이 아니라 「진행 중」 이다. 엔진은 분할
 *    조각마다 `dca_current_tier = 1` 을 쓰므로(`:3727`) 그 구간의 `1` 은 ⟪1차가
 *    들어가는 중⟫ 이다. 그리고 그 구간에는 2차가 들어올 수 없다 — 물타기 판정은
 *    `status == "entered"` 갈래(`:4728`) 안에만 있고 `entering` 갈래(`:4646`)는
 *    조각만 굴리고 되돌아간다 ⇒ 「언제부터 그 2차를 보는지」 를 적는다.
 *  · `exiting`(분할매도 중) → 차수는 ★정말 체결된★ 수지만 더 들어갈 돈은 0원이다
 *    (`:4699` 갈래는 분할매도만 굴리고 `entered` 로 되돌아오지 않는다) ⇒
 *    「남았습니다」 를 쓰지 않는다.
 *
 * ★모르면 침묵한다(§178)★ 차수를 안 주는 구버전 서버(`undefined`)는 「0차」 라고
 *  단정하지 않고 침묵하고, 아직 1차도 체결되지 않은 줄(`0`)도 침묵한다 — 그 사실은
 *  같은 줄의 상태 글자가 이미 말한다. 회차가 1 이하면 물타기가 아니라 「1/1차」 에
 *  새 사실이 0개다.
 * ★금액·수익을 한 글자도 말하지 않는다★ 몇 차가 들어갔는가만 적는다.
 */
export function strategyDcaTierView(
  status: string | null | undefined,
  maxTiers: unknown,
  currentTier: unknown,
  dropPct: unknown,
): StrategyDcaTierView | null {
  const st = String(status ?? "").trim();
  if (!(STRATEGY_LIVE_STATUSES as readonly string[]).includes(st)) return null;

  const tiers = dcaTierClamp(maxTiers);
  if (tiers <= 1) return null;
  if (currentTier === null || currentTier === undefined) return null;
  const tier = Math.max(0, Math.min(tiers, Math.round(Number(currentTier) || 0)));
  if (tier <= 0) return null;

  const entering = st === "entering";
  const head = `물타기 ${tier}/${tiers}차 ${entering ? "진행 중" : "체결"}`;

  // ★청산 중은 ⟪앞으로⟫ 를 세지 않는다 — 더 들어갈 돈이 0원이다(위 머리말).★
  if (st === "exiting") {
    return { text: `${head} — 분할매도 중이라 추가 매수는 없습니다`, gateText: "" };
  }
  // 2차 이후가 아예 안 도는 전략에는 남은 차수를 세지 않는다 — 아래 사유 줄이 말한다.
  if (strategyDcaDropGateApplies(maxTiers, dropPct)) {
    return { text: head, gateText: strategyDcaDropGateText(tiers) };
  }
  if (tier >= tiers) return { text: `${head} — 남은 차수가 없습니다`, gateText: "" };
  if (entering) {
    return {
      text: `${head} — ${tier + 1}차 이후는 분할매수가 끝난 뒤부터 매수됩니다`,
      gateText: "",
    };
  }
  return { text: `${head} — ${tiers - tier}차가 남았습니다`, gateText: "" };
}

// ── ⟪다음 차수는 얼마에 들어오는가⟫ — 물타기 트리거 가격 ─────────

/** 엔진이 이 문을 ⟪지금⟫ 평가하는 상태 — `_check_exit_condition` 의 `entered` 갈래 하나다. */
const STRATEGY_DCA_GATE_STATUS = "entered";

/** 유한한 양수만 수로 센다. 못 읽으면 `null` — 0 으로 바꿔 적지 않는다(§178). */
function strategyPositiveOrNull(v: unknown): number | null {
  const n = typeof v === "number" ? v : NaN;
  return Number.isFinite(n) && n > 0 ? n : null;
}

/**
 * ⟪다음 차수 물타기가 얼마에 매수되는가⟫ 한 줄 (순수)
 *
 * ★왜 있는가(2026-10-17 에 소스로 셌다 · 추측 0건)★
 *  ⑴ ★표시용 값이 아니다 — 엔진의 문(gate)이 보는 ⟪그 수⟫ 다★ 다음 차수는
 *    `_dca_should_add`(`scheduled_strategy_engine.py:3108`)가 참일 때만 나가고
 *    그 함수가 재는 기준은 ★「직전 차수 체결가」★ 다 ::
 *      `base = strategy.dca_last_fill_price or strategy.entry_fill_price`  (`:3114`)
 *      `trigger = base * (1 - strategy.dca_drop_pct / 100.0)`              (`:3117`)
 *      `return current_price <= trigger`                                   (`:3118`)
 *  ⑵ ★그 기준은 「평단」 과 ⟪다른 수⟫ 다★ 2차가 체결되는 그 자리에서 엔진은
 *    둘을 ★서로 다른 값으로★ 적는다(`:3187`·`:3193` 묶음) ::
 *      `s.entry_fill_price = _weighted_avg(...)`  ← 가중평균(=「평단」)
 *      `s.dca_last_fill_price = fill_px`          ← ★그 차수의 체결가★
 *    그래서 2차가 들어간 뒤로 둘은 갈라지고, 3차의 트리거는 평단보다 더 아래다.
 *  ⑶ ★서버는 조회마다 싣고 있었다★ 목록 라우트(`routes/scheduled_strategy.py` `_to_dict`)가
 *    `"dca_last_fill_price"`(`:271`)·`"entry_fill_price"`(`:288`)·`"dca_drop_pct"`(`:257`)·
 *    `"buy_halted"`(`:315`)를 다 싣는다 — ★새 조회 0회 · 새 라우트 0개 · 백엔드 0파일★
 *    다(바로 위 차수 줄이 쓰는 ⟪같은 응답⟫ 이다).
 *  ⑷ ★그런데 웹은 0글자였다★ 2026-10-17 에 `dca_last_fill_price` 를 읽는 웹
 *    파일이 ★0개★ 였다(웹 0 / PC 5 / 폰 3). 바로 위 줄이 「물타기 2/3차 체결 —
 *    1차가 남았습니다」 를 적는데 ⟪그 1차가 얼마에 들어오는가⟫ 는 가릴 길이
 *    0곳이었다 — 고객은 ⟪평단에서 N% 아래⟫ 로 짐작해 둘 사이 구간에서 들어올 줄
 *    알았던 돈을 기다렸다(PC 한 벌의 머리말에 적어 둔 그 일이다).
 *
 * ★새 낱말 0글자(§178)★ 문장은 PC 한 벌
 * (`alpha-desktop/src/lib/dcaNextTriggerNote.ts` `dcaNextTriggerNote`)의 ★머리 문장
 * 그대로★ 다 — 시험이 PC 소스에서 뽑아 견준다. 「물타기 {n}차」 는 엔진이 고객
 * 알림 제목에 쓰는 그 글자다(`engine:3133` — `tier_label = f"물타기 {tier + 1}차"`).
 *
 * ★PC 꼬리말(「평단」 과 갈라졌다)은 ⟪일부러 떼었다⟫ — 이 탭에 「평단」 이 0개다★
 * PC 는 바로 위 상자에 평단을 큰 숫자로 찍어 두고 그 수와 기준이 갈라졌다는 꼬리를
 * 붙이는데, 이 탭의 전략 줄은 평단을 ★0픽셀★ 로 둔다(`grep "평단" ` 의 목록 줄
 * 적재 0건). 화면에 없는 수를 「위 「평단」 」 으로 가리키면 고객이 찾을 것이 0곳이다
 * — PC 한 벌이 `avgLabel` 을 둔 그 길과 같은 길이다(§178).
 *
 * ★모르면 침묵한다(§178) — 문은 엔진의 그 다섯 줄 그대로다(새 판정 0개)★
 *  · `status !== 'entered'` → 0픽셀. 그 문은 `entered` 갈래 ★안에만★ 있다 —
 *    `entering` 은 조각만 굴리고 `exiting` 은 분할매도만 굴리며 둘 다 되돌아오지 않는다.
 *  · `buy_halted === true` → 0픽셀. 엔진이 그 회에 이 문을 ★건너뛴다★
 *    (`engine:4783` — `if not buy_halted and _dca_should_add(...)`). 그 사실은 같은 줄의
 *    매수정지 줄(`strategyBuyHaltedText`)이 이미 적는다.
 *  · 회차 1 이하 · 하락 트리거 0 이하 → 0픽셀(엔진도 `False` 다 · `:3110`).
 *    트리거 0 의 사유는 바로 위 `strategyDcaDropGateText` 줄이 이미 말한다 —
 *    같은 자리에서 두 줄이 서로 다른 말을 하지 않는다.
 *  · 남은 차수 0(`current >= tiers`) → 0픽셀(엔진도 `False` 다 · `:3112`).
 *    ★「남은 차수가 없습니다」 로 바꿔 적지 않는다★ 그것은 바로 위 차수 줄의 말이다.
 *  · 기준가를 못 읽으면(둘 다 0 · 구버전 서버) → 0픽셀(엔진도 `base <= 0` 에 `False` · `:3115`).
 *  · 하락이 100% 이상으로 저장된 옛 행 → 트리거가 0 이하라 0픽셀(엔진이
 *    그 값으로는 사실상 사지 않는다 — 없는 가격을 적지 않는다).
 *
 * ★표기를 새로 만들지 않는다★ 가격은 이 파일의 `strategyEntryPriceText` 한 벌이다 —
 * 자산군을 보고 자릿수를 정하므로 1원 미만 코인이 0 으로 사라지지 않고, 국내
 * 선물·옵션은 `pt` 로 적는다(「원」 을 붙이면 승수분의 1 로 잘못 말하는 것이다).
 * ★수량·수익을 한 글자도 말하지 않는다★ 이 줄은 ⟪가격 둘⟫ 과 ⟪차수⟫ 뿐이다.
 */
export function strategyDcaNextTriggerText(input: {
  /** `s.status`. 엔진이 이 문을 평가하는 갈래는 `entered` ★하나★ 다. */
  status: unknown;
  /** `s.buy_halted`. 켜져 있으면 엔진이 이 문을 건너뛴다 — 0픽셀. */
  buyHalted: unknown;
  /** `s.dca_max_tiers`. 1 이하면 물타기가 아니다. */
  tiers: unknown;
  /** `s.dca_current_tier`. 지금까지 체결된 차수 수. */
  currentTier: unknown;
  /** `s.dca_drop_pct`. 0 이하면 엔진이 2차 이후를 평가조차 안 한다. */
  dropPct: unknown;
  /** `s.dca_last_fill_price` — 엔진이 보는 기준가. 0 이면 평단으로 떨어진다. */
  lastFillPrice: unknown;
  /** `s.entry_fill_price` — 기준가의 갈음값(엔진의 `or` 뒷자리). */
  entryFillPrice: unknown;
  /** `s.asset_class`. 가격 표기의 자릿수·단위를 정한다. */
  assetClass: unknown;
}): string {
  if (String(input.status ?? "").trim() !== STRATEGY_DCA_GATE_STATUS) return "";
  if (input.buyHalted === true) return "";

  const tiers = dcaTierClamp(input.tiers);
  if (tiers <= 1) return "";

  const drop = strategyPositiveOrNull(input.dropPct);
  if (drop === null) return "";

  // ★못 읽는 회(`undefined`)를 0 으로 보는 것까지 엔진과 같다★
  //   (`strategy.dca_current_tier or 0`).
  const current = Math.max(0, Math.round(Number(input.currentTier) || 0));
  if (current >= tiers) return "";

  // ★`or` 의 순서까지 엔진과 같다★ `dca_last_fill_price or entry_fill_price`.
  const base =
    strategyPositiveOrNull(input.lastFillPrice) ?? strategyPositiveOrNull(input.entryFillPrice);
  if (base === null) return "";

  const trigger = base * (1 - drop / 100);
  if (!Number.isFinite(trigger) || trigger <= 0) return "";

  return (
    `다음 ${current + 1}차 물타기는 ${strategyEntryPriceText(trigger, input.assetClass)} 이하가 되면 매수됩니다 ` +
    `(직전 차수 체결가 ${strategyEntryPriceText(base, input.assetClass)} 에서 ${drop}% 하락).`
  );
}

// ── ‹끝난 줄› 이 ⟪왜 끝났는지⟫ ───────────────────────────

/**
 * 엔진이 행에 적어 둔 `exit_reason` → ★고객 말★. ★PC 표와 한 글자도 같다★
 * (`alpha-desktop/src/lib/scheduledExitReasonLabel.ts` `EXIT_LABELS` · 새 어훈 0단어 ·
 * 시험이 PC 소스를 읽어 견춘다). 한글은 백엔드가 제 `_EXIT_REASON_LABELS` 에
 * 들고 있는 말이다 — 알림 본방·서버 로그와 같은 낱말이어야 고객이 고객지원에
 * 물을 때 말이 어그나지 않는다.
 */
/**
 * ★`circuit_breaker` 는 ⟪급락⟫ 과 아무 상관이 없다 — 2026-10-15 에 말을 바로잡았다★
 * 엔진이 그 사유를 적는 자리는 ★1곳★ 이고(`scheduled_strategy_engine.py:1652`)
 * 그 블록은 주문이 연속 최종실패해 전략을 자동 정지하는 자리다 — ⟪가격⟫ 을 보는
 * 줄이 0줄이다. 진짜 「급락 안전장치」 는 사유가 `stop_loss` 다(`:4813`).
 * 같은 화면이 바로 아래에 `STRATEGY_CIRCUIT_HINT`·「📌 마지막 실패 사유」 를 적는데,
 * 표가 「급락 안전장치」 라고 적으면 ★그 두 줄이 서로 반대말을 했다★.
 * 근거 전문은 PC 사본(`scheduledExitReasonLabel.ts`) 머리말에 있다.
 */
// ── ⟪이 전략은 어떤 조건에서 사는가⟫ — 진입조건 ────────────────────────────

/**
 * ⟪진입조건⟫ 칸 이름 — ★폰 카드가 그 칸에 쓰는 그 낱말이다★
 * (`alpha-mobile/app/(tabs)/scheduled.tsx` `detailLabel` · 새 낱말 0글자).
 */
export const STRATEGY_ENTRY_CONDITION_LABEL = "진입조건";

/**
 * 진입조건 ⟪가격⟫ 표기 — ★PC·폰 한 벌(`scheduledPriceText`)의 그 셈이다★
 * (`alpha-desktop/src/api/backend.ts` · `alpha-mobile/src/api/client.ts`).
 *
 * ★왜 `toLocaleString()` 하나로는 안 되는가★ 그 머리말이 까닭을 적어 두었다 —
 * 기본 3자리라 $0.00001234 짜리 코인의 진입가가 ★'0'★ 이 되고 단위가 없어
 * $185.32 가 '185.32원' 처럼 읽힌다. 국내 선물·옵션은 통화가 아니라 ★지수
 * 포인트★ 라 '원' 을 붙이면 값을 승수(25만원)분의 1 로 잘못 말한다.
 *
 * ★금액 쪽은 PC `paperMoney` 를 그 자리에 펼친 것이다★ 달러는 두 자리·`$`,
 * 원화는 반올림·`원` — 새 표기 0개다.
 */
function strategyEntryPriceText(price: number, assetClass: unknown): string {
  const ac = typeof assetClass === "string" ? assetClass.toLowerCase() : "";
  if (ac === "kr_futures" || ac === "kr_options") {
    const pd =
      price >= 1 ? 2 : Math.max(2, Math.min(8, Math.ceil(-Math.log10(price)) + 3));
    return `${price.toLocaleString("ko-KR", {
      minimumFractionDigits: 2,
      maximumFractionDigits: pd,
    })}pt`;
  }
  const usd = ac === "us_stock" || ac === "spot" || ac === "futures";
  if (usd ? price >= 1 : price >= 1000) {
    return usd
      ? `$${price.toLocaleString("en-US", {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        })}`
      : `${Math.round(price).toLocaleString("ko-KR")}원`;
  }
  const digits = Math.max(2, Math.min(8, Math.ceil(-Math.log10(price)) + 3));
  const body = price.toLocaleString(usd ? "en-US" : "ko-KR", {
    maximumFractionDigits: digits,
  });
  return usd ? `$${body}` : `${body}원`;
}

/**
 * ⟪이 전략은 어떤 조건에서 사는가⟫ 한 마디 — ★아직 사지 않은 살아 있는 줄에만★.
 *
 * ★왜 있는가(2026-10-17 에 소스로 셌다 · 추측 0건)★
 *  ⑴ ★엔진이 ⟪실제로⟫ 이 칸으로 사거나 안 산다★ `_entry_met`
 *    (`scheduled_strategy_engine.py`)이 `entry_condition_type` 으로 갈라
 *    `entry_value` 를 그대로 견준다 — 지정가 이하/이상·RSI 임계·MA 기간이
 *    전부 그 한 수다. 표시용 값이 아니다.
 *  ⑵ ★서버는 조회마다 둘을 다 싣고 있었다★ `_to_dict` 의
 *    `entry_condition_type`(`scheduled_strategy.py:239`)·`entry_value`(`:240`) —
 *    ★새 조회 0회 · 새 라우트 0개★ 다(이 탭이 「만료 …」·차수 줄에 쓰는 ⟪같은
 *    응답⟫ 이다).
 *  ⑶ ★그런데 이 탭은 0글자였다★ `grep -rn "entry_condition_type|entry_value"
 *    alpha-web-trading/src` 가 ★0건★ 이었다. 그래서 ⟪즉시 시장가로 사는 전략⟫ 과
 *    ⟪지정가 70,000원 이하를 기다리는 전략⟫ 과 ⟪RSI 30 을 기다리는 전략⟫ 이
 *    초록 「진입 대기」 한 줄로 ★한 글자도 다르지 않았다★ — 기다리는 값을 잘못
 *    적어 둔 전략(영영 안 닿는 지정가)을 웹에서 가려낼 길이 0곳이었다.
 *    PC 목록은 같은 칸을 「감시중 · 진입 ≤ 70,000」 으로 그리고
 *    (`StrategyRunList.tsx:910`) 폰 카드는 「진입조건」 칸에 그 글자를 적는다
 *    (`scheduled.tsx:1382`).
 *
 * ★문을 PC 와 같이 ⟪아직 사지 않은 줄⟫ 로 둔다★ PC 는 `entry_fill_price > 0` 이면
 *  이 자리에 ⟪체결 정보⟫ 를 적고 진입조건을 안 적는다(`StrategyRunList.tsx:860`) —
 *  이미 산 전략에 「진입 ≤ 70,000 을 기다립니다」 는 지난 이야기다. 거기에 이 탭의
 *  형제 줄들과 같은 ⟪살아 있는 다섯⟫ 을 겹친다(청산·만료·취소된 줄은 ★0픽셀★).
 *
 * ★글자는 PC·폰 한 벌(`scheduledEntryLabel`)의 그 글자다★ — 새 낱말 0글자.
 *  값을 쓰지 않는 조건에 숫자를 붙이지 않고(`macd_cross_up`·`bb_lower`),
 *  `finq_condition` 의 `entry_value` 는 ★가격이 아니라 조건식 ID★ 라 숫자를 떼고
 *  「조건검색식 충족」 만 적는다(붙이면 고객이 '진입 12' 를 진입가로 읽는다).
 *
 * ★모르는 조건 이름은 ⟪침묵⟫ 이다 — 여기만 PC 와 갈라지고, 까닭을 적는다(§178)★
 *  PC·폰은 표에 없는 이름을 ⟪원문 그대로⟫ 찍는다(`default: return t`). 이 탭은
 *  그 자리를 ★0픽셀★ 로 둔다 — 그 원문은 `macd_cross_up` 같은 ⟪백엔드 내부
 *  이름⟫ 이고, 이 탭에는 그 글자를 풀어 줄 이웃 칸이 0개다(PC 는 같은 줄에
 *  「감시중」 과 격자 칸 이름이 선다). ⟪오늘도 0글자⟫ 와 같아 고객이 잃는 것이
 *  0개이고, 영문 내부 이름을 고객 화면에 세우지 않는다.
 *
 * @returns 적을 글자. 적을 것이 없으면 ★빈 글자★ 다(화면이 0픽셀로 둔다).
 */
export function strategyEntryConditionText(
  status: unknown,
  entryConditionType: unknown,
  entryValue: unknown,
  assetClass: unknown,
  entryFillPrice: unknown,
): string {
  const st = typeof status === "string" ? status.trim() : "";
  if (!(STRATEGY_LIVE_STATUSES as readonly string[]).includes(st)) return "";
  // ★이미 산 줄은 체결 정보가 그 자리를 말한다★ PC 와 같은 문이다.
  const filled = Number(entryFillPrice);
  if (Number.isFinite(filled) && filled > 0) return "";
  const t = typeof entryConditionType === "string" ? entryConditionType.trim() : "";
  // ★칸을 안 주는 구버전 서버에는 한 글자도 적지 않는다★ 「즉시 진입」 으로
  //   가정하면 그 자체가 거짓이다(§178).
  if (!t) return "";
  const raw = Number(entryValue);
  const v = Number.isFinite(raw) ? raw : 0;
  const price = () => (v > 0 ? strategyEntryPriceText(v, assetClass) : "—");
  switch (t) {
    case "market":
      return "즉시 진입";
    case "price_below":
      return `진입 ≤ ${price()}`;
    case "price_above":
      return `진입 ≥ ${price()}`;
    case "rsi_below":
      return `RSI ≤ ${v.toLocaleString()}`;
    case "macd_cross_up":
      return "MACD 골든크로스";
    case "ma_cross_up":
      return `MA5×${(5 <= v && v <= 120 ? v : 20).toLocaleString()} 골든크로스`;
    case "bb_lower":
      return "볼린저 하단 터치";
    case "finq_condition":
      return "조건검색식 충족";
    default:
      return "";
  }
}


// ── ⟪이 전략은 어디서 파는가⟫ — 목표선·엔진이 끊는 선 ──────────────────────

/**
 * 칸 이름 — ★폰 카드가 쓰는 그 낱말이다★
 * (`alpha-mobile/app/(tabs)/scheduled.tsx` `detailLabel` 의 「매도조건」 · 새 낱말 0글자).
 */
export const STRATEGY_EXIT_GATE_LABEL = "매도조건";

/** 아래쪽 선의 머리말 가운데 ⟪손절선 쪽⟫ — ★PC `exitSavedCutText` 의 그 글자다★. */
export const STRATEGY_EXIT_CUT_SL_HEAD = "SL";

/**
 * 목표선 표기 — ★PC·폰 한 벌(`exitSavedTpText` · `alpha-desktop/src/lib/exitGate.ts`)과
 * 한 글자도 같다★(`TP +2%` · `TP -2%` · 모르면 `TP ?`).
 *
 * ★아래쪽 선과 성격이 다르다 — `abs` 를 씌우지 않는다★ 엔진의 익절 조건에는 `abs` 가
 * ⟪없다⟫ — `scheduled_strategy_engine.py` `_check_exit_condition` 의
 * `if change_pct >= (strategy.take_profit_pct or 999)`. 그래서 음수로 저장된 목표는
 * 진입 직후부터 조건이 참이라 ★진짜로 곧바로 익절 청산된다★ — 손절처럼 `abs` 로
 * 찍으면 「+2% 에서 판다」 는 거짓말이 된다(PC 한 벌의 그 까닭 그대로다).
 *
 * ★0 도 그대로 `TP +0%` 다★ 엔진의 `or 999` 로 익절이 아예 안 걸리는 값인데, 그
 * 사실은 이 탭이 아직 적지 않는다 — ⟪표기에서 숨기지 않는 것⟫ 이 PC 와 같은 규칙이다.
 */
export function strategyExitTpText(takeProfitPct: unknown): string {
  const tp = holdCutNum(takeProfitPct);
  // 서버가 목표 수익률을 안 내려주면 몇 %인지 모른다 — 아는 척하지 않는다(§178).
  if (tp === null) return "TP ?";
  return tp < 0 ? "TP " + tp + "%" : "TP +" + tp + "%";
}

/**
 * 아래쪽 선 표기 — ★PC·폰 한 벌(`exitSavedCutText`)과 한 글자도 같다★
 * (`SL -1.5%` · `보유선 -15%` · 모르면 `SL -?`).
 *
 * ★엔진과 같은 판정으로 ⟪어느 선을 부를지⟫ 고른다★ 보유선이 0보다 크면 엔진은
 * 손절선을 ⟪평가조차 하지 않는다⟫(`_check_exit_condition` 의 `if/elif`) — 그 판정은
 * 이 파일의 `strategyHoldLineCutView` 와 ★같은 잣대★ 다(`!= null` 로 고르지 않는다).
 *
 * ★찍는 부호는 엔진과 같이 `abs` 다★ 엔진은 두 선을 모두 `change_pct <= -abs(...)`
 * 로 평가하므로 손절 `-1.5` 도 `1.5` 와 ⟪같은 자리⟫ 에서 끊는다 — 저장된 값을 그대로
 * 찍으면 `SL --1.5%` 가 되어 어디서 끊는지 읽을 수 없는 말이 된다(PC 가 그래서 고쳤다).
 */
export function strategyExitCutText(
  stopLossPct: unknown,
  holdLinePct: unknown,
): string {
  const hold = holdCutNum(holdLinePct);
  const atHold = hold !== null && hold > 0;
  const head = atHold ? STRATEGY_HOLD_LINE_LABEL : STRATEGY_EXIT_CUT_SL_HEAD;
  let pct: number | null;
  if (atHold) {
    pct = Math.abs(hold as number);
  } else {
    const sl = holdCutNum(stopLossPct);
    pct = sl === null ? null : Math.abs(sl);
  }
  // 서버가 손절률을 안 내려주면 몇 %에서 끊는지 모른다 — 아는 척하지 않는다(§178).
  return pct === null ? head + " -?" : head + " -" + pct + "%";
}

/**
 * 이 줄이 ⟪이 전략은 어디서 파는가⟫ 를 적는가, 적는다면 무슨 글자인가 (순수)
 *
 * ★왜 고객 가치가 있는가(2026-10-17 에 소스로 셌다 · 추측 0건)★
 *  ⑴ ★표시용 값이 아니다 — 엔진이 파는 자리다★ `_check_exit_condition` 이
 *    `change_pct >= (strategy.take_profit_pct or 999)` 로 익절을 내고, 그 아래
 *    `if hold_line and hold_line > 0: change_pct <= -abs(hold_line)` /
 *    `elif change_pct <= -abs(strategy.stop_loss_pct or 999)` 로 끊는다
 *    ⇒ ★이 세 칸이 ⟪실제로 청산 주문이 나가는 가격⟫ 을 정한다★.
 *  ⑵ ★서버는 조회마다 셋을 다 싣고 있었다★ `_to_dict` 의 `take_profit_pct` ·
 *    `stop_loss_pct` · `hold_line_pct` — ★새 조회 0회 · 새 라우트 0개★ 다
 *    (이 탭이 「만료 …」·「진입조건 …」·차수 줄에 쓰는 ⟪같은 응답⟫ 이다).
 *  ⑶ ★그런데 웹은 0글자였다★ `take_profit_pct`(`takeProfitPct` 포함)를 읽는
 *    웹 파일이 ★0개★ 였다 — 같은 전략을 PC 「전략」 목록은 「목표선 +2%」·
 *    「손절 -1.5%」 두 칸으로(`StrategyRunList.tsx:1009`), PC 예약매매 카드와
 *    폰 카드는 「매도조건 TP +2% / SL -1.5%」 한 줄로
 *    (`ScheduledStrategyPanel.tsx:2040` · `scheduled.tsx:1898`) 진작부터 그린다.
 *    ★웹으로 보면 ⟪+2% 에서 파는 전략⟫ 과 ⟪+50% 까지 안 파는 전략⟫ 이 초록
 *    「진입 대기」 한 줄로 한 글자도 다르지 않았다★.
 *  ⑷ 이 파일의 `strategyHoldLineCutView` 머리말이 「이 탭에는 그 라벨이 설
 *    ⟪매도조건 줄⟫ 자체가 없어」 라고 적어 두었다 — ★그 줄이 이것이다★.
 *
 * ★살아 있는 다섯에만 적는다★ 문은 `STRATEGY_LIVE_STATUSES` ★그 하나★ 다
 *  (형제 줄들과 같은 다섯 · 새 판정 0개) — 청산·만료·취소된 줄은 ★0픽셀★ 이다
 *  (끝난 줄의 청산 자리는 `exitReasonLabel`·`exitFillHint` 가 말한다).
 *
 * ★자동보유선을 켠 회는 침묵한다(§178)★ `auto_hold_enabled === true` 면 엔진이 그
 *  가지 끝에서 `return` 으로 ⟪정규 매도 로직을 통째로 건너뛴다⟫(「자동보유선 관리
 *  중 — 정규 매도 로직 스킵」) ⇒ ⑴ 의 세 칸에 ★한 번도 닿지 않는다★ — 그 전략에
 *  「TP +2% / SL -1.5%」 는 정면으로 거짓이다(형제 줄 `strategyHoldLineCutView`·
 *  `strategyTrailingGateView`·PC `AutoHoldBadge` 와 같은 침묵이다).
 *
 * ★셋 다 모르는 회(구버전 서버)는 0픽셀이다★ 「TP ? / SL -?」 는 고객이 읽을
 *  글자가 아니다 — 한 칸이라도 아는 회에만 줄이 선다(아는 쪽은 적고 모르는 쪽은
 *  PC 와 같은 `?` 다 · §178).
 *
 * ★금액을 한 글자도 말하지 않는다★ 어디서 파는가(%)만 적는다 — 평단·예상
 *  청산가는 이 탭이 쥔 값이 아니다(지어내지 않는다).
 *
 * @returns 적을 글자. 적을 것이 없으면 ★빈 글자★ 다(화면이 0픽셀로 둔다).
 */
export function strategyExitGateText(
  status: unknown,
  takeProfitPct: unknown,
  stopLossPct: unknown,
  holdLinePct: unknown,
  autoHoldEnabled: unknown,
): string {
  // ★엔진이 정규 매도 로직을 아예 안 지나는 전략★ — 자동보유선이 그 자리를 전담한다.
  if (autoHoldEnabled === true) return "";
  const st = typeof status === "string" ? status.trim() : "";
  if (!(STRATEGY_LIVE_STATUSES as readonly string[]).includes(st)) return "";
  if (
    holdCutNum(takeProfitPct) === null &&
    holdCutNum(stopLossPct) === null &&
    holdCutNum(holdLinePct) === null
  ) {
    return "";
  }
  return (
    strategyExitTpText(takeProfitPct) +
    " / " +
    strategyExitCutText(stopLossPct, holdLinePct)
  );
}

// ── ⟪내 돈이 한 번에 얼마 나가는가⟫ — 1회 투입 ──────────────────────────────

/**
 * 칸 이름 — ★PC 전략마켓 상세 표가 같은 칸에 쓰는 그 낱말이다★
 * (`alpha-desktop/src/components/marketplace/TemplateDetailModal.tsx:106`
 * `label: '1회 투입'` · 새 낱말 0글자).
 *
 * ★왜 PC 목록의 「투입금」 을 안 베꼈는가(§178)★ 같은 값을 PC 「전략」 목록은
 * 격자 칸 「투입금」 으로 적는데(`StrategyRunList.tsx:1049`), 이 탭에는 ★같은 줄에
 * 「물타기 2/3차 체결 — 1차가 남았습니다」 가 서는 자리★ 가 있다
 * (`strategyDcaTierView`). 그 옆에서 「투입금 100,000원」 은 ⟪이 전략에 들어간 돈이
 * 10만원⟫ 으로 읽히는데 엔진은 차수마다 `entry_size_value × 배수^(차수-1)` 을
 * ★추가로★ 산다(`_execute_dca_add:3135`) — 10만·3차·배수2 는 실제로 70만원이다. 「1회 투입」
 * 은 물타기를 켠 회에도 ⟪한 번에 나가는 돈⟫ 그대로라 거짓이 되지 않는다.
 */
export const STRATEGY_ENTRY_SIZE_LABEL = "1회 투입";

/**
 * 수량 단위 — ★PC 한 벌(`scheduledQtyUnit` · `alpha-desktop/src/api/backend.ts:4690`)과
 * 같은 표다★(선물·옵션=계약 · 주식=주 · 그 밖=개 · 새 낱말 0글자).
 */
function strategyEntrySizeUnit(assetClass: unknown): string {
  const ac = typeof assetClass === "string" ? assetClass.toLowerCase() : "";
  if (ac === "kr_futures" || ac === "kr_options") return "계약";
  return ac === "stock" || ac === "us_stock" ? "주" : "개";
}

/**
 * 이 줄이 ⟪한 번에 얼마가 나가는가⟫ 를 적는가, 적는다면 무슨 글자인가 (순수)
 *
 * ★왜 있는가(2026-10-17 에 소스로 셌다 · 추측 0건)★
 *  ⑴ ★표시용 값이 아니다 — 엔진이 ⟪실제로 그만큼 주문을 낸다⟫★
 *    `_execute_entry`(`scheduled_strategy_engine.py:2340`)가 이 값을 `_calc_qty`
 *    (`:1790`)에 넘기고, 그 한 벌이 `entry_size_type` 으로 갈라 수량을 만든다
 *    (`usdt`·`krw` → `size_value / 현재가` · `shares` → 그 수 그대로 ·
 *    `percent_balance` → `(주문가능잔고 × %) / 현재가`). 차수 물타기도 같은 값에
 *    배수를 곱해 ★추가로★ 산다(`_execute_dca_add:3135`)
 *    ⇒ 이 두 칸이 ⟪내 계좌에서 한 번에 빠지는 돈(또는 걸리는 계약 수)⟫ 을 정한다.
 *
 * ★분할매수를 켠 회에도 거짓이 되지 않는다★ 엔진의 조각 하나는
 *  `(entry_size_value or 0) / count`(`_split_buy_tranche:3625`)라 ⟪조각들의 합⟫ 이
 *  이 값이다 — 그래서 칸 이름이 「1회 주문」 이 아니라 ★「1회 투입」★ 이다.
 *  ⑵ ★서버는 조회마다 둘을 다 싣고 있었다★ `_to_dict` 의
 *    `entry_size_type`(`scheduled_strategy.py:241`)·`entry_size_value`(`:242`) —
 *    ★새 조회 0회 · 새 라우트 0개★ 다(이 탭이 「만료 …」·「진입조건 …」·「매도조건 …」·
 *    차수 줄에 쓰는 ⟪같은 응답⟫ 이다).
 *  ⑶ ★그런데 웹은 0글자였다★ `entry_size_type`·`entry_size_value`(camelCase 포함)를
 *    읽는 웹 파일이 ★0개★ 였다 — 같은 전략을 PC 「전략」 목록은 격자 칸 「투입금
 *    100,000원」 으로(`StrategyRunList.tsx:1049`), PC·폰은 그 값으로 물타기 총
 *    투입금까지 적는다(`webhookDcaPlan.ts` · `alpha-mobile/src/lib/dcaPlan.ts`).
 *    ★웹으로 보면 ⟪10만원 거는 전략⟫ 과 ⟪1,000만원 거는 전략⟫ 이 초록 「진입 대기」
 *    한 줄로 한 글자도 다르지 않았다★ — 기본값이 그대로 실린 전략(PC
 *    `RegisterConfirmModal` 머리말이 적어 둔 그 사고)을 웹에서 가려낼 길이 0곳이었다.
 *
 * ★단위는 PC 한 벌(`scheduledSizeText`)의 그 갈림이다 — 새 표기 0개★
 *  `percent_balance` → 「잔고 20%」 · `shares` → 「3계약」·「10주」·「0.0001개」 ·
 *  `krw`·`usdt`·미지정 → 정산 통화 금액(PC `paperMoney` 의 그 꼴 — 달러 두 자리·`$`,
 *  원화 반올림·`원`). 등록 폼이 자산군마다 다른 타입을 고르므로
 *  (국내선물·옵션은 ★계약 수★ · 웹훅은 ★잔고 %★) 타입을 안 보고 금액으로 찍으면
 *  3계약이 「3원」 이 된다.
 *
 * ★계약 수·잔고 %에 금액을 한 글자도 붙이지 않는다(§178)★ 승수(선물 25만원)·
 *  증거금률·잔고를 이 탭이 쥐고 있지 않다 — 금액으로 바꿔 적으면 지어내는 것이다
 *  (폰 `dcaPlan.dcaAmountKnown`·PC `webhookDcaAmountKnown` 이 같은 자리에서 침묵하는
 *  그 까닭이다). 그래서 ★칸 이름만 「1회 투입」 이고 값은 제 단위 그대로★ 다.
 *
 * ★살아 있는 다섯에만 적는다★ 문은 `STRATEGY_LIVE_STATUSES` ★그 하나★ 다(형제 줄들과
 *  같은 다섯 · 새 판정 0개) — 청산·만료·취소된 줄에 「1회 투입 …」 을 적으면
 *  ⟪앞으로 그만큼 또 나간다⟫ 로 읽히는데 그 줄에서 나갈 돈은 0원이다.
 *
 * ★모르면 침묵한다★ 값이 없거나 0 이하면 ★0픽셀★ 이다 — 서버가 `entry_size_value`
 *  를 `or 0` 으로 내려주므로(`scheduled_strategy.py:242`) 0 은 ⟪0원을 넣는다⟫ 가
 *  아니라 ⟪모른다⟫ 다. PC 는 그 자리에 `—` 를 찍지만(격자 칸이라 자리가 비면 표가
 *  어긋난다) 이 탭은 전폭 한 줄이라 줄을 아예 세우지 않는다.
 *
 * @returns 적을 글자. 적을 것이 없으면 ★빈 글자★ 다(화면이 0픽셀로 둔다).
 */
export function strategyEntrySizeText(
  status: unknown,
  entrySizeType: unknown,
  entrySizeValue: unknown,
  assetClass: unknown,
): string {
  const st = typeof status === "string" ? status.trim() : "";
  if (!(STRATEGY_LIVE_STATUSES as readonly string[]).includes(st)) return "";
  const v = Number(entrySizeValue);
  // ★0·음수·못 읽는 값은 ⟪모른다⟫ 다★ — 「0원을 넣는 전략」 을 지어내지 않는다.
  if (!Number.isFinite(v) || v <= 0) return "";
  const t = typeof entrySizeType === "string" ? entrySizeType.trim().toLowerCase() : "";
  // ⟪잔고 비율⟫ — 금액을 모른다(잔고가 이 탭에 0개다 · PC 와 같은 글자다).
  if (t === "percent_balance") {
    return `잔고 ${v.toLocaleString(undefined, { maximumFractionDigits: 2 })}%`;
  }
  // ⟪계약 수·주식 수⟫ — 승수·증거금률을 모르니 금액으로 바꾸지 않는다(§178).
  if (t === "shares") {
    return `${v.toLocaleString(undefined, { maximumFractionDigits: 8 })}${strategyEntrySizeUnit(assetClass)}`;
  }
  // ⟪금액⟫ — 정산 통화는 자산군이 정한다(백엔드 `fx_rate.detect_currency` 와 같은 구분).
  const ac = typeof assetClass === "string" ? assetClass.toLowerCase() : "";
  const usd = ac === "us_stock" || ac === "spot" || ac === "futures";
  return usd
    ? `$${v.toLocaleString("en-US", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })}`
    : `${Math.round(v).toLocaleString("ko-KR")}원`;
}

// ── ⟪물타기 차수마다 돈이 몇 배로 커지는가⟫ — 차수를 다 채운 총 투입금 ──────

/**
 * 1회 투입이 ★금액★ 인 입력 타입인가 — 계약 수·잔고 비율이면 아니다.
 *
 * ★폰 한 벌(`alpha-mobile/src/lib/dcaPlan.ts` `dcaAmountKnown`)과 한 글자도 같다★
 * (새 판정 0개 · 시험이 폰 소스를 읽어 견준다).
 *
 * ★바로 위 `strategyEntrySizeText` 와 ⟪미지정⟫ 에서 갈리는데, 그것이 맞다★
 *  그 함수는 타입이 빈 글자인 옛 행을 ⟪금액⟫ 으로 적는다(서버 기본값이 `krw` 라
 *  1회 투입 한 줄은 그래도 참이다). 그러나 ★여러 차수를 곱해 총액을 만드는 일★ 은
 *  그 추정 위에 서면 안 된다 — 타입이 `shares` 였던 옛 행에 「최대 700,000원」 을
 *  적으면 ⟪없는 지출을 지어내는 것⟫ 이다(§178). 폰·PC 가 같은 자리에서 `krw`·
 *  `usdt` 둘만 받는 그 까닭이고, 모르면 ★침묵한다★.
 */
export function strategyDcaAmountKnown(entrySizeType: unknown): boolean {
  const st = typeof entrySizeType === "string" ? entrySizeType.trim().toLowerCase() : "";
  return st === "krw" || st === "usdt";
}

/**
 * 등록된 회차를 ★다 채웠을 때 들어가는 총 투입금★ — Σ perTier × 배수^(차수-1).
 *
 * ★PC `alpha-desktop/src/lib/dcaPreview.ts` `dcaPlannedTotal` · 폰
 *  `alpha-mobile/src/lib/dcaPlan.ts` `dcaPlannedTotal` 과 같은 함수다★ 클램프
 *  (회차 1~10 정수 · 배수 최소 1)까지 같다 — 갈라지면 ★같은 전략을 PC·폰·웹으로
 *  보는 고객이 다른 금액을 읽는다★.
 *
 * ★엔진이 정말 그렇게 산다★ `_execute_dca_add`(`scheduled_strategy_engine.py:3120`)는
 *  체결된 차수 `tier` 에서 `mult = (dca_multiplier or 1.0) ** tier` 를 만들어
 *  `size_value = entry_size_value * mult` 를 ★추가로★ 사므로(`:3134`·`:3135`),
 *  2차가 `배수^1`·3차가 `배수^2` 다 ⇒ 1차부터 n차까지의 합이 이 수다.
 */
export function strategyDcaPlannedTotal(
  perTierAmount: unknown,
  multiplier: unknown,
  tiers: unknown,
): number {
  const n = Math.max(1, Math.min(10, Math.round(Number(tiers) || 1)));
  const perTier = Number(perTierAmount) || 0;
  if (perTier <= 0) return 0;
  const mult = Math.max(1, Number(multiplier) || 1);
  let cum = 0;
  for (let i = 1; i <= n; i++) cum += perTier * Math.pow(mult, i - 1);
  return cum;
}

/**
 * 금액 표기 — 바로 위 `strategyEntrySizeText` 의 금액 갈래와 ★한 글자도 같다★
 * (PC `paperMoney`·폰 `planMoneyText` 의 그 규약 — 달러 두 자리·`$` · 원화 반올림·`원`).
 * 시험이 두 함수의 출력을 나란히 견주므로 갈라지면 깨진다.
 */
function strategyPlanMoneyText(value: number, assetClass: unknown): string {
  const ac = typeof assetClass === "string" ? assetClass.toLowerCase() : "";
  const usd = ac === "us_stock" || ac === "spot" || ac === "futures";
  return usd
    ? `$${value.toLocaleString("en-US", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })}`
    : `${Math.round(value).toLocaleString("ko-KR")}원`;
}

export interface StrategyDcaPlanInput {
  /** 줄의 상태 — ⟪살아 있는 다섯⟫ 에만 글자를 준다(아래 머리말). */
  status: unknown;
  /** `entry_size_type` — `krw`·`usdt` 가 아니면 금액을 모른다. */
  entrySizeType: unknown;
  /** `entry_size_value` — 1차 투입금. */
  entrySizeValue: unknown;
  /** `dca_max_tiers` — 최대 차수. */
  tiers: unknown;
  /** `dca_multiplier` — 차수별 매수금액 배수. */
  multiplier: unknown;
  /** `dca_drop_pct` — 다음 차수 트리거(직전 차수 체결가 대비 하락%). */
  dropPct: unknown;
  /** `asset_class` — 정산 통화를 가른다. */
  assetClass: unknown;
}

/**
 * 이 줄이 ⟪차수를 다 채우면 내 돈이 최대 얼마 들어가는가⟫ 를 적는가 (순수)
 *
 * ★왜 있는가(2026-10-17 에 소스로 셌다 · 추측 0건)★
 *  ⑴ ★표시용 값이 아니다 — 엔진이 차수마다 ⟪그 배수만큼⟫ 더 산다★
 *    `_execute_dca_add`(`scheduled_strategy_engine.py:3120`)가
 *    `mult = (dca_multiplier or 1.0) ** tier` 로 `entry_size_value` 를 키워
 *    `_calc_qty` 에 넘긴다(`:3134`·`:3135`) ⇒ 10만원·3차·배수2 는 실제로
 *    ★70만원★(10만 + 20만 + 40만)이다. 바로 위 「1회 투입 100,000원」 한 줄만
 *    읽은 고객은 ⟪이 전략에 10만원이 걸려 있다⟫ 고 읽는다.
 *  ⑵ ★서버는 조회마다 네 칸을 다 싣고 있었다★ 목록 라우트(`scheduled_strategy.py`
 *    `_to_dict`)의 `dca_max_tiers`(`:256`)·`dca_drop_pct`(`:257`)·
 *    `dca_multiplier`(`:258`)·`entry_size_value`(`:242`) — ★새 조회 0회 ·
 *    새 라우트 0개 · 백엔드 0파일★ 이다(이 탭이 「1회 투입 …」·「물타기 n/m차 …」
 *    에 쓰는 ⟪같은 응답⟫ 이다).
 *  ⑶ ★그런데 웹은 배수를 0글자로 두었다★ 2026-10-17 에 `dca_multiplier`
 *    (camelCase 포함)를 읽는 웹 파일이 ★0개★ 였다(PC 14 · 폰 13). 폰 카드는 이
 *    문장을 진작부터 적고(`alpha-mobile/app/(tabs)/scheduled.tsx:1524` →
 *    `dcaPlan.dcaPlanNote`) PC 는 같은 셈을 `dcaPreview.dcaPlannedTotal` 로 쥔다.
 *    ★웹으로 보면 ⟪한 번에 10만원⟫ 과 ⟪차수를 채우면 70만원⟫ 이 같은
 *    「1회 투입 100,000원」 한 줄이었다★ — 방금 선 그 줄과 「물타기 2/3차 체결」
 *    줄을 둘 다 읽고도 ⟪합이 얼마인가⟫ 를 셀 길이 0곳이었다.
 *
 * ★새 낱말 0글자★ 문장은 폰 한 벌(`dcaPlanNote`)과 ★한 글자도 다르지 않다★
 *  (시험이 폰 소스에서 뽑아 견준다) — 갈라지면 같은 전략을 폰과 웹으로 보는 고객이
 *  다른 금액·다른 말을 읽는다.
 *
 * ★살아 있는 다섯에만 적는다★ 문은 `STRATEGY_LIVE_STATUSES` ★그 하나★ 다(형제
 *  줄들과 같은 다섯 · 새 판정 0개 · 폰이 이 줄에 쓰는 `isActive` 와 같은 갈래) —
 *  청산·만료·취소된 줄에서 ⟪들어갑니다⟫ 는 앞날을 지금 일처럼 적는 것이고, 그 줄에서
 *  나갈 돈은 0원이다.
 *
 * ★빈 글자인 회(= 화면이 ★0픽셀★ 로 둔다 · 폰과 같은 네 갈래)★
 *  · 1차 투입금이 없거나 0 이하 — 서버가 `or 0` 으로 내려주는 ⟪모른다⟫ 다.
 *  · 회차가 1 이하 — 총액이 곧 1회 투입이라 ★위 줄에 더할 사실이 0개★ 다.
 *  · ★하락 트리거가 0★ — 엔진이 2차 이후를 평가조차 하지 않아(`_dca_should_add:3110`)
 *    실제로 들어가는 돈이 1차뿐이다. 그때 총액을 적으면 ⟪없는 지출을 지어내는
 *    것⟫ 이다(§178) ⇒ 이 줄은 침묵하고, 같은 자리의 `strategyDcaTierView` 가 쥔
 *    사유 줄(`strategyDcaDropGateText`)이 ★그 까닭을 말한다★. 두 줄은 ★배타적★
 *    이다 — 같은 자리에서 서로 다른 말을 하지 않는다. 모르는 회(칸 없음)는
 *    종전대로 판단하지 않는다(구버전 서버에 단정하지 않는다).
 *  · ★1회 투입이 금액이 아니다(계약 수·잔고 비율)★ 승수(선물 25만원)·증거금률·
 *    잔고를 이 탭이 쥐고 있지 않아 금액으로 바꿔 적으면 지어내는 것이다 —
 *    위 `strategyDcaAmountKnown` 머리말이 그 갈림이다(폰 `dcaAmountKnown` 한 벌).
 *
 * @returns 적을 글자. 적을 것이 없으면 ★빈 글자★ 다.
 */
export function strategyDcaPlanText(input: StrategyDcaPlanInput): string {
  const st = typeof input.status === "string" ? input.status.trim() : "";
  if (!(STRATEGY_LIVE_STATUSES as readonly string[]).includes(st)) return "";

  const perTier = Number(input.entrySizeValue) || 0;
  if (perTier <= 0) return "";
  if (!strategyDcaAmountKnown(input.entrySizeType)) return "";

  // ★회차·배수 클램프는 PC·폰 한 벌의 그것이다★ — 갈라지면 금액이 갈라진다.
  const tiers = dcaTierClamp(input.tiers);
  if (tiers <= 1) return "";

  // 하락 트리거가 0 이면 엔진이 2차를 아예 안 산다 — 사유 줄에 맡기고 침묵한다.
  if (strategyDcaDropGateApplies(input.tiers, input.dropPct)) return "";

  const mult = Math.max(1, Number(input.multiplier) || 1);
  const totalText = strategyPlanMoneyText(
    strategyDcaPlannedTotal(perTier, mult, tiers),
    input.assetClass,
  );
  const perTierText = strategyPlanMoneyText(perTier, input.assetClass);
  const multText =
    mult > 1
      ? `차수마다 ×${mult.toLocaleString(undefined, { maximumFractionDigits: 2 })}`
      : "차수마다 같은 금액";
  return `${tiers}차까지 다 채우면 최대 ${totalText}이 들어갑니다 — 1차 ${perTierText} · ${multText}`;
}

/**
 * ★`expired` 는 ⟪이 전략의 유효기간⟫ 과 아무 상관이 없다 — 2026-10-15 에 말을 바로잡았다★
 * 그 사유를 적는 자리는 백엔드에 ★1곳★ 이고(`services/license_service.py:273` ·
 * `stop_user_trading` 안 · 같은 줄에서 `status = "cancelled"`), 그 함수를 부르는 세
 * 자리는 전부 ⟪계정⟫ 사정이다(`license_service.py:468` 라이선스 만료 ·
 * `trial_expiry_scheduler.py:166` 무료체험 만료 · `admin_members.py:199` 어드민 정지).
 * 전략의 `expires_at` 갈래(`scheduled_strategy_engine.py:4301`)는 `status = "expired"`
 * 만 적고 `exit_reason` 을 ★한 글자도 안 적는다★ ⇒ 「유효기간 만료」 는 그 사건을
 * ★한 번도 가리킨 적이 없었다★. 근거 전문은 PC 사본 머리말에 있다.
 * (낱말은 서버 것이다 — `instance_manager._account_locked_stop_notice:164`.)
 */
export const STRATEGY_EXIT_REASON_LABELS: Record<string, string> = {
  take_profit: "목표가 도달(TP)",
  stop_loss: "손절가 도달(SL)",
  trailing_stop: "트레일링 스탑",
  hold_line_stop: "자동보유선 이탈",
  circuit_breaker: "서킷브레이커 정지(주문 연속 실패)",
  auto_hold_done: "자동보유 종료",
  auto_hold_floor: "자동보유선 플로어",
  auto_hold_final: "자동보유선 마무리",
  close_time: "종가 청산",
  expired: "라이선스 만료·계정 정지",
};

/**
 * 청산 사유 한 마디. ★못는 사유를 지우지 않는다(§178)★ 표에 없으면
 * 원문 그대로 남긴다 — 번칸으로 만들면 고객은 무엇 때문에 잘렸는지 영영 못 본다
 * (PC `scheduledExitReasonLabel` 이 그렇게 된 그 줄이다).
 */
export function strategyExitReasonLabel(reason?: string | null): string {
  const r = (reason ?? "").trim();
  if (!r) return "";
  return STRATEGY_EXIT_REASON_LABELS[r] ?? r;
}

/**
 * 이 줄이 ⟪왜 끝났는가⟫ 를 상황 글자 옆에 적을 것인가, 적으면 무슨 말인가 (순수)
 *
 * ★왜 있는가(2026-10-15 에 소스로 셀다 · 추정 0건)★
 *  ❱ ★서버는 조회마다 싫고 있다★ 목록 라우트
 *    (`alpha-backend/app/api/routes/scheduled_strategy.py` `_to_dict`)가
 *    `"exit_reason": s.exit_reason or ""`(`:292`) 를 싱는다(새 조회 0회).
 *  ❲ ★그런데 이 화면은 그 칸을 0글자로 닫었다★ 줄은 상황 글자하나라
 *    「청산 완료」 가 ⟪목표가에 닿아 끝난 것⟫ 인지 ⟪손절⟫ 인지 ⟪급락 안전장치⟫
 *    인지 가릴 길이 없었고, ★더 나쁜 한 줄은 `paused` 다★ — 서킷분레이커가
 *    세운 정지도(`scheduled_strategy_engine.py:1652` `exit_reason =
 *    "circuit_breaker"` + `status='paused'` · `:3048`) 고객이 스스로 눌러 둔
 *    「일시정지」 와 ★똑같이 보여★ 재개하면 될 일로 읽혔다.
 *  ❳ ★끝난 줄에만 싣리는 것이 아니다★ 엔진은 분할매도 첫 조각에서
 *    `s.exit_reason = reason` 을 적고 `status = "exiting"` 으로 두기 때문에
 *    (`:3951`·`:3960`) 「분할매도 중」 줄도 제 사유를 들고 있다.
 *  ❴ ★살아 있는 줄에 후진 사유가 남지 않는다★ 재개는 그 칸을 부운다
 *    (`:2075` `s.exit_reason = None`) · 재무장도 부운다(`:4934` `= ""`).
 *    ⇒ 칸이 차 있으면 ★지금 사심★ 이다 — 그래서 상황을 더 갈라 보지 않는다.
 *  ❵ ★PC·폰은 이미 한글로 적는다★ PC `scheduledExitReasonLabel` ·
 *    폰 `scheduledBestWorst.scheduledExitReasonLabel` ⇒ 웹만 갈려 있었다.
 *
 * ★같은 사실을 두 번 적지 않는다★ `status === "expired"` 에 사유가 `expired` 인
 *  회는 ★빈 글자★ 다. ★그 짝은 서버가 내지 않는다(2026-10-15 에 쟀다)★ —
 *  `exit_reason='expired'` 를 적는 한 자리는 같은 줄에서 `status = "cancelled"` 로
 *  바꾸고, `status='expired'` 를 적는 자리는 `exit_reason` 을 안 적는다. 그래서 이
 *  가드는 ⟪지금은 닿지 않는 회⟫ 이고, 둘이 함께 오는 날을 위해 그대로 둔다.
 *
 * ★모르면 말하지 않는다(§178)★ 칸이 비었거나 글자가 아니면 ★0글자★ 다 —
 *  「사유 없음」 같은 말을 지어 적지 않는다.
 */
export function strategyExitReasonText(
  status: string | null | undefined,
  reason: unknown,
): string {
  const r = typeof reason === "string" ? reason.trim() : "";
  if (!r) return "";
  if (String(status ?? "").trim() === "expired" && r === "expired") return "";
  return strategyExitReasonLabel(r);
}

/**
 * 「라이선스 만료·계정 정지」로 끝난 줄에 ★무엇을 해야 하는지★ 를 덧붙인다.
 *
 * ★왜 있는가★ 바로 위 `exitReasonLabel` 은 ⟪사유 이름⟫ 만 말한다 — 같은 사건에
 * 서버가 인스턴스 쪽 안내에는 적어 두는 "다시 등록해야 한다 · 고객센터 번호" 가
 * 이 줄에는 0글자였다. PC `scheduledExpiredDetailNote`(조각 `ᵈʳᵛ-ᵉˣᵖʳᵈˡᶜⁿˢ ㊁`)가
 * 이미 같은 구멍을 닫아 둔 그 문장을 ★한 글자도 다르지 않게★ 가져온다 — 전화번호도
 * 이 앱이 이미 쓰는 그 상수(`SUPPORT_PHONE`)를 그대로 쓴다(새 번호 짓지 않는다).
 *
 * `exit_reason === 'expired'` 일 때만 적는다(`status` 는 안 본다) — 위
 * `STRATEGY_EXIT_REASON_LABELS` 머리말이 센 대로, 그 값이 서는 회는 `status` 가
 * 이미 `cancelled` 로 바뀌어 있다.
 */
export const STRATEGY_EXPIRED_DETAIL_NOTE =
  `다시 하시려면 새로 등록해 주셔야 합니다. 라이선스 갱신·계정 정지 해제는 ` +
  `고객센터 ${SUPPORT_PHONE} 로 문의해 주세요.`;

export function strategyExpiredDetailNote(reason: unknown): string {
  return (typeof reason === "string" ? reason.trim() : "") === "expired"
    ? STRATEGY_EXPIRED_DETAIL_NOTE
    : "";
}

// ── ⟪왜 자동으로 멈췄는가⟫ — 서킷브레이커가 세운 줄 ────────────────────────

/**
 * 「📌 마지막 실패 사유: 」 머리 — ★PC 두 화면이 쓰는 그 글자다★
 * (`ScheduledStrategyPanel.tsx`·`StrategyRunList.tsx` · 새 낱말 0단어 ·
 * 시험이 PC 소스를 읽어 견준다). 서버 알림 본문도 같은 말을 쓴다
 * (`scheduled_strategy_engine.py:1666` `📌 마지막 실패 사유: {reason_short}`) —
 * 고객이 알림을 들고 고객지원에 물을 때 말이 어긋나지 않는다.
 */
export const STRATEGY_LAST_FAIL_PREFIX = "📌 마지막 실패 사유: ";

/** 거절 시각 뒤에 붙는 한 낱말 — ★PC 와 같다★(`(09/11 15:42 KST 거절)`). */
export const STRATEGY_LAST_FAIL_AT_SUFFIX = " 거절";

/**
 * 자동 정지된 줄에 적는 한 마디 — ★PC `StrategyRunList` 의 그 문장 그대로다★.
 * ★이 말이 없으면 안 되는 까닭★ 서킷브레이커 정지는 ⟪자동 재개가 없다⟫
 * (`scheduled_strategy_engine.py:1662` 「자동 재개 없음 — 원인 확인 후 수동 재개 필요」).
 * 고객이 스스로 눌러 둔 「일시정지」 와 글자가 같으면 ⟪가만 두면 다시 돈다⟫ 고 읽는다.
 */
export const STRATEGY_CIRCUIT_HINT =
  "연속 실패로 자동 정지되었습니다. 원인 확인 후 재개하세요.";

/**
 * 이 줄이 ⟪서킷브레이커가 세운 줄⟫ 인가 — ★PC `isCircuit` 판정 그대로다★
 * (`StrategyRunList.tsx:622` `isPaused && s.exit_reason === 'circuit_breaker'`).
 *
 * ★그 조합을 적는 자리가 서버에 ⟪한 곳뿐⟫ 이다★
 * `scheduled_strategy_engine.py:1651~1652` 가 `s.status = "paused"` 와
 * `s.exit_reason = "circuit_breaker"` 를 ★나란히★ 적는다
 * (`grep -rn 'exit_reason = "circuit_breaker"' app/` → 1건 · 시험이 센다).
 */
export function strategyIsCircuitPaused(
  status: string | null | undefined,
  exitReason: unknown,
): boolean {
  return (
    String(status ?? "").trim() === "paused" &&
    (typeof exitReason === "string" ? exitReason.trim() : "") === "circuit_breaker"
  );
}

/** 자동 정지된 줄이 스스로 말하는 것. 그런 줄이 아니면 `null`(★0픽셀★). */
export interface StrategyCircuitView {
  /** 늘 적는 한 마디 — ⟪자동 재개가 없다⟫. */
  hint: string;
  /**
   * 「📌 마지막 실패 사유: …」 한 줄. ★서버가 사유를 안 줬으면 빈 글자★ 다 —
   * 「사유 미상」 을 화면이 지어 적지 않는다(그 말이 맞을 때는 서버가 직접 쓴다).
   */
  failText: string;
  /** `(09/11 15:42 KST 거절)` — 시각을 모르면 ★빈 글자★. */
  failAtText: string;
}

/**
 * 자동 정지된 줄이 ⟪왜⟫ 멈췄는지 (순수)
 *
 * ★왜 있는가(2026-10-15 에 소스로 셌다 · 추측 0건)★
 *  ⑴ ★서버는 조회마다 두 칸을 싣는다★ 목록 라우트
 *    (`alpha-backend/app/api/routes/scheduled_strategy.py` `_to_dict`)가
 *    `"last_fail_reason"`(`:307`)·`"last_fail_at"`(`:308`)를 내려준다(새 조회 0회).
 *  ⑵ ★그런데 이 화면은 그 둘을 0글자로 두었다★ 서킷브레이커가 세운 줄은
 *    「일시정지」 한 마디뿐이라, 고객이 스스로 눌러 둔 일시정지와 ★글자가 같았다★ —
 *    ⟪브로커가 내 주문을 세 번 거절했다⟫ 는 사실도, ⟪자동 재개가 없다⟫ 는 사실도
 *    화면 어디에도 없었다. [재개] 를 눌러도 같은 사유로 또 멈춘다.
 *  ⑶ ★PC 는 두 화면에서 이미 그린다★ `ScheduledStrategyPanel.tsx:2558` ·
 *    `StrategyRunList.tsx:1681` — ⟹ 같은 전략을 ★어느 화면으로 보느냐로 갈려 있었다★.
 *  ⑷ ★시각이 없으면 사유가 반쪽이다★ 거절 문자열에는 시각이 거의 없어 ⟪장중 거절⟫
 *    (증거금·호가·종목 문제)인지 ⟪장 마감 뒤 거절⟫(그 시간대에 주문을 안 받는
 *    거래소)인지 가릴 수 없다 — PC `scheduledFailAt.ts` 머리말이 그 둘의 조치가
 *    다르다는 것을 적어 두었다. 그래서 시각을 ★같이★ 적는다.
 *
 * ★모르면 말하지 않는다(§178)★ 서킷 줄이 아니면 `null` · 사유 칸이 비었으면 그
 *  줄만 빈 글자 · 시각이 안 읽히면 괄호째 0픽셀이다. 어느 자리도 지어 메우지 않는다.
 */
export function strategyCircuitView(raw: unknown): StrategyCircuitView | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  if (!strategyIsCircuitPaused(typeof o.status === "string" ? o.status : "", o.exit_reason)) {
    return null;
  }
  const reason = typeof o.last_fail_reason === "string" ? o.last_fail_reason.trim() : "";
  const at = kstShortStamp(typeof o.last_fail_at === "string" ? o.last_fail_at : null);
  return {
    hint: STRATEGY_CIRCUIT_HINT,
    failText: reason ? `${STRATEGY_LAST_FAIL_PREFIX}${reason}` : "",
    failAtText: reason && at ? `(${at}${STRATEGY_LAST_FAIL_AT_SUFFIX})` : "",
  };
}

// ── ⟪왜 아직 안 샀는지⟫ — 엔진이 30초마다 다시 쓰는 한 문장 ────────────────

/** 점검 진단 줄 머리 — ★PC·폰이 쓰는 그 표식 그대로다★(새 표식 0개). */
export const STRATEGY_CHECK_NOTE_MARK = "🔍";

/**
 * 시각 뒤에 붙는 한 마디 — ★PC·폰과 한 글자도 같다★
 * (`(15:42 KST부터 같은 상태)`).
 *
 * ★왜 「점검한 때」 가 아니라 「부터 같은 상태」 인가★ 엔진은 30초마다 평가하지만
 *  ⟪글자까지 같은 문장⟫ 은 최대 5분 다시 쓰지 않는다
 *  (`scheduled_strategy_engine.py:4257` `throttle_sec` 갈래). 「점검 15:42」 라고
 *  적으면 장외에 멀쩡히 도는 엔진이 ★5분째 멈춘 것★ 처럼 보인다(§178) —
 *  PC 가 그 까닭을 제 주석에 적어 두었고 폰도 같은 말을 쓴다.
 */
export const STRATEGY_CHECK_AT_SUFFIX = "부터 같은 상태";

/** 점검 진단 한 줄. 그릴 것이 없으면 `null`(★0픽셀★). */
export interface StrategyCheckNoteView {
  /** ★서버가 쓴 문장 그대로★ — 이 화면은 한 글자도 짓지 않는다. */
  text: string;
  /** `(15:42 KST부터 같은 상태)` — 시각을 못 읽으면 ★빈 글자★(괄호째 0픽셀). */
  atText: string;
}

/**
 * ⟪왜 아직 안 샀는지⟫ 를 그 줄이 말하게 한다 (순수)
 *
 * ★왜 있는가(2026-10-15 에 소스로 셌다 · 추측 0건)★
 *  ⑴ ★서버는 조회마다 두 칸을 싣는다★ 목록 라우트
 *    (`alpha-backend/app/api/routes/scheduled_strategy.py` `_to_dict`)가
 *    `"last_check_at"`(`:313`)·`"last_check_note"`(`:314`)를 내려준다 —
 *    ★새 조회 0회 · 새 라우트 0개★ 다.
 *  ⑵ ★그런데 이 화면은 그 둘을 0글자로 두었다★
 *    (`grep -rn "last_check" alpha-web-trading/src` → ★0건★ 이었다).
 *    「전략」 탭의 줄은 초록 「진입 대기」 한 마디뿐이라, ⟪조건이 아직 안 맞아
 *    기다리는 중⟫ 인지 ⟪휴장이라 아예 안 보는 중⟫ 인지 ⟪엔진이 죽은 것⟫ 인지
 *    고를 길이 ★0개★ 였다 — 고객이 할 수 있는 일은 멀쩡한 전략을 껐다 켜는 것뿐이다.
 *  ⑶ ★PC·폰은 이미 세 화면에서 그린다★ `StrategyRunList.tsx:1647` ·
 *    `ScheduledStrategyPanel.tsx:545` · `StrategyPanel.tsx:1271` ·
 *    `alpha-mobile/app/(tabs)/scheduled.tsx:2048`
 *    ⟹ 같은 전략을 ★어느 화면으로 보느냐로 갈려 있었다★.
 *  ⑷ ★상태 문을 새로 짓지 않았다★ PC `checkNoteWhileWatching`
 *    (`strategyRunPausedSummary.ts:287` — `pending_entry`·`entered`·`entering`·
 *    `exiting`)은 이 파일의 `STRATEGY_WATCHING_STATUSES` 와 ★같은 넷★ 이고,
 *    PC 화면이 거기에 `isPaused` 를 ★또 한 갈래로★ 더한다
 *    (`StrategyRunList.tsx:1635`). 그 합집합 그대로다.
 *  ⑸ ★끝난 줄에는 적지 않는다★ `exited`·`expired`·`cancelled` 의
 *    `last_check_note` 는 ⟪지나간 때의 문장⟫ 이라 지금 일처럼 적으면 §178 위반이다
 *    (엔진이 그 줄을 더 이상 보지 않아 문장이 굳는다).
 *
 * ★모르면 말하지 않는다(§178)★ 문장이 비면 `null`(0픽셀) · 시각이 안 읽히면
 *  괄호째 0픽셀이다. 「점검 기록 없음」 같은 말을 화면이 지어 적지 않는다.
 */
export function strategyCheckNoteView(raw: unknown): StrategyCheckNoteView | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const status = typeof o.status === "string" ? o.status.trim() : "";
  const engineWatching =
    status === "paused" ||
    (STRATEGY_WATCHING_STATUSES as readonly string[]).includes(status);
  if (!engineWatching) return null;
  const note = typeof o.last_check_note === "string" ? o.last_check_note.trim() : "";
  if (!note) return null;
  const at = kstTimeStamp(typeof o.last_check_at === "string" ? o.last_check_at : null);
  return {
    text: `${STRATEGY_CHECK_NOTE_MARK} ${note}`,
    atText: at ? `(${at}${STRATEGY_CHECK_AT_SUFFIX})` : "",
  };
}

// ── ⟪엔진이 지금 살아 있는가⟫ — throttle 과 무관한 나이(초) ─────────────────

/**
 * 「엔진이 멈췄다」 고 말하기 시작하는 나이(초).
 *
 * ★PC·폰과 같은 수다★ `alpha-desktop/src/lib/enginePulse.ts` ·
 *  `alpha-mobile/src/lib/enginePulse.ts` 의 `ENGINE_STALE_SEC` 와 ★같다★
 *  (시험이 두 소스를 읽어 견준다). 루프 주기는 30초(체결 감시 중이면 10초)라
 *  한 주기만 넘겨도 경고하면 거짓 경고가 난다 — ★세 주기★ 가 그 기준이다.
 */
export const ENGINE_STALE_SEC = 90;

/** 엔진 생존 한 토막. 그릴 것이 없으면 `null`(★0픽셀★). */
export interface StrategyEnginePulse {
  /** 🔍 줄 뒤에 ⟪· ⟫ 를 붙여 잇는 글자. ★PC·폰과 한 글자도 같다★ */
  text: string;
  /** 멈춘 것으로 보이는가 — 화면이 ★색만★ 고르는 데 쓴다. */
  stale: boolean;
}

/**
 * 나이(초) → 그 줄에 이어 적을 글자 (순수)
 *
 * ★왜 ⟪점검 시각⟫ 과 따로인가(§178)★ 위의 `(…부터 같은 상태)` 는 백엔드 throttle
 *  때문에 장외에 ★최대 5분 뒤처진다★ — ⟪글자까지 같은 문장⟫ 은 5분 동안 다시 쓰지
 *  않는다(`scheduled_strategy_engine.py` `_record_check` · `throttle_sec=300`).
 *  그것만 보면 ★30초마다 멀쩡히 도는 엔진★ 을 죽은 줄 알고 전략을 껐다 켠다.
 *  이 값은 throttle 과 ⟪무관하게⟫ 루프가 돌 때마다 갱신되므로 그 판단에 쓴다.
 *
 * ★근거(2026-10-15 에 소스로 셌다 · 추측 0건)★
 *  ⑴ ★서버는 조회마다 이 칸을 싣는다★ 목록 라우트가 `_with_engine_pulse`
 *    (`alpha-backend/app/api/routes/scheduled_strategy.py:510`)를 지나며 줄마다
 *    `engine_poll_age_sec` 를 넣는다 — ★새 조회 0회 · 새 라우트 0개★ 다.
 *  ⑵ ★⟪안 실리는 회⟫ 가 아니라 ⟪`None` 이 실리는 회⟫ 다★ 그 함수는 `try` 가
 *    깨져도 `age = None` 으로 내려와 ★모든 줄에 칸을 넣는다★(소스로 셌다) —
 *    그래서 ⟪루프가 아직 한 바퀴도 안 돌았다⟫ 와 ⟪조회가 실패했다⟫ 가 둘 다
 *    `null` 이고, 그때는 ★아무 말도 하지 않는 것이 맞다★.
 *  ⑶ ★그런데 이 화면은 그 칸을 0글자로 두었다★
 *    (`grep -rn "engine_poll_age_sec" alpha-web-trading/src` → ★0건★ 이었다).
 *  ⑷ ★PC·폰은 이미 네 화면에서 적는다★ `StrategyRunList.tsx:1665` ·
 *    `ScheduledStrategyPanel.tsx:542` · `StrategyPanel.tsx:1278` ·
 *    `alpha-mobile/app/(tabs)/scheduled.tsx:2056`
 *    ⟹ 같은 전략을 ★어느 화면으로 보느냐로 갈려 있었다★.
 *
 * ★글자를 새로 짓지 않았다★ 세 문장꼴(「엔진 정상 N초 전 확인」 ·
 *  「엔진 응답 없음 N분째」 · 「엔진 응답 없음 N초째」)이 PC·폰 `enginePulseText`
 *  와 ★한 글자도 같다★(시험이 두 소스를 읽어 견준다).
 *
 * ★모르면 말하지 않는다(§178)★ `null`·`undefined`·수가 아닌 값·음수는 `null` 이다 —
 *  「정상」 이라고 적으면 그것이 거짓이다.
 */
export function strategyEnginePulse(
  ageSec: unknown,
): StrategyEnginePulse | null {
  if (typeof ageSec !== "number") return null;
  if (!Number.isFinite(ageSec) || ageSec < 0) return null;
  const age = Math.floor(ageSec);
  if (age >= ENGINE_STALE_SEC) {
    const min = Math.floor(age / 60);
    return {
      text: min >= 1 ? `엔진 응답 없음 ${min}분째` : `엔진 응답 없음 ${age}초째`,
      stale: true,
    };
  }
  return { text: `엔진 정상 ${age}초 전 확인`, stale: false };
}

export interface StrategyRowNotice {
  mark: string;
  /** 줄 아래에 그대로 펴는 전문. 마우스를 올려야만 보이면 못 본다. */
  text: string;
  /** 어느 사실인가 — 시험과 화면 `key` 몫이다. */
  kind: "live_order" | "buy_halted" | "instance";
}

/**
 * 예약 한 줄의 고지들. 서버가 아무 사정도 주지 않으면 ★빈 배열★ 이다.
 * 순서는 ⟪주문이 아예 안 나간다⟫ → ⟪매수만 안 나간다⟫ → ⟪멈춘 줄 알았는데 나간다⟫ 다.
 */
export function strategyRowNotices(raw: unknown): StrategyRowNotice[] {
  if (!raw || typeof raw !== "object") return [];
  const o = raw as Record<string, unknown>;
  const out: StrategyRowNotice[] = [];

  // ⑴ 실주문 미지원 — `false` 가 ★아닌⟫ 모든 회는 아무 말도 안 한다.
  if (o.live_order_supported === false) {
    const text = typeof o.live_order_notice === "string" ? o.live_order_notice.trim() : "";
    out.push({
      mark: STRATEGY_NOTICE_MARK,
      text: text || STRATEGY_LIVE_ORDER_FALLBACK,
      kind: "live_order",
    });
  }

  // ⑵ 매수정지 — 고객이 눌러 둔 것이고, ★일시정지·재개를 거쳐도 남는다★.
  //    문장은 위 한 벌이 고른다(이 자리에서 글자를 짓지 않는다).
  const halted = strategyBuyHaltedText(
    typeof o.status === "string" ? o.status : "",
    o.buy_halted,
  );
  if (halted) {
    out.push({ mark: STRATEGY_BUY_HALTED_MARK, text: halted, kind: "buy_halted" });
  }

  // ⑶ 인스턴스 사정 — ★서버가 쓴 문장이 있을 때만★ 적는다(짐작해 짓지 않는다).
  const inst = typeof o.instance_notice === "string" ? o.instance_notice.trim() : "";
  if (inst) {
    out.push({ mark: STRATEGY_NOTICE_MARK, text: inst, kind: "instance" });
  }

  return out;
}

/** 전략 탭이 지금 그릴 것. */
export type StrategyListKind = "rows" | "note";

export interface StrategyListView {
  kind: StrategyListKind;
  /** `kind === "note"` 인 회에 적는 사유. `rows` 면 ★빈 글자★ 다. */
  note: string;
  /** `kind === "note"` 면 ★빈 배열★ 이다. */
  rows: StrategyRow[];
}

/** 로그인 전 — 없는 목록을 빈칸으로 두지 않고 ⟪왜 비었는지⟫ 를 적는다. */
export const STRATEGY_NOTE_ANONYMOUS =
  "로그인하면 내 시스템 트레이딩 전략이 여기 보입니다.";
/** 받아 오는 중. */
export const STRATEGY_NOTE_LOADING = "전략 목록을 불러오는 중…";
/** 못 받아 온 회 — ⟪0건⟫ 과 ★구분해서★ 적는다(모르는 것을 0 이라 하지 않는다). */
export const STRATEGY_NOTE_FAILED =
  "전략 목록을 불러오지 못했습니다 — 잠시 후 다시 시도해주세요.";
/** 정말 0건인 회. */
export const STRATEGY_NOTE_EMPTY = "등록된 시스템 트레이딩 전략이 없습니다.";

export interface StrategyListInput {
  /** 이 앱이 ⟪쓸 수 있는 토큰⟫ 을 쥐고 있는가. */
  loggedIn: boolean;
  /** 아직 받아 오는 중인가. */
  loading: boolean;
  /** 요청이 실패했는가(네트워크·4xx·5xx). */
  failed: boolean;
  /** 서버가 준 날값(배열이 아니면 0건으로 본다). */
  raw: unknown;
}

/**
 * 서버 날값을 화면이 그릴 줄로 고른다. ★모양이 아닌 것은 뺀다★ —
 * `id` 가 수가 아니거나 종목이 통째로 빈 줄은 그릴 것이 없다.
 */
export function scheduledStrategyRows(raw: unknown): StrategyRow[] {
  if (!Array.isArray(raw)) return [];
  const out: StrategyRow[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const o = item as Record<string, unknown>;
    const id = typeof o.id === "number" && Number.isFinite(o.id) ? o.id : null;
    if (id === null) continue;
    const symbolName = typeof o.symbol_name === "string" ? o.symbol_name.trim() : "";
    const symbol = typeof o.symbol === "string" ? o.symbol.trim() : "";
    const name = symbolName || symbol;
    if (!name) continue;
    const status = typeof o.status === "string" ? o.status.trim() : "";
    out.push({
      id,
      name,
      status,
      // 모르는 상태는 ★서버가 준 그 글자를 그대로★ 적는다 — 새 말을 짓지 않는다.
      statusLabel: STRATEGY_STATUS_LABEL[status] ?? (status || STRATEGY_STATUS_UNKNOWN),
      watching: (STRATEGY_WATCHING_STATUSES as readonly string[]).includes(status),
      notices: strategyRowNotices(o),
      // ★글자를 이 자리에서 지지 않는다★ 위 한 벌이 고르고, 모르는 사유는 원문이다.
      exitReasonLabel: strategyExitReasonText(status, o.exit_reason),
      // ★사유 이름 옆에 ⟪할 일⟫ 까지★ PC 세 화면이 이미 적는 그 문장(§178 — 사유만
      //   대고 할 일은 0글자였던 구멍)을 그대로 가져온다 — 새 문장 0개.
      expiredDetailNote: strategyExpiredDetailNote(o.exit_reason),
      // ★⟪진입 완료⟫ 라 적힌 줄이 정말 산 줄인가★ 엔진은 접수(ack)만 된 회에도
      //   행을 진입으로 적고 가격에 ⟪그 시점 현재가를 가정한 값⟫ 을 넣는다 —
      //   서버는 `entry_fill_confirmed`·`entry_fill_source` 로 그 사실을 조회마다
      //   말하는데 이 화면이 0글자로 두고 있었다. ★판정·글자를 이 자리에서 짓지
      //   않는다★ 위 한 벌이 고르고 꼬리말은 PC 가 쓰는 그 글자다.
      entryFillHint: strategyEntryFillHint(o),
      // ★⟪청산 완료⟫ 라 적힌 줄이 정말 판 줄인가★ 엔진은 접수(ack)만 된 회에도
      //   행을 청산으로 닫고 가격에 ⟪그 시점 현재가를 가정한 값⟫ 을 넣는다 —
      //   서버는 `exit_fill_confirmed`·`exit_fill_source` 로 그 사실을 조회마다
      //   말하는데 이 화면이 0글자로 두고 있었다. ★판정·글자를 이 자리에서 짓지
      //   않는다★ 위 한 벌이 고르고 꼬리말은 PC·폰 두 문장의 앞토막이다.
      exitFillHint: strategyExitFillHint(o),
      // ★바로 위 꼬리말이 ⟪정말 팔렸는가⟫ 라면 이 줄은 ⟪그래서 얼마를 벌었는가⟫ 다★
      //   서버는 `realized_pnl`·`realized_pnl_pct` 를 조회마다 싣는데 이 탭이
      //   0글자로 두어, 끝난 전략의 성과를 PC 로 열어야만 읽을 수 있었다.
      //   ★판정·글자를 이 자리에서 짓지 않는다★ 위 한 벌이 고르고 낱말·꼴은
      //   PC 두 화면의 그 글자다. 두 수가 다 0인 회는 ★빈 글자★ 다(§178).
      realizedPnlText: strategyRealizedPnlText(o),
      // ★판정·글자를 이 자리에서 짓지 않는다★ 위 한 벌이 고르고, 서킷 줄이
      //   아니면 `null` 이라 화면이 0픽셀로 둔다.
      circuit: strategyCircuitView(o),
      // ★서버가 쓴 문장 그대로★ — 엔진이 보고 있지 않는 줄은 `null` 이다.
      checkNote: strategyCheckNoteView(o),
      // ★throttle 과 무관한 나이로 ⟪지금 살아 있는가⟫ 에 답한다★ 위의 점검 시각은
      //   장외에 최대 5분 뒤처진다 — 그것만 보면 멀쩡한 엔진을 죽은 줄 안다(§178).
      enginePulse: strategyEnginePulse(o.engine_poll_age_sec),
      // ★⟪언제 끝나는가⟫ 는 ⟪왜 끝났는가⟫ 의 앞면이다★ 위 한 벌이 살아 있는 줄에만
      //   글자를 주고, 값이 없으면 빈 글자라 화면이 0픽셀로 둔다 — 꼴은 `lib/kstStamp` 몫.
      expiresLabel: strategyExpiresText(status, o.expires_at),
      // ★그 날이 지나고도 상황 글자는 그대로다★ 엔진의 자동 만료 문은 ⟪진입 전⟫ 에만
      //   열려서(`scheduled_strategy_engine.py:4296`), 진입한 전략은 만료 뒤에도
      //   「진입 완료」·「분할매수 중」 초록 한 줄로 서 바로 위 「만료 …」 가
      //   ⟪이미 지난 시각⟫ 을 업날처럼 적었다 — 그 회 엔진은 매수 셋을 전부 마는다.
      expiredHoldingText: strategyExpiredHoldingText(o),
      // ★이웃 줄들은 ⟪얼마가 나가는가⟫ 고 이 줄은 ⟪그 돈이 누구 돈인가⟫ 다★ 엔진은
      //   이 칸으로 실제 신용융자 매수 주문을 낸다(`scheduled_strategy_engine.py`
      //   세 자리 `credit=…`) — 이자가 붙고 반대매매가 걸리는 사실이다.
      //   ★판정·글자를 이 자리에서 짓지 않는다★ 위 한 벌이 고르고 글자는 PC·폰
      //   등록 폼 스위치의 그 글자다. 모르면 ★빈 글자★ 라 화면이 0픽셀로 둔다.
      // ★이웃 줄들은 ⟪언제·얼마에 파는가⟫ 고 이 줄은 ⟪어떻게 파는가⟫ 다★ 엔진의
      //   청산 네 자리가 전부 이 칸으로 주문 종류를 가른다(`"market" if
      //   strategy.use_market_exit else "limit"`) — 지정가 쪽은 그 시점 조회가에
      //   걸어 두므로 ★체결되지 않고 보유가 그대로 남을 수 있다★. ★판정·문장을 이
      //   자리에서 짓지 않는다★ 위 한 벌이 고르고 글자는 PC·폰 한 벌의 그 글자다.
      //   시장가(기본값)·모르는 회는 ★빈 글자★ 라 화면이 0픽셀로 둔다.
      exitOrderTypeText: strategyExitOrderTypeText(status, o.use_market_exit),
      creditText: strategyCreditText(status, o.use_credit),
      // ★바로 아래 줄은 ⟪언제 전부 팔리는가⟫ 고 이 줄은 ⟪언제·무엇으로 사는가⟫ 다★
      //   엔진은 이 칸이 참이면 ⟪저장된 진입조건을 한 번도 평가하지 않고⟫ 마감 시각
      //   창 안에서 ★시장가로 산다★(`scheduled_strategy_engine.py:4468` → `:4500` →
      //   `_execute_entry` · 진입 가격도 보지 않는다 `:2355`) — 「RSI 30 에서 사는
      //   전략이 감시 중」 으로 읽히는 줄이 실제로는 매일 마감에 시장가로 샀다.
      //   ★판정·문장을 이 자리에서 짓지 않는다★ 위 한 벌이 고르고 글자는 PC·폰 한
      //   벌의 그 글자다(「위」 한 낱말만 이 탭에 그 칸이 0개라 「저장된」 이다).
      //   모르는 회(구버전 서버)·이미 산 줄·끝난 줄은 ★빈 글자★ 라 0픽셀이다.
      buyAtCloseText: strategyBuyAtCloseText(
        status,
        o.buy_at_close,
        o.asset_class,
        o.close_time_kst,
      ),
      // ★이웃 줄들은 ⟪얼마에 팔까⟫ 고 이 줄은 ⟪그 줄이 다 아니어도 팔린다⟫ 다★
      //   엔진은 이 칸으로 마감 시각이 지나면 ★보유분 전량을 시장가 정산★ 한다
      //   (`scheduled_strategy_engine.py:4767` → `exit_reason = "close_time"`) — 이절·
      //   손절보다 앞에서 본다. ★판정·글자를 이 자리에서 짓지 않는다★ 위 한 벌이
      //   고르고 문장은 PC·폰 한 벌의 그 글자다. 모르면 ★믌 글자★ 라 0픽셀이다.
      sellAtCloseText: strategySellAtCloseText(
        status,
        o.sell_at_close,
        o.asset_class,
        o.close_time_kst,
      ),
      // ★위 두 줄은 ⟪보유분 전량이 어떻게·언제 나가는가⟫ 고 이 줄은 ⟪그 전에
      //   절반이 먼저 나간다⟫ 다★ 엔진은 평단 +N% 에서 보유의 절반을 ★먼저★ 팔고
      //   나머지는 계속 들고 간다(`scheduled_strategy_engine.py:4823` → `:3240`) —
      //   그 N% 는 ⟪파는 수량⟫ 이 아니라 ⟪나가는 자리⟫ 이고 수량은 언제나 절반이다
      //   (`:3244`). ★판정·문장을 이 자리에서 짓지 않는다★ 위 한 벌이 고르고 글자는
      //   PC·폰 한 벌의 그 글자다. 안 걸어 둔 전략·이미 나간 회·자동보유선을 켠
      //   회·모르는 회는 ★빈 글자★ 라 화면이 0픽셀로 둔다.
      halfSellArmedText: strategyHalfSellArmedText(
        status,
        o.half_sell_pct,
        o.half_sold,
        o.auto_hold_enabled,
      ),
      // ★분할매수·분할매도의 다음 조각이 언제 나가는가★ 위 한 벌이 고르고,
      //   분할이 도는 중이 아니거나 남은 조각이 없으면 ★빈 글자★ 라 0픽셀이다.
      splitNextAtLabel: strategySplitNextAtText(
        status,
        o.split_next_at,
        o.split_buy_done,
        o.split_buy_count,
        o.split_sell_done,
        o.split_sell_count,
        o.expires_at,
      ),
      // ★위 줄은 ⟪다음 조각이 언제 나가는가⟫ 고 이 줄은 ⟪그 시각을 만든 수⟫ 다★
      //   엔진은 조각을 체결할 때마다 `split_next_at = now + 간격` 으로 다음 조각을
      //   예약하므로(`scheduled_strategy_engine.py:3738`·`:3972`) 마지막 조각까지는
      //   ⟪간격 × 남은 조각⟫ 이 걸리고, 그 동안 익절·손절은 ★평가조차 되지 않는다★
      //   (청산은 `entered` 갈래에서만 돌고 `entering` 갈래는 언제나 `return` 이다
      //   `:4694`〜`:4696`·`:4727`). 서버 상한이 3600초 × 20회라 그 설정이 그대로
      //   저장되는데, 이 탭은 조각 수(1/3)와 다음 시각만 있고 ⟪간격⟫ 은 0글자여서
      //   ⟪멈춘 것⟫ 과 ⟪아직 간격 안⟫ 을 가릴 길이 없었다.
      //   ★판정·문장을 이 자리에서 짓지 않는다★ 문은 위 줄 그 하나이고 글자는
      //   PC·폰 마켓 상세의 「분할매수 N회 · M초 간격」 그대로다. 간격이 0·모르는
      //   회(구버전 서버)는 ★빈 글자★ 라 화면이 0픽셀로 둔다.
      splitIntervalLabel: strategySplitIntervalText(
        status,
        o.split_next_at,
        o.split_buy_done,
        o.split_buy_count,
        o.split_sell_done,
        o.split_sell_count,
        o.expires_at,
        o.split_buy_interval_sec,
        o.split_sell_interval_sec,
      ),
      // ★위 줄은 ⟪이 바퀴가 언제 끝나는가⟫ 고 이 줄은 ⟪그 뒤에 또 도는가⟫ 다★
      //   엔진은 청산 뒤 재무장할 때 `cycle_count` 를 올리고 한도에 닿으면
      //   ⟪다시 진입하지 않고 그대로 끝낸다⟫ — 한도를 다 채운 전략과 아직 도는
      //   전략이 이 탭에서 한 글자도 다르지 않았다. ★판정·문장을 이 자리에서 짓지
      //   않는다★ 위 한 벌이 고르고 세 문장은 PC·폰 한 벌의 그 글자다.
      //   안 쓰는 전략·모르는 회는 `null` 이라 화면이 0픽셀로 둔다.
      recursiveCycle: strategyRecursiveCycleView(
        status,
        o.recursive,
        o.recursive_max_cycles,
        o.cycle_count,
      ),
      // ★위 줄들은 ⟪무엇이 언제 나가는가⟫ 고 이 줄은 ⟪어디서 끊는가⟫ 다★ 엔진은
      //   보유선이 0보다 크면 손절선을 ⟪평가조차 하지 않고⟫ 그 선에서 끊는다
      //   (`scheduled_strategy_engine.py` `_check_exit_condition` 의 `if/elif`) —
      //   보유선 -15% / 손절 1.5% 로 저장된 전략을 이 탭은 한 글자도 구분하지
      //   않았다. ★판정·문장을 이 자리에서 짓지 않는다★ 위 한 벌이 고르고 낱말은
      //   PC `exitGate.ts` 한 벌의 그 낱말이다. 안 쓰는 전략·0·음수로 저장된 옛
      //   행·자동보유선을 켠 회·모르는 회는 `null` 이라 화면이 0픽셀로 둔다.
      holdLineCut: strategyHoldLineCutView(
        status,
        o.hold_line_pct,
        o.stop_loss_pct,
        o.auto_hold_enabled,
      ),
      // ★위 줄들은 ⟪무엇이 언제 나가는가⟫ 고 이 줄은 ⟪켠 보호가 아예 안 돈다⟫ 다★
      //   엔진의 트레일링 문은 `and` 세 줄이라 발동·거리 중 한쪽이 0 이면 통째로
      //   꺼지고, 거리가 음수면 거꾸로 돌아 발동에 닿는 첫 점검에 남은 전량이
      //   나간다. 백엔드 두 칸에 `ge=` 제약이 없어 그 값이 그대로 저장돼 있다.
      //   ★판정·문장을 이 자리에서 짓지 않는다★ 위 한 벌이 고르고 두 글자는 PC
      //   한 벌의 그 글자다. 제대로 등록한 전략·안 쓰는 전략·자동보유선을 켠
      //   회·모르는 회는 `null` 이라 화면이 0픽셀로 둔다.
      trailingGate: strategyTrailingGateView(
        status,
        o.trailing_arm_pct,
        o.trailing_distance_pct,
        o.auto_hold_enabled,
      ),
      // ★위 줄들은 ⟪어떤 조건에 필리는가⟫ 고 이 줄은 ⟪내 돈이 어디까지 이밌
      //   들어갔는가⟫ 다★ 엔진은 이 두 칸을 그대로 견주어 다은 차수를 내고
      //   (`_dca_should_add:3110`·`:3112`), 다 채운 전략엔 더 들어갈 돈이 0원이고
      //   하락 트리거가 0 으로 저장된 전략은 3차로 등록도 1차만 나간다.
      //   ★판정·문장을 이 자리에서 짓지 않는다★ 위 한 벌이 고르고 문장 넷은 폰 한
      //   벌의 그 글자다. 안 쓰는 전략·못름는 회는 `null` 이라 화면이 0픽셀로 둔다.
      dcaTier: strategyDcaTierView(
        status,
        o.dca_max_tiers,
        o.dca_current_tier,
        o.dca_drop_pct,
      ),
      // ★바로 위 줄은 ⟪몇 차까지 들어갔는가⟫ 고 이 줄은 ⟪다음 차수가 얼마에
      //   들어오는가⟫ 다★ 엔진의 물타기 문은 ⟪평단⟫ 이 아니라 ★직전 차수 체결가★
      //   에서 하락폭을 재는데(`base = dca_last_fill_price or entry_fill_price` ·
      //   `_dca_should_add:3114`), 이 탭은 그 칸을 ★0글자★ 로 두었다 — 「2/3차 체결
      //   — 1차가 남았습니다」 를 읽고도 ⟪그 1차가 얼마에 오는가⟫ 를 가릴 길이
      //   0곳이라, 고객은 평단에서 셈해 두고 들어올 줄 알았던 돈을 기다렸다.
      //   ★식·판정·문장을 이 자리에서 짓지 않는다★ 위 한 벌이 엔진의 그 다섯 줄을
      //   그대로 쓰고 문장은 PC 한 벌(`dcaNextTriggerNote`)의 머리 문장이다.
      //   엔진이 그 문을 지금 평가하지 않는 회·기준가를 못 읽는 회(구버전 서버)는
      //   ★빈 글자★ 라 화면이 0픽셀로 둔다(§178).
      dcaNextTriggerText: strategyDcaNextTriggerText({
        status,
        buyHalted: o.buy_halted,
        tiers: o.dca_max_tiers,
        currentTier: o.dca_current_tier,
        dropPct: o.dca_drop_pct,
        lastFillPrice: o.dca_last_fill_price,
        entryFillPrice: o.entry_fill_price,
        assetClass: o.asset_class,
      }),
      // ★위 줄들은 ⟪무엇이 언제 나가는가⟫ 고 이 줄은 ⟪어떤 조건에서 사는가⟫ 다★
      //   엔진의 `_entry_met` 은 이 두 칸으로 ★실제로 사거나 안 산다★ — 그런데
      //   이 탭은 그 칸을 0글자로 두어, ⟪지정가 70,000원을 기다리는 전략⟫ 과
      //   ⟪지금 시장가로 사는 전략⟫ 이 초록 「진입 대기」 한 줄로 같았다.
      //   ★판정·글자를 이 자리에서 짓지 않는다★ 위 한 벌이 고르고 글자는 PC·폰
      //   한 벌(`scheduledEntryLabel`)의 그 글자다. 이미 산 줄·끝난 줄·모르는 회는
      //   ★빈 글자★ 라 화면이 0픽셀로 둔다.
      entryConditionText: strategyEntryConditionText(
        status,
        o.entry_condition_type,
        o.entry_value,
        o.asset_class,
        o.entry_fill_price,
      ),
      // ★위 줄은 ⟪어떤 조건에서 사는가⟫ 고 이 줄은 ⟪어디서 파는가⟫ 다★ 엔진의
      //   `_check_exit_condition` 은 이 세 칸으로 ★실제로 청산 주문을 낸다★ —
      //   그런데 이 탭은 그 칸을 0글자로 두어, ⟪+2% 에서 파는 전략⟫ 과 ⟪+50%
      //   까지 안 파는 전략⟫ 이 초록 「진입 대기」 한 줄로 같았다. PC 두 화면·폰
      //   카드는 그 글자를 진작부터 적는다. ★판정·글자를 이 자리에서 짓지 않는다★
      //   위 한 벌이 고르고 글자는 PC `exitGate.ts` 한 벌의 그 글자다. 끝난 줄·
      //   자동보유선을 켠 회·셋 다 모르는 회는 ★빈 글자★ 라 화면이 0픽셀로 둔다.
      exitGateText: strategyExitGateText(
        status,
        o.take_profit_pct,
        o.stop_loss_pct,
        o.hold_line_pct,
        o.auto_hold_enabled,
      ),
      // ★위 두 줄은 ⟪어떤 조건에서 사고 어디서 파는가⟫ 고 이 줄은 ⟪얼마를 거는가⟫ 다★
      //   엔진은 `_execute_entry` 에서 이 두 칸으로 ★실제 주문 수량·금액★ 을 만들고
      //   차수 물타기는 같은 값에 배수를 곱해 더 산다 — 그런데 이 탭은 그 칸을
      //   0글자로 두어, ⟪10만원 거는 전략⟫ 과 ⟪1,000만원 거는 전략⟫ 이 초록
      //   「진입 대기」 한 줄로 같았다. PC 목록은 같은 칸을 격자 칸 「투입금」 으로
      //   진작부터 그린다(`StrategyRunList.tsx:1049`).
      //   ★판정·글자를 이 자리에서 짓지 않는다★ 위 한 벌이 고르고 단위 갈림은 PC
      //   `scheduledSizeText` 한 벌의 그 갈림이다(계약 수·잔고 %에 금액을 붙이지
      //   않는다 · §178). 끝난 줄·값이 0인 회는 ★빈 글자★ 라 화면이 0픽셀로 둔다.
      entrySizeText: strategyEntrySizeText(
        status,
        o.entry_size_type,
        o.entry_size_value,
        o.asset_class,
      ),
      // ★바로 위 줄은 ⟪한 번에 얼마⟫ 고 이 줄은 ⟪차수를 다 채우면 합이 얼마⟫ 다★
      //   엔진은 차수마다 `entry_size_value × 배수^(차수-1)` 을 ★추가로★ 산다
      //   (`_execute_dca_add:3134`) — 10만·3차·배수2 는 실제로 70만원이다. 그런데
      //   이 탭은 배수를 0글자로 두어, ⟪한 번에 10만원⟫ 인 전략과 ⟪차수를
      //   채우면 70만원⟫ 인 전략이 같은 「1회 투입 100,000원」 한 줄이었다.
      //   ★셀·문장을 이 자리에서 짓지 않는다★ 위 한 벌이 고르고, 문장·클램프는
      //   폰 한 벌(`dcaPlan.dcaPlanNote`)·PC 한 벌(`dcaPreview.dcaPlannedTotal`)의
      //   그것이다. 하락 트리거가 0 인 회·금액이 아닌 회·끝난 줄은 ★민 글자★
      //   라 화면이 0픽셀로 둔다(§178).
      dcaPlanText: strategyDcaPlanText({
        status,
        entrySizeType: o.entry_size_type,
        entrySizeValue: o.entry_size_value,
        tiers: o.dca_max_tiers,
        multiplier: o.dca_multiplier,
        dropPct: o.dca_drop_pct,
        assetClass: o.asset_class,
      }),
    });
  }
  return out;
}

/** 전략 탭이 그릴 것을 고른다 — ⟪아무 말도 없는 빈칸⟫ 이 되는 회가 0건이다. */
export function scheduledStrategyListView(input: StrategyListInput): StrategyListView {
  const note = (n: string): StrategyListView => ({ kind: "note", note: n, rows: [] });
  if (!input.loggedIn) return note(STRATEGY_NOTE_ANONYMOUS);
  if (input.loading) return note(STRATEGY_NOTE_LOADING);
  if (input.failed) return note(STRATEGY_NOTE_FAILED);
  const rows = scheduledStrategyRows(input.raw);
  if (rows.length === 0) return note(STRATEGY_NOTE_EMPTY);
  return { kind: "rows", note: "", rows };
}

// ── 단추 셋 — ⟪하지 않는 일을 할 수 있는 것처럼⟫ 서지 않게 한다 ──────────

/** [설정] 단추 글자 — ★종전과 한 글자도 같다★. */
export const STRATEGY_CONFIG_LABEL = "설정";
/** [중지]/[시작] 단추 글자 — ★종전과 한 글자도 같다★. */
export const STRATEGY_STOP_LABEL = "중지";
export const STRATEGY_START_LABEL = "시작";
/** [+ 전략 추가] 단추 글자 — ★종전과 한 글자도 같다★. */
export const STRATEGY_ADD_LABEL = "+ 전략 추가";

/**
 * 못 누르는 회에 적는 사유. ⟪어디서 하면 되는지⟫ 까지 적는다 —
 * 단추를 지우면 고객은 ⟪어디서 하지⟫ 를 또 모른다.
 * 「전략매매」 는 이 앱이 이미 쓰는 그 글자다(`App.tsx:300`·`StrategyPanel.tsx:309`).
 */
export const STRATEGY_CONTROL_UNAVAILABLE_NOTE =
  "이 화면에서는 전략을 설정·중지하지 못합니다 — 설정과 중지·시작은 알파시스템 앱 「전략매매」 에서 해주세요.";
export const STRATEGY_ADD_UNAVAILABLE_NOTE =
  "이 화면에서는 전략을 등록하지 못합니다 — 전략 등록은 알파시스템 앱 「전략매매」 에서 해주세요.";

/** 누를 수 있는 회의 [설정] 모양 — ★종전 클래스 그대로★(새 색 0개). */
export const STRATEGY_CONFIG_LIVE_CLASS =
  "border border-[#007AFF] text-[#007AFF] hover:bg-[#007AFF15]";
/** 누를 수 있는 회의 [중지] 모양 — ★종전 클래스 그대로★. */
export const STRATEGY_STOP_LIVE_CLASS = "bg-[#FF231F] text-white hover:bg-[#cc1a17]";
/** 누를 수 있는 회의 [시작] 모양 — ★종전 클래스 그대로★. */
export const STRATEGY_START_LIVE_CLASS = "bg-[#2a2a4a] text-[#9999bb] hover:bg-[#3a3a6a]";
/** 누를 수 있는 회의 [+ 전략 추가] 모양 — ★종전 클래스 그대로★. */
export const STRATEGY_ADD_LIVE_CLASS =
  "border-2 border-dashed border-[#2a2a4a] text-[#9999bb] hover:border-[#e94560] hover:text-[#e94560]";

/** 못 누르는 회의 모양 — 이 앱이 이미 ⟪꺼짐⟫ 에 쓰는 색이다(`#555577`). */
export const STRATEGY_DEAD_CLASS =
  "border border-[#2a2a4a] text-[#555577] cursor-not-allowed";
/** 못 누르는 회의 [+ 전략 추가] 모양 — 테두리 꼴은 지키고 색만 ⟪꺼짐⟫ 이다. */
export const STRATEGY_ADD_DEAD_CLASS =
  "border-2 border-dashed border-[#2a2a4a] text-[#555577] cursor-not-allowed";

export interface StrategyButtonAction {
  enabled: boolean;
  label: string;
  /** 왜 못 누르는지. `enabled` 가 참이면 ★빈 글자★ 다. */
  note: string;
  className: string;
}

/**
 * [설정] 단추의 상태.
 * @param canControl 이 화면이 ⟪전략을 실제로 바꾸는 자리⟫ 를 쥐고 있는가.
 *   지금은 ★거짓★ 이다 — 부르는 자리가 0건이기 때문이다(시험이 센다).
 */
export function strategyConfigAction(canControl: boolean): StrategyButtonAction {
  return canControl
    ? {
        enabled: true,
        label: STRATEGY_CONFIG_LABEL,
        note: "",
        className: STRATEGY_CONFIG_LIVE_CLASS,
      }
    : {
        enabled: false,
        label: STRATEGY_CONFIG_LABEL,
        note: STRATEGY_CONTROL_UNAVAILABLE_NOTE,
        className: STRATEGY_DEAD_CLASS,
      };
}

/**
 * [중지]/[시작] 단추의 상태. 글자의 갈림은 종전과 같지만
 * ★손박음 `active` 가 아니라 ⟪서버 상태⟫★ 로 고른다.
 */
export function strategyToggleAction(
  watching: boolean,
  canControl: boolean,
): StrategyButtonAction {
  const label = watching ? STRATEGY_STOP_LABEL : STRATEGY_START_LABEL;
  if (canControl) {
    return {
      enabled: true,
      label,
      note: "",
      className: watching ? STRATEGY_STOP_LIVE_CLASS : STRATEGY_START_LIVE_CLASS,
    };
  }
  return {
    enabled: false,
    label,
    note: STRATEGY_CONTROL_UNAVAILABLE_NOTE,
    className: STRATEGY_DEAD_CLASS,
  };
}

/** [+ 전략 추가] 단추의 상태. */
export function strategyAddAction(canAdd: boolean): StrategyButtonAction {
  return canAdd
    ? {
        enabled: true,
        label: STRATEGY_ADD_LABEL,
        note: "",
        className: STRATEGY_ADD_LIVE_CLASS,
      }
    : {
        enabled: false,
        label: STRATEGY_ADD_LABEL,
        note: STRATEGY_ADD_UNAVAILABLE_NOTE,
        className: STRATEGY_ADD_DEAD_CLASS,
      };
}

/** 이 앱이 부르는 목록 라우트 — ⟪한 자리에만⟫ 적는다. */
export const SCHEDULED_STRATEGY_LIST_PATH = "/api/strategies/scheduled";
