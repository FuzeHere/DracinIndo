import axios from 'axios';

async function runTestSuite() {
  const BASE = 'http://localhost:3001';
  let passed = 0;
  let failed = 0;

  async function test(name, fn) {
    process.stdout.write(`Testing ${name}... `);
    try {
      await fn();
      console.log('✅ PASSED');
      passed++;
    } catch (err) {
      console.log(`❌ FAILED: ${err.message}`);
      failed++;
    }
  }

  console.log('=== DRACININDO FULL SUITE TEST ===\n');

  // 1. Providers list
  await test('GET /api/providers', async () => {
    const res = await axios.get(`${BASE}/api/providers`);
    if (!res.data.status || !Array.isArray(res.data.data) || res.data.data.length < 5) {
      throw new Error('Invalid providers response');
    }
  });

  // 2. DramaBox Catalog
  let sampleDramaBoxId = null;
  await test('GET /api/ongoing (dramabox)', async () => {
    const res = await axios.get(`${BASE}/api/ongoing?provider=dramabox&page=1`);
    if (!res.data.status || !res.data.data || res.data.data.length === 0) {
      throw new Error('Empty dramabox data');
    }
    sampleDramaBoxId = res.data.data[0].book_id;
  });

  // 3. DramaBox Episodes
  await test('GET /api/episodes (dramabox)', async () => {
    if (!sampleDramaBoxId) throw new Error('No sampleDramaBoxId');
    const res = await axios.get(`${BASE}/api/episodes?provider=dramabox&book_id=${sampleDramaBoxId}`);
    if (!res.data.status || !res.data.data.episodes || res.data.data.episodes.length === 0) {
      throw new Error('Empty episodes data');
    }
  });

  // 4. DramaBox Stream URL
  await test('GET /api/stream-url (dramabox)', async () => {
    if (!sampleDramaBoxId) throw new Error('No sampleDramaBoxId');
    const res = await axios.get(`${BASE}/api/stream-url?provider=dramabox&book_id=${sampleDramaBoxId}&episode_num=1`);
    if (!res.data.status || !res.data.data.streamUrl) {
      throw new Error('No streamUrl returned');
    }
  });

  // 5. MicroDrama Catalog
  let sampleMicroDramaId = null;
  await test('GET /api/ongoing (microdrama)', async () => {
    const res = await axios.get(`${BASE}/api/ongoing?provider=microdrama&page=1`);
    if (!res.data.status || !res.data.data || res.data.data.length === 0) {
      throw new Error('Empty microdrama data');
    }
    sampleMicroDramaId = res.data.data[0].book_id;
  });

  // 6. MicroDrama Episodes & Stream
  await test('GET /api/episodes (microdrama)', async () => {
    if (!sampleMicroDramaId) throw new Error('No sampleMicroDramaId');
    const res = await axios.get(`${BASE}/api/episodes?provider=microdrama&book_id=${sampleMicroDramaId}`);
    if (!res.data.status || !res.data.data.episodes || res.data.data.episodes.length === 0) {
      throw new Error('Empty microdrama episodes');
    }
  });

  // 7. SodaReels Catalog
  await test('GET /api/ongoing (sodareels)', async () => {
    const res = await axios.get(`${BASE}/api/ongoing?provider=sodareels&page=1`);
    if (!res.data.status || !res.data.data || res.data.data.length === 0) {
      throw new Error('Empty sodareels data');
    }
  });

  // 8. Search endpoint
  await test('GET /api/search (query: cinta, provider: dramabox)', async () => {
    const res = await axios.get(`${BASE}/api/search?q=cinta&provider=dramabox`);
    if (!res.data.status || !Array.isArray(res.data.data)) {
      throw new Error('Invalid search response');
    }
  });

  // 9. AnimeX Catalog
  await test('GET /api/ongoing (animex)', async () => {
    const res = await axios.get(`${BASE}/api/ongoing?provider=animex&page=1`);
    if (!res.data.status || !Array.isArray(res.data.data)) {
      throw new Error('Invalid animex response');
    }
  });

  // 10. NartoDrama Scraper fallback
  await test('GET /api/ongoing (nartodrama)', async () => {
    const res = await axios.get(`${BASE}/api/ongoing?provider=nartodrama&page=1`);
    if (!res.data.status || !Array.isArray(res.data.data)) {
      throw new Error('Invalid nartodrama response');
    }
  });

  // 11. DramaBox Dub Indo Catalog
  await test('GET /api/ongoing (dramabox_dubindo)', async () => {
    const res = await axios.get(`${BASE}/api/ongoing?provider=dramabox_dubindo&page=1`);
    if (!res.data.status || !Array.isArray(res.data.data)) {
      throw new Error('Invalid dramabox_dubindo response');
    }
  });

  // 12. PineDrama Catalog
  await test('GET /api/ongoing (pinedrama)', async () => {
    const res = await axios.get(`${BASE}/api/ongoing?provider=pinedrama&page=1`);
    if (!res.data.status || !Array.isArray(res.data.data)) {
      throw new Error('Invalid pinedrama response');
    }
  });

  console.log(`\n================================`);
  console.log(`Results: ${passed} PASSED, ${failed} FAILED`);
  console.log(`================================`);
  process.exit(failed > 0 ? 1 : 0);
}

runTestSuite();
