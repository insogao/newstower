export class BaseScraper {
  constructor(id, name, type, config = {}) {
    if (this.constructor === BaseScraper) {
      throw new Error('Abstract class BaseScraper cannot be instantiated directly.');
    }
    this.id = id;
    this.name = name;
    this.type = type; // 'api' or 'rss'
    this.config = config;
  }

  /**
   * Fetches the latest news items.
   * Must be overridden by subclasses.
   * @returns {Promise<Array<{
   *   sourceId: string,
   *   uniqueKey: string,
   *   title: string,
   *   content: string,
   *   url: string,
   *   publishedAt: string, -- ISO format string
   *   category: string,
   *   isBold: boolean,
   *   raw: any
   * }>>}
   */
  async fetch() {
    throw new Error('Method fetch() must be implemented by subclass.');
  }
}
