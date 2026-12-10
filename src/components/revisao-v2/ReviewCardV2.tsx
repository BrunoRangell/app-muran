import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ArrowDown, ArrowUp, BadgeDollarSign, Check, ChevronRight, EyeOff, ExternalLink, Info, Loader2, RefreshCw } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { formatCurrency } from "@/utils/formatters";
import { formatDateBr } from "@/utils/dateFormatter";
import { IgnoreWarningDialog } from "@/components/daily-reviews/dashboard/components/IgnoreWarningDialog";
import { useBatchOperations } from "@/components/improved-reviews/hooks/useBatchOperations";
import { useCampaignVeiculationStatus } from "@/components/improved-reviews/hooks/useCampaignVeiculationStatus";
import { useRecentlyReviewed } from "@/components/improved-reviews/context/RecentlyReviewedContext";
// Contas sem cadastro continuam usando o cartão atual (fluxo de cadastro já testado)
import { CircularBudgetCard } from "@/components/improved-reviews/clients/CircularBudgetCard";
import { DailyPopoverV2 } from "./DailyPopoverV2";
import { CampaignsPopoverV2 } from "./CampaignsPopoverV2";
import { getBalanceView, getBudgetView, type Platform } from "./reviewV2Utils";

interface Props {
  client: any;
  platform: Platform;
  considerTaxes: boolean;
  budgetCalculationMode: "weighted" | "current";
}

const toneClass = {
  ok: "bg-emerald-50 text-emerald-700",
  warn: "bg-amber-100 text-amber-700",
  bad: "bg-red-100 text-red-700",
};

export function ReviewCardV2({ client, platform, considerTaxes, budgetCalculationMode }: Props) {
  if (!client?.hasAccount) {
    return (
      <CircularBudgetCard
        client={client}
        platform={platform}
        considerTaxes={considerTaxes}
        budgetCalculationMode={budgetCalculationMode}
      />
    );
  }
  return <AccountCard client={client} platform={platform} considerTaxes={considerTaxes} budgetCalculationMode={budgetCalculationMode} />;
}

function AccountCard({ client, platform, considerTaxes, budgetCalculationMode }: Props) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { markAsReviewed } = useRecentlyReviewed();
  const [ignoreOpen, setIgnoreOpen] = useState(false);
  const [localIgnored, setLocalIgnored] = useState(false);

  const { reviewClient, processingIds } = useBatchOperations({ platform });
  const isProcessing = processingIds.includes(client.id);

  const view = getBudgetView(client, platform, { considerTaxes, budgetCalculationMode });
  const balance = getBalanceView(client, platform);
  const ignored = localIgnored || view.warningIgnoredToday;

  const accountId = platform === "meta" ? client.meta_account_id : client.google_account_id;
  const accountName = (platform === "meta" ? client.meta_account_name : client.google_account_name) || "Conta principal";
  const metaUrl =
    platform === "meta" && accountId ? `https://adsmanager.facebook.com/adsmanager/manage/campaigns?act=${accountId}` : undefined;

  // Campanhas: Meta busca do banco (mesma consulta do cartão atual); Google já vem calculado
  const metaVeicAccount = platform === "meta" ? client.review?.account_id || client.meta_account_uuid : "";
  const { data: metaVeic } = useCampaignVeiculationStatus(client.id, metaVeicAccount || "", platform);
  const veic = platform === "meta" ? metaVeic : client.veiculationStatus;

  const title = `${client.company_name} ${platform === "meta" ? "Meta" : "Google"}`;

  const handleRefresh = async () => {
    markAsReviewed(client.id);
    await reviewClient(client.id, accountId);
  };

  // Mesma gravação do botão "Ignorar aviso" da página atual
  const handleIgnore = async () => {
    try {
      const today = new Date().toISOString().split("T")[0];
      const { error } = await supabase
        .from("budget_reviews")
        .update({ warning_ignored_today: true, warning_ignored_date: today })
        .eq("client_id", client.id)
        .eq("platform", platform)
        .eq("review_date", today);
      if (error) throw error;
      await queryClient.invalidateQueries({
        queryKey: platform === "meta" ? ["improved-meta-reviews"] : ["google-ads-clients-data"],
      });
      setLocalIgnored(true);
    } catch (error: any) {
      toast({ title: "Erro ao ignorar aviso", description: error?.message || "Tente novamente", variant: "destructive" });
    }
  };

  // ---- situação da conta (cor da borda): problema > ajuste > ok
  const hasBalanceProblem = !!balance && balance.kind === "numeric" && balance.tone === "bad";
  const hasCampaignProblem = !!veic && ["none_running", "partial_running", "no_campaigns"].includes(veic.status);
  const adjusting = view.needsAdjustment && !ignored;
  const borderColor = hasBalanceProblem || hasCampaignProblem ? "border-l-red-500" : adjusting ? "border-l-orange-500" : ignored ? "border-l-gray-300" : "border-l-emerald-500";

  // ---- bloco de orçamento
  const up = view.difference > 0;
  const budTone = ignored ? "bg-gray-50" : adjusting ? (up ? "bg-orange-50" : "bg-red-50") : "bg-emerald-50";
  const verdict = ignored ? (
    <span className="flex items-center gap-1.5 text-[15px] font-extrabold text-gray-500">
      <EyeOff className="h-4 w-4" /> Ajuste ocultado hoje
    </span>
  ) : adjusting ? (
    <span className={`flex items-center gap-1.5 text-[17px] font-extrabold ${up ? "text-orange-700" : "text-red-700"}`}>
      {up ? <ArrowUp className="h-4 w-4" /> : <ArrowDown className="h-4 w-4" />}
      {up ? "Aumentar" : "Reduzir"} {up ? "+" : "−"}
      {formatCurrency(Math.abs(view.difference))}/dia
    </span>
  ) : (
    <span className="flex items-center gap-1.5 text-[17px] font-extrabold text-emerald-700">
      <Check className="h-4 w-4" /> Orçamento OK
    </span>
  );

  // ---- período: orçamento e dias restantes
  const isCustom = !!client.isUsingCustomBudget;
  const customStart = client.customBudget?.start_date || client.review?.custom_budget_start_date;
  const customEnd = client.customBudget?.end_date || client.review?.custom_budget_end_date;
  const days = Math.max(view.remainingDays, 0);
  const endLabel = (() => {
    if (isCustom && customEnd) return formatDateBr(customEnd).slice(0, 5);
    const d = new Date();
    d.setDate(d.getDate() + Math.max(days - 1, 0));
    return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}`;
  })();
  const budgetSub = isCustom
    ? customStart && customEnd
      ? `${formatDateBr(customStart).slice(0, 5)} a ${formatDateBr(customEnd).slice(0, 5)}`
      : "período personalizado"
    : view.appliesTaxes
      ? `${formatCurrency(view.budgetAmount)} − tributos`
      : platform === "google"
        ? "sem tributos"
        : "sem desconto de tributos";
  const spentPct = view.effectiveBudget > 0 ? Math.round((view.spent / view.effectiveBudget) * 100) : 0;

  // ---- campanhas
  const campCount = veic?.activeCampaigns || 0;
  const campUnserved = veic?.campaignsWithoutDelivery || 0;
  const campOk = veic && veic.status === "all_running";
  const campText = !veic || veic.status === "no_data"
    ? null
    : veic.status === "no_campaigns"
      ? "Nenhuma campanha ativa"
      : veic.status === "none_running"
        ? `${campUnserved} de ${campCount} campanha${campCount > 1 ? "s" : ""} sem entrega hoje`
        : veic.status === "partial_running"
          ? `${campCount} campanhas rodando · ${campUnserved} sem entrega`
          : `${campCount} campanha${campCount > 1 ? "s" : ""} rodando`;
  const campTone = veic?.status === "none_running" ? "bg-red-50 text-red-700 font-bold" : "bg-amber-50 text-amber-700 font-bold";
  const campPopover = (
    <PopoverContent className="w-[470px] max-w-[95vw] p-0" align="start">
      <CampaignsPopoverV2 title={title} campaigns={veic?.campaignsDetailed || []} managerUrl={metaUrl} />
    </PopoverContent>
  );

  const dailyPopover = (
    <PopoverContent className="w-[430px] max-w-[95vw] p-0 flex flex-col overflow-hidden max-h-[var(--radix-popover-content-available-height)]" align="start" collisionPadding={12} avoidCollisions>
      <DailyPopoverV2 title={title} platform={platform} view={view} items={client.review?.campaign_budgets || []} />
    </PopoverContent>
  );

  const refreshButton = (
    <button
      onClick={handleRefresh}
      disabled={isProcessing}
      className="flex items-center gap-1 rounded-md px-1.5 py-1 text-[12.5px] font-bold text-[#321e32] hover:bg-gray-100 disabled:opacity-60"
    >
      {isProcessing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
      {isProcessing ? "Atualizando..." : "Atualizar"}
    </button>
  );

  return (
    <>
      <div className={`flex h-full flex-col rounded-xl border border-[#eee6ee] border-l-4 ${borderColor} bg-white p-3`}>
        {/* Cabeçalho */}
        <div className="flex items-center gap-2 text-sm">
          <span
            className={`rounded px-1.5 py-px text-[11px] font-bold ${
              platform === "meta" ? "bg-blue-100 text-blue-800" : "bg-amber-100 text-amber-800"
            }`}
          >
            {platform === "meta" ? "Meta" : "Google"}
          </span>
          <span className="min-w-0 flex-1 truncate text-gray-600">{accountName}</span>
          <TooltipProvider delayDuration={200}>
            {isCustom && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <BadgeDollarSign className="h-4 w-4 text-[#ff6e00]" />
                </TooltipTrigger>
                <TooltipContent>Orçamento personalizado</TooltipContent>
              </Tooltip>
            )}
            {adjusting && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <button onClick={() => setIgnoreOpen(true)} className="rounded p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-700">
                    <EyeOff className="h-3.5 w-3.5" />
                  </button>
                </TooltipTrigger>
                <TooltipContent>Ignorar aviso de ajuste por hoje</TooltipContent>
              </Tooltip>
            )}
            {metaUrl && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <a href={metaUrl} target="_blank" rel="noopener noreferrer" className="rounded p-1 text-gray-400 hover:bg-orange-50 hover:text-[#ff6e00]">
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </TooltipTrigger>
                <TooltipContent>Abrir no Gerenciador de Anúncios</TooltipContent>
              </Tooltip>
            )}
          </TooltipProvider>
        </div>

        {/* 1. Ajuste de orçamento */}
        <div className={`mt-2 rounded-lg px-3 py-2.5 ${budTone}`}>
          {verdict}
          <div className="mt-1.5 flex items-end gap-2">
            {[
              { label: view.usesWeighted ? "Média ponderada" : "Diário atual", value: view.usesWeighted ? view.weightedAverage : view.currentDaily },
              { label: "Diário ideal", value: view.idealDaily },
            ].map((n, i) => (
              <div key={n.label} className="flex items-end gap-2">
                {i === 1 && <span className="pb-0.5 text-base text-gray-400">→</span>}
                <Popover>
                  <PopoverTrigger asChild>
                    <button className="group text-left">
                      <span className="flex w-fit items-center gap-1 whitespace-nowrap border-b border-dashed border-gray-300 text-[11px] text-gray-500 group-hover:text-gray-800">
                        {n.label} <Info className="h-3 w-3" />
                      </span>
                      <b className="block whitespace-nowrap text-base tabular-nums text-[#2a1f2b]">{formatCurrency(n.value)}</b>
                    </button>
                  </PopoverTrigger>
                  {dailyPopover}
                </Popover>
              </div>
            ))}
          </div>
        </div>

        {/* 2. Período: orçamento e dias restantes */}
        <div className="mt-2 grid grid-cols-[1.6fr_1fr] overflow-hidden rounded-lg border border-[#eee6ee]">
          <div className="px-2.5 py-1.5">
            <span className="text-[10.5px] text-gray-500">{isCustom ? "Orçamento personalizado" : "Orçamento do mês"}</span>
            <b className="block text-sm tabular-nums">{formatCurrency(view.effectiveBudget)}</b>
            <span className="block text-[10px] text-gray-400">{budgetSub}</span>
            <span className="block text-[10px] text-gray-500">
              gasto até ontem {formatCurrency(view.spent)} · {spentPct}%
            </span>
          </div>
          <div className={`border-l border-[#eee6ee] px-2.5 py-1.5 ${isCustom ? "bg-orange-50" : "bg-[#faf8fb]"}`}>
            <span className="text-[10.5px] text-gray-500">Restam</span>
            <b className={`block text-lg leading-tight tabular-nums ${isCustom ? "text-orange-700" : "text-[#321e32]"}`}>
              {days} {days === 1 ? "dia" : "dias"}
            </b>
            <span className="block text-[10px] text-gray-400">até {endLabel}</span>
          </div>
        </div>

        {/* 3. Saldo (Meta; Google só pré-paga) */}
        {balance && (
          <div
            className={`mt-2 flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-[12.5px] ${
              balance.kind === "numeric" && balance.tone === "bad" ? "bg-red-50 text-red-700" : "bg-[#f6f3f7] text-[#4b3b4b]"
            }`}
          >
            <span className="min-w-0">
              Saldo{" "}
              {balance.kind === "numeric" ? (
                <b className="text-sm tabular-nums">{formatCurrency(balance.value || 0)}</b>
              ) : balance.kind === "card" ? (
                <>· 💳 cartão de crédito</>
              ) : (
                <>· não encontrado</>
              )}
              {balance.billing && <span className="whitespace-nowrap text-[11px] opacity-75"> · {balance.billing === "pre" ? "pré-paga" : "pós-paga"}</span>}
              {accountId && platform === "meta" && (
                <a
                  href={`https://business.facebook.com/billing_hub/accounts/details?asset_id=${accountId}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="ml-1.5 text-[11px] text-gray-500 underline hover:text-gray-800"
                >
                  ver
                </a>
              )}
            </span>
            {balance.kind === "numeric" && (
              <span className={`whitespace-nowrap rounded-md px-2 py-0.5 text-[12px] font-extrabold ${toneClass[balance.tone]}`}>{balance.label}</span>
            )}
          </div>
        )}

        {/* 4. Campanhas com problema ganham linha própria */}
        {campText && !campOk && (
          <Popover>
            <PopoverTrigger asChild>
              <button className={`mt-2 flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12.5px] hover:brightness-95 ${campTone}`}>
                <span className="flex items-center gap-1.5">
                  <AlertTriangle className="h-3.5 w-3.5 flex-shrink-0" />
                  {campText}
                </span>
                <ChevronRight className="h-3.5 w-3.5 flex-shrink-0" />
              </button>
            </PopoverTrigger>
            {campPopover}
          </Popover>
        )}

        {/* Rodapé: campanhas OK + Atualizar */}
        <div className="mt-auto flex items-center justify-between gap-2 pt-2 text-[12.5px]">
          {campText && campOk ? (
            <Popover>
              <PopoverTrigger asChild>
                <button className="flex items-center gap-1.5 text-[#4b3b4b] hover:underline">
                  <span className="h-[7px] w-[7px] rounded-full bg-emerald-500" />
                  {campText} ›
                </button>
              </PopoverTrigger>
              {campPopover}
            </Popover>
          ) : (
            <span />
          )}
          {refreshButton}
        </div>
      </div>

      <IgnoreWarningDialog open={ignoreOpen} onOpenChange={setIgnoreOpen} onConfirm={handleIgnore} clientName={client.company_name} />
    </>
  );
}
