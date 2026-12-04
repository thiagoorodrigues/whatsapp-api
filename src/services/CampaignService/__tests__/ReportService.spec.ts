import { computeRates } from "../ReportService";

describe("computeRates", () => {
  it("returns 0 rates without NaN when total is 0", () => {
    const rates = computeRates({ total: 0, delivered: 0, confirmed: 0 });

    expect(rates.deliveryRate).toBe(0);
    expect(rates.responseRate).toBe(0);
    expect(Number.isNaN(rates.deliveryRate)).toBe(false);
    expect(Number.isNaN(rates.responseRate)).toBe(false);
  });

  it("returns 0 responseRate when delivered is 0", () => {
    const rates = computeRates({ total: 5, delivered: 0, confirmed: 0 });

    expect(rates.deliveryRate).toBe(0);
    expect(rates.responseRate).toBe(0);
    expect(Number.isNaN(rates.responseRate)).toBe(false);
  });

  it("computes fractional rates for a normal case", () => {
    const rates = computeRates({ total: 10, delivered: 8, confirmed: 4 });

    expect(rates.deliveryRate).toBe(0.8);
    expect(rates.responseRate).toBe(0.5);
  });
});
