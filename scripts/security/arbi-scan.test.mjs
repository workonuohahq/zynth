import test from "node:test";
import assert from "node:assert/strict";
import { calculateXrpArbitrageOpportunities } from "../../lib/trader/arbi-scan.ts";

function book(exchange, type, quote, bid, ask, status = "online", observedAt = new Date().toISOString()) {
  return {
    exchange, type, quote, instrument: "XRP/" + quote, status,
    bids: [{ price: bid, size: 1000 }],
    asks: [{ price: ask, size: 1000 }],
    bestBid: bid, bestAsk: ask, observedAt,
  };
}

test("calculates cross-exchange gross and fee-adjusted net spread from best bid/ask", () => {
  const rows = calculateXrpArbitrageOpportunities([
    book("Buy Venue", "spot", "USDT", 0.799, 0.8),
    book("Sell Venue", "spot", "USDT", 0.81, 0.811),
  ]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].buyPrice, 0.8);
  assert.equal(rows[0].sellPrice, 0.81);
  assert.ok(Math.abs(rows[0].grossEdgePct - 1.25) < 1e-10);
  const expectedNet = ((0.81 * 0.9975) / (0.8 * 1.0025) - 1) * 100;
  assert.ok(Math.abs(rows[0].netEdgePct - expectedNet) < 1e-10);
  assert.equal(rows[0].buyFeePct, 0.25);
  assert.equal(rows[0].sellFeePct, 0.25);
  assert.match(rows[0].feeAssumption, /actual account fees may differ/);
});

test("does not report fee-negative spreads as positive net opportunities", () => {
  const rows = calculateXrpArbitrageOpportunities([
    book("Buy Venue", "spot", "USDT", 0.799, 0.8),
    book("Sell Venue", "spot", "USDT", 0.8005, 0.801),
  ]);
  assert.equal(rows.length, 0);
});

test("keeps spot and perpetual comparisons separate and requires matching quote currencies", () => {
  const rows = calculateXrpArbitrageOpportunities([
    book("Spot USDT Buy", "spot", "USDT", 0.799, 0.8),
    book("Spot USDT Sell", "spot", "USDT", 0.81, 0.811),
    book("Spot USD Buy", "spot", "USD", 0.799, 0.8),
    book("Spot USD Sell", "spot", "USD", 0.81, 0.811),
    book("Perp USDT Buy", "perpetual", "USDT", 0.799, 0.8),
    book("Perp USDT Sell", "perpetual", "USDT", 0.81, 0.811),
  ]);
  assert.equal(rows.length, 3);
  assert.deepEqual(new Set(rows.map(row => row.type)), new Set(["spot", "perpetual"]));
  assert.ok(rows.every(row => row.quote === "USDT" || row.quote === "USD"));
});

test("ignores same-venue and offline order books", () => {
  const rows = calculateXrpArbitrageOpportunities([
    book("Same Venue", "spot", "USDT", 0.8, 0.8),
    book("Same Venue", "spot", "USDT", 0.82, 0.82),
    book("Offline Venue", "spot", "USDT", 0.9, 0.9, "offline"),
  ]);
  assert.equal(rows.length, 0);
});

test("ranks the highest estimated net edge first", () => {
  const rows = calculateXrpArbitrageOpportunities([
    book("Low Buy", "spot", "USDT", 0.799, 0.8),
    book("Low Sell", "spot", "USDT", 0.806, 0.807),
    book("High Sell", "spot", "USDT", 0.81, 0.811),
  ]);
  assert.ok(rows.length >= 2);
  assert.ok(rows[0].netEdgePct >= rows[1].netEdgePct);
});

test("contains no trade notional or sample profit calculation", () => {
  const rows = calculateXrpArbitrageOpportunities([
    book("Buy Venue", "spot", "USDT", 0.799, 0.8),
    book("Sell Venue", "spot", "USDT", 0.81, 0.811),
  ]);
  assert.equal("sampleNotional" in rows[0], false);
  assert.equal("netProfit" in rows[0], false);
  assert.equal("tradeAmount" in rows[0], false);
});


test("rejects stale books and crossed or malformed markets", () => {
 const now=Date.now();
 const stale=book("Old Venue","spot","USDT",0.8,0.8,"online",new Date(now-60_000).toISOString());
 const fresh=book("Fresh Venue","spot","USDT",0.9,0.9);
 const crossed=book("Crossed Venue","spot","USDT",0.91,0.9);
 assert.equal(calculateXrpArbitrageOpportunities([stale,fresh],now).length,0);
 assert.equal(calculateXrpArbitrageOpportunities([crossed,fresh],now).length,0);
});

test("uses conservative venue-specific fees rather than a single universal fee", () => {
 const rows=calculateXrpArbitrageOpportunities([
  book("Coinbase","spot","USD",0.799,0.8),
  book("Binance","spot","USD",0.81,0.811)
 ]);
 assert.equal(rows.length,1);
 assert.equal(rows[0].buyFeePct,0.4);
 assert.equal(rows[0].sellFeePct,0.1);
 assert.ok(rows[0].netEdgePct<rows[0].grossEdgePct);
});

test("rejects implausibly wide venue books", () => {
 const rows=calculateXrpArbitrageOpportunities([
  book("Wide","spot","USDT",0.7,0.8),
  book("Tight","spot","USDT",0.81,0.811)
 ]);
 assert.equal(rows.length,0);
});


test("spot VWAP depth rejects a top-of-book-only false positive", () => {
 const buy=book("Depth Buy","spot","USDT",0.79,0.8);
 const sell=book("Depth Sell","spot","USDT",0.81,0.82);
 buy.asks=[{price:0.8,size:1},{price:0.9,size:99}];
 sell.bids=[{price:0.81,size:1},{price:0.7,size:99}];
 const rows=calculateXrpArbitrageOpportunities([buy,sell]);
 assert.equal(rows.length,0);
});
