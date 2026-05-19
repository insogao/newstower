import { BaseScraper } from './BaseScraper.js';
import Parser from 'rss-parser';

const parser = new Parser({
  headers: {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  }
});

export class RssScraper extends BaseScraper {
  constructor(id, name, type, config = {}) {
    super(id, name, type, config);
    this.url = config.url;
  }

  async fetch() {
    if (!this.url) {
      console.warn(`[RssScraper] No URL configured for RSS source: ${this.id}`);
      return [];
    }

    console.log(`[RssScraper] Starting sync for URL: ${this.url}`);
    try {
      const feed = await parser.parseURL(this.url);
      console.log(`[RssScraper] Successfully fetched RSS feed: "${feed.title}". Found ${feed.items.length} items.`);
      
      return feed.items.map(item => {
        // Generate a stable unique key
        const sourceScopedKey = item.guid || item.link || `${item.isoDate || item.pubDate || 'unknown'}-${item.title || 'untitled'}`;
        const uniqueKey = `${this.id}-${sourceScopedKey}`;
        
        // Date parsing
        let publishedAt = new Date().toISOString();
        if (item.isoDate) {
          publishedAt = item.isoDate;
        } else if (item.pubDate) {
          try {
            publishedAt = new Date(item.pubDate).toISOString();
          } catch (e) {
            // keep current time
          }
        }

        // Clean up content: prefer contentSnippet (no HTML tags) over full content
        let content = item.contentSnippet || item.content || item.title || '';
        
        // Smart Urgent/Bold detection
        const urgentKeywords = ['BREAKING', 'Urgente', '加红', '紧急', '重磅', '闪电', '快讯', 'FLASH'];
        const isBold = urgentKeywords.some(keyword => 
          (item.title && item.title.toUpperCase().includes(keyword)) || 
          (content && content.toUpperCase().includes(keyword))
        );

        return {
          sourceId: this.id,
          uniqueKey: uniqueKey,
          title: item.title || '',
          content: content,
          url: item.link || '',
          publishedAt: publishedAt,
          category: isBold ? 'red' : 'rss',
          isBold: isBold,
          raw: {
            title: item.title,
            link: item.link,
            pubDate: item.pubDate,
            creator: item.creator,
            content: item.content,
            categories: item.categories
          }
        };
      });
    } catch (err) {
      console.error(`[RssScraper] Error fetching RSS from ${this.url}:`, err.message);
      return [];
    }
  }
}
