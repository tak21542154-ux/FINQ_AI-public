// 다국어 i18n (v10.5 — 2026-05-14)
//
// 외부 라이브러리 없는 경량 i18n. expo-localization 으로 기기 언어 자동 감지.
// 사용자 수동 선택 시 AsyncStorage 영속.
//
// 사용: import { useT } from '../i18n'; const t = useT(); t('login.title')

import { useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { NativeModules } from 'react-native';

export type Locale = 'ko' | 'en' | 'ja';

const STORAGE_KEY = 'alpha_locale_v1';

// ── 사전 ────────────────────────────────────────────────────────────────

const DICT: Record<Locale, Record<string, string>> = {
  ko: {
    'app.name': '핀큐AI',
    'app.tagline': '5자산군 통합 시스템트레이딩',

    // 공통
    'common.confirm': '확인',
    'common.cancel': '취소',
    'common.save': '저장',
    'common.delete': '삭제',
    'common.retry': '다시 시도',
    'common.loading': '불러오는 중…',
    'common.error': '오류',
    'common.success': '완료',

    // 자산군
    'asset.stock': '🇰🇷 국내주식',
    'asset.us_stock': '🇺🇸 해외주식',
    'asset.crypto': '🪙 코인 KR',
    'asset.spot': '₿ 코인 현물',
    'asset.futures': '⚡ 코인 선물',

    // 탭
    'tab.home': '홈',
    'tab.system': '시스템',
    'tab.account': '계좌',
    'tab.info': '정보',
    'tab.market': '시세',

    // 시스템 탭
    'system.section.trading': '시스템트레이딩',
    'system.section.ai': 'AI · 분석',
    'system.section.monitor': '모니터링',
    'system.portfolio': '통합 포트폴리오',
    'system.scheduled': '예약 매매',
    'system.instances': '인스턴스',
    'system.briefing': '시장 브리핑',
    'system.copilot': 'AI 코파일럿',

    // 설정
    'settings.title': '설정',
    'settings.theme': '테마',
    'settings.language': '언어',
    'settings.notifications': '알림',
    'settings.security': '보안',
    'settings.account': '계정',
    'settings.logout': '로그아웃',
    'settings.app_version': '앱 버전',

    // 로그인
    'login.title': '로그인',
    'login.username': '아이디',
    'login.password': '비밀번호',
    'login.biometric': '생체인증',
    'login.signup': '회원가입',

    // 예약 매매
    'scheduled.title': '예약 매매',
    'scheduled.new': '예약 매매 등록',
    'scheduled.preview': '30일 미리보기',
    'scheduled.submit': '전략 등록',
    'scheduled.symbol': '종목',
    'scheduled.entry': '진입 조건',
    'scheduled.tp': '목표 수익',
    'scheduled.sl': '손절',
  },
  en: {
    'app.name': 'FINQ AI',
    'app.tagline': '5-asset Unified System Trading',

    'common.confirm': 'OK',
    'common.cancel': 'Cancel',
    'common.save': 'Save',
    'common.delete': 'Delete',
    'common.retry': 'Retry',
    'common.loading': 'Loading…',
    'common.error': 'Error',
    'common.success': 'Done',

    'asset.stock': '🇰🇷 KR Stocks',
    'asset.us_stock': '🇺🇸 US Stocks',
    'asset.crypto': '🪙 Crypto KR',
    'asset.spot': '₿ Crypto Spot',
    'asset.futures': '⚡ Crypto Futures',

    'tab.home': 'Home',
    'tab.system': 'System',
    'tab.account': 'Account',
    'tab.info': 'Info',
    'tab.market': 'Market',

    'system.section.trading': 'System Trading',
    'system.section.ai': 'AI · Analysis',
    'system.section.monitor': 'Monitoring',
    'system.portfolio': 'Portfolio',
    'system.scheduled': 'Scheduled Trades',
    'system.instances': 'Instances',
    'system.briefing': 'Market Briefing',
    'system.copilot': 'AI Copilot',

    'settings.title': 'Settings',
    'settings.theme': 'Theme',
    'settings.language': 'Language',
    'settings.notifications': 'Notifications',
    'settings.security': 'Security',
    'settings.account': 'Account',
    'settings.logout': 'Log out',
    'settings.app_version': 'App version',

    'login.title': 'Sign in',
    'login.username': 'Username',
    'login.password': 'Password',
    'login.biometric': 'Biometric',
    'login.signup': 'Sign up',

    'scheduled.title': 'Scheduled Trades',
    'scheduled.new': 'New Scheduled Trade',
    'scheduled.preview': 'Preview (30d)',
    'scheduled.submit': 'Register',
    'scheduled.symbol': 'Symbol',
    'scheduled.entry': 'Entry Condition',
    'scheduled.tp': 'Take Profit',
    'scheduled.sl': 'Stop Loss',
  },
  ja: {
    'app.name': 'FINQ AI',
    'app.tagline': '5資産クラス統合システムトレード',

    'common.confirm': 'OK',
    'common.cancel': 'キャンセル',
    'common.save': '保存',
    'common.delete': '削除',
    'common.retry': '再試行',
    'common.loading': '読込中…',
    'common.error': 'エラー',
    'common.success': '完了',

    'asset.stock': '🇰🇷 韓国株',
    'asset.us_stock': '🇺🇸 米国株',
    'asset.crypto': '🪙 仮想通貨 KR',
    'asset.spot': '₿ 現物',
    'asset.futures': '⚡ 先物',

    'tab.home': 'ホーム',
    'tab.system': 'システム',
    'tab.account': '口座',
    'tab.info': '情報',
    'tab.market': '相場',

    'system.section.trading': 'システムトレード',
    'system.section.ai': 'AI · 分析',
    'system.section.monitor': 'モニタリング',
    'system.portfolio': 'ポートフォリオ',
    'system.scheduled': '予約取引',
    'system.instances': 'インスタンス',
    'system.briefing': 'マーケットブリーフィング',
    'system.copilot': 'AIコパイロット',

    'settings.title': '設定',
    'settings.theme': 'テーマ',
    'settings.language': '言語',
    'settings.notifications': '通知',
    'settings.security': 'セキュリティ',
    'settings.account': 'アカウント',
    'settings.logout': 'ログアウト',
    'settings.app_version': 'バージョン',

    'login.title': 'ログイン',
    'login.username': 'ユーザー名',
    'login.password': 'パスワード',
    'login.biometric': '生体認証',
    'login.signup': 'サインアップ',

    'scheduled.title': '予約取引',
    'scheduled.new': '予約取引登録',
    'scheduled.preview': '30日プレビュー',
    'scheduled.submit': '登録',
    'scheduled.symbol': '銘柄',
    'scheduled.entry': '参入条件',
    'scheduled.tp': '利確',
    'scheduled.sl': '損切',
  },
};

// ── 상태 ────────────────────────────────────────────────────────────────

let currentLocale: Locale = 'ko';
const listeners = new Set<() => void>();

/**
 * 기기 언어를 읽는다. ★expo-localization 을 쓰지 않는다★
 *
 * 2026-09-11 원스토어 3차 반려(앱 실행 즉시 강제종료)의 진짜 원인이 여기였다.
 * 에뮬레이터에서 직접 뜬 크래시 로그:
 *
 *     FATAL EXCEPTION: mqt_native_modules
 *     Error: Requiring unknown module "undefined"., js engine: hermes
 *       unknownModuleError → metroRequire → detectDeviceLocale
 *
 * 여기엔 `try { require('expo-localization') } catch { return 'ko' }` 가 있었다.
 * 보호처럼 보이지만 보호가 아니다 — Metro 는 **번들에 없는 모듈의 require 를
 * 빌드 시점에 `undefined` 로 치환**하고, metroRequire 가 그걸 받으면 JS 예외가
 * 아니라 번들러 내부 오류를 던진다. 그건 이 catch 를 그대로 통과해 RN 브리지로
 * 올라가 프로세스를 죽인다. 패키지가 설치돼 있지 않으면 **어떤 방법으로도**
 * 런타임에 불러올 수 없다 — 유일한 해법은 부르지 않는 것이다.
 *
 * 대신 react-native 가 항상 번들에 넣어 주는 NativeModules 에서 읽는다.
 * 값이 없으면 optional chaining 으로 undefined 가 되고 'ko' 로 떨어질 뿐,
 * 모듈 해석 자체가 실패할 일이 없다.
 *
 * ★새 코드에서 `require('설치 안 된 패키지')` 를 try/catch 로 감싸지 마라★
 * 그 패턴은 이 앱을 세 번 죽였다.
 */
function detectDeviceLocale(): Locale {
  try {
    const raw =
      // Android
      NativeModules?.I18nManager?.localeIdentifier ??
      // iOS
      NativeModules?.SettingsManager?.settings?.AppleLocale ??
      NativeModules?.SettingsManager?.settings?.AppleLanguages?.[0] ??
      '';
    const l = String(raw).toLowerCase();
    if (l.startsWith('ja')) return 'ja';
    if (l.startsWith('en')) return 'en';
    return 'ko';
  } catch {
    return 'ko';
  }
}

export async function initLocale() {
  try {
    const saved = (await AsyncStorage.getItem(STORAGE_KEY)) as Locale | null;
    if (saved && DICT[saved]) {
      currentLocale = saved;
    } else {
      currentLocale = detectDeviceLocale();
    }
  } catch {
    currentLocale = 'ko';
  }
  listeners.forEach((fn) => fn());
}

export async function setLocale(locale: Locale) {
  currentLocale = locale;
  try {
    await AsyncStorage.setItem(STORAGE_KEY, locale);
  } catch {}
  listeners.forEach((fn) => fn());
}

export function getLocale(): Locale {
  return currentLocale;
}

// ── 번역 함수 ────────────────────────────────────────────────────────────

export function t(key: string, fallback?: string): string {
  return DICT[currentLocale]?.[key] ?? DICT.ko[key] ?? fallback ?? key;
}

// ── React Hook ──────────────────────────────────────────────────────────

export function useT(): (key: string, fallback?: string) => string {
  const [_, setTick] = useState(0);
  useEffect(() => {
    const fn = () => setTick((n) => n + 1);
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  }, []);
  return t;
}

export function useLocale(): [Locale, (locale: Locale) => Promise<void>] {
  const [_, setTick] = useState(0);
  useEffect(() => {
    const fn = () => setTick((n) => n + 1);
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  }, []);
  return [currentLocale, setLocale];
}

export const LOCALE_OPTIONS: Array<{ value: Locale; label: string; native: string }> = [
  { value: 'ko', label: '한국어', native: '한국어' },
  { value: 'en', label: 'English', native: 'English' },
  { value: 'ja', label: '日本語', native: '日本語' },
];
