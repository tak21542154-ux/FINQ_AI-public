"""데스크톱과 모바일이 **같은 수량**을 말하는지 검사한다 — 모의투자 `fillQtyText`.

★왜 필요한가★ RN 은 데스크톱 소스를 import 할 수 없어 이 헬퍼를 두 벌로 갖고
있다. 사본은 반드시 갈라지고, 갈라지면 같은 계좌를 PC 와 폰으로 보는 고객이
**다른 수량**을 본다. 실제로 그랬다 — 데스크톱이 단위·소수 자릿수를 고친 뒤
폰 사본은 넉 달 가까이 '0.0001 BTC' 를 **'0주'** 로 찍고 있었고(`1259c5f0`),
반대로 데스크톱은 체결결과 한 곳만 고쳐진 채 보유·예약·체결내역 네 곳이
'주' 를 붙이고 있었다. 수량은 돈이라 어느 쪽이 맞는지 고객이 고를 수 없다.

`check_countdown_parity.py` 와 달리 파일 전체가 아니라 **함수 하나**를 뽑아
비교한다(두 파일은 화면 코드라 나머지가 당연히 다르다). 뽑는 범위는 선언 줄부터
**첫 빈 줄 앞까지**다. 세미콜론·줄바꿈·들여쓰기는 정규화한다 — 데스크톱은
세미콜론을 안 쓰고 모바일은 쓴다.

고칠 때는 두 파일을 같이 고쳐라. 정말 갈라져야 한다면 이 검사를 지우지 말고
무엇이 왜 다른지 두 파일에 적어라.

실행: python scripts/check_qty_text_parity.py
종료코드 0 = 같음 / 1 = 갈라짐
"""
import pathlib
import re
import sys

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:  # noqa: BLE001
    pass

ROOT = pathlib.Path(__file__).resolve().parent.parent
PAIRS = [
    # 일시정지 고지 — 금액 합계에서 빠진 건수를 밝히는 토막. 갈라지면 한쪽이
    # 「외 1건」이라고만 적어 그 1건이 «합계 밖의 돈» 인지 «금액으로 못 재는 것» 인지
    # 고객이 구별할 수 없다 — PC 가 실제로 그랬다(2026-09-26).
    ("일시정지 금액제외 고지", "export function pausedNonMoneyTail",
     ROOT / "alpha-desktop/src/lib/strategyRunPausedSummary.ts",
     ROOT / "alpha-mobile/src/lib/scheduledRunSummary.ts"),
    # 분할 진행중 고지 — 분할매수·분할매도가 도는 전략은 요약 세 칸(감시중·보유중·
    # 총 투입) 어디에도 안 들어간다. 갈라지면 같은 계좌를 두 기기에서 본 고객이
    # 「얼마가 걸려 있나」를 두 가지 말로 읽는다(2026-09-27).
    ("분할 진행중 고지", "export function splitProgressLines",
     ROOT / "alpha-desktop/src/lib/strategyRunPausedSummary.ts",
     ROOT / "alpha-mobile/src/lib/scheduledRunSummary.ts"),
    # 분할 진행분 배지 — 「분할매수 중 2/3」의 그 2/3. 갈라지면 같은 전략을 두 기기에서
    # 본 고객이 «몇 조각이 나갔나» 를 다른 수로 읽는다. 모르는 회에 0 을 적지 않는
    # 규칙(§178)도 이 한 벌에 있다(2026-09-27).
    ("분할 진행분 배지", "export function splitTrancheProgressText",
     ROOT / "alpha-desktop/src/lib/strategyRunPausedSummary.ts",
     ROOT / "alpha-mobile/src/lib/scheduledRunSummary.ts"),
    # 분할 조각이 도는 중인가 — 이 판정이 「점검 진단」(엔진이 적은 «언제 이어지나»)
    # 을 그릴지 가른다. 갈라지면 한쪽 기기만 연휴 며칠 동안 사유를 못 본다(2026-09-27).
    ("분할 진행중 판정", "export function splitTrancheRunning",
     ROOT / "alpha-desktop/src/lib/strategyRunPausedSummary.ts",
     ROOT / "alpha-mobile/src/lib/scheduledRunSummary.ts"),
    # 점검 진단을 그릴 상태 — 「지금 무슨 일이 일어나는가」를 말하는 줄의 문이다.
    # 갈라지면 같은 계정을 PC 와 폰으로 보는 고객이 한쪽에서만 「조건 충족 대기」·
    # 「휴장」·「접수 시간대 밖」을 읽는다 — PC 매매화면이 2026-09-27 까지 감시중·
    # 보유중 전략의 사유를 통째로 숨기고 있었다. 반대로 넓히면 끝난 전략에 며칠 전
    # 문장을 지금 상태처럼 적는다(§178).
    ("점검 진단 표시 상태 판정", "export function checkNoteWhileWatching",
     ROOT / "alpha-desktop/src/lib/strategyRunPausedSummary.ts",
     ROOT / "alpha-mobile/src/lib/scheduledRunSummary.ts"),
    # 매수정지 배지 — 「이 전략은 조건이 맞아도 안 산다」를 말하는 자리. 갈라지면 같은
    # 전략을 PC 에서 멈춰 둔 고객이 폰에서는 그냥 「감시중」으로 읽는다 — 폰이
    # 2026-09-27 까지 그 칸(`buy_halted`)을 통째로 버리고 있었다. 반대로 넓히면
    # 청산완료 줄에 「매수정지」가 붙어 지금 뭔가 막혀 있다는 거짓이 된다(§178).
    ("매수정지 배지 문구", "export const BUY_HALTED_BADGE",
     ROOT / "alpha-desktop/src/lib/strategyRunPausedSummary.ts",
     ROOT / "alpha-mobile/src/lib/scheduledRunSummary.ts"),
    ("매수정지 풀이 문구", "export const BUY_HALTED_HINT",
     ROOT / "alpha-desktop/src/lib/strategyRunPausedSummary.ts",
     ROOT / "alpha-mobile/src/lib/scheduledRunSummary.ts"),
    ("매수정지 보이는 한 줄", "export const BUY_HALTED_LINE",
     ROOT / "alpha-desktop/src/lib/strategyRunPausedSummary.ts",
     ROOT / "alpha-mobile/src/lib/scheduledRunSummary.ts"),
    ("매수정지 표시 판정", "export function buyHaltedBadgeText",
     ROOT / "alpha-desktop/src/lib/strategyRunPausedSummary.ts",
     ROOT / "alpha-mobile/src/lib/scheduledRunSummary.ts"),
    # 매수정지 «손잡이» — 2026-09-27 까지 이 버튼은 PC 매매화면 하나에만 있었고
    # (`git grep 'halt-buy|resume-buy|haltBuy'`) 폰은 매수정지를 «읽기만» 했다.
    # 갈라지면 같은 전략을 두 기기에서 볼 때 한쪽만 버튼이 있거나, 누른 뒤 읽는
    # 글자가 달라진다 — 어느 쪽이 맞는지 고객이 고를 수 없다.
    ("매수정지 해제 버튼 글자", "export const BUY_RESUME_BUTTON_LABEL",
     ROOT / "alpha-desktop/src/lib/strategyRunPausedSummary.ts",
     ROOT / "alpha-mobile/src/lib/scheduledRunSummary.ts"),
    ("매수정지 완료 알림 글자", "export const BUY_HALT_DONE_TEXT",
     ROOT / "alpha-desktop/src/lib/strategyRunPausedSummary.ts",
     ROOT / "alpha-mobile/src/lib/scheduledRunSummary.ts"),
    ("매수재개 완료 알림 글자", "export const BUY_RESUME_DONE_TEXT",
     ROOT / "alpha-desktop/src/lib/strategyRunPausedSummary.ts",
     ROOT / "alpha-mobile/src/lib/scheduledRunSummary.ts"),
    ("매수정지 손잡이 판정", "export function buyHaltToggleLabel",
     ROOT / "alpha-desktop/src/lib/strategyRunPausedSummary.ts",
     ROOT / "alpha-mobile/src/lib/scheduledRunSummary.ts"),
    # 멈춰 둔 전략에서 «끄는 쪽» 손잡이 — 2026-09-28(조각 ᵈʳᵛ-ʳᶜʸᶜ¹ ⓛ) 까지 그 카드에는
    # 「매수가 막혀 있다」는 줄만 있고 끄는 버튼이 0곳이었다. 글자가 갈라지면 한 기기는
    # 「▶ 매수 재개」(멈춘 전략에는 거짓 — 한 주도 안 산다 · §178)를, 다른 기기는
    # 「🔓 매수정지 해제」를 적어 같은 버튼이 다른 약속을 한다.
    ("멈춘 전략 매수정지 해제 버튼 글자", "export const BUY_RESUME_PAUSED_LABEL",
     ROOT / "alpha-desktop/src/lib/strategyRunPausedSummary.ts",
     ROOT / "alpha-mobile/src/lib/scheduledRunSummary.ts"),
    ("멈춘 전략 매수정지 해제 풀이", "export const BUY_RESUME_PAUSED_HINT",
     ROOT / "alpha-desktop/src/lib/strategyRunPausedSummary.ts",
     ROOT / "alpha-mobile/src/lib/scheduledRunSummary.ts"),
    ("멈춘 전략 매수정지 해제 알림 글자", "export const BUY_RESUME_PAUSED_DONE_TEXT",
     ROOT / "alpha-desktop/src/lib/strategyRunPausedSummary.ts",
     ROOT / "alpha-mobile/src/lib/scheduledRunSummary.ts"),
    ("매수정지 해제 알림 판정", "export function buyResumeDoneText",
     ROOT / "alpha-desktop/src/lib/strategyRunPausedSummary.ts",
     ROOT / "alpha-mobile/src/lib/scheduledRunSummary.ts"),
    # 반복매매 진행·한도 — 엔진이 한도에 닿으면 청산 뒤 재진입을 영영 그만두는데
    # (`scheduled_strategy_engine.py:4714`) 두 기기가 그 사실을 다른 수로 적으면
    # 고객은 「몇 번 더 도는가」를 어느 쪽으로 믿을지 고를 수 없다. 모르는 회에
    # 0 을 적지 않는 규칙(§178)도 이 한 벌에 있다(2026-09-28).
    ("반복매매 한도 정규화", "function normMax",
     ROOT / "alpha-desktop/src/lib/recursiveCycleNote.ts",
     ROOT / "alpha-mobile/src/lib/recursiveCycleNote.ts"),
    ("반복매매 사이클 정규화", "function normCount",
     ROOT / "alpha-desktop/src/lib/recursiveCycleNote.ts",
     ROOT / "alpha-mobile/src/lib/recursiveCycleNote.ts"),
    ("반복매매 소진 판정", "export function recursiveCycleExhausted",
     ROOT / "alpha-desktop/src/lib/recursiveCycleNote.ts",
     ROOT / "alpha-mobile/src/lib/recursiveCycleNote.ts"),
    ("반복매매 진행 문구", "export function recursiveCycleNote",
     ROOT / "alpha-desktop/src/lib/recursiveCycleNote.ts",
     ROOT / "alpha-mobile/src/lib/recursiveCycleNote.ts"),
    # 전략마켓 상세 설정 표의 «반복매매» 행(2026-10-14) — 「사용/사용안함」 두 글자뿐이라
    # ⟪3바퀴에서 끝나는 전략⟫ 과 ⟪만료까지 무제한으로 도는 전략⟫ 이 표에서 한 글자도
    # 다르지 않았다. 갈라지면 같은 게시본을 PC 와 폰으로 본 고객이 **다른 바퀴 수**를
    # 읽고 복제한다. 한도 0 이 「반복 0회」가 아니라 ⟪만료까지 무제한⟫ 이라는 §178 규칙도
    # 이 한 벌에 있다 — 한쪽만 그 뜻을 적으면 다른 쪽 화면이 거짓이 된다.
    ("전략마켓 반복매매 행 판정", "export function recursiveTemplateRowVerdict",
     ROOT / "alpha-desktop/src/lib/recursiveCycleNote.ts",
     ROOT / "alpha-mobile/src/lib/recursiveCycleNote.ts"),
    ("모의투자 수량 표기", "const fillQtyText",
     ROOT / "alpha-desktop/src/components/trading/PaperTradingPanel.tsx",
     ROOT / "alpha-mobile/app/paper-account.tsx"),
    # 예약매매 성과 카드 갈래 판정 — 조회가 실패했을 때 「사라진다/낡았다고 적는다」
    # 를 가른다. 갈라지면 한쪽 기기만 폴링 한 번이 끊길 때 성과 카드가 말없이
    # 없어지고, 고객은 「청산 기록이 날아갔다」로 읽는다(2026-10-08 · PC 로 옮겨 옴).
    ("예약매매 성과 카드 갈래 판정", "export function scheduledPerfView",
     ROOT / "alpha-desktop/src/lib/scheduledPerfState.ts",
     ROOT / "alpha-mobile/src/lib/scheduledPerfState.ts"),
    # 예약매매 성과 연습분 한 줄 — 모의투자 청산을 합계에서 «빼지 않고 갈라 적는»
    # 규칙이다. 갈라지면 한쪽 기기가 연습으로 번 돈을 실현손익처럼 읽게 한다(§178).
    ("예약매매 성과 연습분 한 줄", "export function scheduledPaperNote",
     ROOT / "alpha-desktop/src/lib/scheduledPaperNote.ts",
     ROOT / "alpha-mobile/src/lib/scheduledPaperNote.ts"),
    # 예약매매 손익 표기 — 정산 통화가 자산군마다 다르다(USD/USDT/KRW). 갈라지면
    # 한쪽이 달러를 '원' 으로 적거나 $0.42 를 '+0' 으로 지운다(2026-08-27).
    ("예약매매 손익 표기", "export function scheduledPnlText",
     ROOT / "alpha-desktop/src/api/backend.ts",
     ROOT / "alpha-mobile/src/api/client.ts"),
    # 예약매매 가격 표기 — 자릿수를 값 크기로 정한다. 갈라지면 한쪽이 $0.00001234
    # 짜리 코인 평단을 '0' 으로 적거나 달러 가격에 '원' 을 붙인다(2026-08-27).
    ("예약매매 가격 표기", "export function scheduledPriceText",
     ROOT / "alpha-desktop/src/api/backend.ts",
     ROOT / "alpha-mobile/src/api/client.ts"),
    # 예약매매 수량 표기 — 단위(주/개/계약)와 소수 자릿수를 자산군이 정한다.
    # 갈라지면 한쪽이 0.0001 BTC 를 '0주' 로 지우거나 10주를 '10.000000' 으로
    # 적는다 — 모의투자에서 실제로 넉 달간 벌어졌던 일이다(2026-08-27).
    ("예약매매 수량 표기", "export function scheduledQtyText",
     ROOT / "alpha-desktop/src/api/backend.ts",
     ROOT / "alpha-mobile/src/api/client.ts"),
    # 수량 **단위 한 글자** — 위 함수가 이 한 벌에 되묻고, PC 「예약 매매」 등록 폼의
    # ‹사이즈 기준› 버튼도 되묻는다(2026-10-03 · 조각 ᵈʳᵛ-ˢᶜʰˢʰʳᵘⁿ). 갈라지면 같은
    # 1계약을 한쪽이 「1주」라 적는다 — 국내 선물·옵션 1계약의 명목가는 승수 25만원이다.
    ("예약매매 수량 단위", "export function scheduledQtyUnit",
     ROOT / "alpha-desktop/src/api/backend.ts",
     ROOT / "alpha-mobile/src/api/client.ts"),
    # 1회 투입액 단위 표기 — 전략마켓 상세·조건검색 간편등록·AI 포착종목 세 화면이
    # 각자 쓰던 `sizeUnitLabel` 을 걷어내고 한 벌로 모은 함수다(두 파일 머리말이
    # 스스로 "같은 함수·같은 문구"라 선언한다 — §178, 추측 아님). 갈라지면 같은
    # 해외주식 전략의 투입액을 한 기기만 'USD($)', 다른 기기는 'USDT'(코인
    # 스테이블코인)로 찍어 고객이 금액 단위를 혼동한다(Q-120).
    ("1회 투입액 단위 표기", "export function sizeUnitText",
     ROOT / "alpha-desktop/src/lib/sizeUnitText.ts",
     ROOT / "alpha-mobile/src/lib/sizeUnitText.ts"),
    # ‹진입 사이즈› 앞문 — 「등록은 되지만 영영 진입하지 않는 값」을 [등록] 누르기
    # 전에 막는 한 벌이다(2026-10-03 · 조각 ᵈʳᵛ-ˢᶜʰˢᶻᶠˡᵒᵒʳ ㊂). 갈라지면 같은
    # `0.5주` 를 한 기기는 막고 다른 기기는 서버 400·422 까지 보내거나, 「0주 으로」
    # 같은 틀린 조사를 한쪽만 읽는다. 상한을 세지 않는 규칙(§178)도 이 한 벌에 있다.
    ("예약매매 사이즈 앞문", "export function scheduledEntrySizeError",
     ROOT / "alpha-desktop/src/lib/scheduledEntry.ts",
     ROOT / "alpha-mobile/src/lib/scheduledEntrySize.ts"),
    ("예약매매 정수수량 자산군", "const STOCK_LIKE_ASSET_CLASSES",
     ROOT / "alpha-desktop/src/lib/scheduledEntry.ts",
     ROOT / "alpha-mobile/src/lib/scheduledEntrySize.ts"),
    # 거래소 최소 주문금액 앞문 — 코인·글로벌 계좌에서 ⟪등록은 되는데 주문이 전부
    # 거부되는⟫ 사이즈를 막는 한 벌이다(2026-10-15 · 조각 `ᵈʳᵛ-ᵐⁿᵒʳᵈᵉⁿᵗ`). 갈라지면
    # 같은 ‹코인 3,000원› 전략을 한 기기는 막고 다른 기기는 「감시중」 으로 세워 둔다 —
    # 그 전략은 조건에 닿아도 거래소가 모든 주문을 거절한다. 문턱 표도 함께 묶는다:
    # 한쪽만 자산군이 늘면 그 계좌에서만 조용히 통과한다.
    ("예약매매 최소주문금액 앞문", "export function scheduledEntryMinOrderError",
     ROOT / "alpha-desktop/src/lib/scheduledEntry.ts",
     ROOT / "alpha-mobile/src/lib/scheduledEntrySize.ts"),
    ("예약매매 최소주문금액 문턱", "const MIN_ORDER_AMOUNT",
     ROOT / "alpha-desktop/src/lib/scheduledEntry.ts",
     ROOT / "alpha-mobile/src/lib/scheduledEntrySize.ts"),
    # 청산 쪽 최소 주문금액 고지 — ⟪익절·손절이 걸려도 그 매도가 거부되는⟫ 분할매도
    # 횟수를 등록 자리에서 말하는 한 벌이다(2026-10-15 · 조각 `ᵈʳᵛ-ᵉˣᵗᵐⁿᵒʳᵈ`).
    # 갈라지면 같은 ⟨코인 20,000원 × 분할매도 5회⟩ 전략을 한 기기만 경고하고 다른
    # 기기는 조용히 등록한다 — 그 전략은 손절선을 지나도 조각이 거부되어 안 팔린다.
    # 침묵 규칙(물타기가 도는 회·1회 청산·단위가 다른 회)도 이 한 벌에 있다.
    ("예약매매 청산조각 최소주문금액", "export function scheduledExitMinOrderNote",
     ROOT / "alpha-desktop/src/lib/scheduledEntry.ts",
     ROOT / "alpha-mobile/src/lib/scheduledEntrySize.ts"),
    # 자동보유선 ⟪계단⟫ 쪽 최소 주문금액 고지 — 위 형제가 ⟪분할매도⟫ 를 말하는데
    # 자동보유선을 켠 회에는 그 갈래가 아예 안 돈다(엔진이 정규 청산을 건너뛴다).
    # 갈라지면 같은 ⟨코인 20,000원 × 자동보유선 3/3/30⟩ 전략을 한 기기만 경고하고
    # 다른 기기는 조용히 등록한다 — 그 전략은 2단계에서 계단이 멈춘 채 이익 실현이
    # 안 된다(2026-10-15 · 조각 `ᵈʳᵛ-ᵉˣᵗᵐⁿᵒʳᵈ ㊂`). 6단계 되풀이·고치는 법 둘의
    # 규칙(§178 — 비중은 찾았을 때만 적는다)도 이 한 벌에 있다.
    ("예약매매 자동보유선계단 최소주문금액", "export function scheduledAutoHoldMinOrderNote",
     ROOT / "alpha-desktop/src/lib/scheduledEntry.ts",
     ROOT / "alpha-mobile/src/lib/scheduledEntrySize.ts"),
    # ‹가격이상› × 금액 사이즈 앞문 — 「등록하는 순간 이미 0주가 증명되는」 한 가지를
    # 막는 한 벌이다(2026-10-03 · 조각 ᵈʳᵛ-ˢᶜʰˢᶻᶠˡᵒᵒʳ ㊄·㊅). 갈라지면 같은
    # ‹가격이상 70,000 / 50,000원› 전략을 한 기기는 막고 다른 기기는 「감시중」 으로
    # 세워 둔다 — 그 전략은 어떤 가격에 발화해도 주문이 0건이다. 막지 **않는** 쪽
    # (‹가격이하›·지표·코인)의 규칙(§178)도 이 한 벌에 있다.
    ("예약매매 금액 0주 앞문", "export function scheduledEntryAmountZeroQtyError",
     ROOT / "alpha-desktop/src/lib/scheduledEntry.ts",
     ROOT / "alpha-mobile/src/lib/scheduledEntrySize.ts"),
    # 「0주로」·「0계약으로」 받침 조사 — 서버 짝(`_shares_floor_note`)과 같은 셈이다.
    ("예약매매 0수량 조사", "function zeroQtyJosa",
     ROOT / "alpha-desktop/src/lib/scheduledEntry.ts",
     ROOT / "alpha-mobile/src/lib/scheduledEntrySize.ts"),
    # 예약매매 진입조건 문구 — 조건 이름과 '값을 쓰는 조건인가'가 여기 한 곳에 있다.
    # 갈라지면 한쪽이 값 없는 조건(MACD·볼린저)에 있지도 않은 임계 '0' 을 붙이거나
    # 조건검색식의 조건식 ID 를 진입가처럼 찍는다 — 폰이 실제로 그랬다(2026-08-27).
    # 체결 카드 수량·가격 표기(2026-09-18) — 위 두 함수는 자산군을 **모르면** 「개」·
    # 「원」을 기본값으로 붙인다(예약매매엔 자산군이 늘 있어서다). 체결에는 모르는 줄이
    # 실제로 온다 — 그 자리를 가르는 한 벌이다. 갈라지면 같은 체결을 PC 와 폰이 다른
    # 단위·통화로 적는다(한쪽만 $185.32 를 「185.32원」 으로 읽는다).
    ("체결 수량 표기", "export function fillQtyText",
     ROOT / "alpha-desktop/src/lib/fillAmountText.ts",
     ROOT / "alpha-mobile/src/lib/fillAmountText.ts"),
    ("체결 가격 표기", "export function fillPriceText",
     ROOT / "alpha-desktop/src/lib/fillAmountText.ts",
     ROOT / "alpha-mobile/src/lib/fillAmountText.ts"),
    ("예약매매 진입조건 표기", "export function scheduledEntryLabel",
     ROOT / "alpha-desktop/src/lib/scheduledEntry.ts",
     ROOT / "alpha-mobile/src/api/client.ts"),
    # 전략마켓 진입조건 문구 — 마켓 상세는 위 표를 쓰고 조건식만 '재지정 필요' 를
    # 덧붙인다. 갈라지면 한쪽 마켓 상세가 다시 자기만의 switch 로 돌아가 지표 조건을
    # 내부 이름(`macd_cross_up`)으로 찍는다 — 실제로 그랬다(2026-08-27).
    # 글로벌 코인 시세 거래소 시도 순서 — 죽은 거래소를 매 폴링마다 먼저 두드리지
    # 않게 하는 규칙이다. 갈라지면 한쪽 기기만 시세가 늦거나(또는 통째로 빈 상태로)
    # 남는다 — 2026-08-28 실측에서 바이낸스 공개 시세가 500 이고 OKX 만 살아 있었다.
    ("글로벌 시세 거래소 시도 순서", "export function exchangeTryOrder",
     ROOT / "alpha-desktop/src/lib/quoteExchange.ts",
     ROOT / "alpha-mobile/src/lib/quoteExchange.ts"),
    # 거래소 표시명 — 값이 OKX 인데 라벨이 'Binance' 면 다른 거래소의 값을 그
    # 거래소 것이라고 말하는 셈이다(§178). 두 기기가 같은 이름을 적어야 한다.
    ("글로벌 시세 거래소 표시명", "export function exchangeDisplayName",
     ROOT / "alpha-desktop/src/lib/quoteExchange.ts",
     ROOT / "alpha-mobile/src/lib/quoteExchange.ts"),
    # 채우기 버튼이 남긴 설명줄이 지금 수량의 설명인가 — 갈라지면 한쪽 기기에서만
    # [최대]/[100%] 로 채운 뒤 수량을 고쳐도 「이 수량은 위 「…」 값을 기준으로
    # 계산했습니다」가 **바뀐 수에 대해** 그대로 서 있는다(2026-09-05, 조각 ㋿¹⁹⁵ᶠ′³ᶜ¹″ᵃ′²).
    ("채운 수량 설명줄 유효 판정", "export function filledQtyNoteText",
     ROOT / "alpha-desktop/src/lib/filledQtyNote.ts",
     ROOT / "alpha-mobile/src/lib/filledQtyNote.ts"),
    ("전략마켓 진입조건 표기", "export function marketplaceEntryLabel",
     ROOT / "alpha-desktop/src/lib/scheduledEntry.ts",
     ROOT / "alpha-mobile/src/api/client.ts"),
    # 미리보기 청산 사유 문구 — 엔진의 `exit_reason` 을 고객 말로 바꾼다. 갈라지면
    # 한쪽 고객만 청산 사유를 `(take_profit)` 로 읽는다 — 폰이 실제로 그랬다(2026-08-27).
    ("미리보기 청산 사유 표기", "export function scheduledPreviewExitLabel",
     ROOT / "alpha-desktop/src/lib/scheduledEntry.ts",
     ROOT / "alpha-mobile/src/api/client.ts"),
    # 실전 청산 사유 문구 — 위 미리보기 표와 **다른 표**다(실전에만 `hold_line_stop`·
    # `circuit_breaker`·`auto_hold_done`·`close_time` 이 있다). 갈라지면 한쪽 고객만
    # 청산 사유를 `hold_line_stop` 같은 내부 이름으로 읽는다 — PC 가 실제로 그랬다
    # (2026-09-26, 종료 내역 줄이 `s.exit_reason` 원문을 그대로 찍었다).
    ("예약매매 청산 사유 표", "const EXIT_LABELS",
     ROOT / "alpha-desktop/src/lib/scheduledExitReasonLabel.ts",
     ROOT / "alpha-mobile/src/lib/scheduledBestWorst.ts"),
    ("예약매매 청산 사유 표기", "export function scheduledExitReasonLabel",
     ROOT / "alpha-desktop/src/lib/scheduledExitReasonLabel.ts",
     ROOT / "alpha-mobile/src/lib/scheduledBestWorst.ts"),
    # 최고·최저 청산 줄 — 「어느 전략이 벌고 어느 전략이 깎았나」를 말하는 두 줄
    # (`best_trade`·`worst_trade`). 2026-10-08 에 PC 가 폰을 따라붙어 사본이 둘이
    # 되었다. 갈라지면 같은 계좌를 두 기기로 본 고객이 **같은 청산을 다른 금액·다른
    # 수익률**로 읽는다 — 그 수로 전략을 끄고 켠다. 청산이 1건일 때 두 줄을 한 줄
    # ('유일한 청산')로 합치는 규칙도 여기 있다(§178 — 청산이 둘인 줄 알게 만들지
    # 않는다). ★`scheduledExtremeRows` 안에 빈 줄을 넣지 마라★ 이 검사는 선언 줄부터
    # 첫 빈 줄 앞까지만 뽑는다 — 빈 줄을 넣으면 세 낱말이 검사 밖으로 빠진다.
    ("예약매매 최고·최저 청산 판정", "export function scheduledExtremeRows",
     ROOT / "alpha-desktop/src/lib/scheduledBestWorst.ts",
     ROOT / "alpha-mobile/src/lib/scheduledBestWorst.ts"),
    ("예약매매 최고·최저 청산 줄", "function row(",
     ROOT / "alpha-desktop/src/lib/scheduledBestWorst.ts",
     ROOT / "alpha-mobile/src/lib/scheduledBestWorst.ts"),
    ("예약매매 최고·최저 손익 표기", "function pnlText(",
     ROOT / "alpha-desktop/src/lib/scheduledBestWorst.ts",
     ROOT / "alpha-mobile/src/lib/scheduledBestWorst.ts"),
    ("예약매매 최고·최저 수익률 표기", "function pctText(",
     ROOT / "alpha-desktop/src/lib/scheduledBestWorst.ts",
     ROOT / "alpha-mobile/src/lib/scheduledBestWorst.ts"),
    ("예약매매 최고·최저 원통화 표기", "function rawText(",
     ROOT / "alpha-desktop/src/lib/scheduledBestWorst.ts",
     ROOT / "alpha-mobile/src/lib/scheduledBestWorst.ts"),
    # 반복매매 재진입 누계 — 「청산 후 자동 재시작을 켜 뒀는데 실제로 다시 들어갔나」
    # 를 말하는 한 줄(`total_cycles`). 2026-10-08 에 PC 가 폰을 따라붙어 사본이 둘이
    # 되었다. 갈라지면 같은 계좌를 두 기기로 본 고객이 **재진입 횟수를 다르게** 읽고,
    # 한쪽에서만 '0회' 가 박히면 안 쓴 기능의 0 을 성과 0 으로 읽는다(§178).
    # ★`scheduledCycleRow` 안에 빈 줄을 넣지 마라★ 이 검사는 선언 줄부터 첫 빈 줄
    # 앞까지만 뽑는다 — 빈 줄을 넣으면 '반복매매 재진입'·'누적 N회' 가 검사 밖이다.
    # (겹침 판정 `scheduledCycleRowRedundant` 는 ★PC 에만 있는 것★ 이라 짝이 없다 —
    #  PC 패널에만 전략 한 벌짜리 재진입 줄이 같은 상자에 서기 때문이다.)
    ("예약매매 재진입 누계 줄", "export function scheduledCycleRow",
     ROOT / "alpha-desktop/src/lib/scheduledCycleSummary.ts",
     ROOT / "alpha-mobile/src/lib/scheduledCycleSummary.ts"),
    ("예약매매 재진입 누계 칸", "export interface ScheduledCycleRow",
     ROOT / "alpha-desktop/src/lib/scheduledCycleSummary.ts",
     ROOT / "alpha-mobile/src/lib/scheduledCycleSummary.ts"),
    # 청산 미확정 고지 — 매도가 «접수만» 된 회의 실현손익은 가정 가격으로 계산된
    # 값이고, 서버가 `exit_fill_confirmed:false` 로 그 사실을 실어 보낸다
    # (`scheduled_strategy_engine._fill_confirmation` → `:2454`). 갈라지면 같은 매매를
    # 두 기기로 본 고객이 한쪽에서만 「확인 중」을 읽고, 어느 손익이 확정인지 고를 수
    # 없다 — 이 수는 나중에 진짜 체결가로 다시 계산된다(`_sync_strategy_fill:947`).
    ("예약매매 청산 미확정 고지", "export const EXIT_PNL_UNCONFIRMED_NOTE",
     ROOT / "alpha-desktop/src/lib/scheduledExitPending.ts",
     ROOT / "alpha-mobile/src/lib/scheduledExitPending.ts"),
    ("예약매매 청산 미확정 판정", "export function exitPnlUnconfirmedNote",
     ROOT / "alpha-desktop/src/lib/scheduledExitPending.ts",
     ROOT / "alpha-mobile/src/lib/scheduledExitPending.ts"),
    # 「매도는 체결됐고 가격만 모른다」 갈래 — 2026-10-15(조각 ᵈʳᵛ-ᵉˣᵗᶠˡˢʳᶜ). 갈라지면
    # 한 기기만 「청산 체결 확인 중」(=아직 안 팔렸을 수 있다)을 읽는다 — 그걸 읽은 고객이
    # 증권사 앱에서 한 번 더 팔면 없는 수량을 파는 주문이거나 반대 포지션이 열린다.
    ("청산 체결가만 미확정 고지", "export const EXIT_PRICE_ONLY_UNCONFIRMED_NOTE",
     ROOT / "alpha-desktop/src/lib/scheduledExitPending.ts",
     ROOT / "alpha-mobile/src/lib/scheduledExitPending.ts"),
    ("청산 체결확인 출처 표", "export const EXIT_FILL_QTY_CONFIRMED_SOURCES",
     ROOT / "alpha-desktop/src/lib/scheduledExitPending.ts",
     ROOT / "alpha-mobile/src/lib/scheduledExitPending.ts"),
    ("청산 체결가만 미확정 판정", "export function exitFillPriceOnlyPending",
     ROOT / "alpha-desktop/src/lib/scheduledExitPending.ts",
     ROOT / "alpha-mobile/src/lib/scheduledExitPending.ts"),
    # 창 합계(최근 N일·이번달)의 청산 미확정 고지 — 「오늘」 칸은 **서버가 지은 문장**
    # (`unconfirmed_notice`)을 그대로 쓰지만, 창 수준의 문장은 응답이 평면 배열
    # (`List[ProfitRecord]`)이라 봉투가 없어 **창의 모든 레코드에 같은 값으로** 실린다.
    # 그래서 갈라질 수 있는 자리고, 갈라지면 같은 계좌를 PC 와 폰으로 본
    # 고객이 한쪽에서만 「이 합계는 아직 확정이 아니다」를 읽는다 — 그 수는 나중에
    # 진짜 체결가로 다시 계산된다(`_sync_strategy_fill`). 뒷토막은 백엔드 한 벌
    # (`portfolio_pnl_text.PNL_UNCONFIRMED_TAIL`)과도 글자가 같아야 한다(2026-10-08).
    ("창 합계 청산 미확정 판정", "export function windowUnconfirmedNote",
     ROOT / "alpha-desktop/src/lib/realizedProfitSummary.ts",
     ROOT / "alpha-mobile/src/lib/realizedScope.ts"),
    ("이번달 청산 미확정 판정", "export function monthUnconfirmedNote",
     ROOT / "alpha-desktop/src/lib/realizedProfitSummary.ts",
     ROOT / "alpha-mobile/src/lib/realizedScope.ts"),
    # 백테스트 청산 사유 문구 — 위 표들과 **또 다른 표**다(사유를 쓰는 엔진이
    # `services/backtest/engine.py` 라 `period_end` 가 있고 예약매매 사유는 없다).
    # 그 엔진이 실제로 넣는 값은 넷뿐이다 — `take_profit`(:390) · `stop_loss`(:382) ·
    # `hold_line_stop`(:379) · `period_end`(:426). 갈라지면 한쪽 고객만 청산 사유를
    # `hold_line_stop` 같은 내부 이름으로 읽는다 — 폰이 실제로 그랬다(2026-09-26,
    # 전략마켓 상세의 백테스트 체결표에 `hold_line_stop` 칸이 없었다).
    ("백테스트 청산 사유 표기", "function exitReasonLabel",
     ROOT / "alpha-desktop/src/components/trading/BacktestPreviewModal.tsx",
     ROOT / "alpha-mobile/app/marketplace-detail.tsx"),
    # SNIPER 청산 사유 문구 — 위 두 표와 **또 다른 표**다(사유를 쓰는 엔진이
    # `wild_sniper.py` 라 `timeout`·`shutdown` 이 있고 예약매매 사유는 없다).
    # 갈라지면 한쪽 고객만 청산 사유를 `shutdown` 같은 내부 이름으로 읽는다 —
    # 2026-09-26 까지 **두 기기 다** 그랬다(거래내역 줄이 원문을 그대로 찍었다).
    ("SNIPER 청산 사유 표", "const EXIT_LABELS",
     ROOT / "alpha-desktop/src/lib/sniperExitReasonLabel.ts",
     ROOT / "alpha-mobile/src/lib/sniperExitReasonLabel.ts"),
    ("SNIPER 청산 사유 표기", "export function sniperExitReasonLabel",
     ROOT / "alpha-desktop/src/lib/sniperExitReasonLabel.ts",
     ROOT / "alpha-mobile/src/lib/sniperExitReasonLabel.ts"),
    # SNIPER 「진행 포지션」 카드의 꼬리표 둘(2026-10-02 · 조각 ᵈʳᵛ-ˢⁿᵖᵖᵒˢᵗᵃᵍ) —
    # 트레일링 발동 표시와 고점 칸 머리말이 **두 기기 다** 영문(`· TRAIL`·`HIGH`)
    # 이었다. 같은 포지션이 청산되면 바로 아래 거래내역은 그것을 「트레일링 스탑」
    # 이라 한글로 적으니, 한 화면 안에서 같은 개념을 두 말로 쓰고 있었다.
    # 갈라지면 같은 포지션을 두 기기로 본 고객이 한쪽에서만 「추적 손절이 걸렸다」를
    # 못 읽는다 — 그건 「내 손절선이 지금 어디인가」를 못 읽는 것이다.
    ("SNIPER 포지션 꼬리표 표", "const POSITION_TAGS",
     ROOT / "alpha-desktop/src/lib/sniperPositionTag.ts",
     ROOT / "alpha-mobile/src/lib/sniperPositionTag.ts"),
    ("SNIPER 트레일링 꼬리표", "export function sniperTrailingTag",
     ROOT / "alpha-desktop/src/lib/sniperPositionTag.ts",
     ROOT / "alpha-mobile/src/lib/sniperPositionTag.ts"),
    ("SNIPER 고점 머리말", "export function sniperHighLabel",
     ROOT / "alpha-desktop/src/lib/sniperPositionTag.ts",
     ROOT / "alpha-mobile/src/lib/sniperPositionTag.ts"),
    # 경과 시간 — 같은 카드 오른쪽 칸 맨 위. 갈라지면 같은 포지션을 두 기기로 본
    # 고객이 「쥔 지 얼마나 됐나」를 두 가지 말로 읽는다(한쪽은 `12m 34s`, 다른 쪽은
    # 「12분 34초」). 모르는 회(`NaN`·음수)를 「0분 0초」로 꾸미지 않는 규칙(§178)도
    # 이 한 벌에 있다(2026-10-02).
    ("SNIPER 포지션 경과 시간", "export function sniperElapsedText",
     ROOT / "alpha-desktop/src/lib/sniperPositionTag.ts",
     ROOT / "alpha-mobile/src/lib/sniperPositionTag.ts"),
    # 미리보기 엔진이 계산할 수 있는 진입 조건 목록 — 백엔드 `_VALID_ENTRY_TYPES` 사본이다.
    # 한쪽만 늘어나면 그쪽 화면은 엔진이 400 을 내는 조건을 그대로 보내거나(요청 실패),
    # 반대로 근사가 일어났는데도 아무 말 없이 결과를 보여 준다(2026-08-27).
    ("미리보기 지원 진입조건", "export const BACKTEST_SIM_ENTRY_TYPES",
     ROOT / "alpha-desktop/src/lib/scheduledEntry.ts",
     ROOT / "alpha-mobile/src/lib/marketplace.ts"),
    # 조건식 미리보기의 청산 가정 — 화면 문구가 이 상수로 숫자를 찍고, 요청도 이 상수로
    # 나간다. 한쪽만 바뀌면 그 화면은 실제로 돌아간 것과 다른 익절·손절을 말한다.
    ("조건식 미리보기 청산 가정", "export const CONDITION_SIM_EXIT",
     ROOT / "alpha-desktop/src/lib/scheduledEntry.ts",
     ROOT / "alpha-mobile/src/lib/marketplace.ts"),
    # 미리보기 근사 사유 — 무엇이 무엇으로 바뀌어 돌아갔는지 밝히는 문구다. 갈라지면
    # 한쪽 고객만 'MACD 전략의 성과' 라고 믿고 복제한다(§178 성공 위장, 2026-08-27).
    ("미리보기 근사 사유", "export function templateSimApproxNotes",
     ROOT / "alpha-desktop/src/lib/scheduledEntry.ts",
     ROOT / "alpha-mobile/src/lib/marketplace.ts"),
    # 미리보기 보유선 게이트 — 마켓 템플릿 미리보기 요청에 보유선을 실을지 정한다.
    # 이 판정이 갈라지면 한쪽 고객만 보유선 -5% 짜리 템플릿의 성과를 손절 -1.5% 로
    # 돌린 숫자로 보거나(다른 전략의 승률·MDD 다), 범위 밖 값을 그대로 보내 미리보기
    # 자체가 안 열린다. 위 근사 사유 문구도 이 판정을 그대로 쓴다(2026-08-27).
    ("미리보기 보유선 게이트", "export function templateSimHoldLinePct",
     ROOT / "alpha-desktop/src/lib/scheduledEntry.ts",
     ROOT / "alpha-mobile/src/lib/marketplace.ts"),
    # 경고 문구의 굵게 표시 자르기 — 위 사유 문구가 `**...**` 로 적은 강조를 화면이
    # 그릴 조각으로 나눈다. 갈라지면 한쪽 고객만 별표 네 개를 그대로 보거나 강조가
    # 통째로 사라진다(2026-08-27).
    # 트레일링 게이트 — 엔진의 `and` 게이트(발동·거리가 모두 0 이 아닐 때만 평가)를
    # 화면 말로 옮긴 판정이다. 갈라지면 한쪽 고객만 켠 줄 아는 트레일링이 한 번도
    # 안 도는 채로 등록하거나, 마켓 상세가 안 도는 트레일링을 팔게 된다(2026-08-27).
    # 전 기간 누적 실현손익 카드 — 창 밖의 과거까지 더한 값을 화면이 **어떻게 읽는지**
    # 정하는 판정이다. 갈라지면 같은 계좌를 PC 와 폰으로 보는 고객이 한쪽에서만
    # 값을 못 받은 자리에 0 원을 보거나(§178), 청산이 없는 계좌에 다른 말을 듣는다.
    # ★비교 범위는 선언 줄부터 첫 빈 줄까지다★ 여기서는 `absent` 갈래(못 받음 판정)가
    # 그 범위에 든다 — 없는 값을 0 으로 말하지 않는 규칙이 두 벌 다 같은지 본다.
    # 코인 가격 소수 자릿수 — 값의 크기로 정한다. 갈라지면 한쪽 고객만
    # PEPE 0.00000393 · SHIB 0.0000075 · BTT 0.000401 을 **`0`** 으로 읽는다.
    # 폰이 실제로 그랬다(2026-08-28, 종목 헤더 현재가·전일대비).
    ("코인 가격 자릿수", "export function coinPriceFractionDigits",
     ROOT / "alpha-desktop/src/lib/coinPriceText.ts",
     ROOT / "alpha-mobile/src/lib/coinPriceText.ts"),
    ("코인 가격 표기", "export function formatCoinPrice",
     ROOT / "alpha-desktop/src/lib/coinPriceText.ts",
     ROOT / "alpha-mobile/src/lib/coinPriceText.ts"),
    # USDT 자릿수 — KRW 표를 그대로 걸면 80,184.65 가 80,185 로 반올림돼 소수가
    # 사라진다. 고객은 그 값으로 지정가를 정한다.
    ("USDT 가격 자릿수", "export function usdtPriceFractionDigits",
     ROOT / "alpha-desktop/src/lib/coinPriceText.ts",
     ROOT / "alpha-mobile/src/lib/coinPriceText.ts"),
    ("통화별 코인 가격 표기", "export function formatCoinPriceIn",
     ROOT / "alpha-desktop/src/lib/coinPriceText.ts",
     ROOT / "alpha-mobile/src/lib/coinPriceText.ts"),
    # 코인 잔량 자릿수·표기 — 값의 크기로 정한다. 갈라지면 한쪽 고객만 PEPE 300만 개를
    # `3000000.000000` 으로 읽거나(자릿수 구분도 없다), BTC 0.00000045 를 `0` 으로 읽는다.
    # 스나이퍼 포지션 수량이 실제로 `qty.toFixed(6)` 이었다(2026-09-06, 조각 ⓐ-2‴ᵖᶜ⁷⁗).
    ("코인 잔량 자릿수", "export function coinQtyFractionDigits",
     ROOT / "alpha-desktop/src/lib/coinPriceText.ts",
     ROOT / "alpha-mobile/src/lib/coinPriceText.ts"),
    ("코인 잔량 표기", "export function formatCoinQty",
     ROOT / "alpha-desktop/src/lib/coinPriceText.ts",
     ROOT / "alpha-mobile/src/lib/coinPriceText.ts"),
    # ★같은 잣대의 ⟪세 번째 사본⟫ — 웹 트레이딩 호가창★ 웹은 별도 저장소라 PC·폰
    # 소스를 import 할 수 없어 사본이 셋이 됐다. 2026-10-15 에 `node` 로 돌려서
    # 재어 보니 ★이미 갈라져 있었다★ — 같은 업비트 BTC 호가 잔량을
    # 웹 `0.0567` · 폰·PC `0.05672`, 웹 `0.0000451` · 폰·PC `0.00004509`,
    # 웹 `1.000` · 폰·PC `1` 로 적었다(1 미만만이 아니라 1 이상도 갈렸다).
    # 고객은 같은 호가창을 웹과 폰으로 번갈아 보며 ⟪어느 쪽이 맞는가⟫ 를 고를 수
    # 없었다. 아래 쌍은 그 잣대를 ★글자로★ 잠근다(답까지 맞대는 것은 웹 쪽
    # `__tests__/orderbookDepth.contract.test.mjs` 의 ⑻ 절이다).
    # ★웹 사본의 `8` 은 일부러 상수 이름이 아니다★ 이 검사가 본문 글자를 견준다.
    ("코인 잔량 자릿수(웹↔폰)", "export function coinQtyFractionDigits",
     ROOT / "alpha-web-trading/src/lib/orderbookDepth.ts",
     ROOT / "alpha-mobile/src/lib/coinPriceText.ts"),
    # ★같은 호가창의 ⟪가격⟫ 칸도 세 번째 사본이 됐다★ 웹은 1 미만 가격을
    # ⟪언제나 `toFixed(6)`⟫ 로 적어 같은 호가를 웹 `0.144000` · 폰·PC `0.144` 로
    # 보여 줬다. 2026-10-15 에 업비트 KRW 295종목 실시세로 세니 ★10종목★ 이 갈렸고,
    # 그 10종목의 ★실제 호가 600칸 중 522칸★ 이 두 가지 글자였다. 호가 줄은 누르면
    # 지정가 칸에 그 가격이 꽂히는 줄이다 — 고객이 ⟪어느 쪽이 맞는가⟫ 를 고를 수
    # 없었다. (답까지 맞대는 것은 웹 쪽 `__tests__/coinPriceText.contract.test.mjs` 다.)
    # ★로케일 인자 `undefined` 도 일부러 사본과 같다★ `"ko-KR"` 로 바꾸면 갈라진다.
    ("코인 가격 자릿수(웹↔폰)", "export function coinPriceFractionDigits",
     ROOT / "alpha-web-trading/src/lib/coinPriceText.ts",
     ROOT / "alpha-mobile/src/lib/coinPriceText.ts"),
    ("코인 가격 표기(웹↔폰)", "export function formatCoinPrice",
     ROOT / "alpha-web-trading/src/lib/coinPriceText.ts",
     ROOT / "alpha-mobile/src/lib/coinPriceText.ts"),
    ("전 기간 누적 판정", "export function lifetimeCardView",
     ROOT / "alpha-desktop/src/lib/lifetimeRealizedCard.ts",
     ROOT / "alpha-mobile/src/lib/lifetimeRealizedCard.ts"),
    # 청산이 한 건도 없을 때의 문구. 두 화면이 다른 말을 하면 고객은 폰과 PC 가
    # 서로 다른 집계를 본다고 읽는다.
    ("전 기간 누적 빈 상태 문구", "export const LIFETIME_EMPTY_NOTE",
     ROOT / "alpha-desktop/src/lib/lifetimeRealizedCard.ts",
     ROOT / "alpha-mobile/src/lib/lifetimeRealizedCard.ts"),
    # 환산 고지 — 실현손익은 외화 청산을 **원으로 환산한** 값이다. 그 사실과 적용
    # 환율을 한쪽만 밝히면, 같은 계좌를 PC 와 폰으로 보는 고객이 한 기기에서는
    # 이 «원» 이 환산값인지도 어느 환율로 곱한 값인지도 못 읽어 증권사 명세와
    # 검산이 안 된다 — 폰이 실제로 그랬다(PC `e42e2fe14` → 폰 2026-09-03).
    # 환율 표기(`fxRateText`)를 따로 두면 자릿수가 갈려(`1392.5` / `1,392.5`)
    # 두 기기가 **다른 환율**을 말한다.
    ("환산 고지 머리말", "export const FX_CONVERTED_NOTE_HEAD",
     ROOT / "alpha-desktop/src/lib/realizedProfitSummary.ts",
     ROOT / "alpha-mobile/src/lib/fxNote.ts"),
    ("적용 환율 표기", "export function fxRateText",
     ROOT / "alpha-desktop/src/lib/realizedProfitSummary.ts",
     ROOT / "alpha-mobile/src/lib/fxNote.ts"),
    # 모의투자 몫 고지(2026-09-17) — 이 합계에는 **연습으로 낸 손익**이 섞여 있다.
    # 한쪽 기기만 그것을 밝히면, 밝히지 않은 쪽이 같은 숫자를 «전부 실계좌 실현손익»
    # 이라고 말하는 셈이라 거짓이 된다(§178). 판정(0건·못 가름은 한 글자도 안 냄)이
    # 갈리면 한 기기에서만 「모의투자 0건」 같은 말이 뜬다.
    ("전 기간 누적 모의투자 고지", "export const LIFETIME_PAPER_NOTE_HEAD",
     ROOT / "alpha-desktop/src/lib/lifetimeRealizedCard.ts",
     ROOT / "alpha-mobile/src/lib/lifetimeRealizedCard.ts"),
    ("전 기간 누적 모의투자 판정", "export function lifetimePaperNote",
     ROOT / "alpha-desktop/src/lib/lifetimeRealizedCard.ts",
     ROOT / "alpha-mobile/src/lib/lifetimeRealizedCard.ts"),
    # 오늘 몲 고지(2026-09-17) — 같은 `GET /api/account/profit` 배열을 PC 와 폰이
    # 각자 접는다. 한쪽만 연습분을 밝히면 밝히지 않은 쪽이 같은 숫자를 «전부 실계좌
    # 실현손익» 이라고 말하는 셌이라 거짓이 된다(§178). 판정(0건·못 가름은 한
    # 글자도 안 냄)이 갈리면 한 기기에서만 「모의투자 0건」 같은 말이 뜼다.
    ("오늘 모의투자 고지", "export const TODAY_PAPER_NOTE_HEAD",
     ROOT / "alpha-desktop/src/lib/realizedProfitSummary.ts",
     ROOT / "alpha-mobile/src/lib/realizedScope.ts"),
    ("오늘 모의투자 판정", "export function todayPaperNote",
     ROOT / "alpha-desktop/src/lib/realizedProfitSummary.ts",
     ROOT / "alpha-mobile/src/lib/realizedScope.ts"),
    # 창 합계 몫 고지(2026-09-18) — 같은 화면의 「최근 N일 실현손익」 도 같은 연습분을
    # 섞어 담는다. 오늘 칸만 갈라 밝히고 창 합계를 안 밝히면 한 화면 안에서 앞뒤가
    # 다르다. 판정(한 날이라도 못 갈랐으면 한 글자도 안 냄)이 갈리면 한 기기만
    # **아는 날만 더한 적은 수**를 «창 전체» 라고 부른다(§178).
    ("창 합계 모의투자 고지", "export const WINDOW_PAPER_NOTE_HEAD",
     ROOT / "alpha-desktop/src/lib/realizedProfitSummary.ts",
     ROOT / "alpha-mobile/src/lib/realizedScope.ts"),
    ("창 합계 모의투자 판정", "export function windowPaperNote",
     ROOT / "alpha-desktop/src/lib/realizedProfitSummary.ts",
     ROOT / "alpha-mobile/src/lib/realizedScope.ts"),
    # 이번달 몫 고지(2026-09-18) — 같은 화면의 「이번달 실현손익」 도 같은 연습분을
    # 섞어 담는다. 위 두 칸만 갈라 밝히고 가운데 칸을 안 밝히면 한 화면 안에서
    # 앞뒤가 다르다. 판정(타일이 사유를 내는 갈래·그 달의 한 날이라도 못 가름은 한
    # 글자도 안 냄)이 갈리면 한 기기만 **아는 날만 더한 적은 수**를 «이번달 전부»
    # 라고 부르거나, 숫자가 없는 칸에 「그중 얼마」 를 단다(§178).
    ("이번달 모의투자 고지", "export const MONTH_PAPER_NOTE_HEAD",
     ROOT / "alpha-desktop/src/lib/realizedProfitSummary.ts",
     ROOT / "alpha-mobile/src/lib/realizedScope.ts"),
    ("이번달 모의투자 판정", "export function monthPaperNote",
     ROOT / "alpha-desktop/src/lib/realizedProfitSummary.ts",
     ROOT / "alpha-mobile/src/lib/realizedScope.ts"),
    ("전 기간 누적 환산 고지", "export const LIFETIME_FX_NOTE",
     ROOT / "alpha-desktop/src/lib/lifetimeRealizedCard.ts",
     ROOT / "alpha-mobile/src/lib/lifetimeRealizedCard.ts"),
    # 환율 시세를 못 구한 시간의 사유 — 백엔드가 상수(1,350원)를 실측치와 같은 모양으로
    # 돌려주므로, 그 값을 「적용 환율」이라 찍으면 고객의 검산이 조용히 어긋난다(§178).
    # 갈라지면 같은 응답의 같은 숫자를 PC 와 폰이 다르게 부른다 — 한쪽만 상수를 시세라
    # 말하거나, 두 기기가 같은 사건에 다른 사유를 낸다(PC `cafa37451` → 폰 2026-09-04).
    ("전 기간 누적 환율 미상 사유", "export const LIFETIME_FX_UNKNOWN_NOTE",
     ROOT / "alpha-desktop/src/lib/lifetimeRealizedCard.ts",
     ROOT / "alpha-mobile/src/lib/lifetimeRealizedCard.ts"),
    # 2026-09-04(㋿¹⁰⁵) — 위 사유의 **리터럴이 하위 모듈로 내려갔다.** 같은 화면의 창
    # 고지(`fxConversionNoteText`)도 같은 사건을 말해야 해서다. 위 짝은 이제 서로를
    # 가리키는 한 줄이라, 문장 자체가 갈라지는 것은 여기서 막는다.
    ("환율 미상 사유(공용)", "export const FX_UNKNOWN_NOTE",
     ROOT / "alpha-desktop/src/lib/realizedProfitSummary.ts",
     ROOT / "alpha-mobile/src/lib/fxNote.ts"),
    # 그 판정(`'fallback'` 만 시세 아님)도 두 벌이다. 갈라지면 한쪽만 상수를 시세라 부른다.
    ("환율 출처 판정", "export function fxIsQuoted",
     ROOT / "alpha-desktop/src/lib/realizedProfitSummary.ts",
     ROOT / "alpha-mobile/src/lib/fxNote.ts"),
    # 2026-10-08(조각 `ᵈʳᵛ-ᵖᶜˢᶜʰᶠˣⁿ`) — 「📅 예약 매매」 성과 상자가 네 번째 자리로
    # 들어왔다. 그 상자의 「실현손익 −300,000원」 은 달러 정산을 백엔드가 원으로
    # 곱한 수이고, 그 환율이 시세가 아닌 해(`fx_source='fallback'`)도 있다. 한쪽만
    # 밝힐 수는 없다 — 같은 계정을 PC 와 폰으로 보는 고객이 한 기기에서만
    # 「이 원은 환산값이고 산정에 쓴 환율은 시세가 아니다」 를 읽지 못한다(§178).
    ("환산 고지 재료 고르기", "export function pickFxNote",
     ROOT / "alpha-desktop/src/lib/realizedProfitSummary.ts",
     ROOT / "alpha-mobile/src/lib/fxNote.ts"),
    # 그 꼬리 한 조각 — 시세면 환율, 아니면 사유. 갈라지면 한쪽이 상수를 환율로 말한다.
    ("환산 고지 꼬리 한 조각", "function fxAppliedText",
     ROOT / "alpha-desktop/src/lib/realizedProfitSummary.ts",
     ROOT / "alpha-mobile/src/lib/fxNote.ts"),
    # 하루치·합계 한 덩어리에 붙는 고지 — 「N일치」 를 지어내지 않는 쪽이다.
    ("요약 타일 환산 고지", "export function fxNoteTextToday",
     ROOT / "alpha-desktop/src/lib/realizedProfitSummary.ts",
     ROOT / "alpha-mobile/src/lib/fxNote.ts"),
    ("트레일링 게이트 판정", "export function trailingGateReason",
     ROOT / "alpha-desktop/src/lib/trailingGate.ts",
     ROOT / "alpha-mobile/src/lib/trailingGate.ts"),
    ("트레일링 등록폼 고지", "export function trailingGateNote",
     ROOT / "alpha-desktop/src/lib/trailingGate.ts",
     ROOT / "alpha-mobile/src/lib/trailingGate.ts"),
    ("트레일링 마켓상세 표기", "export function trailingTemplateSpecValue",
     ROOT / "alpha-desktop/src/lib/trailingGate.ts",
     ROOT / "alpha-mobile/src/lib/trailingGate.ts"),
    # 저장된 전략의 트레일링 고지 — 목록·상세에 띄우는 문단이다. 갈라지면 같은
    # 전략을 PC 와 폰으로 보는 고객이 한쪽에서만 "이 전략은 트레일링이 안 돈다" 를
    # 듣는다. 폰 목록은 실제로 `arm=0` 이면 트레일 표시가 통째로 사라졌다(2026-08-27).
    ("트레일링 저장전략 고지", "export function trailingSavedGateNote",
     ROOT / "alpha-desktop/src/lib/trailingGate.ts",
     ROOT / "alpha-mobile/src/lib/trailingGate.ts"),
    # 그 고지를 **띄울지 말지** 가르는 판정도 두 벌이다(2026-10-03 · 조각 ㈡).
    # 자동보유선을 켠 전략은 엔진이 정규 매도 로직을 통째로 건너뛰므로
    # (`scheduled_strategy_engine.py:4684`) 트레일링 문이 한 번도 불리지 않는다 —
    # 한쪽만 그 잣대를 쓰면 같은 전략이 PC 에서는 침묵, 폰에서는 「발동하는 순간
    # 곧바로 청산됩니다」 가 되어 ★둘 중 하나는 거짓★ 이다.
    ("트레일링 저장전략 판정", "export function trailingSavedGateReason",
     ROOT / "alpha-desktop/src/lib/trailingGate.ts",
     ROOT / "alpha-mobile/src/lib/trailingGate.ts"),
    # 익절·손절 게이트 — 엔진의 `or 999`(값이 0 이면 그 조건을 아예 평가하지 않는다)를
    # 화면 말로 옮긴 판정이다. 갈라지면 한쪽 고객만 "손절이 안 걸린다" 를 듣고,
    # 다른 쪽은 손절 없는 포지션을 아무 말 없이 등록한다(2026-08-27).
    ("익절·손절 게이트 판정", "export function exitGateReasons",
     ROOT / "alpha-desktop/src/lib/exitGate.ts",
     ROOT / "alpha-mobile/src/lib/exitGate.ts"),
    ("익절·손절 정상 여부", "export function exitRunsAsEntered",
     ROOT / "alpha-desktop/src/lib/exitGate.ts",
     ROOT / "alpha-mobile/src/lib/exitGate.ts"),
    ("익절·손절 등록폼 고지", "export function exitGateNotes",
     ROOT / "alpha-desktop/src/lib/exitGate.ts",
     ROOT / "alpha-mobile/src/lib/exitGate.ts"),
    # 미리보기 불일치 고지 — 미리보기(`or 999` 없음)와 실엔진이 같은 입력에 **반대
    # 결과**를 내는 자리를 밝힌다. 갈라지면 한쪽 고객만 미리보기 숫자를 그대로 믿는다.
    ("익절·손절 미리보기 불일치 고지", "export function exitPreviewMismatchNote",
     ROOT / "alpha-desktop/src/lib/exitGate.ts",
     ROOT / "alpha-mobile/src/lib/exitGate.ts"),
    # 저장된 전략의 익절·손절 고지 — 목록이 `SL -0%` 를 '본전에서 끊는다' 처럼
    # 보여주던 자리다. 갈라지면 같은 전략을 PC 와 폰으로 보는 고객이 한쪽에서만
    # "이 전략은 손절이 안 걸린다" 를 듣는다(2026-08-27).
    ("익절·손절 저장전략 판정", "export function exitSavedGateReasons",
     ROOT / "alpha-desktop/src/lib/exitGate.ts",
     ROOT / "alpha-mobile/src/lib/exitGate.ts"),
    ("익절·손절 저장전략 적용 여부", "export function exitSavedGateApplies",
     ROOT / "alpha-desktop/src/lib/exitGate.ts",
     ROOT / "alpha-mobile/src/lib/exitGate.ts"),
    ("익절·손절 저장전략 한 줄", "export function exitSavedGateShort",
     ROOT / "alpha-desktop/src/lib/exitGate.ts",
     ROOT / "alpha-mobile/src/lib/exitGate.ts"),
    ("익절·손절 저장전략 문단", "export function exitSavedGateNote",
     ROOT / "alpha-desktop/src/lib/exitGate.ts",
     ROOT / "alpha-mobile/src/lib/exitGate.ts"),
    ("보유선 대체 판정", "export function exitSavedCutsAtHoldLine",
     ROOT / "alpha-desktop/src/lib/exitGate.ts",
     ROOT / "alpha-mobile/src/lib/exitGate.ts"),
    ("보유선·손절 표기", "export function exitSavedCutText",
     ROOT / "alpha-desktop/src/lib/exitGate.ts",
     ROOT / "alpha-mobile/src/lib/exitGate.ts"),
    # 아래쪽 선의 크기 — 엔진이 `-abs()` 로 평가하므로 찍는 부호도 `abs` 다.
    # 갈라지면 한쪽 고객만 `SL --1.5%` 처럼 어디서 끊는지 못 읽는 줄을 본다(2026-08-27).
    ("아래쪽 선 크기", "export function exitSavedCutPct",
     ROOT / "alpha-desktop/src/lib/exitGate.ts",
     ROOT / "alpha-mobile/src/lib/exitGate.ts"),
    # 목록 매도조건 줄의 위쪽 표기 — 엔진의 익절에는 `abs` 가 **없어** 음수 목표는
    # 진짜로 진입 직후 끊긴다. 한쪽만 `abs` 를 씌우면 그쪽 고객이 거짓 자리를 읽는다.
    ("목표 수익률 표기", "export function exitSavedTpText",
     ROOT / "alpha-desktop/src/lib/exitGate.ts",
     ROOT / "alpha-mobile/src/lib/exitGate.ts"),
    # 목표 수익률의 크기(머리말 없는 표기) — 전략 운용 목록·전략 패널·마켓 상세·공유 모달이
    # `+{take_profit_pct}%` 를 그대로 찍어 음수 목표를 `+-2%` 로 보여주던 자리다(2026-08-27).
    # 아래쪽 선과 달리 `abs` 를 씌우면 안 된다 — 한쪽만 씌우면 그쪽 고객이 거짓 자리를 읽는다.
    ("목표 수익률 크기", "export function exitSavedTpPct",
     ROOT / "alpha-desktop/src/lib/exitGate.ts",
     ROOT / "alpha-mobile/src/lib/exitGate.ts"),
    # 마켓 상세 아래쪽 선 두 행 — 손절선·보유선 중 **엔진이 실제로 끊는 선**을 밝힌다.
    # 갈라지면 한쪽 고객만 안 도는 손절선을 살아 있는 선으로 읽는다(2026-08-27).
    ("마켓 상세 아래쪽 선 두 행", "export function templateCutRows",
     ROOT / "alpha-desktop/src/lib/scheduledEntry.ts",
     ROOT / "alpha-mobile/src/lib/marketplace.ts"),
    ("경고 문구 굵게 표시", "export function splitBoldParts",
     ROOT / "alpha-desktop/src/lib/scheduledEntry.ts",
     ROOT / "alpha-mobile/src/lib/marketplace.ts"),
    # 실현손익 집계 구간 — '최근 N일 실현손익' 아래에 어느 날부터 어느 날까지인지
    # 적는 줄이다. 갈라지면 같은 계좌를 PC 와 폰으로 보는 고객이 **다른 구간**을
    # 읽는다(한쪽만 '중 N일치' 를 빠뜨리면 빠진 날이 있는 창을 연속으로 읽는다).
    ("실현손익 집계구간 판정", "export function realizedCoverageRange",
     ROOT / "alpha-desktop/src/lib/realizedProfitSummary.ts",
     ROOT / "alpha-mobile/src/lib/realizedScope.ts"),
    ("실현손익 구간 일수", "function inclusiveDaySpan",
     ROOT / "alpha-desktop/src/lib/realizedProfitSummary.ts",
     ROOT / "alpha-mobile/src/lib/realizedScope.ts"),
    ("실현손익 집계구간 표기", "export function coverageRangeText",
     ROOT / "alpha-desktop/src/lib/realizedProfitSummary.ts",
     ROOT / "alpha-mobile/src/lib/realizedScope.ts"),
    # 이번달 실현손익 — '그 달 1일부터 얼마 벌었나' 를 두 화면이 같은 규칙으로 접는다.
    # 갈라지면 같은 계좌를 PC 와 폰으로 보는 고객이 **다른 이번달 손익**을 읽는다.
    # 특히 위험한 자리는 창이 그 달 1일을 못 덮었을 때다 — 한쪽만 0 으로 채우면
    # 그 고객은 하루가 빠진 값(31일인 달의 말일)을 '이번달' 로 믿는다(§178, 2026-08-28).
    ("이번달 시작일", "export function monthStartKey",
     ROOT / "alpha-desktop/src/lib/realizedProfitSummary.ts",
     ROOT / "alpha-mobile/src/lib/realizedScope.ts"),
    # 요청할 창 길이 — 한쪽만 30 고정으로 남으면 그 화면은 31일인 달의 말일에 1일을
    # 못 덮어 숫자 대신 사유만 내고, 옆 기기는 숫자를 낸다.
    ("이번달 창 길이", "export function daysToCoverMonth",
     ROOT / "alpha-desktop/src/lib/realizedProfitSummary.ts",
     ROOT / "alpha-mobile/src/lib/realizedScope.ts"),
    ("이번달 실현손익 판정", "export function monthToDateRealized",
     ROOT / "alpha-desktop/src/lib/realizedProfitSummary.ts",
     ROOT / "alpha-mobile/src/lib/realizedScope.ts"),
    # 모의투자 자산곡선 y축 — 통화(원/달러)와 눈금 간격에 맞춘 자릿수를 여기서 정한다.
    # 갈라지면 한쪽 기기만 달러 계좌 $10,500 을 '1만' 으로 찍고 눈금 셋을 같은 글자로
    # 뭉갠다 — PC 가 실제로 그랬고(`1e20906a1`) 폰도 같은 병이었다(2026-09-02).
    ("자산곡선 축 소수자릿수", "function decimalsFor",
     ROOT / "alpha-desktop/src/lib/equityAxisText.ts",
     ROOT / "alpha-mobile/src/lib/equityAxisText.ts"),
    ("자산곡선 축 절사", "function truncText",
     ROOT / "alpha-desktop/src/lib/equityAxisText.ts",
     ROOT / "alpha-mobile/src/lib/equityAxisText.ts"),
    ("자산곡선 축 표기", "export function equityAxisText",
     ROOT / "alpha-desktop/src/lib/equityAxisText.ts",
     ROOT / "alpha-mobile/src/lib/equityAxisText.ts"),
    # 자동보유선(#8) 고지 — 엔진이 그 분기에서 매 폴링 `return` 해 **정규 익절·절반매도·
    # 트레일링을 한 번도 평가하지 않는다**는 사실을 화면 말로 옮긴 자리다
    # (`scheduled_strategy_engine.py:3002~3030`). 갈라지면 같은 전략을 PC 와 폰으로 보는
    # 고객이 한쪽에서만 "저장된 익절로는 안 판다" 를 듣는다 — 둘 다 저장된 `TP/SL` 만
    # 찍던 자리라 실제로 그랬다(폰 `1841cf8be` → PC 2026-09-03).
    ("자동보유선 적용 판정", "export function autoHoldApplies",
     ROOT / "alpha-desktop/src/lib/autoHoldNote.ts",
     ROOT / "alpha-mobile/src/lib/autoHoldNote.ts"),
    # 다음 목표 수익률 — 엔진의 `first + level*step` 과 같은 식·같은 기본값(3/3)이어야
    # 한다. 갈라지면 한쪽 고객이 **다음에 얼마에서 팔리는지**를 틀리게 읽는다.
    ("자동보유선 다음 목표", "export function autoHoldNextTargetPct",
     ROOT / "alpha-desktop/src/lib/autoHoldNote.ts",
     ROOT / "alpha-mobile/src/lib/autoHoldNote.ts"),
    # 되밀림 전량청산선(플로어) — 엔진의 `first + (level-2)*step` 과 같은 식이어야
    # 한다(`scheduled_strategy_engine.py:4811`). 갈라지면 한쪽 고객이 **남은 전량이
    # 어느 수익률에서 청산되는지**를 한 단계 틀리게 읽는다 — 그 한 단계가 본전과
    # 손실 구간을 가른다(first 3·step 5 → level 1 의 플로어는 -2%).
    ("자동보유선 되밀림 청산선", "export function autoHoldFloorPct",
     ROOT / "alpha-desktop/src/lib/autoHoldNote.ts",
     ROOT / "alpha-mobile/src/lib/autoHoldNote.ts"),
    ("자동보유선 청산선 표기", "export function autoHoldFloorLabel",
     ROOT / "alpha-desktop/src/lib/autoHoldNote.ts",
     ROOT / "alpha-mobile/src/lib/autoHoldNote.ts"),
    ("자동보유선 매도조건 표기", "export function autoHoldSpecText",
     ROOT / "alpha-desktop/src/lib/autoHoldNote.ts",
     ROOT / "alpha-mobile/src/lib/autoHoldNote.ts"),
    ("자동보유선 저장전략 고지", "export function autoHoldNote",
     ROOT / "alpha-desktop/src/lib/autoHoldNote.ts",
     ROOT / "alpha-mobile/src/lib/autoHoldNote.ts"),
    # 등록 폼이 적는 «첫 되밀림 전량청산선» — 두 폼(PC `StrategyForm` · 폰
    # `scheduled-new`)이 같은 두 칸으로 같은 선을 말해야 한다. 갈라지면 같은 값을
    # 적은 고객이 한쪽 기기에서만 「손실 구간에서 청산된다」 를 듣는다 — 자동보유선은
    # 목표선·절반매도·트레일링·보유선을 모두 건너뛰고 하드 손절만 병행하므로
    # 그 한마디가 등록 전에 손절선을 볼 유일한 단서다(엔진 `:4811` 의 `first - step`).
    ("자동보유선 등록폼 첫 청산선", "export function autoHoldFirstFloorNote",
     ROOT / "alpha-desktop/src/lib/autoHoldNote.ts",
     ROOT / "alpha-mobile/src/lib/autoHoldNote.ts"),
    # 백테스트 앞 구간/뒤 구간 — 같은 `/api/backtest/simulate` 응답을 PC 와 폰이 각자
    # 갈라 잰다. 갈라지면 같은 전략을 PC 와 폰으로 본 고객이 **다른 승률 비교**를 읽는다.
    # 이 비교는 「과거에만 맞는 규칙」을 의심할 유일한 근거라, 두 기기가 다른 말을 하면
    # 어느 쪽이 맞는지 고객이 고를 수 없다(2026-09-05, 조각 ㋿¹⁹⁶′).
    ("백테스트 앞 구간 비율", "export const HOLDOUT_FRONT_RATIO",
     ROOT / "alpha-desktop/src/lib/backtestHoldout.ts",
     ROOT / "alpha-mobile/src/lib/backtestHoldout.ts"),
    ("백테스트 표본 하한", "export const HOLDOUT_MIN_TRADES",
     ROOT / "alpha-desktop/src/lib/backtestHoldout.ts",
     ROOT / "alpha-mobile/src/lib/backtestHoldout.ts"),
    ("백테스트 승률차 문턱", "export const HOLDOUT_GAP_PP",
     ROOT / "alpha-desktop/src/lib/backtestHoldout.ts",
     ROOT / "alpha-mobile/src/lib/backtestHoldout.ts"),
    # 낙폭차 문턱과 그 한 문장 — 갈라지면 같은 전략을 PC 와 폰으로 본 고객이 한쪽에서만
    # 「뒤 구간에서 낙폭이 더 깊어집니다」 를 듣는다. 낙폭은 ⟪버틸 수 있었는가⟫ 를 재는
    # 하나뿐인 칸이라, 그 한 줄이 한쪽에만 서면 어느 기기가 맞는지 고객이 고를 수 없다.
    ("백테스트 낙폭차 문턱", "export const HOLDOUT_MDD_GAP_PP",
     ROOT / "alpha-desktop/src/lib/backtestHoldout.ts",
     ROOT / "alpha-mobile/src/lib/backtestHoldout.ts"),
    ("백테스트 구간 낙폭 문구", "function mddNote",
     ROOT / "alpha-desktop/src/lib/backtestHoldout.ts",
     ROOT / "alpha-mobile/src/lib/backtestHoldout.ts"),
    # 샤프 부호 문구(2026-10-17) — 갈라지면 같은 전략을 PC 와 폰으로 본 고객이 한쪽에서만
    # 「뒤 구간에서는 위험 대비 수익이 0 을 넘지 못했습니다」 를 듣는다. 승률·누적·낙폭은
    # 이미 두 칸의 뺄셈을 화면이 대신 하는데 샤프만 0곳이었던 자리라, 두 기기가 다른
    # 말을 하면 어느 쪽이 맞는지 고객이 고를 수 없다.
    ("백테스트 구간 샤프 문구", "function sharpeNote",
     ROOT / "alpha-desktop/src/lib/backtestHoldout.ts",
     ROOT / "alpha-mobile/src/lib/backtestHoldout.ts"),
    ("백테스트 구간 집계", "function segment",
     ROOT / "alpha-desktop/src/lib/backtestHoldout.ts",
     ROOT / "alpha-mobile/src/lib/backtestHoldout.ts"),
    ("백테스트 구간 누적 문구", "function returnNote",
     ROOT / "alpha-desktop/src/lib/backtestHoldout.ts",
     ROOT / "alpha-mobile/src/lib/backtestHoldout.ts"),
    ("백테스트 구간 비교 문구", "function compareNote",
     ROOT / "alpha-desktop/src/lib/backtestHoldout.ts",
     ROOT / "alpha-mobile/src/lib/backtestHoldout.ts"),
    ("백테스트 구간 범위 고지", "export const HOLDOUT_SCOPE_NOTE",
     ROOT / "alpha-desktop/src/lib/backtestHoldout.ts",
     ROOT / "alpha-mobile/src/lib/backtestHoldout.ts"),
    # 멎은 모의 계좌의 «마지막으로 잰» 평가금액(2026-09-18) — 같은 계좌를 PC 와 폰으로
    # 보는 고객이 **다른 금액**을 읽지 않게 한 벌로 묶는다. 갈라지면 한쪽이 반쪽 봉
    # (`partial`)을 읽어 줄어든 잔고를 적거나, 원화 규칙인 값을 달러 계좌 칸에 세운다.
    # 뽑히는 범위는 선언 줄부터 첫 빈 줄까지라 **안 읽는 자리(실계좌·자산군)** 가 대상이다.
    ("멎은 모의 평가금액 — 안 읽는 자리", "export function mockPersistedAsset(row",
     ROOT / "alpha-desktop/src/lib/mockPersistedAsset.ts",
     ROOT / "alpha-mobile/src/lib/mockPersistedAsset.ts"),
    # 그 금액 옆의 「지금 값이 아닙니다」 한 줄. 갈라지면 한쪽만 «언제 잰 값인지» 를
    # 말하게 되고, 그 순간 다른 쪽 숫자는 지금 잔고로 읽힌다(§178).
    ("멎은 모의 평가금액 고지", "export function mockPersistedAssetNote",
     ROOT / "alpha-desktop/src/lib/mockPersistedAsset.ts",
     ROOT / "alpha-mobile/src/lib/mockPersistedAsset.ts"),
    ("멎은 모의 평가 시각 표기", "export function mockAssetAsOfText",
     ROOT / "alpha-desktop/src/lib/mockPersistedAsset.ts",
     ROOT / "alpha-mobile/src/lib/mockPersistedAsset.ts"),
    # 전략마켓 상세의 종가매수 행(2026-09-26) — 이 판정이 갈라지면 같은 게시본을 PC 와
    # 폰으로 본 고객이 **다른 진입 규칙**을 읽는다. 종가매수가 켜진 전략에서 엔진은
    # 상세에 적힌 진입 조건·진입 가격을 한 번도 평가하지 않으므로(engine:4176~),
    # 한쪽만 그 사실을 말하면 말하지 않는 쪽 화면이 거짓이 된다(§178). 시각(15:20/20:00)
    # 판정까지 이 한 벌에 있다 — 갈라지면 한 기기만 NXT 20:00 을 15:20 으로 적는다.
    ("전략마켓 종가매수 행 판정", "export function buyAtCloseRowVerdict",
     ROOT / "alpha-desktop/src/lib/marketplaceBuyAtCloseRow.ts",
     ROOT / "alpha-mobile/src/lib/marketplaceBuyAtCloseRow.ts"),
    # 종가매도 행 — 갈라지면 같은 템플릿을 PC 와 폰으로 본 고객이 **다른 청산 시각**을
    # 읽는다. NXT 20:00 과 KRX 15:20 은 4시간 40분 차이라, 한쪽만 시각을 적거나 두
    # 사본이 다른 시각을 적으면 고객은 밤새 들고 가는 전략을 마감 청산 전략으로 산다.
    ("전략마켓 종가매도 행 판정", "export function sellAtCloseRowVerdict",
     ROOT / "alpha-desktop/src/lib/marketplaceSellAtCloseRow.ts",
     ROOT / "alpha-mobile/src/lib/marketplaceSellAtCloseRow.ts"),
    # 청산 주문 행(2026-10-14) — ⟪어떻게 파는가⟫ 다. 지정가 청산은 그 시점 조회가에
    # 걸리므로 **안 채워질 수 있는데**(`scheduled_strategy_engine.py:2582`) 상세 표는
    # 익절·손절 몇 %만 적고 이 값을 한 글자도 말하지 않았다. 갈라지면 같은 템플릿을 PC 와
    # 폰으로 본 고객이 **다른 청산 방식**을 읽는다 — 한쪽은 즉시 체결로, 한쪽은 미체결로.
    ("전략마켓 청산 주문 행 판정", "export function marketExitRowVerdict",
     ROOT / "alpha-desktop/src/lib/marketplaceMarketExitRow.ts",
     ROOT / "alpha-mobile/src/lib/marketplaceMarketExitRow.ts"),
    # 알림함 상한(2026-09-26) — `GET /api/notifications` 는 `items[:limit]` 로 자르고
    # `count` 에 «자른 뒤 건수» 를 담는다. 받은 수가 요청 상한과 같으면 더 있을 수 있는데
    # 서버는 그 사실을 말해 주지 않는다. 단계(100/300/500)나 문구가 갈라지면 같은 계정을
    # PC 와 폰으로 본 고객이 한쪽에서만 「100건이 전부」 로 읽는다 — 알림은 실주문 체결의
    # 기록이라 잘린 것을 전부라고 말하면 체결을 놓친다(§178).
    ("알림함 상한 단계", "export const NOTIFICATION_LIMIT_STEPS",
     ROOT / "alpha-desktop/src/lib/notificationsView.ts",
     ROOT / "alpha-mobile/src/lib/notificationCounts.ts"),
    ("알림함 다음 상한", "export function nextNotificationLimit",
     ROOT / "alpha-desktop/src/lib/notificationsView.ts",
     ROOT / "alpha-mobile/src/lib/notificationCounts.ts"),
    ("알림함 상한 고지", "export function notificationTruncatedNote",
     ROOT / "alpha-desktop/src/lib/notificationsView.ts",
     ROOT / "alpha-mobile/src/lib/notificationCounts.ts"),
    # 타임라인 빈 상태(2026-09-27 · 조각 dvr-tline) — 「내 거래 기록」을 폰과 PC 가 각각
    # 그린다. 「정말 하나도 없다」 를 말하는 두 문장이 갈라지면 같은 계정을 두 기기로
    # 본 고객이 한쪽에서만 「기간을 늘려보세요」·「예약매매를 등록하면 표시됩니다」를
    # 읽는다 — 이미 걸어 둔 고객에게 등록하라고 시키는 말이라, 어느 쪽이 맞는지 고객이
    # 고를 수 없다(§178). 실패 문구도 같은 이유로 묶는다 — 한쪽만 '없다' 고 단정하면
    # 그 기기의 고객은 제 이력이 지워진 줄 안다.
    ("타임라인 빈 상태 문장", "export function timelineEmptyFacts",
     ROOT / "alpha-desktop/src/lib/timelineListState.ts",
     ROOT / "alpha-mobile/src/lib/timelineListState.ts"),
    ("타임라인 조회실패 문구", "const FAILED_TITLE",
     ROOT / "alpha-desktop/src/lib/timelineListState.ts",
     ROOT / "alpha-mobile/src/lib/timelineListState.ts"),
    # 타임라인 검색(2026-09-27 · 조각 dvr-tline2 (3)) — 「종목/이벤트 검색」이 폰에만 있어
    # PC 고객은 90일 안의 한 줄을 [더보기] 로 훑어야 했다. PC 에 그 칸을 세우면서 술어를
    # 한 벌로 묶었다. 갈라지면 같은 계정을 두 기기로 본 고객이 한쪽에서만 제 기록을
    # 못 찾는데 왜 못 찾는지 알 길이 없다 — 「검색 결과 없음」은 두 기기 다 같은 뜻이어야 한다.
    ("타임라인 검색 술어", "export function filterTimelineItems",
     ROOT / "alpha-desktop/src/lib/timelineListState.ts",
     ROOT / "alpha-mobile/src/lib/timelineListState.ts"),
    ("타임라인 검색칸 안내문", "export const TIMELINE_SEARCH_PLACEHOLDER",
     ROOT / "alpha-desktop/src/lib/timelineListState.ts",
     ROOT / "alpha-mobile/src/lib/timelineListState.ts"),
    # 타임라인 자산군 칩(2026-09-27 · 조각 dvr-tline2 (3)ii) — 칩 여섯이 폰에만 있어 코인과
    # 국내주식을 같이 돌리는 고객은 PC 에서 국내주식 체결만 보는 길이 0곳이었다. PC 에 그
    # 칩을 세우면서 표와 서버로 보내는 값을 한 벌로 묶었다. 갈라지면 같은 계정을 두 기기로
    # 본 고객이 한쪽에서만 자산군을 못 좁히거나, 한쪽만 라우트 pattern 에 걸려 422(빈 화면)다.
    # 타임라인 기간 칩(2026-09-28 · 조각 dvr-acldays2) — 이웃 두 탭(매매일지·접속 기록)이
    # `1일` 을 갖는 동안 타임라인만 `[7,30,90]` 이라 「오늘 내 전략이 뭘 했나」를 보는 자리가
    # 두 기기 다 0곳이었다. 칩을 세우면서 목록을 한 벌로 묶었다. 갈라지면 같은 계정을 두
    # 기기로 본 고객이 한쪽에서만 「오늘」을 못 고르거나, 한쪽만 라우트 하한(ge=1)을 넘겨
    # 422(빈 화면)를 받는다 — 어느 쪽이 맞는지 고객이 고를 수 없다.
    ("타임라인 기간 칩 목록", "export const TIMELINE_DAYS_OPTIONS",
     ROOT / "alpha-desktop/src/lib/timelineListState.ts",
     ROOT / "alpha-mobile/src/lib/timelineListState.ts"),
    ("타임라인 자산군 칩 표", "export const TIMELINE_ASSET_FILTERS",
     ROOT / "alpha-desktop/src/lib/timelineListState.ts",
     ROOT / "alpha-mobile/src/lib/timelineListState.ts"),
    ("타임라인 자산군 쿼리값 판정", "export function timelineAssetParam",
     ROOT / "alpha-desktop/src/lib/timelineListState.ts",
     ROOT / "alpha-mobile/src/lib/timelineListState.ts"),
    # 자산군 칩 «무엇을 세울지»(2026-09-30 · 조각 dvr-tlinacpres/dvr-tlinacpres1) — 칩 여섯을
    # 통째로 박아 세우던 것을 두 기기에서 지웠다. 코인만 돌리는 고객에게 🇰🇷·🇺🇸·⚡ 셋~넷은
    # 누를 때마다 반드시 0건이었다. ★이 두 이름이 갈리면 위 표(TIMELINE_ASSET_FILTERS)가
    # 같아도 한쪽 기기의 칩만 사라진다★ — 「모른다(undefined)」와 「한 건도 없다([])」를
    # 가르는 갈래, 고른 칩을 남기는 규칙, 표 밖의 값을 안 세우는 규칙이 다 이 본문에 있다.
    # 그 병(칩이 한쪽에만 있거나 한쪽만 갈라진 것)이 이 파일에 이미 두 번 났다.
    ("타임라인 자산군 세울 칩", "export function timelineAssetFilters",
     ROOT / "alpha-desktop/src/lib/timelineListState.ts",
     ROOT / "alpha-mobile/src/lib/timelineListState.ts"),
    ("타임라인 자산군 칩 줄 표시 판정", "export function timelineAssetChipsVisible",
     ROOT / "alpha-desktop/src/lib/timelineListState.ts",
     ROOT / "alpha-mobile/src/lib/timelineListState.ts"),
    # 타임라인 [구분] 좁히기(2026-09-30 · 조각 dvr-tlinevpres/dvr-tlinevpres1) — 라우트가
    # event_types 를 처음부터 받는데 그 칸을 보내는 화면이 두 기기에 0곳이었다. PC 를 먼저
    # 세우고(6494bd44e) 폰을 이 조각에서 세웠다. ★그리는 꼴은 일부러 다르다★ PC 는 셀렉트고
    # 폰은 칩이다(두 바의 접히는 성질이 달라 실측이 갈렸다 — 두 파일 머리주석에 표로 적었다).
    # 그래서 **본문 다섯만** 맞대 본다: 이름표·표·세울 갈래·그릴지·보낼 값. 갈라지면 같은
    # 계정을 두 기기로 본 고객이 한쪽에서만 어떤 구분을 못 고르거나(표가 갈린 회), 「모른다
    # (undefined)」를 「한 건도 없다([])」로 읽어 칩이 하나로 줄어든다(§178). 그 병이 이
    # 파일에 이미 세 번 났다(수량·매수정지·자산군).
    ("타임라인 구분 이름표", "export function timelineEventLabel",
     ROOT / "alpha-desktop/src/lib/timelineListState.ts",
     ROOT / "alpha-mobile/src/lib/timelineListState.ts"),
    ("타임라인 구분 표", "export const TIMELINE_EVENT_FILTERS",
     ROOT / "alpha-desktop/src/lib/timelineListState.ts",
     ROOT / "alpha-mobile/src/lib/timelineListState.ts"),
    ("타임라인 구분 세울 갈래", "export function timelineEventFilters",
     ROOT / "alpha-desktop/src/lib/timelineListState.ts",
     ROOT / "alpha-mobile/src/lib/timelineListState.ts"),
    ("타임라인 구분 칸 표시 판정", "export function timelineEventSelectVisible",
     ROOT / "alpha-desktop/src/lib/timelineListState.ts",
     ROOT / "alpha-mobile/src/lib/timelineListState.ts"),
    ("타임라인 구분 쿼리값 판정", "export function timelineEventParam",
     ROOT / "alpha-desktop/src/lib/timelineListState.ts",
     ROOT / "alpha-mobile/src/lib/timelineListState.ts"),
    # 타임라인 상세 모달(2026-09-27 · 조각 dvr-tline2 (3)iii) — 줄을 눌러 여는 상세가 폰에만
    # 있어 PC 고객은 서버 원본(raw)을 읽을 자리가 0곳이었다. 고객센터가 「그때 무슨 값이
    # 왔습니까」를 물으면 PC 고객은 답할 수 없었다. PC 에 그 모달을 세우면서 줄 표를 한 벌로
    # 묶었다. 갈라지면 같은 이벤트를 두 기기로 열어 본 고객이 한쪽에서만 어떤 칸을 못 읽는다.
    ("타임라인 상세 모달 줄 표", "export function timelineDetailRows",
     ROOT / "alpha-desktop/src/lib/timelineListState.ts",
     ROOT / "alpha-mobile/src/lib/timelineListState.ts"),
    ("타임라인 상세 모달 원본칸 이름", "export const TIMELINE_DETAIL_RAW_LABEL",
     ROOT / "alpha-desktop/src/lib/timelineListState.ts",
     ROOT / "alpha-mobile/src/lib/timelineListState.ts"),
    ("타임라인 상세 모달이 읽는 칸", "export interface TimelineDetailSource",
     ROOT / "alpha-desktop/src/lib/timelineListState.ts",
     ROOT / "alpha-mobile/src/lib/timelineListState.ts"),
    # 타임라인 줄 갈래(2026-09-28 · 조각 ᵈʳᵛ-ʳᶜʸᶜ¹ ⓞ³) — 「무슨 일이 난 줄인가」를 색·아이콘
    # 으로 가르는 표가 PC(`TYPE_CLS`)와 폰(화면 안 `EVENT_COLOR`) 두 곳에 따로 있었다.
    # 그래서 백엔드가 새 유형 둘(`STRATEGY_BUY_HALT`·`STRATEGY_BUY_RESUME`)을 내보내자
    # 두 기기가 같이 기본 회색으로 떨어졌다 — 아무도 못 알아챈 채다. 갈라지면 같은
    # 이벤트를 두 기기로 본 고객이 한쪽에서만 「멈춘 줄」을 색으로 못 찾는다.
    ("타임라인 줄 갈래 이름", "export type TimelineTone",
     ROOT / "alpha-desktop/src/lib/timelineListState.ts",
     ROOT / "alpha-mobile/src/lib/timelineListState.ts"),
    ("타임라인 줄 갈래 판정", "export function timelineTypeTone",
     ROOT / "alpha-desktop/src/lib/timelineListState.ts",
     ROOT / "alpha-mobile/src/lib/timelineListState.ts"),
    # 차단된 줄 판정(2026-10-02 · 조각 dvr-blkdbuy1 (5)) — 주문이 0건 나간 줄을 「체결」
    # 색으로 세우지 않으려고 두 기기가 `raw.result` 접두를 본다. 서버 `is_blocked_result`
    # 와 같은 규칙이고, 갈라지면 같은 차단을 한 기기에서는 매수 색(= 「샀다」)으로 읽는다.
    ("타임라인 차단 줄 판정", "export function timelineBlockedRow",
     ROOT / "alpha-desktop/src/lib/timelineListState.ts",
     ROOT / "alpha-mobile/src/lib/timelineListState.ts"),
    # 진행중 묶음 판정 — 물타기 차수·반복매매 줄이 «어느 전략에 서는가» 를 가르는 문.
    # 갈라지면 같은 전략을 두 기기로 본 고객이 「내 돈이 몇 차까지 들어갔나」를 다른
    # 말로 읽는다 — 실제로 그랬다(2026-09-28 · PC 는 끝난 전략에도 「2/3」, 폰은
    # 일시정지한 전략에 0픽셀 · 조각 ᵈʳᵛ-ʳᶜʸᶜ¹ ⓘ).
    ("진행중 묶음 판정", "export function scheduledGroup",
     ROOT / "alpha-desktop/src/lib/strategyRunPausedSummary.ts",
     ROOT / "alpha-mobile/src/lib/scheduledPausedView.ts"),
    # 그 판정이 세는 상태 목록 — 함수 본문이 이 상수를 부르므로 목록이 갈라지면
    # 함수가 같아도 답이 갈린다(백엔드 `ACTIVE_STATUSES` + 되돌릴 수 있는 `paused`).
    ("진행중 상태 목록", "const ACTIVE_STATUSES",
     ROOT / "alpha-desktop/src/lib/strategyRunPausedSummary.ts",
     ROOT / "alpha-mobile/src/lib/scheduledPausedView.ts"),
    # 조건식 규칙 목록의 **이음말·머리말** — 갈라지면 같은 조건식을 두 기기로 본 고객이
    # 「규칙을 전부 만족해야 하나」를 두 가지 말로 읽는다(2026-10-02 · 조각 ᵈʳᵛ-ᶜⁿᵈᵃⁿᵈʲⁿ).
    ("조건식 규칙 이음말", "const RULE_JOIN",
     ROOT / "alpha-desktop/src/lib/conditionRuleJoin.ts",
     ROOT / "alpha-mobile/src/lib/conditionRuleJoin.ts"),
    # ★한 줄 요약의 이음말이 칩과 같은 낱말을 쓰는지★ 이 함수가 제 낱말을 들지 않고
    # RULE_JOIN.join 을 끼워야 한다 — 두 기기가 갈라지면 같은 조건식을 두 기기로 본
    # 고객이 「규칙을 전부 만족해야 하나」를 두 가지 말로 읽는다.
    ("조건식 한 줄 요약 이음말", "export function conditionRuleSummaryJoin",
     ROOT / "alpha-desktop/src/lib/conditionRuleJoin.ts",
     ROOT / "alpha-mobile/src/lib/conditionRuleJoin.ts"),
    # ★주문 한도에 막히는 사유 두 낱말★ 엔진이 점검 한 줄에 적는 그 글자
    # (`scheduled_strategy_engine._limit_blocks_buy` → `BLOCKED_LIMIT`)를 PC·폰 등록
    # 화면이 ⟪등록 전에⟫ 미리 말하는 자리다. 함수 본문은 두 기기가 입력 꼴이 달라
    # (PC 는 회차 금액 배열 · 폰은 폼 칸 다섯) 글자로 견줄 수 없지만, ★사유 낱말은
    # 한 글자도 갈리면 안 된다★ — 갈라지면 고객이 ⓐ 등록 전 경고와 ⓑ 막힌 뒤 카드의
    # 점검 한 줄을 ⟪다른 사건⟫ 으로 읽고, 상담도 두 갈래로 갈린다. 2026-10-09 까지
    # 이 짝은 검사에 0건이었다(조각 `ᵈˡʸˡⁱᵐᶜᵘᵐ` ㊁′ 가 폰에 둘째 줄을 세우며 넣었다).
    ("종목당 주문 한도 차단 사유", "export const ORDER_LIMIT_BLOCK_REASON",
     ROOT / "alpha-desktop/src/lib/strategyOrderLimitNote.ts",
     ROOT / "alpha-mobile/src/lib/strategyOrderLimitNote.ts"),
    ("일일 매수 한도 차단 사유", "export const DAILY_ORDER_LIMIT_BLOCK_REASON",
     ROOT / "alpha-desktop/src/lib/strategyOrderLimitNote.ts",
     ROOT / "alpha-mobile/src/lib/strategyOrderLimitNote.ts"),
    # ★진입 체결 — ⟪샀는가⟫ 를 가르는 판정 넷★ 글자는 두 기기가 **원래부터** 다르다
    # (PC 「✓ 체결」·「접수됨」 · 폰은 줄이 좁아 「체결」·「접수」) — 그래서 글자는 안 견주고
    # ★어느 회를 가르는가★ 만 묶는다. 갈라지면 같은 전략을 두 기기로 본 고객이 한쪽에서만
    # ⟪보유 중⟫ 으로 읽는다 — PC 가 2026-10-09(`31f9da226`)까지, 폰이 그 뒤까지 그랬다
    # (조각 `ᵈʳᵛ-ᶠⁱˡˡˢʳᶜ`·`ᵈʳᵛ-ᶠⁱˡˡˢʳᶜᵖʰⁿ`). ★「안 샀구나」 로 읽고 증권사 앱에서 손으로
    # 한 번 더 사면 실자금 이중매수다★ — 이 저장소가 가장 무겁게 보는 사고다.
    ("진입 접수만 됨 판정", "export function entryFillPending",
     ROOT / "alpha-desktop/src/lib/entryFillPending.ts",
     ROOT / "alpha-mobile/src/lib/entryFillPending.ts"),
    ("진입 ⟪산 것은 아는⟫ 출처", "export const ENTRY_FILL_QTY_CONFIRMED_SOURCES",
     ROOT / "alpha-desktop/src/lib/entryFillPending.ts",
     ROOT / "alpha-mobile/src/lib/entryFillPending.ts"),
    ("진입 가격만 미확정 판정", "export function entryFillPriceOnlyPending",
     ROOT / "alpha-desktop/src/lib/entryFillPending.ts",
     ROOT / "alpha-mobile/src/lib/entryFillPending.ts"),
    ("진입 수량 미확정 판정", "export function entryFillQtyPending",
     ROOT / "alpha-desktop/src/lib/entryFillPending.ts",
     ROOT / "alpha-mobile/src/lib/entryFillPending.ts"),
    # ★그 날만 다른 시간표 — ⟪몇 시까지 주문이 접수되나⟫ 를 두 기기가 같은 말로★
    # 거래소는 수능일에 정규장을 한 시간 순연한다(KRX 10:00~16:30 · NXT·SOR
    # 10:00~20:00 · `alpha-backend/app/core/venues.py` `hours_on`). 그 날 평소 표
    # (「평일 08:00~20:00 접수」)만 읽은 고객은 ⑴ 08:00 에 접수될 것으로 기다리고
    # ⑵ KRX 전략이라면 15:30 에 끝난 줄 알고 ★실제로 열려 있는 한 시간★ 을 안 쓴다
    # (조각 `ᵈʳᵛ-ʰʳˢᵗᵈʸ`). 폰에는 「🏛 거래소 정보」 화면이 있어 판정이 `venuesState`
    # 에 살고 PC 에는 그 화면이 0곳이라 `venueHoursToday` 에 사본을 뒀다 — 갈라지면
    # ★같은 전략의 접수 시간을 폰과 PC 가 다르게 적는다★.
    # ★한 함수가 빈 줄로 셋으로 갈려 있어 ⟪쌍도 셋⟫ 이다★ `snippet()` 은 선언 줄부터
    # **첫 빈 줄 앞까지**만 읽는다 — 그래서 아래 둘이 없으면 ⟪정작 고객이 읽는 문장⟫ 이
    # 맞댐 밖에 남는다(2026-10-09 에 일부러 한 낱말을 바꿔 보고 ★안 걸리는 것★ 을 봤다).
    ("그 날 시간표 판정·문장", "export function venueHoursTodayView",
     ROOT / "alpha-desktop/src/lib/venueHoursToday.ts",
     ROOT / "alpha-mobile/src/lib/venuesState.ts"),
    ("그 날 시간표 ⟪반쪽이면 안 바꾼다⟫", "if (!open || !close || !reason) {",
     ROOT / "alpha-desktop/src/lib/venueHoursToday.ts",
     ROOT / "alpha-mobile/src/lib/venuesState.ts"),
    ("그 날 시간표 한 줄의 글자", "const usual = normalOpen && normalClose",
     ROOT / "alpha-desktop/src/lib/venueHoursToday.ts",
     ROOT / "alpha-mobile/src/lib/venuesState.ts"),
    ("예약매매 그 날 시간표 한 줄", "export function scheduledVenueTodayNote",
     ROOT / "alpha-desktop/src/lib/scheduledVenue.ts",
     ROOT / "alpha-mobile/src/lib/scheduledVenue.ts"),
    # ★호가창 깊이 막대의 잣대 — ⟪무엇에 비례하는가⟫ 를 세 기기가 같게★
    # 0 으로 나누기를 막으려고 넣은 `Math.max(1, ...잔량)` 의 그 `1` 이, 한 칸이
    # 1 코인을 한참 밑도는 BTC·ETH 에서는 ★기준 자체★ 가 되어 모든 줄이 눈에
    # 0픽셀이었다 — 웹(`40189cff3`)·PC 두 자리(`09edb79a1`)·폰이 차례로 닫혔다.
    # 잣대가 갈라지면 ★같은 호가를 두 기기가 다른 깊이로 그린다★ — 고객은 그 그림을
    # 보고 어느 호가에 얼마가 쌓였는지를 판단해 지정가를 고른다. 최소 폭(⒝)이
    # 한쪽에만 있으면 ⟪아주 작지만 쌓인 칸⟫ 이 한 기기에서만 사라진다.
    # ★줄 모양이 달라 어댑터 한 줄은 폰에만 있다★ PC 는 `{ price, volume }` ·
    # 폰은 `{ price, qty }` 다. 아래 네 쌍은 ⟪셈⟫ 이라 글자가 같아야 하고,
    # `depthRowsFromQty` 는 이름만 옮기는 폰 전용이라 맞댐 밖이다(셈 0줄).
    ("호가 깊이 최소 폭", "export const DEPTH_MIN_PCT",
     ROOT / "alpha-desktop/src/lib/orderbookDepthScale.ts",
     ROOT / "alpha-mobile/src/lib/orderbookDepthScale.ts"),
    ("호가 깊이 ⟪읽을 수 있는 잔량⟫ 판정", "function asVolume",
     ROOT / "alpha-desktop/src/lib/orderbookDepthScale.ts",
     ROOT / "alpha-mobile/src/lib/orderbookDepthScale.ts"),
    ("호가 깊이 기준", "export function orderbookDepthMax",
     ROOT / "alpha-desktop/src/lib/orderbookDepthScale.ts",
     ROOT / "alpha-mobile/src/lib/orderbookDepthScale.ts"),
    ("호가 깊이 막대 폭", "export function orderbookDepthPct",
     ROOT / "alpha-desktop/src/lib/orderbookDepthScale.ts",
     ROOT / "alpha-mobile/src/lib/orderbookDepthScale.ts"),
    # ★WILD_SNIPER [정지] 의 결말 — ⟪봇은 멈췄다⟫ 를 두 기기가 같게★
    # `POST /api/sniper/{id}/stop` 은 ⟪봇은 멈췄고 청산만 못 했다⟫ 를 **502** 로
    # 낸다. 그 수가 갈라지면 한 기기만 그것을 「정지 실패」로 적고, 고객은 청산되지
    # 않고 거래소에 남은 ★실제 포지션★ 을 손도 안 댄 채 「다시 눌러야 하는 줄」로
    # 읽는다(PC 가 2026-10-16 까지, 폰이 그 뒤로도 그랬다 · `ᵈʳᵛ-ˢⁿᵖʳˢᵗᵖ`).
    # ★아래 두 문장은 ⟪실돈이 거래소에 남았다⟫ 와 ⟪봇은 이미 멈춰 있었다⟫ 다★
    # 갈라지면 같은 계정을 PC 와 폰으로 보는 고객이 같은 [정지] 의 결말을 두 가지
    # 말로 읽는다. ★⟪엮는 법⟫ 은 맞댐 밖이다★ PC 는 토스트 한 줄이고 폰은
    # `Alert`(제목+본문)이라 `sniperStop*View` 의 몸은 일부러 다르다.
    ("WILD_SNIPER 정지 ⟪청산만 실패⟫ 상태코드", "export const SNIPER_STOP_LIQUIDATE_FAIL_STATUS",
     ROOT / "alpha-desktop/src/lib/sniperStopResult.ts",
     ROOT / "alpha-mobile/src/lib/sniperStopResult.ts"),
    ("WILD_SNIPER 정지 뒤 거래소에 남은 포지션 문구", "function openPositionsText",
     ROOT / "alpha-desktop/src/lib/sniperStopResult.ts",
     ROOT / "alpha-mobile/src/lib/sniperStopResult.ts"),
    ("WILD_SNIPER 이미 멈춰 있던 봇 문구", "function alreadyStoppedText",
     ROOT / "alpha-desktop/src/lib/sniperStopResult.ts",
     ROOT / "alpha-mobile/src/lib/sniperStopResult.ts"),
    # ★AI 포착종목 「신호 NN」 — BACKLOG 「뉴스 감성의 '확신도'…」 항목 ㊡″★ 두 기기가
    # 같은 서버 `score`(지표 가중합, 0~1)를 두 번 다르게 읽어 걸렸다(85%·신뢰도 →
    # 「신호」로 두 번 고쳤다). 폰은 이 셈을 `app/ai-picks.tsx` 안에 인라인으로만
    # 갖고 있어 이 대조에 못 들어와 있었다 — 그 자리를 `src/lib`로 뗐다. 갈라지면
    # 같은 후보를 두 기기에서 본 고객이 「확신도」·「%」·다른 임계값 중 하나로
    # 다시 읽는다.
    ("AI 포착종목 신호 라벨 접두어", "export const AI_PICK_SIGNAL_PREFIX",
     ROOT / "alpha-desktop/src/lib/aiPickSignalLabel.ts",
     ROOT / "alpha-mobile/src/lib/aiPickSignalLabel.ts"),
    ("AI 포착종목 신호 라벨 판정", "export function aiPickSignalLabel",
     ROOT / "alpha-desktop/src/lib/aiPickSignalLabel.ts",
     ROOT / "alpha-mobile/src/lib/aiPickSignalLabel.ts"),
    # AI 종합분석 모달 필드 이름표 — 백엔드(`stock_analysis_ai.py`)가 내리는 영문 키를
    # 고객이 읽는 한글로 바꾸는 사전. 두 파일 머리말이 "글자까지 같다"고 스스로 적어
    # 두었는데(RN 이 PC 소스를 import 못 해 두 벌로 베꼈다) 그 약속을 지키는 검사가
    # 없었다 — 갈라지면 같은 「AI 종합분석」 섹션을 한쪽은 한글, 한쪽은 `vol_ratio`
    # 같은 내부 키 그대로 보여 준다(2026-10-25 발견).
    ("AI 종합분석 필드 이름표", "const FIELD_LABELS",
     ROOT / "alpha-desktop/src/lib/aiAnalysisLabels.ts",
     ROOT / "alpha-mobile/src/lib/aiAnalysisLabels.ts"),
    ("AI 종합분석 필드 이름표 판정", "export function analysisFieldLabel",
     ROOT / "alpha-desktop/src/lib/aiAnalysisLabels.ts",
     ROOT / "alpha-mobile/src/lib/aiAnalysisLabels.ts"),
    ("AI 종합분석 뼈대 필드 판정", "export function isSectionMetaField",
     ROOT / "alpha-desktop/src/lib/aiAnalysisLabels.ts",
     ROOT / "alpha-mobile/src/lib/aiAnalysisLabels.ts"),
    ("AI 종합분석 섹션 그리기 판정", "export function sectionView",
     ROOT / "alpha-desktop/src/lib/aiAnalysisLabels.ts",
     ROOT / "alpha-mobile/src/lib/aiAnalysisLabels.ts"),
    # 물타기 다음 차수 트리거 — 모바일 머리말이 스스로 "PC 한 벌의 사본이다 — 식·판정·
    # 문장을 두 벌로 짓지 않았다 … 본문은 한 글자도 안 바꿨다"고 적는데(`import` 경로만
    # 다르다) 대조가 0곳이었다(2026-10-26 발견). 갈라지면 「다음 N차 물타기는 얼마 이하면
    # 매수된다」는 안내가 두 기기에서 다른 가격·다른 식을 말한다 — 엔진의 문(gate)과
    # 어긋나면 고객이 들어올 줄 알았던 물타기를 기다리다 전략을 껐다 켰다 한다.
    ("물타기 트리거 기본 칸 이름", "export const DCA_NEXT_TRIGGER_DEFAULT_AVG_LABEL",
     ROOT / "alpha-desktop/src/lib/dcaNextTriggerNote.ts",
     ROOT / "alpha-mobile/src/lib/dcaNextTriggerNote.ts"),
    ("물타기 트리거 평가 상태", "const DCA_GATE_STATUS",
     ROOT / "alpha-desktop/src/lib/dcaNextTriggerNote.ts",
     ROOT / "alpha-mobile/src/lib/dcaNextTriggerNote.ts"),
    ("물타기 트리거 양수 가드", "function positive",
     ROOT / "alpha-desktop/src/lib/dcaNextTriggerNote.ts",
     ROOT / "alpha-mobile/src/lib/dcaNextTriggerNote.ts"),
    ("물타기 트리거 회차 가드", "function tierCount",
     ROOT / "alpha-desktop/src/lib/dcaNextTriggerNote.ts",
     ROOT / "alpha-mobile/src/lib/dcaNextTriggerNote.ts"),
    ("물타기 다음 차수 트리거 가격식", "export function dcaNextTriggerPrice",
     ROOT / "alpha-desktop/src/lib/dcaNextTriggerNote.ts",
     ROOT / "alpha-mobile/src/lib/dcaNextTriggerNote.ts"),
    ("물타기 트리거 표시 여부", "export function dcaNextTriggerApplies",
     ROOT / "alpha-desktop/src/lib/dcaNextTriggerNote.ts",
     ROOT / "alpha-mobile/src/lib/dcaNextTriggerNote.ts"),
    ("물타기 다음 차수 트리거 문단", "export function dcaNextTriggerNote",
     ROOT / "alpha-desktop/src/lib/dcaNextTriggerNote.ts",
     ROOT / "alpha-mobile/src/lib/dcaNextTriggerNote.ts"),
    # 절반매도 ⟪이미 나갔다⟫ 판정 — 데스크톱 `halfSoldNote.ts`·모바일 동명 파일이
    # 같은 `halfSoldEntryQtyNote`(진입수량이 줄어 있는 까닭을 말하는 문단)와 상태
    # 집합 둘을 공유하는데(모바일 머리말: "PC 한 벌의 사본이다 — 글자를 두 벌로
    # 짓지 않았다"), 대조가 0곳이었다(2026-10-26 발견). 갈라지면 절반매도가 나간
    # 전략을 PC·폰으로 보는 고객이 "체결 수가 줄어 있는 까닭"을 다른 조건에서
    # 다른 말로 읽는다 — 한쪽은 "덜 사진 것이 아닙니다"를 말하고 한쪽은 입을
    # 다문다.
    ("절반매도 보유중 상태 집합", "const LIVE_HOLD_STATUS",
     ROOT / "alpha-desktop/src/lib/halfSoldNote.ts",
     ROOT / "alpha-mobile/src/lib/halfSoldNote.ts"),
    ("절반매도 진입수량 줄어든 안내", "export function halfSoldEntryQtyNote",
     ROOT / "alpha-desktop/src/lib/halfSoldNote.ts",
     ROOT / "alpha-mobile/src/lib/halfSoldNote.ts"),
    ("절반매도 아직 안 나간 상태 집합", "const PRE_HALF_SELL_STATUS",
     ROOT / "alpha-desktop/src/lib/halfSoldNote.ts",
     ROOT / "alpha-mobile/src/lib/halfSoldNote.ts"),
    # 예약매매 진입값 오류 문구(2026-10-27 · Q-150) — 폰은 빈칸 갈래가 조건과
    # 무관하게 "값 입력" 한 마디뿐이라 PC 처럼 "RSI 임계값 입력 (0~100)"/
    # "장기 MA 기간 입력 (5~120)"/"진입 가격 입력" 중 무엇을 적어야 하는지
    # 칸 옆에서 못 짚어 줬다(PC 에는 이미 있었다 — 폰에만 없던 조각). 갈라지면
    # 같은 칸을 PC 에서 본 고객만 무엇을 넣어야 하는지 알고 폰은 모른다. 범위
    # 문구(RSI 100 초과·장기 MA 5~120 밖) 쪽은 거꾸로 PC 가 백엔드
    # `_entry_value_guard` 의 400 문장과 단어·마침표가 갈라져 있었다(실측 확인
    # — "장기 MA 기간" vs 백엔드 "장기 이동평균 기간", 마침표 누락 2곳).
    ("예약매매 진입값 빈칸 힌트", "export function scheduledEntryValueEmptyHint",
     ROOT / "alpha-desktop/src/lib/scheduledEntry.ts",
     ROOT / "alpha-mobile/src/lib/scheduledEntryValue.ts"),
    ("예약매매 진입값 범위 문구", "export function scheduledEntryValueRangeError",
     ROOT / "alpha-desktop/src/lib/scheduledEntry.ts",
     ROOT / "alpha-mobile/src/lib/scheduledEntryValue.ts"),
]


def snippet(path: pathlib.Path, decl: str) -> str | None:
    """선언 줄부터 첫 빈 줄 앞까지. 세미콜론·공백은 정규화한다.

    ★줄끝 주석 ⟪앞⟫ 의 세미콜론도 떼어 낸다★ 폰은 세미콜론을 쓰고 PC 는 안 쓰는데
    (두 저장소의 린트 설정이 다르다), `rstrip(";")` 은 줄이 `; // …` 로 끝나면
    아무것도 못 떼어 ★글자가 같은 사본을 ⟪갈라졌다⟫ 고 적는다★ (2026-10-09 ·
    `scheduledVenueTodayNote` 쌍에서 걸렸다). 세미콜론은 ⟪문법⟫ 이지 ⟪말⟫ 이 아니다.
    """
    lines = path.read_text(encoding="utf-8").replace("\r\n", "\n").split("\n")
    for i, line in enumerate(lines):
        if line.strip().startswith(decl):
            out = []
            for line2 in lines[i:]:
                if not line2.strip():
                    break
                out.append(re.sub(r";\s*//", " //", line2.strip()).rstrip(";"))
            return re.sub(r"\s+", " ", " ".join(out))
    return None


_LABEL_ENTRY_RE = re.compile(r"^(\w+):\s*['\"](.*)['\"],?$")


def extract_label_table(path: pathlib.Path, decl: str) -> dict[str, str] | None:
    """`decl` 로 시작하는 객체 리터럴의 '키: 값' 을 사전으로 뽑는다.

    ★따옴표·변수 이름은 안 본다★ 저장소마다 린트 설정이 달라(PC·폰은 홑따옴표,
    웹은 겹따옴표 · 표 이름도 `EXIT_LABELS`/`STRATEGY_EXIT_REASON_LABELS` 로 다르다)
    `snippet()` 처럼 글자 그대로 비교하면 ★뜻이 같은 표를 다르다고 우긴다★ —
    그래서 이 함수는 (사유 → 한글) 짝만 뽑는다. 선언을 못 찾거나 닫는 줄(`}`/`};`)
    앞에서 끝나면 `None`.
    """
    lines = path.read_text(encoding="utf-8").replace("\r\n", "\n").split("\n")
    table: dict[str, str] = {}
    in_block = False
    for line in lines:
        s = line.strip()
        if not in_block:
            if s.startswith(decl):
                in_block = True
            continue
        if s in ("}", "};"):
            return table
        m = _LABEL_ENTRY_RE.match(s)
        if m:
            table[m.group(1)] = m.group(2)
    return None


# ── 언어가 다른 한 쌍 — 수 하나만 맞춰 본다 ──────────────────────────────────
# 위 PAIRS 는 **같은 언어(TS)** 사본의 본문을 글자로 견준다. 아래 하나는 파이썬과
# TS 라 본문을 견줄 수 없다 — **값 하나**만 본다.
#
# ★왜 이 수가 두 벌인가★ 백테스트 「앞 구간 / 뒤 구간」 에서 승률·평균·누적은
#   프론트가 거래 목록으로 가르고(두 TS 사본), MDD·샤프는 **봉 단위 자산곡선**이
#   있어야 나와 백엔드가 가른다(`engine.holdout_curve_stats`). 곡선은 응답에 안 실리고
#   실으면 MDD·샤프 셈이 두 벌이 되므로, ★알고리즘을 한 벌로 두는 대가로 상수 하나가
#   두 벌★ 이 됐다. 갈라지면 같은 상자 안에서 **승률은 A 에서 자른 값, 낙폭은 B 에서
#   자른 값**이 나란히 서고 고객은 그것을 한 구간의 성적으로 읽는다.
#   (런타임에도 `withCurveStats` 가 `split_date` 를 맞춰 보고 다르면 입을 다문다 —
#    이 검사는 그 침묵이 **조용한 기능 상실**로 굳는 것을 막는다.)
RATIO_TRIPLE = (
    "백테스트 앞 구간 비율(파이썬↔TS)",
    [
        (ROOT / "alpha-backend/app/services/backtest/engine.py",
         r"^HOLDOUT_FRONT_RATIO\s*=\s*([0-9.]+)"),
        (ROOT / "alpha-desktop/src/lib/backtestHoldout.ts",
         r"^export const HOLDOUT_FRONT_RATIO\s*=\s*([0-9.]+)"),
        (ROOT / "alpha-mobile/src/lib/backtestHoldout.ts",
         r"^export const HOLDOUT_FRONT_RATIO\s*=\s*([0-9.]+)"),
    ],
)


def check_ratio_triple() -> int:
    label, entries = RATIO_TRIPLE
    seen: list[tuple[pathlib.Path, float]] = []
    for path, pattern in entries:
        if not path.exists():
            print(f"❌ {label}: 파일 없음 — {path.relative_to(ROOT)}")
            return 1
        m = re.search(pattern, path.read_text(encoding="utf-8"), re.M)
        if not m:
            print(f"❌ {label}: `HOLDOUT_FRONT_RATIO` 를 못 찾았다 — {path.relative_to(ROOT)}")
            print("   (이름을 바꿨다면 이 검사도 함께 바꿔라. 지우지 마라.)")
            return 1
        seen.append((path, float(m.group(1))))
    if len({v for _, v in seen}) == 1:
        print(f"✅ {label}: 세 벌이 같다 ({seen[0][1]})")
        return 0
    print(f"❌ {label}: 갈라졌다 — 승률과 낙폭이 서로 다른 자리에서 잘린다")
    for path, v in seen:
        print(f"   {path.relative_to(ROOT)}: {v}")
    return 1


# ── 세 번째 사본 — PC·폰 두 벌 공용 게이트에 웹을 더한다 ──────────────────────
# ★왜 있는가(조각 `ᵈʳᵛ-ᵉˣᵗʳˢⁿˡˢᵗ` ㊂-ⓑ · 2026-10-18)★ 예약매매 청산 사유 표는
# 오래 PC↔폰 두 벌이었다(위 PAIRS 의 「예약매매 청산 사유 표(기)」 두 짝). 2026-10-15
# 회차가 웹에도 같은 표(`alpha-web-trading/src/lib/scheduledStrategyList.ts`
# `STRATEGY_EXIT_REASON_LABELS`)를 더했지만, 그 짝을 지키는 시험은 웹 저장소 안
# (`scheduledStrategyExitReason.contract.test.mjs`)에만 있었다 — ★공용 게이트
# (`python scripts/check_qty_text_parity.py`)는 여전히 PC↔폰 두 벌만 보고 있어서★,
# 웹이 갈라져도 이 스크립트는 초록을 찍었다. 그 구멍을 이 검사가 닫는다.
#
# ★PAIRS 에 세 번째 항목으로 못 넣는다★ `snippet()` 은 선언 줄부터 글자를 그대로
# 견주는데, 웹은 표 이름(`STRATEGY_EXIT_REASON_LABELS` vs `EXIT_LABELS`)과 따옴표
# (겹따옴표 vs 홑따옴표)가 PC·폰과 다르다 — 이름·따옴표는 문법이라 세 벌이 똑같을
# 필요가 없다. 그래서 `extract_label_table()` 로 (사유 → 한글) 짝만 뽑아 견준다.
EXIT_REASON_LABEL_TRIPLE = (
    "예약매매 청산 사유 표 (PC·폰·웹)",
    [
        (ROOT / "alpha-desktop/src/lib/scheduledExitReasonLabel.ts", "const EXIT_LABELS"),
        (ROOT / "alpha-mobile/src/lib/scheduledBestWorst.ts", "const EXIT_LABELS"),
        (ROOT / "alpha-web-trading/src/lib/scheduledStrategyList.ts",
         "export const STRATEGY_EXIT_REASON_LABELS"),
    ],
)


def check_exit_reason_label_triple() -> int:
    label, entries = EXIT_REASON_LABEL_TRIPLE
    tables: list[tuple[pathlib.Path, dict[str, str]]] = []
    for path, decl in entries:
        if not path.exists():
            print(f"❌ {label}: 파일 없음 — {path.relative_to(ROOT)}")
            return 1
        table = extract_label_table(path, decl)
        if table is None:
            print(f"❌ {label}: `{decl}` 표를 못 찾았다 — {path.relative_to(ROOT)}")
            print("   (이름을 바꿨다면 이 검사의 EXIT_REASON_LABEL_TRIPLE 도 함께 바꿔라. 지우지 마라.)")
            return 1
        tables.append((path, table))
    base_table = tables[0][1]
    if all(table == base_table for _, table in tables[1:]):
        print(f"✅ {label}: 세 벌이 같다 ({len(base_table)}개 사유)")
        return 0
    print(f"❌ {label}: 갈라졌다 — 같은 청산을 기기마다 다른 말로 읽는다")
    for path, table in tables:
        print(f"   {path.relative_to(ROOT)}: {table}")
    return 1


def main() -> int:
    bad = check_ratio_triple() + check_exit_reason_label_triple()
    for label, decl, origin, mirror in PAIRS:
        found = {}
        for path in (origin, mirror):
            if not path.exists():
                print(f"❌ {label}: 파일 없음 — {path.relative_to(ROOT)}")
                bad += 1
                found = None
                break
            body = snippet(path, decl)
            if body is None:
                print(f"❌ {label}: `{decl}` 를 못 찾았다 — {path.relative_to(ROOT)}")
                print("   (이름을 바꿨다면 이 검사의 PAIRS 도 함께 바꿔라. 지우지 마라.)")
                bad += 1
                found = None
                break
            found[path] = body
        if not found:
            continue
        a, b = found[origin], found[mirror]
        if a == b:
            print(f"✅ {label}: 데스크톱·모바일 사본이 같다")
            continue
        bad += 1
        print(f"❌ {label}: 사본이 갈라졌다 — 두 화면이 다른 수량을 말한다")
        print(f"   {origin.relative_to(ROOT)}\n     {a}")
        print(f"   {mirror.relative_to(ROOT)}\n     {b}")
    return 1 if bad else 0


if __name__ == "__main__":
    raise SystemExit(main())
