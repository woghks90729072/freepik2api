const express = require('express');
const fetch = require('node-fetch');

const app = express();
app.use(express.json());

const PORT = process.env.PORT || 3000;
const COOKIE = process.env.COOKIE || '';
const USER_ID = process.env.USER_ID || '';

function getXsrfToken(cookieStr) {
  const match = cookieStr.match(/XSRF-TOKEN=([^;]+)/);
  if (!match) return null;
  return decodeURIComponent(match[1]);
}

function extractUserId(cookieStr) {
  if (USER_ID) return USER_ID;
  const match = cookieStr.match(/UID=([^;]+)/);
  return match ? match[1] : '';
}

class FreepikClient {
  constructor(cookie) {
    this.cookie = cookie;
    this.xsrfToken = getXsrfToken(cookie);
    this.userId = extractUserId(cookie);
    if (!this.xsrfToken) console.error('[ERROR] XSRF-TOKEN not found in cookie string');
    if (!this.userId) console.error('[ERROR] UID not found in cookie string and USER_ID not set');
  }

  get baseHeaders() {
    return {
      'accept': 'application/json',
      'content-type': 'application/json',
      'x-requested-with': 'XMLHttpRequest',
      'x-xsrf-token': this.xsrfToken,
      'cookie': this.cookie,
      'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      'origin': 'https://www.freepik.com',
      'referer': 'https://www.freepik.com/pikaso/ai-image-generator'
    };
  }

  async startGeneration({ prompt, numImages = 1, aspectRatio = '1:1', mode = 'auto' }) {
    const url = `https://www.freepik.com/pikaso/api/start-tti-v2?lang=en_US&user_id=${this.userId}`;
    const body = { mode, prompt, references: [], num_images: numImages, aspect_ratio: aspectRatio, color_palette: null, color_palette_id: null, variations: false, force_credits: false };
    const res = await fetch(url, { method: 'POST', headers: this.baseHeaders, body: JSON.stringify(body) });
    if (!res.ok) { const err = await res.text(); throw new Error(`start-tti-v2 failed (${res.status}): ${err}`); }
    return res.json();
  }

  async render({ prompt, family, requestToken, width = 1024, height = 1024, aspectRatio = '1:1', mode = 'auto', imageIndex = 0, numImages = 1, negativePrompt = '', seed = null }) {
    const url = `https://pikaso-data.freepik.com/pikaso/api/render/v4?lang=en_US&user_id=${this.userId}`;
    const body = { tool: 'text-to-image', mode, family, prompt, negative_prompt: negativePrompt, width, height, seed: seed || Math.floor(Math.random() * 999999), aspect_ratio: aspectRatio, request_token: requestToken, force_credits: false, metadata: {}, smart_prompt: true, image_index: imageIndex, num_images: numImages };
    const res = await fetch(url, { method: 'POST', headers: this.baseHeaders, body: JSON.stringify(body) });
    if (!res.ok) { const err = await res.text(); throw new Error(`render/v4 failed (${res.status}): ${err}`); }
    return res.json();
  }

  async pollCreation(creationId, maxAttempts = 30, intervalMs = 2000) {
    const url = `https://www.freepik.com/pikaso/api/creations?ids[]=${creationId}&lang=en_US&user_id=${this.userId}`;
    for (let i = 0; i < maxAttempts; i++) {
      const res = await fetch(url, { method: 'GET', headers: this.baseHeaders });
      if (!res.ok) throw new Error(`Poll failed (${res.status})`);
      const data = await res.json();
      const creation = data.data?.[0];
      if (!creation) { await sleep(intervalMs); continue; }
      if (creation.status === 'completed') {
        return { id: creation.id, status: 'completed', url: creation.url, preview: creation.preview, large_preview: creation.large_preview, prompt: creation.metadata?.prompt, model: creation.metadata?.mode, seed: creation.metadata?.seed, width: creation.metadata?.width, height: creation.metadata?.height, is_watermarked: creation.is_watermarked };
      }
      if (creation.status === 'failed') throw new Error(`Generation failed: ${JSON.stringify(creation.metadata)}`);
      await sleep(intervalMs);
    }
    throw new Error('Generation timed out');
  }

  async generate({ prompt, numImages = 1, aspectRatio = '1:1', size = '1024x1024', mode = 'auto', negativePrompt = '', seed = null }) {
    const [width, height] = size.split('x').map(Number);
    console.log(`[1/3] Starting generation: "${prompt}" (${numImages} images)`);
    const startResult = await this.startGeneration({ prompt, numImages, aspectRatio, mode });
    const { family, request_tokens } = startResult;
    console.log(`[1/3] Got family: ${family}, tokens: ${request_tokens.length}`);
    console.log(`[2/3] Submitting ${numImages} render request(s)...`);
    const renderPromises = [];
    for (let i = 0; i < numImages; i++) {
      renderPromises.push(this.render({ prompt, family, requestToken: request_tokens[i], width, height, aspectRatio, mode, imageIndex: i, numImages, negativePrompt, seed }));
    }
    const renderResults = await Promise.all(renderPromises);
    const creationIds = renderResults.map(r => r.creation.id);
    console.log(`[2/3] Render submitted, creation IDs: ${creationIds.join(', ')}`);
    console.log('[3/3] Polling for completion...');
    const results = await Promise.all(creationIds.map(id => this.pollCreation(id)));
    console.log(`[3/3] All ${results.length} image(s) completed!`);
    return results;
  }

  async getWallet() {
    const url = `https://www.freepik.com/pikaso/api/wallet?lang=en_US&user_id=${this.userId}`;
    return (await fetch(url, { method: 'GET', headers: this.baseHeaders })).json();
  }

  async getLimits() {
    const url = `https://www.freepik.com/pikaso/api/limits?lang=en_US&user_id=${this.userId}`;
    return (await fetch(url, { method: 'GET', headers: this.baseHeaders })).json();
  }
}

function sleep(ms) { return new Promise(resolve => setTimeout(resolve, ms)); }

let client = null;
function getClient() {
  if (!client) { if (!COOKIE) throw new Error('COOKIE environment variable is not set'); client = new FreepikClient(COOKIE); }
  return client;
}

app.get('/', (req, res) => {
  res.json({ service: 'freepik2api', version: '1.0.0', status: 'running', endpoints: { 'POST /v1/images/generate': 'Generate images from text prompt', 'POST /v1/images/generations': 'OpenAI-compatible endpoint', 'GET /v1/account/wallet': 'Check wallet/credits', 'GET /v1/account/limits': 'Check usage limits' } });
});

app.post('/v1/images/generate', async (req, res) => {
  try {
    const { prompt, num_images = 1, aspect_ratio = '1:1', size = '1024x1024', mode = 'auto', negative_prompt = '', seed = null } = req.body;
    if (!prompt) return res.status(400).json({ error: 'prompt is required' });
    if (num_images < 1 || num_images > 4) return res.status(400).json({ error: 'num_images must be between 1 and 4' });
    const results = await getClient().generate({ prompt, numImages: num_images, aspectRatio: aspect_ratio, size, mode, negativePrompt: negative_prompt, seed });
    res.json({ success: true, data: results.map(r => ({ url: r.url, preview: r.preview, prompt: r.prompt, model: r.model, seed: r.seed, width: r.width, height: r.height })) });
  } catch (err) { console.error('[ERROR]', err.message); res.status(500).json({ error: err.message }); }
});

app.post('/v1/images/generations', async (req, res) => {
  try {
    const { prompt, n = 1, size = '1024x1024', model = 'auto' } = req.body;
    if (!prompt) return res.status(400).json({ error: { message: 'prompt is required' } });
    const sizeToAspect = { '1024x1024': '1:1', '1024x1792': '9:16', '1792x1024': '16:9', '512x512': '1:1', '768x1024': '3:4', '1024x768': '4:3' };
    const results = await getClient().generate({ prompt, numImages: Math.min(n, 4), aspectRatio: sizeToAspect[size] || '1:1', size, mode: model });
    res.json({ created: Math.floor(Date.now() / 1000), data: results.map(r => ({ url: r.url, revised_prompt: r.prompt })) });
  } catch (err) { console.error('[ERROR]', err.message); res.status(500).json({ error: { message: err.message } }); }
});

app.get('/v1/account/wallet', async (req, res) => {
  try { res.json(await getClient().getWallet()); } catch (err) { res.status(500).json({ error: err.message }); }
});

app.get('/v1/account/limits', async (req, res) => {
  try { res.json(await getClient().getLimits()); } catch (err) { res.status(500).json({ error: err.message }); }
});

app.listen(PORT, () => { console.log(`\n  freepik2api v1.0.0 | Port: ${PORT} | Cookie: ${COOKIE ? 'SET' : 'NOT SET'}\n`); });
