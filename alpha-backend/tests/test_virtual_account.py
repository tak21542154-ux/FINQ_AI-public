"""
test_virtual_account.py — 가상계좌 결제 서비스 테스트

세틀뱅크 연동 전까지는 수기 처리 모드가 기본.
- generate_hash: SHA256 해시 검증
- issue_virtual_account: 수기 모드 / API 모드
- process_webhook: 해시 검증, 등급 감지, 오류 처리
- manual_extend: 수동 연장 반환값 검증
"""
import hashlib
import pytest
import pytest_asyncio
from unittest.mock import patch, AsyncMock, MagicMock
from datetime import datetime, timedelta, timezone


# ═══════════════════════════════════════════════════════════════════════════
# generate_hash
# ═══════════════════════════════════════════════════════════════════════════

class TestGenerateHash:
    """세틀뱅크 SHA256 해시 생성"""

    def test_returns_sha256_hex(self):
        """64자 hex 문자열 반환"""
        from app.services.virtual_account import generate_hash
        result = generate_hash("testdata")
        assert isinstance(result, str)
        assert len(result) == 64
        assert all(c in "0123456789abcdef" for c in result)

    def test_same_input_same_hash(self):
        """동일 입력 → 동일 해시 (결정론적)"""
        from app.services.virtual_account import generate_hash
        assert generate_hash("abc") == generate_hash("abc")

    def test_different_input_different_hash(self):
        """다른 입력 → 다른 해시"""
        from app.services.virtual_account import generate_hash
        assert generate_hash("abc") != generate_hash("def")

    def test_hash_includes_key_suffix(self):
        """SETTLEBANK_KEY가 붙어 해시되는지 확인 (키 없음 = 빈 문자열 기본)"""
        from app.services.virtual_account import generate_hash, SETTLEBANK_KEY
        raw = "data"
        expected = hashlib.sha256((raw + SETTLEBANK_KEY).encode()).hexdigest()
        assert generate_hash(raw) == expected


# ═══════════════════════════════════════════════════════════════════════════
# LICENSE_PRICES / LICENSE_PERIOD_DAYS
# ═══════════════════════════════════════════════════════════════════════════

class TestLicenseConstants:
    """등급별 금액·기간 상수"""

    def test_grade_prices_exist(self):
        from app.services.virtual_account import LICENSE_PRICES
        assert set(LICENSE_PRICES.keys()) >= {"gold", "platinum", "diamond"}

    def test_gold_price(self):
        from app.services.virtual_account import LICENSE_PRICES
        assert LICENSE_PRICES["gold"] == 5_000_000

    def test_platinum_price(self):
        from app.services.virtual_account import LICENSE_PRICES
        assert LICENSE_PRICES["platinum"] == 8_000_000

    def test_diamond_price(self):
        from app.services.virtual_account import LICENSE_PRICES
        assert LICENSE_PRICES["diamond"] == 11_000_000

    def test_period_days_all_30(self):
        from app.services.virtual_account import LICENSE_PERIOD_DAYS
        for grade, days in LICENSE_PERIOD_DAYS.items():
            assert days == 30, f"{grade} 기간이 30일이 아님: {days}"


# ═══════════════════════════════════════════════════════════════════════════
# issue_virtual_account — 수기 처리 모드
# ═══════════════════════════════════════════════════════════════════════════

class TestIssueVirtualAccountManualMode:
    """SETTLEBANK_MID 미설정 → 수기 처리 모드"""

    @pytest.mark.asyncio
    async def test_manual_mode_ok(self):
        from app.services.virtual_account import issue_virtual_account
        with patch("app.services.virtual_account.SETTLEBANK_MID", ""):
            result = await issue_virtual_account("user123", "홍길동", "gold")
        assert result["ok"] is True
        assert result["mode"] == "manual"

    @pytest.mark.asyncio
    async def test_manual_mode_returns_amount(self):
        from app.services.virtual_account import issue_virtual_account, LICENSE_PRICES
        with patch("app.services.virtual_account.SETTLEBANK_MID", ""):
            result = await issue_virtual_account("user123", "홍길동", "gold")
        assert result["amount"] == LICENSE_PRICES["gold"]

    @pytest.mark.asyncio
    async def test_manual_mode_custom_amount(self):
        """amount 파라미터 직접 지정 시 해당 값 반환"""
        from app.services.virtual_account import issue_virtual_account
        with patch("app.services.virtual_account.SETTLEBANK_MID", ""):
            result = await issue_virtual_account("user123", "홍길동", "gold", amount=1000)
        assert result["amount"] == 1000

    @pytest.mark.asyncio
    async def test_manual_mode_has_bank_info(self):
        from app.services.virtual_account import issue_virtual_account
        with patch("app.services.virtual_account.SETTLEBANK_MID", ""):
            result = await issue_virtual_account("user456", "김철수", "platinum")
        assert "bank_info" in result or "message" in result  # 수기 안내 포함


# ═══════════════════════════════════════════════════════════════════════════
# process_webhook — 입금 웹훅 처리
# ═══════════════════════════════════════════════════════════════════════════

class TestProcessWebhook:
    """세틀뱅크 입금 웹훅 처리"""

    def _make_payload(self, merc_id="TESTMID", order_no="ALPHA1012026032410000",
                      amt="5000000", res_cd="0000"):
        """유효한 웹훅 페이로드 생성"""
        from app.services.virtual_account import generate_hash, SETTLEBANK_KEY
        # 실제 키 덮어쓰기
        with patch("app.services.virtual_account.SETTLEBANK_KEY", "testkey"):
            from app.services import virtual_account as va
            va.SETTLEBANK_KEY = "testkey"
            hash_val = hashlib.sha256(
                (merc_id + order_no + amt + res_cd + "testkey").encode()
            ).hexdigest()
        return {
            "mercId": merc_id,
            "mercOrdNo": order_no,
            "amt": amt,
            "resCd": res_cd,
            "resMsg": "정상 처리",
            "hashCd": hash_val,
        }

    def test_hash_mismatch_returns_error(self):
        """해시 불일치 → ok=False"""
        from app.services.virtual_account import process_webhook
        payload = {
            "mercId": "MID",
            "mercOrdNo": "ORDER1",
            "amt": "5000000",
            "resCd": "0000",
            "hashCd": "invalid_hash",
        }
        result = process_webhook(payload)
        assert result["ok"] is False
        assert "hash" in result["error"].lower()

    def test_failed_payment_returns_error(self):
        """resCd != 0000 → ok=False"""
        from app.services.virtual_account import process_webhook, generate_hash
        merc_id, order_no, amt, res_cd = "MID", "ORDER1", "5000000", "9999"
        payload = {
            "mercId": merc_id,
            "mercOrdNo": order_no,
            "amt": amt,
            "resCd": res_cd,
            "hashCd": generate_hash(merc_id + order_no + amt + res_cd),
        }
        result = process_webhook(payload)
        assert result["ok"] is False

    def test_gold_grade_detected(self):
        """500만원 → gold 등급 감지"""
        from app.services.virtual_account import process_webhook, generate_hash
        merc_id, order_no, amt, res_cd = "MID", "ALPHA1012026032410000", "5000000", "0000"
        payload = {
            "mercId": merc_id,
            "mercOrdNo": order_no,
            "amt": amt,
            "resCd": res_cd,
            "hashCd": generate_hash(merc_id + order_no + amt + res_cd),
        }
        result = process_webhook(payload)
        assert result["ok"] is True
        assert result["grade"] == "gold"
        assert result["extend_days"] == 30

    def test_platinum_grade_detected(self):
        """800만원 → platinum 등급 감지"""
        from app.services.virtual_account import process_webhook, generate_hash
        merc_id, order_no, amt, res_cd = "MID", "ALPHA2022026032410000", "8000000", "0000"
        payload = {
            "mercId": merc_id,
            "mercOrdNo": order_no,
            "amt": amt,
            "resCd": res_cd,
            "hashCd": generate_hash(merc_id + order_no + amt + res_cd),
        }
        result = process_webhook(payload)
        assert result["ok"] is True
        assert result["grade"] == "platinum"

    def test_diamond_grade_detected(self):
        """1100만원 → diamond 등급 감지"""
        from app.services.virtual_account import process_webhook, generate_hash
        merc_id, order_no, amt, res_cd = "MID", "ALPHA3032026032410000", "11000000", "0000"
        payload = {
            "mercId": merc_id,
            "mercOrdNo": order_no,
            "amt": amt,
            "resCd": res_cd,
            "hashCd": generate_hash(merc_id + order_no + amt + res_cd),
        }
        result = process_webhook(payload)
        assert result["ok"] is True
        assert result["grade"] == "diamond"

    def test_unknown_amount_returns_error(self):
        """알 수 없는 금액 → ok=False, amount mismatch"""
        from app.services.virtual_account import process_webhook, generate_hash
        merc_id, order_no, amt, res_cd = "MID", "ALPHA9992026032410000", "9999999", "0000"
        payload = {
            "mercId": merc_id,
            "mercOrdNo": order_no,
            "amt": amt,
            "resCd": res_cd,
            "hashCd": generate_hash(merc_id + order_no + amt + res_cd),
        }
        result = process_webhook(payload)
        assert result["ok"] is False
        assert "amount" in result["error"].lower()


# ═══════════════════════════════════════════════════════════════════════════
# manual_extend
# ═══════════════════════════════════════════════════════════════════════════

class TestManualExtend:
    """수동 연장 — **DB 를 실제로 고쳐야 성공이다**

    ★예전 테스트가 못박고 있던 것★ `manual_extend("user999", "gold")["ok"] is True`.
    DB 없이도 성공이라고 답하던 시절의 계약이다. 그 구현은 라이센스를 한 줄도
    연장하지 않았으므로, 돈을 낸 고객은 앱에 못 들어가는데 어드민에게는 「연장 완료」가
    떴다. 아래는 그 반대를 못박는다 — 세션이 없으면 실패, 있으면 만료일이 실제로 밀린다.
    """

    def _db(self, user=None, active_lic=None):
        """User 조회(username→email) 와 License 조회를 흉내내는 세션 Mock"""
        db = MagicMock()

        def _query(model):
            name = getattr(model, "__name__", str(model))
            q = MagicMock()
            if name == "User":
                q.filter.return_value.first.return_value = user
            elif name == "License":
                # 활성 라이센스 조회(order_by) + 키 중복 조회(filter.first) 둘 다 받는다
                q.filter.return_value.order_by.return_value.first.return_value = active_lic
                q.filter.return_value.first.return_value = None
            else:
                q.filter.return_value.first.return_value = None
            return q

        db.query.side_effect = _query
        return db

    def test_no_db_is_failure_not_fake_success(self):
        """세션이 없으면 성공을 위장하지 않는다(§178)"""
        from app.services.virtual_account import manual_extend
        result = manual_extend("user999", "gold")
        assert result["ok"] is False
        assert result["status"] == "no_db"

    def test_user_not_found_is_failure(self):
        from app.services.virtual_account import manual_extend
        result = manual_extend("ghost", "gold", db=self._db(user=None))
        assert result["ok"] is False
        assert result["status"] == "user_not_found"

    def test_unknown_grade_is_failure(self):
        from app.services.virtual_account import manual_extend
        result = manual_extend("user999", "bronze", db=self._db(user=_make_user()))
        assert result["ok"] is False
        assert result["status"] == "unknown_grade"

    def test_zero_days_is_failure(self):
        from app.services.virtual_account import manual_extend
        result = manual_extend("user999", "gold", days=0, db=self._db(user=_make_user()))
        assert result["ok"] is False
        assert result["status"] == "invalid_days"

    def test_extends_existing_license_end_date(self):
        """활성 라이센스의 end_date 가 실제로 days 만큼 밀린다"""
        from app.services.virtual_account import manual_extend
        user = _make_user(username="user999")
        lic = _make_active_license(end_days=10)
        before = lic.end_date
        db = self._db(user=user, active_lic=lic)

        result = manual_extend("user999", "gold", days=30, db=db)

        assert result["ok"] is True
        assert lic.end_date == before + timedelta(days=30)
        db.commit.assert_called_once()

    def test_issues_license_when_none(self):
        """라이센스가 없으면 신규 발급하고 db.add 한다"""
        from app.services.virtual_account import manual_extend
        db = self._db(user=_make_user(), active_lic=None)
        result = manual_extend("user999", "diamond", days=30, db=db)
        assert result["ok"] is True
        assert db.add.called
        db.commit.assert_called_once()

    def test_grade_maps_to_license_type(self):
        from app.services.virtual_account import manual_extend
        lic = _make_active_license(end_days=5)
        result = manual_extend(
            "user999", "platinum", days=30, db=self._db(user=_make_user(), active_lic=lic)
        )
        assert result["license_type"] == "pro"
        assert lic.type == "pro"

    def test_custom_days(self):
        from app.services.virtual_account import manual_extend
        lic = _make_active_license(end_days=1)
        before = lic.end_date
        result = manual_extend(
            "user999", "platinum", days=60, db=self._db(user=_make_user(), active_lic=lic)
        )
        assert result["extend_days"] == 60
        assert lic.end_date == before + timedelta(days=60)

    def test_extended_until_format(self):
        """YYYY-MM-DD 형식 날짜 반환"""
        import re
        from app.services.virtual_account import manual_extend
        result = manual_extend(
            "user999", "diamond", db=self._db(user=_make_user(), active_lic=_make_active_license())
        )
        assert re.match(r"\d{4}-\d{2}-\d{2}", result["extended_until"])

    def test_customer_id_in_result(self):
        from app.services.virtual_account import manual_extend
        result = manual_extend(
            "user42", "gold", db=self._db(user=_make_user(), active_lic=_make_active_license())
        )
        assert result["customer_id"] == "user42"


def _make_user(user_id=1, username="user999", email="u@test.com"):
    u = MagicMock()
    u.id = user_id
    u.username = username
    u.email = email
    u.is_active = False
    return u


def _make_active_license(lic_type="starter", end_days=10):
    lic = MagicMock()
    lic.user_id = 1
    lic.type = lic_type
    lic.status = "active"
    lic.end_date = datetime.now(timezone.utc) + timedelta(days=end_days)
    return lic

    def test_grade_in_result(self):
        from app.services.virtual_account import manual_extend
        result = manual_extend("user42", "platinum")
        assert result["grade"] == "platinum"
