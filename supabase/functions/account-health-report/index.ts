// Relatório único de saúde das contas (saldo + campanhas) no Discord — pedido do Bruno em 10/12/2026.
// No canal: uma mensagem curta, uma linha por cliente, por gravidade. Na thread: um cartão por conta.
// Substitui (quando o Bruno aprovar) check-low-balance-alerts + check-campaign-health-alerts.
// Esta função NÃO mexe naquelas duas: elas seguem rodando até a troca.
//
// Corpo (JSON, tudo opcional):
//   test: true      -> marcado TESTE, nunca usa @everyone; canal DISCORD_HEALTH_TEST_CHANNEL_ID se existir, senão o oficial
//   dryRun: true    -> não manda nada, só devolve o que mandaria
//   refresh: false  -> não roda as revisões antes (usa os snapshots de hoje como estão)
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const APP_URL = "https://app.muranmarketing.com.br";
const LOW_BALANCE_DAYS = 3;
const MAX_CAMPAIGN_ROWS = 5;
const FRESH_WINDOW_MS = 30 * 60 * 1000;

const COLOR = { red: 0xf23f43, orange: 0xf0883e, yellow: 0xf0b232 };
const DOT = { red: "🔴", orange: "🟠", yellow: "🟡" };
type Sev = "red" | "orange" | "yellow";
const SEV_ORDER: Record<Sev, number> = { red: 0, orange: 1, yellow: 2 };

// ---------- helpers ----------
function brazilNow(): Date {
  const now = new Date();
  return new Date(now.getTime() + now.getTimezoneOffset() * 60000 - 3 * 3600000);
}
function todayBR(): string {
  const d = brazilNow();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function stampBR(): string {
  const d = brazilNow();
  return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")} às ${d.getHours()}h`;
}
function brl(v: number): string {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(v);
}
function brl0(v: number): string {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 }).format(v);
}
function duration(days: number): string {
  if (days <= 0) return "acabou";
  const h = days * 24;
  if (h < 1) return "menos de 1h";
  if (days < 1) return `~${Math.round(h)}h`;
  const d = Math.floor(days);
  return `~${d} ${d === 1 ? "dia" : "dias"}`;
}
function platName(p: string) {
  return p === "google" ? "Google" : "Meta";
}
function trunc(s: string, n: number) {
  return s.length > n ? s.slice(0, n - 1) + "…" : s;
}

// ---------- motivos das campanhas ----------
const GOOGLE_REASON: Record<string, { emoji: string; text: string }> = {
  AD_GROUP_ADS_DISAPPROVED: { emoji: "⛔", text: "anúncios reprovados" },
  AD_GROUP_ADS_NOT_ELIGIBLE: { emoji: "⛔", text: "anúncios não elegíveis" },
  NO_ADS: { emoji: "⚠️", text: "sem anúncios elegíveis" },
  NO_AD_GROUPS: { emoji: "⚠️", text: "sem anúncios elegíveis" },
  NO_ELIGIBLE_AD_GROUPS: { emoji: "⚠️", text: "sem anúncios elegíveis" },
  CONVERSION_ACTION_MISSING: { emoji: "⚠️", text: "conversões não configuradas" },
  CONVERSION_TRACKING_MISSING: { emoji: "⚠️", text: "conversões não configuradas" },
  LOW_QUALITY_LANDING_PAGE: { emoji: "⚠️", text: "página de destino ruim" },
  MERCHANT_CENTER_ACCOUNT_SUSPENDED: { emoji: "⛔", text: "Merchant Center suspenso" },
  PRODUCT_FEED_HAS_NO_PRODUCTS: { emoji: "⚠️", text: "feed sem produtos" },
  BIDDING_STRATEGY_MISCONFIGURED: { emoji: "⚠️", text: "estratégia de lance inválida" },
  BUDGET_MISCONFIGURED: { emoji: "⚠️", text: "orçamento inválido" },
  APP_NOT_RELEASED: { emoji: "⚠️", text: "app indisponível" },
  MOBILE_APP_NO_LONGER_AVAILABLE: { emoji: "⚠️", text: "app indisponível" },
  STORE_REMOVED: { emoji: "⛔", text: "loja removida" },
  CAMPAIGN_REMOVED: { emoji: "⚠️", text: "campanha removida" },
  CAMPAIGN_ENDED: { emoji: "⚠️", text: "campanha encerrada" },
};
const GOOGLE_STATUS: Record<string, { emoji: string; text: string }> = {
  NOT_ELIGIBLE: { emoji: "⛔", text: "não elegível" },
  MISCONFIGURED: { emoji: "⚠️", text: "configuração inválida" },
  PENDING: { emoji: "⏳", text: "pendente" },
  ENDED: { emoji: "⚠️", text: "encerrada" },
};
function streakText(c: any): string | null {
  const n = Number(c?.zero_days_streak);
  if (!Number.isFinite(n) || n <= 0) return null;
  if (n >= 10) return "10+ dias";
  return `${n} ${n === 1 ? "dia" : "dias"}`;
}
// mesmo critério do alerta de campanhas atual
function campaignIssue(platform: string, c: any): { emoji: string; text: string } | null {
  if (platform === "meta") {
    if (c?.data_unavailable === true) return null;
    const zero = Number(c?.cost ?? 0) === 0 && Number(c?.impressions ?? 0) === 0;
    if (!zero) return null;
    const s = streakText(c);
    return { emoji: "💤", text: s ? `sem gasto há ${s}` : "sem gasto hoje" };
  }
  const reasons: string[] = Array.isArray(c?.primary_status_reasons) ? c.primary_status_reasons : [];
  for (const r of reasons) if (GOOGLE_REASON[r]) return GOOGLE_REASON[r];
  const ps = typeof c?.primary_status === "string" ? c.primary_status : null;
  if (ps && GOOGLE_STATUS[ps]) return GOOGLE_STATUS[ps];
  const zero2d = Number(c?.cost_2d ?? c?.cost ?? 0) === 0 && Number(c?.impressions_2d ?? c?.impressions ?? 0) === 0;
  if (!zero2d) return null;
  const s = streakText(c);
  return { emoji: "💤", text: s ? `sem veicular há ${s}` : "sem veicular" };
}

// ---------- Discord ----------
async function discord(token: string, path: string, body: unknown) {
  const r = await fetch(`https://discord.com/api/v10${path}`, {
    method: "POST",
    headers: { Authorization: `Bot ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const text = await r.text();
  let json: any = null;
  try { json = JSON.parse(text); } catch (_) { /* ignore */ }
  return { ok: r.ok, status: r.status, json, text };
}

// mesma rotina do alerta de campanhas: atualiza as revisões antes de ler os snapshots
async function refreshReviews(supabase: any, supabaseUrl: string, serviceKey: string, today: string) {
  const { data: accounts } = await supabase
    .from("client_accounts")
    .select("client_id, platform, clients!inner(status)")
    .eq("status", "active")
    .neq("account_id", "")
    .not("account_id", "is", null)
    .eq("clients.status", "active");
  const meta = [...new Set((accounts ?? []).filter((a: any) => a.platform === "meta").map((a: any) => a.client_id))];
  const google = [...new Set((accounts ?? []).filter((a: any) => a.platform === "google").map((a: any) => a.client_id))];
  const headers = { Authorization: `Bearer ${serviceKey}`, apikey: serviceKey, "Content-Type": "application/json" };
  const call = (fn: string, ids: string[]) =>
    ids.length === 0
      ? Promise.resolve({ ok: true, skipped: true })
      : fetch(`${supabaseUrl}/functions/v1/${fn}`, {
          method: "POST",
          headers,
          body: JSON.stringify({ clientIds: ids, reviewDate: today, source: "automatic" }),
          signal: AbortSignal.timeout(240000),
        }).then((r) => ({ ok: r.ok, status: r.status })).catch((e) => ({ ok: false, error: String(e?.message ?? e) }));
  const [m, g] = await Promise.all([call("unified-meta-review", meta), call("daily-google-review", google)]);
  return { meta: m, google: g, meta_clients: meta.length, google_clients: google.length };
}

type Item = {
  key: string; // account uuid
  client_id: string;
  company: string;
  platform: string;
  account_ext_id: string;
  sev: Sev;
  kinds: string[]; // para o 🆕: "saldo" | "conta" | "campanha:<nome>"
  line: string; // linha curta do canal
  isNew: boolean;
  card: {
    prepay: boolean;
    saldo: number | null;
    days: number | null;
    zeroSince: string | null;
    daily: number;
    situation: string;
    campaigns: { name: string; emoji: string; text: string }[];
    activeCount: number;
    cause: string | null;
  };
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  const json = (b: unknown, status = 200) =>
    new Response(JSON.stringify(b), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

  try {
    let body: any = {};
    try { body = await req.json(); } catch (_) { /* corpo vazio = execução normal */ }
    const isTest = body?.test === true;
    const dryRun = body?.dryRun === true;
    const doRefresh = body?.refresh !== false;

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, serviceKey);
    const token = Deno.env.get("DISCORD_TOKEN");
    // Teste: canal próprio se existir; senão o canal oficial dos alertas (sempre marcado TESTE e sem @everyone).
    const channelId = (isTest ? Deno.env.get("DISCORD_HEALTH_TEST_CHANNEL_ID") : null) || Deno.env.get("DISCORD_LOW_BALANCE_CHANNEL_ID");
    if (!dryRun && (!token || !channelId)) {
      return json({ error: isTest ? "DISCORD_HEALTH_TEST_CHANNEL_ID não configurado" : "Canal/token do Discord não configurado" }, 500);
    }

    const today = todayBR();
    const refresh = doRefresh ? await refreshReviews(supabase, supabaseUrl, serviceKey, today) : { skipped: true };

    // ---- contas ativas de clientes ativos ----
    const { data: accounts, error: accErr } = await supabase
      .from("client_accounts")
      .select("id, client_id, platform, account_id, account_name, saldo_restante, is_prepay_account, clients!inner(company_name, status)")
      .eq("status", "active")
      .in("platform", ["meta", "google"])
      .eq("clients.status", "active");
    if (accErr) throw accErr;
    const accById = new Map<string, any>((accounts ?? []).map((a: any) => [a.id, a]));
    const totalClients = new Set((accounts ?? []).map((a: any) => a.client_id)).size;

    // gasto diário de referência (Meta: diário atual; Google: média ponderada, senão diário atual)
    const accIds = (accounts ?? []).map((a: any) => a.id);
    const { data: reviews } = await supabase
      .from("budget_reviews")
      .select("account_id, daily_budget_current, last_five_days_spent, total_spent, review_date, updated_at")
      .in("account_id", accIds)
      .gte("review_date", new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10))
      .order("review_date", { ascending: false })
      .order("updated_at", { ascending: false });
    // Quando as campanhas param (ex.: saldo quase zerando), o diário atual da Meta vira 0 e não dá pra
    // calcular quanto o saldo dura. Aí usamos a média de gasto do mês (gasto até ontem ÷ dias que já passaram).
    const daysElapsed = Math.max(1, brazilNow().getDate() - 1);
    const dailyBy = new Map<string, number>();
    const monthAvgBy = new Map<string, number>();
    for (const r of reviews ?? []) {
      const acc = accById.get(r.account_id);
      if (!monthAvgBy.has(r.account_id) && r.review_date === today) {
        const avg = (Number(r.total_spent) || 0) / daysElapsed;
        if (avg > 0) monthAvgBy.set(r.account_id, avg);
      }
      if (dailyBy.has(r.account_id)) continue;
      const v = acc?.platform === "google"
        ? Number(r.last_five_days_spent) || Number(r.daily_budget_current) || 0
        : Number(r.daily_budget_current) || 0;
      if (v > 0) dailyBy.set(r.account_id, v);
    }
    for (const [id, avg] of monthAvgBy) if (!dailyBy.has(id)) dailyBy.set(id, avg);

    // há quanto tempo está zerada (histórico do alerta de saldo atual)
    const { data: lbHist } = await supabase
      .from("low_balance_alerts")
      .select("account_id, saldo, sent_at")
      .gte("sent_at", new Date(Date.now() - 45 * 86400000).toISOString())
      .order("sent_at", { ascending: true });
    const zeroSinceBy = new Map<string, string | null>();
    for (const h of lbHist ?? []) {
      if (Number(h.saldo) <= 0) {
        if (!zeroSinceBy.get(h.account_id)) zeroSinceBy.set(h.account_id, h.sent_at);
      } else zeroSinceBy.set(h.account_id, null);
    }

    // ---- snapshots de campanhas de hoje (só os atualizados há ≤30 min, igual ao alerta atual) ----
    const { data: snaps, error: snapErr } = await supabase
      .from("campaign_health")
      .select("client_id, account_id, platform, active_campaigns_count, unserved_campaigns_count, campaigns_detailed, updated_at")
      .eq("snapshot_date", today)
      .eq("has_account", true);
    if (snapErr) throw snapErr;
    const now = Date.now();
    const staleSkipped: string[] = [];
    const snapBy = new Map<string, any>();
    for (const s of snaps ?? []) {
      const fresh = s.updated_at && now - new Date(s.updated_at).getTime() <= FRESH_WINDOW_MS;
      if (!fresh) { if (Number(s.unserved_campaigns_count) > 0) staleSkipped.push(s.account_id); continue; }
      snapBy.set(s.account_id, s);
    }

    // ---- monta os itens por conta ----
    const items: Item[] = [];
    for (const acc of accounts ?? []) {
      const company = acc.clients?.company_name ?? "Cliente";
      const prepay = acc.is_prepay_account === true && acc.saldo_restante !== null && acc.saldo_restante !== undefined;
      const saldo = prepay ? Number(acc.saldo_restante) : null;
      const daily = dailyBy.get(acc.id) ?? 0;
      let days: number | null = null;
      if (prepay && saldo !== null) days = saldo <= 0 ? 0 : daily > 0 ? saldo / daily : null;
      const lowBalance = prepay && saldo !== null && (saldo <= 0 || (days !== null && days <= LOW_BALANCE_DAYS));

      const snap = snapBy.get(acc.id);
      const campaigns: { name: string; emoji: string; text: string }[] = [];
      if (snap) {
        for (const c of Array.isArray(snap.campaigns_detailed) ? snap.campaigns_detailed : []) {
          const issue = campaignIssue(acc.platform, c);
          if (issue) campaigns.push({ name: String(c?.name ?? "Sem nome"), ...issue });
        }
      }
      const activeCount = Number(snap?.active_campaigns_count ?? 0);
      if (!lowBalance && campaigns.length === 0) continue;

      const zeroSinceIso = saldo !== null && saldo <= 0 ? zeroSinceBy.get(acc.id) ?? null : null;
      const zeroDays = zeroSinceIso ? Math.floor((now - new Date(zeroSinceIso).getTime()) / 86400000) : 0;
      const allStopped = activeCount >= 2 && campaigns.length >= activeCount;

      let sev: Sev;
      let line: string;
      let situation: string;
      let cause: string | null = null;
      const kinds: string[] = [];
      const campCountTxt = `${campaigns.length} de ${activeCount || campaigns.length}`;

      if (prepay && saldo !== null && saldo <= 0) {
        sev = "red";
        kinds.push("saldo");
        situation = zeroDays >= 1 ? `zerada há ${zeroDays} ${zeroDays === 1 ? "dia" : "dias"}` : "saldo acabou";
        line = zeroDays >= 1 ? `sem saldo há ${zeroDays} ${zeroDays === 1 ? "dia" : "dias"}` : "saldo acabou";
        if (campaigns.length > 0) cause = "as campanhas pararam por falta de saldo";
      } else if (allStopped) {
        sev = "orange";
        kinds.push("conta");
        situation = "conta toda parada";
        line = `conta toda parada (${campCountTxt})`;
        cause = "todas pararam juntas: confira pagamento ou bloqueio da conta";
      } else if (lowBalance && days !== null && days < 1) {
        sev = "orange";
        kinds.push("saldo");
        situation = `acaba em ${duration(days)}`;
        line = `saldo acaba em ${duration(days)}`;
        if (campaigns.length > 0) cause = "campanhas paradas: provável efeito do saldo baixo";
      } else if (lowBalance) {
        sev = "yellow";
        kinds.push("saldo");
        situation = `dura ${duration(days ?? 0)}`;
        line = `saldo dura ${duration(days ?? 0)}` + (campaigns.length ? ` · ${campaigns.length} campanha${campaigns.length > 1 ? "s" : ""} parada${campaigns.length > 1 ? "s" : ""}` : "");
      } else {
        sev = "yellow";
        situation = "normal";
        const first = campaigns[0];
        line = campaigns.length === 1
          ? `1 campanha: ${first.text}`
          : `${campaigns.length} campanhas com problema`;
      }
      for (const c of campaigns) kinds.push(`campanha:${c.name}`);

      items.push({
        key: acc.id,
        client_id: acc.client_id,
        company,
        platform: acc.platform,
        account_ext_id: String(acc.account_id ?? ""),
        sev,
        kinds,
        line,
        isNew: false,
        card: { prepay, saldo, days, zeroSince: zeroSinceIso, daily, situation, campaigns, activeCount, cause },
      });
    }

    // ---- 🆕: compara com o último relatório (não de teste); sem histórico, usa os alertas antigos ----
    const { data: prev } = await supabase
      .from("account_health_reports")
      .select("items, sent_at")
      .eq("is_test", false)
      .order("sent_at", { ascending: false })
      .limit(1);
    const prevKinds = new Set<string>();
    if (prev && prev.length > 0) {
      for (const it of (prev[0].items as any[]) ?? []) for (const k of it.kinds ?? []) prevKinds.add(`${it.key}|${k}`);
    } else {
      const lastLb = (lbHist ?? []).reduce((m: string | null, h: any) => (!m || h.sent_at > m ? h.sent_at : m), null);
      for (const h of lbHist ?? []) if (h.sent_at === lastLb) prevKinds.add(`${h.account_id}|saldo`);
      const yesterday = new Date(new Date(today + "T12:00:00Z").getTime() - 86400000).toISOString().slice(0, 10);
      const { data: chA } = await supabase
        .from("campaign_health_alerts")
        .select("account_id, snapshot_date")
        .in("snapshot_date", [today, yesterday]);
      const legacyCamp = new Set((chA ?? []).map((r: any) => r.account_id));
      for (const it of items) {
        if (legacyCamp.has(it.key)) for (const k of it.kinds) if (k !== "saldo") prevKinds.add(`${it.key}|${k}`);
      }
    }
    for (const it of items) it.isNew = it.kinds.some((k) => !prevKinds.has(`${it.key}|${k}`));

    items.sort((a, b) => SEV_ORDER[a.sev] - SEV_ORDER[b.sev] || a.company.localeCompare(b.company, "pt-BR"));

    // ---- mensagem principal ----
    const stamp = stampBR();
    const clientsWithIssue = new Set(items.map((i) => i.client_id)).size;
    const okCount = Math.max(0, totalClients - clientsWithIssue);
    const NEW = " 🆕";
    let desc = "";
    let shown = 0;
    for (const it of items) {
      const l = `${DOT[it.sev]} **${it.company}** · ${platName(it.platform)} · ${it.line}${it.isNew ? NEW : ""}\n`;
      if (desc.length + l.length > 3600) break;
      desc += l;
      shown++;
    }
    if (shown < items.length) desc += `… e mais ${items.length - shown} na thread\n`;
    if (items.length === 0) desc = "✅ Tudo certo: nenhuma conta sem saldo e nenhuma campanha parada.";

    const topSev: Sev | null = items.length ? items[0].sev : null;
    const mainEmbed = {
      title: `🩺 Saúde das contas · ${stamp}`,
      description: (items.length ? `${clientsWithIssue} ${clientsWithIssue === 1 ? "cliente precisa" : "clientes precisam"} de atenção · ${okCount} ok\n\n` : "") + desc.trim(),
      color: topSev ? COLOR[topSev] : 0x23a55a,
      footer: { text: items.length ? "Detalhes por cliente na thread abaixo" : "Muran · revisão automática" },
    };
    const anyNew = items.some((i) => i.isNew);
    const anyRed = items.some((i) => i.sev === "red");
    const mention = !isTest && items.length > 0 && (anyNew || anyRed);
    const mainPayload = {
      content: isTest ? "🧪 **TESTE** do novo relatório (os alertas oficiais continuam iguais)" : mention ? "@everyone" : "",
      embeds: [mainEmbed],
      components: [{
        type: 1,
        components: [{ type: 2, style: 5, label: "Abrir revisão no App", url: `${APP_URL}/revisao-diaria-avancada` }],
      }],
      allowed_mentions: { parse: mention ? ["everyone"] : [] },
    };

    // ---- cartões da thread ----
    const cards = items.map((it) => {
      const c = it.card;
      const fields: any[] = [];
      if (c.prepay && c.saldo !== null) {
        fields.push({ name: "Saldo", value: brl(c.saldo), inline: true });
        fields.push({
          name: c.saldo <= 0 ? "Situação" : "Dura",
          value: c.saldo <= 0 ? c.situation : c.days !== null ? duration(c.days) : "sem gasto diário",
          inline: true,
        });
      } else {
        fields.push({ name: "Saldo", value: "cartão", inline: true });
        fields.push({ name: it.card.situation === "normal" ? "Conta" : "Situação", value: c.situation, inline: true });
      }
      if (c.campaigns.length > 0) {
        const total = c.activeCount || c.campaigns.length;
        fields.push({ name: "Campanhas", value: `${c.campaigns.length} de ${total} com problema`, inline: true });
      } else if (c.daily > 0) {
        fields.push({ name: "Gasto/dia", value: brl0(c.daily), inline: true });
      }
      let description = "";
      if (c.cause) description += `↳ ${c.cause}\n`;
      // conta inteira parada ou sem saldo: não lista campanhas (o problema é a conta)
      const listCampaigns = c.campaigns.length > 0 && !(it.sev === "red" && c.cause) && !(c.situation === "conta toda parada");
      if (listCampaigns) {
        const rows = c.campaigns.slice(0, MAX_CAMPAIGN_ROWS).map((x) => `${x.emoji} ${trunc(x.name, 48)} · ${x.text}`);
        if (c.campaigns.length > MAX_CAMPAIGN_ROWS) rows.push(`+${c.campaigns.length - MAX_CAMPAIGN_ROWS} no App`);
        description += "```\n" + rows.join("\n") + "\n```";
      }
      const links: string[] = [];
      if (it.platform === "meta" && it.account_ext_id) {
        if (c.prepay) links.push(`[Recarregar na Meta](https://business.facebook.com/billing_hub/accounts/details?asset_id=${it.account_ext_id})`);
        links.push(`[Gerenciador](https://adsmanager.facebook.com/adsmanager/manage/campaigns?act=${it.account_ext_id})`);
      }
      links.push(`[Ver no App](${APP_URL}/revisao-diaria-avancada?clienteId=${it.client_id})`);
      description += (description ? "\n" : "") + links.join(" · ");
      return {
        title: `${it.company} · ${platName(it.platform)}${it.isNew ? NEW : ""}`,
        description: description.slice(0, 4000),
        color: COLOR[it.sev],
        fields,
      };
    });

    // agrupa os cartões em mensagens (máx. 10 embeds e ~5500 caracteres por mensagem)
    const batches: any[][] = [];
    let cur: any[] = [];
    let curLen = 0;
    for (const e of cards) {
      const len = JSON.stringify(e).length;
      if (cur.length >= 10 || curLen + len > 5500) { batches.push(cur); cur = []; curLen = 0; }
      cur.push(e);
      curLen += len;
    }
    if (cur.length) batches.push(cur);

    const summary = {
      date: today, clients_with_issue: clientsWithIssue, ok: okCount, items: items.length,
      red: items.filter((i) => i.sev === "red").length, orange: items.filter((i) => i.sev === "orange").length,
      yellow: items.filter((i) => i.sev === "yellow").length, any_new: anyNew, mention, stale_skipped: staleSkipped.length, refresh,
    };

    if (dryRun) return json({ ok: true, dryRun: true, summary, main: mainPayload, thread_batches: batches });

    // ---- envia ----
    const main = await discord(token!, `/channels/${channelId}/messages`, mainPayload);
    if (!main.ok) {
      await supabase.from("system_logs").insert({
        event_type: "account_health_report_error", message: "Falha ao enviar o relatório no Discord",
        details: { status: main.status, body: main.text.slice(0, 500), test: isTest },
      });
      return json({ error: "Discord API error", status: main.status, body: main.text }, 502);
    }
    const messageId = main.json?.id ?? null;

    let threadId: string | null = null;
    let threadError: string | null = null;
    if (messageId && cards.length > 0) {
      const th = await discord(token!, `/channels/${channelId}/messages/${messageId}/threads`, {
        name: `Detalhes · ${stamp}`,
        auto_archive_duration: 1440,
      });
      if (th.ok) {
        threadId = th.json?.id ?? null;
        for (const b of batches) {
          const r = await discord(token!, `/channels/${threadId}/messages`, { embeds: b, allowed_mentions: { parse: [] } });
          if (!r.ok) { threadError = `mensagem na thread: ${r.status} ${r.text.slice(0, 200)}`; break; }
        }
      } else {
        threadError = `criar thread: ${th.status} ${th.text.slice(0, 200)}`;
      }
    }

    await supabase.from("account_health_reports").insert({
      is_test: isTest, channel_id: channelId, message_id: messageId, thread_id: threadId,
      items: items.map((i) => ({ key: i.key, client_id: i.client_id, company: i.company, platform: i.platform, sev: i.sev, kinds: i.kinds, line: i.line, isNew: i.isNew })),
      summary: { ...summary, thread_error: threadError },
    });
    await supabase.from("system_logs").insert({
      event_type: "account_health_report",
      message: `Relatório de saúde enviado${isTest ? " (teste)" : ""}: ${items.length} contas`,
      details: { ...summary, message_id: messageId, thread_id: threadId, thread_error: threadError },
    });

    return json({ ok: true, test: isTest, summary, message_id: messageId, thread_id: threadId, thread_error: threadError });
  } catch (err) {
    console.error("account-health-report error:", err);
    return json({ error: String((err as Error).message ?? err) }, 500);
  }
});
