// Colunas Meta: abre o Gerenciador de Anúncios já com as colunas de uma predefinição.
// Todos veem todas as predefinições; cada pessoa só edita as suas (regra também no banco).
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, ChevronsUpDown, Copy, ExternalLink, Plus } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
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

  const chooseClient = (id: string) => {
    setClientId(id);
    setAccountId(null);
    setClientOpen(false);
    try {
      localStorage.setItem(STORAGE_KEY, id);
    } catch {
      /* sem problema */
    }
  };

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

  return (
    <div className="container mx-auto space-y-5 p-4 text-[#2a1f2b]">
      <div>
        <h1 className="text-2xl font-bold text-[#321e32] md:text-3xl">Colunas Meta</h1>
        <p className="text-sm text-gray-500">
          Escolha o cliente e abra o Gerenciador de Anúncios já com as colunas certas. Todos veem todas as predefinições; cada um edita só as suas.
        </p>
      </div>

      {/* Cliente e conta */}
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-[#eee6ee] bg-white p-4">
        <span className="text-xs font-bold text-gray-600">Cliente</span>
        <Popover open={clientOpen} onOpenChange={setClientOpen}>
          <PopoverTrigger asChild>
            <button className="flex min-w-[300px] items-center justify-between gap-2 rounded-lg border-2 border-[#ff6e00]/70 px-3 py-2 text-left font-semibold">
              {client ? client.name : <span className="font-normal text-gray-400">Escolha um cliente…</span>}
              <ChevronsUpDown className="h-4 w-4 text-gray-400" />
            </button>
          </PopoverTrigger>
          <PopoverContent className="w-[340px] p-0" align="start">
            <Command>
              <CommandInput placeholder="Buscar cliente…" />
              <CommandList>
                <CommandEmpty>Nenhum cliente com conta Meta.</CommandEmpty>
                <CommandGroup>
                  {clients.map((c) => (
                    <CommandItem key={c.id} value={c.name} onSelect={() => chooseClient(c.id)}>
                      <Check className={`mr-2 h-4 w-4 ${c.id === clientId ? "opacity-100" : "opacity-0"}`} />
                      {c.name}
                    </CommandItem>
                  ))}
                </CommandGroup>
              </CommandList>
            </Command>
          </PopoverContent>
        </Popover>

        {client && (
          <>
            <span className="text-xs font-bold text-gray-600">Conta</span>
            <div className="flex flex-wrap gap-1.5">
              {client.accounts.map((a) => (
                <button
                  key={a.account_id}
                  onClick={() => setAccountId(a.account_id)}
                  className={`rounded-full border px-3 py-1 text-[13px] ${
                    a.account_id === accountId ? "border-[#321e32] bg-[#321e32] text-white" : "border-gray-200 hover:border-gray-400"
                  }`}
                >
                  {a.account_name || a.account_id}
                </button>
              ))}
            </div>
          </>
        )}
      </div>

      {/* Predefinições */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-bold">Predefinições de colunas</h2>
        <div className="flex items-center gap-2">
          <div className="flex rounded-lg bg-gray-100 p-0.5 text-[13px]">
            {[
              [false, "Todas"],
              [true, "Só as minhas"],
            ].map(([v, l]) => (
              <button
                key={String(v)}
                onClick={() => setOnlyMine(v as boolean)}
                className={`rounded-md px-3 py-1 ${onlyMine === v ? "bg-white font-semibold shadow-sm" : ""}`}
              >
                {l as string}
              </button>
            ))}
          </div>
          <Button className="bg-[#ff6e00] hover:bg-[#ff6e00]/90" onClick={() => setEditing({ name: "", columns: [] })}>
            <Plus className="mr-1 h-4 w-4" /> Nova predefinição
          </Button>
        </div>
      </div>

      {!client && <p className="text-sm text-amber-700">Escolha um cliente acima para liberar os botões de abrir no Gerenciador.</p>}

      {isLoading ? (
        <p className="text-sm text-gray-500">Carregando…</p>
      ) : shown.length === 0 ? (
        <div className="rounded-xl border border-dashed py-12 text-center text-gray-500">
          {onlyMine ? "Você ainda não criou nenhuma predefinição." : "Nenhuma predefinição ainda."}
        </div>
      ) : (
        <div className="grid gap-3.5 md:grid-cols-2 xl:grid-cols-3">
          {shown.map((p) => {
            const mine = p.created_by === userId;
            const cols = normalizeColumns(p.columns).slice(1); // sem "name"
            const url = accountId ? buildAdsManagerUrl(accountId, p.columns) : null;
            return (
              <div key={p.id} className="flex flex-col rounded-xl border border-[#eee6ee] bg-white p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <b className="block truncate text-[15.5px]">{p.name}</b>
                    <span className={`text-xs ${mine ? "font-bold text-orange-700" : "text-gray-500"}`}>
                      {mine ? "Sua" : `de ${names[p.created_by] || "alguém da equipe"}`}
                    </span>
                  </div>
                  <span className="whitespace-nowrap text-xs text-gray-500">{cols.length} colunas</span>
                </div>
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {cols.slice(0, 7).map((k) => (
                    <span key={k} className={`rounded-md px-2 py-0.5 text-[11px] ${isKnownColumn(k) ? "bg-[#f6f3f7] text-gray-600" : "bg-amber-50 text-amber-700"}`}>
                      {columnLabel(k)}
                    </span>
                  ))}
                  {cols.length > 7 && <span className="rounded-md bg-[#f6f3f7] px-2 py-0.5 text-[11px] text-gray-600">+{cols.length - 7}</span>}
                </div>
                <div className="mt-auto flex items-center gap-1 pt-3">
                  {url ? (
                    <a
                      href={url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex flex-1 items-center justify-center gap-1 rounded-lg bg-[#321e32] py-2 text-[13px] font-bold text-white hover:bg-[#321e32]/90"
                    >
                      Abrir no Gerenciador <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  ) : (
                    <span className="flex-1 rounded-lg bg-gray-100 py-2 text-center text-[13px] font-semibold text-gray-400">Escolha um cliente</span>
                  )}
                  {mine ? (
                    <Button variant="ghost" size="sm" onClick={() => setEditing({ id: p.id, name: p.name, columns: p.columns })}>
                      Editar
                    </Button>
                  ) : (
                    <Button variant="ghost" size="sm" onClick={() => setEditing({ name: `Cópia de ${p.name}`.slice(0, 80), columns: p.columns })}>
                      Duplicar
                    </Button>
                  )}
                  <Button variant="ghost" size="sm" disabled={!url} onClick={() => copyLink(p)} title="Copiar link">
                    <Copy className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <PresetEditor
        open={!!editing}
        value={editing}
        accountId={accountId || undefined}
        saving={save.isPending || del.isPending}
        onClose={() => setEditing(null)}
        onSave={(v) => save.mutate(v)}
        onDelete={(id) => del.mutate(id)}
      />
    </div>
  );
}
