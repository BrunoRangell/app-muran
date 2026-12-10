// Regras da Revisão Diária v2 (página nova, em teste).
// Os cálculos de orçamento vêm de computeNeedsAdjustment, o mesmo usado pela página atual.
import { computeNeedsAdjustment } from "@/components/improved-reviews/utils/needsAdjustment";

export const TAX_RATE = 0.1215;
export const LOW_BALANCE_DAYS = 3;

export type Platform = "meta" | "google";
export type IssueFilter = "" | "adjustments" | "low-balance" | "campaigns" | "without-account";

export type BalanceTone = "ok" | "warn" | "bad";

export interface BalanceView {
  kind: "numeric" | "card" | "unknown";
  billing: "pre" | "pos" | null;
  value: number | null;
  days: number | null; // dias até acabar (estimativa: saldo ÷ diário atual)
  label: string;       // texto do selo
  tone: BalanceTone;
}

function numericBalance(value: number, daily: number, billing: "pre" | "pos" | null): BalanceView {
  if (value <= 0) return { kind: "numeric", billing, value, days: 0, label: "saldo esgotado", tone: "bad" };
  if (daily <= 0) return { kind: "numeric", billing, value, days: null, label: "sem gasto diário", tone: "ok" };
  const days = value / daily;
  const d = Math.floor(days);
  const label = days > 365 ? "dura mais de 1 ano" : d < 1 ? "acaba hoje" : `dura ~${d} ${d === 1 ? "dia" : "dias"}`;
  const tone: BalanceTone = days <= LOW_BALANCE_DAYS ? "bad" : days <= 7 ? "warn" : "ok";
  return { kind: "numeric", billing, value, days, label, tone };
}

/**
 * Saldo da conta. Meta: como sempre. Google (10/12/2026): só contas pré-pagas (pagamento manual),
 * com os "Fundos disponíveis" da tela de faturamento; dura = saldo ÷ média ponderada (ou diário atual).
 * Conta Google no cartão retorna null e o card fica como antes.
 */
export function getBalanceView(client: any, platform: Platform): BalanceView | null {
  if (platform === "google") {
    const g = client?.google_balance_info;
    if (!g?.is_prepay || g.balance_value === null || g.balance_value === undefined) return null;
    const daily = Number(client.weightedAverage) || Number(client.review?.daily_budget_current) || 0;
    return numericBalance(Number(g.balance_value) || 0, daily, "pre");
  }
  if (!client?.balance_info) return null;
  const info = client.balance_info;
  const billing = info.billing_model === "pre" ? "pre" : info.billing_model === "pos" ? "pos" : null;

  if (info.balance_type === "numeric" && info.balance_value !== null && info.balance_value !== undefined) {
    return numericBalance(Number(info.balance_value) || 0, Number(client.meta_daily_budget) || 0, billing);
  }
  if (info.balance_type === "credit_card") {
    return { kind: "card", billing, value: null, days: null, label: "", tone: "ok" };
  }
  return { kind: "unknown", billing, value: null, days: null, label: "", tone: "ok" };
}

export interface BudgetView {
  budgetAmount: number;
  effectiveBudget: number;
  taxAmount: number;
  spent: number;
  remainingDays: number;
  currentDaily: number;
  weightedAverage: number;
  usesWeighted: boolean;
  comparisonValue: number;
  idealDaily: number;
  difference: number;
  needsAdjustment: boolean;
  warningIgnoredToday: boolean;
  appliesTaxes: boolean;
}

export function getBudgetView(
  client: any,
  platform: Platform,
  opts: { considerTaxes: boolean; budgetCalculationMode: "weighted" | "current" }
): BudgetView {
  const r = computeNeedsAdjustment(client, platform, opts);
  const appliesTaxes = opts.considerTaxes && platform === "meta";
  const budgetAmount = client?.budget_amount || 0;
  const weightedAverage = client?.weightedAverage || 0;
  const usesWeighted = platform === "google" && opts.budgetCalculationMode === "weighted" && weightedAverage > 0;
  return {
    budgetAmount,
    effectiveBudget: appliesTaxes ? budgetAmount * (1 - TAX_RATE) : budgetAmount,
    taxAmount: budgetAmount * TAX_RATE,
    spent: client?.review?.total_spent || 0,
    remainingDays: client?.budgetCalculation?.remainingDays || 0,
    currentDaily: client?.review?.daily_budget_current || 0,
    weightedAverage,
    usesWeighted,
    comparisonValue: r.comparisonValue,
    idealDaily: r.idealDailyBudget,
    difference: r.budgetDifference,
    needsAdjustment: r.needsAdjustment,
    warningIgnoredToday: r.warningIgnoredToday,
    appliesTaxes,
  };
}

export function matchesIssue(
  client: any,
  platform: Platform,
  filter: IssueFilter,
  opts: { considerTaxes: boolean; budgetCalculationMode: "weighted" | "current" }
): boolean {
  switch (filter) {
    case "":
      return true;
    case "without-account":
      return !client?.hasAccount;
    case "adjustments": {
      if (!client?.hasAccount) return false;
      const r = computeNeedsAdjustment(client, platform, opts);
      return r.needsAdjustment && !r.warningIgnoredToday;
    }
    case "low-balance": {
      const b = getBalanceView(client, platform);
      return !!b && b.kind === "numeric" && b.days !== null && b.days <= LOW_BALANCE_DAYS;
    }
    case "campaigns":
      return ["none_running", "no_campaigns", "partial_running"].includes(client?.veiculationStatus?.status);
    default:
      return true;
  }
}

export function daysLeftInMonth(): number {
  const now = new Date();
  const last = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  return last - now.getDate() + 1;
}
