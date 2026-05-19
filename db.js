import sqlite3 from 'sqlite3';
import { promisify } from 'util';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dbPath = path.resolve(__dirname, 'news.db');
const BUILTIN_CLS_SOURCE_ID = 'cls-telegraph';
const LEGACY_CLS_INTERVAL_MS = 60000;
const BUILTIN_CLS_DEFAULT_CONFIG = {
  interval_ms: 10000,
  categories: ['all', 'watch', 'red', 'announcement', 'explain']
};

const db = new sqlite3.Database(dbPath, (err) => {
  if (err) {
    console.error('Error opening SQLite database:', err.message);
  } else {
    console.log('Connected to local SQLite database at:', dbPath);
  }
});

// Promisify database operations
db.runAsync = (sql, params = []) => new Promise((resolve, reject) => {
  db.run(sql, params, function onRun(err) {
    if (err) {
      reject(err);
      return;
    }

    resolve({
      lastID: this.lastID,
      changes: this.changes
    });
  });
});
db.allAsync = promisify(db.all).bind(db);
db.getAsync = promisify(db.get).bind(db);

// Initialize DB schema
export async function initDb() {
  await db.runAsync(`
    CREATE TABLE IF NOT EXISTS news_sources (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      type TEXT NOT NULL, -- 'api' or 'rss'
      config TEXT NOT NULL, -- JSON configuration
      is_active INTEGER DEFAULT 1,
      last_synced_at TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await db.runAsync(`
    CREATE TABLE IF NOT EXISTS news_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      source_id TEXT NOT NULL,
      unique_key TEXT NOT NULL UNIQUE,
      title TEXT,
      content TEXT NOT NULL,
      url TEXT,
      published_at TEXT NOT NULL, -- ISO string
      category TEXT,
      is_bold INTEGER DEFAULT 0,
      raw_data TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (source_id) REFERENCES news_sources (id) ON DELETE CASCADE
    )
  `);

  // Create an index for faster querying
  await db.runAsync(`
    CREATE INDEX IF NOT EXISTS idx_news_items_published_at 
    ON news_items (published_at DESC)
  `);
  
  await db.runAsync(`
    CREATE INDEX IF NOT EXISTS idx_news_items_unique_key
    ON news_items (unique_key)
  `);

  // Insert default sources if they don't exist
  await insertDefaultSources();
}

async function insertDefaultSources() {
  const defaultSources = [
    {
      id: BUILTIN_CLS_SOURCE_ID,
      name: '财联社电报 (Cls Telegraph)',
      type: 'api',
      config: JSON.stringify(BUILTIN_CLS_DEFAULT_CONFIG),
      is_active: 1
    },
    {
      id: 'rss-wallstreetcn',
      name: '华尔街见闻 RSS',
      type: 'rss',
      config: JSON.stringify({
        interval_ms: 120000, // Sync every 2 minutes
        url: 'https://wallstreetcn.com/rss'
      }),
      is_active: 0 // Inactive by default, user can toggle on
    },
    {
      id: 'rss-jin10-news',
      name: '金十数据新闻 RSS',
      type: 'rss',
      config: JSON.stringify({
        interval_ms: 120000,
        url: 'https://rsshub.app/jin10/news' // Example RSSHub route
      }),
      is_active: 1
    }
  ];

  for (const src of defaultSources) {
    await db.runAsync(`
      INSERT OR IGNORE INTO news_sources (id, name, type, config, is_active)
      VALUES (?, ?, ?, ?, ?)
    `, [src.id, src.name, src.type, src.config, src.is_active]);
  }

  await migrateBuiltinSourceIntervals();
}

function parseSourceConfig(config) {
  if (!config) {
    return {};
  }

  if (typeof config === 'object') {
    return config;
  }

  try {
    return JSON.parse(config);
  } catch (err) {
    console.warn('[DB] Failed to parse source config:', err.message);
    return {};
  }
}

async function migrateBuiltinSourceIntervals() {
  const row = await db.getAsync(`SELECT config FROM news_sources WHERE id = ?`, [BUILTIN_CLS_SOURCE_ID]);
  if (!row) {
    return;
  }

  const currentConfig = parseSourceConfig(row.config);
  const currentIntervalMs = Number(currentConfig.interval_ms);
  const shouldUpgradeInterval =
    !Number.isFinite(currentIntervalMs) ||
    currentIntervalMs <= 0 ||
    currentIntervalMs === LEGACY_CLS_INTERVAL_MS;

  if (!shouldUpgradeInterval) {
    return;
  }

  const nextConfig = {
    ...currentConfig,
    interval_ms: BUILTIN_CLS_DEFAULT_CONFIG.interval_ms,
    categories: Array.isArray(currentConfig.categories) && currentConfig.categories.length > 0
      ? currentConfig.categories
      : BUILTIN_CLS_DEFAULT_CONFIG.categories
  };

  await db.runAsync(`
    UPDATE news_sources SET config = ? WHERE id = ?
  `, [JSON.stringify(nextConfig), BUILTIN_CLS_SOURCE_ID]);

  console.log('[DB] Updated built-in cls-telegraph interval to 10 seconds.');
}

// Database helper functions
export async function getSources() {
  return await db.allAsync(`SELECT * FROM news_sources ORDER BY created_at ASC`);
}

export async function getActiveSources() {
  return await db.allAsync(`SELECT * FROM news_sources WHERE is_active = 1`);
}

export async function addSource(id, name, type, config) {
  return await db.runAsync(`
    INSERT INTO news_sources (id, name, type, config, is_active)
    VALUES (?, ?, ?, ?, 1)
  `, [id, name, type, JSON.stringify(config)]);
}

export async function updateSourceStatus(id, isActive) {
  return await db.runAsync(`
    UPDATE news_sources SET is_active = ? WHERE id = ?
  `, [isActive ? 1 : 0, id]);
}

export async function deleteSource(id) {
  return await db.runAsync(`
    DELETE FROM news_sources WHERE id = ?
  `, [id]);
}

export async function updateSourceSyncTime(id, syncTimeIso) {
  return await db.runAsync(`
    UPDATE news_sources SET last_synced_at = ? WHERE id = ?
  `, [syncTimeIso, id]);
}

export async function saveNewsItems(items) {
  if (!items || items.length === 0) return 0;
  
  let insertedCount = 0;
  for (const item of items) {
    try {
      const result = await db.runAsync(`
        INSERT OR IGNORE INTO news_items (
          source_id, unique_key, title, content, url, published_at, category, is_bold, raw_data
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `, [
        item.sourceId,
        item.uniqueKey,
        item.title || '',
        item.content,
        item.url || '',
        item.publishedAt,
        item.category || 'all',
        item.isBold ? 1 : 0,
        JSON.stringify(item.raw)
      ]);

      if (result.changes > 0) {
        insertedCount += result.changes;
      }
    } catch (err) {
      console.error('Error saving news item:', err.message);
    }
  }
  return insertedCount;
}

export async function getNewsItems(filters = {}, limit = 50, offset = 0) {
  let query = `SELECT * FROM news_items WHERE 1=1`;
  const params = [];

  if (filters.sourceId) {
    query += ` AND source_id = ?`;
    params.push(filters.sourceId);
  }
  
  if (filters.category) {
    query += ` AND category = ?`;
    params.push(filters.category);
  }

  if (filters.urgentOnly) {
    query += ` AND (is_bold = 1 OR category = 'red')`;
  }

  if (filters.search) {
    query += ` AND (content LIKE ? OR title LIKE ?)`;
    params.push(`%${filters.search}%`);
    params.push(`%${filters.search}%`);
  }

  query += ` ORDER BY published_at DESC LIMIT ? OFFSET ?`;
  params.push(limit, offset);

  return await db.allAsync(query, params);
}

export async function getStats() {
  const totalItems = await db.getAsync(`SELECT COUNT(*) as count FROM news_items`);
  const sourcesCount = await db.getAsync(`SELECT COUNT(*) as count FROM news_sources`);
  const activeSourcesCount = await db.getAsync(`SELECT COUNT(*) as count FROM news_sources WHERE is_active = 1`);
  const lastSync = await db.getAsync(`SELECT MAX(last_synced_at) as last_sync FROM news_sources`);
  
  return {
    totalArticles: totalItems ? totalItems.count : 0,
    totalSources: sourcesCount ? sourcesCount.count : 0,
    activeSources: activeSourcesCount ? activeSourcesCount.count : 0,
    lastSyncTime: lastSync ? lastSync.last_sync : null
  };
}

export default db;
