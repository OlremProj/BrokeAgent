#!/usr/bin/env python3
"""Testnet venue CLI for the BrokeAgent fork (Hyperliquid testnet).

WALLS (experiment policy — long-only smoke):
  - symbol whitelist: BTC / ETH / SOL only
  - sells are ALWAYS reduce-only (a sell closes a long, never opens a short)
  - notional per order <= MAX_ORDER_NOTIONAL (env, default 25 USDC)
  - market orders only, no leverage changes, no transfers

Usage:
  venue_cli.py state
  venue_cli.py order --symbol BTC --side buy --qty 0.0004 [--reduce-only]

Prints one JSON object on stdout. Never prints keys.
"""
import argparse
import json
import os
import sys

WHITELIST = {"BTC", "ETH", "SOL"}


def _cap() -> float:
    return float(os.environ.get("MAX_ORDER_NOTIONAL", "25"))


def _clients():
    from eth_account import Account
    from hyperliquid.exchange import Exchange
    from hyperliquid.info import Info
    from hyperliquid.utils import constants

    base = constants.TESTNET_API_URL
    info = Info(base, skip_ws=True)
    meta = info.meta()
    wallet = Account.from_key(os.environ["HL_AGENT_KEY"])
    exchange = Exchange(
        wallet,
        base,
        meta=meta,
        account_address=os.environ["HL_MAIN_ADDRESS"],
    )
    return info, exchange, meta


def cmd_state(_args):
    info, _, _ = _clients()
    st = info.user_state(os.environ["HL_MAIN_ADDRESS"])
    mids = info.all_mids()
    out = {
        "accountValue": st["marginSummary"]["accountValue"],
        "positions": [
            {
                "coin": p["position"]["coin"],
                "szi": p["position"]["szi"],
                "entryPx": p["position"]["entryPx"],
                "unrealizedPnl": p["position"]["unrealizedPnl"],
            }
            for p in st.get("assetPositions", [])
        ],
        "mids": {k: mids[k] for k in WHITELIST if k in mids},
    }
    print(json.dumps(out))


def cmd_order(args):
    symbol = args.symbol.upper()
    if symbol not in WHITELIST:
        print(json.dumps({"ok": False, "status": "rejected",
                          "error": f"symbol {symbol} not in whitelist"}))
        return
    qty = float(args.qty)
    if qty <= 0:
        print(json.dumps({"ok": False, "status": "rejected", "error": "qty<=0"}))
        return

    reduce_only = args.reduce_only or args.side == "sell"  # sells always close-only
    if args.side not in ("buy", "sell"):
        print(json.dumps({"ok": False, "status": "rejected", "error": "side"}))
        return

    info, exchange, meta = _clients()
    mids = info.all_mids()
    px = float(mids[symbol])

    # notional wall
    if qty * px > _cap():
        print(json.dumps({
            "ok": False, "status": "rejected",
            "error": f"notional {qty * px:.2f} > cap {_cap()}",
        }))
        return

    # venue precision
    sz_decimals = next(u["szDecimals"] for u in meta["universe"] if u["name"] == symbol)
    qty = int(qty * 10 ** sz_decimals) / 10 ** sz_decimals
    if qty <= 0:
        print(json.dumps({"ok": False, "status": "rejected", "error": "qty rounds to 0"}))
        return

    # market order convention: aggressive limit with 5% band; venue tick rule
    # is <= 5 significant digits (llm-trader venue.py tick_px)
    limit = float(f"{px * (1.05 if args.side == 'buy' else 0.95):.5g}")
    try:
        resp = exchange.order(
            symbol,
            args.side == "buy",
            qty,
            limit,
            # proven convention (llm-trader venue.py): aggressive limit + Ioc
            {"limit": {"tif": "Ioc"}},
            reduce_only=reduce_only,
        )
    except Exception as exc:  # network / signing errors
        print(json.dumps({"ok": False, "status": "rejected", "error": str(exc)[:300]}))
        return

    statuses = (resp.get("response", {}) or {}).get("data", {}).get("statuses", [])
    out = {"ok": resp.get("status") == "ok", "raw_status": resp.get("status"),
           "status": "unknown", "avgPx": 0.0, "filledSz": 0.0, "oid": None,
           "error": None, "reduceOnly": reduce_only}
    for st in statuses:
        if "filled" in st:
            f = st["filled"]
            out.update(status="filled", avgPx=float(f.get("avgPx", 0) or 0),
                       filledSz=float(f.get("totalSz", 0) or 0), oid=f.get("oid"))
        elif "resting" in st:
            out.update(status="resting", oid=st["resting"].get("oid"))
        elif "error" in st:
            out.update(status="rejected", ok=False, error=st["error"])
    if out["status"] == "unknown" and out["error"] is None:
        out["error"] = json.dumps(statuses)[:300]
    print(json.dumps(out))


def main():
    p = argparse.ArgumentParser()
    sub = p.add_subparsers(dest="cmd", required=True)
    sub.add_parser("state")
    o = sub.add_parser("order")
    o.add_argument("--symbol", required=True)
    o.add_argument("--side", required=True, choices=["buy", "sell"])
    o.add_argument("--qty", required=True)
    o.add_argument("--reduce-only", action="store_true")
    args = p.parse_args()
    if args.cmd == "state":
        cmd_state(args)
    else:
        cmd_order(args)


if __name__ == "__main__":
    main()
