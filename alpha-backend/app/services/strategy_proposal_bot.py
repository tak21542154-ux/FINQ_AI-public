"""전략매매 제안 봇 — AI 포착 종목을 텔레그램으로 알리고 [예]/[아니오] 인라인 버튼으로
사용자가 승인하면 예약매매(ScheduledStrategy 사전동의)로 자동 등록한다. (2026-07)

흐름:
  1. `/api/ai/telegram-propose` (또는 코드)에서 `send_strategy_proposal()` 호출
     → 종목별 proposal 저장(인메모리 TTL) + 텔레그램 메시지 + 인라인 키보드 발송.
  2. 사용자가 [✅ 예] 누름 → 텔레그램이 callback_query 를 봇에 전달.
  3. `strategy_proposal_bot_loop()` (getUpdates 롱폴)이 callback 수신 →
     `handle_callback()` → proposal 조회 → createScheduled(사전동의='일일동의' 하드코딩) →
     answerCallbackQuery + editMessageText("✅ 등록 완료").
     [❌ 아니오] → "취소됨" 으로 edit.

법적 준수(자본시장법 §6):
  - '자동매매/일임' ✗. 사용자가 버튼으로 **명시적으로 동의**한 조건만 예약매매로 등록.
  - suggested 값은 `/api/ai/scan` 의 실지표 파생 참고 파라미터(§178) — 매수추천·수익보장 아님.
  - ⚠️ 신규 '주문' 실행 금지. 이 봇은 예약매매 '등록'(pending_entry)까지만.

인프라 주의:
  - 발송/수신 모두 메인 봇 토큰 `TELEGRAM_BOT_TOKEN`(@alphasystem_page_bot) 사용.
    입금봇은 별도 토큰(TELEGRAM_DEPOSIT_BOT_TOKEN)이라 폴링 충돌 없음.
  - 메인 봇에는 webhook 미등록(getWebhookInfo.url='') 확인됨 → getUpdates 롱폴 가능.
    이 루프가 유일한 메인봇 폴러. message 는 기존 챗봇(process_update)으로 위임,
    callback_query 는 여기서 처리. (봇당 getUpdates 1개 원칙 준수)

대상(다중 사용자, 2026-07):
  - 각 사용자는 앱에서 1회성 링크 코드를 발급받아(POST /api/user/telegram/link-code)
    봇에게 전송 → 봇이 그 chat_id 를 본인 계정(User.telegram_chat_id)에 연결(telegram_link).
  - 제안 발송은 대상 user 의 연결된 chat_id 로(없으면 마스터 폴백).
  - 콜백은 (마스터 화이트리스트 ∪ DB에 연결된 활성 사용자) 만 허용하고,
    추가로 '제안을 받은 그 chat_id' 만 처리 가능(대상 불일치·미연결·미허용 폐기).
  - 등록 대상 유저/인스턴스는 chat_id → User.telegram_chat_id 매핑으로 해석
    (resolve_master_target: 연결 사용자 우선, 없으면 첫 관리자 폴백).
"""
from __future__ import annotations

import asyncio
import html as _html
import logging
import os
import time
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional, Tuple

import httpx
from sqlalchemy.orm import Session

from app.core.venues import VENUES
from app.db.database import SessionLocal
from app.models.models import License, ScheduledStrategy, TradingInstance, User
from app.services.license_service import kst_datetime_str
from app.services.proposal_half_sell import user_proposal_half_sell_pct

logger = logging.getLogger(__name__)

API_BASE = "https://api.telegram.org"

# 사전 동의 문구 (버튼 승인 = 일일동의 하드코딩) — 감사 추적용 스냅샷
DAILY_CONSENT_TEXT = (
    "본인은 텔레그램 [예] 버튼으로 본 종목/조건의 예약매매(시스템트레이딩) 등록에 "
    "명시적으로 동의합니다(일일동의). 시스템트레이딩 특성상 슬리피지/지연체결/만료/"
    "시세 변동에 따른 모든 손익은 본인이 책임집니다. 본 서비스는 투자자문이 아니며 "
    "매수추천이 아닙니다. 투자 판단·책임은 본인에게 있습니다. "
    "(자본시장법 §6 — 무인가 일임매매 ✗ / §178 — 참고용 지표 파생)"
)

# 제안 TTL (초) — 이 시간 지나면 버튼 눌러도 만료 처리
PROPOSAL_TTL_SEC = int(os.getenv("STRATEGY_PROPOSAL_TTL_SEC", str(6 * 3600)))


# ── 인메모리 제안 저장소 (재시작 시 소멸 — 제안은 휘발성이라 DB 불필요) ─────────
# proposal_id -> dict(item, user_id, instance_id, chat_id, created_ts, status, message_id)
_PROPOSALS: Dict[str, Dict[str, Any]] = {}

# 배치 제안 저장소 — proposal_id -> dict(items:[...], user_id, instance_id, chat_id, created_ts, status, message_id)
# (이미지 OCR 다종목 일괄 등록용. callback_data 'sbatch:{id}:y|n')
_BATCH_PROPOSALS: Dict[str, Dict[str, Any]] = {}


# ── 배치 제안이 실어 보내는 «주문 접수 거래소»(국내주식 전용) ──────────────────
#
# ★왜 생겼나 — 텔레그램 [예] 로 등록한 전략은 전부 `auto` 였다★
# PC 의 등록 경로 넷(등록 폼·AI 포착·조건검색·이미지 제안)은 이제 고객이
# `venue` 를 고르게 하지만, **텔레그램으로 받은 배치 제안은 그 칸이 0건**이었다.
# 배치를 저장·등록하는 이 모듈이 `venue` 를 아예 싣지 않아
# `register_from_proposal` 이 `"auto"` 를 못박았기 때문이다(이 줄 참고).
# 그래서 같은 이미지 제안이라도 앱에서 [예] 를 누르면 정규장으로 좁혀지고
# 텔레그램에서 누르면 20:00 까지 주문이 나갔다 — 고객은 그 차이를 알 수 없었다.
#
# ★고를 수 있는 값은 PC 등록 폼과 «같은 셋»이다 (2026-09-25 · BACKLOG ᵈʳᵛ-h⁴ᵐ⁶¹)★
# (`alpha-desktop/src/lib/scheduledVenue.ts` 의 `scheduledVenueFormChoices`)
#
# ★종전에는 `nxt` 를 뺐다 — 그 근거가 없어졌다★ 뺀 이유로 적혀 있던 것은
# 「PC 등록 폼도 둘뿐이다」(`SCHEDULED_VENUE_CHOICES`) 하나였는데, PC 는 그 잣대를
# 2026-09-25 에 걷어냈다(`scheduledVenueFormChoices` docstring ⓐⓑⓒ) ::
#   ⓐ 백엔드에 회원 게이트가 **없다** — 예약 전략 등록·수정 라우트의 pattern 이
#     `^(krx|nxt|auto)$` 다(`routes/scheduled_strategy.py:1656`). 화면만 막고 있었다.
#   ⓑ 회원 목록은 백엔드가 스스로 «정보용» 이라고 적어 두었다(`app/core/venues.py:170`).
#     그 목록으로 칸을 **숨기면** 실제로 회원인 고객까지 막으면서 「쓸 수 없다」고
#     단정하는 셈이다(§178 — 모르면 단정하지 않는다).
#   ⓒ `GET /api/venues` 가 한 번 실패한 고객은 그 화면이 닫힐 때까지 영영 못 고른다.
#
# ★그래서 «이미지 제안» 경로만 못 고르는 일이 사라진다★ 이 라우트가 `nxt` 를
# 400 으로 거절하는 바람에, 같은 고객이 등록 폼·AI 포착·조건검색에서는 고를 수 있는
# 값을 **이미지 제안에서만** 못 골랐다 — 장전·장후(08:00~20:00)로 돌리려면 살아 있는
# 전략을 취소하고 다른 화면에서 다시 등록하는 수밖에 없었다.
#
# ★막는 대신 말한다★ 위험은 그대로다 — 비회원 증권사 계좌에서 15:30 이후 거절이
# **3연속** 쌓이면 서킷브레이커가 전략을 영구 정지시킨다(자동 재개 없음 ·
# `_kr_offhours_note` docstring ㉡). 고르는 자리(`ImageProposeModal`)가 형제 넷과
# **같은 한 벌**(`nxtVenueNote`)로 먼저 경고한다. 텔레그램 [예] 는 그 자리에서 이미
# 고른 값을 등록할 뿐이라 새로 묻지 않는다.
PROPOSAL_VENUE_CHOICES: Tuple[str, ...] = ("auto", "krx", "nxt")
PROPOSAL_VENUE_DEFAULT = "auto"


def normalize_proposal_venue(venue: Any) -> str:
    """제안에 실을 `venue` 한 값. 모르는 값이면 **종전과 같은** `auto`.

    ★기본값이 오늘과 같은 값이다★ 이 모듈은 여태 `venue` 를 안 실었고
    `register_from_proposal` 이 `"auto"` 를 못박았다 — 아무것도 안 고른
    제안은 한 글자도 달라지지 않는다.
    """
    v = str(venue or "").strip().lower()
    return v if v in PROPOSAL_VENUE_CHOICES else PROPOSAL_VENUE_DEFAULT


def proposal_item_venue(item: Dict[str, Any], venue: Any) -> str:
    """이 종목에 실제로 저장될 `venue`. **국내주식이 아니면 언제나 `auto`**.

    ★없는 장을 열어 주지 않는다(§178)★ 이 시간표는 KRX·NXT 의 것이다.
    배치에는 코인이 섞일 수 있는데(`_asset_class_of`), 코인 전략에 `krx` 를
    적으면 엔진이 보지도 않는 값을 저장해 화면이 「평일 09:00~15:30 접수」라고
    **거짓을 적게** 된다. 엔진의 `_kr_offhours_note` 도 첫 줄이
    `asset_class != 'stock'` → 아무것도 안 한다.
    """
    if _asset_class_of(item) != "stock":
        return PROPOSAL_VENUE_DEFAULT
    return normalize_proposal_venue(venue)


def proposal_venue_lines(items: List[Dict[str, Any]], venue: Any) -> List[str]:
    """배치 확인 메시지에 붙일 «몇 시까지 주문하는가» 줄. 없으면 빈 목록.

    ★누르기 전에 말한다★ 고객은 [예] 를 누르는 자리에서 그 전략이 몇 시까지
    주문을 내는지 알 수 없었다. 등록 뒤 목록 카드가 말해 주지만, 그때는 이미
    등록된 뒤다.

    ★국내주식이 한 건도 없으면 한 글자도 안 적는다★ 코인만 있는 배치에
    이 줄을 적으면 없는 장을 열어 주는 셈이다(`proposal_item_venue` 와 같은 판정).

    ★`auto` 는 종전과 같은 값이라 «좁혔다»고 말하지 않는다★ 시간표만 적는다.
    문구가 갈리면 고객은 안 고른 배치도 좁아진 줄 안다.
    """
    if not any(_asset_class_of(it) == "stock" for it in (items or [])):
        return []
    line = venue_hours_line(normalize_proposal_venue(venue))
    return [line] if line else []


def venue_hours_line(v: str) -> Optional[str]:
    """`venue` 한 값 → «몇 시까지 접수하는가» 한 줄. 표에 없으면 None.

    ★확인 메시지와 결과 메시지가 **한 벌**을 쓴다★ 고객은 [예] 를 누르기 전과
    누른 뒤에 같은 문장을 봐야 그것이 같은 시간표라는 것을 안다. 문구가 두
    벌로 갈리면 한쪽만 고쳐졌을 때 채팅방이 서로 다른 시간을 말하게 된다.

    ★표에 없는 값이면 시간을 지어내지 않는다(§178).★
    """
    meta = VENUES.get(v)
    if meta is None:
        return None
    hours = f"{meta.open_time:%H:%M}~{meta.close_time:%H:%M}"
    tail = " (정규장만)" if v == "krx" else ""
    return (
        f"🕒 국내주식 주문 접수 — <b>{_escv(meta.name)}</b> 평일 "
        f"{_escv(hours)}{_escv(tail)}"
    )


def _token() -> str:
    return os.getenv("TELEGRAM_BOT_TOKEN", "")


def _master_chat_id() -> str:
    return os.getenv("TELEGRAM_ALERT_CHAT_ID", "545308521")


def _allowed_chat_ids() -> set:
    """콜백을 처리할 수 있는 허용 마스터 chat_id 화이트리스트.

    TELEGRAM_ADMIN_CHAT_IDS(콤마구분) + TELEGRAM_ALERT_CHAT_ID 를 합집합으로 사용.
    허용 목록에 없는 chat/from 에서 온 콜백은 폐기(무시)한다.
    """
    ids: set = set()
    raw = os.getenv("TELEGRAM_ADMIN_CHAT_IDS", "")
    for part in raw.split(","):
        p = part.strip()
        if p:
            ids.add(p)
    alert = _master_chat_id()
    if alert:
        ids.add(str(alert))
    return ids


def _is_linked_chat(*chat_ids: str) -> bool:
    """주어진 chat_id 중 하나라도 DB 의 활성 사용자에 연결돼 있으면 True.

    콜백 권한 검증용 — 인증 링크(단기 코드)로 자기 chat_id 를 연결한 사용자만
    화이트리스트에 '추가'된다(계정 하이재킹 방지: 연결은 본인 인증으로만 성립).
    """
    ids = [str(c) for c in chat_ids if c]
    if not ids:
        return False
    db = SessionLocal()
    try:
        return (
            db.query(User.id)
            .filter(User.telegram_chat_id.in_(ids), User.is_active == True)  # noqa: E712
            .first()
            is not None
        )
    except Exception as exc:  # noqa: BLE001
        logger.warning("[proposal-bot] 링크 사용자 조회 실패: %s", exc)
        return False
    finally:
        db.close()


def _recipient_ok(prop: Dict[str, Any], from_id: str, chat_id: str) -> bool:
    """제안 대상(수신) 검증 — 콜백이 제안을 보낸 그 chat_id 에서 왔는지 확인.

    이미 handle_callback 진입부에서 (마스터 ∪ 연결된 사용자) 권한은 통과했으나,
    '연결된 사용자 B' 가 '사용자 A 에게 보낸 제안' 의 callback_data 로 A 계정에
    등록을 트리거하는 것을 추가 차단한다. 제안에 기록된 chat_id 와 일치하거나
    마스터면 허용.
    """
    target = str(prop.get("chat_id") or "")
    if not target:
        return True  # 대상 미기록(레거시) — 진입부 권한검증에 위임
    if from_id and from_id == target:
        return True
    if chat_id and chat_id == target:
        return True
    # 마스터는 대리 승인 허용(기존 단일 관리자 운영 호환)
    allowed = _allowed_chat_ids()
    return bool(allowed) and ((from_id in allowed) or (chat_id in allowed))


def _now_ts() -> float:
    return time.time()


def _gc_proposals() -> None:
    """만료 제안 정리 (best-effort). 단건·배치 모두."""
    cutoff = _now_ts() - PROPOSAL_TTL_SEC
    for store in (_PROPOSALS, _BATCH_PROPOSALS):
        stale = [pid for pid, p in store.items() if p.get("created_ts", 0) < cutoff]
        for pid in stale:
            store.pop(pid, None)


def _new_proposal_id() -> str:
    # 엔트로피 상향 — 전체 uuid4 hex(32자) 사용.
    # callback_data 는 'sched:{id}:y' 형태로 ~40바이트 → 텔레그램 64바이트 제한 내.
    return uuid.uuid4().hex


# ── 마스터 유저/인스턴스 해석 ──────────────────────────────────────────────────

def dominant_asset_class(items: Optional[List[Dict[str, Any]]]) -> Optional[str]:
    """제안 항목들이 «가장 많이» 요구하는 자산군(없으면 None).

    한 통의 제안에 국내주식과 코인이 섞여 올 수 있는데, 등록 대상은 계좌 «하나»다
    (`register_from_proposal` 의 자산군 정합 검사는 계좌 하나와 대조한다).
    그러면 어느 쪽이든 한쪽은 걸린다 — 그때 **더 많은 종목이 실제로 등록되는 쪽**을
    고른다. 동수면 배치에 «먼저 나온» 자산군으로 정한다(id 순서 같은 무관한 기준
    대신 항목 자체로 결정되도록 — 같은 배치는 늘 같은 결과다).

    항목이 없으면 None 이고, 그때 호출부는 종전 규칙(첫 running → 첫 인스턴스)을
    그대로 쓴다.
    """
    order: List[str] = []
    counts: Dict[str, int] = {}
    for it in items or []:
        if not isinstance(it, dict) or not it.get("code"):
            continue
        ac = _asset_class_of(it)
        if ac not in counts:
            counts[ac] = 0
            order.append(ac)
        counts[ac] += 1
    if not order:
        return None
    return max(order, key=lambda ac: (counts[ac], -order.index(ac)))


def instance_pick_for_asset_class(
    rows: List[Tuple[Any, Optional[str], Optional[str]]],
    asset_class: Optional[str],
) -> Optional[Any]:
    """(id, status, 계좌 자산군) 목록 → 이 자산군을 등록할 수 있는 계좌 id.

    ★왜 필요한가★ 종전에는 «첫 running → 없으면 첫 인스턴스» 였다 — 계좌 자산군을
    보지 않았다. 코인 계좌를 먼저 만들어 둔 고객에게 국내주식 제안이 가면 그 코인
    계좌로 해석돼, [예] 를 눌러도 자산군 정합 검사에 걸려 **한 건도 등록되지
    않았다**(주식 계좌를 실제로 가지고 있어도 id 가 뒤면 안 골랐다).

    고르는 순서(같은 순위 안에서는 id 오름차순 — 종전과 같은 결정성):
      1. 가동 중 + 자산군 일치        2. 가동 중 + 계좌 자산군이 비어 있음
      3. 그 외 + 자산군 일치          4. 그 외 + 계좌 자산군이 비어 있음
    자산군이 «비어 있는» 계좌를 후보에 넣는 것은 등록 검사가 그런 계좌를 실제로
    통과시키기 때문이다(`if inst_ac and asset_class != inst_ac`). 지어낸 관용이 아니다.

    자산군이 **어긋나는** 계좌는 후보가 아니다 — 골라 봐야 전부 실패한다.
    맞는 계좌가 하나도 없으면 None 이고, 그때 호출부는 종전 규칙으로 되돌아간다
    (없는 계좌를 만들어 내지 않는다 · 고객에게는 종전대로 ⛔ 고지가 먼저 간다).
    """
    if not asset_class:
        return None
    best_rank: Optional[int] = None
    best_iid: Optional[Any] = None
    for iid, status, inst_ac in rows or []:
        if inst_ac and str(inst_ac) != str(asset_class):
            continue
        running = str(status or "") == "running"
        exact = bool(inst_ac)
        rank = (0 if running else 2) + (0 if exact else 1)
        # rows 는 id 오름차순으로 들어온다 — 같은 순위면 «먼저 온 것»을 지킨다.
        if best_rank is None or rank < best_rank:
            best_rank = rank
            best_iid = iid
    return best_iid


def blocked_asset_classes(
    items: Optional[List[Dict[str, Any]]],
    primary_asset_class: Optional[str],
) -> List[str]:
    """배치 항목 중 «주 계좌로는 등록되지 않는» 자산군(배치에 먼저 나온 순).

    주 계좌 자산군이 비어 있으면 등록 검사 자체가 건너뛰어지므로
    (`if inst_ac and asset_class != inst_ac`) 막히는 자산군이 없다 → 빈 목록.
    """
    primary = str(primary_asset_class or "").strip()
    if not primary:
        return []
    out: List[str] = []
    for it in items or []:
        if not isinstance(it, dict) or not it.get("code"):
            continue
        ac = _asset_class_of(it)
        if ac != primary and ac not in out:
            out.append(ac)
    return out


def alt_instance_picks(
    rows: List[Tuple[Any, Optional[str], Optional[str]]],
    items: Optional[List[Dict[str, Any]]],
    primary_asset_class: Optional[str],
) -> Dict[str, Any]:
    """주 계좌로 못 받는 자산군 → 그 자산군을 «실제로 등록할 수 있는» 다른 계좌 id.

    ★왜 필요한가★ 국내주식과 코인이 섞인 배치는 계좌 하나로 다 못 받는다.
    종전에는 다수 쪽 자산군으로 계좌를 하나 잡고(`dominant_asset_class`), 소수 쪽
    종목은 ⛔ 로 «안 된다»고 알리기만 했다 — **고객이 그 자산군 계좌를 실제로
    가지고 있어도** 마찬가지였다. [예] 를 눌러도 그 종목들은 한 건도 안 들어갔다.

    계좌 고르기는 `instance_pick_for_asset_class` 한 벌을 그대로 쓴다 — 주 계좌를
    고른 규칙과 갈리면 안 된다. 주 계좌 자신은 후보에서 빠진다(같은 계좌를 두 번
    쓰면 자산군 검사에 다시 걸린다).

    ★없는 계좌를 만들어 내지 않는다(§178)★ 맞는 계좌가 없는 자산군은 **키 자체가
    없다** — 그 종목들은 종전대로 ⛔ 로 알리고 등록도 종전 그대로다.
    """
    out: Dict[str, Any] = {}
    for ac in blocked_asset_classes(items, primary_asset_class):
        picked = instance_pick_for_asset_class(rows, ac)
        if picked is not None:
            out[ac] = picked
    return out


def batch_item_instance_id(
    item: Dict[str, Any],
    primary_instance_id: Any,
    primary_asset_class: Optional[str],
    alt_instances: Optional[Dict[str, Any]] = None,
) -> Any:
    """배치의 이 종목을 «어느 계좌에» 등록할지. 기본은 주 계좌 그대로.

    주 계좌 자산군과 어긋나고, 그 자산군을 받을 다른 계좌를 미리 잡아 뒀을
    때만 그 계좌로 보낸다. `alt_instances` 를 안 주면 동작이 종전과 한 글자도
    다르지 않다.
    """
    primary = str(primary_asset_class or "").strip()
    if not primary or not alt_instances or not isinstance(item, dict):
        return primary_instance_id
    ac = _asset_class_of(item)
    if ac == primary:
        return primary_instance_id
    return alt_instances.get(ac, primary_instance_id)


# ★계좌를 부르는 말은 한 벌이다★ 발송 메시지(`_target_account_lines`·
#   `batch_target_lines`)와 결과 메시지(`batch_item_account_name`)가 같은 계좌를
#   다르게 부르면 고객은 같은 계좌인지 알 수 없다. 꼬리표 글자를 여기 한 곳에 둔다.
MOCK_ACCOUNT_TAG = " · 모의투자"


def account_display_name(name: Optional[str], is_mock: Optional[bool]) -> str:
    """계좌를 부르는 이름. 모의투자 계좌면 발송 메시지와 **같은 꼬리표**를 붙인다.

    ★왜★ 고객이 실계좌와 모의계좌를 둘 다 가지고 이름이 비슷하면(«업비트 계좌»),
    결과 메시지가 이름만 적을 때 **전략이 실계좌로 갔는지 모의로 갔는지** 알 수 없다.
    시스템 트레이딩에서 그건 돈이 실제로 나가는지의 문제다.

    ★모르면 아무 말도 하지 않는다(§178)★ `is_mock` 이 `None`(= 안 실어 준
    예전 제안)이면 꼬리표를 붙이지 않는다 — 실계좌라고 단정하는 것이 아니다.
    이름이 비면 빈 문자열이고, 부르는 쪽은 그때 계좌를 말하지 않는다.
    """
    n = str(name or "").strip()
    if not n:
        return ""
    return f"{n}{MOCK_ACCOUNT_TAG}" if is_mock else n


def batch_item_account_name(
    item: Dict[str, Any],
    primary_asset_class: Optional[str],
    primary_account_name: Optional[str],
    alt_targets: Optional[Dict[str, Dict[str, Any]]] = None,
    primary_is_mock: Optional[bool] = None,
) -> str:
    """배치의 이 종목이 «실제로 들어가는» 계좌 이름. 모르면 빈 문자열.

    ★계좌 고르기와 같은 판정을 쓴다★ 어느 계좌로 가는지는
    `batch_item_instance_id` 가 정한다 — 이 함수는 그 판정과 **같은 갈래**로
    이름만 고른다(주 계좌 자산군과 같으면 주 계좌, 어긋나고 그 자산군을 받아 줄
    계좌를 미리 잡아 뒀으면 그 계좌). 갈리면 결과 메시지가 «들어가지 않은 계좌»를
    가리키게 된다.

    ★모르면 지어내지 않는다(§178)★ 계좌 이름을 못 읽었으면 빈 문자열이다 —
    부르는 쪽은 그때 계좌를 말하지 않는다.

    ★발송 메시지와 «같은 말»로 부른다★ 모의투자 계좌면 발송이 붙이던 꼬리표
    (`MOCK_ACCOUNT_TAG`)를 그대로 붙인다 — 이름이 비슷한 실계좌·모의계좌를 둘 다
    가진 고객은, 이름만 적힌 결과로는 전략이 어디로 갔는지 알 수 없었다.
    `primary_is_mock` 을 안 주면(예전에 보낸 pending 배치엔 그 값이 없다) 주 계좌
    꼬리표는 붙지 않는다 — 실계좌라고 단정하지 않는다. 보조 계좌의 모의 여부는
    발송 시점에 이미 `alt_targets` 에 실려 있다.
    """
    primary = account_display_name(primary_account_name, primary_is_mock)
    pac = str(primary_asset_class or "").strip()
    if not pac or not alt_targets or not isinstance(item, dict):
        return primary
    ac = _asset_class_of(item)
    if ac == pac:
        return primary
    tgt = alt_targets.get(ac)
    if not isinstance(tgt, dict):
        # 보조 계좌가 없다 → 종전대로 주 계좌로 간다(`batch_item_instance_id` 와 같다).
        return primary
    return account_display_name(tgt.get("name"), tgt.get("is_mock"))


def resolve_master_target(
    db: Session,
    chat_id: str,
    asset_class: Optional[str] = None,
) -> Tuple[Optional[User], Optional[TradingInstance]]:
    """chat_id → (마스터 유저, 첫 활성 인스턴스).

    현재 정책(단일 관리자):
      - telegram_chat_id 가 이 chat_id 인 유저 우선.
      - 없으면 첫 is_admin 유저.
    인스턴스 선택: status='running' 우선 → 없으면 아무 인스턴스 첫 번째.
    TODO(후속): 다중 사용자 매핑.

    `asset_class` 를 주면 **그 자산군을 실제로 등록할 수 있는 계좌**를 먼저 고른다
    (`instance_pick_for_asset_class`). 맞는 계좌가 없으면 위 종전 규칙 그대로다.
    주지 않으면 동작이 종전과 **한 글자도 다르지 않다**.
    """
    user = (
        db.query(User)
        .filter(User.telegram_chat_id == str(chat_id), User.is_active == True)  # noqa: E712
        .first()
    )
    if user is None:
        user = (
            db.query(User)
            .filter(User.is_admin == True, User.is_active == True)  # noqa: E712
            .order_by(User.id.asc())
            .first()
        )
    if user is None:
        return None, None

    inst = None
    if asset_class:
        # 이 자산군을 실제로 등록할 수 있는 계좌를 먼저 찾는다.
        # 조회가 실패해도 발송/등록을 막지 않는다 — 아래 종전 규칙으로 되돌아간다.
        try:
            rows = (
                db.query(TradingInstance)
                .filter(TradingInstance.user_id == user.id)
                .order_by(TradingInstance.id.asc())
                .all()
            )
            picked = instance_pick_for_asset_class(
                [(r.id, getattr(r, "status", None), getattr(r, "asset_class", None)) for r in rows],
                asset_class,
            )
            if picked is not None:
                inst = next((r for r in rows if r.id == picked), None)
        except Exception as exc:  # noqa: BLE001
            logger.warning(
                "[proposal-bot] 자산군 계좌 조회 실패 uid=%s ac=%s: %s", user.id, asset_class, exc
            )
            inst = None

    if inst is None:
        inst = (
            db.query(TradingInstance)
            .filter(TradingInstance.user_id == user.id, TradingInstance.status == "running")
            .order_by(TradingInstance.id.asc())
            .first()
        )
    if inst is None:
        inst = (
            db.query(TradingInstance)
            .filter(TradingInstance.user_id == user.id)
            .order_by(TradingInstance.id.asc())
            .first()
        )
    return user, inst


def _user_linked_chat_id(user_id: Optional[int]) -> Optional[str]:
    """특정 user 의 연결된 telegram_chat_id 를 반환(없으면 None).

    제안 발송 시 대상 사용자 본인 텔레그램으로 보내기 위한 조회.
    """
    if user_id is None:
        return None
    db = SessionLocal()
    try:
        u = (
            db.query(User)
            .filter(User.id == user_id, User.is_active == True)  # noqa: E712
            .first()
        )
        cid = getattr(u, "telegram_chat_id", None) if u else None
        return str(cid) if cid else None
    except Exception as exc:  # noqa: BLE001
        logger.warning("[proposal-bot] 대상 chat_id 조회 실패 uid=%s: %s", user_id, exc)
        return None
    finally:
        db.close()


# ── 메시지 포맷 ────────────────────────────────────────────────────────────────

def _fmt_proposal_text(
    item: Dict[str, Any],
    target_lines: Optional[List[str]] = None,
) -> str:
    """AI 포착 종목 1건 → 텔레그램 메시지(HTML).

    `target_lines` 가 없으면 종전 문구와 **한 글자도 다르지 않다**.
    """
    name = item.get("name") or item.get("code") or "?"
    code = item.get("code") or ""
    sug = item.get("suggested") or {}
    drop = sug.get("drop_pct")
    tiers = sug.get("tiers")
    mult = sug.get("multiplier")
    tp = sug.get("take_profit_pct")
    sl = sug.get("stop_loss_pct")
    reason = item.get("reason") or ""
    score = item.get("score")

    # 문구: "AI 포착 — {종목} · -{drop}% {tiers}차 {mult}배 · 목표 {tp}% / 손절 {sl}% · 전략매매 등록하시겠습니까?"
    # ★HTML 이스케이프★ 종목명(OCR)·근거·수치는 우리가 고른 글자가 아니다.
    # `<`·`&` 가 섞이면 텔레그램이 400(can't parse entities)을 내고 **제안 자체가
    # 발송되지 않는다**(로그만 남는다) — 결과 메시지보다 앞단이라 더 크게 막힌다.
    line1 = (
        f"🤖 <b>AI 포착</b> — <b>{_escv(name)}</b> <code>{_escv(code)}</code>\n"
        f"· 하락 -{_escv(drop)}% · {_escv(tiers)}차 · {_escv(mult)}배\n"
        f"· 목표 +{_escv(tp)}% / 손절 -{_escv(sl)}%"
    )
    if score is not None:
        line1 += f"  (신호 {_escv(score)})"
    body = f"{line1}\n"
    if reason:
        body += f"· 근거: {_escv(reason)}\n"
    for line in (target_lines or []):
        body += f"{line}\n"
    body += "\n<b>전략매매(예약)로 등록하시겠습니까?</b>\n"
    body += "<i>ℹ️ 매수추천 아님 · 투자책임 본인 (§178)</i>"
    return body


def _keyboard(proposal_id: str) -> dict:
    """callback_data: 64바이트 제한 → 'sched:{id}:y' / 'sched:{id}:n' (짧게)."""
    return {
        "inline_keyboard": [
            [
                {"text": "✅ 예", "callback_data": f"sched:{proposal_id}:y"},
                {"text": "❌ 아니오", "callback_data": f"sched:{proposal_id}:n"},
            ]
        ]
    }


def _batch_keyboard(proposal_id: str) -> dict:
    """배치용 callback_data — 'sbatch:{id}:y' / 'sbatch:{id}:n' (id=8hex → ~18바이트, 64B 준수)."""
    return {
        "inline_keyboard": [
            [
                {"text": "✅ 예", "callback_data": f"sbatch:{proposal_id}:y"},
                {"text": "❌ 아니오", "callback_data": f"sbatch:{proposal_id}:n"},
            ]
        ]
    }


#: 자산군 → 고객에게 적는 이름. ★앱(PC·폰)의 `assetClassLabel.ts` 와 같은 표다★
#: 텔레그램이 계좌를 앱과 다르게 부르면 고객은 같은 계좌인지 알 수 없다.
ASSET_CLASS_NAMES: Dict[str, str] = {
    "stock": "국내주식",
    "us_stock": "해외주식",
    "crypto": "코인 KR",
    "spot": "코인 현물",
    "futures": "코인 선물",
    "kr_futures": "국내 선물",
    "kr_options": "국내 옵션",
}


def _asset_class_name(ac: Any) -> str:
    """모르는 자산군은 '기타'로 뭉개지 않고 내부 코드를 그대로 적는다(§178)."""
    key = str(ac or "").strip()
    if not key:
        return ""
    return ASSET_CLASS_NAMES.get(key.lower(), key)


#: 텔레그램 `answerCallbackQuery.text` 상한(공식 문서값). 넘기면 400 이 나고
#: **팝업이 아예 안 뜬다** — 길다고 잘라서 보여 주지 않는다.
# 텔레그램 sendMessage 본문 상한(4,096자). 넘기면 400 이 나고 메시지가 **통째로**
# 안 간다 — 고객은 제안이 온 줄도 모른다.
TG_TEXT_LIMIT = 4096

TOAST_MAX_LEN = 200

#: 예상 못 한 실패에 고객에게 하는 말. ★없는 원인을 지어내지 않는다(§178)★
GENERIC_REGISTER_FAILURE = (
    "지금은 등록하지 못했습니다 — 서버에서 처리하다 문제가 생겼습니다. "
    "잠시 후 [예] 를 다시 눌러 주세요."
)


class ProposalRegisterError(ValueError):
    """등록 경로가 **고객에게 설명하려고** 던지는 실패.

    이 예외의 문구만 고객 화면에 그대로 나간다. `float()`/DB/네트워크가 내는
    예외는 우리가 고른 문장이 아니므로 여기 해당하지 않는다.
    `ValueError` 를 상속해 종전에 `except ValueError` 로 잡던 자리를 깨지 않는다.
    """


def _esc(text: Any) -> str:
    """parse_mode=HTML 로 보내는 자리에 넣기 전 이스케이프.

    ★왜★ `editMessageText` 는 HTML 파싱이라 `<`·`&` 가 섞이면 텔레그램이
    400(can't parse entities)을 내고 **메시지가 한 글자도 안 바뀐다.** 그러면
    고객 화면엔 [예]/[아니오] 버튼이 그대로 남아 **아무 일도 안 일어난 것처럼**
    보인다. 종목명(OCR)·실패 사유(예외 문구)는 우리가 고른 글자가 아니다.
    """
    return _html.escape("" if text is None else str(text), quote=False)


def _escv(value: Any) -> str:
    """값을 «있는 그대로» 문자열로 만든 뒤 이스케이프한다.

    `_esc` 는 None 을 빈 문자열로 바꾸지만(사유·이름 자리에선 그게 맞다),
    제안 «발송» 문구는 종전과 한 글자도 달라지면 안 된다 — 값이 비어 있으면
    종전대로 `None` 이 찍힌다. 바꾸는 것은 `<`·`&` 뿐이다.
    """
    return _html.escape(str(value), quote=False)


def _clamp_toast(text: str) -> str:
    """토스트를 상한 안으로 줄인다 — 넘치면 팝업이 통째로 안 뜨기 때문이다."""
    t = str(text or "")
    if len(t) <= TOAST_MAX_LEN:
        return t
    return t[: TOAST_MAX_LEN - 1] + "…"


def registration_failure_message(exc: BaseException) -> str:
    """등록 실패 예외 → 고객에게 그대로 보여도 되는 한 문장.

    ★고친 것★ 종전엔 `str(exc)` 를 그대로 텔레그램에 실었다. 등록 경로가 스스로
    낸 안내문은 한국어라 괜찮았지만, DB·네트워크 예외는
    「(psycopg2.OperationalError) … [SQL: INSERT INTO scheduled_strategies …]」
    같은 **개발자 문장**이 고객 채팅방으로 나갔다. 그 문장은 보통 200자를 넘고
    `<`/`&` 를 품어 토스트(200자 상한)도 메시지 편집(HTML 파싱)도 **둘 다 400 으로
    실패** — 고객은 [예] 를 눌러도 아무 반응 없는 화면을 봤다.

    판단은 **예외 종류**로 한다(문구를 뒤져 짐작하지 않는다).
    """
    if isinstance(exc, ProposalRegisterError):
        msg = str(exc).strip()
        if msg:
            return msg
    return GENERIC_REGISTER_FAILURE


#: 계좌가 **하나도 없을** 때 적는 줄(조각 ⓐ-3ᵖ³²).
#:
#: ★왜 따로 있나 — 2026-09-07 실측. 추측 0건, 소스로 셌다★
#:   · `send_proposals`·`send_batch_proposal` 은 `resolve_master_target` 으로 계좌를
#:     잡는데, 고객에게 `TradingInstance` 가 **한 행도 없으면** `inst` 가 `None` 이라
#:     `resolved_iid` 가 `None` 으로 남는다(가입만 하고 계좌를 아직 안 만든 고객).
#:   · 그때 이름이 비어 종전 문구 「[예] 를 누를 때 **기본 계좌로 정해집니다**」가
#:     나갔다 — 그런데 [예] 를 누르면 `register_from_proposal` 이
#:     「등록할 활성 인스턴스가 없습니다」로 **거절한다.** 즉 있지도 않은 «기본 계좌»를
#:     약속하는 줄이었다(§178: 없는 것을 있는 것처럼 말하지 않는다).
#:
#: ★그래도 «누르면 실패한다»고 단정하지 않는다★ 발송과 클릭 사이에 고객이 앱에서
#: 계좌를 만들면 `register_from_proposal` 이 그때 다시 잡아 등록에 성공한다
#: (`uid is None or iid is None` 갈래). 그래서 **잰 사실**(지금 계좌가 0개다)과
#: **할 일**(먼저 만들어라)만 적는다.
NO_ACCOUNT_TARGET_LINE = (
    "· 대상 계좌: <b>없습니다</b> — 지금 등록할 계좌가 하나도 없습니다. "
    "앱에서 계좌를 먼저 만든 뒤 [예] 를 눌러 주세요."
)


def _target_account_lines(
    instance_name: Optional[str],
    instance_asset_class: Optional[str],
    is_mock: Optional[bool],
    has_account: Optional[bool] = None,
) -> List[str]:
    """《어느 계좌에》를 적는 머리줄 — 단건·배치가 **한 벌**로 쓴다.

    텔레그램이 같은 계좌를 두 가지로 부르면 고객은 같은 것인지 알 수 없다.

    ★모르는 것은 적지 않는다(§178)★ 계좌를 못 잡았으면 이름을 지어내지
    않고 '누를 때 정해진다'고만 말한다.

    ★«이름을 모른다» 와 «계좌가 없다» 는 다른 사실이다(조각 ⓐ-3ᵖ³²)★
    `has_account=False` 는 발송 시점에 계좌를 **하나도 못 잡았다**는 뜻이고
    (`resolved_iid is None`), 그때만 `NO_ACCOUNT_TARGET_LINE` 을 쓴다.
    `has_account=True` 인데 이름이 비는 경우는 계좌는 있고 **이름 조회만
    실패한** 것이라 종전 문구가 여전히 참이다. `None`(= 안 알려 준 호출부)이면
    동작이 종전과 한 글자도 다르지 않다.
    """
    name = str(instance_name or "").strip()
    if not name:
        if has_account is False:
            return [NO_ACCOUNT_TARGET_LINE]
        return ["· 대상 계좌: <b>아직 정해지지 않았습니다</b> — [예] 를 누를 때 기본 계좌로 정해집니다."]

    label = _asset_class_name(instance_asset_class)
    head = f"· 대상 계좌: <b>{_escv(name)}</b>"
    if label:
        head += f" · {_escv(label)}"
    if is_mock:
        head += MOCK_ACCOUNT_TAG
    return [head]


def proposal_target_lines(
    item: Dict[str, Any],
    instance_name: Optional[str] = None,
    instance_asset_class: Optional[str] = None,
    is_mock: Optional[bool] = None,
    has_account: Optional[bool] = None,
) -> List[str]:
    """단건 제안 메시지에 붙일 《어느 계좌에 등록되는가》 줄.

    ★왜 필요한가★ 단건 제안도 배치와 똑같이 `register_from_proposal` 을 타고,
    그 안의 자산군 정합 검사(`inst_ac and asset_class != inst_ac`)에 걸리면
    **등록되지 않는다.** 제안 항목은 항상 stock|crypto 로만 해석되므로
    (`_asset_class_of`), 국내 선물·옵션·해외주식·코인선물 계좌를 쓰는 고객은
    [예] 를 누른 뒤에야 실패를 알았다. 배치는 `9fb0811fc` 에서 닫았고
    단건만 남아 있었다.

    ★넘겨 말하지 않는다★ 계좌 자산군이 비면 백엔드 정합 검사 자체가
    건너뛰어지므로 막힌다고 말하지 않는다.
    """
    inst_ac = str(instance_asset_class or "").strip()
    lines = _target_account_lines(instance_name, inst_ac, is_mock, has_account)

    if not str(instance_name or "").strip() or not inst_ac or not isinstance(item, dict):
        return lines

    item_ac = _asset_class_of(item)
    if item_ac == inst_ac:
        return lines

    label = _asset_class_name(inst_ac)
    want = _asset_class_name(item_ac)
    lines.append(
        f"⛔ 이 계좌에는 <b>등록되지 않습니다</b> — {_escv(want)} 종목인데 "
        f"계좌는 {_escv(label or inst_ac)}입니다. {_escv(want)} 계좌에서 다시 받아 주세요."
    )
    return lines


def batch_target_lines(
    items: List[Dict[str, Any]],
    instance_name: Optional[str] = None,
    instance_asset_class: Optional[str] = None,
    is_mock: Optional[bool] = None,
    alt_targets: Optional[Dict[str, Dict[str, Any]]] = None,
    has_account: Optional[bool] = None,
) -> List[str]:
    """배치 확인 메시지에 붙일 «어느 계좌에 등록되는가» 줄.

    ★왜 필요한가★ 종전 배치 메시지는 종목만 적었다. 인스턴스를 여러 개 쓰는
    고객은 [예] 를 누를 때 **어느 계좌로 가는지 몰랐고**, 국내 선물·옵션·해외주식
    계좌였다면 자산군 정합 검사(`register_from_proposal`)에 전부 걸려
    **한 건도 등록되지 않는데** 그 사실을 누른 뒤에야 알았다.

    ★누르기 전에 말한다★ 배치 항목의 자산군은 항상 stock|crypto 다
    (`_asset_class_of`). 계좌 자산군과 대조해 **등록되지 않을 것을 미리** 적는다.

    ★모르는 것은 적지 않는다(§178)★ 계좌를 못 잡았으면 이름을 지어내지 않고
    '누를 때 정해진다'고만 말한다. 계좌 자산군이 비어 있으면 정합 검사 자체가
    건너뛰어지므로(`inst_ac` falsy) 막힌다고 말하지 않는다.

    ★`alt_targets` 는 «실제로 그리로 등록된다»는 뜻이다★ 주 계좌로 못 받는
    자산군을 받아 줄 다른 계좌를 미리 잡아 뒀을 때만 준다(`alt_instance_picks`).
    등록도 같은 판정을 쓴다(`batch_item_instance_id`) — 여기서 «등록됩니다»라고
    적은 종목은 [예] 를 누르면 실제로 그 계좌에 들어간다. 안 주면 문구가
    종전과 한 글자도 다르지 않다.
    """
    inst_ac = str(instance_asset_class or "").strip()
    lines = _target_account_lines(instance_name, inst_ac, is_mock, has_account)

    if not str(instance_name or "").strip() or not inst_ac or not items:
        return lines

    label = _asset_class_name(inst_ac)

    blocked = [it for it in items if _asset_class_of(it) != inst_ac]
    if not blocked:
        return lines

    # 다른 계좌가 받아 주는 것과, 정말로 갈 곳이 없는 것을 섞어 말하지 않는다.
    routed_acs = [ac for ac in blocked_asset_classes(items, inst_ac) if (alt_targets or {}).get(ac)]
    for ac in routed_acs:
        group = [it for it in blocked if _asset_class_of(it) == ac]
        tgt = (alt_targets or {})[ac]
        head = f"↪️ 이 중 <b>{len(group)}개</b>({_escv(_asset_class_name(ac) or ac)})는 "
        head += f"<b>{_escv(str(tgt.get('name') or '').strip())}</b> 계좌에 등록됩니다"
        if tgt.get("is_mock"):
            head += MOCK_ACCOUNT_TAG
        names = ", ".join(_escv(it.get("name") or it.get("code") or "?") for it in group[:12])
        lines.append(f"{head} — {names}")

    blocked = [it for it in blocked if _asset_class_of(it) not in routed_acs]
    if not blocked:
        return lines

    want = ", ".join(sorted({_asset_class_name(_asset_class_of(it)) for it in blocked}))
    if len(blocked) == len(items):
        lines.append(
            f"⛔ 이 계좌에는 <b>한 건도 등록되지 않습니다</b> — 종목은 {_escv(want)}인데 "
            f"계좌는 {_escv(label or inst_ac)}입니다. {_escv(want)} 계좌에서 다시 받아 주세요."
        )
    else:
        names = ", ".join(
            _escv(it.get("name") or it.get("code") or "?") for it in blocked[:12]
        )
        lines.append(
            f"⚠️ 이 중 <b>{len(blocked)}개</b>는 등록되지 않습니다({_escv(want)} 종목이라 "
            f"{_escv(label or inst_ac)} 계좌와 맞지 않습니다) — {names}"
        )
    return lines


def _batch_item_line(it: Dict[str, Any]) -> str:
    """배치 메시지의 종목 한 줄.

    ★HTML 이스케이프★ 한 종목의 이름만 `<` 를 품어도 배치 메시지 전체가
    발송되지 않는다 — 고객은 제안이 온 줄도 모른다.
    """
    name = it.get("name") or it.get("code") or "?"
    code = it.get("code") or ""
    sug = it.get("suggested") or {}
    drop = sug.get("drop_pct")
    tiers = sug.get("tiers")
    mult = sug.get("multiplier")
    tp = sug.get("take_profit_pct")
    sl = sug.get("stop_loss_pct")
    return (
        f"• <b>{_escv(name)}</b> <code>{_escv(code)}</code> — "
        f"-{_escv(drop)}% · {_escv(tiers)}차 · {_escv(mult)}배 · "
        f"목표 +{_escv(tp)}% / 손절 -{_escv(sl)}%"
    )


def _fmt_batch_text(
    items: List[Dict[str, Any]],
    target_lines: Optional[List[str]] = None,
) -> str:
    """AI 인식 다종목 → 텔레그램 배치 메시지(HTML). "N개 전부 등록하시겠습니까?".

    `target_lines` 가 없으면 종전 문구와 **한 글자도 다르지 않다**(기존 테스트가 못박는다).
    ★길이 상한은 여기서 보지 않는다★ 실제 발송 경로는 `_fmt_batch_texts` 를 쓴다.
    """
    n = len(items)
    lines = [f"🤖 <b>AI 전략종목 {n}개 인식</b> — 전부 등록하시겠습니까?"]
    lines += list(target_lines or [])
    lines.append("")
    for it in items:
        lines.append(_batch_item_line(it))
    lines.append("")
    lines.append("<i>ℹ️ 매수추천 아님 · 투자책임 본인 (§178)</i>")
    return "\n".join(lines)


def _fmt_batch_texts(
    items: List[Dict[str, Any]],
    target_lines: Optional[List[str]] = None,
) -> List[str]:
    """배치 메시지를 **텔레그램 상한(4,096자)을 넘지 않는 조각들**로 나눈다.

    ★왜 필요한가★ `_fmt_batch_text` 는 종목 수만큼 줄이 늘어나는데 **아무 데서도
    자르지 않았다.** 넘치면 sendMessage 가 400(can't parse / too long)을 내고
    `_tg_post` 는 warning 만 남긴다 → **제안이 통째로 안 간다.** 고객은 제안이 온
    줄도 모른다. (실측: 종목 한 줄이 약 73자 → 55종목 부근에서 넘친다.)

    ★자르지 않고 나눈다(§178)★ 상한을 이유로 종목을 «빼 놓고» 전부인 척하지 않는다.
    한 조각에 다 안 들어가면 조각을 늘리고, 조각마다 `(i/K)` 로 이어짐을 밝힌다.
    한 조각에 들어가면 반환값은 **한 건이고 종전 문구와 한 글자도 다르지 않다.**

    ★상한은 «날것» 길이로 잰다★ 텔레그램은 태그를 걷어낸 뒤의 길이를 보므로
    날것 길이가 상한 이하면 반드시 통과한다 — 틀려도 보수적인 쪽으로만 틀린다.
    """
    single = _fmt_batch_text(items, target_lines)
    if len(single) <= TG_TEXT_LIMIT:
        return [single]

    n = len(items)
    head = list(target_lines or [])
    item_lines = [_batch_item_line(it) for it in items]

    def _render(chunk: List[str], idx: int, total: int) -> str:
        if idx == 0:
            lines = [
                f"🤖 <b>AI 전략종목 {n}개 인식</b> — 전부 등록하시겠습니까? (1/{total})"
            ]
            lines += head
        else:
            lines = [f"🤖 <b>AI 전략종목 {n}개 인식</b> — 목록 계속 ({idx + 1}/{total})"]
        lines.append("")
        lines += chunk
        lines.append("")
        if idx + 1 < total:
            lines.append(f"<i>… 목록이 이어집니다 ({idx + 2}/{total})</i>")
        else:
            lines.append(
                "<i>ℹ️ 매수추천 아님 · 투자책임 본인 (§178) · 아래에서 한 번에 결정합니다</i>"
            )
        return "\n".join(lines)

    # 조각 수를 1씩 늘려 가며 «모든» 조각이 상한 이하가 되는 최소 K 를 찾는다.
    # (첫 조각만 대상 계좌 줄을 이고 있어 조각마다 머리 길이가 다르다.)
    for total in range(2, n + 1):
        per = -(-n // total)  # 올림 나눗셈
        chunks = [item_lines[i:i + per] for i in range(0, n, per)]
        rendered = [_render(c, i, len(chunks)) for i, c in enumerate(chunks)]
        if all(len(t) <= TG_TEXT_LIMIT for t in rendered):
            return rendered

    # 종목 한 줄 자체가 상한을 넘는 극단(이름이 비정상적으로 긴 경우).
    # 그래도 «빼지» 않는다 — 한 종목씩 보낸다. 그래도 넘치면 발송부가 정직하게 실패한다.
    return [_render([ln], i, n) for i, ln in enumerate(item_lines)]


# 나눠 보낸 «앞» 조각에 덧붙이는 결정 표시. [예]/[아니오] 는 마지막 조각에만
# 붙어 있어, 결정한 뒤에도 앞 조각은 「전부 등록하시겠습니까?」인 채 남는다.
PART_NOTE_DONE = "✅ 이 목록은 처리했습니다 — 결과는 마지막 조각에 있습니다."
PART_NOTE_CANCELLED = "❌ 이 목록의 일괄 등록은 취소했습니다."
PART_NOTE_EXPIRED = "⌛ 이 목록은 만료됐습니다 — 아무것도 등록되지 않았습니다."

_CONT_LINE_PREFIX = "<i>… 목록이 이어집니다"


def append_part_note(text: str, note: str) -> Optional[str]:
    """앞 조각 본문 끝에 결정 표시 한 줄을 덧붙인 새 본문. 못 붙이면 None.

    ★목록을 지우지 않는다★ 고객이 나중에 다시 봤을 때 어떤 종목이었는지는
    그대로 남아야 한다 — 덧붙이기만 한다.
    ★상한(4,096자)을 넘기지 않는다★ 넘기면 editMessageText 가 400 을 내고
    앞 조각은 «그대로» 남는다(고치려다 아무것도 못 고치는 셈). 넘칠 때는
    이미 뜻을 잃은 「… 목록이 이어집니다」 줄을 그 자리에 대신 놓는다.
    그래도 안 들어가면 None — 종목 줄을 잘라 내면서까지 붙이지 않는다.
    """
    if not text or not note:
        return None
    line = f"<i>{note}</i>"
    joined = f"{text}\n{line}"
    if len(joined) <= TG_TEXT_LIMIT:
        return joined
    lines = text.split("\n")
    if lines and lines[-1].startswith(_CONT_LINE_PREFIX):
        joined = "\n".join(lines[:-1] + [line])
        if len(joined) <= TG_TEXT_LIMIT:
            return joined
    return None


def _split_by_account(
    rows: List[Dict[str, Any]],
) -> Optional[List[Tuple[str, List[Dict[str, Any]]]]]:
    """항목을 «들어간(들어가려던) 계좌» 별로 묶는다. 갈라 적을 수 없으면 None.

    갈라 적는 것은 계좌가 **둘 이상**이고 그 **이름을 전부 알 때**뿐이다.
    하나라도 모르면 None 을 돌려 부르는 쪽이 종전 문구를 쓰게 한다 —
    모르는 계좌 이름을 지어내지 않는다(§178).
    """
    groups: List[Tuple[str, List[Dict[str, Any]]]] = []
    for r in rows:
        acct = str(r.get("account") or "").strip() if isinstance(r, dict) else ""
        for name, bucket in groups:
            if name == acct:
                bucket.append(r)
                break
        else:
            groups.append((acct, [r]))
    if len(groups) < 2 or any(not name for name, _ in groups):
        return None
    return groups


def _registered_lines(registered: List[Dict[str, Any]]) -> List[str]:
    """· 등록: … 줄. 한 배치가 «두 계좌» 에 나눠 들어갔으면 계좌별로 갈라 적는다.

    ★왜★ 섞인 배치는 소수 쪽 자산군을 «그 자산군 계좌» 로 보낸다
    (`batch_item_instance_id`). 그런데 결과 문구는 종목만 줄지어 적었다 —
    고객은 어느 종목이 어느 계좌에서 감시되는지 알 방법이 없어 계좌마다
    열어 보며 찾아야 했다. 발송 메시지는 이미 «어느 계좌에 들어간다»를
    적어 둔 터라, 결과만 그것을 안 말하고 있었다.

    ★나뉘지 않은 배치는 종전과 한 글자도 다르지 않다★ 계좌 이름을 모르거나
    (조회 실패·예전 제안) 모두 같은 계좌로 갔으면 종전 문구 그대로 적는다 —
    모르는 계좌 이름을 지어내지 않는다(§178).
    """
    groups = _split_by_account(registered)

    def _names(rows: List[Dict[str, Any]]) -> str:
        return ", ".join(_esc(r.get("name")) for r in rows[:12])

    if groups is None:
        return [f"· 등록: {_names(registered)}"]
    return [
        f"· <b>{_esc(name)}</b>에 등록: {_names(rows)}"
        for name, rows in groups
    ]


def _fail_block(rows: List[Dict[str, Any]], account: str) -> List[str]:
    """제외 줄 한 덩어리. `account` 가 있으면 «어느 계좌에서» 걸렸는지 먼저 적는다.

    사유가 하나면 종목마다 같은 문장을 N번 적지 않고 한 번만 적는다 —
    그래야 무엇을 고쳐야 다시 되는지가 읽힌다.
    """
    n = len(rows)
    where = f"<b>{_esc(account)}</b>에서 " if account else ""
    reasons = {str(f.get("error") or "") for f in rows}
    if len(reasons) == 1 and n > 1:
        names = ", ".join(_esc(f.get("name")) for f in rows[:12])
        return [f"· {where}제외 {n}개 — {_esc(reasons.pop())}", f"· 대상: {names}"]
    fnames = ", ".join(
        f"{_esc(f.get('name'))}({_esc(f.get('error'))})" for f in rows[:8]
    )
    return [f"· {where}제외 {n}개: {fnames}"]


def _failed_lines(failed: List[Dict[str, Any]]) -> List[str]:
    """· 제외 … 줄. 한 배치가 «두 계좌» 로 갈라 들어갔으면 계좌별로 갈라 적는다.

    ★왜★ 섞인 배치는 소수 쪽 자산군을 «그 자산군 계좌» 로 보낸다
    (`batch_item_instance_id`). 등록된 쪽은 이미 계좌를 갈라 적는데
    (`_registered_lines`), 제외된 쪽은 「· 제외 2개 — 이 계좌는 …」처럼
    **어느 계좌를 말하는지 안 적었다** — 계좌가 둘인 배치에서 고객은 무엇을
    고쳐야 다시 되는지 알 수 없었다(어느 계좌를 연동해야 하는지가 사유의 핵심이다).

    ★갈리지 않은 배치는 종전과 한 글자도 다르지 않다★ 계좌 이름을 모르거나
    (조회 실패·예전 제안) 모두 같은 계좌에서 걸렸으면 종전 문구 그대로다 —
    모르는 계좌 이름을 지어내지 않는다(§178).
    """
    if not failed:
        return []
    groups = _split_by_account(failed)
    if groups is None:
        return _fail_block(failed, "")
    lines: List[str] = []
    for name, rows in groups:
        lines += _fail_block(rows, name)
    return lines


def _registered_venue_lines(registered: List[Dict[str, Any]]) -> List[str]:
    """등록된 국내주식이 «몇 시까지» 주문을 내는지 한 줄. 없으면 빈 목록.

    ★왜 결과 메시지에도 적는가★ 시간표는 [예] 를 누르기 **전** 확인 메시지에만
    적혀 있었다(`proposal_venue_lines`). 그런데 배치가 여러 조각으로 나뉜어 가면
    앞 조각의 확인 메시지는 다음 조각이 올 때 덮인다(`_close_earlier_parts`) —
    그 뒤로 고객은 자기가 무슨 시간표로 등록했는지 **채팅방에서 되짚을 길이
    없었다**. 결과 메시지는 덮이지 않는다.

    ★국내주식이 한 건도 «등록되지» 않았으면 한 글자도 안 적는다★ 코인만 들어간
    배치에 이 줄을 적으면 없는 장을 열어 주는 셌이다. 국내주식이 전부 제외된
    배치도 마찬가지다 — 등록된 행에만 `venue` 키가 실린다
    (`register_batch_from_proposal`).

    ★갈린 값은 지어내지 않는다★ 한 배치의 국내주식은 모두 같은 `venue` 로 가지만
    (`proposal_item_venue`), 혹시 갈리면 한쪽만 적어 거짓이 되느니 안 적는다(§178).
    """
    vs = [str(r.get("venue")) for r in registered if r.get("venue")]
    if not vs or any(v != vs[0] for v in vs):
        return []
    line = venue_hours_line(vs[0])
    return [line] if line else []


def registered_strategy_venue_line(strat: Any) -> Optional[str]:
    """등록된 «한 건» 의 전략 행 → «몇 시까지 주문을 내는가» 한 줄. 없으면 None.

    ★왜 단건에도 적는가★ 배치 결과 메시지는 이 줄을 적는데(`_registered_venue_lines`)
    종목 한 건짜리 제안의 결과 메시지는 **0건** 적었다. 같은 채팅방에서 배치만
    시간을 말하고 단건은 안 말하면, 단건으로 등록한 전략이 몇 시까지 주문을
    내는지 고객이 채팅방에서 되짚을 길이 없다.

    ★저장된 행을 읽는다 — 다시 재지 않는다(§178)★ 배치는 등록 직전에 정한 값을
    결과 행에 실어 두지만(`register_batch_from_proposal`), 단건은
    `register_from_proposal` 이 돌려준 **DB 행 그대로**를 읽는다. 여기서 다시
    계산하면 저장된 값과 갈릴 수 있고, 그때 채팅방은 엔진이 실제로 보는 시간과
    다른 시간을 말하게 된다.

    ★국내주식이 아니면 한 글자도 안 적는다★ 이 시간표는 KRX·NXT 의 것이다
    (`proposal_item_venue` 과 같은 판정 — 없는 장을 열어 주지 않는다).
    값이 비었거나 표에 없으면 시간을 지어내지 않는다.
    """
    if str(getattr(strat, "asset_class", "") or "") != "stock":
        return None
    v = str(getattr(strat, "venue", "") or "").strip().lower()
    if not v:
        return None
    return venue_hours_line(v)


def batch_result_text(
    registered: List[Dict[str, Any]],
    failed: List[Dict[str, Any]],
    total: int,
) -> Tuple[str, str]:
    """배치 [예] 처리 결과 → (토스트 문구, 메시지 본문 HTML).

    ★한 건도 안 들어갔으면 '등록 완료' 라고 말하지 않는다(§178)★
    종전엔 registered 가 0 이어도 항상 "✅ 0/N개 종목 전략매매 등록 완료"
    로 보냈다. 이미지 배치는 항목이 항상 stock/crypto 로 해석되므로
    (`_asset_class_of`), 국내 선물·옵션·해외주식 계좌로 받은 배치는
    자산군 정합 검사(`register_from_proposal`)에 전부 걸려
    **하나도 등록되지 않는다** — 그런데도 ✅ 가 붙어 고객은 감시가
    시작된 줄 알았다.

    - 전부 성공 → 종전 문구 그대로(한 글자도 안 바꿈 — 테스트가 못박는다).
    - 일부 성공 → ⚠️ 로 바꿔 다 들어간 것이 아님을 먼저 말한다.
    - 전부 실패 → ❌ · "하나도 등록되지 않았다" · 감시 안내 문구를 붙이지 않는다.
    """
    n_ok = len(registered)
    n_fail = len(failed)

    if n_ok == 0:
        lines = [f"❌ <b>{total}개 종목</b> 중 <b>하나도 등록되지 않았습니다</b>."]
        lines += _failed_lines(failed)
        lines.append(
            "<i>ℹ️ 감시를 시작한 전략이 없습니다 · 위 사유를 고친 뒤 다시 보내주세요</i>"
        )
        return (f"등록된 종목이 없습니다 ({n_fail}개 제외)", "\n".join(lines))

    head = "✅" if n_fail == 0 else "⚠️"
    lines = [f"{head} <b>{n_ok}/{total}개 종목</b> 전략매매 <b>등록 완료</b> (pending_entry)"]
    lines += _registered_lines(registered)
    lines += _registered_venue_lines(registered)
    lines += _failed_lines(failed)
    lines.append("<i>ℹ️ 사용자 사전동의 조건 자동 실행 · 투자책임 본인 (§178)</i>")
    return (f"{n_ok}개 등록 완료", "\n".join(lines))



# ── 텔레그램 저수준 호출 (동기, best-effort) ────────────────────────────────────

def _tg_post(method: str, payload: dict, timeout: float = 10.0) -> Optional[dict]:
    token = _token()
    if not token:
        logger.warning("[proposal-bot] TELEGRAM_BOT_TOKEN 미설정 — %s 스킵", method)
        return None
    url = f"{API_BASE}/bot{token}/{method}"
    try:
        resp = httpx.post(url, json=payload, timeout=timeout)
        data = resp.json()
        if not data.get("ok"):
            logger.warning("[proposal-bot] %s 실패: %s", method, data.get("description"))
        return data
    except Exception as exc:  # noqa: BLE001
        logger.warning("[proposal-bot] %s 예외: %s", method, exc)
        return None


async def _tg_post_async(client: httpx.AsyncClient, method: str, payload: dict) -> Optional[dict]:
    token = _token()
    if not token:
        return None
    try:
        resp = await client.post(f"{API_BASE}/bot{token}/{method}", json=payload)
        return resp.json()
    except Exception as exc:  # noqa: BLE001
        logger.warning("[proposal-bot] async %s 예외: %s", method, exc)
        return None


# ── 공개 API: 제안 발송 ─────────────────────────────────────────────────────────

def send_strategy_proposal(
    user_id: Optional[int],
    items: List[Dict[str, Any]],
    chat_id: Optional[str] = None,
    instance_id: Optional[int] = None,
    venue: Optional[str] = None,
) -> Dict[str, Any]:
    """AI 포착/전략 종목 리스트를 텔레그램으로 발송(종목별 메시지 + 인라인 키보드).

    각 item 은 `/api/ai/scan` 의 items 요소 형태:
      {code, name, asset, action, score, reason, suggested:{drop_pct,tiers,multiplier,take_profit_pct,stop_loss_pct}}

    user_id/instance_id 미지정 시 마스터 유저/첫 활성 인스턴스로 자동 해석.
    대상 chat: 명시 chat_id > (user_id 연결된 telegram_chat_id) > 마스터.
    반환: {sent, failed, proposals:[{proposal_id, code, name}...]}

    `venue` — 이 제안으로 등록될 **국내주식** 전략이 몇 시까지 주문을 내는지.
    ★왜 생겼나★ 배치 제안은 이 칸을 고를 수 있는데(`send_strategy_batch_proposal`,
    `4d9980004`) 단건 제안은 인자조차 없어 **언제나 `auto`**(20:00)였다. 같은
    종목이라도 «배치로 보내면 좁힐 수 있고 단건으로 보내면 못 좁히는» 상태였다.
    기본값 `None` → `normalize_proposal_venue` 가 종전과 같은 `auto` 를 돌려주므로
    값을 안 넘기던 호출은 **한 글자도 달라지지 않는다**.
    코인 종목에는 걸리지 않는다(`proposal_item_venue`).
    """
    _gc_proposals()
    chat = str(chat_id or _user_linked_chat_id(user_id) or _master_chat_id())

    # 대상 유저/인스턴스 해석 (없으면 등록 단계에서 재확인하되, 여기서 미리 잡아둠)
    resolved_uid = user_id
    resolved_iid = instance_id
    inst_name = None
    inst_ac = None
    inst_is_mock = None
    db = SessionLocal()
    try:
        if resolved_uid is None or resolved_iid is None:
            u, inst = resolve_master_target(db, chat, asset_class=dominant_asset_class(items))
            if resolved_uid is None and u is not None:
                resolved_uid = u.id
            if resolved_iid is None and inst is not None:
                resolved_iid = inst.id
        # 대상 계좌를 «누르기 전에» 적기 위한 읽기 전용 조회(배치와 같은 규약).
        # 실패해도 발송은 막지 않는다 — 다만 모르는 계좌를 아는 척 적지도 않는다.
        if resolved_iid is not None:
            try:
                row = (
                    db.query(TradingInstance)
                    .filter(TradingInstance.id == resolved_iid)
                    .first()
                )
                if row is not None:
                    inst_name = getattr(row, "name", None)
                    inst_ac = getattr(row, "asset_class", None)
                    inst_is_mock = bool(getattr(row, "is_mock", False))
            except Exception:
                logger.warning("[proposal-bot] 제안 대상 계좌 조회 실패 iid=%s", resolved_iid)
    finally:
        db.close()

    sent = 0
    failed = 0
    out_props: List[Dict[str, Any]] = []

    for item in items or []:
        if not isinstance(item, dict) or not item.get("code"):
            continue
        pid = _new_proposal_id()
        _PROPOSALS[pid] = {
            "item": item,
            "user_id": resolved_uid,
            "instance_id": resolved_iid,
            "chat_id": chat,
            # ★발송 시점에 정한 값을 그대로 싣는다★ 배치와 같은 규약이다 —
            # 누를 때 다시 재면 확인 메시지에 적은 시간표와 실제 등록이 갈릴 수
            # 있다. `register_from_proposal` 이 이 칸을 읽는다.
            "venue": normalize_proposal_venue(venue),
            "created_ts": _now_ts(),
            "status": "pending",   # pending | done | cancelled | expired | error
            "message_id": None,
        }
        text = _fmt_proposal_text(
            item,
            # ★«계좌가 없다» 를 «아직 안 정해졌다» 로 뭉뚱그리지 않는다(조각 ⓐ-3ᵖ³²)★
            # `resolved_iid` 가 None 이면 이 고객에게 계좌가 한 행도 없다는 뜻이다.
            proposal_target_lines(
                item, inst_name, inst_ac, inst_is_mock, has_account=resolved_iid is not None
            )
            # ★누르기 전에도 «몇 시까지 주문하는가»를 말한다★ 배치 확인 메시지는
            # 여태 이 줄을 적었는데(`proposal_venue_lines`) 단건 확인 문구는 0건
            # 이었다. 같은 채팅방에서 배치만 시간을 말하고 단건은 안 말하면,
            # 고객은 [예] 를 누르는 자리에서 그 전략이 몇 시까지 주문을 내는지
            # 알 수 없다(등록 뒤 결과 메시지는 이미 적는다 — `aaa9c7607`).
            # ★등록이 읽는 값과 **같은 칸**을 읽는다(§178)★ `register_from_proposal`
            # 이 `prop.get("venue")` 를 읽으므로 여기서도 같은 칸을 읽는다 —
            # 바로 위에서 방금 실은 값이다. 여기서 따로 계산하면 두 벌이 되어
            # 확인 메시지와 실제 등록이 갈릴 수 있다.
            # ★국내주식이 아니면 한 글자도 안 적는다★ 코인 제안은 종전 문구 그대로다.
            + proposal_venue_lines([item], _PROPOSALS[pid].get("venue")),
        )
        data = _tg_post(
            "sendMessage",
            {
                "chat_id": chat,
                "text": text,
                "parse_mode": "HTML",
                "disable_web_page_preview": True,
                "reply_markup": _keyboard(pid),
            },
        )
        if data and data.get("ok"):
            sent += 1
            try:
                _PROPOSALS[pid]["message_id"] = data["result"]["message_id"]
            except Exception:
                pass
            out_props.append({"proposal_id": pid, "code": item.get("code"), "name": item.get("name")})
        else:
            failed += 1
            _PROPOSALS.pop(pid, None)

    logger.info("[proposal-bot] 제안 발송: sent=%d failed=%d chat=%s uid=%s iid=%s",
                sent, failed, chat, resolved_uid, resolved_iid)
    return {"sent": sent, "failed": failed, "proposals": out_props}


def send_strategy_batch_proposal(
    user_id: Optional[int],
    items: List[Dict[str, Any]],
    chat_id: Optional[str] = None,
    instance_id: Optional[int] = None,
    venue: Optional[str] = None,
) -> Dict[str, Any]:
    """다종목(이미지 OCR) → 1건의 배치 제안 메시지 + [✅예][❌아니오] 발송.

    [예] 클릭 시 items 전부를 register_from_proposal 로 일괄 등록(마스터 첫 활성 인스턴스).
    대상 chat: 명시 chat_id > (user_id 연결된 telegram_chat_id) > 마스터.
    반환: {ok, proposal_id, count, message_id?} 또는 {ok:False, reason}.
    """
    _gc_proposals()
    chat = str(chat_id or _user_linked_chat_id(user_id) or _master_chat_id())

    clean_items = [it for it in (items or []) if isinstance(it, dict) and it.get("code")]
    if not clean_items:
        return {"ok": False, "reason": "발송할 유효 종목이 없습니다.", "count": 0}

    resolved_uid = user_id
    resolved_iid = instance_id
    inst_name: Optional[str] = None
    inst_ac: Optional[str] = None
    inst_is_mock: Optional[bool] = None
    alt_instances: Dict[str, Any] = {}
    alt_targets: Dict[str, Dict[str, Any]] = {}
    db = SessionLocal()
    try:
        if resolved_uid is None or resolved_iid is None:
            u, inst = resolve_master_target(db, chat, asset_class=dominant_asset_class(clean_items))
            if resolved_uid is None and u is not None:
                resolved_uid = u.id
            if resolved_iid is None and inst is not None:
                resolved_iid = inst.id
        # 대상 계좌를 «누르기 전에» 적기 위한 읽기 전용 조회. 실패해도 발송은 막지
        # 않는다 — 다만 모르는 계좌를 아는 척 적지도 않는다(그 줄을 안 그린다).
        if resolved_iid is not None:
            try:
                row = (
                    db.query(TradingInstance)
                    .filter(TradingInstance.id == resolved_iid)
                    .first()
                )
                if row is not None:
                    inst_name = getattr(row, "name", None)
                    inst_ac = getattr(row, "asset_class", None)
                    inst_is_mock = bool(getattr(row, "is_mock", False))
            except Exception:
                logger.warning("[proposal-bot] 배치 대상 계좌 조회 실패 iid=%s", resolved_iid)
        # 주 계좌로 못 받는 자산군이 섞여 있으면, 그 자산군을 받아 줄 «다른 계좌»를
        # 지금 한 번 잡아 둔다. 발송 문구와 [예] 등록이 **같은 판정**을 쓰게 하려면
        # 여기서 정해 배치에 실어야 한다(누를 때 다시 재면 그 사이에 갈릴 수 있다).
        # 실패해도 발송을 막지 않는다 — 종전대로 ⛔ 로 알리고 등록도 종전 그대로다.
        if resolved_uid is not None and blocked_asset_classes(clean_items, inst_ac):
            try:
                rows = (
                    db.query(TradingInstance)
                    .filter(TradingInstance.user_id == resolved_uid)
                    .order_by(TradingInstance.id.asc())
                    .all()
                )
                alt_instances = alt_instance_picks(
                    [
                        (r.id, getattr(r, "status", None), getattr(r, "asset_class", None))
                        for r in rows
                        if r.id != resolved_iid
                    ],
                    clean_items,
                    inst_ac,
                )
                for ac, alt_iid in alt_instances.items():
                    r = next((x for x in rows if x.id == alt_iid), None)
                    if r is None or not str(getattr(r, "name", "") or "").strip():
                        continue  # 이름을 모르면 «그리로 갑니다»라고 적지 않는다
                    alt_targets[ac] = {
                        "name": getattr(r, "name", None),
                        "is_mock": bool(getattr(r, "is_mock", False)),
                    }
                # 문구를 못 적는 계좌로는 보내지 않는다 — 말한 것만 한다(§178).
                alt_instances = {ac: i for ac, i in alt_instances.items() if ac in alt_targets}
            except Exception:
                logger.warning("[proposal-bot] 배치 보조 계좌 조회 실패 uid=%s", resolved_uid)
                alt_instances, alt_targets = {}, {}
    finally:
        db.close()

    pid = _new_proposal_id()
    _BATCH_PROPOSALS[pid] = {
        "items": clean_items,
        "user_id": resolved_uid,
        "instance_id": resolved_iid,
        "instance_asset_class": inst_ac,
        "alt_instances": alt_instances,
        # 결과 메시지에서 «어느 계좌에 들어갔는지» 적기 위해 발송 시점의 이름을
        # 그대로 싣는다. 누를 때 다시 조회하면 발송 문구와 갈릴 수 있다.
        "instance_name": inst_name,
        # 결과 문구가 «실계좌인지 모의인지»까지 발송과 같은 말로 부를 수 있게 한다.
        # 이 키가 없는 예전 pending 배치는 꼬리표를 붙이지 않는다(§178 — 모르면 말 안 함).
        "instance_is_mock": inst_is_mock,
        "alt_targets": alt_targets,
        "chat_id": chat,
        # ★발송 시점에 정한 값을 그대로 싣는다★ 누를 때 다시 재면 메시지에 적은
        # 시간표와 실제 등록이 갈릴 수 있다(계좌 이름·보조 계좌와 같은 규약).
        "venue": normalize_proposal_venue(venue),
        "created_ts": _now_ts(),
        "status": "pending",
        "message_id": None,
    }
    # ★상한을 넘으면 나눠 보낸다★ 종목이 많으면 한 통이 4,096자를 넘어 sendMessage
    # 가 400 을 내고 **제안이 통째로 안 갔다**(고객은 제안이 온 줄도 모른다).
    # [✅예][❌아니오] 는 **마지막 조각**에만 붙인다 — 목록을 다 본 자리에서 결정한다.
    texts = _fmt_batch_texts(
        clean_items,
        batch_target_lines(
            clean_items, inst_name, inst_ac, inst_is_mock, alt_targets,
            # 단건과 같은 근거다(조각 ⓐ-3ᵖ³²) — 계좌를 한 행도 못 잡았을 때만 False.
            has_account=resolved_iid is not None,
        )
        # 누르기 전에 «몇 시까지 주문하는가»를 말한다. 국내주식이 없으면 빈 목록이라
        # 문구가 종전과 한 글자도 다르지 않다.
        + proposal_venue_lines(clean_items, venue),
    )
    data = None
    sent_parts = 0
    # 나눠 보낸 조각들의 message_id 를 «전부» 들고 있어야 [예]/[아니오] 뒤에
    # 앞 조각도 결정된 것으로 표시할 수 있다(버튼은 마지막 조각에만 있다).
    part_msgs: List[Dict[str, Any]] = []
    for idx, text in enumerate(texts):
        payload = {
            "chat_id": chat,
            "text": text,
            "parse_mode": "HTML",
            "disable_web_page_preview": True,
        }
        if idx == len(texts) - 1:
            payload["reply_markup"] = _batch_keyboard(pid)
        data = _tg_post("sendMessage", payload)
        if not (data and data.get("ok")):
            break
        sent_parts += 1
        try:
            part_msgs.append(
                {"message_id": data["result"]["message_id"], "text": text}
            )
        except Exception:
            # message_id 를 못 받으면 그 조각은 나중에 고칠 수 없다 — 지어내지 않는다.
            logger.warning("[proposal-bot] 배치 조각 message_id 없음 idx=%d", idx)

    if not (data and data.get("ok")):
        _BATCH_PROPOSALS.pop(pid, None)
        logger.warning(
            "[proposal-bot] 배치 제안 발송 실패 chat=%s parts=%d/%d",
            chat, sent_parts, len(texts),
        )
        # ★일부만 나갔으면 침묵하지 않는다(§178)★ 앞 조각은 이미 고객 화면에 떠
        # 있는데 버튼이 안 붙었다 — 왜 누를 곳이 없는지 말해 준다.
        if sent_parts:
            _tg_post("sendMessage", {
                "chat_id": chat,
                "text": (
                    f"⚠️ <b>제안 목록을 끝까지 보내지 못했습니다</b> "
                    f"({sent_parts}/{len(texts)}조각). 등록 버튼을 붙이지 않았고 "
                    f"<b>아무것도 등록되지 않았습니다.</b> 다시 보내 주세요."
                ),
                "parse_mode": "HTML",
                "disable_web_page_preview": True,
            })
        return {
            "ok": False,
            "reason": "텔레그램 발송 실패(토큰/네트워크)",
            "count": len(clean_items),
            "parts": len(texts),
            "sent_parts": sent_parts,
        }

    try:
        _BATCH_PROPOSALS[pid]["message_id"] = data["result"]["message_id"]
    except Exception:
        pass
    _BATCH_PROPOSALS[pid]["parts"] = part_msgs
    logger.info("[proposal-bot] 배치 제안 발송: pid=%s count=%d parts=%d chat=%s uid=%s iid=%s",
                pid, len(clean_items), len(texts), chat, resolved_uid, resolved_iid)
    return {
        "ok": True,
        "proposal_id": pid,
        "count": len(clean_items),
        "parts": len(texts),
        "message_id": _BATCH_PROPOSALS[pid].get("message_id"),
    }


# ── 발송 대상(수신자) 해석 + 다수 고객 배치 브로드캐스트 (D15) ──────────────────

def resolve_recipients(
    db: Optional[Session],
    target: str = "all",
    user_ids: Optional[List[int]] = None,
    segment: Optional[str] = None,
) -> Dict[str, Any]:
    """발송 대상(링크된 chat_id 보유 활성 사용자) 해석.

    target:
      - "all"     : 모든 활성 사용자 중 telegram_chat_id 가 '연결된' 사용자.
      - "segment" : 라이선스 type==segment && status=='active' 인 활성·연결 사용자.
      - "users"   : user_ids 로 지정된 활성·연결 사용자.
      - "master"  : 마스터 chat_id 단건(어드민 자기검증용, DB 링크 무관). db 불필요.

    §178(정직): 실제 링크된 chat_id 로만 발송 대상에 포함한다. 비링크(미연결) 사용자는
    제외하고 그 수를 정직하게 집계(unlinked_count)한다. 가짜 chat_id 를 만들지 않는다.

    반환: {
      target, recipients:[{user_id,chat_id,username}],
      unlinked_count:int,            # 필터엔 맞으나 chat_id 미연결로 제외된 수
      requested_missing:[user_id...] # (users 타깃) 미존재/비활성/미연결로 제외된 요청 id
    }
    """
    target = (target or "all").lower().strip()
    recipients: List[Dict[str, Any]] = []
    unlinked_count = 0
    requested_missing: List[Any] = []

    # 마스터 단건 — DB 링크와 무관(어드민 검증용).
    if target == "master":
        chat = _master_chat_id()
        if chat:
            recipients.append({"user_id": None, "chat_id": str(chat), "username": "master"})
        return {
            "target": target, "recipients": recipients,
            "unlinked_count": 0, "requested_missing": [],
        }

    if db is None:
        return {
            "target": target, "recipients": [],
            "unlinked_count": 0, "requested_missing": [],
        }

    users: List[User] = []
    try:
        if target == "users":
            ids: List[int] = []
            for x in (user_ids or []):
                try:
                    ids.append(int(x))
                except (TypeError, ValueError):
                    continue
            if not ids:
                return {
                    "target": target, "recipients": [],
                    "unlinked_count": 0, "requested_missing": [],
                }
            users = (
                db.query(User)
                .filter(User.is_active == True, User.id.in_(ids))  # noqa: E712
                .all()
            )
            found_ids = {u.id for u in users}
            for rid in ids:
                if rid not in found_ids:
                    requested_missing.append(rid)
        elif target == "segment":
            seg = (segment or "").strip().lower()
            if not seg:
                return {
                    "target": target, "recipients": [],
                    "unlinked_count": 0, "requested_missing": [],
                }
            users = (
                db.query(User)
                .join(License, License.user_id == User.id)
                .filter(
                    User.is_active == True,  # noqa: E712
                    License.status == "active",
                    License.type == seg,
                )
                .distinct()
                .all()
            )
        else:  # "all"
            users = (
                db.query(User)
                .filter(User.is_active == True)  # noqa: E712
                .all()
            )
    except Exception as exc:  # noqa: BLE001
        logger.warning("[proposal-bot] 수신자 조회 실패 target=%s: %s", target, exc)
        return {
            "target": target, "recipients": [],
            "unlinked_count": 0, "requested_missing": requested_missing,
        }

    seen_chats: set = set()
    for u in users:
        cid = getattr(u, "telegram_chat_id", None)
        if cid:
            key = str(cid)
            if key in seen_chats:
                continue
            seen_chats.add(key)
            recipients.append({
                "user_id": u.id,
                "chat_id": key,
                "username": getattr(u, "username", None),
            })
        else:
            unlinked_count += 1
            if target == "users":
                requested_missing.append(u.id)

    return {
        "target": target,
        "recipients": recipients,
        "unlinked_count": unlinked_count,
        "requested_missing": requested_missing,
    }


def broadcast_instance_for(
    instance_id: Optional[int],
    instance_owner_user_id: Optional[int],
    recipient_user_id: Optional[int],
) -> Optional[int]:
    """브로드캐스트에서 «이 수신자» 에게 실어 보낼 instance_id.

    ★왜 필요한가★ 브로드캐스트는 보낸 사람(어드민)이 고른 instance_id 를
    **모든 수신자에게 그대로** 실어 보내고 있었다. 그러면 둘이 깨진다.

      · 텔레그램 머리줄(`batch_target_lines`)은 그 id 를 소유자와 무관하게
        조회해 이름을 적는다 — 고객 화면에 **남의 계좌 이름**이 뜬다.
      · [예] 를 누르면 `register_from_proposal` 의 소유권 검사
        (`id==iid AND user_id==uid`)에 걸려 「인스턴스를 찾을 수 없습니다」로
        **한 건도 등록되지 않는다.**

    ★모르면 지어내지 않는다(§178)★ 수신자 것이 아니면 남의 id 를 실어 보내는
    대신 **None** 을 돌려준다 — 발송부가 수신자 본인의 계좌로 다시 해석하고,
    그마저 없으면 '아직 정해지지 않았습니다'라고 정직하게 적는다.

    ★어드민 자기검증은 그대로다★ 수신자 user_id 가 없는 갈래(target="master")는
    보낸 사람 자신이므로 고른 계좌를 그대로 쓴다.
    """
    if instance_id is None:
        return None
    if recipient_user_id is None:
        # 마스터 단건(어드민 자기검증) — 보낸 사람 = 받는 사람.
        return instance_id
    try:
        if instance_owner_user_id is not None and int(instance_owner_user_id) == int(recipient_user_id):
            return instance_id
    except (TypeError, ValueError):
        return None
    return None


def send_strategy_batch_broadcast(
    items: List[Dict[str, Any]],
    *,
    target: str = "all",
    user_ids: Optional[List[int]] = None,
    segment: Optional[str] = None,
    instance_id: Optional[int] = None,
    venue: Optional[str] = None,
    dry_run: bool = False,
) -> Dict[str, Any]:
    """1회 업로드 → 다수 고객에게 배치 제안 발송(고객별 개별 [예]/[아니오] 메시지).

    각 수신자(연결된 chat_id)에게 send_strategy_batch_proposal 을 호출한다.
    수신자별로 별도 proposal_id 가 생성되어 각자 본인 계정에 등록된다.

    §178(정직):
      - 링크된 chat_id 로만 발송(resolve_recipients). 비링크 제외 수를 정직 집계.
      - dry_run=True 면 텔레그램을 실제 호출하지 않고 발송 '경로'만 검증한다.
        이때 sent/failed 는 0 이며 planned 로 대상 수만 보고한다(발송 성공 위조 금지).

    반환: {
      ok, target, dry_run, count_items,
      recipients_total, unlinked_excluded, requested_missing,
      planned,        # dry_run 시 발송 예정 대상 수 (실발송 아님)
      sent, failed,   # 실발송 결과(정직) — dry_run 시 0
      results:[{user_id,chat_id,username, ok|would_send, proposal_id?, reason?}],
      reason?         # 대상 0명 등 정직한 빈 상태 설명
    }
    """
    _gc_proposals()
    target = (target or "all").lower().strip()
    clean_items = [it for it in (items or []) if isinstance(it, dict) and it.get("code")]
    if not clean_items:
        return {
            "ok": False, "reason": "발송할 유효 종목이 없습니다.",
            "target": target, "dry_run": bool(dry_run), "count_items": 0,
            "recipients_total": 0, "unlinked_excluded": 0, "requested_missing": [],
            "planned": 0, "sent": 0, "failed": 0, "results": [],
        }

    db = SessionLocal()
    inst_owner_uid: Optional[int] = None
    try:
        res = resolve_recipients(db, target=target, user_ids=user_ids, segment=segment)
        # 고른 계좌가 «누구 것인지» 를 한 번만 확인한다(수신자 수만큼 묻지 않는다).
        # 실패해도 발송을 막지 않는다 — 다만 모르면 남의 계좌로 보내지 않는다.
        if instance_id is not None:
            try:
                row = (
                    db.query(TradingInstance)
                    .filter(TradingInstance.id == instance_id)
                    .first()
                )
                inst_owner_uid = getattr(row, "user_id", None) if row is not None else None
            except Exception:
                logger.warning("[proposal-bot] 브로드캐스트 계좌 소유자 조회 실패 iid=%s", instance_id)
                inst_owner_uid = None
    finally:
        db.close()

    recipients = res.get("recipients") or []
    unlinked = int(res.get("unlinked_count") or 0)
    requested_missing = res.get("requested_missing") or []

    results: List[Dict[str, Any]] = []
    sent = 0
    failed = 0

    for r in recipients:
        uid = r.get("user_id")
        cid = str(r.get("chat_id"))
        if dry_run:
            # 실제 발송 없음 — 경로/대상만 확인(§178: 성공 위조 금지).
            # 계좌도 «수신자별로» 미리 보여 준다 — 보낸 사람이 고른 계좌가
            # 남에게는 안 쓰인다는 사실이 미리보기에서 보여야 한다.
            results.append({
                "user_id": uid, "chat_id": cid, "username": r.get("username"),
                "would_send": True, "count": len(clean_items),
                "instance_id": broadcast_instance_for(instance_id, inst_owner_uid, uid),
                # 계좌와 달리 접수 거래소는 수신자와 무관하게 **모두 같은 값**이다
                # (소유권이 걸린 값이 아니다). 미리보기도 그 사실을 그대로 적는다.
                "venue": normalize_proposal_venue(venue),
            })
            continue
        one = send_strategy_batch_proposal(
            user_id=uid, items=clean_items, chat_id=cid,
            instance_id=broadcast_instance_for(instance_id, inst_owner_uid, uid),
            venue=venue,
        )
        ok = bool(one.get("ok"))
        entry: Dict[str, Any] = {
            "user_id": uid, "chat_id": cid, "username": r.get("username"), "ok": ok,
        }
        if ok:
            entry["proposal_id"] = one.get("proposal_id")
            sent += 1
        else:
            entry["reason"] = one.get("reason")
            failed += 1
        results.append(entry)

    out: Dict[str, Any] = {
        "ok": True,
        "target": target,
        "dry_run": bool(dry_run),
        "count_items": len(clean_items),
        "recipients_total": len(recipients),
        "unlinked_excluded": unlinked,
        "requested_missing": requested_missing,
        "planned": len(recipients) if dry_run else 0,
        "sent": 0 if dry_run else sent,
        "failed": 0 if dry_run else failed,
        "results": results,
    }
    if not recipients:
        out["reason"] = (
            "발송 대상(링크된 고객)이 없습니다. "
            "고객이 앱에서 텔레그램 연결을 완료해야 발송 대상에 포함됩니다."
        )
    logger.info(
        "[proposal-bot] 배치 브로드캐스트 target=%s dry_run=%s recipients=%d unlinked=%d sent=%d failed=%d",
        target, bool(dry_run), len(recipients), unlinked, out["sent"], out["failed"],
    )
    return out


# ── 예약매매 등록 (사전동의 하드코딩) ───────────────────────────────────────────

def _asset_class_of(item: Dict[str, Any]) -> str:
    """scan item 의 asset('coin'|'stock') → ScheduledStrategy asset_class."""
    a = (item.get("asset") or "").lower()
    if a in ("coin", "crypto"):
        return "crypto"
    return "stock"


def _default_entry_size(asset_class: str) -> Tuple[str, float]:
    """기본 진입 사이즈 (마스터 기준, 보수적 소액).

    env 로 조정: STRATEGY_PROPOSAL_KRW(주식/원화), STRATEGY_PROPOSAL_USDT(코인은 KRW 마켓이라 krw 사용).
    코인은 업비트 KRW 마켓 → krw 사이즈.
    """
    if asset_class == "crypto":
        val = float(os.getenv("STRATEGY_PROPOSAL_CRYPTO_KRW", "50000"))
        return "krw", val
    val = float(os.getenv("STRATEGY_PROPOSAL_STOCK_KRW", "100000"))
    return "krw", val


def register_from_proposal(db: Session, prop: Dict[str, Any]) -> ScheduledStrategy:
    """proposal → ScheduledStrategy(pending_entry) 등록. createScheduled 로직과 동일 규약.

    ⚠️ 주문 실행 아님 — status='pending_entry' 등록까지만. 엔진이 사용자 사전동의 조건으로
       이후 실행하는 것은 기존 시스템트레이딩 경로.
    """
    item = prop["item"]
    sug = item.get("suggested") or {}
    asset_class = _asset_class_of(item)
    symbol = str(item.get("code") or "").strip()
    symbol_name = str(item.get("name") or "")

    # 코인 심볼 정규화 (createScheduled 와 동일) — 업비트는 이미 'KRW-BTC' 형태로 옴
    if asset_class == "crypto" and symbol and "-" not in symbol:
        symbol = f"KRW-{symbol.upper()}"

    uid = prop.get("user_id")
    iid = prop.get("instance_id")
    if uid is None or iid is None:
        # 발송 시점에 못 잡았으면 지금 재해석 — 이 종목의 자산군을 등록할 수 있는 계좌로.
        u, inst = resolve_master_target(
            db, prop.get("chat_id") or _master_chat_id(), asset_class=asset_class
        )
        if uid is None and u is not None:
            uid = u.id
        if iid is None and inst is not None:
            iid = inst.id
    if uid is None:
        raise ProposalRegisterError("등록 대상 마스터 유저를 찾을 수 없습니다.")
    if iid is None:
        raise ProposalRegisterError("등록할 활성 인스턴스가 없습니다 (인스턴스를 먼저 생성/기동하세요).")

    # 인스턴스 소유권 + 자산군 정합 (createScheduled 규약)
    inst = (
        db.query(TradingInstance)
        .filter(TradingInstance.id == iid, TradingInstance.user_id == uid)
        .first()
    )
    if inst is None:
        raise ProposalRegisterError("인스턴스를 찾을 수 없습니다.")
    inst_ac = getattr(inst, "asset_class", None)
    if inst_ac and asset_class != inst_ac:
        # ★고객 말로 적는다★ 종전엔 `stock`/`kr_futures` 같은 내부 코드를 그대로
        # 실어 보냈다 — 고객은 자기 계좌가 어느 것인지 알아볼 수 없었다.
        want = _asset_class_name(asset_class) or asset_class
        have = _asset_class_name(inst_ac) or inst_ac
        raise ProposalRegisterError(
            f"{want} 종목인데 계좌는 {have}입니다. {want} 계좌에서 다시 받아 주세요."
        )

    tp = float(sug.get("take_profit_pct") or 3.0)
    sl = float(sug.get("stop_loss_pct") or 5.0)
    tiers = int(sug.get("tiers") or 1)
    drop = float(sug.get("drop_pct") or 0.0)
    mult = float(sug.get("multiplier") or 1.0)

    entry_size_type, entry_size_value = _default_entry_size(asset_class)

    # ★「목표선 › 보유수량」 — ⟪누르는 사람⟫ 의 설정으로 절반익절을 싣는다★
    # 여태 이 경로는 `half_sell_pct` 를 ★0건★ 실어서, 환경설정에 「보유수량 50%」
    # 를 둔 고객이 텔레그램 [예] 로 등록한 전략은 같은 창의 인앱 [예] 와 달리
    # 목표선에서 전량이 팔렸다(조각 `ᵈʳᵛ-ʰˢᵗᵉˡᵉᵍ`). 발송자가 아니라 등록하는
    # 회원(`uid`)의 서버 설정에서 읽는다 — 운영자가 전체·세그먼트로 쏘는 배치라
    # 발송자 값을 담으면 받은 고객 전원이 고른 적 없는 방식으로 팔게 된다.
    # ★설정을 한 번도 올리지 않은 회원은 `None` ⟹ 종전과 같은 전량 청산이다★
    half_sell = user_proposal_half_sell_pct(db, uid, tp)

    now = datetime.now(timezone.utc)
    expires = now + timedelta(days=int(os.getenv("STRATEGY_PROPOSAL_EXPIRES_DAYS", "5")))

    consent_text = (
        f"{DAILY_CONSENT_TEXT}\n"
        f"승인수단: 텔레그램 인라인 [예] (chat_id={prop.get('chat_id')})\n"
        f"등록 시각(UTC): {now.isoformat()}"
    )

    strategy = ScheduledStrategy(
        user_id=uid,
        instance_id=inst.id,
        asset_class=asset_class,
        symbol=symbol,
        symbol_name=symbol_name,
        # ★제안이 정한 접수 거래소★ 여태 `"auto"` 가 못박혀 있어 텔레그램 [예] 로
        # 등록한 국내주식 전략은 **전부** 20:00 까지 주문을 냈다. 제안이 값을 안
        # 실었으면(단건 제안·예전 pending 배치) `normalize_proposal_venue` 가
        # 종전과 같은 `auto` 를 돌려준다 — 한 글자도 달라지지 않는다.
        venue=proposal_item_venue(item, prop.get("venue")),
        # 시장가 즉시 진입 조건 아님 — 지표 파생 '차수 물타기' 기반. 첫 진입은 시장가로 잡되
        # DCA 로 하락 시 추가 매수(사용자 동의 조건). market 진입이 봇 승인 UX 에 자연스러움.
        entry_condition_type="market",
        entry_value=0.0,
        entry_size_type=entry_size_type,
        entry_size_value=entry_size_value,
        take_profit_pct=tp,
        stop_loss_pct=sl,
        half_sell_pct=half_sell,
        # 차수 물타기(suggested 파생) — drop_pct 있으면 활성
        dca_max_tiers=max(1, min(tiers, 10)),
        dca_drop_pct=max(0.0, min(drop, 50.0)),
        dca_multiplier=max(1.0, min(mult, 10.0)),
        use_market_exit=True,
        status="pending_entry",
        expires_at=expires,
        user_consent_at=now,
        user_consent_ip=None,
        user_consent_text=consent_text,
        note="[텔레그램 전략제안 봇 등록]",
        indicators_snapshot={
            "source": "ai_scan",
            "score": item.get("score"),
            "reason": item.get("reason"),
            "suggested": sug,
        },
    )
    db.add(strategy)
    db.commit()
    db.refresh(strategy)

    # 사용자 행동 이벤트 (best-effort)
    try:
        from app.services.user_activity import record_activity
        record_activity(
            db, uid, "scheduled_register",
            feature=symbol,
            metadata={"asset_class": asset_class, "via": "telegram_proposal"},
        )
    except Exception:
        pass

    logger.info("[proposal-bot] 예약매매 등록 #%s %s (uid=%s iid=%s)",
                strategy.id, symbol, uid, inst.id)
    return strategy


def register_batch_from_proposal(db: Session, batch: Dict[str, Any]) -> Dict[str, Any]:
    """배치 제안의 items 전부를 예약매매로 일괄 등록.

    각 종목을 register_from_proposal 로 등록. 일부 실패해도 나머지는 진행(정직 집계).
    반환: {registered:[{id,code,name,account}], failed:[{code,name,error,account}]}

    ★섞인 배치는 계좌를 갈라 담는다★ 주 계좌 자산군과 어긋나는 종목은, 발송 시점에
    잡아 둔 «그 자산군 계좌»(`alt_instances`)로 보낸다 — 고객이 그 계좌를 실제로
    가지고 있는데도 한 건도 안 들어가던 자리다. 그 계좌를 못 잡았으면 키가 없고,
    그 종목은 종전 그대로 주 계좌로 가서 종전과 같은 사유로 실패한다(§178 —
    발송 메시지도 같은 판정으로 «안 됩니다»라고 미리 적었다).
    """
    items = batch.get("items") or []
    uid = batch.get("user_id")
    iid = batch.get("instance_id")
    chat = batch.get("chat_id") or _master_chat_id()
    primary_ac = batch.get("instance_asset_class")
    alt_instances = batch.get("alt_instances") or {}
    primary_name = batch.get("instance_name")
    primary_is_mock = batch.get("instance_is_mock")
    alt_targets = batch.get("alt_targets") or {}
    # 이 키가 없는 예전 pending 배치는 종전과 같은 `auto` 로 간다.
    venue = batch.get("venue")

    registered: List[Dict[str, Any]] = []
    failed: List[Dict[str, Any]] = []
    for item in items:
        # 단건 등록 규약 재사용 — proposal 형태로 감싸 전달.
        single = {
            "item": item,
            "user_id": uid,
            "instance_id": batch_item_instance_id(item, iid, primary_ac, alt_instances),
            "chat_id": chat,
            "venue": venue,
        }
        try:
            strat = register_from_proposal(db, single)
            registered.append({
                "id": strat.id,
                "code": item.get("code"),
                "name": item.get("name") or item.get("code"),
                # 결과 문구가 «어느 계좌에 들어갔는지» 말할 수 있게 한다.
                # 모르면 빈 문자열이고, 그때는 계좌를 말하지 않는다.
                "account": batch_item_account_name(
                    item, primary_ac, primary_name, alt_targets, primary_is_mock
                ),
                # 결과 문구가 «몇 시까지 주문을 내는가» 를 말할 수 있게 한다.
                # 국내주식이 아니면 None — 그때는 시간표를 말하지 않는다
                # (`proposal_item_venue` 과 같은 판정 — 없는 장을 열어 주지 않는다).
                "venue": (
                    proposal_item_venue(item, venue)
                    if _asset_class_of(item) == "stock" else None
                ),
            })
        except Exception as exc:  # noqa: BLE001
            logger.warning("[proposal-bot] 배치 항목 등록 실패 %s: %s", item.get("code"), exc)
            failed.append({
                "code": item.get("code"),
                "name": item.get("name") or item.get("code"),
                # ★개발자 문장을 고객 채팅방에 싣지 않는다★ (예외 종류로 가른다)
                "error": registration_failure_message(exc),
                # 결과 문구가 «어느 계좌에서 걸렸는지» 말할 수 있게 한다.
                # 등록된 쪽과 **같은 판정**을 쓴다 — 갈리면 고객이 엉뚱한 계좌를
                # 고치러 간다. 모르면 빈 문자열이고, 그때는 계좌를 말하지 않는다.
                "account": batch_item_account_name(
                    item, primary_ac, primary_name, alt_targets, primary_is_mock
                ),
            })
    return {"registered": registered, "failed": failed}


# ── 콜백 처리 ────────────────────────────────────────────────────────────────

def _close_earlier_parts(batch: Dict[str, Any], note: str) -> int:
    """나눠 보낸 «앞» 조각들에 결정 결과를 표시한다. 고친 조각 수를 돌려준다.

    ★왜★ [✅예][❌아니오] 는 **마지막 조각**에만 붙어 있고 콜백이 실어 오는
    message_id 도 그 조각이다 — 그래서 결정한 뒤에도 앞 조각들은
    「전부 등록하시겠습니까?」인 채 화면에 남아, 나중에 다시 보면 **아직
    결정하지 않은 제안처럼 읽힌다.**
    ★결정이 끝난 자리에서만 부른다★ 등록이 실패해 다시 pending 으로 돌아가는
    갈래에서는 부르지 않는다 — 그때는 정말로 아직 결정되지 않았다.
    ★조각이 한 건이면 아무것도 하지 않는다★ 나뉘지 않은 제안의 동작은 그대로다.
    """
    parts = batch.get("parts") or []
    chat = batch.get("chat_id")
    if not chat or len(parts) < 2:
        return 0
    edited = 0
    for part in parts[:-1]:
        mid = part.get("message_id")
        new_text = append_part_note(part.get("text") or "", note)
        if not mid or not new_text:
            continue
        res = _tg_post("editMessageText", {
            "chat_id": chat, "message_id": mid,
            "text": new_text, "parse_mode": "HTML",
            "disable_web_page_preview": True,
        })
        if res and res.get("ok"):
            edited += 1
    if edited < len(parts) - 1:
        # 앞 조각 표시는 «부가» 정보다 — 못 고쳤다고 등록/취소 결과를 뒤집지 않는다.
        logger.warning(
            "[proposal-bot] 배치 앞 조각 표시 일부 실패 — %d/%d",
            edited, len(parts) - 1,
        )
    return edited


def _handle_batch_callback(data: str, answer, edit, from_id: str = "", chat_id: str = "") -> None:
    """배치 제안 콜백 처리 — 'sbatch:{id}:y|n'.

    :y → items 전부 예약매매 일괄 등록 → "✅ N개 등록 완료" (실패분 표기).
    :n → "❌ 취소됨" 으로 edit. 만료/중복 방어.
    """
    parts = data.split(":")
    if len(parts) != 3:
        answer("잘못된 요청 형식")
        return
    _, pid, verb = parts

    batch = _BATCH_PROPOSALS.get(pid)
    if batch is None:
        answer("만료되었거나 이미 처리된 제안입니다.", alert=True)
        edit("⌛ <b>만료됨</b> — 이 배치 제안은 더 이상 유효하지 않습니다.")
        return

    # 수신 대상 검증 — 이 배치 제안을 받은 chat_id(또는 마스터)만 처리 가능.
    if not _recipient_ok(batch, from_id, chat_id):
        logger.warning(
            "[proposal-bot] 배치 대상 불일치 콜백 폐기 — pid=%s from=%s chat=%s target=%s",
            pid, from_id, chat_id, batch.get("chat_id"),
        )
        answer("이 제안의 대상이 아닙니다.", alert=True)
        return

    if batch.get("created_ts", 0) < _now_ts() - PROPOSAL_TTL_SEC:
        _BATCH_PROPOSALS.pop(pid, None)
        answer("제안이 만료되었습니다.", alert=True)
        edit("⌛ <b>만료됨</b> — 배치 제안 유효시간이 지났습니다.")
        _close_earlier_parts(batch, PART_NOTE_EXPIRED)
        return

    if batch.get("status") != "pending":
        answer("이미 처리된 제안입니다.")
        return

    n = len(batch.get("items") or [])

    if verb == "n":
        batch["status"] = "cancelled"
        _BATCH_PROPOSALS.pop(pid, None)
        answer("취소했습니다.")
        edit(f"❌ <b>{n}개 종목</b> 전략매매 일괄 등록을 <b>취소</b>했습니다.")
        _close_earlier_parts(batch, PART_NOTE_CANCELLED)
        return

    if verb != "y":
        answer("알 수 없는 선택")
        return

    # [예] → 일괄 등록. 처리 중 재클릭 방지.
    batch["status"] = "processing"
    db: Session = SessionLocal()
    try:
        result = register_batch_from_proposal(db, batch)
    except Exception as exc:  # noqa: BLE001
        batch["status"] = "pending"
        logger.exception("[proposal-bot] 배치 등록 실패")
        reason = registration_failure_message(exc)
        answer(f"등록 실패: {reason}", alert=True)
        edit(f"⚠️ 배치 등록 실패 — {_esc(reason)}")
        return
    finally:
        db.close()

    reg = result.get("registered") or []
    fail = result.get("failed") or []
    batch["status"] = "done"
    _BATCH_PROPOSALS.pop(pid, None)

    toast, body = batch_result_text(reg, fail, n)
    answer(toast, alert=not reg)
    edit(body)
    _close_earlier_parts(batch, PART_NOTE_DONE)


def handle_callback(callback_query: dict) -> None:
    """callback_query 1건 처리.

    data 형식: 'sched:{proposal_id}:y' | 'sched:{proposal_id}:n'
    - :y → proposal 등록 → answerCallbackQuery + editMessageText("✅ 등록 완료")
    - :n → "❌ 취소됨" 으로 edit
    만료/중복 클릭 방어.
    """
    cq_id = callback_query.get("id")
    data = callback_query.get("data") or ""
    msg = callback_query.get("message") or {}
    chat_id = str((msg.get("chat") or {}).get("id") or "")
    message_id = msg.get("message_id")
    from_id = str((callback_query.get("from") or {}).get("id") or "")

    def answer(text: str, alert: bool = False) -> None:
        if cq_id:
            # ★200자를 넘기면 텔레그램이 400 을 내고 팝업이 «아예» 안 뜬다★
            _tg_post("answerCallbackQuery", {
                "callback_query_id": cq_id, "text": _clamp_toast(text), "show_alert": alert,
            })

    # ── 권한 검증: 마스터 화이트리스트 ∪ 연결된 본인 계정 ────────────────────────
    # 콜백을 누른 사용자(from.id) 또는 원본 메시지 chat.id 가
    #   (a) 마스터 화이트리스트에 있거나,
    #   (b) DB 에서 그 chat_id 에 연결된 활성 사용자가 있을 때만 허용한다.
    # 둘 다 아니면 폐기(C7 방어 유지) — 제3자가 유출/추측한 callback_data 로
    # 등록을 트리거하는 것, 그리고 미연결 chat_id 로 온 콜백을 차단한다.
    allowed = _allowed_chat_ids()
    is_master = bool(allowed) and ((from_id in allowed) or (chat_id in allowed))
    if not is_master and not _is_linked_chat(from_id, chat_id):
        logger.warning(
            "[proposal-bot] 미허가 콜백 폐기 — from_id=%s chat_id=%s (미연결·미허용)",
            from_id, chat_id,
        )
        answer("권한이 없습니다. 앱에서 텔레그램 연결을 먼저 완료하세요.", alert=True)
        return

    def edit(text: str) -> None:
        if chat_id and message_id:
            _tg_post("editMessageText", {
                "chat_id": chat_id, "message_id": message_id,
                "text": text, "parse_mode": "HTML",
                "disable_web_page_preview": True,
            })

    # 배치 제안(이미지 OCR 다종목) — 'sbatch:{id}:y|n'
    if data.startswith("sbatch:"):
        _handle_batch_callback(data, answer, edit, from_id=from_id, chat_id=chat_id)
        return

    if not data.startswith("sched:"):
        answer("알 수 없는 요청")
        return

    parts = data.split(":")
    if len(parts) != 3:
        answer("잘못된 요청 형식")
        return
    _, pid, verb = parts

    prop = _PROPOSALS.get(pid)
    if prop is None:
        answer("만료되었거나 이미 처리된 제안입니다.", alert=True)
        edit("⌛ <b>만료됨</b> — 이 제안은 더 이상 유효하지 않습니다.")
        return

    # 수신 대상 검증 — 이 제안을 받은 chat_id(또는 마스터)만 처리 가능.
    if not _recipient_ok(prop, from_id, chat_id):
        logger.warning(
            "[proposal-bot] 대상 불일치 콜백 폐기 — pid=%s from=%s chat=%s target=%s",
            pid, from_id, chat_id, prop.get("chat_id"),
        )
        answer("이 제안의 대상이 아닙니다.", alert=True)
        return

    # 만료 검사
    if prop.get("created_ts", 0) < _now_ts() - PROPOSAL_TTL_SEC:
        prop["status"] = "expired"
        _PROPOSALS.pop(pid, None)
        answer("제안이 만료되었습니다.", alert=True)
        edit("⌛ <b>만료됨</b> — 제안 유효시간이 지났습니다.")
        return

    # 중복 클릭 방어
    if prop.get("status") != "pending":
        answer("이미 처리된 제안입니다.")
        return

    item = prop["item"]
    name = item.get("name") or item.get("code")

    if verb == "n":
        prop["status"] = "cancelled"
        _PROPOSALS.pop(pid, None)
        answer("취소했습니다.")
        edit(f"❌ <b>{_esc(name)}</b> 전략매매 등록을 <b>취소</b>했습니다.")
        return

    if verb != "y":
        answer("알 수 없는 선택")
        return

    # [예] → 등록. 처리 중 재클릭 방지 위해 즉시 상태 전이.
    prop["status"] = "processing"
    db: Session = SessionLocal()
    try:
        strat = register_from_proposal(db, prop)
    except Exception as exc:  # noqa: BLE001
        prop["status"] = "pending"  # 실패 시 재시도 허용
        logger.exception("[proposal-bot] 등록 실패")
        reason = registration_failure_message(exc)
        answer(f"등록 실패: {reason}", alert=True)
        edit(f"⚠️ <b>{_esc(name)}</b> 등록 실패 — {_esc(reason)}")
        return
    finally:
        db.close()

    prop["status"] = "done"
    prop["strategy_id"] = strat.id
    _PROPOSALS.pop(pid, None)
    answer("전략매매 등록 완료")
    # ★결과 메시지도 «몇 시까지 주문을 내는가» 를 적는다★ 배치 결과 메시지와
    # **같은 한 벌**(`venue_hours_line`)을 쓴다 — 문구가 갈리면 같은 채팅방이
    # 서로 다른 시간을 말한다. 국내주식이 아니면 None 이고 한 글자도 안 붙는다.
    venue_line = registered_strategy_venue_line(strat)
    edit(
        f"✅ <b>{_esc(name)}</b> 전략매매 <b>등록 완료</b> (#{strat.id})\n"
        # ★만료 시각은 고객의 시계(KST)로, 시각까지 적는다★ expires_at 은 `now(UTC) + N일` 이라
        # 그대로 strftime 하면 새벽(KST 00~09시)에 누른 등록은 만료일이 **하루 이르게** 찍힌다.
        # 또 날짜만 적으면 그날 23:59 까지로 읽는다 — 실제로는 등록한 시각에 끝난다.
        f"· 예약매매 감시 시작(pending_entry) · 만료 "
        f"{kst_datetime_str(strat.expires_at, fallback='-')}\n"
        + (f"{venue_line}\n" if venue_line else "")
        + "<i>ℹ️ 사용자 사전동의 조건 자동 실행 · 투자책임 본인</i>"
    )


# ── getUpdates 롱폴 루프 (메인 봇 유일 폴러) ────────────────────────────────────

async def strategy_proposal_bot_loop() -> None:
    """메인 봇(@alphasystem_page_bot) getUpdates 롱폴.

    - callback_query → handle_callback (전략제안 [예]/[아니오])
    - message        → 기존 텔레그램 챗봇(process_update) 로 위임 (/잔고 등 명령 유지)

    비활성 조건: 토큰 없음. webhook 이 설정돼 있으면 409 → 백오프(운영자가 webhook 을
    쓰기로 했다는 뜻이므로 폴링은 물러남).
    """
    if not _token():
        logger.info("[proposal-bot] TELEGRAM_BOT_TOKEN 미설정 — 폴링 비활성")
        return
    if os.getenv("STRATEGY_PROPOSAL_BOT_ENABLED", "").lower() in ("0", "false", "no"):
        logger.info("[proposal-bot] STRATEGY_PROPOSAL_BOT_ENABLED=0 — 폴링 비활성")
        return

    logger.info("[proposal-bot] 메인봇 getUpdates 롱폴 기동 (message+callback_query)")
    offset = 0
    async with httpx.AsyncClient(timeout=35) as client:
        while True:
            try:
                r = await client.get(
                    f"{API_BASE}/bot{_token()}/getUpdates",
                    params={
                        "timeout": 25,
                        "offset": offset,
                        "allowed_updates": '["message","callback_query"]',
                    },
                )
                if r.status_code == 409:
                    logger.warning("[proposal-bot] 409 — 메인봇 webhook/이중폴링 감지. 60초 대기")
                    await asyncio.sleep(60)
                    continue
                data = r.json()
                if not data.get("ok"):
                    logger.debug("[proposal-bot] getUpdates not ok: %s", data.get("description"))
                    await asyncio.sleep(5)
                    continue

                for upd in data.get("result", []):
                    offset = max(offset, upd["update_id"] + 1)

                    if "callback_query" in upd:
                        try:
                            # handle_callback 는 동기(httpx.post) — 이벤트루프 막지 않게 스레드로
                            await asyncio.to_thread(handle_callback, upd["callback_query"])
                        except Exception:
                            logger.exception("[proposal-bot] callback 처리 오류")
                        continue

                    if "message" in upd or "edited_message" in upd:
                        # 기존 챗봇으로 위임 (/잔고 /예약 /취소 등). 동기 함수라 스레드 실행.
                        try:
                            from app.services.telegram_chatbot import (
                                process_update, try_emergency_stop_async,
                            )
                            # ★긴급정지만 이 루프 위에서 처리한다★ (2026-09-14) 매매
                            #   엔진 task 는 이 루프에 붙어 있다 — 스레드로 넘기면
                            #   남의 루프에서 취소를 걸게 되어 실제로는 안 멈춘다.
                            #   해당 명령이 아니면 `None` 이라 종전과 같은 길로 간다.
                            if await try_emergency_stop_async(upd) is not None:
                                continue
                            await asyncio.to_thread(process_update, upd)
                        except Exception:
                            logger.exception("[proposal-bot] message 위임 오류")
                        continue
            except Exception as exc:  # noqa: BLE001
                logger.warning("[proposal-bot] 폴링 오류(10초 후 재시도): %s", exc)
                await asyncio.sleep(10)
