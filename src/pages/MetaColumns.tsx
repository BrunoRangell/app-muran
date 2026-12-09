// Colunas Meta: abre o Gerenciador de Anúncios já com as colunas de uma predefinição.
// Todos veem todas as predefinições; cada pessoa só edita as suas (regra também no banco).
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Copy, ExternalLink, Eye, MoreHorizontal, Pencil, Plus, Search } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { buildAdsManagerUrl, columnLabel, isKnownColumn, normalizeColumns } from "@/components/meta-columns/catalog";
import { PresetEditor, type EditorValue } from "@/components/meta-columns/PresetEditor";

interface Preset {
  id: string;
  name: string;
  columns: string[];
  created_by: string;
  created_at: string;
}
interface MetaAccount {
  account_id: string;
  account_name: string | null;
  is_primary: boolean | null;
}
interface ClientOpt {
  id: string;
  name: string;
  accounts: MetaAccount[];
}

// A tabela é nova e ainda não está nos tipos gerados do Supabase
const presetsTable = () => (supabase as any).from("meta_column_presets");
const STORAGE_KEY = "muran-colunas-meta:cliente";
const RECENT_KEY = "muran-colunas-meta:recentes";
const readRecent = (): string[] => {
  try {
    return JSON.parse(localStorage.getItem(RECENT_KEY) || "[]");
  } catch {
    return [];
  }
};

export default function MetaColumns() {
  const { toast } = useToast();
  const qc = useQueryClient();

  const { data: userId } = useQuery({
    queryKey: ["auth-user-id"],
    queryFn: async () => (await supabase.auth.getUser()).data.user?.id ?? null,
  });

  const { data: presets = [], isLoading } = useQuery({
    queryKey: ["meta-column-presets"],
    queryFn: async () => {
      const { data, error } = await presetsTable().select("*").order("created_at", { ascending: true });
      if (error) throw error;
      return (data || []) as Preset[];
    },
  });

  const { data: names = {} } = useQuery({
    queryKey: ["team-names-by-user"],
    queryFn: async () => {
      const { data } = await supabase.from("team_members").select("manager_id, name");
      const map: Record<string, string> = {};
      for (const m of data || []) if (m.manager_id) map[m.manager_id] = (m.name || "").split(" ")[0];
      return map;
    },
  });

  const { data: clients = [] } = useQuery({
    queryKey: ["meta-columns-clients"],
    queryFn: async () => {
      const [{ data: cl }, { data: acc }] = await Promise.all([
        supabase.from("clients").select("id, company_name").eq("status", "active").order("company_name"),
        supabase
          .from("client_accounts")
          .select("client_id, account_id, account_name, is_primary")
          .eq("platform", "meta")
          .eq("status", "active"),
      ]);
      const byClient = new Map<string, MetaAccount[]>();
      for (const a of acc || []) {
        if (!a.account_id) continue;
        const list = byClient.get(a.client_id) || [];
        list.push({ account_id: a.account_id, account_name: a.account_name, is_primary: a.is_primary });
        byClient.set(a.client_id, list);
      }
      return (cl || [])
        .filter((c) => byClient.has(c.id))
        .map((c) => ({
          id: c.id,
          name: c.company_name,
          accounts: (byClient.get(c.id) || []).sort((x, y) => Number(!!y.is_primary) - Number(!!x.is_primary)),
        })) as ClientOpt[];
    },
  });

  // Cliente e conta escolhidos (lembra o último cliente neste navegador)
  const [clientId, setClientId] = useState<string | null>(() => {
    try {
      return localStorage.getItem(STORAGE_KEY);
    } catch {
      return null;
    }
  });
  const [accountId, setAccountId] = useState<string | null>(null);
  const [clientOpen, setClientOpen] = useState(false);
  const client = clients.find((c) => c.id === clientId) || null;

  useEffect(() => {
    if (!client) return;
    if (!accountId || !client.accounts.some((a) => a.account_id === accountId)) setAccountId(client.accounts[0]?.account_id || null);
  }, [client, accountId]);

  const [recent, setRecent] = useState<string[]>(readRecent);
  const chooseClient = (id: string) => {
    setClientId(id);
    setAccountId(null);
    setClientOpen(false);
    const next = [id, ...recent.filter((r) => r !== id)].slice(0, 6);
    setRecent(next);
    try {
      localStorage.setItem(STORAGE_KEY, id);
      localStorage.setItem(RECENT_KEY, JSON.stringify(next));
    } catch {
      /* sem problema */
    }
  };
  const recentClients = recent.map((id) => clients.find((c) => c.id === id)).filter(Boolean) as ClientOpt[];
  const account = client?.accounts.find((a) => a.account_id === accountId) || null;

  const [onlyMine, setOnlyMine] = useState(false);
  const shown = useMemo(() => (onlyMine ? presets.filter((p) => p.created_by === userId) : presets), [presets, onlyMine, userId]);

  // Editor
  const [editing, setEditing] = useState<EditorValue | null>(null);
  const save = useMutation({
    mutationFn: async (v: EditorValue) => {
      const columns = normalizeColumns(v.columns);
      if (v.id) {
        const { data, error } = await presetsTable().update({ name: v.name, columns }).eq("id", v.id).select("id");
        if (error) throw error;
        if (!data?.length) throw new Error("Só quem criou pode editar esta predefinição.");
      } else {
        const { error } = await presetsTable().insert({ name: v.name, columns });
        if (error) throw error;
      }
    },
    onSuccess: (_d, v) => {
      qc.invalidateQueries({ queryKey: ["meta-column-presets"] });
      toast({ title: v.id ? "Predefinição salva" : "Predefinição criada" });
      setEditing(null);
    },
    onError: (e: any) => toast({ title: "Não consegui salvar", description: e?.message, variant: "destructive" }),
  });
  const del = useMutation({
    mutationFn: async (id: string) => {
      const { data, error } = await presetsTable().delete().eq("id", id).select("id");
      if (error) throw error;
      if (!data?.length) throw new Error("Só quem criou pode excluir esta predefinição.");
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["meta-column-presets"] });
      toast({ title: "Predefinição excluída" });
      setEditing(null);
    },
    onError: (e: any) => toast({ title: "Não consegui excluir", description: e?.message, variant: "destructive" }),
  });

  const copyLink = async (p: Preset) => {
    if (!accountId) return;
    try {
      await navigator.clipboard.writeText(buildAdsManagerUrl(accountId, p.columns));
      toast({ title: "Link copiado" });
    } catch {
      toast({ title: "Não consegui copiar o link", variant: "destructive" });
    }
  };

  const openPreset = (p: Preset, mine: boolean) =>
    setEditing(
      mine
        ? { id: p.id, name: p.name, columns: p.columns }
        : { id: p.id, name: p.name, columns: p.columns, readOnly: true, ownerName: names[p.created_by] || "outra pessoa" }
    );
  const duplicate = (v: { name: string; columns: string[] }) => setEditing({ name: `Cópia de ${v.name}`.slice(0, 80), columns: v.columns });

  return (
    <div className="container mx-auto space-y-5 p-4 text-[#2a1f2b]">
      <div>
        <h1 className="text-2xl font-bold text-[#321e32] md:text-3xl">Colunas Meta</h1>
        <p className="text-sm text-gray-500">Escolha o cliente e abra o Gerenciador já com as colunas certas.</p>
      </div>

      {/* Cliente, recentes e conta */}
      <div className="space-y-3 rounded-2xl border border-[#eee6ee] bg-white p-4 md:p-5">
        <Popover open={clientOpen} onOpenChange={setClientOpen}>
          <PopoverTrigger asChild>
            <button className="flex w-full items-center gap-3 rounded-xl border-2 border-[#ff6e00]/80 px-4 py-3 text-left">
              <Search className="h-5 w-5 text-gray-400" />
              {client ? <b className="text-[17px]">{client.name}</b> : <span className="text-base text-gray-400">Buscar cliente…</span>}
              {client && <span className="ml-auto text-sm text-gray-400">trocar cliente ▾</span>}
            </button>
          </PopoverTrigger>
          <PopoverContent className="w-[var(--radix-popover-trigger-width)] p-0" align="start">
            <Command>
              <CommandInput placeholder="Digite o nome do cliente…" />
              <CommandList className="max-h-80">
                <CommandEmpty>Nenhum cliente com conta Meta.</CommandEmpty>
                <CommandGroup>
                  {clients.map((c) => (
                    <CommandItem key={c.id} value={c.name} onSelect={() => chooseClient(c.id)}>
                      <Check className={`mr-2 h-4 w-4 ${c.id === clientId ? "opacity-100" : "opacity-0"}`} />
                      {c.name}
                      {c.accounts.length > 1 && <span className="ml-auto text-xs text-gray-400">{c.accounts.length} contas</span>}
                    </CommandItem>
                  ))}
                </CommandGroup>
              </CommandList>
            </Command>
          </PopoverContent>
        </Popover>

        {recentClients.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 text-[13px]">
            <span className="mr-1 text-gray-500">Recentes:</span>
            {recentClients.map((c) => (
              <button
                key={c.id}
                onClick={() => chooseClient(c.id)}
                className={`rounded-full border px-3 py-1 ${c.id === clientId ? "border-[#321e32] bg-[#321e32] text-white" : "border-gray-200 bg-white hover:border-gray-400"}`}
              >
                {c.name}
              </button>
            ))}
          </div>
        )}

        {client && client.accounts.length > 1 && (
          <div className="flex flex-wrap items-center gap-1.5 text-[13px]">
            <span className="mr-1 text-gray-500">Conta:</span>
            {client.accounts.map((a) => (
              <button
                key={a.account_id}
                onClick={() => setAccountId(a.account_id)}
                className={`rounded-lg px-3 py-1.5 ${
                  a.account_id === accountId ? "border-2 border-[#321e32] font-bold text-[#321e32]" : "border border-gray-200 text-gray-700 hover:border-gray-400"
                }`}
              >
                {a.account_id === accountId && "● "}
                {a.account_name || a.account_id}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Predefinições */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-[15px] font-bold">
          {account ? `Abrir ${account.account_name || client?.name} com…` : "Escolha um cliente para abrir o Gerenciador"}
        </h2>
        <div className="flex rounded-lg bg-gray-100 p-0.5 text-[13px]">
          {[
            [false, "Todas"],
            [true, "Só as minhas"],
          ].map(([v, l]) => (
            <button key={String(v)} onClick={() => setOnlyMine(v as boolean)} className={`rounded-md px-3 py-1 ${onlyMine === v ? "bg-white font-semibold shadow-sm" : ""}`}>
              {l as string}
            </button>
          ))}
        </div>
      </div>

      {isLoading ? (
        <p className="text-sm text-gray-500">Carregando…</p>
      ) : (
        <div className="space-y-3">
          {shown.map((p) => {
            const mine = p.created_by === userId;
            const all = normalizeColumns(p.columns);
            const url = accountId ? buildAdsManagerUrl(accountId, p.columns) : null;
            return (
              <div key={p.id} className="rounded-2xl border border-[#eee6ee] bg-white p-4">
                {/* Linha de cima: nome e ações */}
                <div className="flex flex-wrap items-center gap-3">
                  <div className="min-w-0 flex-1">
                    <b className="block truncate text-base">{p.name}</b>
                    <span className="text-xs text-gray-500">
                      {mine ? <b className="text-[#c2410c]">Sua</b> : `de ${names[p.created_by] || "alguém da equipe"}`} · {all.length - 1} colunas
                    </span>
                  </div>
                  {url ? (
                    <a
                      href={url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-1.5 rounded-xl bg-[#321e32] px-6 py-2.5 text-sm font-extrabold text-white hover:bg-[#321e32]/90"
                    >
                      Abrir <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  ) : (
                    <span className="rounded-xl bg-gray-100 px-5 py-2.5 text-sm font-semibold text-gray-400">Escolha um cliente</span>
                  )}
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <button className="rounded-md p-2 text-gray-400 hover:bg-gray-100 hover:text-gray-700" aria-label="Mais opções">
                        <MoreHorizontal className="h-4 w-4" />
                      </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onClick={() => openPreset(p, mine)}>
                        {mine ? <Pencil className="mr-2 h-4 w-4" /> : <Eye className="mr-2 h-4 w-4" />}
                        {mine ? "Editar colunas" : "Ver colunas"}
                      </DropdownMenuItem>
                      {!mine && (
                        <DropdownMenuItem onClick={() => duplicate(p)}>
                          <Plus className="mr-2 h-4 w-4" /> Duplicar para editar
                        </DropdownMenuItem>
                      )}
                      <DropdownMenuSeparator />
                      <DropdownMenuItem disabled={!url} onClick={() => copyLink(p)}>
                        <Copy className="mr-2 h-4 w-4" /> Copiar link
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>

                {/* Prévia: os cabeçalhos como aparecem no Gerenciador, lado a lado, rolando para o lado */}
                <div className="meta-preview mt-3 overflow-x-auto rounded-lg border border-gray-200 bg-[#fbfafc]">
                  <div className="flex w-max">
                    {all.map((k, i) => (
                      <div
                        key={k}
                        title={k}
                        className={`flex h-[54px] items-end border-r border-gray-200 px-2.5 py-1.5 text-[11.5px] font-semibold leading-tight last:border-r-0 ${
                          i === 0 ? "sticky left-0 z-10 w-[110px] bg-white text-left shadow-[2px_0_0_0_#e5e7eb]" : "w-[112px] justify-end bg-white text-right"
                        } ${i > 0 && !isKnownColumn(k) ? "text-amber-700" : "text-gray-700"}`}
                      >
                        <span className="line-clamp-3">{i === 0 ? "Campanha" : columnLabel(k)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            );
          })}
          <button
            onClick={() => setEditing({ name: "", columns: [] })}
            className="flex w-full items-center justify-center gap-1.5 rounded-2xl border-2 border-dashed border-gray-200 py-4 text-sm font-bold text-gray-500 hover:border-[#ff6e00]/60 hover:text-[#c2410c]"
          >
            <Plus className="h-4 w-4" /> Nova predefinição
          </button>
        </div>
      )}
      {!isLoading && onlyMine && shown.length === 0 && <p className="text-sm text-gray-500">Você ainda não criou nenhuma predefinição.</p>}

      <PresetEditor
        open={!!editing}
        value={editing}
        accountId={accountId || undefined}
        saving={save.isPending || del.isPending}
        onClose={() => setEditing(null)}
        onSave={(v) => save.mutate(v)}
        onDelete={(id) => del.mutate(id)}
        onDuplicate={(v) => duplicate(v)}
      />
    </div>
  );
}
