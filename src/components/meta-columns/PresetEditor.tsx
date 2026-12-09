import { useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, ClipboardPaste, ExternalLink, GripVertical, Lock, Plus, X } from "lucide-react";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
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
}

interface Props {
  open: boolean;
  value: EditorValue | null;
  accountId?: string; // conta escolhida na página, para "Testar no Gerenciador"
  saving: boolean;
  onClose: () => void;
  onSave: (v: EditorValue) => void;
  onDelete?: (id: string) => void;
}

export function PresetEditor({ open, value, accountId, saving, onClose, onSave, onDelete }: Props) {
  const { toast } = useToast();
  const [name, setName] = useState("");
  const [cols, setCols] = useState<string[]>([NAME_COLUMN]);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [paste, setPaste] = useState("");
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (open && value) {
      setName(value.name);
      setCols(normalizeColumns(value.columns));
      setPaste("");
      setSearch("");
    }
  }, [open, value]);

  const add = (key: string) => {
    const k = key.trim();
    if (!k) return;
    if (cols.includes(k)) {
      toast({ title: "Essa coluna já está na lista" });
      return;
    }
    setCols((c) => [...c, k]);
    setSearch("");
    setPickerOpen(false);
  };
  const remove = (i: number) => setCols((c) => c.filter((_, j) => j !== i));
  const move = (from: number, to: number) => {
    if (to < 1 || to >= cols.length || from < 1) return; // "name" fica sempre em 1º
    setCols((c) => {
      const n = [...c];
      const [it] = n.splice(from, 1);
      n.splice(to, 0, it);
      return n;
    });
  };

  const importLink = () => {
    const parsed = parseColumnsFromUrl(paste);
    if (!parsed) {
      toast({ title: "Não achei colunas nesse link", description: "O link precisa ter o trecho columns=…", variant: "destructive" });
      return;
    }
    const next = normalizeColumns(parsed);
    setCols(next);
    setPaste("");
    const unknown = next.filter((k) => !isKnownColumn(k)).length;
    toast({
      title: `${next.length} colunas importadas`,
      description: unknown ? `${unknown} com código que não está no catálogo (ficaram marcadas).` : undefined,
    });
  };

  const looksLikeCode = /^[a-z0-9_]+(:[a-z0-9_.]+)?$/i.test(search.trim()) && !isKnownColumn(search.trim());
  const canSave = name.trim().length > 0 && cols.length > 1 && !saving;
  const testUrl = useMemo(() => (accountId ? buildAdsManagerUrl(accountId, cols) : null), [accountId, cols]);

  return (
    <Sheet open={open} onOpenChange={(o) => !o && onClose()}>
      <SheetContent side="right" className="flex w-full flex-col gap-0 p-0 sm:max-w-[560px]">
        <SheetHeader className="border-b px-6 py-4">
          <SheetTitle>{value?.id ? `Editar · ${value.name}` : "Nova predefinição"}</SheetTitle>
        </SheetHeader>

        <div className="flex-1 space-y-4 overflow-y-auto px-6 py-4">
          <div>
            <label className="mb-1 block text-xs font-bold text-gray-600">Nome</label>
            <Input value={name} maxLength={80} onChange={(e) => setName(e.target.value)} placeholder="ex.: Mensagens, Compras, Leads" />
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold text-gray-600">
              Colunas · {cols.length} <span className="font-normal text-gray-400">(arraste ou use as setas para mudar a ordem)</span>
            </label>
            <div className="overflow-hidden rounded-lg border">
              {cols.map((k, i) => {
                const fixed = i === 0;
                const known = isKnownColumn(k);
                return (
                  <div
                    key={k}
                    draggable={!fixed}
                    onDragStart={() => setDragIdx(i)}
                    onDragOver={(e) => {
                      e.preventDefault();
                      if (dragIdx !== null && dragIdx !== i && i > 0) {
                        move(dragIdx, i);
                        setDragIdx(i);
                      }
                    }}
                    onDragEnd={() => setDragIdx(null)}
                    className={`flex items-center gap-2 border-t px-2.5 py-1.5 text-sm first:border-t-0 ${
                      dragIdx === i ? "bg-orange-50" : fixed ? "bg-gray-50" : "bg-white"
                    }`}
                  >
                    {fixed ? <Lock className="h-3.5 w-3.5 text-gray-300" /> : <GripVertical className="h-4 w-4 cursor-grab text-gray-300" />}
                    <div className="min-w-0 flex-1">
                      <div className={known ? "" : "text-amber-700"}>
                        {columnLabel(k)}
                        {!known && <span className="ml-1.5 text-[10px] font-bold">código personalizado</span>}
                      </div>
                      <code className="block truncate text-[10.5px] text-gray-400">{k}</code>
                    </div>
                    {!fixed && (
                      <>
                        <button onClick={() => move(i, i - 1)} disabled={i <= 1} className="rounded p-1 text-gray-400 hover:bg-gray-100 disabled:opacity-30" title="Subir">
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button onClick={() => move(i, i + 1)} disabled={i === cols.length - 1} className="rounded p-1 text-gray-400 hover:bg-gray-100 disabled:opacity-30" title="Descer">
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                        <button onClick={() => remove(i)} className="rounded p-1 text-red-500 hover:bg-red-50" title="Remover">
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                );
              })}
            </div>

            {!pickerOpen ? (
              <button
                onClick={() => setPickerOpen(true)}
                className="mt-2 flex w-full items-center gap-1.5 rounded-lg border border-dashed px-3 py-2 text-sm text-gray-600 hover:border-gray-400"
              >
                <Plus className="h-4 w-4" /> Adicionar coluna…
              </button>
            ) : (
              // Busca dentro do próprio painel (um popup por cima do painel fica bloqueado)
              <div className="mt-2 overflow-hidden rounded-lg border shadow-sm">
                <Command>
                  <div className="flex items-center">
                    <div className="flex-1">
                      <CommandInput
                        autoFocus
                        placeholder="Buscar coluna (ex.: carrinho, ROAS, mensagem)"
                        value={search}
                        onValueChange={setSearch}
                        onKeyDown={(e) => e.key === "Escape" && (e.stopPropagation(), setPickerOpen(false))}
                      />
                    </div>
                    <button onClick={() => (setPickerOpen(false), setSearch(""))} className="px-3 text-xs text-gray-500 hover:text-gray-800">
                      Fechar
                    </button>
                  </div>
                  <CommandList className="max-h-72">
                    <CommandEmpty>Nenhuma coluna com esse nome.</CommandEmpty>
                    {META_COLUMN_GROUPS.map((g) => (
                      <CommandGroup key={g.group} heading={g.group}>
                        {g.columns
                          .filter((c) => !cols.includes(c.key))
                          .map((c) => (
                            <CommandItem key={c.key} value={`${c.label} ${c.key}`} onSelect={() => add(c.key)}>
                              {c.label}
                            </CommandItem>
                          ))}
                      </CommandGroup>
                    ))}
                    {looksLikeCode && (
                      <CommandGroup heading="Código da Meta">
                        <CommandItem value={`codigo ${search}`} onSelect={() => add(search)}>
                          Usar o código <code className="ml-1">{search.trim()}</code>
                        </CommandItem>
                      </CommandGroup>
                    )}
                  </CommandList>
                </Command>
              </div>
            )}
          </div>

          <div className="rounded-lg bg-[#f6f3f7] p-3">
            <label className="mb-1.5 flex items-center gap-1.5 text-xs font-bold text-gray-700">
              <ClipboardPaste className="h-3.5 w-3.5" /> Colar link do Gerenciador
            </label>
            <p className="mb-2 text-xs text-gray-500">Cola um link com <code>columns=</code> e as colunas desta lista são trocadas pelas do link, na mesma ordem.</p>
            <div className="flex gap-2">
              <Input value={paste} onChange={(e) => setPaste(e.target.value)} placeholder="https://adsmanager.facebook.com/…&columns=…" className="bg-white" />
              <Button variant="outline" onClick={importLink} disabled={!paste.trim()}>
                Importar
              </Button>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 border-t px-6 py-4">
          <Button className="flex-1 bg-[#ff6e00] hover:bg-[#ff6e00]/90" disabled={!canSave} onClick={() => onSave({ id: value?.id, name: name.trim(), columns: cols })}>
            {saving ? "Salvando..." : "Salvar"}
          </Button>
          {testUrl && (
            <Button variant="outline" asChild>
              <a href={testUrl} target="_blank" rel="noopener noreferrer">
                Testar <ExternalLink className="ml-1 h-3.5 w-3.5" />
              </a>
            </Button>
          )}
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          {value?.id && onDelete && (
            <Button variant="ghost" className="text-red-600 hover:bg-red-50 hover:text-red-700" onClick={() => setConfirmDelete(true)}>
              Excluir
            </Button>
          )}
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
      </SheetContent>
    </Sheet>
  );
}
