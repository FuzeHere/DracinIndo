import express from 'express';
import cors from 'cors';
import axios from 'axios';
import * as cheerio from 'cheerio';
import { URL } from 'url';

const app = express();
const PORT = process.env.PORT || 3001;
const NARTO_HOST = 'https://narto-drama.com';
const NARTO_API_KEY = process.env.NARTO_API_KEY || 'dracinindo-narto-access';
const NUNO_API_BASE = 'https://redmi.nunodrama.my.id';

app.use(cors());
app.use(express.json());

// Auto-Shutdown Controller (Only active for local desktop use, disabled on Vercel/Production)
let lastHeartbeat = Date.now();
// Set generous timeout (30 minutes) to prevent premature shutdown during browsing/development
const INACTIVITY_TIMEOUT_MS = 30 * 60 * 1000;

// Middleware: update activity timestamp on ANY API call
app.use('/api', (req, res, next) => {
  lastHeartbeat = Date.now();
  next();
});

app.post('/api/heartbeat', (req, res) => {
  res.json({ status: true, time: lastHeartbeat });
});

if (!process.env.VERCEL && process.env.NODE_ENV !== 'production' && process.env.AUTO_SHUTDOWN === 'true') {
  // Monitor inactivity every 10 seconds locally if AUTO_SHUTDOWN is explicitly enabled
  setInterval(() => {
    const idleTime = Date.now() - lastHeartbeat;
    if (idleTime >= INACTIVITY_TIMEOUT_MS) {
      console.log(`\n[Auto-Shutdown] Tidak ada aktivitas browser selama ${Math.round(idleTime / 1000)} detik. Mematikan server DracinIndo...`);
      process.exit(0);
    }
  }, 10000);
}

// Generate dynamic anti-bot bypass cookie & headers for narto-drama.com
function getNartoHeaders(isJson = false) {
  const cookieVal = Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
  const headers = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    'Cookie': `nd_ck=${cookieVal}; lang=id-ID`,
    'Accept-Language': 'id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7',
    'Referer': `${NARTO_HOST}/?lang=id-ID`
  };
  if (isJson) {
    headers['Accept'] = 'application/json, text/plain, */*';
    headers['X-Requested-With'] = 'XMLHttpRequest';
  } else {
    headers['Accept'] = 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8';
  }
  if (NARTO_API_KEY) {
    headers['X-API-Key'] = NARTO_API_KEY;
    headers['Authorization'] = `Bearer ${NARTO_API_KEY}`;
  }
  return headers;
}

const client = axios.create({
  timeout: 10000,
  headers: {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
  }
});

// Auto-inject dynamic cookies & API key headers for narto-drama requests
client.interceptors.request.use((config) => {
  if (config.url && (config.url.includes('narto-drama.com') || config.url.startsWith('/'))) {
    const isJson = config.url.includes('/search') || (config.headers && config.headers['Accept'] && config.headers['Accept'].includes('application/json'));
    const nHeaders = getNartoHeaders(isJson);
    Object.assign(config.headers, nHeaders);
  }
  return config;
});

// Sansekai API Client (Upstream provider for PineDrama, DramaNova, MeloLo, DramaBox Dub Indo, GoodShort)
const SANSEKAI_API_BASE = 'https://api.sansekai.my.id/api';
const sansekaiClient = axios.create({
  baseURL: SANSEKAI_API_BASE,
  timeout: 8000,
  headers: {
    'User-Agent': 'okhttp/4.12.0',
    'Accept': 'application/json, text/plain, */*'
  }
});

// In-Memory API Cache to stay well within rate limits and ensure ultra-fast responses
const apiCache = new Map();
function getCached(key) {
  const item = apiCache.get(key);
  if (!item) return null;
  if (Date.now() > item.expiry) {
    apiCache.delete(key);
    return null;
  }
  return item.data;
}
function setCached(key, data, ttlMs = 4 * 60 * 1000) {
  apiCache.set(key, { data, expiry: Date.now() + ttlMs });
}

// Supported Providers Registry - NartoDrama is active & prioritized
const PROVIDERS = [
  { id: 'nartodrama', name: 'NartoDrama', tag: 'Aktif & Rekomendasi', popular: true, icon: 'Flame' },
  { id: 'dramabox', name: 'DramaBox', tag: 'Short Drama', popular: true, icon: 'Crown' },
  { id: 'dramabox_dubindo', name: 'DramaBox Dub Indo', tag: 'Sulih Suara', popular: true, icon: 'Crown' },
  { id: 'pinedrama', name: 'PineDrama', tag: 'Trending Drama', popular: true, icon: 'Sparkles' },
  { id: 'microdrama', name: 'MicroDrama', tag: 'Short Drama', popular: true, icon: 'Flame' },
  { id: 'sodareels', name: 'SodaReels', tag: 'Short Drama', popular: true, icon: 'Film' },
  { id: 'reelshortv2', name: 'ReelShort', tag: 'Short Drama', popular: true, icon: 'Zap' },
  { id: 'shortmax_v2', name: 'ShortMax', tag: 'Short Drama', popular: true, icon: 'Film' },
  { id: 'dramanova', name: 'DramaNova', tag: 'Short Drama', popular: false, icon: 'Film' },
  { id: 'goodshort', name: 'GoodShort', tag: 'Short Drama', popular: false, icon: 'Heart' },
  { id: 'melolo', name: 'MeloLo', tag: 'Short Drama', popular: false, icon: 'Heart' },
  { id: 'wetv', name: 'WeTV', tag: 'Series & Drama', popular: true, icon: 'Tv' },
  { id: 'nunodrama', name: 'NunoDrama', tag: 'Aggregated', popular: true, icon: 'Sparkles' },
  { id: 'netshort', name: 'NetShort', tag: 'Short Drama', popular: false, icon: 'Flame' },
  { id: 'freereels', name: 'FreeReels', tag: 'Short Drama', popular: false, icon: 'Play' },
  { id: 'animex', name: 'AnimeX', tag: 'Anime Sub Indo', popular: true, icon: 'Clapperboard' }
];

app.get('/api/providers', (req, res) => {
  res.json({ status: true, data: PROVIDERS });
});

// Helper: Safe Image URL
function cleanImageUrl(src) {
  if (!src) return '';
  if (src.startsWith('//')) return 'https:' + src;
  if (src.startsWith('/')) return NARTO_HOST + src;
  return src;
}

// Helper: Universal List Extractor for varying API response formats
function extractList(raw) {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw;
  if (Array.isArray(raw.data)) return raw.data;
  if (Array.isArray(raw.books)) return raw.books;
  if (Array.isArray(raw.collections)) return raw.collections;
  if (Array.isArray(raw.rows)) return raw.rows;
  if (Array.isArray(raw.dataList)) return raw.dataList;
  if (raw.data && typeof raw.data === 'object') {
    if (Array.isArray(raw.data.search_data)) {
      const extracted = [];
      raw.data.search_data.forEach(item => {
        if (item.books && Array.isArray(item.books)) {
          extracted.push(...item.books);
        } else if (item) {
          extracted.push(item);
        }
      });
      return extracted;
    }
    if (Array.isArray(raw.data.books)) return raw.data.books;
    if (Array.isArray(raw.data.rows)) return raw.data.rows;
    if (Array.isArray(raw.data.collections)) return raw.data.collections;
    if (Array.isArray(raw.data.data)) return raw.data.data;
    if (Array.isArray(raw.data.dataList)) return raw.data.dataList;
  }
  if (Array.isArray(raw.search_data)) {
    const extracted = [];
    raw.search_data.forEach(item => {
      if (item.books && Array.isArray(item.books)) {
        extracted.push(...item.books);
      } else if (item) {
        extracted.push(item);
      }
    });
    return extracted;
  }
  return [];
}

// Helper: Universal Catalog Item Normalizer
function normalizeItem(b, provider) {
  if (!b) return null;
  const id = String(b.collection_id || b.book_id || b.bookId || b.dramaId || b.id || b.db_id || b.dlit || '');
  const title = b.book_name || b.bookName || b.title || b.book_title || b.name || b.dramaName || 'Short Drama';
  const cover = b.thumb_url || b.coverWap || b.cover_url || b.cover || b.cover_h || b.coverW || b.book_pic || b.image || '';
  const epsNum = b.serial_count || b.chapterCount || b.chapter_count || b.total_episodes || b.totalEpisodes || b.num_videos || b.episodeCount || b.episode_count || b.totalEpisode || '';
  const episode = epsNum ? `${epsNum} Eps` : (b.episode || 'Full');
  const description = b.abstract || b.description || b.introduction || b.special_desc || b.summary || b.subtitle || b.synopsis || b.intro || '';

  return {
    id: id || title,
    book_id: id,
    provider,
    title: String(title).replace(/<\/?em>/g, '').trim(),
    cover: cleanImageUrl(cover),
    episode,
    description: String(description).trim()
  };
}

// ==========================================
// 1. Unified Ongoing / Foryou Dramas Endpoint
// ==========================================
app.get('/api/ongoing', async (req, res) => {
  const provider = req.query.provider || 'nartodrama';
  const page = parseInt(req.query.page || '1');
  const genreUrl = req.query.genreUrl || '';
  const cacheKey = `ongoing:${provider}:${page}:${genreUrl}`;

  const cached = getCached(cacheKey);
  if (cached) {
    return res.json(cached);
  }

  try {
    if (provider === 'nartodrama') {
      const targetUrls = genreUrl
        ? [genreUrl]
        : (page === 1
            ? [
                `${NARTO_HOST}/?lang=id-ID&page=1`,
                `${NARTO_HOST}/featured?lang=id-ID&page=1`,
                `${NARTO_HOST}/?lang=id-ID&type=movie-series&page=1`,
                `${NARTO_HOST}/?lang=id-ID&type=anime&page=1`
              ]
            : [`${NARTO_HOST}/?lang=id-ID&page=${page}`]);

      const responses = await Promise.allSettled(
        targetUrls.map(u => client.get(u))
      );

      const items = [];
      const seen = new Set();

      for (const r of responses) {
        if (r.status !== 'fulfilled') continue;
        const $ = cheerio.load(r.value.data);

        $('a[href*="/detail/"]').each((_, el) => {
          const href = $(el).attr('href');
          if (!href || seen.has(href)) return;

          let fullUrl = href.startsWith('/') ? NARTO_HOST + href : href;
          if (!fullUrl.includes('/detail/')) return;
          seen.add(href);

          let title = $(el).text().replace(/\s+/g, ' ').trim();
          if (title.startsWith('Buka ')) title = title.replace(/^Buka\s+["']?|["']?$/g, '').trim();
          if (!title || ['halaman detail', 'beranda', 'next', 'peta situs', 'peta situs xml'].includes(title.toLowerCase())) return;

          let img = $(el).find('img').attr('src') || $(el).closest('div').find('img').attr('src') || $(el).parent().find('img').attr('src');
          if (img && img.startsWith('/')) img = NARTO_HOST + img;

          items.push({
            id: fullUrl,
            book_id: fullUrl,
            url: fullUrl,
            provider: 'nartodrama',
            title: title.trim(),
            cover: cleanImageUrl(img),
            episode: 'Full Eps',
            description: 'Drama & Film Sub Indo - Narto Drama'
          });
        });
      }

      const payload = { status: true, provider: 'nartodrama', data: items };
      setCached(cacheKey, payload, 3 * 60 * 1000);
      return res.json(payload);
    }
    if (provider === 'dramabox_dubindo') {
      const r = await sansekaiClient.get(`/dramabox/dubindo?classify=terpopuler&page=${page}&lang=id`);
      const books = Array.isArray(r.data) ? r.data : (r.data.data || r.data.books || []);
      const items = books.map(b => normalizeItem(b, 'dramabox_dubindo')).filter(Boolean);
      const payload = { status: true, provider, data: items };
      setCached(cacheKey, payload, 5 * 60 * 1000);
      return res.json(payload);
    }

    if (provider === 'pinedrama') {
      let books = [];
      try {
        const r = await sansekaiClient.get(`/pinedrama/foryou?cursor=${page}`);
        books = r.data.collections || r.data.data || [];
      } catch (e) {
        const r2 = await sansekaiClient.get('/pinedrama/trending');
        books = r2.data.collections || r2.data.data || [];
      }
      const items = books.map(b => normalizeItem(b, 'pinedrama')).filter(Boolean);
      const payload = { status: true, provider, data: items };
      setCached(cacheKey, payload, 5 * 60 * 1000);
      return res.json(payload);
    }

    if (provider === 'dramanova') {
      const r = await sansekaiClient.get('/dramanova/home');
      const books = r.data.rows || r.data.data || (Array.isArray(r.data) ? r.data : []);
      const items = books.map(b => normalizeItem(b, 'dramanova')).filter(Boolean);
      const payload = { status: true, provider, data: items };
      setCached(cacheKey, payload, 5 * 60 * 1000);
      return res.json(payload);
    }

    if (provider === 'goodshort') {
      let books = [];
      try {
        const r = await sansekaiClient.get('/goodshort/trending');
        books = r.data.data || r.data.books || (Array.isArray(r.data) ? r.data : []);
      } catch (e) {
        const r2 = await sansekaiClient.get('/goodshort/latest');
        books = r2.data.data || (Array.isArray(r2.data) ? r2.data : []);
      }
      const items = books.map(b => normalizeItem(b, 'goodshort')).filter(Boolean);
      const payload = { status: true, provider, data: items };
      setCached(cacheKey, payload, 5 * 60 * 1000);
      return res.json(payload);
    }

    if (provider === 'dramabox') {
      let books = [];
      try {
        const r = await client.get(`${NUNO_API_BASE}/api/dramabox/foryou?page=${page}`, { timeout: 6000 });
        books = extractList(r.data);
      } catch (e) {
        console.warn(`[Fallback] DramaBox upstream (${e.message}), fetching Sansekai Dub Indo...`);
        try {
          const r2 = await sansekaiClient.get(`/dramabox/dubindo?classify=terpopuler&page=${page}&lang=id`);
          books = extractList(r2.data);
        } catch (e2) {}
      }
      const items = books.map(b => normalizeItem(b, 'dramabox')).filter(Boolean);
      const payload = { status: true, provider, data: items };
      setCached(cacheKey, payload, 3 * 60 * 1000);
      return res.json(payload);
    }

    if (provider === 'microdrama') {
      const r = await client.get(`${NUNO_API_BASE}/api/microdrama/foryou?page=${page}&limit=21`);
      const books = r.data.data || r.data || [];
      const items = (Array.isArray(books) ? books : []).map(b => normalizeItem(b, 'microdrama')).filter(Boolean);
      const payload = { status: true, provider, data: items };
      setCached(cacheKey, payload, 3 * 60 * 1000);
      return res.json(payload);
    }

    if (provider === 'sodareels') {
      const r = await client.get(`${NUNO_API_BASE}/api/sodareels/foryou?page=${page}&limit=21`);
      const books = r.data.data || r.data || [];
      const items = (Array.isArray(books) ? books : []).map(b => normalizeItem(b, 'sodareels')).filter(Boolean);
      const payload = { status: true, provider, data: items };
      setCached(cacheKey, payload, 3 * 60 * 1000);
      return res.json(payload);
    }

    if (provider === 'reelshortv2' || provider === 'reelshort') {
      const r = await client.get(`${NUNO_API_BASE}/api/reelshortv2/foryou?page=${page}`);
      const books = r.data.books || [];
      const items = books.map(b => normalizeItem(b, 'reelshortv2')).filter(Boolean);
      const payload = { status: true, provider, data: items };
      setCached(cacheKey, payload, 3 * 60 * 1000);
      return res.json(payload);
    }

    if (provider === 'shortmax_v2' || provider === 'shortmax') {
      const r = await client.get(`${NUNO_API_BASE}/api/shortmax_v2/foryou?page=${page}`);
      const books = r.data.data || r.data || [];
      const items = (Array.isArray(books) ? books : []).map(b => normalizeItem(b, 'shortmax_v2')).filter(Boolean);
      const payload = { status: true, provider, data: items };
      setCached(cacheKey, payload, 3 * 60 * 1000);
      return res.json(payload);
    }

    if (provider === 'wetv') {
      const r = await client.get(`${NUNO_API_BASE}/api/wetv/foryou`);
      const books = r.data.data || r.data || [];
      const items = (Array.isArray(books) ? books : []).map(b => normalizeItem(b, 'wetv')).filter(Boolean);
      const payload = { status: true, provider, data: items };
      setCached(cacheKey, payload, 3 * 60 * 1000);
      return res.json(payload);
    }

    if (provider === 'nunodrama') {
      const r = await client.get(`${NUNO_API_BASE}/api/nunodrama/foryou?count=20`);
      const books = r.data.data || [];
      const items = books.map(b => normalizeItem(b, 'nunodrama')).filter(Boolean);
      const payload = { status: true, provider, data: items };
      setCached(cacheKey, payload, 3 * 60 * 1000);
      return res.json(payload);
    }

    if (provider === 'netshort') {
      let books = [];
      try {
        const r = await sansekaiClient.get('/netshort/theaters');
        books = r.data.dataList || r.data.data || (Array.isArray(r.data) ? r.data : []);
      } catch (e) {
        const r2 = await client.get(`${NUNO_API_BASE}/api/netshort/all?page=${page}&page_size=20`).catch(() =>
          client.get(`${NUNO_API_BASE}/api/netshort/foryou?page=${page}`)
        );
        books = r2.data.dataList || r2.data.data || r2.data.books || r2.data || [];
      }
      const items = (Array.isArray(books) ? books : []).map(b => normalizeItem(b, 'netshort')).filter(Boolean);
      const payload = { status: true, provider, data: items };
      setCached(cacheKey, payload, 3 * 60 * 1000);
      return res.json(payload);
    }

    if (provider === 'freereels') {
      const r = await client.get(`${NUNO_API_BASE}/api/freereels/foryou`);
      const books = r.data.data || r.data || [];
      const items = (Array.isArray(books) ? books : []).map(b => normalizeItem(b, 'freereels')).filter(Boolean);
      const payload = { status: true, provider, data: items };
      setCached(cacheKey, payload, 3 * 60 * 1000);
      return res.json(payload);
    }

    if (provider === 'melolo') {
      let books = [];
      try {
        const r = await sansekaiClient.get(`/melolo/foryou?offset=${(page - 1) * 20}`);
        books = extractList(r.data);
      } catch (e) {
        try {
          const r2 = await sansekaiClient.get('/melolo/latest');
          books = extractList(r2.data);
        } catch (e2) {
          const r3 = await client.get(`${NUNO_API_BASE}/api/melolo/foryou?page=${page}`).catch(() => null);
          books = r3 ? extractList(r3.data) : [];
        }
      }
      const items = books.map(b => normalizeItem(b, 'melolo')).filter(Boolean);
      const payload = { status: true, provider, data: items };
      setCached(cacheKey, payload, 3 * 60 * 1000);
      return res.json(payload);
    }

    if (provider === 'animex') {
      const r = await client.get(`${NUNO_API_BASE}/api/animex/foryou`);
      const sections = r.data.data || [];
      let allDramas = [];
      sections.forEach(sec => {
        if (sec.dramas && Array.isArray(sec.dramas)) {
          allDramas = allDramas.concat(sec.dramas);
        }
      });
      const items = allDramas.map(b => normalizeItem(b, 'animex')).filter(Boolean);
      const payload = { status: true, provider, data: items };
      setCached(cacheKey, payload, 3 * 60 * 1000);
      return res.json(payload);
    }

    // Default Fallback: NartoDrama Web Scraper
    const targetUrls = [
      `${NARTO_HOST}/?lang=id-ID&page=${page}`,
      `${NARTO_HOST}/featured?lang=id-ID&page=${page}`,
      `${NARTO_HOST}/?lang=id-ID&type=movie-series&page=${page}`,
      `${NARTO_HOST}/?lang=id-ID&type=anime&page=${page}`
    ];

    const responses = await Promise.allSettled(
      targetUrls.map(u => client.get(u))
    );

    const items = [];
    const seen = new Set();

    for (const r of responses) {
      if (r.status !== 'fulfilled') continue;
      const $ = cheerio.load(r.value.data);

      $('a[href*="/detail/"]').each((_, el) => {
        const href = $(el).attr('href');
        if (!href || seen.has(href)) return;

        let fullUrl = href.startsWith('/') ? NARTO_HOST + href : href;
        if (!fullUrl.includes('/detail/')) return;
        seen.add(href);

        let title = $(el).text().replace(/\s+/g, ' ').trim();
        if (title.startsWith('Buka ')) title = title.replace(/^Buka\s+["']?|["']?$/g, '').trim();
        if (!title || ['halaman detail', 'beranda', 'next', 'peta situs', 'peta situs xml'].includes(title.toLowerCase())) return;

        let img = $(el).find('img').attr('src') || $(el).closest('div').find('img').attr('src') || $(el).parent().find('img').attr('src');
        if (img && img.startsWith('/')) img = NARTO_HOST + img;

        items.push({
          id: fullUrl,
          book_id: fullUrl,
          url: fullUrl,
          provider: 'nartodrama',
          title: title.trim(),
          cover: cleanImageUrl(img),
          episode: 'Full Eps',
          description: 'Drama & Film Sub Indo - Narto Drama'
        });
      });
    }

    res.json({ status: true, provider: 'nartodrama', data: items });
  } catch (err) {
    console.error(`API ongoing (${provider}) error:`, err.message);
    res.status(500).json({ status: false, error: err.message, data: [] });
  }
});

// ==========================================
// 2. Genres / Categories Endpoint
// ==========================================
app.get('/api/genres', async (req, res) => {
  try {
    const cached = getCached('genres:all');
    if (cached) return res.json(cached);

    const r = await client.get(`${NARTO_HOST}/?lang=id-ID`);
    const $ = cheerio.load(r.data);
    const genres = [];
    const seen = new Set();

    $('a[href*="/tag/"], a[href*="/genre/"], a[href*="?type="]').each((_, el) => {
      const href = $(el).attr('href');
      let text = $(el).text().replace(/^[#\s]+|[#\s]+$/g, '').trim();
      if (!href || !text || seen.has(text.toLowerCase()) || text.length > 35) return;
      seen.add(text.toLowerCase());

      let fullUrl = href.startsWith('/') ? NARTO_HOST + href : href;
      genres.push({ title: text, name: text, url: fullUrl });
    });

    const payload = { status: true, data: genres };
    setCached('genres:all', payload, 10 * 60 * 1000);
    res.json(payload);
  } catch (err) {
    res.status(500).json({ status: false, error: err.message, data: [] });
  }
});

// ==========================================
// 3. Multi-Provider Search Endpoint
// ==========================================
app.get('/api/search', async (req, res) => {
  const query = req.query.q || req.query.keyword || '';
  const provider = req.query.provider || 'nartodrama';

  if (!query) return res.json({ status: true, data: [] });

  const cacheKey = `search:${provider}:${query}`;
  const cached = getCached(cacheKey);
  if (cached) return res.json(cached);

  try {
    if (provider === 'nartodrama') {
      const searchUrl = `${NARTO_HOST}/search?lang=id-ID&q=${encodeURIComponent(query)}`;
      const r = await client.get(searchUrl, {
        headers: { 'Accept': 'application/json, text/plain, */*', 'X-Requested-With': 'XMLHttpRequest' }
      });
      const raw = r.data;
      const rawItems = (raw && Array.isArray(raw.items)) ? raw.items : [];
      let items = [];
      const seen = new Set();

      for (const it of rawItems) {
        let rawUrl = it.url || `/detail/watch/${it.id}?lang=id-ID`;
        let fullUrl = rawUrl.startsWith('/') ? NARTO_HOST + rawUrl : rawUrl;
        if (seen.has(fullUrl)) continue;
        seen.add(fullUrl);

        items.push({
          id: fullUrl,
          book_id: fullUrl,
          url: fullUrl,
          provider: 'nartodrama',
          title: String(it.title || 'Drama').replace(/^Buka\s+["']?|["']?$/g, '').trim(),
          cover: cleanImageUrl(it.poster_url || it.cover),
          episode: (it.tags && it.tags.length > 0) ? it.tags.slice(0, 2).join(' • ') : 'Full Eps',
          description: String(it.description || '').trim()
        });
      }

      // Fallback: if search returned 0 items, check ongoing catalog for name match
      if (items.length === 0) {
        const ongoingCache = getCached('ongoing:nartodrama:1:');
        if (ongoingCache && Array.isArray(ongoingCache.data)) {
          const qLower = query.toLowerCase();
          items = ongoingCache.data.filter(d => d.title.toLowerCase().includes(qLower));
        }
      }

      const payload = { status: true, provider: 'nartodrama', data: items };
      const ttl = items.length > 0 ? 3 * 60 * 1000 : 5 * 1000;
      setCached(cacheKey, payload, ttl);
      return res.json(payload);
    }
    if (provider === 'dramabox_dubindo' || provider === 'dramabox') {
      const r = await client.get(`${NUNO_API_BASE}/api/dramabox/search?keyword=${encodeURIComponent(query)}`);
      const books = extractList(r.data);
      const items = books.map(b => normalizeItem(b, provider)).filter(Boolean);
      const payload = { status: true, provider, data: items };
      setCached(cacheKey, payload, 3 * 60 * 1000);
      return res.json(payload);
    }

    if (provider === 'pinedrama') {
      const r = await sansekaiClient.get(`/pinedrama/search?query=${encodeURIComponent(query)}`);
      const books = extractList(r.data);
      const items = books.map(b => normalizeItem(b, 'pinedrama')).filter(Boolean);
      const payload = { status: true, provider, data: items };
      setCached(cacheKey, payload, 3 * 60 * 1000);
      return res.json(payload);
    }

    if (provider === 'dramanova') {
      const r = await sansekaiClient.get(`/dramanova/search?query=${encodeURIComponent(query)}`);
      const books = extractList(r.data);
      const items = books.map(b => normalizeItem(b, 'dramanova')).filter(Boolean);
      const payload = { status: true, provider, data: items };
      setCached(cacheKey, payload, 3 * 60 * 1000);
      return res.json(payload);
    }

    if (provider === 'goodshort') {
      const r = await sansekaiClient.get(`/goodshort/search?query=${encodeURIComponent(query)}`);
      const books = extractList(r.data);
      const items = books.map(b => normalizeItem(b, 'goodshort')).filter(Boolean);
      const payload = { status: true, provider, data: items };
      setCached(cacheKey, payload, 3 * 60 * 1000);
      return res.json(payload);
    }

    if (provider === 'microdrama') {
      const r = await client.get(`${NUNO_API_BASE}/api/microdrama/search?keyword=${encodeURIComponent(query)}&limit=20`);
      const books = extractList(r.data);
      const items = books.map(b => normalizeItem(b, 'microdrama')).filter(Boolean);
      return res.json({ status: true, provider, data: items });
    }

    if (provider === 'sodareels') {
      const r = await client.get(`${NUNO_API_BASE}/api/sodareels/search?keyword=${encodeURIComponent(query)}&limit=20`);
      const books = extractList(r.data);
      const items = books.map(b => normalizeItem(b, 'sodareels')).filter(Boolean);
      return res.json({ status: true, provider, data: items });
    }

    if (provider === 'reelshortv2' || provider === 'reelshort') {
      const r = await client.get(`${NUNO_API_BASE}/api/reelshortv2/search?word=${encodeURIComponent(query)}`);
      const books = extractList(r.data);
      const items = books.map(b => normalizeItem(b, 'reelshortv2')).filter(Boolean);
      return res.json({ status: true, provider, data: items });
    }

    if (provider === 'netshort') {
      let books = [];
      try {
        const r = await sansekaiClient.get(`/netshort/search?query=${encodeURIComponent(query)}`);
        books = extractList(r.data);
      } catch (e) {
        const r2 = await client.get(`${NUNO_API_BASE}/api/netshort/search?keyword=${encodeURIComponent(query)}`);
        books = extractList(r2.data);
      }
      const items = books.map(b => normalizeItem(b, 'netshort')).filter(Boolean);
      return res.json({ status: true, provider, data: items });
    }

    if (provider === 'nunodrama') {
      const r = await client.get(`${NUNO_API_BASE}/api/nunodrama/search?keyword=${encodeURIComponent(query)}`);
      const books = extractList(r.data);
      const items = books.map(b => normalizeItem(b, 'nunodrama')).filter(Boolean);
      return res.json({ status: true, provider, data: items });
    }

    if (provider === 'wetv') {
      const r = await client.get(`${NUNO_API_BASE}/api/wetv/search?query=${encodeURIComponent(query)}`);
      const books = extractList(r.data);
      const items = books.map(b => normalizeItem(b, 'wetv')).filter(Boolean);
      return res.json({ status: true, provider, data: items });
    }

    if (provider === 'shortmax_v2' || provider === 'shortmax') {
      const r = await client.get(`${NUNO_API_BASE}/api/shortmax_v2/search?keyword=${encodeURIComponent(query)}`);
      const books = extractList(r.data);
      const items = books.map(b => normalizeItem(b, 'shortmax_v2')).filter(Boolean);
      return res.json({ status: true, provider, data: items });
    }

    if (provider === 'freereels') {
      const r = await client.get(`${NUNO_API_BASE}/api/freereels/search?keyword=${encodeURIComponent(query)}`);
      const books = extractList(r.data);
      const items = books.map(b => normalizeItem(b, 'freereels')).filter(Boolean);
      return res.json({ status: true, provider, data: items });
    }

    if (provider === 'melolo') {
      let books = [];
      try {
        const r = await sansekaiClient.get(`/melolo/search?query=${encodeURIComponent(query)}`);
        books = extractList(r.data);
      } catch (e) {
        const r2 = await client.get(`${NUNO_API_BASE}/api/melolo/search?keyword=${encodeURIComponent(query)}`);
        books = extractList(r2.data);
      }
      const items = books.map(b => normalizeItem(b, 'melolo')).filter(Boolean);
      const payload = { status: true, provider, data: items };
      setCached(cacheKey, payload, 3 * 60 * 1000);
      return res.json(payload);
    }

    if (provider === 'animex') {
      const r = await client.get(`${NUNO_API_BASE}/api/animex/search?keyword=${encodeURIComponent(query)}`);
      const books = extractList(r.data);
      const items = books.map(b => normalizeItem(b, 'animex')).filter(Boolean);
      return res.json({ status: true, provider, data: items });
    }

    // Default: NartoDrama Search API
    const searchUrl = `${NARTO_HOST}/search?lang=id-ID&q=${encodeURIComponent(query)}`;
    const r = await client.get(searchUrl);
    const raw = r.data;
    const rawItems = (raw && Array.isArray(raw.items)) ? raw.items : [];
    let items = [];
    const seen = new Set();

    for (const it of rawItems) {
      let rawUrl = it.url || `/detail/watch/${it.id}?lang=id-ID`;
      let fullUrl = rawUrl.startsWith('/') ? NARTO_HOST + rawUrl : rawUrl;
      if (seen.has(fullUrl)) continue;
      seen.add(fullUrl);

      items.push({
        id: fullUrl,
        book_id: fullUrl,
        url: fullUrl,
        provider: 'nartodrama',
        title: String(it.title || 'Drama').replace(/^Buka\s+["']?|["']?$/g, '').trim(),
        cover: cleanImageUrl(it.poster_url || it.cover),
        episode: (it.tags && it.tags.length > 0) ? it.tags.slice(0, 2).join(' • ') : 'Full Eps',
        description: String(it.description || '').trim()
      });
    }

    res.json({ status: true, provider: 'nartodrama', data: items });
  } catch (err) {
    res.status(500).json({ status: false, error: err.message, data: [] });
  }
});

// Helper: Ensure URL ends with /1 if no episode number is present for NartoDrama
function ensureEpisodeNumUrl(url) {
  if (!url) return url;
  const cleanBase = url.split('?')[0].replace(/\/+$/, '');
  if (!/\/\d+$/.test(cleanBase) && cleanBase.includes('/detail/watch/')) {
    return cleanBase + '/1?lang=id-ID';
  }
  return url;
}

app.get('/api/episodes', async (req, res) => {
  const provider = req.query.provider || 'nartodrama';
  const book_id = req.query.book_id || req.query.id;
  let targetUrl = req.query.url;

  const cacheKey = `episodes:${provider}:${book_id || targetUrl}`;
  const cached = getCached(cacheKey);
  if (cached) return res.json(cached);

  try {
    if ((provider === 'dramabox' || provider === 'dramabox_dubindo') && book_id) {
      const [detailRes, epsRes] = await Promise.all([
        client.get(`${NUNO_API_BASE}/api/dramabox/detail?book_id=${book_id}`).catch(() => null),
        client.get(`${NUNO_API_BASE}/api/dramabox/allepisode?book_id=${book_id}`).catch(() => null)
      ]);

      const detailData = detailRes?.data?.data || detailRes?.data || {};
      const rawEps = epsRes?.data?.episodes || epsRes?.data?.data || epsRes?.data || [];

      const episodes = Array.isArray(rawEps) ? rawEps.map((ep, idx) => ({
        number: ep.episodeNo || ep.episode_num || ep.episodeNum || (idx + 1),
        chapter_id: String(ep.chapterId || ep.chapter_id || `${idx + 1}`),
        title: `Episode ${ep.episodeNo || ep.episode_num || (idx + 1)}`
      })) : [];

      const payload = {
        status: true,
        data: {
          book_id,
          provider,
          title: detailData.bookName || detailData.title || 'DramaBox Series',
          cover: detailData.cover || detailData.coverW || detailData.coverWap,
          sinopsis: detailData.description || detailData.introduction || 'Tidak ada sinopsis.',
          info: `DramaBox • ${episodes.length} Episodes`,
          episodes
        }
      };
      setCached(cacheKey, payload, 5 * 60 * 1000);
      return res.json(payload);
    }

    if (provider === 'pinedrama' && book_id) {
      const detailRes = await sansekaiClient.get(`/pinedrama/detail?collection_id=${book_id}`).catch(() => null);
      const col = detailRes?.data?.collection || detailRes?.data?.data || detailRes?.data || {};
      const totalEps = parseInt(col.total_episodes || col.totalEpisodes || col.episode_cnt || '30') || 30;
      const episodes = [];
      for (let i = 1; i <= totalEps; i++) {
        episodes.push({
          number: i,
          chapter_id: String(i),
          title: `Episode ${i}`
        });
      }

      const payload = {
        status: true,
        data: {
          book_id,
          provider: 'pinedrama',
          title: col.title || col.name || 'PineDrama Series',
          cover: col.cover || col.cover_url,
          sinopsis: col.description || col.intro || 'Tidak ada sinopsis.',
          info: `PineDrama • ${totalEps} Episodes`,
          episodes
        }
      };
      setCached(cacheKey, payload, 5 * 60 * 1000);
      return res.json(payload);
    }

    if (provider === 'dramanova' && book_id) {
      const detailRes = await sansekaiClient.get(`/dramanova/detail?id=${book_id}`).catch(() => null);
      const d = detailRes?.data?.data || detailRes?.data || {};
      const totalEps = parseInt(d.totalEpisode || d.total_episode || '30') || 30;
      const episodes = [];
      for (let i = 1; i <= totalEps; i++) {
        episodes.push({
          number: i,
          chapter_id: String(i),
          title: `Episode ${i}`
        });
      }

      const payload = {
        status: true,
        data: {
          book_id,
          provider: 'dramanova',
          title: d.title || d.name || 'DramaNova Series',
          cover: d.cover || d.cover_url,
          sinopsis: d.intro || d.description || 'Tidak ada sinopsis.',
          info: `DramaNova • ${totalEps} Episodes`,
          episodes
        }
      };
      setCached(cacheKey, payload, 5 * 60 * 1000);
      return res.json(payload);
    }

    if (provider === 'goodshort' && book_id) {
      const [detailRes, epsRes] = await Promise.all([
        sansekaiClient.get(`/goodshort/detail?bookId=${book_id}`).catch(() => null),
        sansekaiClient.get(`/goodshort/allepisode?bookId=${book_id}`).catch(() => null)
      ]);
      const d = detailRes?.data?.data || detailRes?.data || {};
      const rawEps = epsRes?.data?.data || epsRes?.data?.episodes || [];
      let episodes = [];
      if (Array.isArray(rawEps) && rawEps.length > 0) {
        episodes = rawEps.map((ep, idx) => ({
          number: ep.chapter_index || ep.episodeNumber || (idx + 1),
          chapter_id: String(ep.chapter_id || ep.id || (idx + 1)),
          title: ep.chapter_name || `Episode ${idx + 1}`,
          playUrl: ep.video_url || ep.url
        }));
      } else {
        const total = parseInt(d.chapterCount || d.total_episodes || '30') || 30;
        for (let i = 1; i <= total; i++) {
          episodes.push({ number: i, chapter_id: String(i), title: `Episode ${i}` });
        }
      }

      const payload = {
        status: true,
        data: {
          book_id,
          provider: 'goodshort',
          title: d.bookName || d.title || 'GoodShort Series',
          cover: d.cover || d.coverW,
          sinopsis: d.introduction || d.description || 'Tidak ada sinopsis.',
          info: `GoodShort • ${episodes.length} Episodes`,
          episodes
        }
      };
      setCached(cacheKey, payload, 5 * 60 * 1000);
      return res.json(payload);
    }

    if (provider === 'microdrama' && book_id) {
      const detailRes = await client.get(`${NUNO_API_BASE}/api/microdrama/detail?book_id=${book_id}`).catch(() => null);
      const detailData = detailRes?.data?.data || detailRes?.data || {};
      const rawEps = detailData.episodes || [];

      const episodes = Array.isArray(rawEps) ? rawEps.map((ep, idx) => ({
        number: ep.chapterIndex || (idx + 1),
        chapter_id: String(ep.chapterId || ep.chapterIndex || `${idx + 1}`),
        title: ep.chapterName || `Episode ${idx + 1}`,
        playUrl: ep.playUrl || ep.url
      })) : [];

      return res.json({
        status: true,
        data: {
          book_id,
          provider: 'microdrama',
          title: detailData.bookName || detailData.title || 'MicroDrama Series',
          cover: detailData.cover,
          sinopsis: detailData.introduction || detailData.description || 'Tidak ada sinopsis.',
          info: `MicroDrama • ${episodes.length} Episodes`,
          episodes
        }
      });
    }

    if (provider === 'sodareels' && book_id) {
      const detailRes = await client.get(`${NUNO_API_BASE}/api/sodareels/detail?book_id=${book_id}`).catch(() => null);
      const detailData = detailRes?.data?.data || detailRes?.data || {};
      const rawEps = detailData.episodes || [];

      const episodes = Array.isArray(rawEps) ? rawEps.map((ep, idx) => ({
        number: ep.chapterIndex || (idx + 1),
        chapter_id: String(ep.chapterId || ep.chapterIndex || `${idx + 1}`),
        title: ep.chapterName || `Episode ${idx + 1}`,
        playUrl: ep.playUrl || ep.url
      })) : [];

      return res.json({
        status: true,
        data: {
          book_id,
          provider: 'sodareels',
          title: detailData.bookName || detailData.title || 'SodaReels Series',
          cover: detailData.cover,
          sinopsis: detailData.introduction || detailData.description || 'Tidak ada sinopsis.',
          info: `SodaReels • ${episodes.length} Episodes`,
          episodes
        }
      });
    }

    if ((provider === 'reelshortv2' || provider === 'reelshort') && book_id) {
      const [detailRes, epsRes] = await Promise.all([
        client.get(`${NUNO_API_BASE}/api/reelshortv2/detail?book_id=${book_id}`).catch(() => null),
        client.get(`${NUNO_API_BASE}/api/reelshortv2/allepisode?book_id=${book_id}`).catch(() => null)
      ]);

      const detailData = detailRes?.data || {};
      const rawChapters = epsRes?.data?.chapters || detailData.chapters || [];

      const episodes = Array.isArray(rawChapters) ? rawChapters.map((ch, idx) => ({
        number: idx + 1,
        chapter_id: String(ch.chapter_id || ch.id),
        title: ch.chapter_name || `Episode ${idx + 1}`
      })) : [];

      return res.json({
        status: true,
        data: {
          book_id,
          provider: 'reelshortv2',
          title: detailData.book_title || 'ReelShort Series',
          cover: detailData.book_pic || detailData.cover,
          sinopsis: detailData.special_desc || 'Tidak ada sinopsis.',
          info: `ReelShort • ${episodes.length} Episodes`,
          episodes
        }
      });
    }

    if (provider === 'netshort' && book_id) {
      const [detailRes, epsRes] = await Promise.all([
        client.get(`${NUNO_API_BASE}/api/netshort/detail?book_id=${book_id}`).catch(() => null),
        client.get(`${NUNO_API_BASE}/api/netshort/allepisode?book_id=${book_id}`).catch(() => null)
      ]);

      const detailData = detailRes?.data || {};
      const rawEps = epsRes?.data?.shortVideoList || epsRes?.data?.data || epsRes?.data || [];

      const episodes = Array.isArray(rawEps) ? rawEps.map((ep, idx) => ({
        number: ep.episode || (idx + 1),
        chapter_id: String(ep.shortVideoId || ep.id || `${idx + 1}`),
        title: `Episode ${ep.episode || (idx + 1)}`
      })) : [];

      return res.json({
        status: true,
        data: {
          book_id,
          provider: 'netshort',
          title: detailData.bookName || detailData.title || 'NetShort Series',
          cover: detailData.cover,
          sinopsis: detailData.introduction || 'Tidak ada sinopsis.',
          info: `NetShort • ${episodes.length} Episodes`,
          episodes
        }
      });
    }

    if (provider === 'nunodrama' && book_id) {
      const detailRes = await client.get(`${NUNO_API_BASE}/api/nunodrama/detail?book_id=${book_id}`).catch(() => null);
      const detailData = detailRes?.data?.data || detailRes?.data || {};
      const rawEps = detailData.episodes || detailData.episode_list || [];

      const episodes = Array.isArray(rawEps) ? rawEps.map((ep, idx) => ({
        number: ep.chapterIndex || ep.seqId || (idx + 1),
        chapter_id: String(ep.chapterId || ep.id || `${idx + 1}`),
        title: ep.chapterName || `Episode ${idx + 1}`
      })) : [];

      return res.json({
        status: true,
        data: {
          book_id,
          provider: 'nunodrama',
          title: detailData.title || detailData.bookName || 'NunoDrama Series',
          cover: detailData.cover,
          sinopsis: detailData.description || detailData.introduction || 'Tidak ada sinopsis.',
          info: `NunoDrama • ${episodes.length} Episodes`,
          episodes
        }
      });
    }

    if (provider === 'wetv' && book_id) {
      const [detailRes, epsRes] = await Promise.all([
        client.get(`${NUNO_API_BASE}/api/wetv/detail?book_id=${book_id}`).catch(() => null),
        client.get(`${NUNO_API_BASE}/api/wetv/episodes?book_id=${book_id}`).catch(() => null)
      ]);

      const detailData = detailRes?.data || {};
      const rawEps = epsRes?.data?.data || epsRes?.data || [];

      const episodes = Array.isArray(rawEps) ? rawEps.map((ep, idx) => ({
        number: idx + 1,
        chapter_id: String(ep.vid || ep.chapter_id || `${idx + 1}`),
        title: ep.title || `Episode ${idx + 1}`
      })) : [];

      return res.json({
        status: true,
        data: {
          book_id,
          provider: 'wetv',
          title: detailData.title || detailData.bookName || 'WeTV Drama',
          cover: detailData.cover_h || detailData.cover,
          sinopsis: detailData.introduction || detailData.subtitle || 'Tidak ada sinopsis.',
          info: `WeTV • ${episodes.length} Episodes`,
          episodes
        }
      });
    }

    if ((provider === 'shortmax_v2' || provider === 'shortmax') && book_id) {
      const [detailRes, epsRes] = await Promise.all([
        client.get(`${NUNO_API_BASE}/api/shortmax_v2/detail?drama_id=${book_id}`).catch(() => null),
        client.get(`${NUNO_API_BASE}/api/shortmax_v2/allepisode?drama_id=${book_id}`).catch(() => null)
      ]);

      const detailData = detailRes?.data?.data || detailRes?.data || {};
      const rawEps = epsRes?.data?.data || epsRes?.data || [];

      const episodes = Array.isArray(rawEps) ? rawEps.map((ep, idx) => ({
        number: idx + 1,
        chapter_id: `${idx + 1}`,
        title: `Episode ${idx + 1}`
      })) : [];

      return res.json({
        status: true,
        data: {
          book_id,
          provider: 'shortmax_v2',
          title: detailData.title || 'ShortMax Series',
          cover: detailData.cover,
          sinopsis: detailData.summary || 'Tidak ada sinopsis.',
          info: `ShortMax • ${episodes.length} Episodes`,
          episodes
        }
      });
    }

    if (provider === 'freereels' && book_id) {
      const [detailRes, epsRes] = await Promise.all([
        client.get(`${NUNO_API_BASE}/api/freereels/detail?book_id=${book_id}`).catch(() => null),
        client.get(`${NUNO_API_BASE}/api/freereels/allepisode?book_id=${book_id}`).catch(() => null)
      ]);

      const detailData = detailRes?.data || {};
      const rawEps = epsRes?.data?.episodes || epsRes?.data?.data || [];

      const episodes = Array.isArray(rawEps) ? rawEps.map((ep, idx) => ({
        number: idx + 1,
        chapter_id: String(ep.episodeId || ep.id || `${idx + 1}`),
        title: ep.title || `Episode ${idx + 1}`
      })) : [];

      return res.json({
        status: true,
        data: {
          book_id,
          provider: 'freereels',
          title: detailData.title || 'FreeReels Drama',
          cover: detailData.cover,
          sinopsis: detailData.description || 'Tidak ada sinopsis.',
          info: `FreeReels • ${episodes.length} Episodes`,
          episodes
        }
      });
    }

    if (provider === 'melolo' && book_id) {
      let detailData = {};
      let rawEps = [];

      try {
        const sanRes = await sansekaiClient.get(`/melolo/detail?book_id=${book_id}`);
        detailData = sanRes?.data?.data || sanRes?.data || {};
        rawEps = detailData.episodes || detailData.episode_list || [];
      } catch (e) {
        const [detailRes, epsRes] = await Promise.all([
          client.get(`${NUNO_API_BASE}/api/melolo/detail?book_id=${book_id}`).catch(() => null),
          client.get(`${NUNO_API_BASE}/api/melolo/allepisode?book_id=${book_id}`).catch(() => null)
        ]);
        detailData = detailRes?.data || {};
        rawEps = epsRes?.data?.episode_list || epsRes?.data?.data || [];
      }

      let episodes = [];
      if (Array.isArray(rawEps) && rawEps.length > 0) {
        episodes = rawEps.map((ep, idx) => ({
          number: ep.episode_number || ep.episode_num || (idx + 1),
          chapter_id: String(ep.vid || ep.videoId || ep.episode_id || ep.episode_number || (idx + 1)),
          title: ep.title || `Episode ${ep.episode_number || ep.episode_num || (idx + 1)}`
        }));
      } else {
        const total = parseInt(detailData.total_episodes || detailData.episode_count || '30') || 30;
        for (let i = 1; i <= total; i++) {
          episodes.push({ number: i, chapter_id: String(i), title: `Episode ${i}` });
        }
      }

      const payload = {
        status: true,
        data: {
          book_id,
          provider: 'melolo',
          title: detailData.title || detailData.bookName || 'MeloLo Series',
          cover: detailData.cover || detailData.cover_url,
          sinopsis: detailData.description || detailData.synopsis || 'Tidak ada sinopsis.',
          info: `MeloLo • ${episodes.length} Episodes`,
          episodes
        }
      };
      setCached(cacheKey, payload, 5 * 60 * 1000);
      return res.json(payload);
    }

    if (provider === 'animex' && book_id) {
      const detailRes = await client.get(`${NUNO_API_BASE}/api/animex/detail?book_id=${book_id}`).catch(() => null);
      const detailData = detailRes?.data?.data || detailRes?.data || {};
      const rawEps = detailData.episodes || [];

      const episodes = Array.isArray(rawEps) ? rawEps.map((ep, idx) => ({
        number: ep.chapterIndex || (idx + 1),
        chapter_id: String(ep.chapterId || ep.id || `${idx + 1}`),
        title: ep.chapterName || `Episode ${idx + 1}`
      })) : [];

      return res.json({
        status: true,
        data: {
          book_id,
          provider: 'animex',
          title: detailData.bookName || detailData.title || 'AnimeX Series',
          cover: detailData.cover,
          sinopsis: detailData.introduction || 'Tidak ada sinopsis.',
          info: `AnimeX • ${episodes.length} Episodes`,
          episodes
        }
      });
    }

    // Default Fallback: NartoDrama Web Scraper
    if (!targetUrl) return res.status(400).json({ status: false, error: 'Missing url or book_id param' });
    targetUrl = ensureEpisodeNumUrl(targetUrl);

    const r = await client.get(targetUrl);
    const $ = cheerio.load(r.data);

    let title = $('meta[property="og:title"]').attr('content') || $('title').text().replace('- Streaming Gratis', '').trim();
    let cover = $('meta[property="og:image"]').attr('content') || $('meta[name="twitter:image"]').attr('content') || '';
    if (!cover) {
      cover = $('img[src*="/poster/"], img[src*="/thumb"]').first().attr('src') || '';
    }
    cover = cleanImageUrl(cover);

    let sinopsis = $('p:contains("Sinopsis")').next('p').text().trim() || $('.synopsis, .description, p').first().text().trim() || 'Tidak ada sinopsis.';

    const episodes = [];
    const seenEp = new Set();

    const match = r.data.match(/episodeItemsRaw\s*=\s*(\[.*?\]);/s);
    if (match) {
      try {
        const rawEps = JSON.parse(match[1]);
        const cleanBase = targetUrl.split('?')[0].replace(/\/\d+$/, '');
        rawEps.forEach((ep) => {
          const num = ep.number || ep.route_episode_number || 1;
          const epUrl = `${cleanBase}/${num}?lang=id-ID`;
          if (!seenEp.has(epUrl)) {
            seenEp.add(epUrl);
            episodes.push({
              number: num,
              chapter_id: `${num}`,
              title: ep.title || `EP ${num}`,
              url: epUrl
            });
          }
        });
      } catch (e) { }
    }

    if (episodes.length === 0) {
      const langKeywords = ['Bahasa', 'English', '日本語', '한국어', '繁體中文', 'Español'];
      $('a[href*="/detail/watch/"]').each((_, el) => {
        const href = $(el).attr('href');
        const text = $(el).text().trim();
        if (!href || seenEp.has(href)) return;
        if (langKeywords.some(lang => text.includes(lang) || href.includes(`lang=`))) return;

        const isNumericEpUrl = /\/detail\/watch\/[^/]+\/\d+(?:\?|$)/.test(href);
        const isEpText = /^ep\s*\d+/i.test(text) || /^episode\s*\d+/i.test(text);

        if (isNumericEpUrl || isEpText) {
          seenEp.add(href);
          let fullUrl = href.startsWith('/') ? NARTO_HOST + href : href;
          const numMatch = href.match(/\/(\d+)(?:\?|$)/);
          episodes.push({
            number: numMatch ? parseInt(numMatch[1]) : 1,
            chapter_id: numMatch ? numMatch[1] : '1',
            title: text || 'Episode',
            url: fullUrl
          });
        }
      });
    }

    episodes.sort((a, b) => a.number - b.number);

    res.json({
      status: true,
      data: {
        title,
        cover,
        sinopsis,
        provider: 'nartodrama',
        info: 'Short Drama • Full Sub Indo',
        episodes
      }
    });
  } catch (err) {
    console.error('API episodes error:', err.message);
    res.status(500).json({ status: false, error: err.message });
  }
});

// Helper: Check stream URL health (Range probe to ensure 200 or 206)
async function checkStreamHealth(testUrl, referer = 'https://narto-drama.com/') {
  if (!testUrl) return false;
  try {
    const probe = await axios.get(testUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        'Referer': referer,
        'Range': 'bytes=0-10'
      },
      timeout: 3000,
      validateStatus: () => true
    });
    return probe.status === 200 || probe.status === 206;
  } catch (e) {
    return false;
  }
}

// Helper: Fetch fresh stream from Edge with multi-stage retry & generous timeout
async function fetchFreshStreamFromEdge(watchUrl, force = false) {
  if (!watchUrl || !watchUrl.includes('/detail/')) return null;
  try {
    const u = new URL(watchUrl);
    let pathname = u.pathname.replace(/\/+$/, '');
    if (!pathname.startsWith('/detail/watch/') && pathname.startsWith('/detail/')) {
      pathname = pathname.replace('/detail/', '/detail/watch/');
    }

    // Step 1: Fast cached refresh from Edge (1.3s response time, 8s timeout)
    if (!force) {
      try {
        const fastRsUrl = `https://edge.narto-drama.com/e/rs${pathname}/refresh-source?lang=id-ID`;
        const fastRes = await axios.get(fastRsUrl, {
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
            'Referer': watchUrl,
            'Accept': 'application/json, text/plain, */*'
          },
          timeout: 8000
        });
        if (fastRes.data && fastRes.data.ok) {
          const direct = fastRes.data.direct_play_url;
          const play = fastRes.data.play_url;
          if (direct && await checkStreamHealth(direct, watchUrl)) return direct;
          if (play && await checkStreamHealth(play, watchUrl)) return play;
          if (direct && direct.includes('cdn.narto-drama.com')) return direct;
        }
      } catch (e1) {
        console.warn('[Edge RS] Fast refresh failed, attempting forced upstream refresh...');
      }
    }

    // Step 2: Forced upstream refresh from Edge with generous 15s timeout
    const forceRsUrl = `https://edge.narto-drama.com/e/rs${pathname}/refresh-source?force=1&lang=id-ID`;
    const forceRes = await axios.get(forceRsUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        'Referer': watchUrl,
        'Accept': 'application/json, text/plain, */*'
      },
      timeout: 15000
    });
    if (forceRes.data && forceRes.data.ok) {
      const direct = forceRes.data.direct_play_url;
      const play = forceRes.data.play_url;
      if (direct && await checkStreamHealth(direct, watchUrl)) return direct;
      if (play && await checkStreamHealth(play, watchUrl)) return play;
      if (direct && direct.includes('cdn.narto-drama.com')) return direct;
    }
  } catch (e2) {
    console.warn('[Edge RS] Forced refresh error:', e2.message);
  }
  return null;
}

// ==========================================
// 5. Unified Episode Stream Direct URL Endpoint
// ==========================================
app.get('/api/stream-url', async (req, res) => {
  const provider = req.query.provider || 'nartodrama';
  const book_id = req.query.book_id;
  const chapter_id = req.query.chapter_id;
  const episode_num = req.query.episode_num || 1;
  let watchUrl = req.query.url;

  try {
    if ((provider === 'dramabox' || provider === 'dramabox_dubindo') && book_id) {
      const r = await client.get(`${NUNO_API_BASE}/api/dramabox/stream?book_id=${book_id}&episode_num=${episode_num}`);
      const sData = r.data?.data || r.data || {};
      const directUrl = sData.playUrl || sData.proxyUrl || sData.url;
      if (directUrl) {
        return res.json({
          status: true,
          data: {
            streamUrl: directUrl,
            resolutions: { 'Auto (HD)': directUrl }
          }
        });
      }
    }

    if (provider === 'pinedrama' && book_id) {
      const r = await sansekaiClient.get(`/pinedrama/episode?collection_id=${book_id}&episodeNumber=${episode_num}`).catch(() => null);
      const sData = r?.data?.data || r?.data || {};
      const directUrl = sData.video_url || sData.stream_url || sData.url || sData.playUrl || sData.streamUrl || (typeof sData === 'string' ? sData : null);
      if (directUrl) {
        return res.json({
          status: true,
          data: {
            streamUrl: directUrl,
            resolutions: { 'Auto (HD)': directUrl }
          }
        });
      }
    }

    if (provider === 'dramanova' && book_id) {
      const r = await sansekaiClient.get(`/dramanova/getvideo?id=${book_id}&ep=${episode_num}`).catch(() => null);
      const sData = r?.data?.data || r?.data || {};
      const directUrl = sData.url || sData.video_url || sData.playUrl || sData.streamUrl || (typeof sData === 'string' ? sData : null);
      if (directUrl) {
        return res.json({
          status: true,
          data: {
            streamUrl: directUrl,
            resolutions: { 'Auto (HD)': directUrl }
          }
        });
      }
    }

    if (provider === 'goodshort' && book_id) {
      const r = await sansekaiClient.get(`/goodshort/allepisode?bookId=${book_id}`).catch(() => null);
      const eps = r?.data?.data || r?.data?.episodes || [];
      const epObj = Array.isArray(eps) ? eps[episode_num - 1] : null;
      const rawUrl = epObj?.video_url || epObj?.url || epObj?.playUrl;
      if (rawUrl) {
        if (rawUrl.includes('.m3u8')) {
          const dec = await sansekaiClient.get(`/goodshort/decrypt?url=${encodeURIComponent(rawUrl)}`).catch(() => null);
          const decUrl = dec?.data?.data?.url || dec?.data?.url || rawUrl;
          return res.json({ status: true, data: { streamUrl: decUrl, resolutions: { 'Auto (HD)': decUrl } } });
        }
        return res.json({ status: true, data: { streamUrl: rawUrl, resolutions: { 'Auto (HD)': rawUrl } } });
      }
    }

    if (provider === 'microdrama' && book_id) {
      const r = await client.get(`${NUNO_API_BASE}/api/microdrama/stream?book_id=${book_id}&episode=${episode_num}`);
      const sData = r.data?.data || r.data || {};
      const directUrl = sData.playUrl || sData.proxyUrl || sData.url;
      let resolutions = {};
      if (sData.qualities && Array.isArray(sData.qualities)) {
        sData.qualities.forEach(q => {
          if (q.url) resolutions[q.quality || `${q.height}p`] = q.url;
        });
      }
      if (directUrl) {
        return res.json({
          status: true,
          data: {
            streamUrl: directUrl,
            resolutions: Object.keys(resolutions).length > 0 ? resolutions : { '720p (HD)': directUrl }
          }
        });
      }
    }

    if (provider === 'sodareels' && book_id) {
      const r = await client.get(`${NUNO_API_BASE}/api/sodareels/stream?book_id=${book_id}&episode=${episode_num}`);
      const sData = r.data?.data || r.data || {};
      const directUrl = sData.playUrl || sData.proxyUrl || sData.url;
      let resolutions = {};
      if (sData.qualities && Array.isArray(sData.qualities)) {
        sData.qualities.forEach(q => {
          if (q.url) resolutions[q.quality || `${q.height}p`] = q.url;
        });
      }
      if (directUrl) {
        return res.json({
          status: true,
          data: {
            streamUrl: directUrl,
            resolutions: Object.keys(resolutions).length > 0 ? resolutions : { '720p (HD)': directUrl }
          }
        });
      }
    }

    if ((provider === 'reelshortv2' || provider === 'reelshort') && book_id && chapter_id) {
      const r = await client.get(`${NUNO_API_BASE}/api/reelshortv2/stream?book_id=${book_id}&chapter_id=${chapter_id}`);
      const sData = r.data || {};
      const directUrl = sData.video_url || sData.playUrl;

      let resolutions = {};
      if (sData.streams && Array.isArray(sData.streams)) {
        sData.streams.forEach(s => {
          if (s.url) resolutions[`${s.dpi || 'HD'}p`] = s.url;
        });
      }

      if (directUrl) {
        return res.json({
          status: true,
          data: {
            streamUrl: directUrl,
            resolutions: Object.keys(resolutions).length > 0 ? resolutions : { '720p (HD)': directUrl }
          }
        });
      }
    }

    if (provider === 'netshort' && book_id) {
      const r = await client.get(`${NUNO_API_BASE}/api/netshort/stream?book_id=${book_id}&episode=${episode_num}`);
      const sData = r.data || {};
      const directUrl = sData.playUrl || sData.url || sData.proxyUrl;
      if (directUrl) {
        return res.json({
          status: true,
          data: {
            streamUrl: directUrl,
            resolutions: { 'Auto': directUrl }
          }
        });
      }
    }

    if (provider === 'nunodrama' && book_id && chapter_id) {
      const r = await client.get(`${NUNO_API_BASE}/api/nunodrama/stream?book_id=${book_id}&chapter_id=${chapter_id}`);
      const sData = r.data?.data || r.data || {};
      const directUrl = sData.url || sData.playUrl;
      if (directUrl) {
        return res.json({
          status: true,
          data: {
            streamUrl: directUrl,
            resolutions: { 'Auto': directUrl }
          }
        });
      }
    }

    if (provider === 'wetv' && book_id && chapter_id) {
      const r = await client.get(`${NUNO_API_BASE}/api/wetv/stream?book_id=${book_id}&chapter_id=${chapter_id}`);
      const sData = r.data || {};
      const directUrl = sData.playUrl || sData.url;
      if (directUrl) {
        return res.json({
          status: true,
          data: {
            streamUrl: directUrl,
            resolutions: { 'Auto': directUrl }
          }
        });
      }
    }

    if ((provider === 'shortmax_v2' || provider === 'shortmax') && book_id) {
      const r = await client.get(`${NUNO_API_BASE}/api/shortmax_v2/stream?drama_id=${book_id}&episode_index=${episode_num}`);
      const sData = r.data?.data || r.data || {};
      const directUrl = sData.videoUrl || sData.playUrl || sData.url;
      if (directUrl) {
        return res.json({
          status: true,
          data: {
            streamUrl: directUrl,
            resolutions: { 'Auto': directUrl }
          }
        });
      }
    }

    if (provider === 'freereels' && book_id && chapter_id) {
      const r = await client.get(`${NUNO_API_BASE}/api/freereels/stream?book_id=${book_id}&episode_id=${chapter_id}`);
      const sData = r.data || {};
      const directUrl = sData.playUrl || sData.video_url || sData.url;
      if (directUrl) {
        return res.json({
          status: true,
          data: {
            streamUrl: directUrl,
            resolutions: { 'Auto': directUrl }
          }
        });
      }
    }

    if (provider === 'melolo' && (book_id || chapter_id)) {
      let directUrl = null;
      let resolutions = {};

      if (chapter_id && String(chapter_id).length > 5) {
        try {
          const sanRes = await sansekaiClient.get(`/melolo/episode?videoId=${chapter_id}`);
          const sData = sanRes?.data || {};
          directUrl = sData.streamUrl || sData.url;
          if (sData.qualities && Array.isArray(sData.qualities)) {
            sData.qualities.forEach(q => {
              if (q.streamUrl || q.url) resolutions[q.definition || `${q.resolution}`] = q.streamUrl || q.url;
            });
          }
        } catch (e) {}
      }

      if (!directUrl) {
        const r = await client.get(`${NUNO_API_BASE}/api/melolo/stream?bookId=${book_id}&ep=${episode_num}`).catch(() => null);
        const sData = r?.data || {};
        directUrl = sData.playUrl || sData.url;
      }

      if (directUrl) {
        return res.json({
          status: true,
          data: {
            streamUrl: directUrl,
            resolutions: Object.keys(resolutions).length > 0 ? resolutions : { '720p (HD)': directUrl }
          }
        });
      }
    }

    if (provider === 'animex' && chapter_id) {
      const r = await client.get(`${NUNO_API_BASE}/api/animex/episode?chapter_id=${chapter_id}`);
      const sData = r.data?.data || r.data || {};
      const directUrl = sData.video_url || sData.playUrl || sData.url;
      if (directUrl) {
        return res.json({
          status: true,
          data: {
            streamUrl: directUrl,
            resolutions: { 'Auto': directUrl }
          }
        });
      }
    }



    // Default Fallback: NartoDrama Web Scraper
    if (!watchUrl) return res.status(400).json({ status: false, error: 'Missing url or provider params' });
    watchUrl = ensureEpisodeNumUrl(watchUrl);
    const isForceRefresh = req.query.refresh === '1';

    // If explicit refresh requested, go straight to fresh Edge refresh
    if (isForceRefresh) {
      const freshDirect = await fetchFreshStreamFromEdge(watchUrl, true);
      if (freshDirect) {
        return res.json({
          status: true,
          data: {
            streamUrl: freshDirect,
            resolutions: { '720p (HD)': freshDirect }
          }
        });
      }
    }

    const r = await client.get(watchUrl);
    const html = r.data;

    let streamUrl = null;
    let resolutions = {};

    const match = html.match(/episodeItemsRaw\s*=\s*(\[.*?\]);/s);
    if (match) {
      try {
        const episodesData = JSON.parse(match[1]);
        const numMatch = watchUrl.match(/\/(\d+)(?:\?|$)/);
        const targetNum = numMatch ? parseInt(numMatch[1]) : 1;

        let matched = episodesData.find(e => e.route_episode_number === targetNum || e.number === targetNum) || episodesData[0];
        if (matched) {
          if (matched.multi_resolutions && matched.multi_resolutions.length > 0) {
            matched.multi_resolutions.forEach(mr => {
              if (mr.stream_url) {
                resolutions[mr.label || 'HD'] = mr.stream_url;
              }
            });
          }
        }

        // Priority candidates: direct_play_url (permanent CDN) is prioritized over play_url (often has expired auth_key)
        const candidates = [];
        if (matched) {
          if (matched.direct_play_url) candidates.push(matched.direct_play_url);
          if (matched.multi_resolutions && matched.multi_resolutions.length > 0) {
            matched.multi_resolutions.forEach(mr => {
              if (mr.stream_url) candidates.push(mr.stream_url);
            });
          }
          if (matched.play_url) candidates.push(matched.play_url);
        }
        if (Object.values(resolutions).length > 0) {
          candidates.push(...Object.values(resolutions));
        }

        if (candidates.length === 0) {
          const $ = cheerio.load(html);
          const s = $('video source').attr('src') || $('video').attr('src');
          if (s) candidates.push(s);
          const m3u8Match = html.match(/https?:\\?\/\\?\/[^"'`]+\.(?:m3u8|mp4)[^"'`]+/g);
          if (m3u8Match) {
            m3u8Match.forEach(u => candidates.push(u.replace(/\\/g, '')));
          }
        }

        const normalizedCandidates = [...new Set(candidates.filter(Boolean))].map(u => {
          if (u.startsWith('/')) return 'https://cdn.narto-drama.com' + u;
          return u;
        });

        // Select the first healthy, working stream candidate
        for (const cand of normalizedCandidates) {
          if (await checkStreamHealth(cand, watchUrl)) {
            streamUrl = cand;
            break;
          }
        }

        // If all candidates in HTML failed (e.g. expired tokens), fetch fresh stream from Edge
        if (!streamUrl) {
          console.log(`[Stream-Url] All scraped candidates 403/invalid for ${watchUrl}, auto-refreshing fresh stream from Edge...`);
          streamUrl = await fetchFreshStreamFromEdge(watchUrl, false);
          if (!streamUrl) {
            streamUrl = await fetchFreshStreamFromEdge(watchUrl, true);
          }
        }
      } catch (e) { }
    }

    if (!streamUrl) {
      return res.status(404).json({ status: false, error: 'Stream URL not found or upstream video unavailable' });
    }

    res.json({
      status: true,
      data: {
        streamUrl,
        resolutions: Object.keys(resolutions).length > 0 ? resolutions : { '720p (HD)': streamUrl }
      }
    });
  } catch (err) {
    res.status(500).json({ status: false, error: err.message });
  }
});

// ==========================================
// 6. Enhanced HLS / Video Proxy Endpoint (/api/proxy-stream)
// ==========================================
app.all('/api/proxy-stream', async (req, res) => {
  // CORS Preflight & Base Headers
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Range, Accept-Encoding, Accept, Origin, Content-Type, Authorization');
  res.setHeader('Access-Control-Expose-Headers', 'Content-Range, Content-Length, Accept-Ranges, Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }

  const targetUrl = req.query.url;
  const watchReferer = req.query.referer || 'https://narto-drama.com/';

  if (!targetUrl) return res.status(400).send('Missing url parameter');

  try {
    const isM3u8 = targetUrl.includes('.m3u8') || targetUrl.includes('/playlist') || targetUrl.includes('.m3u');

    // Note: Do NOT forward 'Origin' to CDN/video servers as CDNs reject video GET with 410 Link Expired
    const headers = {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      'Referer': watchReferer,
      'Accept': '*/*'
    };

    if (req.headers.range) {
      headers['Range'] = req.headers.range;
    }

    const response = await axios({
      method: req.method === 'HEAD' ? 'HEAD' : 'GET',
      url: targetUrl,
      headers: headers,
      responseType: isM3u8 ? 'text' : 'stream',
      timeout: 25000,
      validateStatus: () => true
    });

    if (response.status >= 400) {
      console.warn(`Upstream video responded with ${response.status} for ${targetUrl}`);

      // Auto-Healing: If upstream returned 403 or 410 (expired token/CDN auth), auto-refresh from Edge on the fly!
      if ((response.status === 403 || response.status === 410) && watchReferer && watchReferer.includes('/detail/')) {
        console.log(`[Proxy Auto-Refresh] 403/410 Forbidden detected. Auto-refreshing fresh stream from Edge for ${watchReferer}...`);
        try {
          const freshUrl = await fetchFreshStreamFromEdge(watchReferer, true);
          if (freshUrl && freshUrl !== targetUrl) {
            console.log(`[Proxy Auto-Refresh] Successfully refreshed stream URL to: ${freshUrl}`);
            const newProxyUrl = `/api/proxy-stream?url=${encodeURIComponent(freshUrl)}&referer=${encodeURIComponent(watchReferer)}`;
            return res.redirect(302, newProxyUrl);
          }
        } catch (rfErr) {
          console.warn('[Proxy Auto-Refresh] On-the-fly refresh failed:', rfErr.message);
        }
      }

      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      return res.status(response.status).send(`Upstream returned ${response.status}`);
    }

    if (isM3u8) {
      let playlistText = response.data;
      const targetObj = new URL(targetUrl);
      const baseUrl = targetUrl.substring(0, targetUrl.lastIndexOf('/') + 1);

      const resolveUrl = (uri) => {
        if (!uri) return uri;
        if (uri.startsWith('http://') || uri.startsWith('https://')) return uri;
        if (uri.startsWith('/')) return `${targetObj.protocol}//${targetObj.host}${uri}`;
        return baseUrl + uri;
      };

      const rewrittenPlaylist = playlistText.split('\n').map(line => {
        const trimmed = line.trim();
        if (!trimmed) return line;

        // Handle tags containing URI attributes (e.g., #EXT-X-KEY:URI="...", #EXT-X-MAP:URI="...", #EXT-X-MEDIA:URI="...")
        if (trimmed.startsWith('#')) {
          if (trimmed.includes('URI="')) {
            return trimmed.replace(/URI="([^"]+)"/g, (match, rawUri) => {
              const absUri = resolveUrl(rawUri);
              const proxied = `/api/proxy-stream?url=${encodeURIComponent(absUri)}&referer=${encodeURIComponent(watchReferer)}`;
              return `URI="${proxied}"`;
            });
          }
          return line;
        }

        // Handle video segments or sub-playlists
        const absSegment = resolveUrl(trimmed);
        return `/api/proxy-stream?url=${encodeURIComponent(absSegment)}&referer=${encodeURIComponent(watchReferer)}`;
      }).join('\n');

      res.setHeader('Content-Type', 'application/vnd.apple.mpegurl; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      return res.send(rewrittenPlaylist);
    } else {
      // Video streaming socket settings: Keep-alive with 45s idle timeout so orphaned sockets close
      if (response.data && response.data.socket) {
        response.data.socket.setTimeout(45000);
        if (typeof response.data.socket.setKeepAlive === 'function') {
          response.data.socket.setKeepAlive(true, 10000);
        }
      }

      res.status(response.status);
      res.setHeader('Accept-Ranges', 'bytes');

      if (response.headers['content-type']) {
        res.setHeader('Content-Type', response.headers['content-type']);
      }
      if (response.headers['content-length']) {
        res.setHeader('Content-Length', response.headers['content-length']);
      }
      if (response.headers['content-range']) {
        res.setHeader('Content-Range', response.headers['content-range']);
      }
      // Cache video chunks / segments so playback does not stutter on repeated seeks
      res.setHeader('Cache-Control', 'public, max-age=86400, immutable');

      if (req.method === 'HEAD') {
        return res.end();
      }

      // Cleanup upstream stream whenever client disconnects, aborts, seeks, or finishes
      const cleanupStream = () => {
        if (response.data && typeof response.data.destroy === 'function') {
          response.data.destroy();
        }
      };

      req.on('close', cleanupStream);
      res.on('close', cleanupStream);
      res.on('finish', cleanupStream);

      // Handle stream errors safely without leaving unclosed sockets
      response.data.on('error', (streamErr) => {
        console.warn(`Upstream stream error for ${targetUrl}:`, streamErr.message);
        cleanupStream();
        if (!res.headersSent) {
          res.status(502).end();
        } else {
          res.end();
        }
      });

      return response.data.pipe(res);
    }
  } catch (err) {
    console.error(`Proxy stream error for ${targetUrl}:`, err.message);
    res.status(500).send(`Proxy error: ${err.message}`);
  }
});

if (!process.env.VERCEL) {
  const server = app.listen(PORT, () => {
    console.log(`DracinIndo Server running on http://localhost:${PORT}`);
  });

  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      console.error(`\n[Server Warning] Port ${PORT} sedang digunakan oleh instance DracinIndo lain.`);
      console.error(`Pastikan tidak ada instance terminal lain yang sedang berjalan.\n`);
    } else {
      console.error('[Server Error]', err.message);
    }
  });
}

export default app;
