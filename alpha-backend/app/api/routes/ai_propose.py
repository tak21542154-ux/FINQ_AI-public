"""AI 전략제안 텔레그램 트리거 (2026-07).

POST /api/ai/telegram-propose  (관리자 인증)
  - body 로 종목 리스트를 주면 그대로, 없으면 `/api/ai/scan` 상위 BUY 후보로
    proposal 생성 + 텔레그램 [예]/[아니오] 발송.
  - 회장님이 이 엔드포인트로 전체 흐름(발송)을 검증. 실제 [예] 클릭은 사람이.

POST /api/ai/image-propose  (관리자 인증)
  - 종목명 이미지 업로드 → OCR로 종목명 추출 → 종목코드 매칭 → 각 종목 전략 제안 →
    텔레그램 배치 [예]/[아니오] 발송("N개 전부 등록하시겠습니까?").
  - OCR 폴백: pytesseract → easyocr → (둘 다 없으면) form/json symbols 텍스트.

⚠️ 신규 '주문' 실행 없음 — 예약매매 '등록'(사용자 버튼 동의)까지만. (§6/§178)
"""
from __future__ import annotations

import json
import logging
import re
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from pydantic import BaseModel, Field

from app.api.deps import get_current_admin
from app.models.models import User
from app.services import strategy_proposal_bot as prop_bot

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/ai", tags=["AI"])


class ProposeItem(BaseModel):
    code: str
    name: str = ""
    asset: str = "stock"           # 'stock' | 'coin'
    score: Optional[float] = None
    reason: str = ""
    suggested: Dict[str, Any] = Field(default_factory=dict)  # {drop_pct,tiers,multiplier,take_profit_pct,stop_loss_pct}


class ProposeBody(BaseModel):
    items: Optional[List[ProposeItem]] = None
    chat_id: Optional[str] = None          # 미지정 시 TELEGRAM_ALERT_CHAT_ID (마스터)
    instance_id: Optional[int] = None      # 미지정 시 마스터 첫 활성 인스턴스
    top_n: int = Field(default=3, ge=1, le=10)   # scan 사용 시 상위 N
    only_buy: bool = True                  # scan 사용 시 action=='BUY' 만
    # 국내주식 전략의 주문 접수 거래소. 배치(image-propose)는 이미 받는데 이 경로는
    # 0건이라 단건 제안으로 등록된 국내주식은 **전부** auto(20:00)였다.
    # 기본값 'auto' 는 지금 값과 같아 안 보내던 호출은 한 글자도 달라지지 않는다.
    venue: str = "auto"


@router.post("/telegram-propose", summary="[관리자] AI 포착 종목 → 텔레그램 [예/아니오] 제안 발송")
async def telegram_propose(
    body: ProposeBody,
    _admin: User = Depends(get_current_admin),
):
    """proposal 생성 + 텔레그램 발송.

    - body.items 있으면 그 리스트로 발송.
    - 없으면 signal_scanner.scan() 실행 → 상위 후보(only_buy 시 BUY만)로 발송.

    `venue` — [예] 로 등록될 **국내주식** 전략의 주문 접수 거래소.
    'auto'(자동 라우팅 SOR, 평일 08:00~20:00) | 'krx'(정규장만, 09:00~15:30).
    배치 경로(`/image-propose`)는 이미 받는데 여기는 0건이라, 같은 종목이라도
    «배치로 보내면 좁힐 수 있고 단건으로 보내면 못 좁혔다». 코인 종목에는
    적용되지 않는다.
    """
    # 고를 수 있는 값은 배치(image-propose)·PC 등록 폼과 같은 둘.
    # ★조용히 고쳐 넣지 않는다(§178)★ 못 받는 값을 `auto` 로 바꿔 놓고 성공이라고
    # 답하면, 보낸 사람은 좁혀 보낸 줄 안다.
    venue = (body.venue or "auto").strip().lower()
    if venue not in prop_bot.PROPOSAL_VENUE_CHOICES:
        raise HTTPException(
            status_code=400,
            detail=(
                f"venue 는 {' | '.join(prop_bot.PROPOSAL_VENUE_CHOICES)} 중 하나여야 "
                f"합니다(받은 값: {venue!r})."
            ),
        )

    items: List[Dict[str, Any]]
    source: str
    if body.items:
        items = [it.model_dump() for it in body.items]
        source = "body"
    else:
        from app.ai import signal_scanner
        scan = await signal_scanner.scan(force=True)
        cands = scan.get("items", [])
        if body.only_buy:
            buys = [c for c in cands if c.get("action") == "BUY"]
            cands = buys or cands   # BUY 없으면 상위 WATCH 로 폴백(발송 검증 목적)
        items = cands[: body.top_n]
        source = "ai_scan"

    if not items:
        return {"ok": False, "reason": "발송할 후보가 없습니다.", "source": source}

    result = prop_bot.send_strategy_proposal(
        user_id=None,
        items=items,
        chat_id=body.chat_id,
        instance_id=body.instance_id,
        venue=venue,
    )
    # 보낸 사람이 «무엇으로 나갔는지» 응답만 보고 알 수 있어야 한다(배치와 같은 규약).
    return {"ok": True, "source": source, "venue": venue, **result}


# ─────────────────────────────────────────────────────────────────────────────
# 이미지 OCR → 다종목 배치 전략 제안 (POST /api/ai/image-propose)
# ─────────────────────────────────────────────────────────────────────────────
def _build_proposal_items(matched: List[Dict[str, str]]) -> List[Dict[str, Any]]:
    """매칭된 종목({code,name,query}) → 제안 items({code,name,asset,score,reason,suggested}).

    각 종목의 suggested 는 signal_scanner 의 실지표 파생(_scan_stock_sync)에서 산출.
    실데이터가 없으면(FDR 조회 실패 등) 보수적 기본 파라미터로 채우되, reason 에 '지표 부족' 명시(정직).
    """
    from app.ai import signal_scanner
    from app.ai.fdr_budget import map_with_fdr_budget

    # 실지표 파생 기본값(난수 아님) — 데이터 없을 때만 사용하는 보수적 안전값.
    fallback_suggested = {
        "drop_pct": 5.0, "tiers": 3, "multiplier": 1.0,
        "take_profit_pct": 5.0, "stop_loss_pct": 7.0,
    }

    # ★종전에는 종목마다 «순서대로» FDR 일봉을 불렀고, 그 호출에 타임아웃이 없었다★
    #   상대가 답을 멈추면 이 요청은 영영 돌았다(BACKLOG `ᶠᵈʳ-c` · market.py 와 같은 병).
    #   이제 묶인 풀에서 병렬로 받고 **전체 벽시계 예산**(`AI_FDR_BATCH_TIMEOUT_SEC`,
    #   기본 12초)을 준다. 예산 안에 못 온 자리는 아래의 **이미 있던 정직한 폴백**
    #   (「지표 데이터 부족」)으로 간다 — 새 사유를 짓지 않고, 고객이 올린 종목을
    #   목록에서 지우지도 않는다(§178).
    def _scan(m: Dict[str, str]):
        return signal_scanner._scan_stock_sync(m["code"], m.get("name") or m["code"])

    scans = map_with_fdr_budget(_scan, list(matched))

    out: List[Dict[str, Any]] = []
    for m, scanned in zip(matched, scans):
        code = m["code"]
        name = m.get("name") or code
        item: Dict[str, Any]
        if scanned and scanned.get("suggested"):
            item = {
                "code": code,
                "name": name,
                "asset": "stock",
                "score": scanned.get("score"),
                "reason": scanned.get("reason") or "기술적 지표 파생",
                "suggested": scanned["suggested"],
            }
        else:
            item = {
                "code": code,
                "name": name,
                "asset": "stock",
                "score": None,
                "reason": "지표 데이터 부족 — 보수적 기본값(참고용 §178)",
                "suggested": dict(fallback_suggested),
            }
        out.append(item)
    return out


def _parse_int_list(text: Optional[str]) -> List[int]:
    """user_ids 텍스트(JSON 배열/쉼표/공백/줄바꿈) → int 리스트."""
    text = (text or "").strip()
    if not text:
        return []
    raw: List[Any]
    try:
        arr = json.loads(text)
        raw = arr if isinstance(arr, list) else [arr]
    except Exception:
        raw = re.split(r"[\s,]+", text)
    out: List[int] = []
    for x in raw:
        try:
            out.append(int(str(x).strip()))
        except (TypeError, ValueError):
            continue
    return out


@router.post("/image-propose", summary="[관리자] 종목명 이미지 OCR → 다종목 배치 전략 제안(텔레그램/앱)")
async def image_propose(
    file: Optional[UploadFile] = File(default=None, description="종목명 이미지(png/jpg 등)"),
    symbols: Optional[str] = Form(default=None, description="OCR 폴백 — 종목명 텍스트(줄바꿈/JSON배열/쉼표 구분)"),
    chat_id: Optional[str] = Form(default=None, description="특정 chat 단건 발송(어드민 검증용). 지정 시 대상선택 무시."),
    instance_id: Optional[int] = Form(default=None),
    venue: str = Form(
        default="auto",
        description=(
            "국내주식 주문 접수 거래소 — 'auto'(자동 라우팅, 평일 08:00~20:00) | "
            "'krx'(정규장만, 09:00~15:30). 코인 종목에는 적용되지 않는다."
        ),
    ),
    send_telegram: bool = Form(default=True),
    target: str = Form(default="all", description="발송 대상: all(전체) | segment(세그먼트) | users(특정 사용자) | master(마스터 검증)"),
    user_ids: Optional[str] = Form(default=None, description="target=users 일 때 대상 user id (JSON/쉼표/공백 구분)"),
    segment: Optional[str] = Form(default=None, description="target=segment 일 때 라이선스 등급(trial/starter/pro/vip/gold/platinum/diamond 등)"),
    dry_run: bool = Form(default=False, description="True 면 실제 텔레그램 발송 없이 대상/경로만 검증(§178)"),
    _admin: User = Depends(get_current_admin),
):
    """종목명 이미지 → OCR → 종목코드 매칭 → 배치 제안.

    흐름:
      1. file 있으면 OCR(pytesseract→easyocr) 로 종목명 라인 추출.
         OCR 엔진 없고 symbols 도 없으면 명확한 에러.
      2. symbols 텍스트가 오면 그것을 종목명 후보로(또는 OCR 결과에 추가).
      3. 종목코드 매칭(FDR StockListing/DB stocks) — 실패 종목은 제외 + 응답 표기(정직).
      4. 매칭 종목별 전략 제안(실지표 파생) 산출.
      5. send_telegram 이면 배치 [예]/[아니오] 발송. 앱은 items 로 인앱 배치등록 가능.

    ⚠️ 여기서는 '주문' 없음 — 배치 등록 확인 발송까지만. [예]는 사람/앱이.

    `venue` — 국내주식 전략이 **몇 시까지 주문을 내는지**. 여태 이 경로가 값을 안
    실어 텔레그램 [예] 로 등록한 전략은 전부 `auto`(20:00 까지)였다. 앱의 같은
    화면(이미지 제안 모달)은 이미 고르게 하고 있어 **같은 제안인데 누른 곳에 따라
    접수 시간대가 갈렸다.** 기본값 `auto` 는 지금 값과 같아 안 보내던 호출은
    한 글자도 달라지지 않는다.
    """
    from app.ai import ocr_engine, stock_matcher

    # 고를 수 있는 값은 앱 등록 폼과 같은 둘(`PROPOSAL_VENUE_CHOICES`).
    # ★조용히 고쳐 넣지 않는다(§178)★ `nxt` 처럼 못 받는 값이 오면 `auto` 로
    # 바꿔 놓고 성공이라고 답하면, 보낸 사람은 좁혀 보낸 줄 안다.
    venue = (venue or "auto").strip().lower()
    if venue not in prop_bot.PROPOSAL_VENUE_CHOICES:
        raise HTTPException(
            status_code=400,
            detail=(
                f"venue 는 {' | '.join(prop_bot.PROPOSAL_VENUE_CHOICES)} 중 하나여야 "
                f"합니다(받은 값: {venue!r})."
            ),
        )

    raw_lines: List[str] = []
    ocr_path = "none"

    # (a) symbols 텍스트 파싱 (JSON 배열 / 줄바꿈 / 쉼표)
    def _parse_symbols(text: str) -> List[str]:
        text = (text or "").strip()
        if not text:
            return []
        try:
            arr = json.loads(text)
            if isinstance(arr, list):
                return [str(x).strip() for x in arr if str(x).strip()]
        except Exception:
            pass
        parts = re.split(r"[\n,]+", text)
        return [p.strip() for p in parts if p.strip()]

    symbol_lines = _parse_symbols(symbols) if symbols else []

    # (b) 이미지 OCR 시도
    _MAX_IMAGE_BYTES = 10 * 1024 * 1024  # 10MB 상한 (메모리/DoS 방지)
    if file is not None:
        try:
            content = await file.read()
        except Exception as e:  # noqa: BLE001
            raise HTTPException(status_code=400, detail=f"이미지 읽기 실패: {e}")
        if content and len(content) > _MAX_IMAGE_BYTES:
            raise HTTPException(
                status_code=413,
                detail=f"이미지 크기 초과 ({len(content) / 1024 / 1024:.1f}MB). 최대 10MB",
            )
        if content:
            try:
                lines, engine = ocr_engine.extract_lines(content)
                raw_lines = lines
                ocr_path = engine
            except ocr_engine.OCRUnavailable as e:
                # OCR 엔진 없음 — symbols 폴백이 있으면 그걸로 진행, 없으면 명확한 에러.
                if not symbol_lines:
                    raise HTTPException(
                        status_code=422,
                        detail=str(e),
                    )
                ocr_path = "symbols_fallback(ocr_unavailable)"
            except Exception as e:  # noqa: BLE001
                logger.warning("[image-propose] OCR 예외: %s", e)
                if not symbol_lines:
                    raise HTTPException(status_code=500, detail=f"OCR 처리 오류: {e}")
                ocr_path = "symbols_fallback(ocr_error)"

    # 이미지도 없고 symbols 도 없음
    if not raw_lines and not symbol_lines:
        raise HTTPException(
            status_code=400,
            detail="이미지 파일(file) 또는 종목명 텍스트(symbols) 중 하나는 필요합니다.",
        )

    # (c) 종목명 후보 정리 (OCR 라인 노이즈 제거) + symbols 병합
    ocr_names = stock_matcher.clean_name_candidates(raw_lines) if raw_lines else []
    # symbols 는 사용자가 직접 준 것이므로 최소 정리만
    all_names: List[str] = []
    seen = set()
    for nm in ocr_names + symbol_lines:
        k = nm.strip().lower().replace(" ", "")
        if k and k not in seen:
            seen.add(k)
            all_names.append(nm.strip())

    if not all_names:
        return {
            "ok": False,
            "reason": "종목명을 인식하지 못했습니다.",
            "ocr_path": ocr_path,
            "recognized_names": [],
            "matched": [],
            "unmatched": [],
        }

    # (d) 종목코드 매칭
    matched, unmatched = stock_matcher.match_names(all_names)
    if not matched:
        return {
            "ok": False,
            "reason": "인식한 종목명이 상장 종목과 매칭되지 않았습니다.",
            "ocr_path": ocr_path,
            "match_source": stock_matcher.index_source(),
            "recognized_names": all_names,
            "matched": [],
            "unmatched": unmatched,
        }

    # (e) 전략 제안 산출(실지표 파생)
    items = _build_proposal_items(matched)

    # (f) 텔레그램 배치 발송(옵션)
    #  - chat_id 명시: 특정 chat 단건(어드민 검증). 기존 단일 경로.
    #  - 그 외: 대상 선택(전체/세그먼트/특정 사용자)로 다수 고객에게 브로드캐스트.
    #    링크된 chat_id 로만 발송(§178). dry_run 이면 실발송 없이 경로/대상만 검증.
    telegram: Dict[str, Any] = {"sent": False}
    if send_telegram:
        if chat_id:
            res = prop_bot.send_strategy_batch_proposal(
                user_id=None,
                items=items,
                chat_id=chat_id,
                instance_id=instance_id,
                venue=venue,
            )
            telegram = {"mode": "single", "sent": bool(res.get("ok")), **res}
        else:
            res = prop_bot.send_strategy_batch_broadcast(
                items,
                target=target,
                user_ids=_parse_int_list(user_ids),
                segment=segment,
                instance_id=instance_id,
                venue=venue,
                dry_run=dry_run,
            )
            # 브로드캐스트: res 의 sent/failed/planned 는 '정수 집계'(정직). 별도 boolean 을
            # 덮어쓰지 않는다 — dry_run 이면 sent=0, planned=대상수. UI 가 집계로 판정.
            telegram = {"mode": "broadcast", **res}

    logger.info(
        "[image-propose] ocr=%s 인식 %d개 → 매칭 %d개(제외 %d) telegram=%s",
        ocr_path, len(all_names), len(matched), len(unmatched),
        {k: telegram.get(k) for k in ("mode", "dry_run", "recipients_total", "sent", "failed")},
    )

    return {
        "ok": True,
        "ocr_path": ocr_path,
        "match_source": stock_matcher.index_source(),
        "recognized_names": all_names,
        "matched_count": len(matched),
        "excluded_count": len(unmatched),
        "unmatched": unmatched,
        "items": items,          # 인앱 배치등록용 ({code,name,asset,score,reason,suggested})
        # 텔레그램 [예] 로 등록될 국내주식 전략의 접수 거래소. 보낸 사람이 무엇으로
        # 나갔는지 응답만 보고 알 수 있어야 한다(코인 종목에는 걸리지 않는다).
        "venue": venue,
        "telegram": telegram,
    }
