# B2B Website Contact, Social & Tech Stack Enricher (MCP Ready)

Ultra-fast, low-compute Apify Actor built for **AI agents (MCP)**, **Clay / n8n outbound workflows**, and **B2B lead enrichment**.

## What it extracts (per domain)
- **Primary & All Public Business Emails** (auto-scans homepage + `/contact`, filters out placeholders & `noreply`)
- **Detected SaaS & Marketing Tech Stack** (Shopify, HubSpot, Webflow, Next.js, Stripe, Intercom, Klaviyo, GA4, Calendly, Framer, WordPress, Cloudflare)
- **Social Links** (LinkedIn, X/Twitter, GitHub) & Website Title

## Why it wins on Apify Store
- **Pure HTTP (zero browser overhead)**: 20x cheaper compute than Puppeteer/Playwright scrapers, maximizing your 80% creator payout.
- **Pay-Per-Event Ready**: Emits `domain-enriched` charge events (`Actor.charge`) for autonomous AI agent usage via `mcp.apify.com`.

## 1-Minute Publish to Apify Store
1. Open Apify Console -> **Actors** -> **Create new** -> **Link Git repository**.
2. Paste this repository URL: `https://github.com/j60895241-commits/apify-b2b-contact-enricher`.
3. Click **Build**, then in **Publication -> Monetization** enable **Pay-Per-Event** (`domain-enriched`, e.g. `$0.005` per domain = `$5 / 1,000 domains`).
