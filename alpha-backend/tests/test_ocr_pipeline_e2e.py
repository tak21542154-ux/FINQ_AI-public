"""D10 — 실 OCR → 종목매칭 → 제안 파이프라인 E2E 검증 (2026-07).

검증 목표(§178 정직 우선):
  1) 실 OCR(easyocr/pytesseract)로 한글 종목명 이미지 → 텍스트 추출(텍스트 폴백 아님) 확인.
  2) stock_matcher — 정확명 매칭 성공, OCR 오인식/짧은명은 길이비율 가드로 안전 제외
     (오매칭보다 미매칭이 안전).
  3) 이미지 바이트 → ocr_engine → stock_matcher → matched 종목 리스트 E2E(제안까지, 실주문 X).
     매칭 실패 종목은 정직히 제외.
  4) OCR 엔진 미가용 시 폴백이 여전히 정직(가짜 매칭 금지 — OCRUnavailable 예외).

★ 실주문/실발송 없음 — OCR→매칭 파이프라인만 검증.★
★ 실 OCR 경로가 없으면(easyocr/pytesseract 미설치) 해당 테스트는 정직하게 skip.★
"""
from __future__ import annotations

import io
import os

import pytest

from app.ai import ocr_engine, stock_matcher

# 합성 이미지에 쓸 한글 폰트 후보(Windows 기본 malgun 우선).
_FONT_CANDIDATES = [
    "C:/Windows/Fonts/malgun.ttf",
    "C:/Windows/Fonts/malgunbd.ttf",
    "C:/Windows/Fonts/HANDotum.ttf",
    "C:/Windows/Fonts/gulim.ttc",
]


def _find_font() -> str | None:
    for p in _FONT_CANDIDATES:
        if os.path.exists(p):
            return p
    return None


def _render_names_png(names: list[str], font_path: str, size: int = 48) -> bytes:
    """종목명 리스트를 한 줄씩 그린 흰 배경 PNG 바이트 생성(실 OCR 입력용)."""
    from PIL import Image, ImageDraw, ImageFont

    line_h = size + 22
    img = Image.new("RGB", (480, line_h * len(names) + 40), "white")
    draw = ImageDraw.Draw(img)
    font = ImageFont.truetype(font_path, size)
    y = 20
    for n in names:
        draw.text((30, y), n, fill="black", font=font)
        y += line_h
    buf = io.BytesIO()
    img.save(buf, "PNG")
    return buf.getvalue()


#: `_real_ocr_available()` 의 1회 측정 결과 캐시(None = 아직 안 재 봄).
_REAL_OCR_USABLE: bool | None = None

#: 건너뛸 때 적는 사유.
#  ★"미설치" 라고만 적지 않는다★ 이 PC 에서 easyocr 는 **설치돼 있다.**
#  그렇게 적어 두면 다음 사람이 「설치돼 있는데 왜?」 하고 헤맨다(§178 —
#  사실대로 적는다). 실제 상태는 「설치는 됐는데 이 프로세스에서 안 돌아간다」다.
_SKIP_REASON = (
    "실 OCR 엔진을 «쓸 수 없는» 프로세스 — 미설치이거나, 설치돼 있어도 초기화가 "
    "안 되는 상태(이 PC 는 easyocr 가 import 는 되지만 약 50% 확률로 OpenCV 에서 "
    "터진다). 제품 결함이 아니라 환경이다"
)


def _real_ocr_available() -> bool:
    """실 OCR 엔진이 **실제로 돌아가는가**(모듈이 있는가가 아니다).

    ★고친 문제 (2026-09-15)★ 종전에는 `ocr_engine.ocr_available()` 을 그대로
    돌려줬다. 그 함수는 스스로 독스트링에 적어 둔 대로 **모듈이 import 되는지만**
    본다. 그런데 이 PC 에서는

        pytesseract → 미설치(ModuleNotFoundError)
        easyocr     → import 는 되는데 **쓰면 OpenCV C++ 예외로 터질 때가 있다**

    이라서 `ocr_available()` 이 True 를 돌려주고, skipif 가 건너뛰지 않고,
    테스트 셋이 **실패**했다. 「OCR 이 깨졌다」처럼 보이지만 제품 결함이 아니다.

    ★그 «때가 있다» 를 실제로 셌다 — 추측이 아니다★ 새 프로세스를 여섯 번 띄워
    빈 이미지를 넣어 보니 **세 번 성공, 세 번 실패**했다(약 50%). 한 프로세스
    안에서는 결과가 뒤집히지 않는다 — 실패한 프로세스는 두 번째 시도도 실패했고
    (3/3), 성공한 프로세스는 이어서 세 번 더 불러도 전부 성공했다. 즉 **프로세스가
    뜰 때 정해지는 조건**이지 일시적 경합이 아니다. 그래서 재시도를 넣지 않았다
    (넣어도 안 된다는 것을 재 보고 확인했다) — 프로세스당 한 번만 재고 캐시한다.

    ★운영에는 영향이 없다★ `ocr_available()` 을 부르는 곳은 이 테스트뿐이고,
    운영 경로(`app/api/routes/ai_propose.py`)는 `extract_lines()` 를 직접 불러
    `OCRUnavailable` 을 잡아 종목명 텍스트 폴백으로 내려간다(그 응답에 어느 경로를
    썼는지 `ocr_path` 로 적는다). 그래서 이 회차는 **테스트 가드만** 고친다.

    ★그래서 여기서는 «실제로 한 번 돌려 본다»★ 작은 흰 이미지를 넣어 보고,
    터지면 못 쓰는 것으로 본다. 엔진 초기화가 느릴 수 있어 결과를 캐시한다
    (easyocr 는 첫 호출에 모델을 내려받는다).
    """
    global _REAL_OCR_USABLE
    if _REAL_OCR_USABLE is not None:
        return _REAL_OCR_USABLE

    if not ocr_engine.ocr_available():
        _REAL_OCR_USABLE = False          # 모듈조차 없다 — 더 볼 것도 없다
        return False

    try:
        from PIL import Image
        buf = io.BytesIO()
        Image.new("RGB", (64, 32), "white").save(buf, "PNG")
        # 빈 이미지라 «아무 글자도 못 읽는 것」은 정상이다. 여기서 보는 것은
        # 「엔진이 터지지 않고 끝까지 돌았는가」뿐이다.
        ocr_engine.extract_lines(buf.getvalue())
        _REAL_OCR_USABLE = True
    except Exception:  # noqa: BLE001 — OCRUnavailable·OpenCV C++ 예외·그 밖 전부
        _REAL_OCR_USABLE = False
    return _REAL_OCR_USABLE


def _index_has(name: str) -> bool:
    """현재 로드된 종목 인덱스에 해당 정확 종목명이 있는지(없으면 데이터 부재 → 정직 skip)."""
    by_norm, _src = stock_matcher._get_index()  # type: ignore[attr-defined]
    return stock_matcher._norm(name) in by_norm  # type: ignore[attr-defined]


# ══════════════════════════════════════════════════════════════════════════════
# 1. 실 OCR — 합성 한글 종목명 이미지 → 텍스트 추출(텍스트 폴백 아님)
# ══════════════════════════════════════════════════════════════════════════════
class TestRealOcrExtract:
    # ★전수 pytest가 10시간·5회차 연속 "요약 줄 없음"으로 죽었다(2026-10-18, DEV_LOOP.md
    #   10-17 18:00~10-18 02:00)★ 범인은 이 테스트다 — 실 OCR 엔진(양자화 LSTM) 추론이
    #   이 PC 의 전역 --timeout=120 보다 오래 걸릴 때가 있다(다른 에이전트·프로세스가
    #   동시에 CPU를 쓰는 중이면 더 그렇다). 단독 재실행에서도 같은 자리에서 멈췄다 —
    #   "매달림" 버그가 아니라 "느린데 시간이 짧다"다. 실엔진 추론이라 느린 게 정상이니
    #   이 테스트만 넉넉히 준다(전역 120초는 그대로 — 다른 테스트의 진짜 멈춤은 여전히 잡힌다).
    @pytest.mark.timeout(300)
    @pytest.mark.skipif(not _real_ocr_available(), reason=_SKIP_REASON)
    def test_extract_lines_uses_real_engine(self):
        """실 OCR 엔진으로 한글 종목명을 추출하고 엔진명이 실엔진(텍스트폴백 아님)인지 확인."""
        font = _find_font()
        if not font:
            pytest.skip("한글 폰트 없음 — 합성 이미지 생성 불가")
        png = _render_names_png(["삼성전자", "기아", "NAVER"], font)
        lines, engine = ocr_engine.extract_lines(png)
        # 엔진명은 easyocr(...) 또는 pytesseract(...) — '텍스트 폴백'이 아님(§178 실경로 확인).
        assert engine.startswith(("easyocr", "pytesseract")), f"실 OCR 엔진이 아님: {engine}"
        assert lines, "OCR 결과가 비어있음"
        joined = " ".join(lines)
        # 가장 신뢰도 높은 '삼성전자'는 인식돼야 함.
        assert "삼성" in joined, f"삼성전자 미인식: {lines}"


# ══════════════════════════════════════════════════════════════════════════════
# 2. 이미지 → OCR → 매칭 → 제안 리스트 E2E (실 OCR 경로)
# ══════════════════════════════════════════════════════════════════════════════
class TestOcrToMatchE2E:
    # 위 TestRealOcrExtract 와 같은 이유(실 OCR 엔진 추론 — 전역 120초보다 느릴 수 있다).
    @pytest.mark.timeout(300)
    @pytest.mark.skipif(not _real_ocr_available(), reason=_SKIP_REASON)
    def test_image_bytes_to_matched_symbols(self):
        """이미지 바이트 → ocr_engine → stock_matcher → matched 종목 리스트(실 OCR)."""
        font = _find_font()
        if not font:
            pytest.skip("한글 폰트 없음")
        # 종목 인덱스에 대상 종목이 있어야 매칭 가능 — 없으면(데이터 부재) 정직 skip.
        if not _index_has("삼성전자"):
            pytest.skip(f"종목 인덱스에 삼성전자 없음(source={stock_matcher.index_source()}) — 데이터 부재")

        png = _render_names_png(["삼성전자", "기아", "NAVER"], font)

        # 파이프라인: OCR → 후보 정리 → 매칭
        lines, engine = ocr_engine.extract_lines(png)
        assert engine.startswith(("easyocr", "pytesseract"))
        cands = stock_matcher.clean_name_candidates(lines)
        matched, unmatched = stock_matcher.match_names(cands)

        codes = {m["code"] for m in matched}
        # 삼성전자(005930)는 반드시 매칭.
        assert "005930" in codes, f"삼성전자 매칭 실패: matched={matched} unmatched={unmatched}"
        # 매칭된 모든 코드는 실제 6자리 종목코드(가짜 코드 생성 금지 §178).
        for m in matched:
            assert len(m["code"]) == 6 and m["code"].isdigit(), f"비정상 코드: {m}"
            assert m["name"], "종목명 비어있음"

    # 위와 같은 이유.
    @pytest.mark.timeout(300)
    @pytest.mark.skipif(not _real_ocr_available(), reason=_SKIP_REASON)
    def test_pipeline_excludes_unrecognized_honestly(self):
        """존재하지 않는 종목명 이미지는 매칭 실패로 정직히 제외(가짜 매칭 금지)."""
        font = _find_font()
        if not font:
            pytest.skip("한글 폰트 없음")
        png = _render_names_png(["없는종목명칭입니다"], font)
        lines, _engine = ocr_engine.extract_lines(png)
        cands = stock_matcher.clean_name_candidates(lines)
        matched, unmatched = stock_matcher.match_names(cands)
        # 상장 종목이 아니므로 matched 는 비어야 정직. (가짜 코드로 채우면 안 됨)
        assert matched == [], f"존재하지 않는 종목이 매칭됨(위조): {matched}"


# ══════════════════════════════════════════════════════════════════════════════
# 3. stock_matcher 단위 — 정확 매칭 / 길이비율 가드 / 노이즈 정리 (OCR 불필요)
# ══════════════════════════════════════════════════════════════════════════════
class TestStockMatcherGuards:
    def test_exact_match(self):
        if not _index_has("삼성전자"):
            pytest.skip(f"종목 인덱스에 삼성전자 없음(source={stock_matcher.index_source()})")
        res = stock_matcher.match_one("삼성전자")
        assert res is not None
        code, name = res
        assert code == "005930"

    def test_short_name_not_partial_matched(self):
        """짧은 오인식 토큰이 긴 종목명에 부분일치로 오매칭되지 않음(길이비율 가드)."""
        # 'SK'(2글자)는 수많은 'SK...' 종목의 부분이라 유일하지 않거나 비율 미달 → None.
        # 오매칭보다 미매칭이 안전(§178).
        res = stock_matcher.match_one("SK")
        # SK 단독으로 특정 종목이 확정되면 안 됨(모호/비율 가드로 제외).
        if res is not None:
            # 혹시 정확명 'SK'(034730 SK㈜) 매칭이면 그건 정확 일치라 허용.
            code, name = res
            assert stock_matcher._norm(name) == stock_matcher._norm("SK"), (  # type: ignore[attr-defined]
                f"짧은명 오매칭 의심: {res}"
            )

    def test_clean_name_candidates_filters_noise(self):
        """OCR 라인의 숫자/가격/등락/6자리코드 노이즈를 제거하고 종목명만 남긴다."""
        raw = [
            "삼성전자  71,000  +1.2%",
            "005930",
            "+2.34%",
            "123,456",
            "기아",
            "   ",
        ]
        cands = stock_matcher.clean_name_candidates(raw)
        # 종목명 후보만: 삼성전자, 기아. (숫자/코드/등락률 제외)
        assert "기아" in cands
        assert any(c.startswith("삼성전자") for c in cands)
        assert "005930" not in cands
        assert "+2.34%" not in cands
        assert "123,456" not in cands

    def test_empty_input_no_match(self):
        """빈 입력 → 빈 결과(정직 빈 상태)."""
        matched, unmatched = stock_matcher.match_names([])
        assert matched == [] and unmatched == []


# ══════════════════════════════════════════════════════════════════════════════
# 4. OCR 엔진 미가용 폴백 — 여전히 정직(가짜 매칭 금지)
# ══════════════════════════════════════════════════════════════════════════════
class TestOcrUnavailableHonest:
    def test_extract_raises_when_no_engine(self, monkeypatch):
        """pytesseract/easyocr 둘 다 실패하면 OCRUnavailable 예외(가짜 텍스트 날조 금지)."""
        def _boom(_b):
            raise ImportError("engine missing (test)")

        monkeypatch.setattr(ocr_engine, "_try_pytesseract", _boom)
        monkeypatch.setattr(ocr_engine, "_try_easyocr", _boom)
        with pytest.raises(ocr_engine.OCRUnavailable):
            ocr_engine.extract_lines(b"\x89PNG-not-real")

    def test_no_engine_means_no_fake_symbols(self, monkeypatch):
        """엔진 미가용 시 매칭 파이프라인에 종목이 흘러가지 않음(빈 결과가 정직)."""
        def _boom(_b):
            raise ImportError("engine missing (test)")

        monkeypatch.setattr(ocr_engine, "_try_pytesseract", _boom)
        monkeypatch.setattr(ocr_engine, "_try_easyocr", _boom)
        raw_lines: list[str] = []
        try:
            raw_lines, _ = ocr_engine.extract_lines(b"whatever")
        except ocr_engine.OCRUnavailable:
            raw_lines = []
        # OCR 실패 → 후보 없음 → 매칭 없음(가짜 종목 주입 금지 §178).
        cands = stock_matcher.clean_name_candidates(raw_lines)
        matched, _unmatched = stock_matcher.match_names(cands)
        assert matched == []
