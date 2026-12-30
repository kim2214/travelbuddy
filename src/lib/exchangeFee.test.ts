import { describe, expect, it, vi } from "vitest";

vi.mock("@apps-in-toss/web-framework", () => ({
  Storage: { getItem: vi.fn(), setItem: vi.fn() },
}));

import { COUNTRIES } from "../data/countries";
import {
  DEFAULT_PREFERENCE_PERCENT,
  MAX_SPREAD_PERCENT,
  PREFERENCE_PRESETS,
  defaultSpreadPercentFor,
  effectiveSpreadPercent,
  exchangeCost,
} from "./exchangeFee";

// 1엔 = 10원
const RATES = { JPY: 0.1 };

describe("defaultSpreadPercentFor", () => {
  it("지원하는 모든 통화에 유효한 기본 수수료율이 있다", () => {
    for (const country of COUNTRIES) {
      const spread = defaultSpreadPercentFor(country.currency);
      expect(spread, country.currency).toBeGreaterThan(0);
      expect(spread, country.currency).toBeLessThanOrEqual(MAX_SPREAD_PERCENT);
    }
  });

  it("목록에 없는 통화는 기본값을 쓴다", () => {
    expect(defaultSpreadPercentFor("XXX")).toBe(2);
  });
});

describe("PREFERENCE_PRESETS", () => {
  it("기본 우대율이 선택지에 들어 있다", () => {
    expect(PREFERENCE_PRESETS).toContain(DEFAULT_PREFERENCE_PERCENT);
  });
});

describe("effectiveSpreadPercent", () => {
  it("우대율만큼 수수료율을 깎는다", () => {
    expect(effectiveSpreadPercent(2, 0)).toBe(2);
    expect(effectiveSpreadPercent(2, 50)).toBe(1);
    expect(effectiveSpreadPercent(2, 90)).toBeCloseTo(0.2);
    expect(effectiveSpreadPercent(2, 100)).toBe(0);
  });

  it("범위를 벗어난 값은 잘라낸다", () => {
    expect(effectiveSpreadPercent(-5, 0)).toBe(0);
    expect(effectiveSpreadPercent(999, 0)).toBe(MAX_SPREAD_PERCENT);
    expect(effectiveSpreadPercent(2, 150)).toBe(0);
    expect(effectiveSpreadPercent(2, -10)).toBe(2);
    expect(effectiveSpreadPercent(Number.NaN, 50)).toBe(0);
  });
});

describe("exchangeCost", () => {
  it("시장 환율 금액에 우대 적용 후 수수료를 더한다", () => {
    // 10,000엔 = 100,000원, 수수료 2% × (1 − 50%) = 1% → 1,000원
    const cost = exchangeCost(10000, "JPY", RATES, 2, 50);
    expect(cost).not.toBeNull();
    expect(cost!.marketKrw).toBeCloseTo(100000);
    expect(cost!.feeKrw).toBeCloseTo(1000);
    expect(cost!.totalKrw).toBeCloseTo(101000);
    expect(cost!.effectivePercent).toBeCloseTo(1);
  });

  it("우대율 100%면 시장 환율 그대로다", () => {
    const cost = exchangeCost(10000, "JPY", RATES, 2, 100);
    expect(cost!.feeKrw).toBe(0);
    expect(cost!.totalKrw).toBeCloseTo(100000);
  });

  it("환율을 모르는 통화나 잘못된 금액은 null이다", () => {
    expect(exchangeCost(100, "USD", RATES, 2, 50)).toBeNull();
    expect(exchangeCost(Number.NaN, "JPY", RATES, 2, 50)).toBeNull();
    expect(exchangeCost(-1, "JPY", RATES, 2, 50)).toBeNull();
  });
});
