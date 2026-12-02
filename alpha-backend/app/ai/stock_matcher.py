"""stock_matcher.py — 한국 종목명 → 종목코드 매칭 (OCR 이미지 전략등록용, 2026-07).

정직 원칙(§178):
  - 실제 상장 종목 마스터로만 매칭. 없는 종목은 매칭 실패로 정직하게 표기(가짜 코드 생성 금지).
  - 실데이터 소스 우선순위:
      ① FinanceDataReader StockListing('KRX')  — 전 상장 종목(~2800), 1시간 캐시.
      ② DB stocks 테이블(app.models.Stock)      — FDR 실패 시 폴백.
      ③ signal_scanner.STOCK_UNIVERSE           — 위 둘 다 실패 시 최소 폴백.

OCR 라인 노이즈(수량/등락/괄호/코드 등)를 걷어내고 종목명 후보만 정규화해 매칭한다.
매칭은 (1) 정확 일치 → (2) 공백/특수문자 제거 후 일치 → (3) 부분 포함(고유할 때만) 순.
"""
from __future__ import annotations

import logging
import re
import time
from typing import Dict, List, Optional, Tuple

logger = logging.getLogger(__name__)

# (name_norm -> (code, display_name)) 캐시 + 원본 (name -> code)
_CACHE: Dict[str, object] = {"ts": 0.0, "by_norm": None, "source": None}
_CACHE_TTL = 3600.0  # 1시간


def _norm(s: str) -> str:
    """매칭용 정규화 — 소문자화, 공백·괄호·특수문자 제거."""
    if not s:
        return ""
    s = s.strip().lower()
    # 괄호와 그 안 내용 제거 (예: '삼성전자(우)' → '삼성전자')는 하지 않음: 우선주 구분 유지.
    # 대신 공백/점/하이픈/쉼표 등만 제거.
    s = re.sub(r"[\s\.\-_,·|/\\]", "", s)
    return s


def _load_pairs() -> Tuple[List[Tuple[str, str]], str]:
    """(code, name) 목록과 소스명을 반환. FDR → DB → 유니버스 순 폴백."""
    # ① FinanceDataReader StockListing('KRX')
    #    ★예산 안에 못 받으면 ②·③ 로 간다★ FDR 상대가 답을 멈추면 이 호출은 영영
    #    돌았고, 이것을 부르는 `POST /api/ai/image-propose` 는 요청 스레드에서
    #    그대로 기다렸다(BACKLOG `ᶠᵈʳ-c`). 예산은 `AI_FDR_TIMEOUT_SEC`(기본 8초).
    try:
        from app.ai.fdr_budget import with_fdr_budget

        def _listing():
            import FinanceDataReader as fdr  # 지연 import
            return fdr.StockListing("KRX")

        df = with_fdr_budget(_listing)
        if df is not None and "Code" in df.columns and "Name" in df.columns and len(df) > 0:
            pairs = [
                (str(c).zfill(6), str(n))
                for c, n in zip(df["Code"].tolist(), df["Name"].tolist())
                if c and n
            ]
            if pairs:
                return pairs, "fdr_krx"
    except Exception as e:  # noqa: BLE001
        logger.warning("[stock_matcher] FDR StockListing 실패: %s", e)

    # ② DB stocks 테이블
    try:
        from app.db.database import SessionLocal
        from app.models.models import Stock
        db = SessionLocal()
        try:
            rows = db.query(Stock.code, Stock.name).all()
            pairs = [(str(c).zfill(6), str(n)) for c, n in rows if c and n]
            if pairs:
                return pairs, "db_stocks"
        finally:
            db.close()
    except Exception as e:  # noqa: BLE001
        logger.warning("[stock_matcher] DB stocks 조회 실패: %s", e)

    # ③ signal_scanner 유니버스 (최소 폴백)
    try:
        from app.ai.signal_scanner import STOCK_UNIVERSE
        pairs = [(str(c).zfill(6), str(n)) for c, n in STOCK_UNIVERSE]
        if pairs:
            return pairs, "scanner_universe"
    except Exception as e:  # noqa: BLE001
        logger.warning("[stock_matcher] 유니버스 폴백 실패: %s", e)

    return [], "none"


def _get_index() -> Tuple[Dict[str, Tuple[str, str]], str]:
    """정규화명 → (code, display_name) 인덱스 (캐시)."""
    now = time.time()
    if _CACHE["by_norm"] is not None and (now - float(_CACHE["ts"])) < _CACHE_TTL:  # type: ignore[arg-type]
        return _CACHE["by_norm"], _CACHE["source"]  # type: ignore[return-value]

    pairs, source = _load_pairs()
    by_norm: Dict[str, Tuple[str, str]] = {}
    for code, name in pairs:
        key = _norm(name)
        if key and key not in by_norm:
            by_norm[key] = (code, name)
    _CACHE["by_norm"] = by_norm
    _CACHE["source"] = source
    _CACHE["ts"] = now
    logger.info("[stock_matcher] 종목 인덱스 로드: %d개 (source=%s)", len(by_norm), source)
    return by_norm, source


# ── OCR 라인 정리 ──────────────────────────────────────────────────────────────
# 숫자만/등락률/가격/코드(6자리) 등은 종목명이 아님 — 종목명 후보만 남긴다.
_NUM_ONLY = re.compile(r"^[\d,\.\s%+\-원주₩]+$")
_CODE6 = re.compile(r"^\d{6}$")


def clean_name_candidates(raw_lines: List[str]) -> List[str]:
    """OCR 텍스트 라인들에서 종목명 후보만 추출/정리.

    - 각 라인을 공백/탭 기준으로도 쪼개 첫 토큰(보통 종목명)을 우선 후보로.
    - 숫자/등락률/가격/6자리코드만 있는 토큰 제외.
    - 중복 제거(원 순서 유지).
    """
    out: List[str] = []
    seen = set()
    for line in raw_lines or []:
        if not line:
            continue
        # 한 줄에 '종목명  현재가  등락률' 형태가 흔함 → 앞쪽 한글/영문 토큰을 종목명으로.
        # 먼저 전체 라인 정리
        candidates: List[str] = []
        stripped = line.strip()
        if stripped:
            candidates.append(stripped)
        # 공백 기준 첫 덩어리 (숫자 시작 전까지)
        m = re.match(r"^([가-힣A-Za-z][가-힣A-Za-z0-9&()\s]*?)(?=\s{2,}|\s*[\d\-+]|$)", stripped)
        if m:
            candidates.insert(0, m.group(1).strip())

        for cand in candidates:
            c = cand.strip()
            if not c or len(c) < 2:
                continue
            if _NUM_ONLY.match(c) or _CODE6.match(c):
                continue
            # 한글이나 영문이 하나도 없으면 종목명이 아님
            if not re.search(r"[가-힣A-Za-z]", c):
                continue
            key = _norm(c)
            if not key or key in seen:
                continue
            seen.add(key)
            out.append(c)
            break  # 라인당 첫 유효 후보만
    return out


# ── 공개: 매칭 ──────────────────────────────────────────────────────────────────
def match_one(name: str) -> Optional[Tuple[str, str]]:
    """단일 종목명 → (code, display_name). 실패 시 None.

    (1) 정규화 정확 일치 → (2) 부분 포함(유일할 때만).
    """
    by_norm, _src = _get_index()
    if not by_norm:
        return None
    key = _norm(name)
    if not key:
        return None
    # 1) 정확 일치
    hit = by_norm.get(key)
    if hit:
        return hit
    # 2) 부분 포함 — 후보가 정확히 1개일 때만(모호하면 실패 처리 = 정직).
    #    ⚠️ OCR 오인식 대비: 짧은 종목명이 긴 OCR 문자열에 부분일치해 엉뚱한 종목으로
    #    매칭되는 것 방지(예: 'SK'(SK홀딩스)가 'SK하이넉스'에 매칭 → 하이닉스 아님).
    #    k in key(종목명이 OCR명의 부분) 방향은 종목명이 OCR명의 대부분(≥70%)일 때만 인정.
    def _partial_ok(k: str) -> bool:
        if key in k:            # OCR명이 정식 종목명의 부분(더 긴 정식명) — 비교적 안전
            return True
        if k in key:            # 종목명이 OCR명의 부분 — 길이 비율 충분할 때만(짧은명 오매칭 차단)
            return len(k) >= 0.7 * len(key)
        return False
    contains = [v for k, v in by_norm.items() if _partial_ok(k)]
    if len(contains) == 1:
        return contains[0]
    return None


def match_names(names: List[str]) -> Tuple[List[Dict[str, str]], List[str]]:
    """종목명 리스트 → (matched, unmatched).

    matched: [{code, name, query}], unmatched: [원본 종목명...]
    중복 종목코드는 1회만.
    """
    matched: List[Dict[str, str]] = []
    unmatched: List[str] = []
    seen_codes = set()
    for nm in names or []:
        res = match_one(nm)
        if res is None:
            unmatched.append(nm)
            continue
        code, disp = res
        if code in seen_codes:
            continue
        seen_codes.add(code)
        matched.append({"code": code, "name": disp, "query": nm})
    return matched, unmatched


def index_source() -> str:
    """현재 로드된 종목 인덱스 소스명 (로그/응답 표기용)."""
    _get_index()
    return str(_CACHE.get("source") or "none")
