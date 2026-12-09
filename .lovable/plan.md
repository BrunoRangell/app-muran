# Corrigir corte do quadro "De onde vem o diário"

Quando o card está perto do topo ou do rodapé da tela, o quadro flutuante fica maior que o espaço livre e a parte de cima (totais) some atrás da borda da janela.

## O que muda
- O quadro passa a ter altura máxima igual ao espaço disponível na tela e ganha rolagem própria, então nada fica cortado.
- Ele se reposiciona automaticamente (acima/abaixo) mantendo uma margem das bordas da janela.
- A lista "De onde vem o diário atual" deixa de ter altura fixa e se ajusta: cabeçalho e "Como o ideal é calculado" ficam sempre visíveis, e só a lista rola.

## Detalhes técnicos
- `ReviewCardV2.tsx`: `PopoverContent` com `collisionPadding={12}`, `avoidCollisions`, e classe `max-h-[var(--radix-popover-content-available-height)] overflow-hidden flex flex-col`.
- `DailyPopoverV2.tsx`: raiz `flex flex-col max-h-[inherit] min-h-0`; trocar `max-h-64` da lista por `flex-1 min-h-0 overflow-y-auto` (mínimo ~120px).
- Testar com Playwright em viewport 1820x798 abrindo o quadro em cards no topo e no fim da página.
