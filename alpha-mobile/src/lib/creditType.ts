// 예약매매 등록이 보내는 `credit_type` — 백엔드가 받는 값만 나가게 한다 (2026-08-27)
//
// ★왜 있는가★ 폰 등록 폼(`app/scheduled-new.tsx`)이 `credit_type: '21'` 을 **무조건**
// 실어 보내고 있었다. '21' 은 KIS 주문 API 의 `CRDT_TYPE`(자기융자신규) 코드인데,
// 예약매매 등록 스키마는 그 코드가 아니라 저장용 라벨을 받는다 —
// `credit_type: str = Field(default="", pattern="^(|loan)$")`
// (`alpha-backend/app/api/routes/scheduled_strategy.py:129`).
//
// 그래서 폰에서 누른 [등록]은 **신용 사용 여부와 무관하게 하나도 성공하지 못했다.**
// 2026-08-27 실측(폰이 보내는 몸통 그대로 pydantic 에 넣어 봤다):
//   credit_type='21'   → 422  String should match pattern '^(|loan)$'
//   credit_type=''     → OK
//   credit_type='loan' → OK
// 고객이 보던 것은 `Alert.alert('등록 실패', e.message)`(`scheduled-new.tsx:362`) 에
// 서버 본문이 그대로 붙은 영어 오류였다. PC 폼(`StrategyForm.tsx`)은 이 칸을 아예
// 보내지 않아 기본값 `''` 로 들어간다 — ★폰만의 결함이었다★
//
// ★저장된 값을 엔진이 읽지 않는다★ 신용 주문 분기는 `use_credit` 만 본다
// (`scheduled_strategy_engine.py:1583,2133,2418`). 그래서 이 값은 화면이 켜 둔 것을
// 그대로 옮겨 적는 라벨이다 — 없는 신용을 켜지도, 켠 신용을 숨기지도 않는다(§178).

/** 백엔드 `Field(pattern="^(|loan)$")` 가 받는 값 전부. 이 밖은 422 다. */
export const CREDIT_TYPE_ALLOWED = ['', 'loan'] as const;

export type CreditType = (typeof CREDIT_TYPE_ALLOWED)[number];

export interface CreditTypeInput {
  /** 자산군 — 신용융자 매수는 국내주식에서만 쓴다(`use_credit` 과 같은 조건). */
  assetClass: string;
  /** '신용융자 매수' 스위치. */
  useCredit: boolean;
}

/**
 * 등록에 실을 `credit_type`. `use_credit` 과 **같은 조건**에서 갈린다 —
 * 갈라지면 저장된 라벨이 실제 주문 방식과 다른 말을 하게 된다.
 */
export function scheduledCreditType(input: CreditTypeInput): CreditType {
  return input.assetClass === 'stock' && input.useCredit ? 'loan' : '';
}
