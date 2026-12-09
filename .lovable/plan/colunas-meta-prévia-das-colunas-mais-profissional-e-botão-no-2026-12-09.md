# Colunas Meta: prévia das colunas mais profissional e botão "Nova predefinição" no topo

## O que muda para quem usa

1. **Botão "Nova predefinição" sobe para o topo da lista**
   - Fica na mesma linha do título "Abrir … com…", ao lado do seletor "Todas / Só as minhas", como botão laranja (#ff6e00) com ícone "+".
   - O botão tracejado no fim da lista sai. Assim ele aparece sempre, mesmo com muitas predefinições.
   - Quando não houver nenhuma predefinição, aparece uma mensagem com o mesmo botão no meio.

2. **Prévia das colunas com respiro e navegação clara**
   - A faixa de colunas ganha um espaço entre ela e a barra de rolagem; a barra fica mais fina, discreta e só fica mais forte ao passar o mouse.
   - Setas "‹ ›" nas laterais da faixa para rolar as colunas sem precisar arrastar a barra; cada seta só aparece quando há mais colunas daquele lado.
   - Um leve esmaecido na borda direita/esquerda indica que tem mais colunas escondidas.
   - Rodar a roda do mouse sobre a faixa rola para o lado.
   - Cabeçalhos com altura e espaçamento um pouco maiores, numeração discreta ("1, 2, 3…") acima de cada coluna para facilitar conferir a ordem, e a coluna "Campanha" continua fixa à esquerda.
   - Contador "12 colunas" fica junto da faixa, com um link "Ver todas" que abre a lista completa (o mesmo que "Ver/Editar colunas").

## Detalhes técnicos

- `src/pages/MetaColumns.tsx`: mover o botão para o cabeçalho da seção de predefinições; extrair a prévia para um componente `ColumnStrip` (em `src/components/meta-columns/`) com `ref` no contêiner rolável, estado `canLeft/canRight` via `scroll` + `ResizeObserver`, botões de seta com `scrollBy({ left: ±400, behavior: "smooth" })`, gradientes absolutos nas bordas e conversão de `wheel` vertical em horizontal (sem bloquear a rolagem da página quando chegar ao fim).
- `src/index.css`: barra `.meta-preview` com 6px, `padding-bottom` interno e cores mais suaves; `scrollbar-width: thin` para Firefox.
- Nada de banco ou regras de quem edita o quê muda.
- Verificação: abrir /colunas-meta no navegador de testes e conferir setas, rolagem e o botão no topo.
