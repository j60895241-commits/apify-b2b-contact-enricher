/**
 * B2B Website Contact, Social & Tech Stack Enricher (Apify Actor · MCP & Pay-Per-Event Ready)
 *
 * 设计理念：
 * - 纯轻量 HTTP 并发抓取（无需启动笨重的 Playwright/Chrome），算力成本趋近于 0，创作者 80% 净分成最大化！
 * - 自动兼容 Apify Pay-Per-Event (Actor.charge) 按条计费，便于 Claude / Cursor / n8n 等 AI Agent 通过 MCP 直接调用。
 */

const EMAIL_RE = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,12}/g;
const BAD_EMAIL_RE =
  /(noreply|no-reply|donotreply|example\.com|yourcompany\.com|yourdomain\.com|domain\.com|email\.com|company\.com|sentry\.io|wixpress|cloudflare|gravatar|wordpress|schema\.org|w3\.org|@2x|@3x|\.png|\.jpg|\.jpeg|\.svg|\.webp|\.gif|\.css|\.js|u003e|^you@|^name@|^test@|^john@doe|^jane@doe|^user@)/i;

const TECH_SIGNATURES = [
  { name: 'Shopify', re: /cdn\.shopify\.com|Shopify\.theme/i },
  { name: 'HubSpot', re: /js\.hs-scripts\.com|hsforms\.net|hubspot/i },
  { name: 'Webflow', re: /assets\.website-files\.com|webflow\.com/i },
  { name: 'Next.js', re: /_next\/static|__NEXT_DATA__/i },
  { name: 'WordPress', re: /wp-content\/|wp-includes\//i },
  { name: 'Stripe', re: /js\.stripe\.com|checkout\.stripe\.com/i },
  { name: 'Intercom', re: /widget\.intercom\.io|intercomSettings/i },
  { name: 'Klaviyo', re: /static\.klaviyo\.com/i },
  { name: 'Google Analytics 4', re: /gtag\/js\?id=G-|googletagmanager\.com/i },
  { name: 'Calendly', re: /assets\.calendly\.com|calendly\.com\//i },
  { name: 'Framer', re: /framerusercontent\.com|framer\.com/i },
  { name: 'Cloudflare', re: /challenges\.cloudflare\.com|cloudflareinsights/i },
];

function normalizeUrl(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  return /^https?:\/\//i.test(s) ? s.replace(/\/$/, '') : `https://${s.replace(/\/$/, '')}`;
}

async function fetchHtml(url, timeoutMs = 7000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      redirect: 'follow',
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; ApifyB2BEnricher/1.0)',
        Accept: 'text/html,application/xhtml+xml',
      },
    });
    if (!res.ok) return '';
    const ct = res.headers.get('content-type') || '';
    if (!ct.includes('text/html') && !ct.includes('text/plain')) return '';
    return (await res.text()).slice(0, 300000);
  } catch {
    return '';
  } finally {
    clearTimeout(timer);
  }
}

function extractTitle(html) {
  const m = html.match(/<title[^>]*>([^<]{1,160})<\/title>/i);
  return m ? m[1].replace(/\s+/g, ' ').trim() : '';
}

function extractSocials(html) {
  const find = (re) => {
    const m = html.match(re);
    return m ? m[0] : null;
  };
  return {
    linkedin: find(/https?:\/\/(www\.)?linkedin\.com\/(company|in)\/[a-zA-Z0-9_-]+/i),
    twitter: find(/https?:\/\/(www\.)?(twitter\.com|x\.com)\/[a-zA-Z0-9_]+/i),
    github: find(/https?:\/\/(www\.)?github\.com\/[a-zA-Z0-9_-]+/i),
  };
}

function detectTech(html) {
  return TECH_SIGNATURES.filter((sig) => sig.re.test(html)).map((sig) => sig.name);
}

function pickEmails(html, domain) {
  const matches = html.match(EMAIL_RE) || [];
  const cleaned = Array.from(
    new Set(matches.map((e) => e.trim().toLowerCase()).filter((e) => e.length <= 80 && !BAD_EMAIL_RE.test(e)))
  );
  const score = (e) => {
    let s = 0;
    const [local, dom] = e.split('@');
    if (domain && dom && (dom === domain || dom.endsWith('.' + domain))) s += 10;
    if (/^(hello|hi|contact|info|sales|team|growth|partners|business|founder)$/.test(local)) s += 5;
    return s;
  };
  cleaned.sort((a, b) => score(b) - score(a));
  return cleaned.slice(0, 5);
}

export async function enrichDomain(rawDomain, checkContactPage = true) {
  const url = normalizeUrl(rawDomain);
  if (!url) return null;
  let host = '';
  try {
    host = new URL(url).hostname.replace(/^www\./i, '').toLowerCase();
  } catch {
    return null;
  }

  let combinedHtml = await fetchHtml(url);
  const title = extractTitle(combinedHtml);
  let emails = pickEmails(combinedHtml, host);

  if (checkContactPage && emails.length === 0) {
    const contactHtml = await fetchHtml(`${url}/contact`);
    combinedHtml += '\n' + contactHtml;
    emails = pickEmails(combinedHtml, host);
  }

  const techStack = detectTech(combinedHtml);
  const socials = extractSocials(combinedHtml);

  return {
    domain: host,
    url,
    title,
    primaryEmail: emails[0] || null,
    allEmails: emails,
    techStack,
    socials,
    enrichedAt: new Date().toISOString(),
  };
}

async function run() {
  const isLocal = process.argv.includes('--local');
  if (isLocal) {
    const sample = ['ayautomate.com', 'yesoptimist.com', 'nogood.io'];
    const out = await Promise.all(sample.map((d) => enrichDomain(d, true)));
    console.log(JSON.stringify(out, null, 2));
    return;
  }

  const { Actor } = await import('apify');
  await Actor.init();

  const input = (await Actor.getInput()) || {};
  const domains = Array.isArray(input.domains) ? input.domains : [];
  const checkContactPage = input.checkContactPage !== false;
  const maxConcurrency = Math.max(1, Math.min(Number(input.maxConcurrency) || 15, 50));

  let idx = 0;
  async function worker() {
    while (idx < domains.length) {
      const current = domains[idx++];
      const record = await enrichDomain(current, checkContactPage);
      if (record) {
        await Actor.pushData(record);
        // 兼容 Apify Pay-Per-Event 按成功增强的域名数自动计费
        if (typeof Actor.charge === 'function') {
          try {
            await Actor.charge({ eventName: 'domain-enriched', count: 1 });
          } catch {
            // 若未开启 PPE 计费事件则静默跳过
          }
        }
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(maxConcurrency, domains.length) }, worker));
  await Actor.exit();
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
