import { BaseScraper } from './BaseScraper.js';
import axios from 'axios';
import crypto from 'crypto';

export class ClsTelegraphScraper extends BaseScraper {
  constructor(id, name, type, config = {}) {
    super(id, name, type, config);
    this.categories = config.categories || ['all'];
    this.rn = config.rn || 20;
    this.sv = config.sv || '7.7.5';
  }

  computeSign(paramStr) {
    // SHA1
    const sha1 = crypto.createHash('sha1');
    sha1.update(paramStr);
    const sha1Result = sha1.digest('hex');
    
    // MD5
    const md5 = crypto.createHash('md5');
    md5.update(sha1Result);
    return md5.digest('hex');
  }

  async fetchCategory(category) {
    const lastTime = Math.floor(Date.now() / 1000);
    
    // Construct and sort parameters alphabetically
    // Parameters: app, category (if not 'all'), last_time, os, rn, sv
    // Alphabetical: app, category, last_time, os, rn, sv
    const paramParts = [];
    paramParts.push(`app=CailianpressWeb`);
    
    if (category && category !== 'all') {
      paramParts.push(`category=${category}`);
    }
    
    paramParts.push(`last_time=${lastTime}`);
    paramParts.push(`os=web`);
    paramParts.push(`rn=${this.rn}`);
    paramParts.push(`sv=${this.sv}`);
    
    const paramStr = paramParts.join('&');
    const sign = this.computeSign(paramStr);
    
    const url = `https://www.cls.cn/v1/roll/get_roll_list?${paramStr}&sign=${sign}`;
    
    const response = await axios.get(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        'Referer': 'https://www.cls.cn/telegraph',
        'Accept': 'application/json, text/plain, */*',
        'Accept-Language': 'zh-CN,zh;q=0.9',
      },
      timeout: 10000 // 10s timeout
    });

    if (response.data && response.data.errno === 0 && response.data.data && response.data.data.roll_data) {
      return response.data.data.roll_data.map(item => {
        // Convert ctime (seconds timestamp) to ISO date string
        const publishedDate = new Date(item.ctime * 1000).toISOString();
        
        // Extract title if present (usually inside 【】 in brief/content)
        let title = item.title || '';
        let content = item.content || item.brief || '';
        
        if (!title && content.startsWith('【')) {
          const match = content.match(/^【(.*?)】/);
          if (match) {
            title = match[1];
            // Remove the title prefix from content for a cleaner presentation
            content = content.replace(/^【.*?】/, '').trim();
          }
        }

        return {
          sourceId: this.id,
          uniqueKey: `cls-${item.id}`,
          title: title,
          content: content,
          url: `https://www.cls.cn/detail/${item.id}`,
          publishedAt: publishedDate,
          category: category === 'all' ? (item.level === 'A' || item.bold ? 'red' : 'all') : category,
          isBold: item.bold === 1 || item.level === 'A' || category === 'red',
          raw: item
        };
      });
    } else {
      console.warn(`[ClsTelegraphScraper] Non-zero errno or empty data for category ${category}:`, response.data);
      return [];
    }
  }

  async fetch() {
    console.log(`[ClsTelegraphScraper] Starting sync for categories: ${this.categories.join(', ')}`);
    const allItems = [];
    const seenKeys = new Set();

    for (const category of this.categories) {
      try {
        const items = await this.fetchCategory(category);
        for (const item of items) {
          if (!seenKeys.has(item.uniqueKey)) {
            seenKeys.add(item.uniqueKey);
            allItems.push(item);
          }
        }
        // Small delay between category requests to be polite
        await new Promise(resolve => setTimeout(resolve, 500));
      } catch (err) {
        console.error(`[ClsTelegraphScraper] Error fetching category ${category}:`, err.message);
      }
    }

    console.log(`[ClsTelegraphScraper] Completed sync. Fetched ${allItems.length} unique items.`);
    return allItems;
  }
}
