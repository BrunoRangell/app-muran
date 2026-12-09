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

  // Veredito
  let verdict: JSX.Element;
  if (ignored) {
    verdict = (
      <div className="flex items-center gap-1.5 rounded-lg bg-gray-100 px-3 py-2 text-sm font-semibold text-gray-500">
        <EyeOff className="h-4 w-4" /> Ajuste ocultado hoje
      </div>
    );
  } else if (view.needsAdjustment) {
    const up = view.difference > 0;
    verdict = (
      <div className={`flex items-center justify-between rounded-lg px-3 py-2 ${up ? "bg-orange-50 text-orange-700" : "bg-red-50 text-red-700"}`}>
        <span className="flex items-center gap-1.5 text-[15px] font-extrabold">
          {up ? <ArrowUp className="h-4 w-4" /> : <ArrowDown className="h-4 w-4" />}
          {up ? "Aumentar" : "Reduzir"}
        </span>
        <span className="text-xs font-semibold tabular-nums">
          {up ? "+" : "−"}
          {formatCurrency(Math.abs(view.difference))}/dia
        </span>
      </div>
    );
  } else {
    verdict = (
      <div className="flex items-center gap-1.5 rounded-lg bg-emerald-50 px-3 py-2 text-[15px] font-extrabold text-emerald-700">
        <Check className="h-4 w-4" /> Orçamento OK
      </div>
    );
  }

  // Linha de campanhas
  let campLine: JSX.Element | null = null;
  if (veic && veic.status !== "no_data") {
    const active = veic.activeCampaigns || 0;
    const unserved = veic.campaignsWithoutDelivery || 0;
    let text = "";
    let cls = "bg-[#f6f3f7] text-[#4b3b4b]";
    let dot = true;
    if (veic.status === "no_campaigns") {
      text = "Nenhuma campanha ativa";
      cls = "bg-amber-50 text-amber-700 font-bold";
      dot = false;
    } else if (veic.status === "none_running") {
      text = `${unserved} de ${active} campanha${active > 1 ? "s" : ""} sem entrega hoje`;
      cls = "bg-red-50 text-red-700 font-bold";
      dot = false;
    } else if (veic.status === "partial_running") {
      text = `${active} campanhas rodando · ${unserved} sem entrega`;
      cls = "bg-amber-50 text-amber-700 font-bold";
      dot = false;
    } else {
      text = `${active} campanha${active > 1 ? "s" : ""} rodando`;
    }
    campLine = (
      <Popover>
        <PopoverTrigger asChild>
          <button className={`mt-2 flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-[12.5px] hover:brightness-95 ${cls}`}>
            <span className="flex items-center gap-1.5">
              {dot ? <span className="h-[7px] w-[7px] rounded-full bg-emerald-500" /> : <AlertTriangle className="h-3.5 w-3.5 flex-shrink-0" />}
              {text}
            </span>
            <ChevronRight className="h-3.5 w-3.5 flex-shrink-0" />
          </button>
        </PopoverTrigger>
        <PopoverContent className="w-[470px] max-w-[95vw] p-0" align="start">
          <CampaignsPopoverV2 title={title} campaigns={veic.campaignsDetailed || []} managerUrl={metaUrl} />
        </PopoverContent>
      </Popover>
    );
  }

  const dailyPopover = (
    <PopoverContent className="w-[430px] max-w-[95vw] p-0" align="start">
      <DailyPopoverV2 title={title} platform={platform} view={view} items={client.review?.campaign_budgets || []} />
    </PopoverContent>
  );

  return (
    <>
      <div className="flex h-full flex-col rounded-xl border border-[#eee6ee] bg-white p-3">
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
            {client.isUsingCustomBudget && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <BadgeDollarSign className="h-4 w-4 text-[#ff6e00]" />
                </TooltipTrigger>
                <TooltipContent>
                  <p className="font-medium">Orçamento personalizado</p>
                  {client.customBudget && (
                    <p className="text-xs">
                      {formatDateBr(client.customBudget.start_date)} a {formatDateBr(client.customBudget.end_date)}
                    </p>
                  )}
                </TooltipContent>
              </Tooltip>
            )}
            {view.needsAdjustment && !ignored && (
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

        <div className="mt-2">{verdict}</div>

        {/* Diário atual × ideal (ambos abrem o mesmo popup) */}
        <div className="mt-2.5 grid grid-cols-2 gap-3">
          {[
            { label: view.usesWeighted ? "Média ponderada" : "Diário atual", value: view.usesWeighted ? view.weightedAverage : view.currentDaily },
            { label: "Diário ideal", value: view.idealDaily },
          ].map((n) => (
            <Popover key={n.label}>
              <PopoverTrigger asChild>
                <button className="group text-left">
                  <span className="flex items-center gap-1 text-[11.5px] text-gray-500 border-b border-dashed border-gray-300 w-fit group-hover:text-gray-800">
                    {n.label} <Info className="h-3 w-3" />
                  </span>
                  <b className="block text-base text-[#2a1f2b] tabular-nums">{formatCurrency(n.value)}</b>
                </button>
              </PopoverTrigger>
              {dailyPopover}
            </Popover>
          ))}
        </div>

        {/* Saldo (Meta) */}
        {balance && (
          <div className={`mt-2.5 flex items-center justify-between gap-2 rounded-lg px-3 py-2 ${balance.tone === "bad" && balance.kind === "numeric" ? "bg-red-50" : "bg-[#f6f3f7]"}`}>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 whitespace-nowrap text-[11px] text-gray-500">
                Saldo da conta
                {balance.billing && <span>· {balance.billing === "pre" ? "pré-paga" : "pós-paga"}</span>}
                {accountId && (
                  <a
                    href={`https://business.facebook.com/billing_hub/accounts/details?asset_id=${accountId}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline hover:text-gray-800"
                  >
                    ver
                  </a>
                )}
              </div>
              {balance.kind === "numeric" ? (
                <div className={`text-[17px] font-extrabold tabular-nums ${balance.tone === "bad" ? "text-red-700" : "text-[#2a1f2b]"}`}>
                  {formatCurrency(balance.value || 0)}
                </div>
              ) : balance.kind === "card" ? (
                <div className="text-[13px] font-bold text-[#4b3b4b]">💳 Cartão de crédito</div>
              ) : (
                <div className="text-[13px] text-gray-500">Saldo não encontrado</div>
              )}
            </div>
            {balance.kind === "numeric" && (
              <span className={`whitespace-nowrap rounded-lg px-2 py-1 text-[12.5px] font-extrabold ${toneClass[balance.tone]}`}>
                {balance.label}
              </span>
            )}
          </div>
        )}

        {/* Gasto */}
        <div className="mt-2 text-xs text-gray-500">
          Gasto até ontem <b className="text-[#2a1f2b]">{formatCurrency(view.spent)}</b> de {formatCurrency(view.effectiveBudget)}
          {view.appliesTaxes && (
            <div className="text-[11px] text-gray-400">
              orçamento {formatCurrency(view.budgetAmount)} − {formatCurrency(view.taxAmount)} tributos
            </div>
          )}
        </div>

        {campLine}

        <div className="mt-auto pt-2.5">
        <button
          onClick={handleRefresh}
          disabled={isProcessing}
          className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#321e32] py-2 text-[13px] font-semibold text-white hover:bg-[#321e32]/90 disabled:opacity-70"
        >
          {isProcessing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
          {isProcessing ? "Atualizando..." : "Atualizar"}
        </button>
        </div>
      </div>

      <IgnoreWarningDialog open={ignoreOpen} onOpenChange={setIgnoreOpen} onConfirm={handleIgnore} clientName={client.company_name} />
    </>
  );
}
