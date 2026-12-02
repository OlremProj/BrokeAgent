import { join } from "node:path";

/**
 * Testnet venue bridge: shells out to exec_hl/venue_cli.py using the Python
 * venv of the llm-trader project (proven Hyperliquid signing).
 * Walls live in the CLI too: symbol whitelist, reduce-only sells, notional cap.
 */

export interface TestnetOrderInput {
  symbol: string; // Yahoo-style, e.g. BTC-USD
  side: "buy" | "sell";
  quantity: number;
  reduceOnly?: boolean;
}

export interface TestnetOrderResult {
  ok: boolean;
  status: "filled" | "rejected" | "resting" | "unknown";
  avgPx: number;
  filledSz: number;
  oid: number | null;
  error: string | null;
}

export function toVenueSymbol(symbol: string): string {
  return symbol.split("-")[0]!.toUpperCase();
}

function pythonBin(): string {
  return (
    process.env.HL_PYTHON ||
    join(process.env.HOME || "~", "workspace/llm-trader-bot/.venv/bin/python")
  );
}

function cliPath(): string {
  // app/src/exec/venue-testnet.ts -> app/exec_hl/venue_cli.py
  return join(import.meta.dir, "..", "..", "exec_hl", "venue_cli.py");
}

function runCli(args: string[]): unknown {
  const env: Record<string, string> = {
    // PYTHONPATH/PYTHONHOME from the parent shell break venv imports on this
    // machine — strip them (documented pitfall).
    ...(process.env as Record<string, string>),
  };
  delete env.PYTHONPATH;
  delete env.PYTHONHOME;

  const proc = Bun.spawnSync([pythonBin(), cliPath(), ...args], {
    env,
    stdout: "pipe",
    stderr: "pipe",
  });
  const out = proc.stdout.toString().trim();
  const err = proc.stderr.toString().trim();
  if (proc.exitCode !== 0) {
    return { ok: false, status: "rejected", avgPx: 0, filledSz: 0, oid: null,
             error: `venue CLI exit ${proc.exitCode}: ${err.slice(0, 300)}` };
  }
  try {
    return JSON.parse(out);
  } catch {
    return { ok: false, status: "rejected", avgPx: 0, filledSz: 0, oid: null,
             error: `unparseable venue output: ${out.slice(0, 300)}` };
  }
}

export async function placeTestnetOrder(
  input: TestnetOrderInput
): Promise<TestnetOrderResult> {
  const symbol = toVenueSymbol(input.symbol);
  const args = [
    "order",
    "--symbol", symbol,
    "--side", input.side,
    "--qty", String(input.quantity),
  ];
  if (input.reduceOnly || input.side === "sell") {
    args.push("--reduce-only");
  }
  return runCli(args) as TestnetOrderResult;
}

export async function getTestnetState(): Promise<unknown> {
  return runCli(["state"]);
}
