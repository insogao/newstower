import { ClsTelegraphScraper } from './ClsTelegraphScraper.js';
import { RssScraper } from './RssScraper.js';

/**
 * Creates a scraper instance based on its database model configuration.
 * @param {object} sourceDbRecord - The database row from news_sources
 * @returns {BaseScraper}
 */
export function createScraper(sourceDbRecord) {
  const { id, name, type, config } = sourceDbRecord;
  let parsedConfig = {};
  
  try {
    parsedConfig = typeof config === 'string' ? JSON.parse(config) : config;
  } catch (err) {
    console.error(`Failed to parse config for source ${id}:`, err.message);
  }

  if (type === 'api') {
    // Standard CLS API scraper
    return new ClsTelegraphScraper(id, name, type, parsedConfig);
  } else if (type === 'rss') {
    // Generic RSS scraper
    return new RssScraper(id, name, type, parsedConfig);
  } else {
    throw new Error(`Unsupported scraper type: ${type}`);
  }
}
