import { getActiveSources, saveNewsItems, updateSourceSyncTime } from './db.js';
import { createScraper } from './scrapers/index.js';

export class ScraperEngine {
  constructor() {
    this.isSyncing = false;
    this.timer = null;
    this.syncListeners = [];
    this.sourceLastAttemptedAt = new Map();
  }

  // Register listener for real-time notification on frontend
  onSyncComplete(callback) {
    this.syncListeners.push(callback);
  }

  notifySyncComplete(results) {
    for (const listener of this.syncListeners) {
      try {
        listener(results);
      } catch (err) {
        console.error('Error notifying sync listener:', err.message);
      }
    }
  }

  parseSourceConfig(sourceRecord) {
    if (!sourceRecord.config) {
      return {};
    }

    if (typeof sourceRecord.config === 'object') {
      return sourceRecord.config;
    }

    try {
      return JSON.parse(sourceRecord.config);
    } catch (err) {
      console.warn(`[Engine] Failed to parse config for source ${sourceRecord.id}:`, err.message);
      return {};
    }
  }

  getSourceIntervalMs(sourceRecord, fallbackMs = 60000) {
    const config = this.parseSourceConfig(sourceRecord);
    const intervalMs = Number(config.interval_ms);

    if (Number.isFinite(intervalMs) && intervalMs > 0) {
      return intervalMs;
    }

    return fallbackMs;
  }

  getSourceLastActivityAt(sourceRecord) {
    const timestamps = [
      sourceRecord.last_synced_at,
      this.sourceLastAttemptedAt.get(sourceRecord.id)
    ]
      .map(value => {
        const parsed = value ? new Date(value) : null;
        return parsed && !Number.isNaN(parsed.getTime()) ? parsed : null;
      })
      .filter(Boolean);

    if (timestamps.length === 0) {
      return null;
    }

    return new Date(Math.max(...timestamps.map(date => date.getTime())));
  }

  shouldSyncSource(sourceRecord, now = new Date()) {
    const lastActivityAt = this.getSourceLastActivityAt(sourceRecord);
    if (!lastActivityAt) {
      return true;
    }

    const intervalMs = this.getSourceIntervalMs(sourceRecord);
    return now.getTime() - lastActivityAt.getTime() >= intervalMs;
  }

  /**
   * Synchronize a single source
   */
  async syncSource(sourceRecord) {
    const startTime = new Date();
    console.log(`[Engine] Syncing source: ${sourceRecord.name} (${sourceRecord.id})`);
    
    try {
      const scraper = createScraper(sourceRecord);
      const items = await scraper.fetch();
      
      if (items && items.length > 0) {
        const insertedCount = await saveNewsItems(items);
        const nowIso = new Date().toISOString();
        await updateSourceSyncTime(sourceRecord.id, nowIso);
        this.sourceLastAttemptedAt.set(sourceRecord.id, nowIso);
        
        console.log(`[Engine] Sync success for ${sourceRecord.id}: Saved ${insertedCount} new items.`);
        return {
          sourceId: sourceRecord.id,
          name: sourceRecord.name,
          success: true,
          totalFetched: items.length,
          newInserted: insertedCount,
          durationMs: Date.now() - startTime.getTime()
        };
      } else {
        const nowIso = new Date().toISOString();
        await updateSourceSyncTime(sourceRecord.id, nowIso);
        this.sourceLastAttemptedAt.set(sourceRecord.id, nowIso);
        
        console.log(`[Engine] Sync complete for ${sourceRecord.id}: No new items found.`);
        return {
          sourceId: sourceRecord.id,
          name: sourceRecord.name,
          success: true,
          totalFetched: 0,
          newInserted: 0,
          durationMs: Date.now() - startTime.getTime()
        };
      }
    } catch (err) {
      this.sourceLastAttemptedAt.set(sourceRecord.id, new Date().toISOString());
      console.error(`[Engine] Sync failed for source ${sourceRecord.id}:`, err.message);
      return {
        sourceId: sourceRecord.id,
        name: sourceRecord.name,
        success: false,
        error: err.message,
        durationMs: Date.now() - startTime.getTime()
      };
    }
  }

  /**
   * Synchronize all active sources
   */
  async syncAll(options = {}) {
    const { force = true } = options;

    if (this.isSyncing) {
      console.log('[Engine] Sync is already in progress, skipping...');
      return { success: false, message: 'Sync already in progress' };
    }

    this.isSyncing = true;
    const startTime = new Date();
    const syncResults = [];
    
    try {
      const activeSources = await getActiveSources();
      const now = new Date();
      const sourcesToSync = force
        ? activeSources
        : activeSources.filter(source => this.shouldSyncSource(source, now));

      console.log(`[Engine] Starting ${force ? 'global' : 'scheduled'} sync for ${sourcesToSync.length} sources (active: ${activeSources.length}).`);

      if (sourcesToSync.length === 0) {
        return {
          success: true,
          timestamp: now.toISOString(),
          durationMs: Date.now() - startTime.getTime(),
          results: [],
          totalNewItems: 0
        };
      }
      
      for (const source of sourcesToSync) {
        const res = await this.syncSource(source);
        syncResults.push(res);
      }
      
      const totalNewItems = syncResults.reduce((acc, curr) => acc + (curr.newInserted || 0), 0);
      const summary = {
        success: true,
        timestamp: new Date().toISOString(),
        durationMs: Date.now() - startTime.getTime(),
        results: syncResults,
        totalNewItems: totalNewItems
      };
      
      console.log(`[Engine] Global sync completed. Total new articles: ${totalNewItems}`);
      
      // Notify active event streams
      this.notifySyncComplete(summary);
      
      return summary;
    } catch (err) {
      console.error('[Engine] Critical error during global sync:', err.message);
      return {
        success: false,
        error: err.message
      };
    } finally {
      this.isSyncing = false;
    }
  }

  /**
   * Start periodic background sync
   */
  start(intervalMs = 60000) {
    if (this.timer) {
      console.log('[Engine] Background scheduler already running.');
      return;
    }

    console.log(`[Engine] Starting background scheduler (heartbeat: ${intervalMs / 1000}s)`);
    
    // Run immediate first sync
    this.syncAll({ force: true }).catch(err => console.error('[Engine] First sync failed:', err.message));
    
    // Schedule subsequent syncs
    this.timer = setInterval(() => {
      console.log('[Engine] Triggering scheduled periodic sync...');
      this.syncAll({ force: false }).catch(err => console.error('[Engine] Periodic sync failed:', err.message));
    }, intervalMs);
  }

  /**
   * Stop periodic background sync
   */
  stop() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
      console.log('[Engine] Background scheduler stopped.');
    }
  }
}

// Single instance for the application
const engine = new ScraperEngine();
export default engine;
