// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@apps-in-toss/web-framework", () => ({
  Storage: { getItem: vi.fn(), setItem: vi.fn() },
}));
vi.mock("../lib/countryPreference", () => ({
  loadSelectedCountry: vi.fn(),
  saveSelectedCountry: vi.fn(),
}));
vi.mock("../lib/geo", () => ({ detectCountryByGPS: vi.fn() }));

import { ThemeProvider } from "@toss/tds-mobile";

import { Storage } from "@apps-in-toss/web-framework";
import { loadSelectedCountry, saveSelectedCountry } from "../lib/countryPreference";
import { detectCountryByGPS } from "../lib/geo";
import { CountryProvider } from "../context/CountryProvider";
import { ExchangeRateProvider } from "../context/ExchangeRateProvider";
import { ExchangeFeeCalculator } from "./ExchangeFeeCalculator";

function jsonResponse(body: unknown, ok = true): Response {
  return { ok, status: 200, json: async () => body } as unknown as Response;
}

beforeEach(() => {
  // jsdom에는 ResizeObserver가 없어요. SegmentedControl이 사용하므로 폴리필해요.
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  vi.mocked(Storage.getItem).mockResolvedValue(null);
  vi.mocked(Storage.setItem).mockResolvedValue(undefined);
  vi.mocked(loadSelectedCountry).mockResolvedValue(null);
  vi.mocked(saveSelectedCountry).mockResolvedValue(undefined);
  vi.mocked(detectCountryByGPS).mockResolvedValue(null); // 기본 국가 JP (JPY)
  // 1엔 = 10원
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(jsonResponse({ result: "success", rates: { JPY: 0.1 } })),
  );
});

function renderCalculator() {
  return render(
    <ThemeProvider>
      <CountryProvider>
        <ExchangeRateProvider>
          <ExchangeFeeCalculator />
        </ExchangeRateProvider>
      </CountryProvider>
    </ThemeProvider>,
  );
}

describe("<ExchangeFeeCalculator />", () => {
  it("기본 수수료율(1.75%)과 우대율(90%)로 필요한 원화를 계산한다", async () => {
    renderCalculator();

    await userEvent.type(
      await screen.findByPlaceholderText("받을 외화 금액을 입력해요"),
      "100000",
    );

    // 100,000엔 = 1,000,000원, 수수료 1.75% × 10% = 0.175% → 1,750원
    expect(await screen.findByText("1,001,750원")).toBeInTheDocument();
    expect(screen.getByText("이 중 수수료 (0.175%)")).toBeInTheDocument();
    expect(screen.getByText("1,750원")).toBeInTheDocument();
    expect(screen.getByText("시장 환율로는 1,000,000원")).toBeInTheDocument();
  });

  it("우대율을 바꾸면 다시 계산한다", async () => {
    renderCalculator();
    await userEvent.type(
      await screen.findByPlaceholderText("받을 외화 금액을 입력해요"),
      "100000",
    );
    await screen.findByText("1,001,750원");

    await userEvent.click(screen.getByRole("radio", { name: "0%" }));
    // 우대 없음: 1.75% → 17,500원
    expect(await screen.findByText("1,017,500원")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("radio", { name: "100%" }));
    // 우대 100%: 수수료 없음
    expect(await screen.findByText("이 중 수수료 (0%)")).toBeInTheDocument();
    expect(screen.getByText("0원")).toBeInTheDocument();
  });

  it("수수료율을 직접 고칠 수 있다", async () => {
    renderCalculator();
    await userEvent.type(
      await screen.findByPlaceholderText("받을 외화 금액을 입력해요"),
      "100000",
    );
    await userEvent.click(screen.getByRole("radio", { name: "0%" }));

    const spread = screen.getByPlaceholderText("예) 1.75");
    expect(spread).toHaveValue("1.75");
    await userEvent.clear(spread);
    await userEvent.type(spread, "3");

    // 3% → 30,000원
    expect(await screen.findByText("1,030,000원")).toBeInTheDocument();
  });
});
