// Token Launch Radar — costed, dated farm plans (radar-7).
// Every figure is arithmetic on the snapshot: capital by TVL tier, hold by
// age, gas by the protocol's first chain, dates counted from the snapshot
// date. No clock is read anywhere.

import { ageDays, AS_OF_DATE } from './model.ts';
import type { Proto } from './model.ts';

/** Typical gas per transaction in USD, November 2026 — a stated typical, not a quote. */
export const GAS_USD: Record<string, number> = {
  Ethereum: 8.0,
  Bitcoin: 2.0,
  Arbitrum: 0.15,
  Binance: 0.15,
  Linea: 0.15,
  Scroll: 0.15,
  Optimism: 0.12,
  Fantom: 0.1,
  Blast: 0.1,
  Base: 0.08,
  Mantle: 0.08,
  Mode: 0.08,
  Polygon: 0.05,
  Gnosis: 0.05,
  Avalanche: 0.3,
  'zkSync Era': 0.2,
  Solana: 0.01,
  'Hyperliquid L1': 0.01,
};

export function gasFor(chain: string): number {
  return GAS_USD[chain] ?? 0.5;
}

export function capitalFor(tvl: number): number {
  if (tvl < 50_000_000) return 50;
  if (tvl < 250_000_000) return 100;
  if (tvl < 1_000_000_000) return 150;
  return 250;
}

export function holdDaysFor(age: number | null): number {
  if (age === null) return 60;
  if (age < 180) return 30;
  if (age < 730) return 45;
  return 60;
}

function fmtDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function addDays(d: Date, n: number): Date {
  return new Date(d.getTime() + n * 86400000);
}

function money(n: number): string {
  return `$${Math.round(n).toLocaleString('en-US')}`;
}

function gasMoney(n: number): string {
  return `$${n.toFixed(2)}`;
}

/** What the farm does on a chain, in one phrase, by category. */
export function farmAction(category: string | null): string {
  switch (category) {
    case 'Lending':
      return 'lend the deposit and keep the loan-to-value under half';
    case 'Dexs':
      return 'provide liquidity in the main pool';
    case 'Yield':
    case 'Yield Aggregator':
      return 'deposit into the vault and let it compound';
    case 'CDP':
      return 'open a collateralised position and mint against it';
    case 'Liquid Staking':
    case 'Liquid Restaking':
      return 'stake through the protocol and hold the receipt token';
    case 'RWA':
      return 'subscribe to the tokenised offering';
    case 'Derivatives':
      return 'open a small hedged position on the perps market';
    case 'Bridge':
    case 'Cross Chain':
      return 'route a weekly transfer through the bridge';
    default:
      return 'deposit into the protocol and use its main product';
  }
}

export interface FarmPlan {
  capital: number;
  holdDays: number;
  claims: number;
  steps: number; // on-chain transactions: bridge in, swap in, deposit, claims, withdraw, swap out, bridge out
  gas: number; // total gas in USD
  cost: number; // capital + bridge fees + gas
  hours: number; // active hours: 1h setup + 15m per on-chain step + 15m per weekly claim
  start: string;
  unwind: string;
  claimDates: string[];
  breakeven: number; // launch value at which the farm pays for itself
  netEv: number;
  perHour: number;
  lowEndMargin: number; // bottom-of-interval EV divided by farm cost
  stepsText: string[];
}

export function farmPlan(p: Proto, ev: number, fitted: number, odds: number, intervalLow: number): FarmPlan {
  const chain = p.chains[0] ?? 'Ethereum';
  const gas = gasFor(chain);
  const capital = capitalFor(p.tvl_usd);
  const age = ageDays(p.listed_at, AS_OF_DATE);
  const holdDays = holdDaysFor(age);
  const claims = Math.floor(holdDays / 7);
  const steps = 6 + claims;
  const start = new Date(AS_OF_DATE.getTime());
  const unwind = addDays(start, holdDays);
  const claimDates: string[] = [];
  for (let k = 1; k <= claims; k++) claimDates.push(fmtDate(addDays(start, 7 * k)));
  const cost = capital + 4 + steps * gas;
  const hours = 1 + 0.25 * steps + 0.25 * claims;
  const breakeven = cost / odds;
  const netEv = ev - cost;
  const perHour = netEv / hours;
  const lowEndMargin = (intervalLow * odds) / cost;
  const action = farmAction(p.category);
  const gasEach = gasMoney(gas);
  const bridgeIn =
    chain === 'Ethereum'
      ? `Stage ${money(capital)} of USDC on Ethereum on ${fmtDate(start)} — $2.00 transfer fee plus ${gasEach} gas, about 10 minutes.`
      : `Bridge ${money(capital)} of USDC from Ethereum to ${chain} on ${fmtDate(start)} — $2.00 bridge fee plus ${gasEach} gas, about 10 minutes.`;
  const bridgeOut =
    chain === 'Ethereum'
      ? `Move the USDC back to your main Ethereum wallet on ${fmtDate(unwind)} — $2.00 transfer fee plus ${gasEach} gas, about 10 minutes.`
      : `Bridge the USDC back to Ethereum on ${fmtDate(unwind)} — $2.00 bridge fee plus ${gasEach} gas, about 10 minutes.`;
  const stepsText = [
    bridgeIn,
    `Swap the USDC into the deposit asset on ${chain} — one swap, about ${gasEach} gas, 5 minutes.`,
    `Deposit ${money(capital)} into ${p.name} on ${chain} (${action}) — one transaction, about ${gasEach} gas, 5 minutes.`,
    `Claim and compound weekly on ${claimDates.join(', ')} — ${claims} claims, about ${gasEach} gas and 15 minutes each.`,
    `Withdraw the full position on ${fmtDate(unwind)} — one transaction, about ${gasEach} gas, 10 minutes.`,
    `Swap the proceeds back to USDC on ${chain} — one swap, about ${gasEach} gas, 5 minutes.`,
    bridgeOut,
  ];
  return {
    capital,
    holdDays,
    claims,
    steps,
    gas: steps * gas,
    cost,
    hours,
    start: fmtDate(start),
    unwind: fmtDate(unwind),
    claimDates,
    breakeven,
    netEv,
    perHour,
    lowEndMargin,
    stepsText,
  };
}
