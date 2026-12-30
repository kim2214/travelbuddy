// 환전 수수료(스프레드)와 우대율을 반영한 "실제 환전 금액" 계산.
//
// 은행에서 외화 현찰을 살 때는 시장 평균 환율(매매기준율)에 수수료율만큼을 더한 환율이
// 적용돼요. 우대율은 그 수수료를 깎아주는 비율이에요.
//   적용 환율 = 시장 환율 × (1 + 수수료율 × (1 − 우대율))
// 예) 수수료율 1.75%, 우대율 90% → 실제로 붙는 수수료는 0.175%

import { convert, type Rates } from "./exchangeRate";

/**
 * 통화별 현찰 살 때 수수료율(%)의 대략적인 기본값.
 * 은행·시기마다 달라서 정확한 값이 아니에요. 화면에서 사용자가 직접 고칠 수 있게 하고,
 * "은행마다 달라요"라고 함께 안내해요. 주요 통화는 낮고, 거래가 적은 통화일수록 높아요.
 */
const DEFAULT_SPREAD_PERCENT: Record<string, number> = {
  USD: 1.75,
  JPY: 1.75,
  EUR: 1.75,
  GBP: 2,
  HKD: 2,
  SGD: 2,
  AUD: 2,
  CNY: 5,
  THB: 5,
  MYR: 6,
  TWD: 8,
  IDR: 8,
  PHP: 10,
  VND: 12,
};

/** 목록에 없는 통화에 쓰는 기본 수수료율(%) */
const FALLBACK_SPREAD_PERCENT = 2;

/** 수수료율 입력 상한(%). 오타로 터무니없는 값이 들어가는 것을 막아요. */
export const MAX_SPREAD_PERCENT = 30;

/** 우대율 선택지(%) */
export const PREFERENCE_PRESETS = [0, 50, 80, 90, 100] as const;

/** 처음 선택돼 있는 우대율(%). 은행 앱 환전에서 흔한 수준이에요. */
export const DEFAULT_PREFERENCE_PERCENT = 90;

export function defaultSpreadPercentFor(currency: string): number {
  return DEFAULT_SPREAD_PERCENT[currency] ?? FALLBACK_SPREAD_PERCENT;
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) {
    return min;
  }
  return Math.min(Math.max(value, min), max);
}

/** 우대율을 적용하고 실제로 붙는 수수료율(%)이에요. */
export function effectiveSpreadPercent(spreadPercent: number, preferencePercent: number): number {
  const spread = clamp(spreadPercent, 0, MAX_SPREAD_PERCENT);
  const preference = clamp(preferencePercent, 0, 100);
  return spread * (1 - preference / 100);
}

export interface ExchangeCost {
  /** 시장 평균 환율로 계산한 원화 금액 */
  marketKrw: number;
  /** 수수료로 더 내는 원화 금액 */
  feeKrw: number;
  /** 실제로 필요한 원화 금액 (marketKrw + feeKrw) */
  totalKrw: number;
  /** 우대율을 적용하고 실제로 붙는 수수료율(%) */
  effectivePercent: number;
}

/**
 * 외화 amount를 사는 데 필요한 원화를 계산해요.
 * 환율을 알 수 없거나 금액이 올바르지 않으면 null이에요.
 */
export function exchangeCost(
  amount: number,
  currency: string,
  rates: Rates,
  spreadPercent: number,
  preferencePercent: number,
): ExchangeCost | null {
  if (!Number.isFinite(amount) || amount < 0) {
    return null;
  }
  const marketKrw = convert(amount, currency, "KRW", rates);
  if (marketKrw == null || !Number.isFinite(marketKrw)) {
    return null;
  }
  const effectivePercent = effectiveSpreadPercent(spreadPercent, preferencePercent);
  const feeKrw = marketKrw * (effectivePercent / 100);
  return { marketKrw, feeKrw, totalKrw: marketKrw + feeKrw, effectivePercent };
}
