"""
로컬 전략매매 SQLite DB 관리
원본 KW.db 구조와 동일한 테이블 생성/관리
"""

from __future__ import annotations
import sqlite3
import json
import logging
from pathlib import Path
from datetime import datetime
from typing import Any, Optional

logger = logging.getLogger(__name__)

DB_PATH = Path(__file__).parent.parent.parent / "local_strategy.db"


def get_conn(db_path: Path = DB_PATH) -> sqlite3.Connection:
    conn = sqlite3.connect(str(db_path))
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("PRAGMA foreign_keys=ON")
    return conn


def init_db(db_path: Path = DB_PATH) -> None:
    """원본 KW.db와 동일한 테이블 구조 생성"""
    conn = get_conn(db_path)
    try:
        with conn:
            # ── tb_multi: 전략매매 종목 상태 ───────────────────────────────
            conn.execute("""
                CREATE TABLE IF NOT EXISTS tb_multi (
                    shcode          VARCHAR(6)  NOT NULL PRIMARY KEY,
                    pd_amt          BIGINT      DEFAULT 500000,   -- 1회 매수금액
                    dgap            DOUBLE      DEFAULT 5.0,      -- 기준가 대비 하락 % (차수 진입)
                    multi           INT         DEFAULT 1,        -- 배수 (3차부터 4배)
                    limit_step      INT         DEFAULT 3,        -- 최대 차수
                    buyqty          INTEGER     DEFAULT 0,        -- 총 매수수량
                    buyamt          INTEGER     DEFAULT 0,        -- 총 매수금액
                    sellqty         INTEGER     DEFAULT 0,        -- 총 매도수량
                    sellamt         INTEGER     DEFAULT 0,        -- 총 매도금액
                    step            INT         DEFAULT 0,        -- 현재 차수
                    step_kprc       INT         DEFAULT 0,        -- 현재 차수 기준가
                    step_startdt    VARCHAR(14) DEFAULT '',       -- 차수 시작일시
                    step_targetqty  INTEGER     DEFAULT 0,        -- 차수 목표수량
                    step_buyqty     INTEGER     DEFAULT 0,        -- 차수 매수수량
                    step_buyamt     INTEGER     DEFAULT 0,        -- 차수 매수금액
                    target          DOUBLE      DEFAULT 5.0,      -- 목표수익률 %
                    cut             DOUBLE      DEFAULT -7.0,     -- 손절선 %
                    buyOp           INT         DEFAULT 0,
                    bsec            INT         DEFAULT 10,       -- 분할매수 간격(초)
                    bcnt            INT         DEFAULT 10,       -- 분할매수 횟수
                    ssec            INT         DEFAULT 10,       -- 분할매도 간격(초)
                    scnt            INT         DEFAULT 5,        -- 분할매도 횟수
                    reg_dt          VARCHAR(14) DEFAULT '',
                    step_data       TEXT        DEFAULT '[]',     -- 차수별 JSON 배열
                    holdprc         INT         DEFAULT 0,        -- 보유 기준가
                    step_stg        TEXT        DEFAULT '[]',     -- 차수별 전략 파라미터 JSON
                    target_gravity  INT         DEFAULT 50,       -- 목표도달 절반매도 %
                    holdtp          INT         DEFAULT 3,        -- 보유타입
                    holdop          INT         DEFAULT 0,        -- 보유옵션
                    fixedholdprc    INT         DEFAULT 0,
                    targethigh      INT         DEFAULT 0,        -- 목표가 최고가
                    cutlow          INT         DEFAULT 0,        -- 손절가 최저가
                    -- 추가 필드 (원본 tb_mul.jdata에서 추출)
                    hname           VARCHAR(40) DEFAULT '',
                    buyprc          INT         DEFAULT 0,        -- 평균매수가
                    target_prc      INT         DEFAULT 0,        -- 목표가
                    cut_prc         INT         DEFAULT 0,        -- 손절가
                    holdv           DOUBLE      DEFAULT 0.0,      -- holdv: N% 하락 시 다음 차수
                    IsRUN           BOOLEAN     DEFAULT 0,
                    last_buydt      VARCHAR(8)  DEFAULT '',
                    created_at      VARCHAR(14) DEFAULT '',
                    updated_at      VARCHAR(14) DEFAULT ''
                )
            """)

            # ── tb_trade: 체결 내역 ───────────────────────────────────────
            conn.execute("""
                CREATE TABLE IF NOT EXISTS tb_trade (
                    ymd_ordno   VARCHAR(30) NOT NULL PRIMARY KEY,
                    ltc         VARCHAR(25) DEFAULT '',
                    shcode      VARCHAR(6)  NOT NULL,
                    mmgbn       CHAR(1)     DEFAULT '1',  -- 1:매수 2:매도
                    prc         INTEGER     DEFAULT 0,    -- 체결가
                    qty         INTEGER     DEFAULT 0,    -- 체결수량
                    buyprc      INTEGER     DEFAULT 0,    -- 평균매수가
                    jdata       TEXT        DEFAULT '{}'
                )
            """)
            conn.execute("""
                CREATE INDEX IF NOT EXISTS idx_trade_shcode ON tb_trade(shcode)
            """)
            conn.execute("""
                CREATE INDEX IF NOT EXISTS idx_trade_ltc ON tb_trade(ltc)
            """)

            # ── tb_log: 운영 로그 ─────────────────────────────────────────
            conn.execute("""
                CREATE TABLE IF NOT EXISTS tb_log (
                    seq     INTEGER     PRIMARY KEY AUTOINCREMENT,
                    dt      VARCHAR(25) DEFAULT '',
                    ltc     VARCHAR(25) DEFAULT '',
                    gbn     VARCHAR(10) DEFAULT 'INFO',  -- INFO/WARN/ERROR/EXIT
                    log     VARCHAR(256) DEFAULT '',
                    jdata   TEXT        DEFAULT ''
                )
            """)

            # ── tb_config: 설정값 ─────────────────────────────────────────
            conn.execute("""
                CREATE TABLE IF NOT EXISTS tb_config (
                    k       VARCHAR(20) NOT NULL PRIMARY KEY,
                    v       TEXT        DEFAULT '',
                    dt      BIGINT      DEFAULT 0,
                    t       BIGINT      DEFAULT 0
                )
            """)

            # 기본 설정값 삽입
            _insert_default_config(conn)

        logger.info(f"[LocalStrategyDB] DB 초기화 완료: {db_path}")
    finally:
        conn.close()


def _insert_default_config(conn: sqlite3.Connection) -> None:
    """기본 전략 설정값 삽입 (원본 baseSTG 기반)"""
    default_base_stg = {
        "pd_amt": 500000,
        "dgap": "5",
        "cur_dgap": 5,
        "multi": "1",
        "cur_multi": 4,
        "limit_step": "3",
        "bsec": 10,
        "bcnt": 10,
        "ssec": 10,
        "scnt": 5,
        "target": 5,
        "target_gravity": "50",
        "holdtp": "3",
        "holdop": "0",
        "holdv": "",
        "cut": "-7",
        "step_stg": [
            {"step": i, "bsec": 10 if i <= 2 else (20 if i <= 4 else 30),
             "bcnt": 10, "ssec": 10, "scnt": 5,
             "target": 5.0 if i <= 2 else (3.0 if i <= 4 else 2.0),
             "target_gravity": 50, "holdtp": 3 if i <= 2 else 0,
             "holdop": 0, "holdv": 0.0 if i == 1 else -3.0,
             "sgap": 0.0 if i == 1 else 5.0,
             "smulti": 1 if i <= 2 else 4}
            for i in range(1, 11)
        ],
    }
    try:
        conn.execute("""
            INSERT OR IGNORE INTO tb_config(k, v, dt, t) VALUES(?, ?, ?, ?)
        """, ("baseSTG", json.dumps(default_base_stg, ensure_ascii=False), 0, 0))
        conn.execute("""
            INSERT OR IGNORE INTO tb_config(k, v, dt, t) VALUES(?, ?, ?, ?)
        """, ("version", "1.0.0", 0, 0))
    except Exception as e:
        logger.warning(f"[LocalStrategyDB] 기본 설정 삽입 오류: {e}")


# ── CRUD helpers ──────────────────────────────────────────────────────────────

class LocalStrategyDB:
    """로컬 전략 DB CRUD 래퍼"""

    def __init__(self, db_path: Path = DB_PATH):
        self.db_path = db_path
        init_db(db_path)

    def _conn(self) -> sqlite3.Connection:
        return get_conn(self.db_path)

    # ── tb_multi ──────────────────────────────────────────────────────────

    def get_multi(self, shcode: str) -> Optional[dict[str, Any]]:
        with self._conn() as conn:
            row = conn.execute(
                "SELECT * FROM tb_multi WHERE shcode = ?", (shcode,)
            ).fetchone()
            return dict(row) if row else None

    def get_all_multi(self) -> list[dict[str, Any]]:
        with self._conn() as conn:
            rows = conn.execute(
                "SELECT * FROM tb_multi ORDER BY updated_at DESC"
            ).fetchall()
            return [dict(r) for r in rows]

    def upsert_multi(self, data: dict[str, Any]) -> None:
        """tb_multi 종목 정보 저장/갱신"""
        now = datetime.now().strftime("%Y%m%d%H%M%S")
        data.setdefault("created_at", now)
        data["updated_at"] = now

        # JSON 필드 직렬화
        for field in ("step_data", "step_stg"):
            if field in data and not isinstance(data[field], str):
                data[field] = json.dumps(data[field], ensure_ascii=False)

        cols = list(data.keys())
        placeholders = ", ".join("?" * len(cols))
        updates = ", ".join(f"{c} = excluded.{c}" for c in cols if c != "shcode")

        sql = f"""
            INSERT INTO tb_multi ({", ".join(cols)})
            VALUES ({placeholders})
            ON CONFLICT(shcode) DO UPDATE SET {updates}
        """
        with self._conn() as conn:
            conn.execute(sql, list(data.values()))

    def delete_multi(self, shcode: str) -> None:
        with self._conn() as conn:
            conn.execute("DELETE FROM tb_multi WHERE shcode = ?", (shcode,))

    def update_step(self, shcode: str, step: int, step_data: list, step_kprc: int = 0) -> None:
        """차수 진행 상태 업데이트"""
        now = datetime.now().strftime("%Y%m%d%H%M%S")
        with self._conn() as conn:
            conn.execute("""
                UPDATE tb_multi SET
                    step = ?,
                    step_kprc = ?,
                    step_data = ?,
                    updated_at = ?
                WHERE shcode = ?
            """, (step, step_kprc, json.dumps(step_data, ensure_ascii=False), now, shcode))

    # ── tb_trade ──────────────────────────────────────────────────────────

    def insert_trade(self, trade: dict[str, Any]) -> None:
        """체결 내역 저장"""
        if "jdata" in trade and not isinstance(trade["jdata"], str):
            trade["jdata"] = json.dumps(trade["jdata"], ensure_ascii=False)

        cols = list(trade.keys())
        placeholders = ", ".join("?" * len(cols))
        sql = f"""
            INSERT OR IGNORE INTO tb_trade ({", ".join(cols)})
            VALUES ({placeholders})
        """
        with self._conn() as conn:
            conn.execute(sql, list(trade.values()))

    def get_trades(self, shcode: str, limit: int = 100) -> list[dict[str, Any]]:
        with self._conn() as conn:
            rows = conn.execute("""
                SELECT * FROM tb_trade WHERE shcode = ?
                ORDER BY ltc DESC LIMIT ?
            """, (shcode, limit)).fetchall()
            result = []
            for r in rows:
                d = dict(r)
                if d.get("jdata"):
                    try:
                        d["jdata"] = json.loads(d["jdata"])
                    except Exception:
                        pass
                result.append(d)
            return result

    def get_all_trades(self, limit: int = 500, date_from: str = "") -> list[dict[str, Any]]:
        """전체 체결 내역 조회"""
        if date_from:
            sql = """
                SELECT * FROM tb_trade WHERE ltc >= ?
                ORDER BY ltc DESC LIMIT ?
            """
            params = (date_from, limit)
        else:
            sql = "SELECT * FROM tb_trade ORDER BY ltc DESC LIMIT ?"
            params = (limit,)

        with self._conn() as conn:
            rows = conn.execute(sql, params).fetchall()
            return [dict(r) for r in rows]

    # ── tb_log ────────────────────────────────────────────────────────────

    def write_log(self, gbn: str, log: str, jdata: Any = "") -> None:
        now_dt = datetime.now()
        dt = now_dt.strftime("%Y%m%d%H%M%S")
        ltc = dt
        jdata_str = json.dumps(jdata, ensure_ascii=False) if not isinstance(jdata, str) else jdata
        with self._conn() as conn:
            conn.execute("""
                INSERT INTO tb_log(dt, ltc, gbn, log, jdata)
                VALUES(?, ?, ?, ?, ?)
            """, (dt, ltc, gbn, log[:256], jdata_str))

    def get_logs(self, gbn: str = "", limit: int = 200) -> list[dict[str, Any]]:
        if gbn:
            sql = "SELECT * FROM tb_log WHERE gbn = ? ORDER BY seq DESC LIMIT ?"
            params = (gbn, limit)
        else:
            sql = "SELECT * FROM tb_log ORDER BY seq DESC LIMIT ?"
            params = (limit,)

        with self._conn() as conn:
            rows = conn.execute(sql, params).fetchall()
            return [dict(r) for r in rows]

    def prune_logs(self, keep: int = 5000) -> int:
        """오래된 로그 정리"""
        with self._conn() as conn:
            row = conn.execute("SELECT COUNT(*) as cnt FROM tb_log").fetchone()
            total = row["cnt"]
            if total > keep:
                delete_cnt = total - keep
                conn.execute("""
                    DELETE FROM tb_log WHERE seq IN (
                        SELECT seq FROM tb_log ORDER BY seq ASC LIMIT ?
                    )
                """, (delete_cnt,))
                return delete_cnt
            return 0

    # ── tb_config ─────────────────────────────────────────────────────────

    def get_config(self, key: str) -> Any:
        with self._conn() as conn:
            row = conn.execute(
                "SELECT v FROM tb_config WHERE k = ?", (key,)
            ).fetchone()
            if row:
                try:
                    return json.loads(row["v"])
                except Exception:
                    return row["v"]
            return None

    def set_config(self, key: str, value: Any) -> None:
        v = json.dumps(value, ensure_ascii=False) if not isinstance(value, str) else value
        now = int(datetime.now().timestamp())
        with self._conn() as conn:
            conn.execute("""
                INSERT INTO tb_config(k, v, dt, t)
                VALUES(?, ?, ?, ?)
                ON CONFLICT(k) DO UPDATE SET v = excluded.v, dt = excluded.dt
            """, (key, v, now, 0))

    def get_all_config(self) -> dict[str, Any]:
        with self._conn() as conn:
            rows = conn.execute("SELECT k, v FROM tb_config").fetchall()
            result = {}
            for r in rows:
                try:
                    result[r["k"]] = json.loads(r["v"])
                except Exception:
                    result[r["k"]] = r["v"]
            return result


# ── 전역 싱글톤 ───────────────────────────────────────────────────────────────

_db_instance: Optional[LocalStrategyDB] = None


def get_local_db() -> LocalStrategyDB:
    global _db_instance
    if _db_instance is None:
        _db_instance = LocalStrategyDB()
    return _db_instance


# ── 테스트 실행 ───────────────────────────────────────────────────────────────
if __name__ == "__main__":
    import tempfile

    with tempfile.NamedTemporaryFile(suffix=".db", delete=False) as f:
        test_path = Path(f.name)

    db = LocalStrategyDB(test_path)

    # tb_multi 테스트
    db.upsert_multi({
        "shcode": "005930",
        "hname": "삼성전자",
        "pd_amt": 500000,
        "dgap": 5.0,
        "target": 5.0,
        "cut": -7.0,
        "step": 1,
        "buyprc": 75000,
        "target_prc": 78750,
        "IsRUN": 1,
    })
    multi = db.get_multi("005930")
    print("tb_multi:", multi)

    # tb_trade 테스트
    db.insert_trade({
        "ymd_ordno": "20260324_0001",
        "ltc": "20260324090000",
        "shcode": "005930",
        "mmgbn": "1",
        "prc": 75000,
        "qty": 10,
        "buyprc": 0,
    })
    trades = db.get_trades("005930")
    print("tb_trade:", trades)

    # tb_log 테스트
    db.write_log("INFO", "테스트 로그", {"test": True})
    logs = db.get_logs(limit=5)
    print("tb_log:", logs)

    # tb_config 테스트
    db.set_config("testKey", {"value": 42})
    val = db.get_config("testKey")
    print("tb_config:", val)

    print("✅ LocalStrategyDB 모든 테스트 통과")
    test_path.unlink()
