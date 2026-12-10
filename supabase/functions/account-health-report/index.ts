// Relatório único de saúde das contas (saldo + campanhas) no Discord — pedido do Bruno em 10/12/2026.
// No canal: uma mensagem curta, uma linha por cliente, por gravidade. Na thread: um cartão por conta.
// Desde 10/12/2026 substitui check-low-balance-alerts + check-campaign-health-alerts no Discord.
// Agendamentos: account-health-report-09h-brt e -16h-brt. Os 4 agendamentos antigos ficaram DESATIVADOS
// (não apagados): para voltar, cron.alter_job(jobid, active := true) neles e desativar os dois novos.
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
// Padrão combinado com o Bruno (10/12/2026): Sem saldo 🔴 · Sem veiculação 🟠 · Saldo baixo 🟡 (< 5 dias) · Campanha parada 🟡
const LOW_BALANCE_DAYS = 5;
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
// tempo sempre no mesmo formato: "desde hoje", "há 1 dia", "há 5 dias", "há 10+ dias"
function sinceText(days: number): string {
  if (!Number.isFinite(days) || days <= 0) return "desde hoje";
  if (days >= 10) return "há 10+ dias";
  return `há ${days} ${days === 1 ? "dia" : "dias"}`;
}
function streakDays(c: any): number {
  const n = Number(c?.zero_days_streak);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}
type CampIssue = { emoji: string; motive: string; stopped: boolean; days: number };
// mesmo critério do alerta de campanhas atual; "parada" = não gastou / não veiculou
function campaignIssue(platform: string, c: any): CampIssue | null {
  if (platform === "meta") {
    if (c?.data_unavailable === true) return null;
    const zero = Number(c?.cost ?? 0) === 0 && Number(c?.impressions ?? 0) === 0;
    return zero ? { emoji: "💤", motive: "parada", stopped: true, days: streakDays(c) } : null;
  }
  const zero2d = Number(c?.cost_2d ?? c?.cost ?? 0) === 0 && Number(c?.impressions_2d ?? c?.impressions ?? 0) === 0;
  const reasons: string[] = Array.isArray(c?.primary_status_reasons) ? c.primary_status_reasons : [];
  for (const r of reasons) {
    if (GOOGLE_REASON[r]) return { emoji: GOOGLE_REASON[r].emoji, motive: GOOGLE_REASON[r].text, stopped: zero2d, days: streakDays(c) };
  }
  const ps = typeof c?.primary_status === "string" ? c.primary_status : null;
  if (ps && GOOGLE_STATUS[ps]) return { emoji: GOOGLE_STATUS[ps].emoji, motive: GOOGLE_STATUS[ps].text, stopped: zero2d, days: streakDays(c) };
  return zero2d ? { emoji: "💤", motive: "parada", stopped: true, days: streakDays(c) } : null;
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
    campaigns: ({ name: string } & CampIssue)[];
    activeCount: number;
    cause: string | null;
    status: string;
    statusDetail: string;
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
    // Gasto diário de referência = só o que está PROGRAMADO pra gastar (nada de estimativa):
    //  Meta: diário atual da revisão (soma dos conjuntos ativos); Google: média ponderada, senão diário atual.
    //  Meta com diário 0 = nenhum conjunto ativo = conta desativada pela equipe → não entra no relatório.
    const dailyBy = new Map<string, number>();
    const metaDailyToday = new Map<string, number>();
    for (const r of reviews ?? []) {
      const acc = accById.get(r.account_id);
      if (acc?.platform === "meta" && r.review_date === today && !metaDailyToday.has(r.account_id)) {
        metaDailyToday.set(r.account_id, Number(r.daily_budget_current) || 0);
      }
      if (dailyBy.has(r.account_id)) continue;
      const v = acc?.platform === "google"
        ? Number(r.last_five_days_spent) || Number(r.daily_budget_current) || 0
        : r.review_date === today ? Number(r.daily_budget_current) || 0 : 0;
      if (v > 0) dailyBy.set(r.account_id, v);
    }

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

    // "Sem saldo desde": o alerta antigo de saldo vai ser desligado, então a fonte principal passa a ser
    // o próprio relatório. Regra: a data só vale enquanto a conta aparece zerada em TODO relatório seguido;
    // se sumiu de um relatório (recarregou), a contagem recomeça.
    const { data: prevReports } = await supabase
      .from("account_health_reports")
      .select("items, sent_at")
      .eq("is_test", false)
      .gte("sent_at", new Date(Date.now() - 45 * 86400000).toISOString())
      .order("sent_at", { ascending: true });
    const repZero = new Map<string, string>();
    for (const r of prevReports ?? []) {
      const next = new Map<string, string>();
      for (const it of (r.items as any[]) ?? []) {
        if (it?.zero_since) next.set(it.key, repZero.get(it.key) ?? it.zero_since);
      }
      repZero.clear();
      for (const [k, v] of next) repZero.set(k, v);
    }
    const lastReportAt = prevReports && prevReports.length ? prevReports[prevReports.length - 1].sent_at : null;
    const lastLbAt = (lbHist ?? []).reduce((m: string | null, h: any) => (!m || h.sent_at > m ? h.sent_at : m), null);
    const lbIsFresher = !lastReportAt || (lastLbAt !== null && lastLbAt > lastReportAt);
    const zeroSinceFor = (key: string): string | null => {
      const fromLb = lbIsFresher ? zeroSinceBy.get(key) ?? null : null;
      const fromRep = repZero.get(key) ?? null;
      if (fromLb && fromRep) return fromLb < fromRep ? fromLb : fromRep;
      return fromRep ?? fromLb;
    };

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

    // ---- monta os itens por conta (um status por conta: o mais grave, que é a causa) ----
    const items: Item[] = [];
    for (const acc of accounts ?? []) {
      const company = acc.clients?.company_name ?? "Cliente";
      const prepay = acc.is_prepay_account === true && acc.saldo_restante !== null && acc.saldo_restante !== undefined;
      const saldo = prepay ? Number(acc.saldo_restante) : null;
      const daily = dailyBy.get(acc.id) ?? 0;
      let days: number | null = null;
      if (prepay && saldo !== null) days = saldo <= 0 ? 0 : daily > 0 ? saldo / daily : null;
      const noBalance = prepay && saldo !== null && saldo <= 0;
      const lowBalance = !noBalance && prepay && days !== null && days < LOW_BALANCE_DAYS;

      // Meta sem nada programado hoje (diário 0): campanhas desativadas pela equipe, saldo não está sendo usado.
      if (acc.platform === "meta" && metaDailyToday.has(acc.id) && (metaDailyToday.get(acc.id) ?? 0) <= 0) continue;

      const snap = snapBy.get(acc.id);
      const campaigns: ({ name: string } & CampIssue)[] = [];
      if (snap) {
        for (const c of Array.isArray(snap.campaigns_detailed) ? snap.campaigns_detailed : []) {
          const issue = campaignIssue(acc.platform, c);
          if (issue) campaigns.push({ name: String(c?.name ?? "Sem nome"), ...issue });
        }
      }
      if (!noBalance && !lowBalance && campaigns.length === 0) continue;

      const activeCount = Number(snap?.active_campaigns_count ?? 0) || campaigns.length;
      const stopped = campaigns.filter((c) => c.stopped);
      const ofTotal = `${stopped.length} de ${activeCount}`;
      const allStopped = activeCount >= 2 && stopped.length >= activeCount;

      const zeroSinceIso = noBalance ? zeroSinceFor(acc.id) : null;
      const zeroDays = zeroSinceIso ? Math.floor((now - new Date(zeroSinceIso).getTime()) / 86400000) : 0;

      let sev: Sev;
      let status: string;
      let statusDetail: string;
      let line: string;
      let cause: string | null = null;
      const kinds: string[] = [];

      if (noBalance) {
        sev = "red";
        status = "Sem saldo";
        statusDetail = sinceText(zeroDays);
        line = `Sem saldo · ${statusDetail}`;
        kinds.push("saldo");
        if (stopped.length > 0) cause = "saldo zerado: as campanhas não veiculam até recarregar";
      } else if (allStopped) {
        sev = "orange";
        status = "Sem veiculação";
        const since = Math.min(...stopped.map((c) => c.days));
        statusDetail = sinceText(since);
        line = `Sem veiculação · ${ofTotal} campanhas · ${statusDetail}`;
        kinds.push("conta");
        cause = "todas as campanhas ativas pararam juntas: confira pagamento ou bloqueio da conta";
      } else if (lowBalance) {
        sev = "yellow";
        status = "Saldo baixo";
        statusDetail = `dura ${duration(days ?? 0)}`;
        line = `Saldo baixo · ${brl(saldo ?? 0)} · ${statusDetail}`;
        kinds.push("saldo");
      } else {
        sev = "yellow";
        // Google às vezes aponta erro (ex.: conversão não configurada) com a campanha ainda gastando:
        // aí não é "parada", é alerta. Só nesse caso o status muda.
        const n = stopped.length || campaigns.length;
        status = stopped.length
          ? (n === 1 ? "Campanha parada" : "Campanhas paradas")
          : (n === 1 ? "Campanha com alerta" : "Campanhas com alerta");
        const since = Math.max(...(stopped.length ? stopped : campaigns).map((c) => c.days));
        statusDetail = sinceText(since);
        line = `${status} · ${stopped.length ? ofTotal : `${campaigns.length} de ${activeCount}`} · ${statusDetail}`;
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
        card: { prepay, saldo, days, zeroSince: zeroSinceIso, daily, situation: status, campaigns, activeCount, cause, status, statusDetail },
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

    // ordem: gravidade → no amarelo, Saldo baixo (o que acaba antes primeiro) e depois campanhas → nome
    const statusRank = (i: Item) => (i.card.status === "Saldo baixo" ? 0 : 1);
    const daysKey = (i: Item) => (i.card.status === "Saldo baixo" ? i.card.days ?? 99 : 99);
    items.sort((a, b) =>
      SEV_ORDER[a.sev] - SEV_ORDER[b.sev] ||
      statusRank(a) - statusRank(b) ||
      daysKey(a) - daysKey(b) ||
      a.company.localeCompare(b.company, "pt-BR"));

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
      content: isTest ? "🧪 **TESTE** do relatório de saúde das contas" : mention ? "@everyone" : "",
      embeds: [mainEmbed],
      components: [{
        type: 1,
        components: [{ type: 2, style: 5, label: "Abrir revisão no App", url: `${APP_URL}/revisao-diaria-avancada` }],
      }],
      allowed_mentions: { parse: mention ? ["everyone"] : [] },
    };

    // ---- cartões da thread: sempre Saldo | Status | Campanhas, nessa ordem ----
    const cards = items.map((it) => {
      const c = it.card;
      const stoppedN = c.campaigns.filter((x) => x.stopped).length;
      const fields = [
        { name: "Saldo", value: c.prepay && c.saldo !== null ? brl(c.saldo) : "cartão", inline: true },
        { name: "Status", value: `${c.status}\n${c.statusDetail}`, inline: true },
        {
          name: "Campanhas",
          value: c.campaigns.length === 0
            ? "nenhuma parada"
            : stoppedN > 0 ? `${stoppedN} de ${c.activeCount} ${stoppedN === 1 ? "parada" : "paradas"}` : `${c.campaigns.length} com alerta`,
          inline: true,
        },
      ];
      let description = "";
      if (c.cause) description += `↳ ${c.cause}\n`;
      // sem saldo ou sem veiculação: não lista campanhas (o problema é a conta)
      const listCampaigns = c.campaigns.length > 0 && c.status !== "Sem saldo" && c.status !== "Sem veiculação";
      if (listCampaigns) {
        const rows = c.campaigns.slice(0, MAX_CAMPAIGN_ROWS).map((x) => `${x.emoji} ${trunc(x.name, 44)} · ${x.motive} · ${sinceText(x.days)}`);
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
      items: items.map((i) => ({
        key: i.key, client_id: i.client_id, company: i.company, platform: i.platform, sev: i.sev,
        kinds: i.kinds, line: i.line, isNew: i.isNew,
        zero_since: i.card.status === "Sem saldo" ? (i.card.zeroSince ?? new Date().toISOString()) : null,
      })),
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
