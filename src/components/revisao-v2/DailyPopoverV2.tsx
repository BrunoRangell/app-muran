import { useMemo } from "react";
import { formatCurrency } from "@/utils/formatters";
import type { BudgetView, Platform } from "./reviewV2Utils";

interface BudgetItem {
  name: string;
  budget: number;
  source?: "campaign" | "adset";
  campaign_name?: string;
}

interface Props {
  title: string;
  platform: Platform;
  view: BudgetView;
  items: BudgetItem[];
}

/** Popup "Diário atual × ideal": a diferença, de onde vem o diário atual e como o ideal é calculado. */
export function DailyPopoverV2({ title, platform, view, items }: Props) {
  // Agrupa conjuntos (adsets) dentro da campanha deles
  const groups = useMemo(() => {
    const map = new Map<string, { name: string; budget: number; isCampaign: boolean; children: BudgetItem[] }>();
    for (const it of items || []) {
      if (it.source === "adset" && it.campaign_name) {
        const key = `c:${it.campaign_name}`;
        if (!map.has(key)) map.set(key, { name: it.campaign_name, budget: 0, isCampaign: false, children: [] });
        const g = map.get(key)!;
        g.children.push(it);
        g.budget += it.budget || 0;
      } else {
        map.set(`i:${it.name}:${map.size}`, { name: it.name, budget: it.budget || 0, isCampaign: true, children: [] });
      }
    }
    return [...map.values()]
      .map((g) => ({ ...g, children: [...g.children].sort((a, b) => (b.budget || 0) - (a.budget || 0)) }))
      .sort((a, b) => b.budget - a.budget);
  }, [items]);

  const sum = groups.reduce((acc, g) => acc + g.budget, 0);
  const diff = view.difference; // ideal − comparação (positivo = aumentar)
  const ok = Math.abs(diff) < 5;
  const firstLabel = view.usesWeighted ? "Média ponderada" : "Diário atual";

  return (
    <div className="bg-white rounded-md overflow-hidden text-[#2a1f2b] flex flex-col min-h-0 max-h-[inherit]">
      <div className="px-4 py-3 border-b border-gray-100">
        <p className="font-semibold text-sm">{firstLabel} × ideal · {title}</p>
      </div>

      <div className="grid grid-cols-3 border-b border-gray-100">
        <div className="px-3.5 py-2.5 text-[11px] text-gray-500">
          {firstLabel}
          <b className="block text-base text-[#2a1f2b] tabular-nums">
            {formatCurrency(view.usesWeighted ? view.weightedAverage : view.currentDaily)}
          </b>
          {view.usesWeighted ? "gasto médio dos últimos 5 dias" : "soma dos orçamentos ativos"}
        </div>
        <div className="px-3.5 py-2.5 text-[11px] text-gray-500 border-l border-gray-100">
          Diário ideal
          <b className="block text-base text-[#2a1f2b] tabular-nums">{formatCurrency(view.idealDaily)}</b>
          para fechar o período
        </div>
        <div className="px-3.5 py-2.5 text-[11px] text-gray-500 border-l border-gray-100">
          Diferença
          <b className={`block text-base tabular-nums ${ok ? "text-emerald-700" : "text-red-700"}`}>
            {diff >= 0 ? "+" : "−"}
            {formatCurrency(Math.abs(diff))}
          </b>
          {ok ? "abaixo de R$ 5 → OK" : `R$ 5 ou mais → ${diff > 0 ? "aumentar" : "reduzir"}`}
        </div>
      </div>

      <div className="flex-1 min-h-[120px] overflow-y-auto">
        <p className="px-4 pt-3 pb-1 text-[11px] font-bold tracking-wide text-gray-500 uppercase">
          {view.usesWeighted ? `Orçamentos ativos hoje · soma ${formatCurrency(sum)}` : "De onde vem o diário atual"}
        </p>
        {groups.length === 0 ? (
          <p className="px-4 py-2 text-xs text-gray-500">Detalhamento indisponível. Clique em Atualizar para buscar.</p>
        ) : (
          groups.map((g, i) => (
            <div key={i}>
              <div className="flex justify-between gap-3 px-4 py-1.5 text-[12.5px]">
                <span className="min-w-0 truncate">
                  {g.name}
                  {platform === "meta" && (
                    <span className="ml-1.5 text-[10px] text-gray-500 border border-gray-200 rounded px-1">
                      {g.isCampaign ? "campanha" : "conjuntos"}
                    </span>
                  )}
                </span>
                <b className="tabular-nums whitespace-nowrap">{formatCurrency(g.budget)}</b>
              </div>
              {g.children.map((c, j) => (
                <div key={j} className="flex justify-between gap-3 pl-8 pr-4 py-1 text-[12px] text-gray-600">
                  <span className="min-w-0 truncate">↳ {c.name}</span>
                  <span className="tabular-nums whitespace-nowrap">{formatCurrency(c.budget || 0)}</span>
                </div>
              ))}
            </div>
          ))
        )}
      </div>

      <p className="px-4 pt-3 pb-1 text-[11px] font-bold tracking-wide text-gray-500 uppercase">Como o ideal é calculado</p>
      <div className="mx-4 mb-3.5 rounded-lg bg-[#f6f3f7] px-3 py-2.5 text-xs text-gray-700">
        (orçamento <b>{formatCurrency(view.effectiveBudget)}</b> − gasto <b>{formatCurrency(view.spent)}</b>) ÷{" "}
        <b>{Math.max(view.remainingDays, 1)} {Math.max(view.remainingDays, 1) === 1 ? "dia" : "dias"}</b> ={" "}
        <b>{formatCurrency(view.idealDaily)}/dia</b>
        {view.appliesTaxes && (
          <span className="block mt-1 text-gray-500">
            Orçamento já sem tributos: {formatCurrency(view.budgetAmount)} − {formatCurrency(view.taxAmount)}.
          </span>
        )}
        {platform === "google" && view.usesWeighted && (
          <span className="block mt-1 text-gray-500">
            No Google a comparação usa a média ponderada, porque o Google gasta acima ou abaixo do orçamento no dia.
          </span>
        )}
      </div>
    </div>
  );
}
