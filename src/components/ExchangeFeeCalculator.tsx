// 실제 환전 금액 계산기.
// 환율 계산기는 시장 평균 환율만 보여줘서 실제 환전 금액과 차이가 나요. 받을 외화 금액에
// 은행 수수료율과 우대율을 반영해, 실제로 필요한 원화와 수수료를 가늠하게 해줘요.
// 수수료율은 은행·시기마다 달라서 은행 고시를 참고한 기본값을 넣어 두고 직접 고칠 수 있게 해요.
// 여행지가 바뀌면 통화·기본 수수료율이 달라지므로 ExchangeScreen에서 key로 리마운트해요.

import { SegmentedControl, Text, TextField } from "@toss/tds-mobile";
import { adaptive } from "@toss/tds-colors";
import { useMemo, useState, type CSSProperties } from "react";

import { amountInputFormat, parseAmount } from "../lib/amountFormat";
import { logEvent } from "../lib/analytics";
import {
  DEFAULT_PREFERENCE_PERCENT,
  MAX_SPREAD_PERCENT,
  PREFERENCE_PRESETS,
  defaultSpreadPercentFor,
  exchangeCost,
} from "../lib/exchangeFee";
import { formatAmount } from "../lib/exchangeRate";
import { useCountry } from "../context/CountryContext";
import { useExchangeRateContext } from "../context/exchangeRateContext";
import { SectionHeader } from "./SectionHeader";

/** 수수료율 입력을 숫자·소수점만 남기고, 소수점은 하나만 허용해요. */
function sanitizeRateInput(value: string): string {
  const cleaned = value.replace(/[^0-9.]/g, "");
  const [int, ...frac] = cleaned.split(".");
  return frac.length > 0 ? `${int}.${frac.join("")}` : int;
}

/** 수수료율(%)을 군더더기 없이 표시해요. 예: 0.175 → "0.175", 1.5 → "1.5", 0 → "0" */
function formatPercent(value: number): string {
  return String(Number(value.toFixed(3)));
}

export function ExchangeFeeCalculator() {
  const { country } = useCountry();
  const { rates } = useExchangeRateContext();
  const cur = country.currency;
  const sym = country.currencySymbol;

  const [amountInput, setAmountInput] = useState("");
  const [spreadInput, setSpreadInput] = useState(() => String(defaultSpreadPercentFor(cur)));
  const [preference, setPreference] = useState<number>(DEFAULT_PREFERENCE_PERCENT);

  const amount = useMemo(() => parseAmount(amountInput), [amountInput]);
  const spread = useMemo(
    () => Math.min(parseAmount(spreadInput), MAX_SPREAD_PERCENT),
    [spreadInput],
  );

  const cost = rates == null ? null : exchangeCost(amount, cur, rates, spread, preference);
  const fmtKrw = (value: number) => `${formatAmount(Math.round(value), "KRW")}원`;

  const containerStyle: CSSProperties = {
    margin: "0 24px",
    padding: 20,
    borderRadius: 20,
    backgroundColor: adaptive.grey50,
    display: "flex",
    flexDirection: "column",
    gap: 14,
  };

  const labelStyle: CSSProperties = { display: "block", marginBottom: 8 };

  return (
    <div style={{ marginTop: 8 }}>
      <SectionHeader padding="16px 24px 4px">🏦 실제 환전 금액</SectionHeader>
      <Text
        typography="st12"
        color={adaptive.grey400}
        style={{ display: "block", padding: "0 24px 10px" }}
      >
        은행에서 환전하면 시장 환율에 수수료가 붙어요. 우대율을 골라 실제로 필요한 원화를
        가늠해 보세요.
      </Text>

      <div style={containerStyle}>
        {/* 받을 외화 금액 */}
        <TextField
          variant="box"
          label={`${sym} ${cur} 환전할 금액`}
          labelOption="sustain"
          placeholder="받을 외화 금액을 입력해요"
          value={amountInput}
          inputMode="decimal"
          format={amountInputFormat}
          onChange={(e) => setAmountInput(e.target.value)}
        />

        {/* 우대율 */}
        <div>
          <Text typography="t7" fontWeight="semibold" color={adaptive.grey600} style={labelStyle}>
            환율 우대율
          </Text>
          <SegmentedControl
            value={String(preference)}
            onChange={(v) => {
              const next = Number(v);
              setPreference(next);
              logEvent("fee_calc_preference", { country: country.code, percent: next });
            }}
          >
            {PREFERENCE_PRESETS.map((pct) => (
              <SegmentedControl.Item key={pct} value={String(pct)}>
                {pct}%
              </SegmentedControl.Item>
            ))}
          </SegmentedControl>
        </div>

        {/* 수수료율 */}
        <TextField
          variant="box"
          label="환전 수수료율 (%)"
          labelOption="sustain"
          placeholder="예) 1.75"
          value={spreadInput}
          inputMode="decimal"
          help={`${cur} 현찰 살 때 기준 대략적인 값이에요 · 은행마다 달라요`}
          onChange={(e) => setSpreadInput(sanitizeRateInput(e.target.value))}
        />

        {/* 결과 */}
        <div
          style={{
            padding: "14px 16px",
            borderRadius: 14,
            backgroundColor: adaptive.background,
            display: "flex",
            flexDirection: "column",
            gap: 8,
          }}
        >
          {cost == null ? (
            <Text typography="st12" color={adaptive.grey400} style={{ display: "block" }}>
              환율을 불러오면 계산해 드려요
            </Text>
          ) : (
            <>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "baseline",
                }}
              >
                <Text typography="t6" color={adaptive.grey700}>
                  필요한 원화
                </Text>
                <Text
                  typography="st10"
                  fontWeight="bold"
                  color={adaptive.grey800}
                  style={{ fontVariantNumeric: "tabular-nums" }}
                >
                  {fmtKrw(cost.totalKrw)}
                </Text>
              </div>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "baseline",
                }}
              >
                <Text typography="t7" color={adaptive.grey500}>
                  이 중 수수료 ({formatPercent(cost.effectivePercent)}%)
                </Text>
                <Text
                  typography="t6"
                  fontWeight="bold"
                  color={adaptive.grey600}
                  style={{ fontVariantNumeric: "tabular-nums" }}
                >
                  {fmtKrw(cost.feeKrw)}
                </Text>
              </div>
              <Text
                typography="st12"
                color={adaptive.grey400}
                style={{
                  display: "block",
                  textAlign: "right",
                  marginTop: 2,
                  fontVariantNumeric: "tabular-nums",
                }}
              >
                시장 환율로는 {fmtKrw(cost.marketKrw)}
              </Text>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
