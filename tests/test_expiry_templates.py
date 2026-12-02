#!/usr/bin/env python3
"""
test_expiry_templates.py — 만료 메시지 템플릿 단위 테스트
"""
import sys
import os
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'backend'))

from alpha_expiry_templates import get_template, get_all_templates, format_money, GRADE_KR


def test_format_money():
    assert format_money(100000000) == "1.0억원"
    assert format_money(50000000) == "5,000만원"
    assert format_money(5000) == "5,000원"
    print("✅ format_money 통과")


def test_grade_kr_mapping():
    assert GRADE_KR['gold'] == '골드'
    assert GRADE_KR['platinum'] == '플래티넘'
    assert GRADE_KR['diamond'] == '다이아몬드'
    assert GRADE_KR['trial'] == '체험'
    print("✅ GRADE_KR 매핑 통과")


def test_template_d14():
    msg = get_template(stage='D-14', name='홍길동', grade='gold',
                       expires_at='2026-04-14', investment=50000000, discount=10)
    assert '홍길동' in msg
    assert '골드' in msg
    assert '2026-04-14' in msg
    assert '10%' in msg
    assert '5,000만원' in msg
    assert '얼리버드' in msg
    print("✅ D-14 템플릿 통과")


def test_template_d7():
    msg = get_template(stage='D-7', name='김철수', grade='platinum',
                       expires_at='2026-04-07', investment=150000000, discount=15)
    assert '김철수' in msg
    assert '플래티넘' in msg
    assert '15%' in msg
    assert '7일' in msg
    print("✅ D-7 템플릿 통과")


def test_template_d3():
    msg = get_template(stage='D-3', name='이영희', grade='diamond',
                       expires_at='2026-04-03', investment=300000000, discount=20)
    assert '이영희' in msg
    assert '긴급' in msg
    assert '20%' in msg
    assert '3일' in msg
    print("✅ D-3 템플릿 통과")


def test_template_dday():
    msg = get_template(stage='D-day', name='박민준', grade='gold',
                       expires_at='2026-03-31', investment=30000000, discount=25)
    assert '박민준' in msg
    assert '오늘' in msg
    assert '25%' in msg
    print("✅ D-day 템플릿 통과")


def test_template_d_plus_7():
    msg = get_template(stage='D+7', name='최유진', grade='platinum',
                       expires_at='2026-03-24', investment=0, discount=30)
    assert '최유진' in msg
    assert '30%' in msg
    assert '복귀' in msg
    print("✅ D+7 템플릿 통과")


def test_all_templates():
    templates = get_all_templates()
    assert len(templates) == 5
    for stage, msg in templates.items():
        assert len(msg) > 50, f"{stage} 템플릿이 너무 짧음"
        assert '홍길동' in msg
    print("✅ 전체 템플릿 생성 통과")


def test_no_investment():
    """투자금 0인 경우 금액 표시 안 됨"""
    msg = get_template(stage='D-14', name='체험자', grade='trial',
                       expires_at='2026-04-14', investment=0, discount=10)
    assert '체험자' in msg
    assert '운용금액' not in msg
    print("✅ 투자금 0 처리 통과")


if __name__ == '__main__':
    test_format_money()
    test_grade_kr_mapping()
    test_template_d14()
    test_template_d7()
    test_template_d3()
    test_template_dday()
    test_template_d_plus_7()
    test_all_templates()
    test_no_investment()
    print("\n🎉 모든 테스트 통과!")
