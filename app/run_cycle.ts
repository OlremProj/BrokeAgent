// One decision cycle on the BrokeAgent fork: research -> analysis -> decision
// (PM -> risk -> executor, TRADING_MODE=testnet). Usage: bun run run_cycle.ts BTC-USD
export {};
process.env.EMBEDDING_PROVIDER = process.env.EMBEDDING_PROVIDER || "mock";

const symbol = process.argv[2] || "BTC-USD";

const { llmProvider } = await import("./src/services/llm");
const { runDecisionWorkflow } = await import("./src/core/workflows");

await llmProvider.initialize();
console.log("LLM config:", JSON.stringify(llmProvider.getConfig()));

// Prove which model answers (single call, tiny prompt)
const probe = await llmProvider.chat([
  { role: "user", content: "Reply with the single word OK." },
]);
console.log("LLM probe:", JSON.stringify(probe).slice(0, 300));

const state = await runDecisionWorkflow([symbol]);

const summary = {
  symbol,
  decisions: state.decisions,
  riskAssessment: state.riskAssessment,
  orders: (state as any).orders,
  portfolio: state.portfolio,
  errors: state.errors,
};
console.log("=== CYCLE RESULT ===");
console.log(JSON.stringify(summary, null, 2));
process.exit(0);
