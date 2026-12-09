import { useEffect, useMemo, useState } from "react";
import { Check, ClipboardPaste, Copy, ExternalLink, GripVertical, Lock, Search, X } from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import {
  META_COLUMN_GROUPS,
  NAME_COLUMN,
  buildAdsManagerUrl,
  columnLabel,
  isKnownColumn,
  normalizeColumns,
  parseColumnsFromUrl,
} from "./catalog";

export interface EditorValue {
  id?: string;
  name: string;
  columns: string[];
  readOnly?: boolean; // predefinição de outra pessoa: só visualizar
  ownerName?: string;
}

interface Props {
  open: boolean;
  value: EditorValue | null;
  accountId?: string;
  saving: boolean;
  onClose: () => void;
  onSave: (v: EditorValue) => void;
  onDelete?: (id: string) => void;
  onDuplicate?: (v: EditorValue) => void;
}

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const CUSTOM_GROUP = "Códigos personalizados";

export function PresetEditor({ open, value, accountId, saving, onClose, onSave, onDelete, onDuplicate }: Props) {
  const { toast } = useToast();
  const [name, setName] = useState("");
  const [cols, setCols] = useState<string[]>([NAME_COLUMN]);
  const [group, setGroup] = useState(META_COLUMN_GROUPS[0].group);
  const [search, setSearch] = useState("");
  const [pasteOpen, setPasteOpen] = useState(false);
  const [paste, setPaste] = useState("");
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const ro = !!value?.readOnly;

  useEffect(() => {
    if (open && value) {
      setName(value.name);
      setCols(normalizeColumns(value.columns));
      setSearch("");
      setPaste("");
      setPasteOpen(false);
      setGroup(META_COLUMN_GROUPS[0].group);
    }
  }, [open, value]);

  const selected = useMemo(() => new Set(cols), [cols]);
  const customCols = useMemo(() => cols.filter((k) => k !== NAME_COLUMN && !isKnownColumn(k)), [cols]);

  const toggle = (key: string) => {
    if (ro || key === NAME_COLUMN) return;
    setCols((c) => (c.includes(key) ? c.filter((k) => k !== key) : [...c, key]));
  };
  const remove = (key: string) => !ro && setCols((c) => c.filter((k) => k !== key));
  const move = (from: number, to: number) => {
    if (ro || from < 1 || to < 1 || to >= cols.length) return;
    setCols((c) => {
      const n = [...c];
      const [it] = n.splice(from, 1);
      n.splice(to, 0, it);
      return n;
    });
  };

  // Lista do meio: categoria escolhida, ou resultado da busca em todas
  const q = norm(search.trim());
  const listed = useMemo(() => {
    if (q) {
      return META_COLUMN_GROUPS.map((g) => ({
        group: g.group,
        columns: g.columns.filter((c) => norm(`${c.label} ${c.key}`).includes(q)),
      })).filter((g) => g.columns.length);
    }
    if (group === CUSTOM_GROUP) return [{ group, columns: customCols.map((k) => ({ key: k, label: k })) }];
    return META_COLUMN_GROUPS.filter((g) => g.group === group);
  }, [q, group, customCols]);
  const looksLikeCode = /^[a-z0-9_]+(:[a-z0-9_.]+)?$/i.test(search.trim()) && !isKnownColumn(search.trim()) && search.trim() !== NAME_COLUMN;

  const importLink = () => {
    const parsed = parseColumnsFromUrl(paste);
    if (!parsed) {
      toast({ title: "Não achei colunas nesse link", description: "O link precisa ter o trecho columns=…", variant: "destructive" });
      return;
    }
    const next = normalizeColumns(parsed);
    setCols(next);
    setPaste("");
    setPasteOpen(false);
    const unknown = next.filter((k) => !isKnownColumn(k)).length;
    toast({ title: `${next.length} colunas importadas`, description: unknown ? `${unknown} com código fora do catálogo (marcadas em amarelo).` : undefined });
  };

  const url = accountId ? buildAdsManagerUrl(accountId, cols) : null;
  const canSave = !ro && name.trim().length > 0 && cols.length > 1 && !saving;

  const groupsNav = [
    ...META_COLUMN_GROUPS.map((g) => ({ group: g.group, total: g.columns.length, count: g.columns.filter((c) => selected.has(c.key)).length })),
    ...(customCols.length ? [{ group: CUSTOM_GROUP, total: customCols.length, count: customCols.length }] : []),
  ];

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="flex h-[92vh] max-h-[920px] w-[96vw] max-w-6xl flex-col gap-0 overflow-hidden p-0">
        {/* Cabeçalho */}
        <div className="flex items-center gap-3 border-b px-6 py-3.5 pr-12">
          <span className="text-xs font-bold text-gray-500">PREDEFINIÇÃO</span>
          <DialogTitle className="sr-only">{name || "Predefinição de colunas"}</DialogTitle>
          {ro ? (
            <span className="text-lg font-extrabold">
              {name} <span className="text-sm font-normal text-gray-500">· de {value?.ownerName || "outra pessoa"} (só visualizar)</span>
            </span>
          ) : (
            <input
              value={name}
              maxLength={80}
              autoFocus={!value?.id}
              onChange={(e) => setName(e.target.value)}
              placeholder="Nome (ex.: Mensagens, Compras)"
              className="w-[380px] max-w-full border-0 border-b-2 border-dashed border-gray-200 bg-transparent px-1 py-0.5 text-lg font-extrabold outline-none focus:border-[#ff6e00]"
            />
          )}
        </div>

        {/* Corpo: categorias | opções | selecionadas */}
        <div className="grid min-h-0 flex-1 grid-cols-[205px_1fr_340px]">
          <div className="overflow-y-auto border-r bg-[#faf8fb] px-2 py-3 text-[13px]">
            <p className="px-2.5 pb-1 text-[11px] font-extrabold tracking-wide text-gray-500">CATEGORIAS</p>
            {groupsNav.map((g) => (
              <button
                key={g.group}
                onClick={() => (setGroup(g.group), setSearch(""))}
                className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left ${
                  !q && group === g.group ? "bg-white font-bold shadow-sm" : "text-gray-700 hover:bg-white/70"
                }`}
              >
                <span className={g.group === CUSTOM_GROUP ? "text-amber-700" : ""}>{g.group}</span>
                <small className={g.count ? "font-bold text-[#c2410c]" : "text-gray-400"}>
                  {g.count}/{g.total}
                </small>
              </button>
            ))}
          </div>

          <div className="flex min-h-0 flex-col border-r px-4 py-3">
            <div className="relative mb-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
              <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar em todas as categorias…" className="pl-9" />
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto">
              {listed.map((g) => (
                <div key={g.group}>
                  <p className="mb-1 mt-2.5 text-[11px] font-extrabold uppercase tracking-wide text-gray-500">
                    {g.group}
                    {!ro && <span className="font-semibold normal-case"> · clique para marcar ou desmarcar</span>}
                  </p>
                  {g.columns.map((c) => {
                    const on = selected.has(c.key);
                    return (
                      <button
                        key={c.key}
                        onClick={() => toggle(c.key)}
                        disabled={ro}
                        className={`flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-[13.5px] ${on ? "bg-orange-50" : "hover:bg-gray-50"} ${
                          ro ? "cursor-default" : ""
                        }`}
                      >
                        <span
                          className={`flex h-[17px] w-[17px] flex-shrink-0 items-center justify-center rounded-[5px] border-[1.5px] ${
                            on ? "border-[#ff6e00] bg-[#ff6e00] text-white" : "border-gray-300"
                          }`}
                        >
                          {on && <Check className="h-3 w-3" strokeWidth={3} />}
                        </span>
                        {c.label}
                      </button>
                    );
                  })}
                </div>
              ))}
              {q && !listed.length && !looksLikeCode && <p className="mt-6 text-center text-sm text-gray-500">Nenhuma coluna com esse nome.</p>}
              {q && looksLikeCode && !ro && (
                <button
                  onClick={() => (toggle(search.trim()), setSearch(""))}
                  className="mt-3 w-full rounded-lg border border-dashed border-amber-300 px-3 py-2 text-left text-[13px] text-amber-800 hover:bg-amber-50"
                >
                  {selected.has(search.trim()) ? "Remover" : "Usar"} o código da Meta <code className="font-bold">{search.trim()}</code>
                </button>
              )}
            </div>
          </div>

          <div className="flex min-h-0 flex-col px-4 py-3">
            <div className="mb-2 flex items-center justify-between text-xs font-extrabold text-gray-600">
              <span>SELECIONADAS · {cols.length}</span>
              {!ro && <span className="font-semibold text-gray-400">arraste para ordenar</span>}
            </div>
            <div className="min-h-0 flex-1 space-y-1 overflow-y-auto pr-1">
              {cols.map((k, i) => {
                const fixed = i === 0;
                const known = isKnownColumn(k);
                return (
                  <div
                    key={k}
                    draggable={!ro && !fixed}
                    onDragStart={() => setDragIdx(i)}
                    onDragOver={(e) => {
                      e.preventDefault();
                      if (dragIdx !== null && dragIdx !== i && i > 0) {
                        move(dragIdx, i);
                        setDragIdx(i);
                      }
                    }}
                    onDragEnd={() => setDragIdx(null)}
                    className={`flex items-center gap-2 rounded-lg border px-2 py-1.5 text-[13px] ${
                      fixed ? "border-transparent bg-gray-50 text-gray-500" : dragIdx === i ? "border-orange-300 bg-orange-50 shadow" : "border-gray-100 bg-white"
                    } ${!known && !fixed ? "text-amber-700" : ""}`}
                    title={k}
                  >
                    {fixed ? <Lock className="h-3.5 w-3.5" /> : !ro && <GripVertical className="h-4 w-4 flex-shrink-0 cursor-grab text-gray-300" />}
                    <span className="min-w-0 flex-1 truncate">{columnLabel(k)}</span>
                    {!fixed && !ro && (
                      <button onClick={() => remove(k)} className="rounded p-0.5 text-gray-300 hover:bg-red-50 hover:text-red-600" title="Remover">
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Prévia: como a tabela do Gerenciador vai ficar (colunas lado a lado, rolagem horizontal) */}
        <div className="border-t bg-[#faf8fb] px-6 pb-3 pt-2.5">
          <p className="mb-1.5 text-[11px] font-extrabold tracking-wide text-gray-500">
            PRÉVIA · como a tabela vai aparecer no Gerenciador
            <span className="font-semibold normal-case text-gray-400"> · {cols.length} colunas, role para o lado para ver todas</span>
          </p>
          <div className="meta-preview overflow-x-auto rounded-lg border border-gray-200 bg-white pb-1">
            <table className="border-separate border-spacing-0 text-[12px]">
              <thead>
                <tr>
                  {cols.map((k, i) => (
                    <th
                      key={k}
                      className={`h-[52px] border-b border-r border-gray-200 bg-white px-2.5 py-1.5 align-bottom font-semibold leading-tight ${
                        i === 0 ? "sticky left-0 z-10 min-w-[210px] text-left shadow-[2px_0_0_0_#e5e7eb]" : "min-w-[118px] max-w-[118px] text-right"
                      } ${!isKnownColumn(k) && i > 0 ? "text-amber-700" : "text-gray-800"}`}
                      title={k}
                    >
                      <span className="line-clamp-3">{i === 0 ? "Campanha" : columnLabel(k)}</span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {["[LEADS] Campanha exemplo", "[VENDAS] Outra campanha"].map((row) => (
                  <tr key={row}>
                    {cols.map((k, i) => (
                      <td
                        key={k}
                        className={`h-9 border-b border-r border-gray-100 px-2.5 ${
                          i === 0 ? "sticky left-0 z-10 bg-white text-left text-[#1d4ed8] shadow-[2px_0_0_0_#e5e7eb]" : "text-right"
                        }`}
                      >
                        {i === 0 ? row : <span className="ml-auto block h-2 w-12 rounded bg-gray-100" />}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Colar link */}
        {pasteOpen && !ro && (
          <div className="flex items-center gap-2 border-t px-6 py-2.5">
            <Input
              autoFocus
              value={paste}
              onChange={(e) => setPaste(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && importLink()}
              placeholder="Cole o link do Gerenciador (com columns=…). As colunas acima são trocadas pelas do link."
            />
            <Button variant="outline" onClick={importLink} disabled={!paste.trim()}>
              Importar
            </Button>
            <Button variant="ghost" onClick={() => setPasteOpen(false)}>
              Fechar
            </Button>
          </div>
        )}

        {/* Rodapé */}
        <div className="flex items-center gap-2 border-t px-6 py-3">
          {ro ? (
            <Button className="bg-[#ff6e00] hover:bg-[#ff6e00]/90" onClick={() => value && onDuplicate?.(value)}>
              <Copy className="mr-1.5 h-4 w-4" /> Duplicar para editar
            </Button>
          ) : (
            <Button className="bg-[#ff6e00] px-6 hover:bg-[#ff6e00]/90" disabled={!canSave} onClick={() => onSave({ id: value?.id, name: name.trim(), columns: cols })}>
              {saving ? "Salvando..." : "Salvar"}
            </Button>
          )}
          {url && (
            <Button variant="outline" asChild>
              <a href={url} target="_blank" rel="noopener noreferrer">
                Testar no Gerenciador <ExternalLink className="ml-1 h-3.5 w-3.5" />
              </a>
            </Button>
          )}
          {!ro && !pasteOpen && (
            <Button variant="ghost" className="text-gray-600" onClick={() => setPasteOpen(true)}>
              <ClipboardPaste className="mr-1.5 h-4 w-4" /> Colar link do Gerenciador
            </Button>
          )}
          <div className="ml-auto flex items-center gap-1">
            {!ro && value?.id && onDelete && (
              <Button variant="ghost" className="text-red-600 hover:bg-red-50 hover:text-red-700" onClick={() => setConfirmDelete(true)}>
                Excluir
              </Button>
            )}
            <Button variant="ghost" onClick={onClose}>
              {ro ? "Fechar" : "Cancelar"}
            </Button>
          </div>
        </div>

        <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Excluir "{value?.name}"?</AlertDialogTitle>
              <AlertDialogDescription>A predefinição some para todo mundo. Não dá para desfazer.</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancelar</AlertDialogCancel>
              <AlertDialogAction className="bg-red-600 hover:bg-red-700" onClick={() => value?.id && onDelete?.(value.id)}>
                Excluir
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </DialogContent>
    </Dialog>
  );
}
