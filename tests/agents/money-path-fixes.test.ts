import { describe, it, expect } from "vitest";
import { RiskManager } from "../../app/src/agents/decision/risk-manager";
import { OrderExecutor } from "../../app/src/agents/decision/order-executor";

// Non-regression tests for the money-path fixes:
// - sell/cover sizing comes from the position held, not from available cash
// - fractional quantities (BTC-sized prices must not floor to 0)
// - fail-closed on missing market price and missing quantity

const btcDecision = {
  symbol: "BTC-USD",
  action: "buy",
  confidence: 0.9,
  priority: "high",
  reasoning: "test",
} as any;

const sellDecision = {
  symbol: "BTC-USD",
  action: "sell",
  confidence: 0.8,
  reasoning: "test",
} as any;

describe("money-path fixes", () => {
  const rm = new RiskManager() as any;

  it("sizes a SELL from the held position, not from cash (full book can exit)", () => {
    const portfolio = {
      cash: 0, // fully invested: the old cash-based sizing gave quantity 0
      totalValue: 100000,
      positions: [
        {
          symbol: "BTC-USD",
          quantity: 0.5,
          avgCost: 60000,
          currentPrice: 59000,
          marketValue: 29500,
          unrealizedPnl: -500,
        },
      ],
    };

    const { quantity } = rm.calculatePositionSize(sellDecision, portfolio, 59000);
    expect(quantity).toBe(0.5);
  });

  it("returns 0 for a SELL with no position (nothing to exit)", () => {
    const portfolio = { cash: 50000, totalValue: 100000, positions: [] };
    const { quantity } = rm.calculatePositionSize(sellDecision, portfolio, 59000);
    expect(quantity).toBe(0);
  });

  it("keeps fractional quantities for BTC-sized prices (no floor to 0)", () => {
    const portfolio = { cash: 100000, totalValue: 100000, positions: [] };
    const { quantity } = rm.calculatePositionSize(btcDecision, portfolio, 59663);
    // 10% of 100k = 10k$ of BTC -> ~0.1676 BTC, never 0
    expect(quantity).toBeGreaterThan(0);
    expect(quantity).toBeLessThan(1);
    expect(quantity * 59663).toBeLessThanOrEqual(10000);
  });

  it("refuses to size without a market price (no $100 fallback)", () => {
    const portfolio = { cash: 100000, totalValue: 100000, positions: [] };
    expect(() =>
      rm.assessRisk(btcDecision, portfolio, [], {})
    ).toThrow(/No market price/);
  });

  it("never substitutes a default quantity of 10 units", () => {
    const oe = new OrderExecutor({}, { mode: "test" }) as any;
    const request = oe.createOrderRequest(
      { symbol: "BTC-USD", action: "buy", confidence: 0.8, reasoning: "test" },
      undefined
    );
    expect(request.quantity).toBe(0); // -> rejected by validateOrder, honestly
  });
});