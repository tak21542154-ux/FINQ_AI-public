"""ocr_engine.py — 이미지에서 한국어 종목명 라인 추출 (OCR 폴백 체인, 2026-07).

폴백 체인(회장님 지시 — OCR로 충분):
  ① pytesseract  : tesseract 바이너리 + 한국어(kor) traineddata 있으면 사용.
  ② easyocr      : Reader(['ko','en']) — pytesseract 실패/미설치 시.
  ③ 없음         : 둘 다 없으면 OCRUnavailable 예외 → 호출자가 symbols 텍스트 폴백 유도.

무거운 강제설치 금지 — 설치돼 있으면 쓰고, 없으면 명확한 안내로 흐름은 동작(텍스트 폴백).
어떤 경로를 썼는지 로그로 남긴다.
"""
from __future__ import annotations

import logging
from typing import List, Tuple

logger = logging.getLogger(__name__)


class OCRUnavailable(RuntimeError):
    """pytesseract/easyocr 둘 다 사용 불가."""


def _lines_from_text(text: str) -> List[str]:
    lines = [ln.strip() for ln in (text or "").splitlines()]
    return [ln for ln in lines if ln]


def _try_pytesseract(image_bytes: bytes) -> Tuple[List[str], str]:
    """pytesseract 로 OCR. 실패 시 예외."""
    import io
    import pytesseract  # 지연 import — 없으면 ImportError
    from PIL import Image  # pytesseract 는 PIL 필요

    img = Image.open(io.BytesIO(image_bytes))
    # 한국어 우선, 실패하면 기본 lang. (kor traineddata 없으면 pytesseract 가 예외)
    try:
        text = pytesseract.image_to_string(img, lang="kor+eng")
        engine = "pytesseract(kor+eng)"
    except Exception:
        text = pytesseract.image_to_string(img)
        engine = "pytesseract(default)"
    return _lines_from_text(text), engine


def _try_easyocr(image_bytes: bytes) -> Tuple[List[str], str]:
    """easyocr 로 OCR. 실패 시 예외. (Reader 초기화는 무겁지만 1회 캐시)"""
    import numpy as np  # easyocr 의존
    from PIL import Image
    import io

    reader = _get_easyocr_reader()
    img = Image.open(io.BytesIO(image_bytes)).convert("RGB")
    arr = np.array(img)
    # detail=0 → 텍스트 문자열 리스트만
    results = reader.readtext(arr, detail=0, paragraph=False)
    lines = [str(r).strip() for r in results if str(r).strip()]
    return lines, "easyocr(ko,en)"


_EASYOCR_READER = None


def _get_easyocr_reader():
    global _EASYOCR_READER
    if _EASYOCR_READER is None:
        import easyocr  # 지연 import
        _EASYOCR_READER = easyocr.Reader(["ko", "en"], gpu=False)
    return _EASYOCR_READER


def extract_lines(image_bytes: bytes) -> Tuple[List[str], str]:
    """이미지 바이트 → (텍스트 라인 리스트, 사용 엔진명).

    폴백: pytesseract → easyocr → OCRUnavailable.
    """
    errors: List[str] = []

    # ① pytesseract
    try:
        lines, engine = _try_pytesseract(image_bytes)
        logger.info("[ocr] %s 사용 — %d 라인 추출", engine, len(lines))
        return lines, engine
    except Exception as e:  # noqa: BLE001 (ImportError 포함)
        errors.append(f"pytesseract: {e}")
        logger.info("[ocr] pytesseract 사용 불가(%s) — easyocr 시도", e)

    # ② easyocr
    try:
        lines, engine = _try_easyocr(image_bytes)
        logger.info("[ocr] %s 사용 — %d 라인 추출", engine, len(lines))
        return lines, engine
    except Exception as e:  # noqa: BLE001
        errors.append(f"easyocr: {e}")
        logger.info("[ocr] easyocr 사용 불가(%s)", e)

    raise OCRUnavailable(
        "OCR 엔진(pytesseract/easyocr) 미설치 — 종목명을 텍스트로 보내거나 엔진을 설치하세요. "
        + " / ".join(errors)
    )


def ocr_available() -> bool:
    """OCR 엔진(pytesseract 또는 easyocr) 사용 가능 여부(모듈 존재만 확인)."""
    try:
        import pytesseract  # noqa: F401
        return True
    except Exception:
        pass
    try:
        import easyocr  # noqa: F401
        return True
    except Exception:
        pass
    return False
