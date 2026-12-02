"""
AuditService 단위 테스트
- _get_audit_log_path
- _append_to_file
- _save_to_db
- _upload_to_s3
- log_order_audit (통합 경로)
- get_audit_logs_today
"""
import json
import os
import tempfile
from pathlib import Path
from unittest.mock import MagicMock, patch, mock_open, call

import pytest

# ───────────────────────────────────────────
# 픽스처
# ───────────────────────────────────────────

@pytest.fixture(autouse=True)
def tmp_audit_dir(tmp_path, monkeypatch):
    """감사 로그 디렉토리를 임시 경로로 격리"""
    audit_dir = tmp_path / "audit"
    audit_dir.mkdir()
    monkeypatch.setenv("AUDIT_LOG_DIR", str(audit_dir))
    # 모듈 재임포트 → 환경변수 반영
    import importlib
    import app.services.audit_service as mod
    importlib.reload(mod)
    return audit_dir


@pytest.fixture()
def svc():
    from app.services import audit_service
    return audit_service


@pytest.fixture()
def sample_record():
    return {
        "timestamp": "2026-03-29T00:00:00+00:00",
        "user_id": 42,
        "action": "BUY",
        "symbol": "005930",
        "qty": 10,
        "price": 75000.0,
        "order_id": "ORD-001",
        "result": "SUCCESS",
        "strategy": "momentum",
        "ip": "127.0.0.1",
        "session_id": "sess-abc",
    }


# ════════════════════════════════════════════
# 1. _get_audit_log_path
# ════════════════════════════════════════════

class TestGetAuditLogPath:
    def test_returns_path_object(self, svc):
        p = svc._get_audit_log_path()
        assert isinstance(p, Path)

    def test_filename_contains_date(self, svc):
        from datetime import datetime, timezone
        today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
        p = svc._get_audit_log_path()
        assert today in str(p)

    def test_filename_prefix(self, svc):
        p = svc._get_audit_log_path()
        assert p.name.startswith("audit_")
        assert p.suffix == ".jsonl"

    def test_path_under_audit_dir(self, svc, tmp_audit_dir):
        p = svc._get_audit_log_path()
        assert str(tmp_audit_dir) in str(p)


# ════════════════════════════════════════════
# 2. _append_to_file
# ════════════════════════════════════════════

class TestAppendToFile:
    def test_creates_file_and_writes_json(self, svc, sample_record, tmp_audit_dir):
        svc._append_to_file(sample_record)
        files = list(tmp_audit_dir.glob("audit_*.jsonl"))
        assert len(files) == 1
        content = files[0].read_text(encoding="utf-8").strip()
        parsed = json.loads(content)
        assert parsed["user_id"] == 42
        assert parsed["action"] == "BUY"

    def test_appends_multiple_records(self, svc, sample_record, tmp_audit_dir):
        svc._append_to_file(sample_record)
        record2 = dict(sample_record, action="SELL", order_id="ORD-002")
        svc._append_to_file(record2)
        files = list(tmp_audit_dir.glob("audit_*.jsonl"))
        lines = files[0].read_text(encoding="utf-8").strip().splitlines()
        assert len(lines) == 2
        assert json.loads(lines[0])["action"] == "BUY"
        assert json.loads(lines[1])["action"] == "SELL"

    def test_handles_write_error_gracefully(self, svc, sample_record):
        with patch("builtins.open", side_effect=OSError("disk full")):
            # 예외가 외부로 전파되지 않아야 함
            svc._append_to_file(sample_record)  # should not raise


# ════════════════════════════════════════════
# 3. _save_to_db
# ════════════════════════════════════════════

class TestSaveToDb:
    def test_skips_when_db_is_none(self, svc, sample_record):
        # DB None → 아무것도 안 함, 예외 없음
        svc._save_to_db(None, sample_record, user_id=1, order_number="ORD-001")

    def test_saves_order_log_to_db(self, svc, sample_record):
        mock_db = MagicMock()
        svc._save_to_db(mock_db, sample_record, user_id=42, order_number="ORD-001")
        mock_db.add.assert_called_once()
        mock_db.commit.assert_called_once()

    def test_rollbacks_on_exception(self, svc, sample_record):
        mock_db = MagicMock()
        mock_db.commit.side_effect = Exception("DB 연결 실패")
        svc._save_to_db(mock_db, sample_record, user_id=42, order_number="ORD-001")
        mock_db.rollback.assert_called_once()

    def test_order_log_fields(self, svc, sample_record):
        """add() 호출 시 OrderLog 인스턴스 필드 검증"""
        mock_db = MagicMock()
        svc._save_to_db(mock_db, sample_record, user_id=42, order_number="ORD-001")
        added = mock_db.add.call_args[0][0]
        assert added.user_id == 42
        assert added.order_number == "ORD-001"
        assert added.action == "BUY"


# ════════════════════════════════════════════
# 4. _upload_to_s3
# ════════════════════════════════════════════

class TestUploadToS3:
    def test_skips_when_no_bucket_env(self, svc, sample_record, monkeypatch):
        monkeypatch.delenv("AWS_S3_BUCKET", raising=False)
        # boto3 import 시도 없이 그냥 리턴
        svc._upload_to_s3(sample_record)  # no raise

    def test_uploads_when_bucket_configured(self, svc, sample_record, monkeypatch):
        monkeypatch.setenv("AWS_S3_BUCKET", "alpha-audit-bucket")
        mock_s3 = MagicMock()
        mock_boto3 = MagicMock()
        mock_boto3.client.return_value = mock_s3
        with patch.dict("sys.modules", {"boto3": mock_boto3}):
            svc._upload_to_s3(sample_record)
        mock_s3.put_object.assert_called_once()
        call_kwargs = mock_s3.put_object.call_args[1]
        assert call_kwargs["Bucket"] == "alpha-audit-bucket"
        assert "audit/" in call_kwargs["Key"]

    def test_handles_boto3_not_installed(self, svc, sample_record, monkeypatch):
        monkeypatch.setenv("AWS_S3_BUCKET", "alpha-audit-bucket")
        with patch.dict("sys.modules", {"boto3": None}):
            svc._upload_to_s3(sample_record)  # ImportError → 경고만, 예외 없음

    def test_handles_s3_upload_error(self, svc, sample_record, monkeypatch):
        monkeypatch.setenv("AWS_S3_BUCKET", "alpha-audit-bucket")
        mock_s3 = MagicMock()
        mock_s3.put_object.side_effect = Exception("S3 에러")
        mock_boto3 = MagicMock()
        mock_boto3.client.return_value = mock_s3
        with patch.dict("sys.modules", {"boto3": mock_boto3}):
            svc._upload_to_s3(sample_record)  # 예외 전파 없음


# ════════════════════════════════════════════
# 5. log_order_audit (통합)
# ════════════════════════════════════════════

class TestLogOrderAudit:
    def test_returns_record_dict(self, svc):
        result = svc.log_order_audit(
            user_id=1, action="BUY", symbol="005930",
            qty=5, price=70000.0
        )
        assert isinstance(result, dict)
        assert result["user_id"] == 1
        assert result["action"] == "BUY"
        assert result["symbol"] == "005930"
        assert result["qty"] == 5
        assert result["price"] == 70000.0

    def test_timestamp_present(self, svc):
        result = svc.log_order_audit(
            user_id=1, action="SELL", symbol="035720",
            qty=10, price=55000.0
        )
        assert "timestamp" in result
        assert result["timestamp"]  # 비어있지 않음

    def test_optional_fields_included(self, svc):
        result = svc.log_order_audit(
            user_id=2, action="CANCEL", symbol="000660",
            qty=3, price=120000.0,
            order_id="ORD-999", result="SUCCESS",
            strategy="dgap", ip="10.0.0.1", session_id="sess-xyz"
        )
        assert result["order_id"] == "ORD-999"
        assert result["result"] == "SUCCESS"
        assert result["strategy"] == "dgap"
        assert result["ip"] == "10.0.0.1"
        assert result["session_id"] == "sess-xyz"

    def test_file_written(self, svc, tmp_audit_dir):
        svc.log_order_audit(
            user_id=7, action="MODIFY", symbol="005380", qty=1, price=50000.0
        )
        files = list(tmp_audit_dir.glob("audit_*.jsonl"))
        assert len(files) == 1

    def test_db_called_when_provided(self, svc):
        mock_db = MagicMock()
        svc.log_order_audit(
            user_id=5, action="BUY", symbol="066570", qty=2, price=80000.0,
            db=mock_db
        )
        mock_db.add.assert_called_once()
        mock_db.commit.assert_called_once()

    def test_no_exception_without_db(self, svc):
        # DB 없이 호출해도 예외 없음
        svc.log_order_audit(
            user_id=3, action="SELL", symbol="035420", qty=4, price=40000.0
        )

    def test_sell_action(self, svc):
        result = svc.log_order_audit(
            user_id=9, action="SELL", symbol="035420", qty=8, price=38000.0,
            result="FAILED"
        )
        assert result["action"] == "SELL"
        assert result["result"] == "FAILED"


# ════════════════════════════════════════════
# 6. get_audit_logs_today
# ════════════════════════════════════════════

class TestGetAuditLogsToday:
    def test_returns_empty_list_when_no_file(self, svc):
        result = svc.get_audit_logs_today()
        assert result == []

    def test_returns_records_from_file(self, svc):
        svc.log_order_audit(user_id=1, action="BUY", symbol="005930", qty=3, price=70000.0)
        svc.log_order_audit(user_id=2, action="SELL", symbol="035720", qty=5, price=55000.0)
        records = svc.get_audit_logs_today()
        assert len(records) == 2

    def test_record_fields_correct(self, svc):
        svc.log_order_audit(user_id=10, action="LOGIN", symbol="", qty=0, price=0.0,
                            ip="192.168.1.1")
        records = svc.get_audit_logs_today()
        assert len(records) == 1
        assert records[0]["user_id"] == 10
        assert records[0]["action"] == "LOGIN"

    def test_skips_invalid_json_lines(self, svc, tmp_audit_dir):
        """잘못된 JSON 라인은 건너뜀"""
        p = svc._get_audit_log_path()
        with open(p, "w") as f:
            f.write('{"user_id": 1, "action": "BUY"}\n')
            f.write("invalid json line\n")
            f.write('{"user_id": 2, "action": "SELL"}\n')
        records = svc.get_audit_logs_today()
        assert len(records) == 2
        assert records[0]["action"] == "BUY"
        assert records[1]["action"] == "SELL"

    def test_multiple_writes_accumulate(self, svc):
        for i in range(5):
            svc.log_order_audit(user_id=i, action="BUY", symbol="000660",
                                qty=i + 1, price=100000.0)
        records = svc.get_audit_logs_today()
        assert len(records) == 5
