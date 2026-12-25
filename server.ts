import express, { Request, Response } from 'express';
import { createServer as createViteServer } from 'vite';
import path from 'path';
import dotenv from 'dotenv';
import { fileURLToPath } from 'url';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = parseInt(process.env.PORT || '3000', 10);

app.use(express.json());

// ============================================================================
// AMAZON SELLING PARTNER API (SP-API) - SECURE SERVER-SIDE PROXY
// STRICT SECURITY & PRIVACY CONTROLS:
// 1. Credentials (LWA Client Secret, Refresh Token, AWS keys) are strictly
//    read from process.env and NEVER exposed to the frontend or browser storage.
// 2. Minimum Permissions: Strictly Read-Only Pricing (pricing/v0/competitivePrice).
// 3. ZERO Write Operations: No endpoints exist for listing, pricing, inventory,
//    or account changes.
// 4. Restricted to Amazon Saudi Arabia Marketplace (A17E79C6D8DWNP).
// ============================================================================

const AMAZON_MARKETPLACE_ID_SA = 'A17E79C6D8DWNP';
const SP_API_EU_ENDPOINT = 'https://sellingpartnerapi-eu.amazon.com';
const LWA_TOKEN_ENDPOINT = 'https://api.amazon.com/auth/o2/token';

// In-memory cache for LWA access token (never sent to client)
let cachedLwaToken: { token: string; expiresAt: number } | null = null;

/**
 * Server-side exchange of LWA refresh token for short-lived access token.
 * Secrets never leave server memory.
 */
async function getLwaAccessToken(): Promise<string> {
  const clientId = process.env.SP_API_LWA_CLIENT_ID;
  const clientSecret = process.env.SP_API_LWA_CLIENT_SECRET;
  const refreshToken = process.env.SP_API_REFRESH_TOKEN;

  if (!clientId || !clientSecret || !refreshToken) {
    throw new Error('SP-API credentials are not configured in server environment');
  }

  // Return cached token if valid for at least another 60 seconds
  const now = Date.now();
  if (cachedLwaToken && cachedLwaToken.expiresAt > now + 60000) {
    return cachedLwaToken.token;
  }

  const params = new URLSearchParams({
    grant_type: 'refresh_token',
    refresh_token: refreshToken,
    client_id: clientId,
    client_secret: clientSecret,
  });

  const response = await fetch(LWA_TOKEN_ENDPOINT, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
    },
    body: params.toString(),
  });

  if (!response.ok) {
    // Sanitize error - do not log or return secrets
    throw new Error(`LWA authorization failed with status ${response.status}`);
  }

  const data = (await response.json()) as { access_token: string; expires_in: number };
  cachedLwaToken = {
    token: data.access_token,
    expiresAt: now + (data.expires_in || 3600) * 1000,
  };

  return data.access_token;
}

/**
 * 1. GET /api/amazon/status
 * Returns sanitized configuration status of Amazon SP-API.
 * Never outputs client secret, refresh token, or AWS credentials.
 */
app.get('/api/amazon/status', (_req: Request, res: Response) => {
  const hasClientId = !!process.env.SP_API_LWA_CLIENT_ID;
  const hasClientSecret = !!process.env.SP_API_LWA_CLIENT_SECRET;
  const hasRefreshToken = !!process.env.SP_API_REFRESH_TOKEN;
  const isConfigured = hasClientId && hasClientSecret && hasRefreshToken;

  const missingFields: string[] = [];
  if (!hasClientId) missingFields.push('SP_API_LWA_CLIENT_ID');
  if (!hasClientSecret) missingFields.push('SP_API_LWA_CLIENT_SECRET');
  if (!hasRefreshToken) missingFields.push('SP_API_REFRESH_TOKEN');

  res.json({
    configured: isConfigured,
    marketplaceId: AMAZON_MARKETPLACE_ID_SA,
    marketplaceName: 'Amazon Saudi Arabia (amazon.sa)',
    region: 'eu-west-1',
    endpoint: SP_API_EU_ENDPOINT,
    readOnly: true,
    supportedRoles: ['Pricing (Product Listing & Offers)'],
    prohibitedOperations: [
      'Listings Write / Create',
      'Price Update / Feeds',
      'Inventory Mutate / FBA Feeds',
      'Order Changes / Account Edits',
    ],
    status: isConfigured
      ? 'Configured & Secured (Read-Only Pricing Active)'
      : 'Awaiting Server Environment Secrets',
    missingFields,
  });
});

/**
 * 2. POST /api/amazon/pricing
 * Strictly READ-ONLY endpoint to fetch authorized competitive pricing from Amazon.sa.
 * Does NOT perform any price changes, listing changes, inventory changes, or mutations.
 */
app.post('/api/amazon/pricing', async (req: Request, res: Response): Promise<void> => {
  try {
    const { asins } = req.body;

    if (!asins || !Array.isArray(asins) || asins.length === 0) {
      res.status(400).json({
        success: false,
        error: 'Invalid request: asins array required (max 20 ASINs per batch).',
      });
      return;
    }

    // Sanitize and limit batch size to 20 (SP-API rate limit compliance)
    const validAsins = asins
      .filter((a): a is string => typeof a === 'string' && /^[A-Z0-9]{10}$/i.test(a.trim()))
      .slice(0, 20)
      .map((a) => a.trim().toUpperCase());

    if (validAsins.length === 0) {
      res.status(400).json({
        success: false,
        error: 'No valid 10-character Amazon ASINs provided.',
      });
      return;
    }

    // Check server configuration
    const hasClientId = !!process.env.SP_API_LWA_CLIENT_ID;
    const hasClientSecret = !!process.env.SP_API_LWA_CLIENT_SECRET;
    const hasRefreshToken = !!process.env.SP_API_REFRESH_TOKEN;

    if (!hasClientId || !hasClientSecret || !hasRefreshToken) {
      res.status(503).json({
        success: false,
        configured: false,
        error:
          'Amazon SP-API credentials are not configured in server environment. Please set SP_API_LWA_CLIENT_ID, SP_API_LWA_CLIENT_SECRET, and SP_API_REFRESH_TOKEN as environment variables.',
      });
      return;
    }

    // Obtain access token server-side
    const accessToken = await getLwaAccessToken();

    // Call SP-API Pricing competitive pricing endpoint (strictly GET)
    // Ref: /products/pricing/v0/competitivePrice
    const url = new URL(`${SP_API_EU_ENDPOINT}/products/pricing/v0/competitivePrice`);
    url.searchParams.append('MarketplaceId', AMAZON_MARKETPLACE_ID_SA);
    url.searchParams.append('ItemType', 'Asin');
    validAsins.forEach((asin) => url.searchParams.append('Asins', asin));

    const spApiResponse = await fetch(url.toString(), {
      method: 'GET',
      headers: {
        'x-amz-access-token': accessToken,
        'user-agent': 'AmazonSAPricingRadar/1.0 (Language=Node.js)',
        Accept: 'application/json',
      },
    });

    if (!spApiResponse.ok) {
      const errorText = await spApiResponse.text();
      res.status(spApiResponse.status).json({
        success: false,
        error: `Amazon SP-API returned HTTP ${spApiResponse.status}`,
        details: errorText.slice(0, 300),
      });
      return;
    }

    const payload = (await spApiResponse.json()) as any;

    // Sanitize response: only return competitive pricing data
    const results = (payload?.payload || []).map((item: any) => {
      const asin = item.ASIN || item.asin;
      const status = item.status;
      const product = item.Product;
      const competitivePricing = product?.CompetitivePricing;
      const competitivePrices = competitivePricing?.CompetitivePrices || [];
      const numberOfOfferListings = competitivePricing?.NumberOfOfferListings || [];

      // Extract Buy Box competitive price (BelongsToRequester = false/true)
      const buyBoxEntry = competitivePrices.find(
        (p: any) => p.CompetitivePriceId === '1' || p.condition === 'New'
      );
      const buyBoxPrice = buyBoxEntry?.Price?.LandedPrice?.Amount
        ? parseFloat(buyBoxEntry.Price.LandedPrice.Amount)
        : null;

      // Extract Lowest Offer price
      const lowestOffer = competitivePrices[0]?.Price?.LandedPrice?.Amount
        ? parseFloat(competitivePrices[0].Price.LandedPrice.Amount)
        : buyBoxPrice;

      return {
        asin,
        status,
        buyBoxPrice,
        lowestPrice: lowestOffer,
        numberOfOffers: numberOfOfferListings.length,
        currency: 'SAR',
        marketplaceId: AMAZON_MARKETPLACE_ID_SA,
      };
    });

    res.json({
      success: true,
      readOnly: true,
      marketplaceId: AMAZON_MARKETPLACE_ID_SA,
      itemCount: results.length,
      data: results,
    });
  } catch (err: any) {
    // Ensure no secrets are leaked in error responses
    res.status(500).json({
      success: false,
      error: 'Failed to query Amazon SP-API competitive pricing: ' + (err.message || 'Unknown error'),
    });
  }
});

// ============================================================================
// AMAZON PRODUCT IMAGE LOOKUP (READ-ONLY PUBLIC CATALOG THUMBNAILS)
// Fetches product thumbnail images from Amazon.sa (with Amazon.com fallback)
// using ASIN, SKU, or Product Title, with in-memory caching.
// ============================================================================

interface CachedAmazonImage {
  imageUrl: string | null;
  asin: string | null;
  source: string | null;
  expiresAt: number;
}

const amazonImageCache = new Map<string, CachedAmazonImage>();
const inflightImageLookups = new Map<string, Promise<CachedAmazonImage>>();

const USER_AGENTS = [
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15',
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36',
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:128.0) Gecko/20100101 Firefox/128.0',
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
];

// Session cookie jar per Amazon domain prevents repeated bot challenges across valid searches
const amazonCookieJars: Record<string, string> = {};
let saQueueTail: Promise<void> = Promise.resolve();

function updateCookieJar(domain: string, res: globalThis.Response): void {
  const getSetCookie = (res.headers as any).getSetCookie;
  const setCookies: string[] = typeof getSetCookie === 'function' ? getSetCookie.call(res.headers) : [];
  if (!setCookies || setCookies.length === 0) return;

  const map = new Map<string, string>();
  const existing = amazonCookieJars[domain] || '';
  for (const pair of existing.split('; ').filter(Boolean)) {
    const idx = pair.indexOf('=');
    if (idx > 0) map.set(pair.slice(0, idx), pair.slice(idx + 1));
  }
  for (const line of setCookies) {
    const kv = line.split(';')[0];
    const idx = kv.indexOf('=');
    if (idx > 0) {
      const k = kv.slice(0, idx).trim();
      const v = kv.slice(idx + 1).trim();
      if (k && v !== '-') map.set(k, v);
    }
  }
  amazonCookieJars[domain] = Array.from(map.entries())
    .map(([k, v]) => `${k}=${v}`)
    .join('; ');
}

function normalizeProductText(str: string): string {
  return (str || '')
    .toLowerCase()
    .replace(/(\d+(?:\.\d+)?)\s*(?:litres?|liters?|ltrs?|ltr)\b/g, '$1l')
    .replace(/(\d+(?:\.\d+)?)\s*(?:kilograms?|kgs?|kilo)\b/g, '$1kg')
    .replace(/(\d+(?:\.\d+)?)\s*(?:grams?|gms?|gm)\b/g, '$1g')
    .replace(/(\d+(?:\.\d+)?)\s*(?:millilitres?|milliliters?|mls?)\b/g, '$1ml')
    .replace(/\b(\d+(?:\.\d+)?)\s+(l|kg|g|ml)\b/g, '$1$2')
    .replace(/\blong\s*life\b/g, 'uht')
    .replace(/\bfull\s*cream\b/g, 'full fat');
}

function tokenizeProductText(str: string): string[] {
  const stop = new Set([
    'the', 'and', 'for', 'with', 'of', 'in', 'on', 'to', 'by', 'pack', 'pieces', 'pcs',
    'box', 'tin', 'jar', 'bottle', 'from', 'amazon', 'sa', 'style', 'original', 'added', 'vitamins',
  ]);
  return normalizeProductText(str)
    .replace(/[^\p{L}\p{N}.]+/gu, ' ')
    .split(/\s+/)
    .map((w) => w.replace(/^\.+|\.+$/g, ''))
    .filter((w) => w.length >= 2 && !stop.has(w));
}

function extractVerifiedAmazonProduct(
  html: string,
  targetTitle: string,
  targetAsin?: string
): { asin: string | null; imageUrl: string; score: number } | null {
  const parts = html.split('data-component-type="s-search-result"');
  const qTokens = tokenizeProductText(targetTitle);
  const firstToken = qTokens[0] || '';
  const brandCandidates = qTokens.slice(0, 2);
  const sizeTokens = qTokens.filter((t) => /^\d+(?:\.\d+)?(?:l|kg|g|ml)$/.test(t));

  let best: { asin: string | null; imageUrl: string; score: number } | null = null;
  let bestScore = -1;

  for (let i = 1; i < Math.min(parts.length, 18); i++) {
    const prevTail = parts[i - 1].slice(-220);
    const chunk = parts[i].slice(0, 9500);
    const isAd = prevTail.includes('AdHolder') || chunk.slice(0, 450).includes('AdHolder');

    const asin =
      prevTail.match(/data-asin="([A-Z0-9]{10})"/)?.[1] ||
      chunk.match(/data-asin="([A-Z0-9]{10})"/)?.[1] ||
      null;

    const imgMatch =
      chunk.match(/<img[^>]*class="[^"]*s-image[^"]*"[^>]*src="(https:\/\/m\.media-amazon\.com\/images\/I\/[^"]+)"/) ||
      chunk.match(/<img[^>]*src="(https:\/\/m\.media-amazon\.com\/images\/I\/[^"]+)"[^>]*class="[^"]*s-image[^"]*"/) ||
      chunk.match(/src="(https:\/\/m\.media-amazon\.com\/images\/I\/[^"]+)"/);

    const img = imgMatch?.[1];
    if (!img || img.includes('amazon_logo') || img.includes('transparent-pixel') || img.includes('play-button')) {
      continue;
    }

    // Exact ASIN verification if searching by ASIN
    if (targetAsin) {
      if (asin && asin.toUpperCase() === targetAsin.toUpperCase()) {
        return { asin, imageUrl: img, score: 100 };
      }
      // If no descriptive title available alongside ASIN query, reject non-matching ASINs
      if (qTokens.length === 0) continue;
    }

    const alt = chunk.match(/<img[^>]*alt="([^"]+)"/)?.[1] || '';
    const h2Text = [...chunk.matchAll(/<h2[^>]*>([\s\S]*?)<\/h2>/g)]
      .map((m) => m[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim())
      .join(' ');
    const normalSpanText = [...chunk.matchAll(/<span[^>]*class="[^"]*a-text-normal[^"]*"[^>]*>([\s\S]*?)<\/span>/g)]
      .map((m) => m[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim())
      .join(' ');
    const candidateText = `${h2Text} ${normalSpanText} ${alt}`.trim();
    if (!candidateText || qTokens.length === 0) continue;

    const normCand = normalizeProductText(candidateText);
    const cTokens = new Set(tokenizeProductText(candidateText));

    let matched = 0;
    for (const qt of qTokens) {
      if (cTokens.has(qt) || (qt.length >= 4 && normCand.includes(qt))) {
        matched++;
      }
    }

    const ratio = matched / qTokens.length;
    const hasFirstToken =
      !!firstToken && (cTokens.has(firstToken) || (firstToken.length >= 4 && normCand.includes(firstToken)));
    const hasPrimaryBrand =
      brandCandidates.length === 0 ||
      brandCandidates.some((bt) => cTokens.has(bt) || (bt.length >= 4 && normCand.includes(bt)));

    // Require strong overlap + primary brand match so wrong products are never returned
    const minRequiredMatches = qTokens.length <= 2 ? qTokens.length : Math.max(2, Math.ceil(qTokens.length * 0.4));
    if (!hasPrimaryBrand || matched < minRequiredMatches) {
      continue;
    }

    let sizeBonus = 0;
    for (const st of sizeTokens) {
      const sizeRegex = new RegExp(`(?:^|[^\\d.])${st.replace('.', '\\.')}(?:$|[^a-z0-9])`, 'i');
      if (cTokens.has(st) || sizeRegex.test(normCand)) {
        sizeBonus += 0.45;
      }
    }

    // Strongly favor first brand/keyword match and penalize sponsored competitor ads
    const score =
      (hasFirstToken ? 0.9 : 0.2) +
      ratio +
      sizeBonus -
      (isAd ? 0.75 : 0) -
      i * 0.01;

    if (score > bestScore) {
      bestScore = score;
      best = { asin, imageUrl: img, score };
    }
  }

  if (best && qTokens.length >= 2 && best.score < 0.75) {
    return null;
  }

  return best;
}

function runSerializedOnDomain<T>(fn: () => Promise<T>): Promise<T> {
  const next = saQueueTail.then(fn, fn);
  saQueueTail = next.then(
    () => new Promise((r) => setTimeout(r, 180)),
    () => new Promise((r) => setTimeout(r, 180))
  );
  return next;
}

async function queryAmazonSearchDomain(
  domain: string,
  query: string,
  targetTitle: string,
  targetAsin?: string,
  maxRetries = 5
): Promise<{ asin: string | null; imageUrl: string; score: number } | null> {
  for (let attempt = 0; attempt < maxRetries; attempt++) {
    if (attempt > 0) {
      await new Promise((r) => setTimeout(r, 380 * attempt));
    }

    const ua = USER_AGENTS[attempt % USER_AGENTS.length];
    const cookie = amazonCookieJars[domain];
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    const refParam = attempt > 0 ? `&ref=nb_sb_noss_${attempt}` : '';

    try {
      const res = await fetch(`https://${domain}/s?k=${encodeURIComponent(query)}${refParam}`, {
        signal: controller.signal,
        headers: {
          'User-Agent': ua,
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
          'Accept-Language': 'en-US,en;q=0.9',
          Connection: 'close',
          ...(cookie ? { Cookie: cookie } : {}),
        },
      });

      if (res.status === 503 || res.status === 429) {
        delete amazonCookieJars[domain];
        continue;
      }
      if (!res.ok) {
        return null;
      }

      const html = await res.text();
      // Retry on Akamai interstitial (bm-verify) or captcha pages that return HTTP 200 without search results
      if (!html.includes('s-search-result')) {
        if (html.includes('bm-verify') || html.includes('validateCaptcha') || html.length < 15000) {
          delete amazonCookieJars[domain];
          continue;
        }
        return null;
      }

      updateCookieJar(domain, res);
      return extractVerifiedAmazonProduct(html, targetTitle, targetAsin);
    } catch {
      // Retry on transient network/timeout error
    } finally {
      clearTimeout(timeout);
    }
  }
  return null;
}

async function resolveAmazonProductImage(item: {
  sku: string;
  asin?: string;
  title?: string;
}): Promise<CachedAmazonImage> {
  const cacheKey = `${item.sku.trim().toLowerCase()}::${(item.asin || '').trim().toUpperCase()}::${(item.title || '').trim().toLowerCase()}`;
  const now = Date.now();
  const cached = amazonImageCache.get(cacheKey);
  if (cached && cached.expiresAt > now) {
    return cached;
  }

  const existingInflight = inflightImageLookups.get(cacheKey);
  if (existingInflight) {
    return existingInflight;
  }

  const task = (async (): Promise<CachedAmazonImage> => {
    const cleanAsin = (item.asin || '').trim().toUpperCase();
    const cleanSku = (item.sku || '').trim();
    const rawTitle = (item.title || '').trim();
    const cleanTitle = rawTitle
      .replace(/\([^)]*\)/g, ' ')
      .replace(/\[[^\]]*\]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    const targetTitle = cleanTitle && cleanTitle.toLowerCase() !== cleanSku.toLowerCase() ? cleanTitle : '';
    const candidateAsin = /^B0[A-Z0-9]{8}$/.test(cleanAsin)
      ? cleanAsin
      : /^B0[A-Z0-9]{8}$/i.test(cleanSku)
      ? cleanSku.toUpperCase()
      : undefined;

    // 1. If we have a real ASIN, try exact ASIN lookup on amazon.sa first
    if (candidateAsin) {
      const asinMatch = await runSerializedOnDomain(() =>
        queryAmazonSearchDomain('www.amazon.sa', candidateAsin, targetTitle, candidateAsin, 6)
      );
      if (asinMatch) {
        const entry: CachedAmazonImage = {
          imageUrl: asinMatch.imageUrl,
          asin: asinMatch.asin || candidateAsin,
          source: 'amazon.sa',
          expiresAt: Date.now() + 24 * 60 * 60 * 1000,
        };
        amazonImageCache.set(cacheKey, entry);
        return entry;
      }
    }

    // 2. Search by product title on amazon.sa with strict title verification
    if (targetTitle) {
      const titleMatch = await runSerializedOnDomain(() =>
        queryAmazonSearchDomain('www.amazon.sa', targetTitle, targetTitle, undefined, 6)
      );
      if (titleMatch) {
        const entry: CachedAmazonImage = {
          imageUrl: titleMatch.imageUrl,
          asin: titleMatch.asin || candidateAsin || null,
          source: 'amazon.sa',
          expiresAt: Date.now() + 24 * 60 * 60 * 1000,
        };
        amazonImageCache.set(cacheKey, entry);
        return entry;
      }

      // Try concise 4-word query on amazon.sa if long title was too narrow
      const words = targetTitle.split(' ').filter(Boolean);
      if (words.length > 4) {
        const shortQuery = words.slice(0, 4).join(' ');
        const shortMatch = await runSerializedOnDomain(() =>
          queryAmazonSearchDomain('www.amazon.sa', shortQuery, targetTitle, undefined, 4)
        );
        if (shortMatch) {
          const entry: CachedAmazonImage = {
            imageUrl: shortMatch.imageUrl,
            asin: shortMatch.asin || candidateAsin || null,
            source: 'amazon.sa',
            expiresAt: Date.now() + 24 * 60 * 60 * 1000,
          };
          amazonImageCache.set(cacheKey, entry);
          return entry;
        }
      }

      // 3. Verified fallback on amazon.com ONLY if strict title verification still passes
      const comMatch = await queryAmazonSearchDomain('www.amazon.com', targetTitle, targetTitle, undefined, 2);
      if (comMatch) {
        const entry: CachedAmazonImage = {
          imageUrl: comMatch.imageUrl,
          asin: comMatch.asin || candidateAsin || null,
          source: 'amazon.com',
          expiresAt: Date.now() + 24 * 60 * 60 * 1000,
        };
        amazonImageCache.set(cacheKey, entry);
        return entry;
      }
    }

    const miss: CachedAmazonImage = {
      imageUrl: null,
      asin: candidateAsin || null,
      source: null,
      expiresAt: Date.now() + 5 * 60 * 1000,
    };
    amazonImageCache.set(cacheKey, miss);
    return miss;
  })();

  inflightImageLookups.set(cacheKey, task);
  try {
    return await task;
  } finally {
    inflightImageLookups.delete(cacheKey);
  }
}

app.post('/api/amazon/product-images', async (req: Request, res: Response): Promise<void> => {
  try {
    const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];
    const forceRefresh = req.body?.forceRefresh === true;
    const items: Array<{ sku: string; asin?: string; title?: string }> = rawItems
      .filter((it: any) => it && typeof it.sku === 'string' && it.sku.trim().length > 0)
      .slice(0, 20)
      .map((it: any) => ({
        sku: String(it.sku).trim(),
        asin: typeof it.asin === 'string' ? it.asin.trim() : undefined,
        title: typeof it.title === 'string' ? it.title.trim() : undefined,
      }));

    if (items.length === 0) {
      res.status(400).json({ success: false, error: 'items array with sku required' });
      return;
    }

    if (forceRefresh) {
      for (const it of items) {
        const key = `${it.sku.trim().toLowerCase()}::${(it.asin || '').trim().toUpperCase()}::${(it.title || '').trim().toLowerCase()}`;
        amazonImageCache.delete(key);
      }
    }

    const images: Record<string, { imageUrl: string | null; asin: string | null; source: string | null }> = {};
    for (const item of items) {
      const result = await resolveAmazonProductImage(item);
      images[item.sku] = {
        imageUrl: result.imageUrl,
        asin: result.asin,
        source: result.source,
      };
    }

    res.json({ success: true, images });
  } catch (err: any) {
    res.status(500).json({
      success: false,
      error: 'Failed to fetch Amazon product images: ' + (err?.message || 'Unknown error'),
    });
  }
});

// ============================================================================
// SERVER INITIALIZATION (Vite Middleware in Dev, Static in Prod)
// ============================================================================

async function startServer() {
  if (process.env.NODE_ENV === 'production') {
    app.use(express.static(path.resolve(__dirname, 'dist')));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.resolve(__dirname, 'dist', 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[Amazon SP-API Secure Proxy] Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
