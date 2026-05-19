import express from 'express';
import cors from 'cors';
import path from 'path';
import { fileURLToPath } from 'url';
import engine from './engine.js';
import {
  initDb,
  getSources,
  addSource,
  updateSourceStatus,
  deleteSource,
  getNewsItems,
  getStats
} from './db.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Server-Sent Events clients list for real-time notifications
let sseClients = [];

// SSE endpoint
app.get('/api/events', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  
  // CORS header for SSE in case of cross-origin requests
  res.setHeader('Access-Control-Allow-Origin', '*');

  sseClients.push(res);
  console.log(`[Server] SSE Client connected. Total clients: ${sseClients.length}`);

  // Send initial message
  res.write(`data: ${JSON.stringify({ type: 'connected', message: 'Real-time financial feed active' })}\n\n`);

  req.on('close', () => {
    sseClients = sseClients.filter(client => client !== res);
    console.log(`[Server] SSE Client disconnected. Total clients: ${sseClients.length}`);
  });
});

// Broadcast sync results to all connected SSE clients
function broadcastSyncResults(results) {
  const data = JSON.stringify({ type: 'sync_complete', data: results });
  sseClients.forEach(client => {
    client.write(`data: ${data}\n\n`);
  });
}

// REST API Endpoints

// 1. Get news items with filters
app.get('/api/news', async (req, res) => {
  try {
    const limit = parseInt(req.query.limit) || 50;
    const offset = parseInt(req.query.offset) || 0;
    const filters = {
      sourceId: req.query.sourceId,
      category: req.query.category,
      urgentOnly: req.query.urgentOnly === 'true',
      search: req.query.search
    };

    const items = await getNewsItems(filters, limit, offset);
    res.json({ success: true, count: items.length, data: items });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 2. Get all news sources
app.get('/api/sources', async (req, res) => {
  try {
    const sources = await getSources();
    res.json({ success: true, data: sources });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 3. Add a new news source
app.post('/api/sources', async (req, res) => {
  try {
    const { name, type, config } = req.body;
    
    if (!name || !type || !config) {
      return res.status(400).json({ success: false, error: 'Missing required fields: name, type, config' });
    }

    if (type !== 'api' && type !== 'rss') {
      return res.status(400).json({ success: false, error: 'Type must be "api" or "rss"' });
    }

    // Auto generate an ID based on name/type
    const cleanName = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
    const id = `${type}-${cleanName}-${Math.floor(100 + Math.random() * 900)}`;

    await addSource(id, name, type, config);
    console.log(`[Server] New source added: ${name} (${id})`);

    res.status(201).json({ success: true, data: { id, name, type, config, is_active: 1 } });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 4. Toggle active status of a source
app.put('/api/sources/:id/toggle', async (req, res) => {
  try {
    const { id } = req.params;
    const { is_active } = req.body;

    if (is_active === undefined) {
      return res.status(400).json({ success: false, error: 'Missing field: is_active' });
    }

    await updateSourceStatus(id, is_active);
    console.log(`[Server] Source toggled: ${id} -> is_active: ${is_active}`);
    
    res.json({ success: true, message: `Source ${id} active state updated to ${is_active}` });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 5. Delete a news source
app.delete('/api/sources/:id', async (req, res) => {
  try {
    const { id } = req.params;
    await deleteSource(id);
    console.log(`[Server] Deleted source: ${id}`);
    res.json({ success: true, message: `Source ${id} deleted successfully` });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 6. Manual trigger for synchronization
app.post('/api/sync', async (req, res) => {
  try {
    console.log('[Server] Manual synchronization triggered.');
    const results = await engine.syncAll();
    res.json({ success: true, data: results });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 7. Get database and synchronization metrics
app.get('/api/stats', async (req, res) => {
  try {
    const stats = await getStats();
    res.json({ success: true, data: stats });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Catch-all route for SPA fallback (redirect unknown routes to UI)
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// Initialize database, engine, and start server
async function startServer() {
  try {
    console.log('[Server] Initializing database...');
    await initDb();
    
    console.log('[Server] Hooking up synchronization engine events...');
    engine.onSyncComplete((results) => {
      broadcastSyncResults(results);
    });

    console.log('[Server] Starting synchronization engine...');
    // Check due sources frequently; each source still respects its own interval_ms setting.
    engine.start(5000);

    app.listen(PORT, () => {
      console.log(`==================================================`);
      console.log(`🚀 Financial News Monitoring App is live!`);
      console.log(`🖥️  Frontend URL: http://localhost:${PORT}`);
      console.log(`📡 SSE Event Endpoint: http://localhost:${PORT}/api/events`);
      console.log(`==================================================`);
    });
  } catch (err) {
    console.error('[Server] Fatal startup error:', err.message);
    process.exit(1);
  }
}

startServer();
