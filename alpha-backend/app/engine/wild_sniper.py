"""WILD_SNIPER — Binance Spot 시스템 트레이딩 봇 (v9 — 2026-05-11)

설계 개요 (사용자 요청 사양):
  - Python + ccxt 라이브러리 → Binance Spot API 연동
  - 멀티스레드 구조: 메인 프로세스가 종목별 트레이딩 스레드를 생성, 각 스레드 독립
  - 데몬 스레드: 종목 재스캔 + 자정 리셋 병렬 실행
  - 매매 사이클: 스캔 → 필터 → 지정가 매수 → 트레일링 스탑 → 청산 → 알림 → 반복
  - 안전장치: 일일 손실한도, 고아 포지션 정리, Ctrl+C 정리, CSV 로그
  - 포지션 사이징 2단계: 초기 고정 → 잔고 연동 복리

설계 결정:
  - asyncio 기반 알파시스템과 통합 위해 threading 대신 asyncio.Task 사용 (스레드 의미는 유지)
  - 인스턴스 1개당 봇 1개 — instance_id 키로 BotRegistry 관리
  - DB 모델 SniperBotConfig / SniperBotPosition / SniperBotTrade 와 연동
  - 텔레그램 알림은 기존 notify_market_alert 재사용

상태 머신:
  IDLE → SCANNING → ARMED (포지션 진입 결정) → ENTERED → MONITORING → CLOSED → IDLE
  HALTED (일일 손실 한도 초과 또는 사용자 stop)
"""
from __future__ import annotations

import asyncio
import csv
import logging
import os
import time
from dataclasses import dataclass, field
from datetime import datetime, time as dtime, timezone, timedelta
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional

from app.core.background_tasks import spawn as _spawn_bg
from app.services import user_push
from app.services.scheduled_place import SCHEDULED_PLACE

logger = logging.getLogger(__name__)


# ── 정지 사유 영속 훅 ────────────────────────────────────────────────────────
# 봇은 DB 를 모른다. 그런데 봇이 «스스로» 멈춘 사유(`_halted_reason`)는 이 프로세스
# 메모리에만 있고, `SniperRegistry` 도 프로세스 메모리다. 서버가 재시작되면
# (Render 프리티어 슬립·배포·크래시) 레지스트리가 비어 `GET /status` 가
# `snapshot: null` 을 주고 — **왜 멈췄는지가 그때 함께 사라진다.**
# 고객은 일일 손실 한도에 닿아 멈춘 봇을 아무 사유 없이 다시 켜게 된다.
#
# 그래서 사유를 남길 자리를 훅 하나로 열어 둔다. 채워 넣는 것은 DB 를 아는
# 라우터 계층(`app/api/routes/sniper.py`)이다 — 엔진은 여전히 DB 를 모른다.
# 훅이 없으면(테스트·단독 실행) 아무 일도 일어나지 않는다.
#   (instance_id, reason, detail) -> None
halt_recorder: Optional[Callable[[int, str, Dict[str, Any]], None]] = None

# ── 「이 시각까지는 살아 있었다」를 남길 자리 ──────────────────────────────────
# 위 훅은 «멈추는 자리» 에서만 불린다. 프로세스가 죽는 순간에는 그 자리를 지나지
# 않으므로, 재시작 뒤 화면이 아는 것은 「언제 켜졌는지」(`running_since`) 하나뿐이다.
# 봇이 사흘 전에 켜졌고 어제 서버가 내려갔다면 고객은 거래소 체결내역을 «사흘치»
# 훑게 된다 — 실제로 봐야 할 구간은 마지막 몇 분인데.
#
# 그래서 도는 동안 주기적으로 「살아 있음」을 남긴다.
#
# ★어느 루프에서 남기는가가 곧 그 값의 «뜻» 이다★ 처음엔 스캐너 루프에만 달았다.
# 그런데 화면이 그 값으로 하는 말은 「그 시각까지는 손절·익절이 동작하고 있었다」
# 이고, 손절·익절을 실제로 보는 것은 스캐너가 아니라 **종목별 매매 루프**
# (`_trade_symbol` → `_monitor_position`)다. 거래소 종목 조회가 아주 오래 걸리는
# 회차에는 스캐너만 멈추고 매매 루프는 멀쩡히 도는데, 그때 표식이 멈추면 화면은
# 「그 뒤로는 손절·익절이 동작하지 않았습니다」라고 **틀린 말**을 하게 된다.
# 그래서 두 루프 **모두** 이 자리를 지난다.
#
# ★쓰는 횟수는 늘지 않는다★ 매매 루프는 `poll_interval_sec`(기본 1초)마다 도니
# 그대로 두면 종목 수만큼 초당 스레드를 띄우게 된다. 엔진 쪽에서 인스턴스당
# 최소 간격으로 먼저 조이고(스레드 자체를 안 띄운다), DB 를 실제로 쓰는 간격은
# ★여전히 기록하는 쪽(라우터)의 몫★ 이다 — 엔진은 DB 부하를 모른다.
# 훅이 없으면(테스트·단독 실행) 아무 일도 일어나지 않는다.
#   (instance_id) -> None
alive_recorder: Optional[Callable[[int], None]] = None

# 엔진이 훅을 «부르러 갈지» 를 정하는 최소 간격(초). DB 를 쓰는 간격이 아니다 —
# 그것은 라우터가 더 크게(30초) 조인다. 여기서는 초당 수십 번 스레드를 띄우는 것만
# 막는다. 라우터 쪽 간격보다 ★작게★ 두어, 조임의 «주인» 은 라우터로 남긴다.
_ALIVE_TOUCH_MIN_INTERVAL_SEC = 10.0


# ── 설정 ──────────────────────────────────────────────────────────────────────

@dataclass
class SniperConfig:
    """WILD_SNIPER 봇 설정 — DB SniperBotConfig 와 1:1 매핑."""
    # 거래소 키
    api_key: str = ""
    api_secret: str = ""
    is_testnet: bool = True              # Binance Spot Testnet 사용 여부
    # ── 법적 운영 모드 (한국 자본시장법 — 무인가 일임매매 금지) ──
    # 'signal_only' : 봇은 시그널만 발굴, 사용자가 명시적 승인 후 실주문 (기본·법적 안전)
    # 'auto_approved': 사용자가 사전에 "이 봇은 자동 승인" 설정 시에만. 개별 거래마다 텔레그램/푸시 통지 발송 → 사용자가 N초 내 거부 안 하면 진행
    execution_mode: str = "signal_only"
    signal_ttl_sec: float = 60.0         # 사용자 승인 대기 만료 시간
    auto_approve_grace_sec: float = 15.0  # auto_approved 모드에서 거부 대기 시간
    # 종목 스캔
    quote_currency: str = "USDT"         # 견적 통화
    scan_top_n: int = 20                 # 거래량 상위 N개 종목 추적
    min_24h_volume_usdt: float = 50_000_000  # 24h 거래량 하한
    # 진입 필터
    min_volatility_pct: float = 1.0      # 최소 변동성 (%)
    min_volume_ratio: float = 1.5        # 평균 대비 거래량 비율
    rsi_min: float = 35                  # RSI 하한
    rsi_max: float = 70                  # RSI 상한
    # 주문
    entry_price_offset_pct: float = 0.05  # 호가 대비 -0.05% 지정가 (체결 우선)
    fill_timeout_sec: float = 30          # 미체결 시 자동 취소
    # 포지션 관리
    initial_position_usdt: float = 50    # 초기 고정 사이즈
    max_position_usdt: float = 500       # 최대 사이즈 (복리 캡)
    min_position_usdt: float = 30        # 최소 사이즈
    compounding_after_trades: int = 10   # N거래 이후 잔고 비율 복리 전환
    compounding_ratio_pct: float = 2.0   # 잔고의 N% 로 진입
    # 청산
    take_profit_pct: float = 1.5         # 목표 수익률
    stop_loss_pct: float = 0.8           # 손절률
    trailing_arm_pct: float = 0.5        # +0.5% 도달 시 트레일링 활성
    trailing_distance_pct: float = 0.3   # 고점 대비 -0.3% 떨어지면 매도
    position_timeout_sec: float = 600    # 10분 내 미청산 시 시장가 정리
    # 일일 한도
    daily_loss_limit_usdt: float = 100   # 일일 손실 한도 → 도달 시 봇 정지
    daily_max_trades: int = 50           # 일일 최대 거래 수
    # 로그
    csv_log_path: str = "data/wild_sniper.csv"
    # 운영
    poll_interval_sec: float = 1.0       # 종목별 폴링 주기
    scan_interval_sec: float = 60.0      # 종목 재스캔 주기

    def to_dict(self) -> dict:
        d = self.__dict__.copy()
        # 키는 노출 안 함
        d["api_key"] = "***" if self.api_key else ""
        d["api_secret"] = "***" if self.api_secret else ""
        return d


# ── 상태 ──────────────────────────────────────────────────────────────────────

@dataclass
class SniperPosition:
    """진행 중인 포지션 (체결 후 미청산)."""
    symbol: str
    entry_price: float
    qty: float
    entry_ts: float
    high_price: float
    trailing_armed: bool = False
    take_profit_price: float = 0.0
    stop_loss_price: float = 0.0


@dataclass
class SniperStats:
    """세션 통계 — 자정마다 리셋, 누적은 파일에 영속."""
    trades_total: int = 0
    trades_win: int = 0
    trades_loss: int = 0
    pnl_today: float = 0.0
    pnl_total: float = 0.0
    last_reset_date: str = ""
    # ★아침 리포트가 말할 «오늘 이 봇이 실제로 한 일» ★ v9 LEGAL 에서 이 봇은 주문을
    #   내지 않으므로(`_try_entry` 머리말) 위 네 칸은 매일 0 이다. 봇이 하는 일은
    #   「신호 포착」 알림을 보내는 것 하나이고, 그것을 세는 자리가 여태 0곳이었다.
    signals_today: int = 0
    signal_symbols_today: List[str] = field(default_factory=list)
    # ★이 셈이 «언제부터» 인가(2026-09-27)★ 위 두 칸은 봇을 다시 시작하면 0 으로
    #   돌아간다 — `SniperRegistry.start()` 가 가동 중이 아닌 봇을 **새로 만들고**
    #   새 봇의 `self.stats = SniperStats()` 는 전부 0 이며, 자정 리셋
    #   (`_midnight_reset_loop`)은 `while self._running` 이라 멈춘 동안 돌지 않는다.
    #   그래서 낮에 한 번 [정지]→[시작] 한 고객의 화면은 「신호 포착 0회 — 설정한
    #   조건을 통과한 종목이 없었습니다」를 적었다 — 몇 시간 전에 실제로 잡힌 신호를
    #   «없었던 일» 로 바꿔 말한 꼴이다(§178).
    #   이 칸은 그 셈이 시작된 시각이다. 화면이 «없었다» 고 말할 때 어느 구간을
    #   두고 하는 말인지 같이 적게 하려고 둔다 — 판정·경계 규칙은 한 글자도 안 바꿨다.
    #   ★초까지만 적는다★ 마이크로초가 붙은 꼴(`…:00.123456+00:00`)을 화면 두 사본이
    #   `new Date()` 로 읽는데, 폰은 Hermes 위에서 돈다 — 확인 못 한 파싱에 기대지 않는다.
    signals_since: str = field(
        default_factory=lambda: datetime.now(timezone.utc).isoformat(timespec="seconds")
    )

    @property
    def win_rate(self) -> float:
        if self.trades_total == 0:
            return 0.0
        return (self.trades_win / self.trades_total) * 100


# ── 청산 사유의 한글 이름 ─────────────────────────────────────────────────────
#
# ★고객이 읽는 자리 두 곳 중 한 곳만 한글이었다(2026-09-27 · 소스로 셌다 · 추측 0건)★
#  · 거래내역 줄(앱 카드) — PC `lib/sniperExitReasonLabel.ts` · 폰 같은 이름의 사본이
#    `shutdown` 을 「봇 정지 시 정리」로 바꿔 적는다(2026-09-26 에 두 기기를 같이 고쳤다).
#  · **폰 푸시·앱 알림함·텔레그램 제목** — `_close_position` 의 `_notify` 제목이
#    `f"{emoji} 청산 {symbol} ({reason})"` 라 **내부 이름 그대로** 나갔다.
#    봇을 [정지] 해 포지션이 시장가로 정리된 고객은 「💰 청산 BTC/USDT (shutdown)」을
#    받았다 — 같은 청산을 카드에서는 한글로, 알림에서는 영어로 읽는다.
#  같은 병을 예약매매 매도 알림이 앓던 것을 고친 것이 `scheduled_strategy_engine.py`
#  의 `_EXIT_REASON_LABELS`·`_exit_reason_label`(`6e8014db2`) 이고, 이 표는 그 규약을
#  그대로 따른다 — 다만 **낱말은 그 표가 아니라 SNIPER 카드 표를 그대로 쓴다**
#  (사유를 쓰는 엔진이 다르다 · `sniperExitReasonLabel.ts` 머리말이 적어 둔 그대로).
#
# ★새 어휘를 0줄 지었다★ 다섯 줄이 전부 `sniperExitReasonLabel.ts` 의 `EXIT_LABELS`
#  글자 그대로다. `tests/test_sniper_exit_notify_label.py` 가 그 파일을 읽어 못박는다.
#
# ★지금 이 제목에 실제로 닿는 사유는 `shutdown` 하나다(기계로 셌다)★
#  `_close_position` 을 부르는 곳은 `_liquidate_all` 하나이고 그것은 `"shutdown"` 만
#  넘긴다. 나머지 넷은 `SniperBotTrade.exit_reason` 칸에 남는 값이라 카드 표에는 있다 —
#  표를 한 벌로 두어 그 길이 열리는 날 이 제목이 먼저 갈리지 않게 한다.
#
# ★지어내지 않는다(§178)★ 표에 없는 사유는 **원문 그대로** 돌려준다. 우리가 지어낸
#  한글이 틀리면 고객이 거래소에 물을 근거가 사라진다.
#
# ★2026-10-02 — 읽는 자리가 셋이 됐다(조각 ᵈʳᵛ-ˢⁿᵖᵗˡʳᵉᵃˢᵒⁿ)★ 「📒 매매일지」 표의
#  「사유」 칸은 서버 `message` 를 **가공 없이** 그리는데(`MyLogsPanel.tsx:553` 의
#  `columns` · `tradeLogView.tradeLogReason`), 스나이퍼 청산 줄의 그 칸만
#  `reason=shutdown` 을 올려 보냈다 — 같은 청산을 거래내역 카드는 「봇 정지 시
#  정리」, 폰 알림함은 「🔻 청산 BTC/USDT (봇 정지 시 정리)」 라 부르는데도.
#  이제 `_trade_log_close` 도 이 한 벌을 쓴다(소스 변경 한 자리).
#  ★기계가 읽는 칸은 안 건드렸다★ `meta["reason"]`·`SniperBotTrade.exit_reason` 은
#  종전대로 내부 코드다 — 집계(`sniper_recorded_stats`)가 그것을 쓴다.
_EXIT_REASON_LABELS = {
    "take_profit": "목표가 도달(TP)",
    "stop_loss": "손절가 도달(SL)",
    "trailing_stop": "트레일링 스탑",
    "timeout": "보유시간 초과(시장가 정리)",
    "shutdown": "봇 정지 시 정리",
}


def _exit_reason_label(reason: str) -> str:
    """청산 사유의 한글 이름. 모르는 사유는 **내부 이름 그대로** 돌려준다(§178).

    사유가 비면 빈 문자열이다 — 부르는 쪽이 괄호째 뺀다(카드 표와 같은 규약).
    """
    r = (reason or "").strip()
    if not r:
        return ""
    return _EXIT_REASON_LABELS.get(r, r)


# ── 「신호 포착」 알림이 말하는 «왜 이 코인인가» ──────────────────────────────
#
# ★고객이 읽는 본문에 영어 내부 낱말 `passed` 가 그대로 실렸다(2026-09-27 · 소스로
#   셌다 · 추측 0건)★ `_evaluate_filters` 의 성공 갈래는 `"passed"` 한 낱말만 돌려주고
#   실패 갈래는 그 앞에서 `return` 하므로, 알림 본문의 `{reason}` 자리에 닿는 값은
#   **그 한 낱말뿐**이었다. 그래서 고객 폰에는
#   「설정한 조건을 통과했습니다 (24h +3.21%, passed)」 가 떴다 — 바로 앞 문장이 이미
#   「통과했습니다」라고 말하는데 **같은 말을 영어로 한 번 더** 한 꼴이고, 정작
#   «어떤 수 때문에 이 코인이 걸렸는가» 는 한 글자도 말하지 않았다.
#
# ★지어내지 않는다(§178)★ 아래 함수는 **실제로 잰 값만** 적는다. 거래량 비율·RSI 는
#   1시간 캔들 조회가 터진 회에 `_evaluate_filters` 가 그 갈래를 통째로 건너뛰므로
#   (`except Exception: pass`) 그때는 잰 값이 없다 — 없는 것은 **안 적는다.**
#   둘 다 없으면 빈 문자열이라 부르는 쪽이 꼬리째 뺀다.
#
# ★기록은 한 글자도 안 바꿨다★ CSV(`_log_csv("recommend", reason=...)`)는 종전 그대로
#   `"passed"` 를 적는다 — 집계·조회가 갈리지 않게 했고 시험이 그것도 못박는다.
def _signal_pass_note(vol_ratio: Optional[float], rsi: Optional[float]) -> str:
    """필터를 통과시킨 «잰 값» 을 고객이 읽는 말로 적는다. 안 잰 것은 안 적는다."""
    parts: List[str] = []
    if vol_ratio is not None:
        parts.append(f"최근 6시간 거래량이 24시간 평균의 {vol_ratio:.1f}배")
    if rsi is not None:
        parts.append(f"RSI {rsi:.1f}")
    return " · ".join(parts)


# ── 시작 실패 알림의 말 ───────────────────────────────────────────────────────
#
# ★고객이 읽는 자리 셋 중 둘만 한국어였다(2026-09-27 · 소스로 셌다 · 추측 0건)★
#  `start()` 가 거래소 연결에 실패하면 예외를 밖으로 던지지 않고
#  `_halted_reason = "start_error: {exc}"` 로 삼킨다. 그 값이 가는 자리가 셋이다 ::
#   · PC 패널·폰 화면 — `lib/sniperHaltNotice.ts`(두 사본)의 `start_error:` 갈래가
#     **한국어 두 문장**으로 옮기고, 거래소가 준 답만 「봇이 남긴 원문: …」으로 뒤에 붙인다.
#   · 시작 라우트의 502 `detail`(`routes/sniper.py:522`) — 그 문자열을 그대로 싣고,
#     화면이 위 갈래로 받아 옮긴다.
#   · **폰 푸시·앱 알림함·텔레그램 본문** — `start()` 의 `_notify` 가 `str(exc)` 를
#     **본문 전체로** 실었다. 그래서 봇을 켜다 키가 거절된 고객이 받은 알림은
#     「❌ WILD_SNIPER 시작 실패 / binance {"code":-2015,"msg":"Invalid API-key, IP,
#     or permissions for action."}」 — 무슨 일인지도, 무엇을 확인해야 하는지도 없는
#     영어 한 줄이었다. 같은 실패를 화면에서는 한국어로, 알림에서는 영어로 읽는다.
#  바로 위 `_EXIT_REASON_LABELS`(`4a1544675`)·예약매매 매도 알림(`6e8014db2`) 과
#  **같은 부류**다 — 「화면은 이름표를 쓰는데 푸시만 내부 원문」.
#
# ★새 어휘를 0줄 지었다★ 세 문장이 전부 제품에 이미 있는 글자다 —
#  두 문장은 `sniperHaltNotice.ts` 의 `start_error:` 갈래(`title`·`detail`),
#  머리말은 PC `WildSniperPanel.tsx:342` · 폰 `app/(tabs)/sniper.tsx:346` 이
#  그 원문을 그릴 때 쓰는 그 글자다. `tests/test_sniper_start_notify_label.py` 가
#  그 세 파일을 **읽어** 같은지 못박는다.
#
# ★거래소가 준 답은 감추지 않는다★ `-2015` 같은 코드가 원인을 가르므로 화면과 **같이**
#  뒤에 붙인다(`sniperHaltNotice.ts` 가 적어 둔 그 까닭 그대로). 다만 그 앞에 무슨
#  일인지와 할 일이 먼저 선다. ★빈 회에는 머리말째 안 적는다(§178)★ 「봇이 남긴 원문: 」
#  만 남은 줄은 고객에게 아무것도 아니다.
#
# ★기록은 한 글자도 안 바꿨다★ `_halted_reason`·`_record_halt`·CSV 는 종전 그대로
#  `"start_error: {exc}"` 다 — 화면 두 사본이 그 접두사로 갈래를 고르고, 서버 로그
#  (`logger.exception`)가 원문을 쥔다.
_START_FAIL_HEAD = "봇이 시작되지 못했습니다 — 거래소에 연결하는 단계에서 멈췄습니다."
_START_FAIL_HINT = "API 키·주문 권한·거래소 IP 허용 목록을 확인한 뒤 다시 시작하세요."
_START_FAIL_RAW_LEAD = "봇이 남긴 원문: "


def _start_fail_body(exc: BaseException) -> str:
    """시작 실패 알림 본문 — 화면이 하는 말과 **같은 말**로 적는다."""
    lines = [_START_FAIL_HEAD, _START_FAIL_HINT]
    detail = str(exc).strip()
    if detail:
        lines.append(f"{_START_FAIL_RAW_LEAD}{detail}")
    return "\n".join(lines)


# ★셋 중 하나가 아직 내부 원문이었다(2026-09-27 · 소스로 셌다 · 추측 0건)★
#  위 머리말이 센 세 자리 가운데 **시작 라우트의 502 `detail`** 만 종전 그대로
#  `"WILD_SNIPER 를 시작하지 못했습니다 — start_error: binance {…-2015…}"` 를 싣는다.
#  그 문자열이 가는 곳은 5초 뒤 폴링이 그리는 배너가 아니라 **누른 그 자리**다 ::
#   · PC `WildSniperPanel.tsx` `onStart` → `toastError("시작 실패: " + apiErrorText(e,…))`
#   · 폰 `app/(tabs)/sniper.tsx:222`  → `Alert.alert("시작 실패", apiErrorText(e,…))`
#  `apiErrorText` 는 `detail` 을 **그대로** 꺼내 쓴다 — 옮기는 자리가 아니다.
#  그래서 [시작] 을 누른 고객이 «그 순간» 읽는 글자는 영어 내부 토큰이었고,
#  한국어는 5초 뒤 배너(`sniperHaltNotice`)에서야 왔다 — 같은 실패를 한 화면에서
#  두 가지 말로 읽는다.
#
# ★새 어휘를 0줄 지었다★ 위 세 상수를 그대로 쓴다 — 푸시 본문(`_start_fail_body`)·
#  화면 배너(`sniperHaltNotice.ts` 두 사본)와 **한 글자도 같다.** 토스트는 한 줄이라
#  줄바꿈 대신 빈칸으로 잇는다.
#
# ★모르는 사유는 지어내지 않는다(§178)★ `start_error:` 가 아닌 사유
#  (`account_locked`·`instance_stopped` 같은 정지 요청 갈래)는 `None` 을 돌려
#  부르는 쪽이 **종전 문장을 그대로** 내게 한다. 그 갈래를 옮기는 일은 따로 세야 한다.
#
# ★기록은 한 글자도 안 바꾼다★ `_halted_reason`·CSV·`/status` 의 `halted_reason` 은
#  종전 그대로 `"start_error: {exc}"` 다 — 화면 두 사본이 그 접두사로 갈래를 고른다.
_START_ERROR_PREFIX = "start_error:"


def start_fail_detail(halted_reason: Optional[str]) -> Optional[str]:
    """시작 라우트의 502 `detail` — 옮길 수 있는 갈래만 옮긴다.

    옮길 수 없으면 `None`(부르는 쪽이 종전 문장을 낸다).
    """
    raw = (halted_reason or "").strip()
    if not raw.startswith(_START_ERROR_PREFIX):
        return None
    parts = [_START_FAIL_HEAD, _START_FAIL_HINT]
    detail = raw[len(_START_ERROR_PREFIX):].strip()
    if detail:
        parts.append(f"{_START_FAIL_RAW_LEAD}{detail}")
    return " ".join(parts)


# ── 아침에 오는 「일일 리포트」가 말하는 것 ────────────────────────────────────
#
# ★고객은 매일 아침 같은 0 을 받았다(2026-09-27 · 소스로 셌다 · 추측 0건)★
#  `_midnight_reset_loop` 는 하루에 한 번 「🌙 자정 리셋 — 일일 리포트」를 보내고,
#  본문은 `거래 {trades_total}회 · 승률 {win_rate}% · PnL {pnl_today} USDT` +
#  `누적 PnL {pnl_total}` 이었다. 그런데 이 봇은 **v9 LEGAL 에서 주문을 한 건도
#  내지 않는다** — `_try_entry` 는 알림만 보내고(머리말이 그렇게 적어 뒀다),
#  `self.positions` 를 채우는 자리는 `_close_position` 의 되돌리기 한 곳뿐이고
#  (`positions[symbol] = pos`), `_monitor_position` 은 `return` 한 줄짜리 no-op 다.
#  즉 `trades_total`·`pnl_today` 를 올리는 `_close_position` 에 **닿는 길이 없다.**
#  그래서 본문은 매일 「거래 0회 · 승률 0.0% · PnL +0.00 USDT / 누적 PnL +0.00」 —
#  **날마다 똑같은 0 넉 줄**이고, 그중 「승률 0.0%」 는 고객이 「내 봇이 한 번도
#  못 맞혔다」로 읽는 자리다(§178 — 재지 않은 것을 잰 값처럼 말한 꼴).
#
# ★정작 봇이 한 일은 한 글자도 없었다★ 이 봇이 하루 동안 하는 일은 「🔔 신호 포착」
#  알림을 보내는 것 하나인데, 그것을 세는 칸이 `SniperStats` 에 **0개**였다
#  (`_last_recommend_ts` 는 종목별 쿨다운 시각일 뿐 하루치 셈이 아니고 자정에
#  안 비워진다). 밤에 폰을 꺼 둔 고객은 아침 리포트를 봐도 **어젯밤 봇이 무엇을
#  잡았는지 알 수 없었다.**
#
# ★새 어휘를 거의 안 지었다★ 종목을 늘어놓는 꼴(`, ` 로 셋까지 · 나머지는 ` 외 N건`)은
#  PC·폰이 코인 봇 종목을 적을 때 쓰는 그 규약 그대로다
#  (`lib/instanceSniperHalt.ts:55~56` · `lib/instanceBotRowNote.ts`). 맨 아래 두 줄은
#  「신호 포착」 알림이 이미 싣는 글자를 **한 글자도 안 바꾸고** 그대로 쓴다.
#
# ★잰 것만 적는다(§178)★ 거래 줄·누적 줄은 **0이 아닌 회에만** 적는다 — 옛 환경에서
#  실제로 청산이 남아 있는 판은 종전과 같은 글자를 그대로 받고, 아무 거래도 없던
#  판에는 「승률 0.0%」 가 아예 안 나간다.
_LEGAL_NO_ORDER_LINE = "⚠️ 시스템 트레이딩 (법적): 실주문 ✗"
# ★「[예약 매매] 메뉴」 는 폰에 없는 길이었다(2026-10-01 · 조각 ᵈʳᵛ-ˢᶜʰᵈᵖˡᶜ)★
#  이 줄은 «회원님이 직접 등록해야 실행된다» 는 ★컴플라이언스 문장★ 이다 — 그 말이
#  가리키는 자리를 못 찾으면 고객은 신호를 받아도 등록을 못 하고, 그 법적 고지도
#  제 할 일을 못 한다. 폰 하단 탭에 「예약 매매」 는 0건이다(「시스템」 탭 안이다).
#  ★맺는 말은 한 글자도 안 바꿨다★ 바뀐 것은 «어디» 한 토막뿐이다.
_LEGAL_SCHEDULED_LINE = f"{SCHEDULED_PLACE}에서 회원님이 직접 등록해야 실행됩니다."
_DAILY_NO_SIGNAL_NOTE = "설정한 조건을 통과한 종목이 없었습니다"


# ── 「없었다」는 어느 구간을 두고 하는 말인가 ─────────────────────────────────
#
# ★아침 리포트가 «못 센 것» 을 «없었던 일» 로 적었다(2026-09-27 · 소스로 셌다 · 추측 0건)★
#  리포트를 보내는 것은 `_midnight_reset_loop` 라 본문은 「하루」를 말하는 꼴인데,
#  그 셈(`signals_today`)을 비우는 길이 **둘**이다 :: ⑴ 이 자정 루프 ⑵ **봇을 다시
#  시작하는 것**(`SniperRegistry.start()` 가 새 `WildSniperBot` 을 만들고 새 봇의
#  `self.stats = SniperStats()` 는 전부 0 이다). 그리고 이 루프는 `while self._running`
#  이라 **멈춘 동안 돌지 않는다.** 즉 낮에 한 번 [정지]→[시작] 한 고객은 그날 아침
#  「신호 포착 0회 — 설정한 조건을 통과한 종목이 없었습니다」를 받았는데, 그 0 은
#  «다시 켠 뒤» 의 셈이라 그 앞에 실제로 잡혀 알림까지 나간 신호를 «없었던 일» 로
#  바꿔 말한 꼴이다(§178). 봇을 밤에 처음 켠 날도 같다 — 셈이 24시간을 못 채웠다.
#  화면 두 사본(`sniperSignalsToday.ts`)은 2026-09-27 에 이 구간을 적게 됐는데
#  **리포트 본문만 안 따라왔다** — 같은 셈을 두 자리가 다르게 말하고 있었다.
#
# ★새 시각 산술을 0벌 지었다★ 꼴(`09/27 14:32 KST`)·시간대 규약은 화면 한 벌
#  (`scheduledFailAt.scheduledFailAtLabel`)과 백엔드 알림 두 자리
#  (`auth.py:460` · `trial_expiry_scheduler.py:292`)가 쓰는 그것 그대로다.
_KST = timezone(timedelta(hours=9))


def _signals_since_label(iso: Optional[str]) -> str:
    """`09/27 14:32 KST` — 못 읽으면 **빈 문자열**(지어낸 구간을 적지 않는다)."""
    if not isinstance(iso, str):
        return ""
    raw = iso.strip().replace(" ", "T")
    if not raw:
        return ""
    try:
        dt = datetime.fromisoformat(raw.replace("Z", "+00:00"))
    except ValueError:
        return ""
    # ★시간대가 안 붙은 값은 UTC 로 읽는다★ 이 칸을 찍는 자리는 둘 다
    #   `datetime.now(timezone.utc)` 지만(`SniperStats` · 자정 루프), 옛 판이 naive
    #   문자열을 낼 수 있다. 현지시각으로 오해하면 9시간 어긋난 시각을 적는다.
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return f"{dt.astimezone(_KST):%m/%d %H:%M} KST"


def _daily_signal_line(count: int, symbols: List[str], since: Optional[str] = None) -> str:
    """「오늘 신호 몇 회 · 어느 종목」 한 줄. 잡은 것이 없으면 그 사실을 적는다.

    ★«잡은 것이 있는 회» 는 한 글자도 안 바꿨다★ 「신호 포착 2회 (…)」는 «없었다» 고
    단언하는 자리가 아니므로 화면·리포트가 같은 글자를 그대로 쓴다.
    """
    syms = [s.strip() for s in (symbols or []) if isinstance(s, str) and s.strip()]
    if count <= 0:
        # ★구간을 못 읽은 회는 종전 한 줄 그대로다(§178)★ 화면 한 벌과 같은 잣대다.
        label = _signals_since_label(since)
        if label:
            return f"신호 포착 0회 — {label} 부터 {_DAILY_NO_SIGNAL_NOTE}"
        return f"신호 포착 0회 — {_DAILY_NO_SIGNAL_NOTE}"
    if not syms:
        return f"신호 포착 {count}회"
    head = ", ".join(syms[:3])
    more = f" 외 {len(syms) - 3}건" if len(syms) > 3 else ""
    return f"신호 포착 {count}회 ({head}{more})"


def _daily_report_body(stats: "SniperStats") -> str:
    """일일 리포트 본문 — 봇이 **실제로 한 일**을 먼저 적는다."""
    lines = [_daily_signal_line(
        stats.signals_today, stats.signal_symbols_today, stats.signals_since,
    )]
    # 옛 환경에서 청산이 실제로 있었던 판만 종전 글자를 그대로 받는다.
    if stats.trades_total > 0 or stats.pnl_today != 0:
        lines.append(
            f"거래 {stats.trades_total}회 · "
            f"승률 {stats.win_rate:.1f}% · "
            f"PnL {stats.pnl_today:+.2f} USDT"
        )
    if stats.pnl_total != 0:
        lines.append(f"누적 PnL {stats.pnl_total:+.2f}")
    lines.append("")
    lines.append(_LEGAL_NO_ORDER_LINE)
    lines.append(_LEGAL_SCHEDULED_LINE)
    return "\n".join(lines)


# ── 봇 본체 ───────────────────────────────────────────────────────────────────

class WildSniperBot:
    """단일 인스턴스 봇 — 한 사용자/계좌당 1개.

    구조:
      - run() 메인 코루틴: 종목 스캐너 + 트레이딩 태스크 관리
      - _scanner_loop: scan_interval_sec 마다 종목 재스캔
      - _midnight_reset_loop: 자정 통계 리셋
      - _trade_symbol(symbol): 종목별 매매 사이클 (asyncio.Task)
    """

    def __init__(self, instance_id: int, config: SniperConfig):
        self.instance_id = instance_id
        self.config = config
        self.exchange = None  # ccxt 인스턴스
        self.stats = SniperStats()
        self.positions: Dict[str, SniperPosition] = {}
        self._symbol_tasks: Dict[str, asyncio.Task] = {}
        self._scanner_task: Optional[asyncio.Task] = None
        self._midnight_task: Optional[asyncio.Task] = None
        self._main_task: Optional[asyncio.Task] = None
        self._tracked_symbols: List[str] = []
        self._running = False
        # 「살아 있음」을 마지막으로 남기러 간 시각(단조시계). 스캐너 루프와 종목별
        # 매매 루프가 **같이** 쓰는 게이트라, 종목이 몇 개든 인스턴스당 한 몫이다.
        self._alive_last_touch: Optional[float] = None
        # ★「시작하는 중」과 「가동 중」은 다르다★ `start()` 는 데몬 task 를 만들기
        #   전에 거래소 연결·알림·고아주문 정리를 await 한다. 그 사이 `_running` 은
        #   이미 True 다. 이 표식이 없으면 «아직 뜨는 중» 과 «뜨다 끊겨 반쪽으로
        #   남은 것» 을 밖에서 가를 수 없다 — 전자를 후자로 오인해 새 봇을 띄우면
        #   같은 계좌에 봇이 두 벌 뜬다(이중 주문).
        self._starting = False
        # ★«시작하는 중» 에 온 정지 요청을 흘리지 않는다★ 계정이 잠기는 자리
        #   (만료·어드민 정지·탈퇴)는 전부 이벤트 루프 «밖» 이라 봇의 루프에
        #   `stop()` 을 넘겨야 하는데, 아직 데몬이 없으면 넘길 루프가 없다. 예전에는
        #   거기서 「못 멈췄다(no_loop)」고 적고 끝났고 — `start()` 는 그대로 이어져
        #   데몬을 띄웠다. 잠긴 계정의 봇이 실자금 주문을 계속 낸다는 뜻이다.
        #   이 표식이 있으면 `start()` 가 데몬을 만들기 «전» 에 스스로 접는다.
        self._halt_requested: Optional[str] = None
        self._halted_reason: Optional[str] = None
        self._csv_path = Path(config.csv_log_path)
        self._csv_path.parent.mkdir(parents=True, exist_ok=True)
        self._init_csv()
        # v9 LEGAL: 종목별 마지막 신호 알림 시각 (텔레그램 스팸 방지 — 1시간 cooldown)
        self._last_recommend_ts: Dict[str, float] = {}
        # 알림 수신자(이 인스턴스의 주인). `_resolve_user_id()` 가 한 번만 찾는다.
        self._user_id: Optional[int] = None

    # ── 초기화 ───────────────────────────────────────────────────────────────

    def _init_csv(self) -> None:
        if self._csv_path.exists():
            return
        with self._csv_path.open("w", newline="", encoding="utf-8") as f:
            csv.writer(f).writerow([
                "ts", "instance_id", "event", "symbol", "side",
                "qty", "price", "pnl", "reason", "extra",
            ])

    def _log_csv(self, event: str, symbol: str = "", side: str = "",
                 qty: float = 0, price: float = 0, pnl: float = 0,
                 reason: str = "", extra: str = "") -> None:
        try:
            with self._csv_path.open("a", newline="", encoding="utf-8") as f:
                csv.writer(f).writerow([
                    datetime.now(timezone.utc).isoformat(),
                    self.instance_id, event, symbol, side, qty, price, pnl, reason, extra,
                ])
        except Exception as exc:  # noqa: BLE001
            logger.debug("[Sniper#%d] CSV 로그 실패: %s", self.instance_id, exc)

    def _init_exchange(self) -> None:
        """ccxt Binance 인스턴스 생성. Testnet 옵션 처리."""
        import ccxt  # 지연 임포트 — 미설치 환경 보호
        ex_class = ccxt.binance
        ex = ex_class({
            "apiKey": self.config.api_key,
            "secret": self.config.api_secret,
            "enableRateLimit": True,
            "options": {"defaultType": "spot"},
        })
        if self.config.is_testnet:
            ex.set_sandbox_mode(True)
        self.exchange = ex

    # ── 라이프사이클 ─────────────────────────────────────────────────────────

    async def start(self) -> None:
        """봇 시작. 이미 가동 중이면 무시."""
        if self._running:
            return
        self._running = True
        self._starting = True
        # ★지난 가동의 정지 요청을 이번 가동에 물려주지 않는다★ 여기 오는 것은
        #   멈춰 있던 봇을 새로 켜는 길뿐이다(위에서 가동 중이면 되돌아간다).
        self._halt_requested = None
        self._halted_reason = None
        # ★새 가동의 첫 표식을 지난 가동의 게이트로 미루지 않는다★ 껐다 곧바로
        #   켜면 이 객체가 그대로 재사용될 수 있다. 그때 지난 시각이 남아 있으면
        #   「살아 있음」이 처음 남는 시점이 최대 10초 늦어진다.
        self._alive_last_touch = None
        try:
            await asyncio.to_thread(self._init_exchange)
            if self._abort_start_if_halt_requested():
                return
            await self._notify("🎯 WILD_SNIPER 시작", f"인스턴스 #{self.instance_id} 가동",
                               category=user_push.CATEGORY_SYSTEM)
            self._log_csv("start", reason="user")
            # 고아 포지션 정리
            await self._cleanup_orphan_orders()
            # ★마지막 관문★ 데몬 task 가 생기는 순간부터 주문이 나갈 수 있다.
            #   그 앞의 await 들 사이에 계정이 잠겼으면 여기서 접는다.
            if self._abort_start_if_halt_requested():
                return
            # 데몬 태스크 시작
            self._scanner_task = asyncio.create_task(self._scanner_loop())
            self._midnight_task = asyncio.create_task(self._midnight_reset_loop())
        except Exception as exc:  # noqa: BLE001
            logger.exception("[Sniper#%d] start 실패", self.instance_id)
            self._halted_reason = f"start_error: {exc}"
            self._record_halt(self._halted_reason)
            self._running = False
            # ★제목·카테고리는 한 글자도 안 바꿨다★ 본문만 화면과 같은 말로 적는다.
            await self._notify("❌ WILD_SNIPER 시작 실패", _start_fail_body(exc),
                               category=user_push.CATEGORY_SYSTEM)
        finally:
            # ★취소로 끊겨도 반드시 내린다★ `CancelledError` 는 위 `except Exception`
            #   에 안 걸린다(BaseException). 그때 `_running` 은 True 인데 데몬은 한 벌도
            #   없다 — 그 상태를 밖에서 알아볼 수 있어야 다시 띄울 수 있다.
            self._starting = False

    async def stop(self, liquidate: bool = True) -> None:
        """봇 정지. liquidate=True 면 보유 포지션 시장가 청산."""
        if not self._running:
            return
        self._running = False
        # 데몬 정지
        for t in (self._scanner_task, self._midnight_task):
            if t and not t.done():
                t.cancel()
        for sym, task in list(self._symbol_tasks.items()):
            task.cancel()
        if liquidate and self.positions:
            await self._liquidate_all()
        self._log_csv("stop", reason="user", extra=f"liquidate={liquidate}")
        await self._notify(
            "⏹ WILD_SNIPER 정지",
            f"오늘 거래: {self.stats.trades_total} · "
            f"PnL: {self.stats.pnl_today:+.2f} USDT · "
            f"승률: {self.stats.win_rate:.1f}%",
            category=user_push.CATEGORY_SYSTEM,
        )

    @property
    def is_running(self) -> bool:
        return self._running

    @property
    def start_incomplete(self) -> bool:
        """「가동 중」이라 적혀 있지만 데몬이 한 벌도 안 뜬 상태.

        `start()` 가 데몬 task 를 만들기 전(`_init_exchange`·알림·고아주문 정리의
        await 지점)에 끊기면 — 요청이 취소되거나 프로세스가 종료 신호를 받으면 —
        `CancelledError` 는 `except Exception` 에 안 걸리고 `_running` 만 True 로
        남는다. 그 봇은 **한 종목도 스캔하지 않고 주문도 못 낸다**: 매수·매도는
        전부 세 task 안에서만 일어난다(`_scanner_loop` · `_midnight_reset_loop` ·
        `_trade_symbol`). 그런데 `is_running` 만 보는 곳들은 그것을 「돌고 있다」로
        읽는다 — 고객이 [시작] 을 몇 번 눌러도 「이미 가동 중」이라는 대답만 온다.

        ★시작이 진행 중인 것과 섞지 않는다★ `_starting` 이면 False 다. 거기서
        새 봇을 띄우면 같은 계좌에 봇이 두 벌 뜬다(이중 주문).
        """
        if not self._running or self._starting:
            return False
        if self._scanner_task is not None or self._midnight_task is not None:
            return False
        if self._main_task is not None:
            return False
        return not self._symbol_tasks

    def mark_start_aborted(self, reason: str = "start_aborted") -> bool:
        """반쪽으로 뜬 봇의 「가동 중」 표시를 내린다 — 실제로 그 상태일 때만.

        ★가짜 정지에 쓸 수 없다(§178)★ 데몬 task 가 하나라도 있으면 아무것도 하지
        않고 False 를 낸다. 도는 루프를 그대로 두고 「멈췄다」고 적는 길을 만들지
        않는다. 그 경우는 여전히 루프에 `stop()` 을 넘겨야 한다.
        ★동기 함수다★ 이벤트 루프 밖(계정 잠금·탈퇴 스레드)에서도 불러야 한다.
        """
        if not self.start_incomplete:
            return False
        self._running = False
        self._halted_reason = reason
        logger.warning(
            "[Sniper#%d] 시작 도중 끊긴 봇의 «가동 중» 표시를 내렸다 — 데몬 task 가 "
            "한 벌도 없어 주문이 나가지 않는 상태였다 (사유: %s)",
            self.instance_id, reason,
        )
        self._record_halt(reason)
        return True

    def request_halt(self, reason: str) -> bool:
        """아직 «시작하는 중» 인 봇에 정지를 걸어 둔다 — 데몬이 뜨기 전에 접힌다.

        `mark_start_aborted()` 는 «이미 끊긴» 반쪽 봇의 표시를 내리는 것이고, 이쪽은
        «지금 뜨고 있는» 봇을 대상으로 한다. 시작은 거래소 연결·알림·고아주문 정리를
        await 하는 동안 몇 초씩 걸리는데, 그 사이 계정이 잠기면(만료·어드민 정지·탈퇴)
        지금까지는 아무도 그 봇을 못 멈췄다 — 넘길 루프가 아직 없기 때문이다. 그러면
        시작이 그대로 이어져 데몬이 뜨고, **잠긴 계정의 봇이 실자금 주문을 낸다.**

        ★멈췄다는 뜻이 아니다(§178)★ True 는 「요청을 받아 두었다」까지다. 실제로
        내려가는 것은 `start()` 가 다음 관문에 닿는 때이고, 그때까지 봇은 여전히
        「가동 중」으로 적혀 있다. 부르는 쪽은 이 값을 「정지됨」으로 바꿔 적지 마라.
        ★도는 봇에는 쓸 수 없다★ 데몬이 이미 떴으면 `start()` 는 다시 그 관문에
        닿지 않는다 — 그 봇은 종전대로 루프에 `stop()` 을 넘겨야 하므로 False 다.
        ★동기 함수다★ 이벤트 루프 밖(계정 잠금·탈퇴 스레드)에서도 불러야 한다.
        """
        if not self._running or not self._starting:
            return False
        # 먼저 온 사유를 덮어쓰지 않는다 — 처음 잠긴 이유가 실제 이유다.
        if self._halt_requested is None:
            self._halt_requested = reason
        logger.warning(
            "[Sniper#%d] 시작하는 중에 정지 요청이 들어왔다 — 데몬이 뜨기 전에 "
            "접는다 (사유: %s)", self.instance_id, self._halt_requested,
        )
        return True

    def _abort_start_if_halt_requested(self) -> bool:
        """`start()` 안에서만 쓴다. 정지 요청이 걸려 있으면 데몬 없이 접는다."""
        reason = self._halt_requested
        if reason is None:
            return False
        self._running = False
        self._halted_reason = reason
        logger.warning(
            "[Sniper#%d] 시작을 접었다 — 데몬 task 를 만들지 않았으므로 이번 가동으로 "
            "나간 주문은 없다 (사유: %s)", self.instance_id, reason,
        )
        self._log_csv("start_aborted", reason=reason)
        self._record_halt(reason)
        return True

    @property
    def halted_reason(self) -> Optional[str]:
        return self._halted_reason

    def _record_halt(self, reason: str) -> None:
        """봇이 스스로 멈춘 사유를 프로세스 밖(DB)에 남긴다.

        ★기록에 실패해도 봇은 그대로 간다★ 정지 처리보다 우선할 일이 아니다.
        훅이 없으면 아무 일도 하지 않는다(엔진 단독 동작 보장).
        """
        rec = halt_recorder
        if rec is None:
            return
        try:
            rec(self.instance_id, reason, {
                "at": datetime.now(timezone.utc).isoformat(),
                "pnl_today": self.stats.pnl_today,
                "trades_total": self.stats.trades_total,
                "open_positions": sorted(self.positions.keys()),
                "is_testnet": bool(self.config.is_testnet),
                "quote_currency": self.config.quote_currency,
                "daily_loss_limit_usdt": self.config.daily_loss_limit_usdt,
                "daily_max_trades": self.config.daily_max_trades,
            })
        except Exception as exc:  # noqa: BLE001
            logger.warning("[Sniper#%d] 정지 사유 기록 실패: %s", self.instance_id, exc)

    def _record_alive(self) -> None:
        """「이 시각까지는 살아 있었다」를 프로세스 밖(DB)에 남긴다.

        ★기록에 실패해도 봇은 그대로 간다★ 매매보다 우선할 일이 아니다.
        훅이 없으면 아무 일도 하지 않는다(엔진 단독 동작 보장).
        """
        rec = alive_recorder
        if rec is None:
            return
        try:
            rec(self.instance_id)
        except Exception as exc:  # noqa: BLE001
            logger.warning("[Sniper#%d] 생존 표식 기록 실패: %s", self.instance_id, exc)

    async def _touch_alive(self) -> None:
        """「살아 있음」을 남기러 간다 — 단, 인스턴스당 최소 간격을 두고.

        ★종목 수만큼 배로 늘지 않는다★ 게이트를 읽고 쓰는 사이에 `await` 이 없다.
        같은 이벤트 루프 위의 종목 태스크 여럿이 한꺼번에 여기 닿아도 그 회차에
        스레드로 넘어가는 것은 **하나**다.
        """
        now = time.monotonic()
        prev = getattr(self, "_alive_last_touch", None)
        if prev is not None and now - prev < _ALIVE_TOUCH_MIN_INTERVAL_SEC:
            return
        self._alive_last_touch = now
        await asyncio.to_thread(self._record_alive)

    def snapshot(self) -> dict:
        """현재 상태 스냅샷 — API 응답용."""
        return {
            "instance_id": self.instance_id,
            "running": self._running,
            "halted_reason": self._halted_reason,
            "tracked_symbols": self._tracked_symbols,
            "positions": [
                {
                    "symbol": p.symbol,
                    "qty": p.qty,
                    "entry_price": p.entry_price,
                    "high_price": p.high_price,
                    "trailing_armed": p.trailing_armed,
                    "tp": p.take_profit_price,
                    "sl": p.stop_loss_price,
                    "elapsed_sec": time.time() - p.entry_ts,
                }
                for p in self.positions.values()
            ],
            "stats": {
                "trades_total": self.stats.trades_total,
                "trades_win": self.stats.trades_win,
                "trades_loss": self.stats.trades_loss,
                "pnl_today": self.stats.pnl_today,
                "pnl_total": self.stats.pnl_total,
                "win_rate": self.stats.win_rate,
                # ★봇이 «실제로 한 일» 을 화면에도 싣는다(2026-09-27)★
                #   앞 회차(`90efa7159`)가 「신호 포착」을 세는 칸 둘을 만들고 아침
                #   리포트에만 실었다. 그래서 봇 패널의 수치 칸 넷은 그대로
                #   「오늘 거래 0회 · 오늘 PnL +0.00 · 승률 — · 누적 —」 이었다 —
                #   v9 LEGAL 에서 이 봇은 주문을 한 건도 내지 않으므로(`_try_entry` 는
                #   알림만 보낸다) **그 넷은 구조적으로 영영 0 이다.** 지금 켜 둔 봇이
                #   오늘 무엇을 잡았는지는 **밤에 폰을 꺼 두지 않은 고객조차** 알림을
                #   지나치면 다시 볼 곳이 없었다.
                # ★목록은 사본을 낸다★ 자정 리셋이 `signal_symbols_today.clear()` 를
                #   부르므로(`_midnight_reset_loop`), 원본을 그대로 실으면 응답을
                #   직렬화하는 사이에 비워질 수 있다.
                "signals_today": self.stats.signals_today,
                "signal_symbols_today": list(self.stats.signal_symbols_today),
                # ★「0회」가 어느 구간을 두고 하는 말인지 같이 싣는다★ 이 칸이 없으면
                #   화면은 그 구간을 모르므로 종전 문장을 그대로 적는다(옛 백엔드 갈래).
                "signals_since": self.stats.signals_since or None,
            },
            "config": self.config.to_dict(),
        }

    # ── 스캐너 ──────────────────────────────────────────────────────────────

    async def _scanner_loop(self) -> None:
        """주기적으로 종목 스캔 + 트레이딩 태스크 spawn/cleanup."""
        while self._running:
            # ★스캔보다 «먼저» 남긴다★ 거래소 조회가 느리거나 실패하는 회차에도
            # 「그 시각엔 살아 있었다」는 사실은 그대로다. 뒤에 두면 거래소가
            # 흔들릴 때 살아 있는 봇이 죽은 것처럼 보인다.
            await self._touch_alive()
            try:
                symbols = await asyncio.to_thread(self._scan_top_symbols)
                self._tracked_symbols = symbols
                # 새 종목에 태스크 spawn (이미 있으면 skip)
                for sym in symbols:
                    if sym in self._symbol_tasks and not self._symbol_tasks[sym].done():
                        continue
                    self._symbol_tasks[sym] = asyncio.create_task(self._trade_symbol(sym))
                # 추적 해제된 종목의 태스크는 다음 사이클에서 자연 종료 (포지션 청산 후)
            except Exception as exc:  # noqa: BLE001
                logger.warning("[Sniper#%d] scanner 오류: %s", self.instance_id, exc)
            await asyncio.sleep(self.config.scan_interval_sec)

    def _scan_top_symbols(self) -> List[str]:
        """24h 거래량 상위 + 최소 거래량 필터를 만족하는 종목 목록."""
        if not self.exchange:
            return []
        try:
            tickers = self.exchange.fetch_tickers()
        except Exception as exc:  # noqa: BLE001
            logger.warning("[Sniper#%d] fetch_tickers 실패: %s", self.instance_id, exc)
            return []
        q = self.config.quote_currency.upper()
        candidates = []
        for sym, t in tickers.items():
            if not sym.endswith(f"/{q}"):
                continue
            quote_vol = t.get("quoteVolume") or 0
            if quote_vol < self.config.min_24h_volume_usdt:
                continue
            price = t.get("last") or 0
            if price <= 0:
                continue
            change = abs(t.get("percentage") or 0)
            candidates.append((sym, quote_vol, change))
        # 거래량 + 변동성 가중 정렬
        candidates.sort(key=lambda x: x[1] * (1 + x[2] / 100), reverse=True)
        return [s for s, _, _ in candidates[: self.config.scan_top_n]]

    async def _midnight_reset_loop(self) -> None:
        """자정마다 세션 통계 리셋."""
        while self._running:
            now = datetime.now(timezone.utc)
            tomorrow = (now + timedelta(days=1)).replace(hour=0, minute=0, second=5, microsecond=0)
            wait = (tomorrow - now).total_seconds()
            try:
                await asyncio.sleep(wait)
            except asyncio.CancelledError:
                return
            if not self._running:
                return
            # 누적 PnL 영속 파일
            self.stats.pnl_total += self.stats.pnl_today
            self._log_csv("midnight_reset",
                          extra=f"trades={self.stats.trades_total} pnl_today={self.stats.pnl_today}")
            await self._notify(
                "🌙 자정 리셋 — 일일 리포트",
                _daily_report_body(self.stats),
                category=user_push.CATEGORY_SYSTEM,
            )
            self.stats.trades_total = 0
            self.stats.trades_win = 0
            self.stats.trades_loss = 0
            self.stats.pnl_today = 0
            # ★리포트를 보낸 뒤에 비운다★ 비운 다음 보내면 본문이 늘 0이 된다.
            self.stats.signals_today = 0
            self.stats.signal_symbols_today.clear()
            # ★비운 그 시각이 새 셈의 시작이다★ 이 값을 안 옮기면 화면이 「봇을 켠
            #   때부터 없었다」고 어제 시각을 가리키게 된다.
            self.stats.signals_since = datetime.now(timezone.utc).isoformat(timespec="seconds")
            self.stats.last_reset_date = tomorrow.strftime("%Y-%m-%d")

    # ── 매매 사이클 (종목별) ────────────────────────────────────────────────

    async def _trade_symbol(self, symbol: str) -> None:
        """한 종목에 대한 매매 사이클 루프. 봇 정지/일일 한도 초과 시 종료."""
        try:
            while self._running and self._halted_reason is None:
                # ★손절·익절을 실제로 보는 루프가 여기다★ 화면이 「그 시각까지는
                #   손절·익절이 동작하고 있었다」고 말하려면 그 사실을 남기는 자리도
                #   여기여야 한다. 스캐너가 거래소 조회에 붙들려 있어도 이 루프가
                #   돌고 있으면 포지션은 지켜지고 있는 것이다.
                await self._touch_alive()
                # 일일 한도 체크
                if not await self._check_daily_limits():
                    return
                # 이미 포지션이 있으면 모니터링만, 없으면 진입 시도
                if symbol in self.positions:
                    await self._monitor_position(symbol)
                else:
                    await self._try_entry(symbol)
                await asyncio.sleep(self.config.poll_interval_sec)
        except asyncio.CancelledError:
            return
        except Exception as exc:  # noqa: BLE001
            logger.exception("[Sniper#%d] %s 트레이딩 오류", self.instance_id, symbol)
            self._log_csv("symbol_error", symbol=symbol, reason=str(exc))

    async def _check_daily_limits(self) -> bool:
        """일일 손실 한도 + 일일 최대 거래 수 체크. 초과 시 봇 정지."""
        if self.stats.pnl_today <= -abs(self.config.daily_loss_limit_usdt):
            self._halted_reason = "daily_loss_limit"
            self._record_halt(self._halted_reason)
            await self._notify(
                "🛑 일일 손실 한도 도달",
                f"PnL {self.stats.pnl_today:+.2f} USDT — 자동 정지",
                category=user_push.CATEGORY_SYSTEM,
            )
            # ★참조를 붙든다★ 「자동 정지」라고 알림만 보내 놓고 정지 태스크가
            #   사라지면 봇은 계속 돈다. 실패해도 여태 아무 데도 안 찍혔다.
            _spawn_bg(self.stop(liquidate=True),
                      f"wild_sniper_halt#{self.instance_id}:daily_loss_limit")
            return False
        if self.stats.trades_total >= self.config.daily_max_trades:
            self._halted_reason = "daily_max_trades"
            self._record_halt(self._halted_reason)
            await self._notify(
                "🛑 일일 최대 거래 수 도달",
                f"{self.stats.trades_total}회 — 자동 정지",
                category=user_push.CATEGORY_SYSTEM,
            )
            _spawn_bg(self.stop(liquidate=False),
                      f"wild_sniper_halt#{self.instance_id}:daily_max_trades")
            return False
        return True

    async def _try_entry(self, symbol: str) -> None:
        """v9 LEGAL: 필터 통과 시 텔레그램 추천 알림만 (실주문 ✗).

        한국 자본시장법 — 무인가 일임매매 금지 → 자동 주문 차단.
        실제 매매는 사용자가 [예약 매매] 메뉴에서 ScheduledStrategy 등록해야만 실행됨.

        DB persistence 는 비활성화 — SniperPendingSignal 모델은 deprecated.
        Cooldown: 같은 종목은 1시간에 1번만 추천 (텔레그램 스팸 방지).
        """
        # 동일 종목 1시간 cooldown
        last = self._last_recommend_ts.get(symbol, 0.0)
        if time.time() - last < 3600:
            return
        try:
            passed, reason = await asyncio.to_thread(self._evaluate_filters, symbol)
        except Exception as exc:  # noqa: BLE001
            self._log_csv("filter_error", symbol=symbol, reason=str(exc))
            return
        if not passed:
            self._log_csv("filter_skip", symbol=symbol, reason=reason)
            return

        try:
            ticker = self.exchange.fetch_ticker(symbol)
            mid = (ticker["bid"] + ticker["ask"]) / 2 if ticker.get("bid") and ticker.get("ask") else ticker["last"]
            change_pct = ticker.get("percentage") or 0
        except Exception as exc:  # noqa: BLE001
            self._log_csv("ticker_error", symbol=symbol, reason=str(exc))
            return

        # 이 봇 설정으로 계산한 1회 주문금액(참고값)
        size_usdt = await asyncio.to_thread(self._compute_position_size)
        suggested_price = mid * (1 - self.config.entry_price_offset_pct / 100)

        self._last_recommend_ts[symbol] = time.time()
        # ★아침 리포트가 셀 자리는 여기다★ 알림이 실제로 나가는 회만 센다 —
        #   쿨다운·필터·티커 조회로 되돌아간 회는 위에서 이미 `return` 했다.
        self.stats.signals_today += 1
        if symbol not in self.stats.signal_symbols_today:
            self.stats.signal_symbols_today.append(symbol)
        # ★기록은 종전 그대로 `passed` 다★ 본문에 실리는 말이 바뀔도 CSV 는 안 갈린다.
        self._log_csv("recommend", symbol=symbol, price=suggested_price, reason="passed")
        # ★컴플라이언스★ 종전 문구는 「추천 종목」·「제안 매수가」·「추천 사이즈」였다.
        #   이 알림은 여태 한 통도 안 나갔기 때문에(위 `_notify` 주석) 아무도 못 읽었지만,
        #   채널을 살리는 순간 그대로 고객 텔레그램에 뜬다 — CLAUDE.md 가 금하는
        #   투자자문 표현이다. 앞선 회차들이 푸시 본문에서 고른 「신호 포착」과 같은 말로
        #   맞추고, 수는 **우리가 무엇을 계산했는지**만 말한다(§178 — 사라고 하지 않는다).
        # ★잰 값이 있는 회에만 꼬리를 붙인다★ `reason` 은 `_evaluate_filters` 가
        #   돌려준 «잰 값의 말» 이고, 아무것도 못 잰 회에는 빈 문자열이라 괄호 안이
        #   24h 변동 하나로 끝난다 — 「, 」 만 남은 줄을 내보내지 않는다(§178).
        pass_tail = f" · {reason}" if reason else ""
        await self._notify(
            f"🔔 신호 포착 — {symbol}",
            f"설정한 조건을 통과했습니다 (24h {change_pct:+.2f}%{pass_tail})\n"
            f"조건 기준가: {suggested_price:.4f}\n"
            f"이 봇 설정의 1회 주문금액: {size_usdt:.2f} USDT\n\n"
            # ★두 줄을 베껴 두지 않는다(2026-10-01 · 조각 ᵈʳᵛ-ˢᶜʰᵈᵖˡᶜ)★ 여태 이
            #   자리는 리포트와 **같은 글자를 날글자로 한 벌 더** 들고 있어서,
            #   한쪽만 고치면 같은 고객이 같은 사실을 두 가지 말로 읽는다.
            f"{_LEGAL_NO_ORDER_LINE}\n"
            f"{_LEGAL_SCHEDULED_LINE}",
        )

    async def _wait_for_fill(self, symbol: str, order_id: str, expected_price: float):
        """체결 대기. 가격 이탈/타임아웃 시 취소."""
        deadline = time.time() + self.config.fill_timeout_sec
        while time.time() < deadline and self._running:
            try:
                order = await asyncio.to_thread(self.exchange.fetch_order, order_id, symbol)
            except Exception:
                await asyncio.sleep(0.5)
                continue
            status = order.get("status")
            if status == "closed":
                return order
            if status in ("canceled", "rejected", "expired"):
                self._log_csv("entry_canceled", symbol=symbol, reason=status)
                return None
            await asyncio.sleep(1.0)
        # 타임아웃 — 취소
        try:
            await asyncio.to_thread(self.exchange.cancel_order, order_id, symbol)
        except Exception:
            pass
        self._log_csv("entry_timeout", symbol=symbol, reason="fill_timeout")
        return None

    def _evaluate_filters(self, symbol: str) -> tuple[bool, str]:
        """다중 필터 — 24h 변동/거래량 비율/RSI."""
        try:
            ticker = self.exchange.fetch_ticker(symbol)
        except Exception as exc:  # noqa: BLE001
            return False, f"ticker_err:{exc}"

        change = abs(ticker.get("percentage") or 0)
        if change < self.config.min_volatility_pct:
            return False, f"vol<{self.config.min_volatility_pct}"

        # 거래량 비율 — 24h vs 평균 (간단화: 1h 캔들 합계로 추정)
        measured_ratio: Optional[float] = None
        measured_rsi: Optional[float] = None
        try:
            ohlcv = self.exchange.fetch_ohlcv(symbol, timeframe="1h", limit=24)
            recent_vol = sum(c[5] for c in ohlcv[-6:]) / 6
            avg_vol = sum(c[5] for c in ohlcv) / 24
            if avg_vol > 0:
                measured_ratio = recent_vol / avg_vol
                if measured_ratio < self.config.min_volume_ratio:
                    return False, f"vol_ratio<{self.config.min_volume_ratio}"
        except Exception:
            pass

        # RSI (간단 14-period from 1h candles)
        try:
            closes = [c[4] for c in ohlcv]
            rsi = _compute_rsi(closes, 14)
            measured_rsi = rsi
            if rsi < self.config.rsi_min or rsi > self.config.rsi_max:
                return False, f"rsi={rsi:.1f} out of [{self.config.rsi_min}, {self.config.rsi_max}]"
        except Exception:
            pass

        # ★통과한 회는 «무엇을 재서 통과시켰는가» 를 고객의 말로 돌려준다★
        #   종전에는 `"passed"` 한 낱말이라 그것이 그대로 푸시 본문에 실렸다.
        #   잰 값이 하나도 없는 회(1시간 캔들 조회가 터진 회)는 빈 문자열이고,
        #   부르는 쪽이 괄호 꼬리째 뺀다 — 안 잰 것을 지어내지 않는다(§178).
        return True, _signal_pass_note(measured_ratio, measured_rsi)

    def _compute_position_size(self) -> float:
        """2단계 포지션 사이징."""
        if self.stats.trades_total < self.config.compounding_after_trades:
            size = self.config.initial_position_usdt
        else:
            # 잔고의 N% 사용
            try:
                bal = self.exchange.fetch_balance()
                free_quote = bal["free"].get(self.config.quote_currency, 0)
                size = free_quote * self.config.compounding_ratio_pct / 100
            except Exception:
                size = self.config.initial_position_usdt
        return max(self.config.min_position_usdt,
                   min(size, self.config.max_position_usdt))

    async def _monitor_position(self, symbol: str) -> None:
        """v9 LEGAL: 자동 청산 비활성화.

        포지션 청산도 사용자가 등록한 ScheduledStrategy 의 매도 조건만으로 실행.
        WILD_SNIPER 가 직접 진입한 포지션은 존재하지 않으므로 이 메서드는 no-op.
        (legacy 사용자 환경에서 self.positions 가 비어 있게 됨)
        """
        return

    async def _close_position(self, symbol: str, reason: str) -> None:
        """시장가 매도 청산."""
        pos = self.positions.pop(symbol, None)
        if not pos:
            return
        try:
            order = await asyncio.to_thread(
                self.exchange.create_market_sell_order, symbol, pos.qty,
            )
        except Exception as exc:  # noqa: BLE001
            self._log_csv("close_error", symbol=symbol, reason=str(exc))
            # 포지션 다시 등록 (다음 사이클에서 재시도)
            self.positions[symbol] = pos
            return

        fill_price = float(order.get("average") or order.get("price") or 0)
        if fill_price <= 0:
            try:
                ticker = self.exchange.fetch_ticker(symbol)
                fill_price = float(ticker.get("last") or pos.entry_price)
            except Exception:
                fill_price = pos.entry_price

        pnl_usdt = (fill_price - pos.entry_price) * pos.qty
        pnl_pct = (fill_price - pos.entry_price) / pos.entry_price * 100
        is_win = pnl_usdt > 0
        self.stats.trades_total += 1
        if is_win:
            self.stats.trades_win += 1
        else:
            self.stats.trades_loss += 1
        self.stats.pnl_today += pnl_usdt

        self._log_csv("close_filled", symbol=symbol, side="sell",
                      qty=pos.qty, price=fill_price, pnl=pnl_usdt, reason=reason)
        # DB 영속
        await asyncio.to_thread(self._persist_trade,
                                symbol, pos.entry_price, fill_price, pos.qty,
                                pos.entry_ts, pnl_usdt, pnl_pct, reason, is_win)
        # TradeLog(감사): 청산 체결 — event='exit' source='sniper'. user_id 는 인스턴스에서 조회.
        await asyncio.to_thread(self._trade_log_close, symbol, pos.qty, fill_price, pnl_usdt, reason)
        emoji = "💰" if is_win else "🔻"
        # 제목의 사유는 **거래내역 카드와 같은 말**이다(`_exit_reason_label`).
        # 사유가 비면 괄호를 아예 안 적는다 — 「청산 BTC/USDT ()」 를 내보내지 않는다.
        reason_label = _exit_reason_label(reason)
        reason_tail = f" ({reason_label})" if reason_label else ""
        await self._notify(
            f"{emoji} 청산 {symbol}{reason_tail}",
            f"{pos.qty:.6f} @ {fill_price:.4f}\n"
            f"PnL {pnl_usdt:+.2f} USDT ({pnl_pct:+.2f}%)\n"
            f"오늘 누적 {self.stats.pnl_today:+.2f} · 승률 {self.stats.win_rate:.1f}%",
            category=user_push.CATEGORY_EXECUTION,
        )

        # 일정 거래 수마다 성과 분석
        if self.stats.trades_total > 0 and self.stats.trades_total % 10 == 0:
            await self._notify(
                "📊 성과 리포트",
                f"거래 {self.stats.trades_total}회 / 승률 {self.stats.win_rate:.1f}%\n"
                f"오늘 PnL {self.stats.pnl_today:+.2f} USDT",
                category=user_push.CATEGORY_SYSTEM,
            )

    def _persist_trade(self, symbol: str, entry_price: float, exit_price: float,
                       qty: float, entry_ts: float, pnl_usdt: float, pnl_pct: float,
                       exit_reason: str, is_win: bool) -> None:
        """청산된 거래를 sniper_bot_trades 에 영속."""
        try:
            from app.db.database import SessionLocal
            from app.models.models import SniperBotTrade
            db = SessionLocal()
            try:
                trade = SniperBotTrade(
                    instance_id=self.instance_id,
                    symbol=symbol,
                    entry_price=entry_price,
                    exit_price=exit_price,
                    qty=qty,
                    entry_at=datetime.fromtimestamp(entry_ts, tz=timezone.utc),
                    exit_at=datetime.now(timezone.utc),
                    pnl_usdt=pnl_usdt,
                    pnl_pct=pnl_pct,
                    exit_reason=exit_reason,
                    is_win=is_win,
                )
                db.add(trade)
                db.commit()
            finally:
                db.close()
        except Exception as exc:  # noqa: BLE001
            logger.debug("[Sniper#%d] DB persist 실패: %s", self.instance_id, exc)

    def _trade_log_close(self, symbol: str, qty: float, fill_price: float,
                         pnl_usdt: float, reason: str) -> None:
        """청산 체결을 TradeLog 감사 추적에 기록(비침습). user_id 는 인스턴스에서 조회.

        인스턴스/유저 조회 실패 시 조용히 생략 — 로깅 실패가 매매를 막지 않는다(best-effort).
        """
        try:
            from app.db.database import SessionLocal
            from app.models.models import TradingInstance
            db = SessionLocal()
            try:
                inst = db.query(TradingInstance).filter(
                    TradingInstance.id == self.instance_id).first()
                if inst is None:
                    return
                user_id = inst.user_id
                is_mock = bool(getattr(self.config, "is_testnet", True))
            finally:
                db.close()
            from app.services.trade_log_service import record_trade
            record_trade(
                user_id=user_id, event="exit", source="sniper", side="SELL",
                symbol=symbol, qty=qty, price=fill_price,
                filled_qty=qty, filled_price=fill_price,
                broker="binance", is_mock=is_mock, instance_id=self.instance_id,
                asset_class="futures", status="SUCCESS",
                # ★「사유」 칸은 고객이 읽는다★ 카드·알림과 **같은 말**을 적는다
                #   (`_exit_reason_label`). 사유가 비면 지어내지 않고 빈 칸이다(§178).
                message=(_exit_reason_label(reason) or None),
                # 기계가 읽는 칸은 종전대로 내부 코드다 — 집계·대사가 이것을 쓴다.
                meta={"pnl_usdt": pnl_usdt, "reason": reason},
            )
        except Exception as exc:  # noqa: BLE001
            logger.debug("[Sniper#%d] TradeLog 기록 실패(무시): %s", self.instance_id, exc)

    async def _liquidate_all(self) -> None:
        """모든 포지션 시장가 정리 (Ctrl+C / stop liquidate)."""
        for symbol in list(self.positions.keys()):
            await self._close_position(symbol, "shutdown")

    async def _cleanup_orphan_orders(self) -> None:
        """재시작 시 미체결 주문 자동 취소."""
        if not self.exchange:
            return
        try:
            open_orders = await asyncio.to_thread(self.exchange.fetch_open_orders)
            for o in open_orders:
                try:
                    await asyncio.to_thread(self.exchange.cancel_order, o["id"], o["symbol"])
                    self._log_csv("orphan_canceled", symbol=o["symbol"],
                                  extra=f"order_id={o['id']}")
                except Exception:
                    pass
            if open_orders:
                await self._notify(
                    "🧹 고아 주문 정리",
                    f"재시작 시 {len(open_orders)}건 자동 취소",
                    category=user_push.CATEGORY_SYSTEM,
                )
        except Exception as exc:  # noqa: BLE001
            logger.debug("[Sniper#%d] orphan cleanup 실패: %s", self.instance_id, exc)

    # ── 텔레그램 알림 ───────────────────────────────────────────────────────

    def _resolve_user_id(self) -> Optional[int]:
        """이 인스턴스의 주인(user_id). 한 번 찾으면 캐시한다.

        알림마다 DB 를 여는 것을 막는다 — 인스턴스의 주인은 바뀌지 않는다.
        못 찾으면 `None` — 그 회는 **아무 데도 안 보낸다**(다른 사람에게 갈 바에는
        안 보내는 것이 맞다).
        """
        if self._user_id is not None:
            return self._user_id
        try:
            from app.db.database import SessionLocal
            from app.models.models import TradingInstance
            db = SessionLocal()
            try:
                inst = db.query(TradingInstance).filter(
                    TradingInstance.id == self.instance_id).first()
                if inst is None:
                    return None
                self._user_id = int(inst.user_id)
                return self._user_id
            finally:
                db.close()
        except Exception as exc:  # noqa: BLE001
            logger.warning("[Sniper#%d] 인스턴스 주인 조회 실패: %s", self.instance_id, exc)
            return None

    async def _notify(self, title: str, body: str,
                      category: str = user_push.CATEGORY_SIGNAL) -> None:
        """봇이 한 일을 **그 계좌 주인에게** 알린다 — 앱 알림함 + 텔레그램 + 푸시.

        ★2026-09-19 · 여기서 나가는 알림은 한 통도 없었다★ 이 함수는
        `app.services.telegram_alert` 에서 `notify_market_alert` 를 import 했는데
        그 모듈에는 그 이름이 **없다**(실측: `ImportError: cannot import name
        'notify_market_alert' from 'app.services.telegram_alert'`). 아래 `except`
        가 그 ImportError 를 `logger.debug` 로 삼켜서, 진입 신호·청산·정지·한도
        도달·자정 리포트까지 **열 자리 전부**가 조용히 사라졌다. 같은 오류가
        `scheduled_strategy_engine.py:3790` 에서 2026-07-09 에 한 번 고쳐졌는데
        이 파일만 남아 있었다.
        진짜 함수는 `trade_telegram_notifier.notify_market_alert(user_id, title, body)`
        이고 `User.telegram_chat_id` 로 **고객 본인**에게 보낸다(운영자 채널이 아니다).

        ★2026-09-19 · 그 통로 하나뿐이면 텔레그램을 안 연결한 고객은 아무 말도
        못 듣는다(BACKLOG ˢⁿᵖ-b)★ `notify_market_alert` 는 `telegram_chat_id` 가
        비면 조용히 `False` 를 돌려주고 끝난다 — 봇이 무엇을 포착·청산·정지했는지
        앱 어디에도 남지 않았다. 그래서 **먼저 앱 알림함에 남기고** 그다음
        텔레그램을 시도한다. 두 통로는 서로를 막지 않는다 — 텔레그램이 터져도
        알림함 행은 이미 적혀 있고, 알림함이 터져도 텔레그램은 나간다.

        ★2026-09-19 · 푸시(FCM)를 마지막으로 이었다(BACKLOG ˢⁿᵖ-c)★ 앞 두 통로만
        으로는 **폰을 안 열어 둔 고객이 그 순간에 모른다** — 텔레그램을 연결하지
        않았으면 봇이 청산한 것을 다음에 앱을 열 때까지 못 본다. 이제 같은 문구가
        그 고객의 활성 단말로도 나간다(`user_push.send_user_push` — 예약매매·주문
        체결이 쓰는 그 한 벌이다).

        ★«사람 수만큼 부르는 발송» 이 아니다★ `ᶜᵖⁿ-c` 가 재기로 한 것은 15:30 에
        **전 고객을 한 바퀴 도는** 자리다. 여기서 나가는 통 수는 그 봇을 켠 고객
        **한 사람**의, 그 사람 봇이 실제로 포착·청산·정지한 횟수만큼이다.

        ★고객이 끌 수 있다★ 사건마다 제 카테고리로 보낸다 — 신호 포착은
        `signal`, 청산(체결)은 `execution`, 가동·정지·한도·리포트는 `system`.
        고객이 폰 「설정」에서 끈 카테고리는 `send_user_push` 가 `category_off` 로
        **한 통도 안 보낸다**. 체결이 아닌 것을 「체결 알림」 토글 아래 숨기지 않는다.

        ★세 통로는 서로를 막지 않는다★ 어느 하나가 터져도 나머지는 나간다.
        """
        user_id = await asyncio.to_thread(self._resolve_user_id)
        if user_id is None:
            # ★§178★ 주인을 모르면 **어느 통로로도** 보내지 않는다. 기본 수신자로
            #   흘리면 남의 계좌 손익이 다른 사람 텔레그램에 뜨고, 알림함에서는
            #   `user_id=None` 이 **전체 공지**라 모든 고객에게 보인다.
            logger.warning("[Sniper#%d] 알림 스킵 — 주인을 못 찾았다: %s",
                           self.instance_id, title)
            return

        try:
            from app.services.app_inbox import (inbox_type_for_category,
                                                save_user_inbox_message)
            # ★종전에는 카테고리를 한 글자도 안 넘겼다★ 위 docstring 이 적어 둔
            #   갈래(신호=`signal` · 청산=`execution` · 가동·정지·한도·리포트=
            #   `system`)는 아래 FCM 토글을 가리는 데만 썼고, 알림함 행은 기본값
            #   `ALERT` 로 적혀 폰에서 **전부 같은 파란 종** 하나였다. 예약매매는
            #   `4f4cff66c` 로 갈렸고, 코인 봇이 쓰는 자리가 여기다.
            await asyncio.to_thread(save_user_inbox_message, user_id, title, body,
                                    message_type=inbox_type_for_category(category))
        except Exception as exc:  # noqa: BLE001
            logger.warning("[Sniper#%d] 앱 알림함 저장 실패: %s", self.instance_id, exc)

        try:
            from app.services.trade_telegram_notifier import notify_market_alert
            await asyncio.to_thread(notify_market_alert, user_id, title, body)
        except Exception as exc:  # noqa: BLE001
            # ★debug 가 아니다★ 이 자리를 debug 로 둔 것이 위 ImportError 를
            #   몇 달 동안 안 보이게 만들었다. 알림 실패가 매매를 막지는 않는다.
            logger.warning("[Sniper#%d] 텔레그램 알림 실패: %s", self.instance_id, exc)

        try:
            result = await asyncio.to_thread(
                user_push.send_user_push,
                user_id=user_id, title=title, body=body, category=category,
                data={"type": "sniper_bot", "instance_id": str(self.instance_id)},
            )
            # ★§178 — 0건을 성공이라 적지 않는다★ 왜 안 나갔는지가 남아 있어야
            #   문의가 들어왔을 때 답할 수 있다(끈 것인지·단말이 없는 것인지).
            if not (result or {}).get("sent"):
                logger.info("[Sniper#%d] 푸시 미발송(%s) 사유=%s error=%s",
                            self.instance_id, category,
                            (result or {}).get("skipped"), (result or {}).get("error"))
        except Exception as exc:  # noqa: BLE001 — 발송 실패가 매매를 막지 않는다
            logger.warning("[Sniper#%d] 푸시 발송 실패: %s", self.instance_id, exc)


# ── RSI 계산 ──────────────────────────────────────────────────────────────────

def _compute_rsi(prices: List[float], period: int = 14) -> float:
    if len(prices) < period + 1:
        return 50.0
    gains = []
    losses = []
    for i in range(1, len(prices)):
        diff = prices[i] - prices[i - 1]
        if diff >= 0:
            gains.append(diff)
            losses.append(0)
        else:
            gains.append(0)
            losses.append(-diff)
    avg_gain = sum(gains[-period:]) / period
    avg_loss = sum(losses[-period:]) / period
    if avg_loss == 0:
        return 100.0
    rs = avg_gain / avg_loss
    return 100 - (100 / (1 + rs))


# ── Registry (인스턴스 단위 봇 관리) ──────────────────────────────────────────

class SniperRegistry:
    """instance_id → WildSniperBot 매핑 싱글톤.

    중복 실행 방지 + 시작/정지 인터페이스 제공.
    """
    _instance: Optional["SniperRegistry"] = None

    def __new__(cls):
        if cls._instance is None:
            cls._instance = super().__new__(cls)
            cls._instance._bots: Dict[int, WildSniperBot] = {}
        return cls._instance

    def get(self, instance_id: int) -> Optional[WildSniperBot]:
        return self._bots.get(instance_id)

    async def start(self, instance_id: int, config: SniperConfig) -> WildSniperBot:
        existing = self._bots.get(instance_id)
        if existing is not None and existing.is_running:
            # ★반쪽으로 뜬 봇은 «가동 중» 이 아니다★ 시작 도중 끊겨 데몬이 한 벌도
            #   없는 봇을 그대로 돌려주면, 고객이 [시작] 을 몇 번을 눌러도 「가동
            #   중」이라는 대답만 오고 봇은 영영 안 뜬다(주문 0건). 그 표시를 내리고
            #   새로 띄운다. 표시를 못 내렸다 = 데몬이 살아 있다 → 중복 실행 방지가
            #   그대로 이긴다.
            if not existing.mark_start_aborted("start_aborted"):
                return existing
        bot = WildSniperBot(instance_id, config)
        self._bots[instance_id] = bot
        await bot.start()
        return bot

    async def stop(self, instance_id: int, liquidate: bool = True) -> bool:
        bot = self._bots.get(instance_id)
        if not bot:
            return False
        await bot.stop(liquidate=liquidate)
        return True

    def list_active(self) -> List[dict]:
        return [b.snapshot() for b in self._bots.values()]

    async def shutdown_all(self) -> None:
        """프로세스 종료 (Ctrl+C 등) — 모든 봇 안전 정리."""
        for bot in list(self._bots.values()):
            try:
                await bot.stop(liquidate=True)
            except Exception:
                pass


sniper_registry = SniperRegistry()
