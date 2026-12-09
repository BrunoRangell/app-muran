// Revisão Diária v2 — página nova em teste, ao lado da atual (/revisao-diaria-avancada).
// Lê os mesmos dados da página atual; não altera nada dela.
import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { formatDistanceToNow } from "date-fns";
import { ptBR } from "date-fns/locale";
import { Search, Settings2, X } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Switch } from "@/components/ui/switch";
import { useAllPlatformsData, type ClientGroup } from "@/components/improved-reviews/hooks/useAllPlatformsData";
import { usePlatformBatchReviews } from "@/components/improved-reviews/hooks/useBatchOperations";
import { RecentlyReviewedProvider } from "@/components/improved-reviews/context/RecentlyReviewedContext";
import { ImprovedLoadingState } from "@/components/improved-reviews/common/ImprovedLoadingState";
import { ReviewCardV2 } from "@/components/revisao-v2/ReviewCardV2";

// Abas Orçamentos e Personalizados: os mesmos componentes da página atual, sem alteração
const BudgetManagerTab = lazy(() =>
  import("@/components/improved-reviews/tabs/BudgetManagerTab").then((m) => ({ default: m.BudgetManagerTab }))
);
const CustomBudgetTab = lazy(() =>
  import("@/components/improved-reviews/tabs/CustomBudgetTab").then((m) => ({ default: m.CustomBudgetTab }))
);

type Tab = "revisao" | "orcamentos" | "personalizados";
const TABS: { id: Tab; label: string }[] = [
  { id: "revisao", label: "Revisão" },
  { id: "orcamentos", label: "Orçamentos" },
  { id: "personalizados", label: "Personalizados" },
];
const tabFromHash = (): Tab => {
  const h = window.location.hash.replace("#", "");
  // aceita também os endereços da página antiga (#budgets, #custom-budgets)
  if (h === "orcamentos" || h === "budgets") return "orcamentos";
  if (h === "personalizados" || h === "custom-budgets") return "personalizados";
  return "revisao";
};
import {
  daysLeftInMonth,
  getBalanceView,
  getBudgetView,
  matchesIssue,
  LOW_BALANCE_DAYS,
  type IssueFilter,
} from "@/components/revisao-v2/reviewV2Utils";

type PlatformFilter = "all" | "meta" | "google";

const FILTERS: { id: Exclude<IssueFilter, "">; label: string; dot: string }[] = [
  { id: "adjustments", label: "Ajustar orçamento", dot: "bg-orange-600" },
  { id: "low-balance", label: `Saldo acabando (≤ ${LOW_BALANCE_DAYS} dias)`, dot: "bg-red-600" },
  { id: "campaigns", label: "Campanhas com problema", dot: "bg-red-600" },
  { id: "without-account", label: "Sem conta cadastrada", dot: "bg-gray-400" },
];

const norm = (s: string) => (s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export default function DailyReviewV2() {
  const {
    allGroups,
    isLoading,
    considerTaxes,
    setConsiderTaxes,
    budgetCalculationMode,
    setBudgetCalculationMode,
  } = useAllPlatformsData();
  const { lastMetaReviewTime, lastGoogleReviewTime } = usePlatformBatchReviews();

  const [tab, setTab] = useState<Tab>(tabFromHash);
  useEffect(() => {
    const onHash = () => setTab(tabFromHash());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  const goTab = (t: Tab) => {
    setTab(t);
    window.history.replaceState(null, "", t === "revisao" ? window.location.pathname : `#${t}`);
  };

  const [query, setQuery] = useState("");
  const [issue, setIssue] = useState<IssueFilter>("");
  const [platform, setPlatform] = useState<PlatformFilter>("all");

  // Link vindo de outra tela (?clienteId=...): já abre buscando esse cliente
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("clienteId");
    if (!id || !allGroups?.length) return;
    const g = allGroups.find((x) => x.clientId === id);
    if (g) setQuery(g.clientName);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allGroups?.length]);

  const opts = { considerTaxes, budgetCalculationMode };

  // Contagem por filtro (contas), respeitando a plataforma escolhida
  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const f of FILTERS) c[f.id] = 0;
    for (const g of allGroups || []) {
      for (const acc of g.accounts) {
        if (platform !== "all" && acc.platform !== platform) continue;
        for (const f of FILTERS) if (matchesIssue(acc.clientData, acc.platform, f.id, opts)) c[f.id]++;
      }
    }
    return c;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allGroups, platform, considerTaxes, budgetCalculationMode]);

  const groups = useMemo(() => {
    const q = norm(query.trim());
    let result: ClientGroup[] = (allGroups || [])
      .map((g) => ({
        ...g,
        accounts: g.accounts.filter((acc) => {
          if (platform !== "all" && acc.platform !== platform) return false;
          if (!matchesIssue(acc.clientData, acc.platform, issue, opts)) return false;
          if (q) {
            const d = acc.clientData;
            const hay = norm(`${g.clientName} ${d.meta_account_name || ""} ${d.google_account_name || ""}`);
            if (!hay.includes(q)) return false;
          }
          return true;
        }),
      }))
      .filter((g) => g.accounts.length > 0);

    if (issue === "low-balance") {
      const minDays = (g: ClientGroup) =>
        Math.min(...g.accounts.map((a) => getBalanceView(a.clientData, a.platform)?.days ?? Infinity));
      result = [...result].sort((a, b) => minDays(a) - minDays(b));
    } else if (issue === "adjustments") {
      const urgency = (g: ClientGroup) =>
        Math.max(
          ...g.accounts.map((a) => {
            const v = getBudgetView(a.clientData, a.platform, opts);
            return v.comparisonValue > 0 ? Math.abs(v.difference) / v.comparisonValue : Math.abs(v.difference);
          })
        );
      result = [...result].sort((a, b) => urgency(b) - urgency(a));
    }
    return result;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allGroups, query, issue, platform, considerTaxes, budgetCalculationMode]);

  const ago = (t: string | null) => (t ? formatDistanceToNow(new Date(t), { addSuffix: false, locale: ptBR }) : null);
  const metaAgo = ago(lastMetaReviewTime as any);
  const googleAgo = ago(lastGoogleReviewTime as any);
  const daysLeft = daysLeftInMonth();

  return (
    <RecentlyReviewedProvider>
      <div className="container mx-auto p-4 space-y-4 text-[#2a1f2b]">

        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl md:text-3xl font-bold text-[#321e32]">
              Revisão Diária
              <Link
                to="/revisao-diaria-antiga#all-platforms"
                className="ml-3 align-middle text-xs font-normal text-gray-400 underline hover:text-gray-700"
              >
                versão antiga
              </Link>
            </h1>
            <p className="text-sm text-gray-500">
              Meta atualizado {metaAgo ? `há ${metaAgo}` : "—"} · Google {googleAgo ? `há ${googleAgo}` : "—"} ·{" "}
              <b>{daysLeft} {daysLeft === 1 ? "dia" : "dias"}</b> restantes no mês
            </p>
          </div>
          <div className="flex gap-1 text-sm font-semibold">
            {TABS.map((t) => (
              <button
                key={t.id}
                onClick={() => goTab(t.id)}
                className={`rounded-lg px-3 py-1.5 ${tab === t.id ? "bg-[#ff6e00] text-white" : "text-gray-700 hover:bg-gray-100"}`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        {tab === "orcamentos" && (
          <Suspense fallback={<ImprovedLoadingState />}>
            <BudgetManagerTab />
          </Suspense>
        )}
        {tab === "personalizados" && (
          <Suspense fallback={<ImprovedLoadingState />}>
            <CustomBudgetTab />
          </Suspense>
        )}

        {tab === "revisao" && (<>
        <div className="relative">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-gray-400" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar cliente ou conta…"
            className="h-12 w-full rounded-xl border-2 border-[#ff6e00]/70 bg-white pl-12 pr-10 text-base outline-none focus:border-[#ff6e00]"
          />
          {query && (
            <button onClick={() => setQuery("")} className="absolute right-3 top-1/2 -translate-y-1/2 rounded p-1 text-gray-400 hover:text-gray-700">
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[13px]">
          <span className="text-gray-500">Filtrar:</span>
          {FILTERS.map((f) => {
            const on = issue === f.id;
            return (
              <button
                key={f.id}
                onClick={() => setIssue(on ? "" : f.id)}
                className={`flex items-center gap-1.5 rounded-full border px-3 py-1 transition-colors ${
                  on ? "border-[#321e32] bg-[#321e32] text-white" : "border-gray-200 bg-white hover:border-gray-400"
                }`}
              >
                <span className={`h-2 w-2 rounded-full ${f.dot}`} />
                {f.label} <b className="tabular-nums">{counts[f.id] ?? 0}</b>
              </button>
            );
          })}
          <div className="ml-auto flex items-center gap-3 text-gray-600">
            <div className="flex rounded-lg bg-gray-100 p-0.5">
              {(["all", "meta", "google"] as PlatformFilter[]).map((p) => (
                <button
                  key={p}
                  onClick={() => setPlatform(p)}
                  className={`rounded-md px-2.5 py-1 ${platform === p ? "bg-white font-semibold text-[#2a1f2b] shadow-sm" : ""}`}
                >
                  {p === "all" ? "Todas" : p === "meta" ? "Meta" : "Google"}
                </button>
              ))}
            </div>
            <Popover>
              <PopoverTrigger asChild>
                <button className="flex items-center gap-1 hover:text-gray-900">
                  <Settings2 className="h-4 w-4" />
                  <span className={considerTaxes ? "" : "font-semibold text-red-700"}>
                    {considerTaxes ? "Com tributos" : "Sem desconto de tributos"}
                  </span>
                </button>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-80 space-y-4 text-sm">
                <div className="flex items-start justify-between gap-3">
                  <span>
                    <b className="block">Descontar tributos (Meta)</b>
                    <span className="text-xs text-gray-500">Tira 12,15% do orçamento mensal das contas Meta.</span>
                  </span>
                  <Switch checked={considerTaxes} onCheckedChange={setConsiderTaxes} />
                </div>
                <div>
                  <b className="block">Comparação no Google</b>
                  <span className="text-xs text-gray-500">O que comparar com o diário ideal.</span>
                  <div className="mt-2 flex rounded-lg bg-gray-100 p-0.5">
                    {(
                      [
                        ["weighted", "Média ponderada"],
                        ["current", "Diário atual"],
                      ] as const
                    ).map(([v, l]) => (
                      <button
                        key={v}
                        onClick={() => setBudgetCalculationMode(v)}
                        className={`flex-1 rounded-md px-2 py-1 ${budgetCalculationMode === v ? "bg-white font-semibold shadow-sm" : ""}`}
                      >
                        {l}
                      </button>
                    ))}
                  </div>
                </div>
              </PopoverContent>
            </Popover>
          </div>
        </div>

        {isLoading ? (
          <ImprovedLoadingState />
        ) : groups.length === 0 ? (
          <div className="rounded-xl border border-dashed border-gray-300 py-16 text-center text-gray-500">
            Nenhum cliente encontrado{query || issue ? " com essa busca ou filtro" : ""}.
          </div>
        ) : (
          <div className="flex flex-wrap gap-4">
            {groups.map((g) => {
              const n = g.accounts.length;
              const size = n === 1 ? "min-w-[280px] max-w-[380px] flex-1" : n === 2 ? "min-w-[540px] max-w-[760px] flex-1" : "w-full";
              return (
                <div key={g.clientId} className={`${size} rounded-xl bg-white p-3 shadow-sm ring-1 ring-black/5`}>
                  <h3 className="mb-2.5 px-0.5 text-base font-bold">{g.clientName}</h3>
                  <div
                    className="grid gap-3 max-sm:!grid-cols-1"
                    style={{ gridTemplateColumns: `repeat(${n}, minmax(250px, 1fr))` }}
                  >
                    {g.accounts.map((acc, i) => (
                      <ReviewCardV2
                        key={`${acc.platform}-${acc.clientData?.meta_account_id || acc.clientData?.google_account_id || i}`}
                        client={acc.clientData}
                        platform={acc.platform}
                        considerTaxes={considerTaxes}
                        budgetCalculationMode={budgetCalculationMode}
                      />
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
        </>)}
      </div>
    </RecentlyReviewedProvider>
  );
}
