// Catálogo de colunas do Gerenciador de Anúncios da Meta.
// Cada código abaixo foi testado em 09/12/2026 abrindo o Gerenciador com ?columns=
// e o nome é exatamente o cabeçalho que a Meta mostrou (interface em português).
// Códigos que a Meta ignorou ou mostrou como "[Column ...]" ficaram de fora.

export interface MetaColumn {
  key: string;
  label: string;
}

export interface MetaColumnGroup {
  group: string;
  columns: MetaColumn[];
}

export const META_COLUMN_GROUPS: MetaColumnGroup[] = [
  {
    group: "Geral",
    columns: [
      { key: "delivery", label: "Veiculação" },
      { key: "budget", label: "Orçamento" },
      { key: "spend", label: "Valor gasto" },
      { key: "results", label: "Resultados" },
      { key: "cost_per_result", label: "Custo por resultado" },
      { key: "result_rate", label: "Índice de resultados" },
      { key: "objective", label: "Objetivo" },
      { key: "bid", label: "Estratégia de lance" },
      { key: "attribution_setting", label: "Configuração de atribuição" },
      { key: "start_time", label: "Início" },
      { key: "end_time", label: "Término" },
    ],
  },
  {
    group: "Alcance e entrega",
    columns: [
      { key: "impressions", label: "Impressões" },
      { key: "reach", label: "Alcance" },
      { key: "frequency", label: "Frequência" },
      { key: "cpm", label: "CPM (custo por 1.000 impressões)" },
      { key: "cpp", label: "Custo por 1.000 Contas Meta alcançadas" },
      { key: "quality_ranking", label: "Classificação de qualidade" },
      { key: "engagement_rate_ranking", label: "Classificação da taxa de engajamento" },
      { key: "conversion_rate_ranking", label: "Classificação da taxa de conversão" },
      { key: "estimated_ad_recallers", label: "Incrementalidade estimada na lembrança do anúncio (pessoas)" },
      { key: "cost_per_estimated_ad_recallers", label: "Custo por incrementalidade na lembrança do anúncio" },
      { key: "estimated_ad_recall_rate", label: "Taxa de incrementalidade estimada na lembrança do anúncio" },
    ],
  },
  {
    group: "Cliques",
    columns: [
      { key: "actions:link_click", label: "Cliques no link" },
      { key: "cost_per_action_type:link_click", label: "CPC (custo por clique no link)" },
      { key: "website_ctr:link_click", label: "CTR (taxa de cliques no link)" },
      { key: "unique_actions:link_click", label: "Cliques no link únicos" },
      { key: "cost_per_unique_action_type:link_click", label: "Custo por clique no link único" },
      { key: "unique_link_clicks_ctr", label: "CTR único (taxa de cliques no link)" },
      { key: "outbound_clicks:outbound_click", label: "Cliques de saída" },
      { key: "cost_per_outbound_click:outbound_click", label: "Custo por clique de saída" },
      { key: "outbound_clicks_ctr:outbound_click", label: "CTR de saída (taxa de cliques)" },
      { key: "clicks", label: "Cliques (todos)" },
      { key: "cpc", label: "CPC (todos)" },
      { key: "ctr", label: "CTR (todos)" },
      { key: "unique_clicks", label: "Cliques únicos (todos)" },
      { key: "cost_per_unique_click", label: "Custo por clique único (todos)" },
      { key: "unique_ctr", label: "CTR único (todos)" },
      { key: "inline_link_clicks", label: "Cliques no link inline no anúncio" },
      { key: "cost_per_inline_link_click", label: "Custo por clique no link inline" },
      { key: "inline_link_click_ctr", label: "CTR em link inline" },
      { key: "actions:landing_page_view", label: "Visualizações da página de destino do site" },
      { key: "cost_per_action_type:landing_page_view", label: "Custo por visualização da página de destino" },
    ],
  },
  {
    group: "Engajamento",
    columns: [
      { key: "actions:post_engagement", label: "Engajamentos com o post" },
      { key: "cost_per_action_type:post_engagement", label: "Custo por engajamento com o post" },
      { key: "actions:page_engagement", label: "Engajamento com a Página" },
      { key: "cost_per_action_type:page_engagement", label: "Custo por engajamento com a Página" },
      { key: "actions:like", label: "Curtidas do Facebook" },
      { key: "cost_per_action_type:like", label: "Custo por curtida" },
      { key: "actions:post_reaction", label: "Reações ao post" },
      { key: "cost_per_action_type:post_reaction", label: "Custo por reação ao post" },
      { key: "actions:comment", label: "Comentários no post" },
      { key: "cost_per_action_type:comment", label: "Custo por comentário no post" },
      { key: "actions:post", label: "Compartilhamentos do post" },
      { key: "cost_per_action_type:post", label: "Custo por compartilhamento do post" },
      { key: "actions:onsite_conversion.post_save", label: "Salvamentos do post" },
      { key: "cost_per_action_type:onsite_conversion.post_save", label: "Custo por salvamento do post" },
      { key: "profile_visit_view", label: "Visitas ao perfil do Instagram" },
      { key: "actions:photo_view", label: "Cliques na foto" },
      { key: "actions:checkin", label: "Check-ins" },
      { key: "actions:rsvp", label: "Participações no evento" },
    ],
  },
  {
    group: "Vídeo",
    columns: [
      { key: "video_play_actions:video_view", label: "Reproduções de vídeo" },
      { key: "actions:video_view", label: "Reproduções do vídeo por no mínimo 3 segundos" },
      { key: "cost_per_action_type:video_view", label: "Custo por reprodução de vídeo por no mínimo 3 segundos" },
      { key: "video_thruplay_watched_actions:video_view", label: "ThruPlays de 15 segundos" },
      { key: "cost_per_thruplay:video_view", label: "Custo por ThruPlay de 15 segundos" },
      { key: "video_15_sec_watched_actions:video_view", label: "Visualizações de 15 segundos do vídeo" },
      { key: "cost_per_15_sec_video_view:video_view", label: "Custo por visualização de 15 segundos do vídeo" },
      { key: "video_p25_watched_actions:video_view", label: "Reproduções de 25% do vídeo" },
      { key: "video_p50_watched_actions:video_view", label: "Reproduções de 50% do vídeo" },
      { key: "video_p75_watched_actions:video_view", label: "Reproduções de 75% do vídeo" },
      { key: "video_p95_watched_actions:video_view", label: "Reproduções de 95% do vídeo" },
      { key: "video_p100_watched_actions:video_view", label: "Reproduções de 100% do vídeo" },
      { key: "video_avg_time_watched_actions:video_view", label: "Tempo médio de reprodução do vídeo" },
    ],
  },
  {
    group: "Mensagens",
    columns: [
      { key: "actions:onsite_conversion.messaging_conversation_started_7d", label: "Conversas por mensagem iniciadas" },
      {
        key: "cost_per_action_type:onsite_conversion.messaging_conversation_started_7d",
        label: "Custo por conversa por mensagem iniciada",
      },
      { key: "actions:onsite_conversion.messaging_first_reply", label: "Novos contatos de mensagem" },
      { key: "cost_per_action_type:onsite_conversion.messaging_first_reply", label: "Custo por novo contato por mensagem" },
      { key: "actions:onsite_conversion.total_messaging_connection", label: "Total de contatos por mensagem" },
      { key: "actions:onsite_conversion.messaging_conversation_replied_7d", label: "Conversas por mensagem respondidas" },
      { key: "actions:onsite_conversion.messaging_user_depth_2_message_send", label: "2 trocas de mensagens" },
      { key: "actions:onsite_conversion.messaging_user_depth_3_message_send", label: "3 trocas de mensagens" },
      { key: "actions:onsite_conversion.messaging_block", label: "Bloqueios" },
      { key: "actions:onsite_conversion.messaging_order_created_v2", label: "Pedidos criados" },
    ],
  },
  {
    group: "Leads e cadastros",
    columns: [
      { key: "actions:lead", label: "Leads" },
      { key: "cost_per_action_type:lead", label: "Custo por lead" },
      { key: "actions:leadgen_grouped", label: "Leads (formulário)" },
      { key: "cost_per_action_type:leadgen_grouped", label: "Custo por lead (formulário)" },
      { key: "actions:onsite_conversion.lead_grouped", label: "Leads na Meta" },
      { key: "actions:offsite_conversion.fb_pixel_lead", label: "Leads no site" },
      { key: "cost_per_action_type:offsite_conversion.fb_pixel_lead", label: "Custo por lead no site" },
      { key: "actions:omni_complete_registration", label: "Registros concluídos" },
      { key: "cost_per_action_type:omni_complete_registration", label: "Custo por registro concluído" },
      { key: "actions:onsite_conversion.flow_complete", label: "Conclusões do fluxo de trabalho na Meta" },
      { key: "cost_per_action_type:onsite_conversion.flow_complete", label: "Custo por conclusão de fluxo de trabalho na Meta" },
    ],
  },
  {
    group: "Site e compras",
    columns: [
      { key: "actions:omni_view_content", label: "Visualizações do conteúdo" },
      { key: "cost_per_action_type:omni_view_content", label: "Custo por visualização de conteúdo" },
      { key: "actions:offsite_conversion.fb_pixel_view_content", label: "Visualizações do conteúdo no site" },
      { key: "cost_per_action_type:offsite_conversion.fb_pixel_view_content", label: "Custo por visualizações do conteúdo no site" },
      { key: "actions:onsite_conversion.view_content", label: "Visualizações de conteúdo na Meta" },
      { key: "actions:omni_search", label: "Pesquisas" },
      { key: "cost_per_action_type:omni_search", label: "Custo por pesquisa" },
      { key: "actions:omni_add_to_wishlist", label: "Adições à lista de desejos" },
      { key: "cost_per_action_type:omni_add_to_wishlist", label: "Custo por adição à lista de desejos" },
      { key: "actions:omni_add_to_cart", label: "Adições ao carrinho" },
      { key: "cost_per_action_type:omni_add_to_cart", label: "Custo por adição ao carrinho" },
      { key: "action_values:omni_add_to_cart", label: "Valor de conversão de adições ao carrinho" },
      { key: "actions:offsite_conversion.fb_pixel_add_to_cart", label: "Adições ao carrinho no site" },
      { key: "actions:omni_initiated_checkout", label: "Finalizações de compra iniciadas" },
      { key: "cost_per_action_type:omni_initiated_checkout", label: "Custo por finalização de compra iniciada" },
      { key: "action_values:omni_initiated_checkout", label: "Valor de conversão de finalizações de compra iniciadas" },
      { key: "actions:offsite_conversion.fb_pixel_initiate_checkout", label: "Finalizações da compra iniciadas no site" },
      { key: "actions:add_payment_info", label: "Inclusões de informações de pagamento" },
      { key: "cost_per_action_type:add_payment_info", label: "Custo por inclusão de informações de pagamento" },
      { key: "actions:omni_purchase", label: "Compras" },
      { key: "cost_per_action_type:omni_purchase", label: "Custo por compra" },
      { key: "action_values:omni_purchase", label: "Valor de conversão da compra" },
      { key: "purchase_roas:omni_purchase", label: "ROAS de compras" },
      { key: "average_purchases_conversion_value:omni_purchase", label: "Valor médio de conversão de compra" },
      { key: "actions:offsite_conversion.fb_pixel_purchase", label: "Compras no site" },
      { key: "cost_per_action_type:offsite_conversion.fb_pixel_purchase", label: "Custo por compra no site" },
      { key: "action_values:offsite_conversion.fb_pixel_purchase", label: "Valor de conversão da compra no site" },
      {
        key: "website_purchase_roas:offsite_conversion.fb_pixel_purchase",
        label: "ROAS (retorno sobre o investimento em publicidade) das compras no site",
      },
      { key: "actions:onsite_conversion.purchase", label: "Compras na Meta" },
      { key: "cost_per_action_type:onsite_conversion.purchase", label: "Custo por compra na Meta" },
      { key: "actions:offline_conversion.purchase", label: "Compras offline" },
      { key: "actions:omni_custom", label: "Eventos personalizados" },
      { key: "cost_per_action_type:omni_custom", label: "Custo por evento personalizado" },
      { key: "donation_roas:donate_total", label: "ROAS de doações" },
    ],
  },
  {
    group: "App",
    columns: [
      { key: "actions:omni_app_install", label: "Instalações do app" },
      { key: "cost_per_action_type:omni_app_install", label: "Custo por instalação de app" },
      { key: "actions:mobile_app_install", label: "Instalações do app para celular" },
      { key: "actions:omni_activate_app", label: "Ativações de apps" },
      { key: "actions:omni_level_achieved", label: "Níveis alcançados" },
      { key: "actions:omni_tutorial_completion", label: "Tutoriais concluídos" },
    ],
  },
];

/** "name" (nome da campanha) é sempre a primeira coluna: a Meta mostra de qualquer jeito. */
export const NAME_COLUMN = "name";

const LABELS = new Map<string, string>();
for (const g of META_COLUMN_GROUPS) for (const c of g.columns) LABELS.set(c.key, c.label);
LABELS.set(NAME_COLUMN, "Nome da campanha");

export const isKnownColumn = (key: string) => LABELS.has(key);
export const columnLabel = (key: string) => LABELS.get(key) || key;

/** Garante "name" na frente, sem repetidos e sem vazios. */
export function normalizeColumns(cols: string[]): string[] {
  const out: string[] = [NAME_COLUMN];
  for (const raw of cols) {
    const k = raw.trim();
    if (!k || k === NAME_COLUMN || out.includes(k)) continue;
    out.push(k);
  }
  return out;
}

/** Link do Gerenciador já com as colunas, para a conta (ID sem "act_"). */
export function buildAdsManagerUrl(accountId: string, cols: string[]): string {
  const act = String(accountId || "").replace(/^act_/, "").trim();
  return `https://adsmanager.facebook.com/adsmanager/manage/campaigns?act=${act}&columns=${normalizeColumns(cols).join(",")}`;
}

/** Lê as colunas de um link do Gerenciador colado (aceita vírgulas codificadas). */
export function parseColumnsFromUrl(text: string): string[] | null {
  const m = text.match(/[?&]columns=([^&\s#]+)/);
  if (!m) return null;
  let v = m[1];
  try {
    v = decodeURIComponent(v);
  } catch {
    /* mantém como veio */
  }
  const cols = v.split(",").map((s) => s.trim()).filter(Boolean);
  return cols.length ? cols : null;
}
