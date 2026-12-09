import { useMemo } from "react";
import { AlertTriangle, ExternalLink } from "lucide-react";
import { formatCurrency } from "@/utils/formatters";

interface CampaignDetail {
  name: string;
  cost?: number;
  impressions?: number;
}

interface Props {
  title: string;
  campaigns: CampaignDetail[];
  managerUrl?: string;
}

// Problema = ativa mas sem entrega hoje (0 custo e 0 impressões), mesma regra da página atual
const isProblem = (c: CampaignDetail) => !c.cost && !c.impressions;

/** Popup das campanhas: tabela simples, campanhas sem entrega no topo. */
export function CampaignsPopoverV2({ title, campaigns, managerUrl }: Props) {
  const sorted = useMemo(
    () =>
      [...(campaigns || [])].sort((a, b) => {
        const pa = isProblem(a) ? 1 : 0;
        const pb = isProblem(b) ? 1 : 0;
        if (pa !== pb) return pb - pa;
        return (b.cost || 0) - (a.cost || 0);
      }),
    [campaigns]
  );
  const problems = sorted.filter(isProblem).length;
  const totalCost = sorted.reduce((s, c) => s + (c.cost || 0), 0);
  const totalImpr = sorted.reduce((s, c) => s + (c.impressions || 0), 0);

  return (
    <div className="bg-white rounded-md overflow-hidden text-[#2a1f2b]">
      <div className="px-4 py-3 border-b border-gray-100 flex items-center justify-between gap-3">
        <p className="font-semibold text-sm">Campanhas ativas · {title}</p>
        {problems > 0 && (
          <span className="whitespace-nowrap rounded-md bg-red-100 px-2 py-0.5 text-[11.5px] font-bold text-red-700">
            {problems} sem entrega hoje
          </span>
        )}
      </div>

      {sorted.length === 0 ? (
        <p className="px-4 py-6 text-center text-sm text-gray-500">Nenhuma campanha ativa encontrada.</p>
      ) : (
        <div className="max-h-80 overflow-y-auto">
          <table className="w-full text-[12.5px]">
            <thead className="sticky top-0 bg-[#faf8fb]">
              <tr className="text-[10.5px] text-gray-500">
                <th className="text-left font-bold px-4 py-2">Campanha</th>
                <th className="text-right font-bold px-3 py-2">Gasto hoje</th>
                <th className="text-right font-bold px-4 py-2">Impressões</th>
              </tr>
            </thead>
            <tbody>
              {sorted.map((c, i) => {
                const bad = isProblem(c);
                return (
                  <tr key={i} className={`border-t border-gray-50 ${bad ? "bg-red-50 text-red-700" : ""}`}>
                    <td className="px-4 py-2">
                      <span className="flex items-start gap-1.5">
                        {bad && <AlertTriangle className="h-3.5 w-3.5 mt-0.5 flex-shrink-0" />}
                        <span className="line-clamp-2">{c.name}</span>
                      </span>
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums whitespace-nowrap">{formatCurrency(c.cost || 0)}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{(c.impressions || 0).toLocaleString("pt-BR")}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <div className="flex items-center justify-between gap-3 px-4 py-2.5 border-t border-gray-100 bg-[#faf8fb] text-[12.5px]">
        <span>
          Total hoje <b>{formatCurrency(totalCost)}</b> · {totalImpr.toLocaleString("pt-BR")} impressões
        </span>
        {managerUrl && (
          <a href={managerUrl} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 font-semibold text-[#ea580c] hover:underline whitespace-nowrap">
            Abrir no Gerenciador <ExternalLink className="h-3 w-3" />
          </a>
        )}
      </div>
    </div>
  );
}
