"""
LocalStrategyDB 단위 테스트
tb_multi / tb_trade / tb_log / tb_config 전체 경로 커버
순수 SQLite in-memory or tempfile — 외부 의존 없음
"""
import json
import pytest
import tempfile
from pathlib import Path
from datetime import datetime

from app.db.local_strategy import (
    LocalStrategyDB,
    get_conn,
    init_db,
)


@pytest.fixture
def tmp_db(tmp_path):
    """임시 SQLite 파일 경로 반환"""
    return tmp_path / "test_strategy.db"


@pytest.fixture
def db(tmp_db):
    """테스트용 LocalStrategyDB 인스턴스"""
    return LocalStrategyDB(tmp_db)


# ─────────────────────────────────────────────────────────────────
# 1. init_db / get_conn
# ─────────────────────────────────────────────────────────────────

class TestInitDb:
    def test_tables_created(self, tmp_db):
        """init_db 호출 시 4개 테이블이 모두 생성된다"""
        init_db(tmp_db)
        conn = get_conn(tmp_db)
        tables = {
            row[0]
            for row in conn.execute(
                "SELECT name FROM sqlite_master WHERE type='table'"
            ).fetchall()
        }
        conn.close()
        assert {"tb_multi", "tb_trade", "tb_log", "tb_config"}.issubset(tables)

    def test_default_config_inserted(self, tmp_db):
        """init_db 후 baseSTG 기본 설정이 존재한다"""
        init_db(tmp_db)
        conn = get_conn(tmp_db)
        row = conn.execute("SELECT v FROM tb_config WHERE k='baseSTG'").fetchone()
        conn.close()
        assert row is not None
        data = json.loads(row[0])
        assert "pd_amt" in data
        assert "step_stg" in data

    def test_version_config_inserted(self, tmp_db):
        """version 설정값이 존재한다"""
        init_db(tmp_db)
        conn = get_conn(tmp_db)
        row = conn.execute("SELECT v FROM tb_config WHERE k='version'").fetchone()
        conn.close()
        assert row is not None
        assert row[0] == "1.0.0"

    def test_idempotent_reinit(self, tmp_db):
        """이미 초기화된 DB에 다시 init_db 해도 에러 없음"""
        init_db(tmp_db)
        init_db(tmp_db)  # 두 번 호출 — 에러 없어야 함
        conn = get_conn(tmp_db)
        cnt = conn.execute("SELECT COUNT(*) FROM tb_config").fetchone()[0]
        conn.close()
        assert cnt >= 2  # baseSTG + version

    def test_wal_mode_enabled(self, tmp_db):
        """WAL 저널 모드가 설정된다"""
        init_db(tmp_db)
        conn = get_conn(tmp_db)
        row = conn.execute("PRAGMA journal_mode").fetchone()
        conn.close()
        assert row[0].lower() == "wal"


# ─────────────────────────────────────────────────────────────────
# 2. tb_multi CRUD
# ─────────────────────────────────────────────────────────────────

class TestTbMultiCRUD:
    def test_upsert_and_get(self, db):
        """upsert_multi 후 get_multi로 동일 데이터를 조회한다"""
        db.upsert_multi({
            "shcode": "005930",
            "hname": "삼성전자",
            "pd_amt": 500000,
            "dgap": 5.0,
            "target": 5.0,
            "cut": -7.0,
            "step": 1,
        })
        row = db.get_multi("005930")
        assert row is not None
        assert row["shcode"] == "005930"
        assert row["hname"] == "삼성전자"
        assert row["pd_amt"] == 500000

    def test_get_nonexistent_returns_none(self, db):
        """존재하지 않는 shcode 조회 시 None 반환"""
        result = db.get_multi("000000")
        assert result is None

    def test_upsert_update_existing(self, db):
        """동일 shcode upsert 시 기존 레코드가 갱신된다"""
        db.upsert_multi({"shcode": "005930", "hname": "삼성전자", "step": 1})
        db.upsert_multi({"shcode": "005930", "hname": "삼성전자", "step": 3})
        row = db.get_multi("005930")
        assert row["step"] == 3

    def test_get_all_multi_empty(self, db):
        """데이터 없을 때 빈 리스트 반환"""
        result = db.get_all_multi()
        assert result == []

    def test_get_all_multi_multiple(self, db):
        """여러 종목 저장 후 전체 조회"""
        for code, name in [("005930", "삼성전자"), ("000660", "SK하이닉스")]:
            db.upsert_multi({"shcode": code, "hname": name})
        result = db.get_all_multi()
        codes = {r["shcode"] for r in result}
        assert {"005930", "000660"} == codes

    def test_delete_multi(self, db):
        """삭제 후 조회 시 None"""
        db.upsert_multi({"shcode": "005930", "hname": "삼성전자"})
        db.delete_multi("005930")
        assert db.get_multi("005930") is None

    def test_upsert_json_fields_serialized(self, db):
        """step_data / step_stg 필드가 JSON 문자열로 저장된다"""
        db.upsert_multi({
            "shcode": "005930",
            "step_data": [{"step": 1, "buyamt": 500000}],
            "step_stg": [{"step": 1, "target": 5.0}],
        })
        row = db.get_multi("005930")
        # DB 저장값은 문자열
        assert isinstance(row["step_data"], str)
        assert isinstance(row["step_stg"], str)
        assert json.loads(row["step_data"])[0]["step"] == 1

    def test_upsert_timestamps_set(self, db):
        """upsert 시 created_at / updated_at이 설정된다"""
        db.upsert_multi({"shcode": "005930"})
        row = db.get_multi("005930")
        assert row["created_at"] != ""
        assert row["updated_at"] != ""

    def test_update_step(self, db):
        """update_step 호출 시 step / step_kprc / step_data 갱신"""
        db.upsert_multi({"shcode": "005930", "step": 0})
        db.update_step("005930", 2, [{"step": 2, "buyamt": 1000000}], step_kprc=75000)
        row = db.get_multi("005930")
        assert row["step"] == 2
        assert row["step_kprc"] == 75000
        step_data = json.loads(row["step_data"])
        assert step_data[0]["step"] == 2

    def test_is_run_flag(self, db):
        """IsRUN 플래그 저장/조회"""
        db.upsert_multi({"shcode": "005930", "IsRUN": 1})
        row = db.get_multi("005930")
        assert row["IsRUN"] == 1


# ─────────────────────────────────────────────────────────────────
# 3. tb_trade CRUD
# ─────────────────────────────────────────────────────────────────

class TestTbTradeCRUD:
    def _make_trade(self, ordno="20260101_001", shcode="005930", mmgbn="1", prc=75000, qty=10):
        return {
            "ymd_ordno": ordno,
            "ltc": "20260101090000",
            "shcode": shcode,
            "mmgbn": mmgbn,
            "prc": prc,
            "qty": qty,
            "buyprc": 0,
        }

    def test_insert_and_get(self, db):
        """체결 저장 후 조회"""
        db.insert_trade(self._make_trade())
        trades = db.get_trades("005930")
        assert len(trades) == 1
        assert trades[0]["prc"] == 75000

    def test_get_trades_empty(self, db):
        """미존재 shcode 조회 시 빈 리스트"""
        assert db.get_trades("000000") == []

    def test_insert_ignore_duplicate(self, db):
        """동일 ymd_ordno 중복 삽입 무시 (INSERT OR IGNORE)"""
        t = self._make_trade()
        db.insert_trade(t)
        db.insert_trade(t)
        trades = db.get_trades("005930")
        assert len(trades) == 1

    def test_get_trades_limit(self, db):
        """limit 파라미터 준수"""
        for i in range(5):
            db.insert_trade(self._make_trade(ordno=f"20260101_00{i}"))
        trades = db.get_trades("005930", limit=3)
        assert len(trades) == 3

    def test_jdata_deserialized_on_read(self, db):
        """jdata가 dict으로 저장되면 read 시 다시 dict으로 반환"""
        t = self._make_trade()
        t["jdata"] = {"key": "value"}
        db.insert_trade(t)
        trades = db.get_trades("005930")
        assert isinstance(trades[0]["jdata"], dict)
        assert trades[0]["jdata"]["key"] == "value"

    def test_get_all_trades(self, db):
        """전체 체결 조회"""
        for code in ["005930", "000660"]:
            db.insert_trade(self._make_trade(ordno=f"x_{code}", shcode=code))
        result = db.get_all_trades()
        assert len(result) == 2

    def test_get_all_trades_date_filter(self, db):
        """date_from 필터링"""
        db.insert_trade(self._make_trade(ordno="old_1", shcode="005930") | {"ltc": "20260101090000"})
        db.insert_trade(self._make_trade(ordno="new_1", shcode="005930") | {"ltc": "20260301090000"})
        result = db.get_all_trades(date_from="20260201090000")
        assert len(result) == 1
        assert result[0]["ymd_ordno"] == "new_1"

    def test_sell_trade(self, db):
        """매도(mmgbn=2) 체결 저장"""
        t = self._make_trade(mmgbn="2")
        db.insert_trade(t)
        trades = db.get_trades("005930")
        assert trades[0]["mmgbn"] == "2"


# ─────────────────────────────────────────────────────────────────
# 4. tb_log CRUD
# ─────────────────────────────────────────────────────────────────

class TestTbLogCRUD:
    def test_write_and_get_log(self, db):
        """로그 저장 후 조회"""
        db.write_log("INFO", "테스트 로그", {"key": "val"})
        logs = db.get_logs()
        assert len(logs) == 1
        assert logs[0]["gbn"] == "INFO"
        assert "테스트 로그" in logs[0]["log"]

    def test_get_logs_by_gbn(self, db):
        """gbn 필터링"""
        db.write_log("INFO", "정보")
        db.write_log("ERROR", "오류")
        errors = db.get_logs(gbn="ERROR")
        assert len(errors) == 1
        assert errors[0]["gbn"] == "ERROR"

    def test_get_logs_limit(self, db):
        """limit 파라미터 준수"""
        for i in range(10):
            db.write_log("INFO", f"로그{i}")
        result = db.get_logs(limit=5)
        assert len(result) == 5

    def test_log_truncated_to_256(self, db):
        """256자 초과 메시지는 잘림"""
        long_msg = "X" * 300
        db.write_log("INFO", long_msg)
        logs = db.get_logs()
        assert len(logs[0]["log"]) <= 256

    def test_prune_logs_when_over_limit(self, db):
        """keep 초과 시 오래된 로그 삭제"""
        for i in range(20):
            db.write_log("INFO", f"msg{i:03d}")
        deleted = db.prune_logs(keep=10)
        assert deleted == 10
        remaining = db.get_logs(limit=100)
        assert len(remaining) == 10

    def test_prune_logs_when_under_limit(self, db):
        """keep 미만이면 삭제 없음"""
        for i in range(5):
            db.write_log("INFO", f"msg{i}")
        deleted = db.prune_logs(keep=10)
        assert deleted == 0

    def test_jdata_as_string(self, db):
        """jdata가 문자열이면 그대로 저장"""
        db.write_log("WARN", "경고", '{"raw": true}')
        logs = db.get_logs()
        assert logs[0]["jdata"] == '{"raw": true}'


# ─────────────────────────────────────────────────────────────────
# 5. tb_config CRUD
# ─────────────────────────────────────────────────────────────────

class TestTbConfigCRUD:
    def test_set_and_get_dict(self, db):
        """dict 설정값 저장/조회"""
        db.set_config("myKey", {"a": 1, "b": "test"})
        val = db.get_config("myKey")
        assert isinstance(val, dict)
        assert val["a"] == 1

    def test_set_and_get_string(self, db):
        """문자열 설정값 저장/조회"""
        db.set_config("strKey", "hello")
        val = db.get_config("strKey")
        assert val == "hello"

    def test_get_nonexistent_returns_none(self, db):
        """미존재 키 조회 시 None"""
        assert db.get_config("no_such_key") is None

    def test_update_existing_key(self, db):
        """동일 키 재설정 시 값 갱신"""
        db.set_config("k", 1)
        db.set_config("k", 2)
        assert db.get_config("k") == 2

    def test_get_all_config(self, db):
        """전체 설정 조회 — baseSTG + version + 추가 키"""
        db.set_config("extra", "x")
        all_cfg = db.get_all_config()
        assert "baseSTG" in all_cfg
        assert "version" in all_cfg
        assert all_cfg["extra"] == "x"

    def test_base_stg_step_stg_structure(self, db):
        """기본 baseSTG의 step_stg가 10개 항목"""
        base = db.get_config("baseSTG")
        assert isinstance(base["step_stg"], list)
        assert len(base["step_stg"]) == 10

    def test_set_integer_value(self, db):
        """정수값 저장/조회"""
        db.set_config("count", 42)
        val = db.get_config("count")
        assert val == 42

    def test_set_list_value(self, db):
        """리스트값 저장/조회"""
        db.set_config("myList", [1, 2, 3])
        val = db.get_config("myList")
        assert val == [1, 2, 3]
