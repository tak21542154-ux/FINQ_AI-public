"""주문이 **예외로 끝났을 때** 고객에게 할 말 — 한 벌.

★왜 이 파일이 있는가(2026-09-07 실측)★

주문 라우트의 마지막 갈래는 이랬다::

    except Exception as e:  # noqa: BLE001
        raise HTTPException(500, f"주문 실행 오류: {e}")

`{e}` 는 **파이썬 예외 원문**이다. 데스크톱 `apiErrorText` 는 FastAPI 의 `detail` 을
`reasonFromBody` 로 꺼내 **그대로 화면에 싣는다**(그 함수의 ④ 갈래). 그래서 고객이
읽은 것은 이런 줄이었다 —

    주문 실행 오류: 'AlpacaBroker' object has no attribute 'buy_market'
    주문 실행 오류: ReadTimeout

두 가지가 잘못됐다.

⑴ **영어 원문이 고객에게 나간다.** 게다가 HTTP 클라이언트 예외의 message 에는
   요청 URL 이 통째로 들어가는 경우가 있다 — 쿼리에 자격증명이 실리면 그것까지
   화면에 나간다. 예외 원문은 **서버 로그의 것**이지 고객 화면의 것이 아니다.

⑵ ★이게 더 나쁘다★ **이 갈래는 「주문이 나갔는지 모르는」 갈래다.** 예외는 브로커
   호출을 감싼 `try` 어디에서나 날 수 있고, 타임아웃은 **요청을 보낸 뒤 답만 못
   받은 것**이라 증권사·거래소에는 주문이 이미 접수돼 있을 수 있다. 그런데 화면은
   그 말을 한 마디도 하지 않아서, 고객이 「실패했구나」로 읽고 **같은 주문을 다시
   낸다** — 중복 체결이다. 실패로 단정하는 것도 §178 위반이다.

★그래서 이 파일의 규칙★

- 사유는 **예외의 종류로만** 가른다(타임아웃 / 연결 실패 / 그 밖). 예외 message
  안의 낱말을 뒤져 「인증 오류인 것 같다」고 **추측하지 않는다** — 모르면 모른다고
  말한다(§178).
- 어느 갈래든 **「나갔는지 모른다」와 「다시 내기 전에 확인하라」를 반드시 말한다.**
  우리가 이 자리에서 아는 것은 「답을 못 받았다」 하나뿐이다.
- 예외 **원문은 싣지 않는다.** 대신 예외 **클래스 이름**만 참조용으로 붙인다
  (클래스 이름에는 URL·키가 들어가지 않는다). 원문은 서버 로그에 그대로 남긴다.
- **실패했다고 단정하지 않는다.** 「주문 실패」라고 쓰면 실제로 접수된 주문을
  고객이 없는 것으로 여긴다.
"""
from __future__ import annotations

import asyncio

__all__ = [
    "KIS_PAPER_ORDER_ERROR_TAIL",
    "LIVE_NO_LEDGER_ORDER_ERROR_TAIL",
    "LIVE_ORDER_ERROR_TAIL",
    "LIVE_ORDER_UNKNOWN_HEAD",
    "MOCK_ORDER_ERROR_TAIL",
    "MOCK_ORDER_UNKNOWN_HEAD",
    "MOCK_RUNNING_ORDER_ERROR_TAIL",
    "MOCK_STOPPED_ORDER_ERROR_TAIL",
    "ORDER_ERROR_TAIL",
    "ORDER_REJECTED_HEAD",
    "ORDER_VENUE_ERROR_HEAD",
    "PAPER_CCXT_ORDER_ERROR_TAIL",
    "VENUE_REASON_LEAD",
    "executed_ledger_place",
    "live_order_error_tail",
    "open_orders_panel_venue",
    "order_error_kind",
    "order_error_message",
    "order_rejected_body_message",
    "order_submit_failure_message",
    "paper_ccxt_order_error_tail",
    "with_live_no_ledger_order_error_tail",
    "with_live_order_error_tail",
]


# ★실계좌 «모른다» 갈래의 첫 마디 — 꼬리 두 벌이 **글자 그대로** 나눠 쓴다★
#
# 아래 `ORDER_ERROR_TAIL` 과 `live_order_error_tail()` 은 **뒤 마디만** 다르다
# (어디서 확인하는가). 앞 마디 — 「나갔는지 모른다」 + 「다시 내기 전에」 — 는 두 벌이
# 같은 문장이고, 폰·PC 가 「이 사유는 «모른다» 고 말하고 있는가」 를 가르는 표식이
# 바로 이 마디다(`orderPlaceResult.orderReasonSaysUnknown` ·
# `backendOrderFailText.orderReasonSaysUnknown`). 한 벌로 묶어 두지 않으면 꼬리를
# 하나 더 만든 날 그 판정이 조용히 거짓이 되고, 제목이 다시 「주문 실패」로 단정된다.
LIVE_ORDER_UNKNOWN_HEAD = (
    "이 주문이 증권사·거래소로 나갔는지는 확인되지 않았습니다 — "
    "같은 주문을 다시 내기 전에"
)

# 어느 갈래에서도 반드시 붙는 꼬리 — 이 자리에서 유일하게 확실한 사실이다.
ORDER_ERROR_TAIL = (
    f"{LIVE_ORDER_UNKNOWN_HEAD} 미체결 목록과 체결내역을 반드시 확인해 주세요."
)

# ★모의투자 계좌에는 「증권사·거래소」라고 말하지 않는다(2026-09-09 실측)★
#
# 위 꼬리는 **실계좌의 말**이다. 모의투자 인스턴스(`is_mock`)의 주문도 같은 라우트
# (`instances.py` 의 `/order`)를 지나므로, 여태 모의 주문이 예외로 끝나면 고객이
# 「이 주문이 **증권사·거래소로** 나갔는지는 확인되지 않았습니다」를 읽었다. 그러면
# 고객은 ⑴ 실계좌에 돈이 나갔을까 봐 증권사 앱을 뒤지고, ⑵ 거기엔 당연히 아무것도
# 없으니 「안 나갔구나」로 읽고 같은 모의 주문을 한 번 더 낸다. 모의투자는 고객이
# 전략을 재는 자리라, 이중으로 들어간 주문이 섞인 잔고가 그대로 실계좌 설정이 된다.
#
# ★새 문구를 짓지 않았다★ 이 문장은 폰이 이미 쓰고 있는 것을 **글자 그대로** 가져온
# 것이다(`alpha-mobile/src/lib/orderResultWarning.ts` 의 `MOCK_ORDER_UNKNOWN_TAIL`).
# 서버가 답한 회와 답 못 한 회에서 같은 사정을 다르게 말하면 둘 중 하나가 곧 거짓이 된다.
#
# ★«다시 내기 전에 … 확인해 주세요» 절은 실계좌 꼴 그대로 둔다★ PC·폰이 이 절을
# 정규식으로 찾아 «행동» 한 줄로 떼어 그린다. 낱말을 바꾸면 그 강조가 조용히 사라진다.
# ★모의 «모른다» 갈래의 첫 마디 — 꼬리 **넷**이 글자 그대로 나눠 쓴다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ¹ᵈ²ᵇ²‴)★
#
# 위 `LIVE_ORDER_UNKNOWN_HEAD` 와 **같은 이유**로 한 마디를 따로 둔다. 모의 갈래의 꼬리는
# 아래 넷이고(`MOCK_ORDER_ERROR_TAIL` · `MOCK_RUNNING_…` · `MOCK_STOPPED_…` ·
# `KIS_PAPER_…`) 뒤 마디(어디서 확인하는가)만 서로 다르다. PC 가 「이 사유는 «모른다»
# 고 말하고 있는가」 를 가르는 표식이 바로 이 마디다
# (`backendOrderFailText.orderReasonSaysUnknown`).
#
# ★왜 지금 뽑는가 — 소스로 셌다(2026-09-19). 추측 0건.★ PC 는 `MOCK_ORDER_ERROR_TAIL`
# **한 벌을 통째로** 물고 있었다. 그 뒤 회차들이 모의 꼬리를 셋 더 지었고
# (`MOCK_RUNNING` · `MOCK_STOPPED` · `KIS_PAPER`), 그 셋은 그 판정에 한 번도 안 걸렸다 —
# 즉 모의 주문이 예외로 끝난 회에 PC 가 다시 「매수 실패 —」 로 단정하고, 바로 뒤에
# 서버가 준 「접수됐는지는 확인되지 않았습니다」 를 그대로 실었다. 한 상자 안에서
# 정반대를 말한 셈이다(§178). 위 `LIVE_ORDER_UNKNOWN_HEAD` 머리말이 「꼬리를 하나 더
# 만든 날 그 판정이 조용히 거짓이 된다」 고 적어 둔 그 일이 모의 쪽에서 그대로 일어났다.
#
# ★고객 문장은 한 글자도 안 바뀐다★ 아래 넷은 이 마디 + 종전 뒤 마디로 다시 지은 것이고,
# 시험이 넷의 전문을 옛 글자 그대로 대조한다.
MOCK_ORDER_UNKNOWN_HEAD = "이 주문이 모의투자 계좌에 접수됐는지는 확인되지 않았습니다 — "

MOCK_ORDER_ERROR_TAIL = (
    f"{MOCK_ORDER_UNKNOWN_HEAD}"
    "같은 주문을 다시 내기 전에 체결·미체결 내역과 잔고를 반드시 확인해 주세요."
)

# ★«확인해 보라» 고 보낼 곳이 정말 있는 회에는 그곳을 짚는다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵇ)★
#
# 위 `MOCK_ORDER_ERROR_TAIL` 은 「체결·미체결 내역과 잔고를」 확인하라고 한다. 그
# 「미체결」 은 **모의 계좌에서 언제나 0건**이다 — `Order(PENDING)` 행을 만드는 곳은
# `routes/order.py` 의 `/api/order/buy`·`/sell` 한 곳뿐이고 폰·PC 어느 화면도 그 둘을
# 부르지 않는다(`alpha-mobile/src/lib/pendingOrdersView.ts` 의 실측). 그래서 고객은
# 예외로 끝난 모의 주문을 확인하러 가서 **빈 목록**을 보고 「안 나갔구나」로 읽고 같은
# 주문을 한 번 더 냈다 — 이 꼬리가 막으려던 바로 그 실패다.
#
# 「체결」 쪽은 다르다. `GET /api/account/executed` 는 **가동 중**(`status == "running"`)
# 인스턴스의 `broker.orders` 를 합치고 그 목록을 가진 어댑터는 `mock_broker.py` 하나라,
# 제품 안 가상엔진(모의 코인·증권사 `mock` 국내주식)의 체결은 앱 「계좌 → 체결」 에
# **정말로 뜬다.** 판정은 `instance_open_orders.paper_engine_executed_tab_shows` 한 벌이다.
#
# ★새 문구를 짓지 않았다★ 뒤 두 마디는 폰이 이미 쓰는 것을 **글자 그대로** 가져왔다
# (`orderPlaceResult.MOCK_ORDER_CHECK_LEDGER`). 서버가 답한 회와 답 못 한 회가 같은
# 사정을 다르게 말하면 둘 중 하나가 곧 거짓이 된다.
#
# ★«다시 내기 전에 … 확인해 주세요» 절은 그대로 문다★ PC·폰이 그 절을 정규식
# (`orderResultWarning.ACTION_CLAUSE`)으로 찾아 «행동» 한 줄로 떼어 그린다 — 그 사이
# 낱말만 바뀌었으므로 강조는 종전 그대로 선다.
# ★그 목록은 «폰에만» 있다 — PC 고객은 없는 화면을 뒤졌다(2026-09-20 · 조각 ᵈʳᵛ-q¹)★
#
# 이 꼬리는 「앱 「계좌 → 체결」 에서 확인해 주세요」 라고 **가라고 시킨다.** 그 길은
# 폰의 것이다(`alpha-mobile/app/(tabs)/_layout.tsx:59` 「계좌」 탭 ·
# `account.tsx:85` `executed: '체결'` · `src/api/client.ts:359` 이 그 장부를 부른다).
# ★PC 프로그램에는 그 목록이 0곳이다★ — 「계좌」 라는 이름의 탭·구역이 없고
# (`git grep`), 「체결」 탭은 **있지만 다른 장부**다: 키움 브리지 **당일 국내주식**
# 한 벌 + 예약매매 체결(`/api/instances/fills/recent`)이고, `/api/account/executed`
# 호출은 PC 소스 전체에 **0건**이다(`bridgeServerKindNote.ts:4` · `bridgeBalance.ts:86`
# 가 이미 그 사실을 적어 두었다). 즉 PC 고객이 그 탭을 찾아가도 이 주문은 영영 안 뜬다.
#
# 그래서 PC 고객은 **주문이 나갔는지 모르는 회**에 「계좌 → 체결」 을 뒤지다 못 찾거나,
# 이름이 비슷한 「체결」 탭의 빈 목록을 보고 「안 나갔구나」로 읽고 같은 주문을 한 번 더
# 냈다 — 이 꼬리가 막으려던 바로 그 실패다. 모의 계좌라 돈은 안 나가지만, 이중으로
# 들어간 주문이 쌓인 연습 잔고가 그대로 실계좌 설정의 근거가 된다.
#
# ★«가라»고 시키는 자리만 고친다(§178)★ 같은 이름을 적는 다른 꼬리들은 「거기에는 안
# 남는다」는 **부정문**이라 못 찾은 PC 고객이 잃는 것이 없다 — 한 글자도 안 바꿨다.
# ★이름을 새로 짓지 않았다★ 기기를 밝혀 적는 꼴은 이 코드베이스가 이미 쓴다
# (`routes/crypto.py:687` 「PC 프로그램 …」 · `open_orders_panel_place` 의 「폰은 …」).
# ★경고 한 줄을 떼는 정규식은 그대로 문다★ PC·폰이 `…다시 내기 전에 … 확인해 주세요`
# 를 통째로 떼어 ⚠️ 로 그리는데(`orderResultWarning.ACTION_CLAUSE`), 괄호를 «주세요»
# **앞** 에 두었으므로 `[\s\S]*?` 안에 들어가 경고 한 줄이 기기 안내까지 데려간다.
_EXECUTED_LEDGER_DEVICE_NOTE = "폰 앱에 있습니다 — PC 프로그램에는 이 목록이 없습니다"


def executed_ledger_place() -> str:
    """모의 체결이 뜨는 곳 — 그 목록이 **있는 기기** 를 밝힌다."""
    return f"「계좌 → 체결」({_EXECUTED_LEDGER_DEVICE_NOTE})"


MOCK_RUNNING_ORDER_ERROR_TAIL = (
    f"{MOCK_ORDER_UNKNOWN_HEAD}"
    f"같은 주문을 다시 내기 전에 {executed_ledger_place()}에서 확인해 주세요. "
    "아직 체결되지 않은 모의 주문은 그 목록에 없습니다(안 나갔다는 뜻이 아닙니다)."
)

# ★가리킬 곳이 «아예 없는» 회에는 없다고 말한다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵇ¹)★
#
# 위 두 꼬리로도 안 닫히는 회가 있다 — **멎어 있는** 제품 안 가상엔진 계좌다.
# 그 주문은 런타임이 없어 라우트가 그 자리에서 지은 **임시 broker** 를 타는데
# (`instances.py` — 「런타임 인스턴스 조회 — 없으면 임시 broker 생성」),
# 「계좌 → 체결」 합산은 `status == "running"` 인 인스턴스만 훑으므로
# (`routes/account.py`) 그 탭에 **안 뜬다.** 「미체결」 은 `Order(PENDING)` 장부라
# 이 경로가 행을 한 건도 안 남긴다. 즉 **둘 다 0건**인데, 여태 이 회가 받은 꼬리는
# `MOCK_ORDER_ERROR_TAIL`(「체결·미체결 내역과 잔고를 … 확인해 주세요」)이었다 —
# 고객은 찾아가 빈 목록 둘을 보고 「안 나갔구나」로 읽고 같은 주문을 한 번 더 냈다.
# 모의 계좌라 돈은 안 나가지만, 이중으로 들어간 주문이 쌓인 연습 잔고가 그대로
# 실계좌 설정의 근거가 된다.
#
# ★새 문구를 짓지 않았다★ 앞 두 마디는 폰이 이미 쓰는 것을 **글자 그대로** 가져왔다
# (`orderPlaceResult.MOCK_STOPPED_ORDER_CHECK_LEDGER`). 폰은 서버가 답한 회에 그
# 문장을 쓰고 이 꼬리는 답을 못 준 회에 쓴다 — 같은 사정을 다르게 말하지 않는다.
#
# ★«어디를 보라» 가 아니라 «무엇으로 읽지 마라» 가 이 회의 행동이다(§178)★ 볼 곳이
# 없으므로 장부 이름을 짚을 수 없다. 그래서 «다시 내기 전에 … 확인해 주세요» 절은
# **빈 목록을 «안 나갔다»로 읽지 않는 것**을 가리킨다 — 이 꼬리가 막으려는 실패가
# 정확히 그것이다. PC·폰이 그 절을 정규식(`orderResultWarning.ACTION_CLAUSE`)으로
# 떼어 ⚠️ 한 줄로 그리므로, 절이 깨지면 강조가 조용히 사라진다.
# ★「[시작] 하면 이 주문이 뜬다」고는 하지 않는다★ 폰이 정한 대로 **그 뒤에 낸**
# 주문부터다 — 이미 낸 이 주문이 뜬다고 적으면 없는 사실을 주장하게 된다.
#
# ★★끝줄이 PC 고객에게 «없는 목록» 을 약속하고 있었다 — 소스로 셌다(2026-10-01 · 조각 ᵈʳᵛ-ᵒʳᵈᵗˣᵗᵈʳᶦᶠᵗ¹)★★
#
# 바로 위 `MOCK_RUNNING_ORDER_ERROR_TAIL` 은 같은 이름을 적을 때 `executed_ledger_place()`
# 로 **기기를 밝혀** 적는다 — 그 목록이 PC 프로그램에 **0곳**이기 때문이다(그 함수 머리말의
# 실측: `/api/account/executed` 호출이 PC 소스 전체에 0건이고, 이름이 비슷한 「체결」 탭은
# 키움 브리지 당일 국내주식 + 예약매매 체결이라 **다른 장부**다).
#
# 그런데 이 꼬리의 끝줄만 그 괄호 없이 「「계좌 → 체결」 에 뜹니다」 라고 적고 있었다.
# ★앞 마디가 면제된 이유가 이 줄에는 해당하지 않는다★ 2026-09-20 조각(`ᵈʳᵛ-q¹`)이 세운
# 규칙은 「«가라»고 시키는 자리만 고친다 — 「거기에는 안 남는다」는 **부정문**이라 못 찾은
# PC 고객이 잃는 것이 없다」 였다. 이 꼬리의 첫 마디(「… 에도 … 에도 남지 않습니다」)는
# 그 부정문이라 그대로 두어 맞았다. ★그러나 끝줄은 부정문이 아니라 «그 뒤에 낸 주문은
# 거기에 뜬다» 는 약속이다★ — 이 꼬리에서 고객이 «다음에 무엇을 하면 확인할 수 있는가» 를
# 읽는 **단 한 줄**이고, PC 고객에게는 그 자리가 영영 생기지 않는다. 그래서 PC 고객은
# 계좌를 켠 뒤 그 목록을 기다리거나, 이름이 비슷한 「체결」 탭의 빈 목록을 보고
# 「안 나갔구나」로 읽고 같은 주문을 한 번 더 냈다 — 이 꼬리가 막으려던 바로 그 실패다.
#
# ★이름을 새로 짓지 않았다★ 같은 파일의 `executed_ledger_place()` 한 벌을 그대로 부른다
# (표를 두 벌로 두면 기기 안내를 고친 날 한쪽만 바뀐다).
# ★경고 한 줄을 떼는 정규식은 건드리지 않았다★ `orderResultWarning.ACTION_CLAUSE` 의
# 꼬리 `(?:\([^)]*\))?` 는 「확인해 주세요.」 **바로 뒤** 괄호만 데려가는데, 이 괄호는
# 그 뒤 **다음 문장 안**에 선다 — ⚠️ 한 줄은 오늘과 글자까지 같다(시험으로 못질했다).
MOCK_STOPPED_ORDER_ERROR_TAIL = (
    f"{MOCK_ORDER_UNKNOWN_HEAD}"
    "이 계좌가 멎어 있어 이 주문은 앱 「계좌 → 체결」 에도 「미체결」 목록에도 남지 않습니다"
    "(안 나갔다는 뜻이 아닙니다). "
    "같은 주문을 다시 내기 전에, 그 두 목록이 비어 있는 것이 «안 나갔다»는 뜻은 아니라는 점을 "
    "확인해 주세요. "
    f"계좌를 [시작] 한 뒤 낸 주문부터 {executed_ledger_place()} 에 뜹니다."
)

# ★그 칸의 «이름» 은 자산군마다 다르다 — 없는 이름으로 보내면 못 찾는다(2026-09-19 · 조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ¹ᵈ²ᵇ²′ᵃ²)★
#
# 위 문단이 짚는 칸을 화면은 `openOrdersTitle(assetClass)` 로 그리는데, 그 이름은
# **자산군에 따라 갈린다**(폰 `alpha-mobile/src/lib/coinOpenOrders.ts` ·
# PC `alpha-desktop/src/lib/coinOpenOrders.ts` — 둘이 같은 한 벌이다):
#   · 국내주식(`stock`)·해외주식(`us_stock`) → 「증권사 미체결 주문」
#   · 그 밖(코인·현물·선물, 자산군을 못 받은 회) → 「거래소 미체결 주문」
#
# 그런데 이 꼬리는 「증권사 미체결 주문」 을 **글자로 박아** 두고 있었다. 앞 조각이
# 글로벌 거래소(`spot`·`futures`) 실계좌를 이 꼬리로 데려오면서(`ᶜᵖⁿ-b⁶ᵃ⁴ˣ¹ᵈ²ᵇ²′ᵃ`),
# 바이낸스·바이비트·OKX 실계좌 고객은 **화면에 없는 칸 이름**을 읽게 됐다 — 그 탭에
# 서 있는 칸은 「거래소 미체결 주문」 이다. 주문이 나갔는지 모르는 회에 「증권사 미체결
# 주문 칸을 보라」는 말을 듣고 그 이름을 못 찾으면, 고객은 확인을 포기하고 같은 주문을
# 한 번 더 낸다 — 이 꼬리가 막으려던 바로 그 실패(실자금 이중 체결)로 되돌아간다.
#
# ★이름을 새로 짓지 않는다★ 가르는 규칙은 두 화면의 `openOrdersVenueLabel` 을 **글자
# 그대로** 옮긴 것이고, 시험이 세 자리(백엔드·폰·PC)를 대조한다.
# ★모르는 회(`None`·빈 값)도 화면과 «같은 쪽» 으로 간다★ 백엔드 라우트는 빈 자산군을
# `stock` 으로 읽지만(`ac = inst.asset_class or "stock"`), 화면의 라벨은 빈 값을
# 「거래소」로 읽는다. 이 문장이 가리키는 것은 **고객 눈에 보이는 칸 이름**이므로
# 화면 쪽을 따른다 — 서버의 기본값을 따르면 없는 이름을 대는 회가 다시 생긴다.
_PANEL_VENUE_BROKER_ASSET_CLASSES = ("stock", "us_stock")


def open_orders_panel_venue(asset_class: object = None) -> str:
    """그 칸을 **화면이 부르는 이름**의 앞머리."""
    ac = str(asset_class or "").strip().lower()
    return "증권사" if ac in _PANEL_VENUE_BROKER_ASSET_CLASSES else "거래소"


# ★그 칸에 «가는 길» 은 기기마다 다르다 — PC 에는 그 탭이 없었다(2026-09-20 · 조각 ᵈʳᵛ-p¹)★
#
# 이 꼬리들은 「주문 → 정정/취소」 탭의 … 라고 **길부터** 적었다. 그 길은 폰의 것이다
# (`alpha-mobile/app/order.tsx:1047` 이 매수·매도와 나란히 「정정/취소」 탭을 그리고,
# `:1631` 이 그 안에 이 칸을 세운다). ★PC 에는 그 이름의 탭이 0곳이다★ —
# `git grep "정정/취소" alpha-desktop/src` 는 **주석에만** 걸린다. PC 의 주문 패널 탭은
# 「일반주문」·「전략매매」 둘이고(`OrderPanel.tsx:505`·`CoinOrderPanel.tsx:538`),
# 이 칸은 그 안에 **바로 서 있다**(`OrderPanel.tsx:724`·`CoinOrderPanel.tsx:805`).
#
# 그래서 PC 고객은 **돈이 나갔는지 모르는 회**에 「주문 → 정정/취소」 탭을 찾다 못 찾고,
# 확인을 포기한 채 같은 주문을 한 번 더 냈다 — 이 파일 머리말이 막으려는 바로 그
# 실패(실자금 이중 체결)다. `ᵈʳᵛ-o`·`ᵈʳᵛ-p` 가 «화면에 없는 이름을 대지 않는다» 로
# 못 박은 그 자리와 같은 결함이고, 여기는 그것이 **돈 나가는 갈래**에 있었다.
#
# ★이름은 새로 짓지 않았다★ 칸 이름(`openOrdersTitle`)은 두 기기가 같은 한 벌이라
# 그것만 적으면 둘 다 참이다. 폰 고객이 길을 잃지 않도록 «폰의 길» 은 괄호로 남긴다 —
# 기기를 밝혀 적는 꼴은 이 코드베이스가 이미 쓴다(`routes/crypto.py:687`
# 「PC 프로그램 마이페이지의 …」).
# ★경고 한 줄을 떼는 정규식은 그대로 문다★ PC·폰이 `…다시 내기 전에 … 확인해 주세요`
# 를 통째로 떼어 ⚠️ 로 그리는데(`orderResultWarning.ACTION_CLAUSE`), 괄호는 그 안에
# 들어가고 뒤 괄호(`(체결된 주문은 …)`)도 종전처럼 붙어 나온다.
_PHONE_PANEL_PATH_NOTE = "폰은 「주문 → 정정/취소」 탭 안"


def open_orders_panel_place(asset_class: object = None) -> str:
    """걸린 주문을 확인할 곳 — **두 기기에 다 있는 칸 이름** + 폰의 길."""
    return (
        f"「{open_orders_panel_venue(asset_class)} 미체결 주문」 칸"
        f"({_PHONE_PANEL_PATH_NOTE})"
    )


# ★KIS 모의투자는 «증권사에 진짜로 걸려 있다» — 0건인 장부 둘로 보내지 않는다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵇ¹ᵃ)★
#
# 위 셋으로도 안 닫히는 회가 또 있다 — **KIS 모의투자**(모의 해외주식 `kis_us` ·
# 한투 모의 국내주식)다. 그 계좌는 제품 안 가상엔진이 아니라 **실제 KIS 모의투자
# 서버**로 주문이 나가므로 `is_paper_instance` 가 거짓이고, 여태 이 회가 받은 꼬리는
# 맨 위 `MOCK_ORDER_ERROR_TAIL`(「체결·미체결 내역과 잔고를 … 확인해 주세요」)이었다.
# 그런데 그 두 장부는 이 계좌에서 **언제나 0건**이다 — 「계좌 → 체결」 합산은 `orders`
# 목록을 가진 어댑터(=`mock_broker.py`)만 훑고(`routes/account.py`), 「미체결」 표는
# `Order(PENDING)` 장부인데 이 경로가 행을 한 건도 안 남긴다. 즉 **주문은 증권사에
# 진짜로 걸려 있는데** 고객이 확인하러 간 두 곳이 비어 있어 「안 나갔구나」로 읽고
# 같은 주문을 한 번 더 냈다 — 이 꼬리들이 막으려던 바로 그 실패다.
#
# 걸려 있는 주문이 **실재하는** 곳은 `GET /api/instances/{id}/open-orders` 가 증권사에
# 직접 묻는 「주문 → 정정/취소」 탭의 「증권사 미체결 주문」 칸 하나뿐이고, 그 칸은
# 인스턴스가 멎어 있어도 답한다(라우트가 임시 어댑터를 짓는다). 판정은
# `instance_open_orders.kis_paper_open_orders_panel_answers` 한 벌이다 — 그 칸이
# 답하지 못하는 연결(키움 OCX 브리지·Alpaca 모의)은 거기서 갈린다.
#
# ★새 문구를 짓지 않았다★ 이 문장의 마디는 폰이 이미 쓰는 것을 **글자 그대로**
# 가져왔다(`orderPlaceResult.kisPaperOrderCheckText`). 폰은 서버가 답한 회에 그
# 문장을 쓰고 이 꼬리는 답을 못 준 회에 쓴다 — 같은 사정을 다르게 말하지 않는다.
#
# ★«모의인데 왜 증권사인가» 를 먼저 푼다★ 머리말 없이 증권사 칸을 짚으면 고객은
# 잘못 짚은 줄 안다. 폰이 정한 순서 그대로 「모의투자여도 … 실제 주문이 나갑니다」 가
# 앞에 선다.
# ★«없다» 가 «안 나갔다» 가 아니라는 것까지 적는다★ 그 칸은 **걸려 있는** 주문만
# 그린다 — 시장가처럼 바로 체결된 주문이 거기 없는 것이 정상이다. 이 말을 빼면
# 고객은 그 칸의 빈 자리를 또 «안 나갔다» 로 읽는다.
# ★«다시 내기 전에 … 확인해 주세요» 절을 그대로 문다★ PC·폰이 그 절을 정규식
# (`orderResultWarning.ACTION_CLAUSE`)으로 떼어 ⚠️ 한 줄로 그린다.
KIS_PAPER_ORDER_ERROR_TAIL = (
    f"{MOCK_ORDER_UNKNOWN_HEAD}"
    "이 계좌는 모의투자여도 증권사 모의투자 서버로 실제 주문이 나갑니다. "
    "같은 주문을 다시 내기 전에 걸려 있는지를 "
    f"{open_orders_panel_place('stock')}에서 확인해 주세요"
    "(체결된 주문은 그 칸에 없습니다). "
    "앱 「계좌 → 체결」 에는 이 주문이 남지 않습니다."
)

# ★실계좌도 «0건인 장부 둘» 로 보내고 있었다 — 돈이 나가는 갈래다(2026-09-19 · 조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ¹ᵈ²ᵇ²′)★
#
# 맨 위 `ORDER_ERROR_TAIL` 은 「미체결 목록과 체결내역을 반드시 확인해 주세요」 라고
# 한다. 그런데 그 두 장부는 **실계좌에서 구조적으로 언제나 0건**이다 —
#   · 「미체결」 은 DB `Order(PENDING)` 장부이고, 그 행을 만드는 곳은
#     `api/routes/order.py` 의 `/api/order/buy`·`/sell` 한 곳뿐인데 폰·PC 어느 화면도
#     그 둘을 부르지 않는다. 인스턴스 주문은 `POST /{id}/order` 로 가 행을 안 남긴다.
#   · 앱 「계좌 → 체결」 합산은 `getattr(rt.broker, "orders")` 가 **있는** 어댑터만
#     훑는데(`api/routes/account.py`) 그 목록을 가진 것은 `mock_broker.py` 하나다 —
#     실계좌 broker 에는 그 속성이 0개다(`self.orders` 를 가진 어댑터를 세었다).
#
# 즉 **실자금 주문이 나갔는지 모르는 회**에 고객을 빈 목록 둘로 보냈다. 거기서
# 「안 나갔구나」로 읽고 같은 주문을 한 번 더 내면 **실자금 이중 체결**이다 — 이 파일
# 머리말이 막으려는 바로 그 실패인데, 모의 갈래 셋은 이미 갈라 두고(`MOCK_RUNNING`·
# `MOCK_STOPPED`·`KIS_PAPER`) 정작 돈이 나가는 갈래만 남아 있었다.
#
# 걸려 있는 주문이 **실재하는** 곳은 `GET /api/instances/{id}/open-orders` 가 증권사에
# 직접 묻는 「주문 → 정정/취소」 탭의 「증권사 미체결 주문」 칸 하나뿐이고, 그 칸은
# 인스턴스가 멎어 있어도 답한다. 판정은 `instance_open_orders.
# live_open_orders_panel_answers` 한 벌이다 — 그 칸이 답하지 못하는 연결(키움 OCX
# 브리지·대신·NH 등 조회 메서드가 없는 증권사)은 거기서 갈리고, 그 회는 종전 꼬리다.
#
# ★새 문구를 짓지 않았다★ 마디는 바로 위 `KIS_PAPER_ORDER_ERROR_TAIL` 의 것을 **글자
# 그대로** 가져왔다(그쪽은 폰 `orderPlaceResult.kisPaperOrderCheckText` 에서 왔다).
# 같은 칸을 가리키는 두 문장이 다르게 말하면 둘 중 하나가 곧 거짓이 된다.
# ★머리말은 실계좌의 것을 쓴다★ 「증권사·거래소로 나갔는지는 확인되지 않았습니다」 —
# 실계좌에 「모의투자 계좌에」 라고 적으면 고객이 돈 나간 자리를 안 본다(§178).
# ★«없다» 가 «안 나갔다» 가 아니라는 것까지 적는다★ 그 칸은 **걸려 있는** 주문만
# 그린다 — 시장가처럼 바로 체결된 주문이 거기 없는 것이 정상이다.
# ★«다시 내기 전에 … 확인해 주세요» 절을 그대로 문다★ PC·폰이 그 절을 정규식
# (`orderResultWarning.ACTION_CLAUSE`)으로 떼어 ⚠️ 한 줄로 그린다.
def live_order_error_tail(asset_class: object = None) -> str:
    """실계좌 꼬리 — 칸 이름만 자산군에 맞춘다(나머지는 한 글자도 안 바뀐다)."""
    return (
        f"{LIVE_ORDER_UNKNOWN_HEAD} 걸려 있는지를 "
        f"{open_orders_panel_place(asset_class)}에서 확인해 주세요"
        "(체결된 주문은 그 칸에 없습니다). "
        "앱 「계좌 → 체결」 에는 이 주문이 남지 않습니다."
    )


#: 국내·해외주식 회의 꼬리. ★한 벌이다★ 위 함수가 짓는 것과 같은 글자다 —
#: 부르는 쪽(시험·다른 모듈)이 종전처럼 상수로 견줄 수 있게 남겨 둔다.
LIVE_ORDER_ERROR_TAIL = live_order_error_tail("stock")


# ★모의 «현물·선물» 도 0건인 장부 둘로 보내고 있었다(2026-09-19 · 조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵇ¹ᵇ)★
#
# 위 셋(`MOCK_RUNNING` · `MOCK_STOPPED` · `KIS_PAPER`)이 **모두 거짓**인 모의 계좌가
# 하나 남아 있었다 — `spot`·`futures` 모의다. 그 둘은 제품 안 가상엔진이어도 어댑터에
# `orders` 목록이 없어 **도는 회에도** 「계좌 → 체결」 에 0건이라, 앞 두 판정이
# 「멎어 있어서」를 사유로 적지 않으려고 일부러 뺀 자리다
# (`instance_open_orders.NO_EXECUTED_TAB_ASSET_CLASSES`). 그래서 그 회가 받은 꼬리는
# 맨 위 `MOCK_ORDER_ERROR_TAIL`(「체결·미체결 내역과 잔고를 … 확인해 주세요」)이었는데,
# 그 두 장부는 이 계좌에서 **언제나 0건**이다 — 「계좌 → 체결」 합산은 `orders` 목록을
# 가진 어댑터(=`mock_broker.py`)만 훑고(`routes/account.py`), 「미체결」 은
# `Order(PENDING)` 장부인데 이 경로가 행을 한 건도 안 남긴다. 고객은 확인하러 가서
# 빈 목록 둘을 보고 「안 나갔구나」로 읽고 같은 주문을 한 번 더 냈다 — 이 꼬리들이
# 막으려던 바로 그 실패다. 모의라 돈은 안 나가지만, 이중으로 들어간 주문이 쌓인 연습
# 잔고가 그대로 실계좌 설정의 근거가 된다.
#
# ★가리킬 곳은 하나 있다★ 라우트는 이제 `is_paper and not adapter_is_sandbox(adapter)`
# 만 `mock_adapter` 로 막으므로, 키가 있고 거래소가 sandbox 를 지원하는 모의 현물·선물은
# 「주문 → 정정/취소」 탭의 「거래소 미체결 주문」 칸이 **testnet 에 진짜로 묻는다.**
#
# ★새 문구를 짓지 않았다★ 이 문장은 폰이 **이미 쓰는 것**을 글자 그대로 가져온 것이다
# (`alpha-mobile/src/lib/orderPlaceResult.ts` 의 `paperEngineNoLedgerText` — `sandbox`·
# `filled` 를 **못 받은** 회의 갈래). 폰은 서버가 답한 회에 그 문장을 쓰고 이 꼬리는
# 답을 못 준 회에 쓴다 — 같은 계좌·같은 사정을 두 자리가 다르게 말하지 않는다.
#
# ★«붙었는가» 를 여기서 단정하지 않는다(§178)★ 주문이 예외로 끝난 자리라 이 갈래는
# `sandbox` 도 `filled` 도 **잰 적이 없다.** 폰의 네 갈래 중 **모르는 회의 것** 하나만
# 가져오는 이유가 그것이다 — 「testnet 으로 나갑니다」도 「닿지 못했습니다」도 여기서는
# 지어낸 말이 된다.
# ★«다시 내기 전에 … 확인해 주세요» 절을 그대로 문다★ PC·폰이 그 절을 정규식
# (`orderResultWarning.ACTION_CLAUSE`)으로 떼어 ⚠️ 한 줄로 그린다 — 절이 깨지면 강조가
# 조용히 사라진다. 그래서 폰 문장의 「…에서 보세요」 자리에 다른 꼬리 셋과 같은
# 「같은 주문을 다시 내기 전에 … 확인해 주세요」 를 쓴다(그 절 말고는 폰의 글자 그대로다).


def paper_ccxt_order_error_tail(asset_class: object = None) -> str:
    """모의 현물·선물 꼬리 — 칸 이름만 자산군에 맞춘다."""
    return (
        f"{MOCK_ORDER_UNKNOWN_HEAD}"
        "이 주문은 앱 「계좌 → 체결」 에 뜨지 않습니다. "
        "같은 주문을 다시 내기 전에 걸려 있는지를 "
        f"{open_orders_panel_place(asset_class)}에서 확인해 주세요"
        "(체결된 주문은 그 칸에 없습니다). "
        "모의 계좌는 거래소에 닿지 못하는 회가 있어 그 칸이 사유 문장으로 답할 수 "
        "있습니다 — 그래도 안 나갔다는 뜻이 아닙니다."
    )


#: 모의 현물·선물 회의 꼬리. ★한 벌이다★ 위 함수가 짓는 것과 같은 글자다 —
#: 부르는 쪽(시험·다른 모듈)이 상수로 견줄 수 있게 남겨 둔다.
PAPER_CCXT_ORDER_ERROR_TAIL = paper_ccxt_order_error_tail("spot")


# ★칸이 답하지 «못하는» 실계좌만 여태 0건인 장부 둘로 갔다(2026-09-19 · 조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ¹ᵈ²ᵇ²″)★
#
# 위 `live_order_error_tail` 은 「주문 → 정정/취소」 탭의 미체결 칸이 **정말로 답하는**
# 회를 그곳으로 보낸다. 그 판정이 거짓인 실계좌는 아직 맨 위 `ORDER_ERROR_TAIL`
# (「미체결 목록과 체결내역을 반드시 확인해 주세요」)을 받는데, 그 두 장부는 실계좌에서
# **구조적으로 언제나 0건**이다(위 `LIVE_ORDER_ERROR_TAIL` 머리말의 실측 —
# `Order` 행을 만드는 곳은 `routes/order.py` 한 곳뿐이고 앱은 그 라우트를 안 부른다 ·
# 「계좌 → 체결」 합산은 `orders` 목록을 가진 어댑터만 훑는데 그것은 `mock_broker.py`
# 하나다). 즉 **돈이 나가는 계좌**에 빈 목록 둘을 가리키고 있었다 — 고객은 거기서
# 「안 나갔구나」로 읽고 같은 주문을 한 번 더 낸다(실자금 이중 체결).
#
# ★누가 여기 드는지 세었다(2026-09-19 · 소스로 셌다 · 추측 0건)★ 판정 셋
# (`live_open_orders_panel_answers`·`live_ccxt_…`·`live_crypto_…`)이 거짓인 실계좌다 —
#   · 국내주식: 어댑터에 `get_open_orders` 가 없는 증권사(`KIS_PAPER_OPEN_ORDERS_BROKERS`
#     의 `stock` 은 한투·KIS 계열 넷뿐이다 — **키움·대신·NH·이베스트가 여기 든다**),
#     그리고 키움 **OCX 브리지**(`connection_type == "ocx"`).
#   · 해외주식: Alpaca(그 어댑터의 `get_orders` 는 미체결 목록이 아니다).
#   · 키를 아직 안 건 실계좌(그 칸은 `no_keys` 사유 문장만 낸다).
#
# ★이 회에는 가리킬 «앱 안» 칸이 없다 — 그래서 없다고 말한다★ `MOCK_STOPPED_ORDER_
# ERROR_TAIL` 이 멎은 모의 계좌에 쓰는 규약 그대로다. 대신 그 주문이 **정말로 있는**
# 곳은 말할 수 있다 — 증권사·거래소 쪽이다. 머리말이 이미 그 둘을 부르고 있으므로
# 새 이름을 짓지 않는다(§178: 확인되지 않은 것은 확인되지 않았다고만 적는다).
#
# ★«없다» 가 «안 나갔다» 가 아니라는 것까지 적는다★ 이 꼬리가 막으려는 실패가 정확히
# 그 오독이다. 빼면 고객이 빈 탭을 또 «안 나갔다» 로 읽는다.
# ★«다시 내기 전에 … 확인해 주세요» 절을 그대로 문다★ PC·폰이 그 절을 정규식
# (`orderResultWarning.ACTION_CLAUSE`)으로 떼어 ⚠️ 한 줄로 그린다 — 절이 깨지면 강조가
# 조용히 사라지고 제목이 다시 「주문 실패」로 단정된다.
# ★머리말(`LIVE_ORDER_UNKNOWN_HEAD`)은 한 글자도 안 바꾼다★ 폰·PC 가 그 마디로
# 「이 사유는 «모른다» 고 말하고 있는가」를 가른다(`orderReasonSaysUnknown`).
LIVE_NO_LEDGER_ORDER_ERROR_TAIL = (
    f"{LIVE_ORDER_UNKNOWN_HEAD} 증권사·거래소에서 직접 확인해 주세요. "
    "이 앱의 「미체결」 목록과 「계좌 → 체결」 에는 이 주문이 남지 않습니다"
    "(안 나갔다는 뜻이 아닙니다)."
)


_HEAD_BY_KIND = {
    # 요청은 보냈는데 답이 안 왔다. 나갔을 가능성이 가장 높은 갈래다.
    "timeout": "주문을 보냈지만 증권사·거래소가 제한 시간 안에 답하지 않았습니다.",
    # 연결 자체가 안 됐다. 그래도 '안 나갔다'고 단정하지는 않는다.
    "connection": "증권사·거래소에 연결하지 못했습니다.",
    # 우리가 가를 근거가 없는 갈래. 지어내지 않는다.
    "unknown": "주문을 처리하는 중 서버에서 오류가 발생했습니다.",
}

# 모의 갈래의 머리말 — «증권사·거래소» 를 빼되, 사유는 실계좌와 **같은 갈래**로 가른다.
# 모의투자라도 증권사 모의투자 도메인(한투 `openapivts`·KIS VTTS)·Alpaca paper·CCXT
# testnet 처럼 **망을 타는** 것들이 있어 타임아웃·연결 실패는 실제로 일어난다.
# 그 상대를 뭐라 부를지 모르므로(서버 안의 모의 broker 일 수도 있다) 이름을 지어내지
# 않고 「답을 받지 못했다」는 관측 사실만 적는다(§178).
_MOCK_HEAD_BY_KIND = {
    "timeout": "주문을 보냈지만 제한 시간 안에 답을 받지 못했습니다.",
    "connection": "모의투자 계좌에 연결하지 못했습니다.",
    "unknown": "주문을 처리하는 중 서버에서 오류가 발생했습니다.",
}

# 클래스 이름으로 가르는 표식. httpx·ccxt·aiohttp 가 저마다 다른 예외를 쓰기 때문에
# 타입 isinstance 만으로는 못 잡는다(그 라이브러리를 여기서 import 하지 않는다).
_TIMEOUT_MARKS = ("timeout", "timedout")
_CONNECTION_MARKS = ("connect", "network", "dns", "ssl", "socket", "unreachable")


def order_error_kind(exc: BaseException) -> str:
    """예외 → 갈래(`timeout` | `connection` | `unknown`).

    ★message 를 뒤지지 않는다★ 예외 **종류**만 본다. message 안의 낱말로 사유를
    고르면(예: 'auth' 가 들어 있으니 인증 오류) 우연히 그 낱말이 든 다른 실패를
    엉뚱하게 부른다 — 모르는 것은 `unknown` 이다.
    """
    if isinstance(exc, (asyncio.TimeoutError, TimeoutError)):
        return "timeout"

    name = type(exc).__name__.lower()
    if any(mark in name for mark in _TIMEOUT_MARKS):
        return "timeout"
    if any(mark in name for mark in _CONNECTION_MARKS):
        return "connection"

    # `ConnectionError` 는 `OSError` 의 자식이다 — 이름 표식보다 뒤에 둔다.
    if isinstance(exc, ConnectionError):
        return "connection"
    return "unknown"


def order_error_message(
    exc: BaseException,
    *,
    is_mock: bool | None = None,
    executed_tab: bool = False,
    stopped_no_ledger: bool = False,
    kis_paper_panel: bool = False,
    paper_ccxt_panel: bool = False,
    live_open_orders_panel: bool = False,
    asset_class: object = None,
) -> str:
    """고객 화면에 그대로 나갈 한국어 한 문장.

    예외 원문은 **싣지 않는다**(URL·자격증명이 섞일 수 있다). 대신 클래스 이름만
    참조용으로 붙여, 고객이 문의했을 때 운영자가 서버 로그의 그 줄을 찾을 수 있게 한다.

    :param is_mock: 그 계좌가 모의투자인지. **`True` 일 때만** 모의 갈래로 말한다 —
        `None`(모름)은 실계좌 꼴 그대로다. 모르는 것을 「모의투자입니다」로 단정하면,
        실제로 실계좌였던 회에 고객이 증권사 미체결을 안 보게 된다(§178). 반대 방향의
        오해(모의를 실계좌로 말하는 것)는 확인을 한 번 더 하게 만들 뿐이다.
        ★`False`(실계좌라고 «확인한» 회)와 `None` 은 이제 갈린다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ¹ᵈ²ᵇ²″)★
        칸이 답하지 못하는 실계좌에는 앱 안에 가리킬 장부가 없다고 적는다
        (`LIVE_NO_LEDGER_ORDER_ERROR_TAIL`). 모르는 회에 그 말을 하면 모의였을 때
        거짓이 되므로(그 계좌는 「계좌 → 체결」 에 정말로 뜬다) `None` 은 종전 그대로다.
    :param executed_tab: 이 주문이 앱 「계좌 → 체결」 에 **정말로 뜨는** 회인가
        (`instance_open_orders.paper_engine_executed_tab_shows`). 참일 때만 그 탭을
        짚는다 — 기본값 `False`(모름·안 물어본 회)는 종전 꼬리 글자 그대로다.
        `is_mock` 이 참이 아니면 이 값은 보지 않는다(실계좌에 없는 탭이다).
    :param stopped_no_ledger: 이 주문을 이 앱에서 확인할 곳이 **아예 없는** 회인가
        (`instance_open_orders.paper_engine_stopped_has_no_ledger` — 멎은 제품 안
        가상엔진). 참일 때만 「없다」고 말한다 — 기본값 `False`(모름·안 물어본 회)는
        종전 꼬리 글자 그대로다. `executed_tab` 과는 배타적이고(도는 회 / 멎은 회),
        둘 다 참으로 넘어오면 «뜨는 곳이 있다» 쪽을 따른다. `is_mock` 이 참이 아니면
        이 값도 보지 않는다.
    :param kis_paper_panel: 이 주문이 「주문 → 정정/취소」 탭의 「증권사 미체결 주문」
        칸에 **정말로 걸려 있을 수 있는** 회인가(`instance_open_orders.
        kis_paper_open_orders_panel_answers` — KIS 모의투자). 참일 때만 그 칸을 짚는다 —
        기본값 `False`(모름·안 물어본 회)는 종전 꼬리 글자 그대로다. 위 둘과는
        배타적이다(그 둘은 제품 안 가상엔진, 이쪽은 실제 KIS 모의투자 서버).
        `is_mock` 이 참이 아니면 이 값도 보지 않는다.
    :param paper_ccxt_panel: 이 모의 주문이 「계좌 → 체결」 에 **영영 0건**인 현물·선물
        회인가(`instance_open_orders.paper_ccxt_no_ledger`). 참이면 가리킬 곳이 하나
        남은 「주문 → 정정/취소」 탭을 짚는다 — 기본값 `False`(모름·안 물어본 회)는
        종전 꼬리 글자 그대로다. `is_mock` 이 참이 아니면 이 값은 보지 않는다.
        ★붙었는지는 여기서 안 가른다(§178)★ 예외로 끝난 자리라 `sandbox`·`filled` 를
        잰 적이 없다 — 폰의 네 갈래 중 **모르는 회의 것** 하나만 쓴다.
    :param live_open_orders_panel: **실계좌** 주문이 「주문 → 정정/취소」 탭의
        「증권사 미체결 주문」 칸에 **정말로 걸려 있을 수 있는** 회인가
        (`instance_open_orders.live_open_orders_panel_answers`). 참일 때만 그 칸을
        짚는다 — 기본값 `False`(모름·안 물어본 회)는 종전 꼬리 글자 그대로다.
        위 셋과 반대로 `is_mock` 이 **참이면** 이 값은 보지 않는다(모의의 말이 아니다).
    :param asset_class: 그 계좌 자산군. **`live_open_orders_panel` 이 참인 회에만**
        본다 — 짚을 칸의 이름이 자산군마다 다르기 때문이다(`live_order_error_tail`).
        안 넘기면 화면과 같은 기본값(「거래소 미체결 주문」)이다. 국내·해외주식 회는
        이 값을 넘겨야 「증권사 미체결 주문」 이라고 제 이름으로 짚는다.
    """
    kind = order_error_kind(exc)
    mock = is_mock is True
    heads = _MOCK_HEAD_BY_KIND if mock else _HEAD_BY_KIND
    head = heads.get(kind, heads["unknown"])
    if mock:
        if executed_tab:
            tail = MOCK_RUNNING_ORDER_ERROR_TAIL
        elif kis_paper_panel:
            # ★«정말로 걸려 있는» 곳이 있는 회를 먼저 짚는다★ 아래 둘은 제품 안
            #   가상엔진의 말이라 이 계좌에 거짓이다(그 계좌는 증권사에 안 닿는다).
            tail = KIS_PAPER_ORDER_ERROR_TAIL
        elif paper_ccxt_panel:
            # ★「계좌 → 체결」 에 영영 0건인 모의 현물·선물(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵇ¹ᵇ)★
            #   위 둘과 아래 `stopped_no_ledger` 가 **모두 거짓**인 모의 계좌가 여기다.
            #   맨 아래 `MOCK_ORDER_ERROR_TAIL` 이 짚던 두 장부는 이 계좌에서 언제나
            #   0건이다(그 상수 머리말의 실측). 가리킬 곳은 「주문 → 정정/취소」 탭
            #   하나뿐이라 그곳으로 보낸다 — 붙었는지는 여기서 모르므로 단정하지 않는다.
            tail = paper_ccxt_order_error_tail(asset_class)
        elif stopped_no_ledger:
            tail = MOCK_STOPPED_ORDER_ERROR_TAIL
        else:
            tail = MOCK_ORDER_ERROR_TAIL
    elif live_open_orders_panel:
        # ★실계좌에서 «정말로 걸려 있는» 칸을 아는 회★ 종전 꼬리가 가리키던 두 장부는
        #   이 계좌에서 구조적으로 0건이다(위 `LIVE_ORDER_ERROR_TAIL` 머리말).
        # ★칸 이름은 자산군에 맞춘다★ 글자로 박아 두면 코인·현물·선물 고객이 화면에
        #   없는 이름(「증권사 미체결 주문」)을 찾게 된다 — `live_order_error_tail` 머리말.
        tail = live_order_error_tail(asset_class)
    elif is_mock is False:
        # ★칸이 답하지 «못하는» 실계좌 — 앱 안에는 가리킬 곳이 없다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ¹ᵈ²ᵇ²″)★
        #   종전 꼬리가 짚던 두 장부는 실계좌에서 구조적으로 0건이다(위 상수 머리말).
        #   키움·대신·NH·이베스트·Alpaca·키 없는 실계좌가 전부 여기로 온다.
        # ★`None`(모름)은 여기 안 든다★ 모의 계좌였다면 「계좌 → 체결」 에 **정말로**
        #   뜨는 회가 있다(`MOCK_RUNNING_ORDER_ERROR_TAIL` 머리말). 모르는데 「안
        #   남습니다」라고 적으면 없는 사실을 주장하는 것이다 — 그 회는 종전 그대로다.
        tail = LIVE_NO_LEDGER_ORDER_ERROR_TAIL
    else:
        tail = ORDER_ERROR_TAIL
    ref = type(exc).__name__
    return f"{head} {tail} (오류 종류: {ref})"


# ─────────────────────────────────────────────────────────────────────────────
# ★어댑터가 주문 제출 예외를 «삼켜» 200 + `ok:false` 로 내보내는 자리(2026-09-09 실측)★
#
# 위 `order_error_message` 는 주문 라우트(`instances.py`)의 `except` 갈래를 위한
# 것이다. 그런데 **거기까지 오지 않는** 실패가 있다 — 코인 거래소 어댑터 셋은
# 주문 POST 를 통째로 `try/except` 로 감싸고 예외를 삼킨 뒤
# `CryptoOrderResult(success=False, message=str(e))` 를 돌려준다:
#
#   · `upbit_adapter._place_order`   : `except Exception as e: … message=str(e)`
#   · `bithumb_adapter._place_order` : 같은 꼴
#   · `coinone_adapter._place_order` : 같은 꼴
#
# 그 값은 라우트에서 **HTTP 200 + `ok:false` + `message`** 로 나가고, 화면은 그것을
# 그대로 싣는다(PC `backendOrderRejectText` → 「매수 실패 — <message>」,
# 폰 `orderPlaceAlert` → 제목 「주문 실패」 + 본문 `<message>`).
#
# 두 가지가 잘못됐다.
#
# ⑴ **영어 원문이 고객에게 나간다.** `_post` 는 `raise_for_status()` 를 쓰므로 실패의
#    대부분은 `httpx.HTTPStatusError` 이고, 그 `str(e)` 는
#    `Client error '400 Bad Request' for url 'https://api.upbit.com/v1/orders'` 처럼
#    **영어 문장 + 요청 URL** 이다. 게다가 거래소가 준 진짜 사유(응답 **본문**)는
#    `raise_for_status()` 가 담지 않아 애초에 실려 오지도 않는다 — 즉 지금 화면에
#    나가는 영어에는 고객이 쓸 정보가 없다.
#
# ⑵ ★이게 더 나쁘다★ **`except Exception` 은 타임아웃도 같이 삼킨다.** 타임아웃은
#    요청을 보낸 뒤 답만 못 받은 것이라 **거래소에는 주문이 이미 접수돼 있을 수
#    있다.** 그런데 이 자리는 그것을 `success=False` 로 만들어 화면이 「매수 실패」로
#    **단정**하게 한다. 고객이 같은 주문을 한 번 더 내면 실자금 이중 체결이다.
#    라우트의 `except` 갈래는 이미 그 말을 정직하게 하는데(`ORDER_ERROR_TAIL`),
#    어댑터가 예외를 삼키는 바람에 **거기까지 가지 못했다.**
#
# ★그래서 이 함수가 하는 일★ 갈래를 **응답이 왔는지**로만 가른다.
#   · 4xx — 거래소가 **답했고 그 답이 거절**이다. 주문은 나가지 않았다. 여기에
#     「나갔는지 모른다」를 붙이면 **없는 불확실을 지어내는 것**이다(§178 — 이 코드베이스가
#     `orderResultWarning` 주석에 이미 못박아 둔 규칙이다).
#   · 5xx — 요청은 **닿았는데** 거래소가 처리에 실패했다. 접수 여부는 모른다.
#   · 그 밖(타임아웃·연결 실패·알 수 없음) — `order_error_message` 그대로. 라우트의
#     `except` 갈래와 **같은 문장 한 벌**이라, 같은 사정을 두 자리가 다르게 말하지 않는다.
#
# ★모의 갈래는 여기 없다★ 이 세 어댑터는 **실거래소 전용**이다. 모의 코인 주문은
# `UnifiedRegistry` 가 `PaperCryptoBroker` 로 보낸다(`unified_registry.py` 의
# 「모의(is_mock)는 실거래소로 보내지 않는다」). 쓰지도 않을 모의 문구를 미리 짓지 않는다.

#: 4xx — 거래소가 분명히 거절했다. 확인을 권하지 않는다(체결내역에 아무것도 없다).
ORDER_REJECTED_HEAD = "증권사·거래소가 주문을 거절했습니다."

#: 5xx — 요청은 닿았고 상대가 처리에 실패했다. 「서버에서 오류」(=핀큐 서버로 읽힌다)와
#: 갈라 적는다 — 고객이 확인해야 할 곳은 증권사·거래소다.
ORDER_VENUE_ERROR_HEAD = "증권사·거래소가 요청을 처리하지 못했습니다."


def _http_status_of(exc: BaseException) -> int | None:
    """예외에 붙어 온 **응답 상태코드**. 없으면 `None`.

    ★httpx 를 import 하지 않는다★ 이 모듈의 규칙 그대로다(어느 HTTP 라이브러리를
    쓰는지 여기서 알 필요가 없다). `exc.response.status_code` 를 오리처럼 본다.
    """
    resp = getattr(exc, "response", None)
    code = getattr(resp, "status_code", None)
    if isinstance(code, bool) or not isinstance(code, int):
        return None
    return code if 100 <= code <= 599 else None


# ─────────────────────────────────────────────────────────────────────────────
# ★거래소가 «왜» 거절했는지 — 응답 **본문**에 실려 온다(2026-09-19 · 조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ¹ᵈ²ᵇ²′ᵃ¹ᵇ)★
#
# 4xx 갈래는 여태 「증권사·거래소가 주문을 거절했습니다. (HTTP 400, …)」 한 줄이었다.
# 거짓말은 아니지만 고객은 **무엇을 고쳐야 다시 낼 수 있는지**를 한 마디도 못 듣는다 —
# 잔고가 모자란 것인지, 최소 주문금액 미만인지, 호가 단위가 틀린 것인지.
#
# ★그 사유는 이미 서버에 와 있다★ 앞선 기록은 「`raise_for_status()` 가 안 담아 애초에
# 안 실려 온다」 고 적었는데, 그것은 **`str(e)` 이야기**다. `raise_for_status()` 가 세우는
# 예외에는 **응답 객체가 통째로 붙어** 오고(이 파일의 `_http_status_of` 가 이미 그
# `status_code` 를 읽는다), 거래소의 사유는 그 **본문**에 있다. 즉 어댑터의 `_post` 를
# 한 줄도 안 건드리고 여기서 꺼낼 수 있다 — 실자금 주문 전송 경로 **0줄**이다.
#
# 실제 꼴(공식 문서) —
#   · 업비트  : {"error": {"name": "insufficient_funds_bid",
#                          "message": "주문가능한 금액(KRW)이 부족합니다."}}
#   · 빗썸    : {"status": "5600", "message": "거래 금액이 최소 주문금액 미만입니다."}
#   · 코인원  : {"result": "error", "error_code": "108", "error_msg": "..."}
#
# ★원문을 통째로 싣지 않는다 — 이 파일의 규칙 그대로다★ `resp.text` 를 붓지 않고
# **아는 이름의 칸**만 꺼낸다(본문이 HTML 오류 페이지거나 요청을 되비추는 회에
# 엉뚱한 것이 고객 화면으로 나가는 것을 막는다). 꺼낸 값도 ⑴ 문자열이 아니면 버리고
# ⑵ 공백을 한 칸으로 접고 ⑶ URL 이 섞이면 통째로 버리고(자격증명이 쿼리에 실릴 수
# 있다) ⑷ 길면 자른다.
# ★못 찾으면 한 글자도 안 바뀐다(§178)★ 없는 사유를 지어내지 않는다 — 종전 문장 그대로다.

#: 거래소가 준 사유 앞에 붙이는 한 마디. **누가 한 말인지**를 밝힌다 —
#: 이 문장은 핀큐가 판단한 것이 아니라 거래소가 그대로 알려 준 말이다.
VENUE_REASON_LEAD = "거래소가 밝힌 사유:"

#: 사유 한 줄의 최대 길이. 넘으면 잘라 붙인다(화면 한 줄이 통째로 밀리지 않게).
_VENUE_REASON_MAX = 120

#: 본문에서 **사유가 들어 있다고 아는** 칸 이름. 순서가 곧 우선순위다.
_VENUE_REASON_KEYS = (
    "message",
    "error_msg",
    "errorMsg",
    "errorMessage",
    "error_description",
    "msg",
)


def _clean_venue_reason(value: object) -> str | None:
    """거래소가 준 한 마디를 **고객 화면에 실어도 되는 꼴**로. 아니면 `None`."""
    if not isinstance(value, str):
        return None
    text = " ".join(value.split())
    if not text:
        return None
    # ★URL 이 섞이면 통째로 버린다★ 쿼리에 자격증명이 실릴 수 있다(이 파일의 규칙 ⑴).
    if "://" in text:
        return None
    if len(text) > _VENUE_REASON_MAX:
        return text[:_VENUE_REASON_MAX] + "…"
    return text


def _venue_reason_of(exc: BaseException) -> str | None:
    """예외에 붙어 온 **응답 본문**에서 거래소가 밝힌 사유. 없으면 `None`.

    ★httpx 를 import 하지 않는다★ `_http_status_of` 와 같은 규칙이다 —
    `exc.response.json()` 을 오리처럼 부르고, 본문이 JSON 이 아니면 그냥 없는 것으로 본다.
    """
    resp = getattr(exc, "response", None)
    reader = getattr(resp, "json", None)
    if not callable(reader):
        return None
    try:
        body = reader()
    except Exception:  # noqa: BLE001 — 본문이 JSON 이 아니면 «사유 없음» 이다.
        return None
    return _venue_reason_in_body(body)


def _venue_reason_in_body(body: object) -> str | None:
    """응답 **본문(dict)** 에서 거래소가 밝힌 사유. 없으면 `None`.

    ★예외에서 떼어 냈다(2026-09-19 · 조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ¹ᵈ²ᵇ²′ᵃ¹ᵇ²)★ 빗썸·코인원은
    거절도 **HTTP 200** 으로 준다 — 그 회에는 예외가 없고 본문만 있다. 같은 본문을
    두 자리가 다르게 읽으면 같은 거절이 갈래마다 다른 말로 나간다.
    """
    if not isinstance(body, dict):
        return None

    # ⑴ 업비트 꼴 — 사유가 `error` 아래 한 겹 들어가 있다.
    nested = body.get("error")
    if isinstance(nested, str):
        cleaned = _clean_venue_reason(nested)
        if cleaned:
            return cleaned
    elif isinstance(nested, dict):
        for key in _VENUE_REASON_KEYS:
            cleaned = _clean_venue_reason(nested.get(key))
            if cleaned:
                return cleaned

    # ⑵ 빗썸·코인원 꼴 — 맨 위에 그대로 있다.
    for key in _VENUE_REASON_KEYS:
        cleaned = _clean_venue_reason(body.get(key))
        if cleaned:
            return cleaned
    return None


def order_submit_failure_message(exc: BaseException) -> str:
    """어댑터가 **주문 제출 예외를 삼키는** 자리에서 고객에게 할 말.

    예외 원문은 싣지 않는다(영어 문장·요청 URL 이 섞인다). 대신 상태코드와 예외
    클래스 이름만 참조로 붙여, 문의가 오면 운영자가 서버 로그의 그 줄을 찾을 수 있게 한다.

    ★4xx 회에는 거래소가 **본문에 실어 보낸 사유**를 함께 적는다★ 거절이 확실한
    회라 고객이 할 일은 「확인」이 아니라 **고쳐서 다시 내는 것**인데, 무엇을 고칠지는
    거래소만 안다(`_venue_reason_of`). 못 찾으면 종전 문장 그대로다.
    """
    status = _http_status_of(exc)
    ref = type(exc).__name__
    if status is not None and 400 <= status < 500:
        # 거절이 확실한 회 — 「다시 확인해 보라」를 붙이지 않는다.
        reason = _venue_reason_of(exc)
        said = f" {VENUE_REASON_LEAD} {reason}" if reason else ""
        return f"{ORDER_REJECTED_HEAD}{said} (HTTP {status}, 오류 종류: {ref})"
    if status is not None and status >= 500:
        return f"{ORDER_VENUE_ERROR_HEAD} {ORDER_ERROR_TAIL} (HTTP {status}, 오류 종류: {ref})"
    # 타임아웃·연결 실패·알 수 없음 — 라우트 `except` 갈래와 같은 문장 한 벌.
    return order_error_message(exc)


# ─────────────────────────────────────────────────────────────────────────────
# ★거절인데 **HTTP 200** 으로 오는 회(2026-09-19 · 조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ¹ᵈ²ᵇ²′ᵃ¹ᵇ²)★
#
# 위 `order_submit_failure_message` 는 **예외** 를 받는다. 그런데 빗썸·코인원은
# 거절도 200 으로 답한다 — 그 회는 예외가 아니라 본문의 판정 칸으로 실패가 온다
# (`status != "0000"` · `result != "success"`). 그래서 그 둘의 거절은 여태 위 함수를
# **한 번도 지나지 않았고**, 고객이 읽은 것은 이랬다(소스로 셌다) —
#   · 빗썸  : `message=data.get("message", "")` **그대로** — 빈 문자열이면 화면이
#            「매수 실패 — 」 로 끝난다(아무 말도 안 하는 줄이다).
#   · 코인원: `_error_message` 가 「`error_code=108 Invalid order amount`」 —
#            **코드가 앞에 서서** 고객이 읽을 말이 뒤로 밀린다.
# 둘 다 앞머리(「증권사·거래소가 주문을 거절했습니다」)가 없어, 그 줄만 보고는
# **거절인지 우리 쪽 오류인지**를 못 가른다.
#
# ★새 문구를 짓지 않는다★ 4xx 갈래가 이미 쓰는 두 마디(`ORDER_REJECTED_HEAD` ·
# `VENUE_REASON_LEAD`)를 그대로 쓴다 — 같은 거절을 두 자리가 다르게 말하지 않는다.
# ★사유는 본문에서 «아는 칸» 만 꺼낸다★ `_venue_reason_in_body` 한 벌이라 4xx 갈래와
# 같은 규칙(URL 섞이면 버림·길면 자름)을 그대로 받는다.
# ★못 찾으면 지어내지 않는다(§178)★ 사유가 없으면 앞머리만 나간다 — 「거절당했다」는
# 본문이 판정 칸으로 분명히 말한 사실이라 그 한 마디는 붙일 수 있다.
# ★「나갔는지 모른다」를 붙이지 않는다★ 4xx 와 같은 자리다 — 거래소가 **답했고 그
# 답이 거절**이다. 없는 불확실을 지어내면 고객이 헛되이 장부 둘을 뒤진다.

#: 거절 코드 한 마디의 최대 길이. 넘으면 «코드» 로 볼 수 없는 값이라 통째로 버린다.
_VENUE_CODE_MAX = 40


def _clean_venue_code(value: object) -> str | None:
    """거래소가 준 **거절 코드**를 참조용 한 마디로. 아니면 `None`.

    문의가 오면 운영자가 거래소 문서에서 그 코드를 찾을 수 있게 붙이는 값이다
    (`order_submit_failure_message` 가 예외 클래스 이름을 붙이는 것과 같은 뜻).
    """
    if value is None or isinstance(value, bool):
        return None
    text = " ".join(str(value).split())
    if not text or "://" in text or len(text) > _VENUE_CODE_MAX:
        return None
    return text


def order_rejected_body_message(body: object, code: object = None) -> str:
    """**200 으로 온 거절** 응답 본문에서 고객에게 할 말.

    :param body: 거래소가 준 응답 본문(dict). 사유는 여기 «아는 칸» 에서만 꺼낸다.
    :param code: 본문의 거절 코드 칸(빗썸 `status` · 코인원 `error_code`).
        참조용으로 뒤에 붙는다. 없거나 코드로 볼 수 없는 값이면 안 붙는다.
    :returns: 4xx 갈래와 **같은 두 마디**로 지은 한 줄.
    """
    reason = _venue_reason_in_body(body)
    said = f" {VENUE_REASON_LEAD} {reason}" if reason else ""
    ref = _clean_venue_code(code)
    tail = f" (거래소 코드: {ref})" if ref else ""
    return f"{ORDER_REJECTED_HEAD}{said}{tail}"


# ─────────────────────────────────────────────────────────────────────────────
# ★어댑터가 이미 지어 놓은 사유의 «꼬리 한 마디» 만 바꾸는 자리(2026-09-19 · 조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ¹ᵈ²ᵇ²′ᵃ¹)★
#
# 국내 코인 어댑터 셋(`upbit`·`bithumb`·`coinone`)은 주문 POST 예외를 **삼키고**
# `CryptoOrderResult(success=False, message=order_submit_failure_message(e))` 를
# 돌려준다. 그 값은 라우트에서 **HTTP 200 + `ok:false`** 로 나가므로 주문 라우트의
# `except` 갈래(위 `order_error_message`)를 **한 번도 지나지 않는다.** 그래서 실계좌
# 코인 고객만 여태 종전 꼬리(`ORDER_ERROR_TAIL` — 「미체결 목록과 체결내역을 반드시
# 확인해 주세요」)를 받았는데, 그 두 장부는 실계좌에서 **구조적으로 언제나 0건**이다
# (`live_order_error_tail` 머리말의 실측). 빈 목록 둘을 보고 「안 나갔구나」로 읽고
# 같은 주문을 한 번 더 내면 **실자금 이중 체결**이다.
#
# ★어댑터 안에서는 못 짓는다★ 그 자리에는 계좌(자산군·모의 여부·키)가 없다. 그
# 셋을 쥔 곳은 라우트 하나뿐이라, 거기서 **이미 지어진 문장의 꼬리만** 갈아 끼운다.
#
# ★새 문구를 짓지 않는다★ 이 함수는 글자를 **치환**할 뿐이다 — 붙는 문장은 라우트
# `except` 갈래가 이미 쓰는 `live_order_error_tail()` 그 한 벌이고, 같은 사정을 두
# 자리가 다르게 말하지 않는다.
# ★거절이 «확실한» 회는 한 글자도 안 바뀐다(§178)★ 4xx 갈래(`ORDER_REJECTED_HEAD`)
# 에는 이 꼬리가 애초에 없다 — 없으면 원문 그대로 돌려준다. 거래소가 분명히 거절한
# 회에 「걸려 있는지 확인해 보라」를 붙이면 없는 불확실을 지어내는 것이다.


def with_live_order_error_tail(message: object, asset_class: object = None) -> str:
    """이미 지어진 사유에서 **종전 꼬리만** 실계좌 꼴로 갈아 끼운다.

    :param message: 어댑터가 낸 사유(`order_submit_failure_message` 의 값).
    :param asset_class: 그 계좌 자산군 — 짚을 칸의 **이름**이 여기서 갈린다
        (`live_order_error_tail`). 안 넘기면 화면과 같은 기본값(「거래소 미체결 주문」).
    :returns: 꼬리를 문 회는 바꾼 문장, 아니면 **원문 그대로**.
    """
    text = message if isinstance(message, str) else ""
    if ORDER_ERROR_TAIL not in text:
        return text
    return text.replace(ORDER_ERROR_TAIL, live_order_error_tail(asset_class))


def with_live_no_ledger_order_error_tail(message: object) -> str:
    """가리킬 칸이 «없는» 실계좌 — 종전 꼬리를 「앱 안에는 없다」로 갈아 끼운다.

    ★왜 한 벌 더 두나(2026-09-19 · 조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ¹ᵈ²ᵇ²″ᵞ)★ 위 함수는 「주문 →
    정정/취소」 탭의 미체결 칸이 **정말로 답하는** 회를 그곳으로 보낸다. 그 판정이
    거짓인 실계좌는 `order_error_message` 의 `is_mock is False` 갈래에서
    `LIVE_NO_LEDGER_ORDER_ERROR_TAIL` 을 받는데, **어댑터가 예외를 삼켜 200 +
    `ok:false` 로 나온 회**(국내 코인 셋)에는 그 갈래가 없어 종전 꼬리
    (`ORDER_ERROR_TAIL` — 「미체결 목록과 체결내역을 반드시 확인해 주세요」)가
    그대로 갔다. 그 두 장부는 실계좌에서 구조적으로 0건이다 — 즉 **같은 계좌가
    예외를 라우트까지 올렸는가 아닌가에 따라 서로 다른 답**을 받았고, 그중 한쪽은
    빈 목록 둘로 보내는 쪽이었다(거기서 「안 나갔구나」로 읽고 한 번 더 내면
    실자금 이중 체결이다).

    ★자산군 인자가 없다★ 이 꼬리는 칸 이름을 짚지 않는다(짚을 칸이 없다).

    :param message: 어댑터가 낸 사유(`order_submit_failure_message` 의 값).
    :returns: 꼬리를 문 회는 바꾼 문장, 아니면 **원문 그대로**.
    """
    text = message if isinstance(message, str) else ""
    if ORDER_ERROR_TAIL not in text:
        return text
    return text.replace(ORDER_ERROR_TAIL, LIVE_NO_LEDGER_ORDER_ERROR_TAIL)
