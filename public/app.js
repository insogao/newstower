// Global Application State
const state = {
  newsItems: [],
  sources: [],
  filters: {
    sourceId: '',
    category: '',
    search: '',
    urgentOnly: false
  },
  pagination: {
    limit: 20,
    offset: 0,
    hasMore: true
  },
  isSyncing: false
};

// ==========================================================================
// Initialization
// ==========================================================================

document.addEventListener('DOMContentLoaded', () => {
  initApp();
});

function initApp() {
  // Start clock
  startClock();
  startRelativeTimeRefresh();
  
  // Bind UI Events
  bindEvents();
  
  // Fetch initial data
  loadInitialData();
  
  // Connect to SSE
  connectSSE();
}

// Live Header Clock
function startClock() {
  const timeEl = document.getElementById('current-time');
  setInterval(() => {
    const now = new Date();
    timeEl.textContent = now.toTimeString().split(' ')[0];
  }, 1000);
}

function startRelativeTimeRefresh() {
  refreshRelativeTimeLabels();
  setInterval(refreshRelativeTimeLabels, 1000);
}

// Bind UI event listeners
function bindEvents() {
  // Filters
  document.getElementById('filter-search').addEventListener('input', debounce((e) => {
    state.filters.search = e.target.value.trim();
    resetAndReloadFeed();
  }, 400));
  
  document.getElementById('filter-source').addEventListener('change', (e) => {
    state.filters.sourceId = e.target.value;
    resetAndReloadFeed();
  });
  
  document.getElementById('filter-category').addEventListener('change', (e) => {
    state.filters.category = e.target.value;
    resetAndReloadFeed();
  });

  document.getElementById('btn-toggle-urgent').addEventListener('click', (e) => {
    state.filters.urgentOnly = !state.filters.urgentOnly;
    const btn = document.getElementById('btn-toggle-urgent');
    if (state.filters.urgentOnly) {
      btn.classList.add('active');
    } else {
      btn.classList.remove('active');
    }
    resetAndReloadFeed();
  });

  // Sync Now Button
  document.getElementById('btn-sync-now').addEventListener('click', triggerManualSync);
  
  // Load More Button
  document.getElementById('btn-load-more').addEventListener('click', loadMoreNews);
  
  // Close Toast
  document.getElementById('btn-close-toast').addEventListener('click', hideToast);

  // Add Source Collapsible Toggle
  const addSourceCard = document.getElementById('add-source-card');
  document.getElementById('btn-open-add-source').addEventListener('click', () => {
    addSourceCard.classList.remove('collapsed');
  });
  document.getElementById('btn-close-add-source').addEventListener('click', () => {
    addSourceCard.classList.add('collapsed');
  });

  // Source Type fields selector
  const srcTypeSelect = document.getElementById('src-type');
  const rssFields = document.getElementById('rss-config-fields');
  const apiFields = document.getElementById('api-config-fields');
  const rssUrlInput = document.getElementById('src-rss-url');

  srcTypeSelect.addEventListener('change', (e) => {
    if (e.target.value === 'rss') {
      rssFields.style.display = 'block';
      apiFields.style.display = 'none';
      rssUrlInput.setAttribute('required', 'required');
    } else {
      rssFields.style.display = 'none';
      apiFields.style.display = 'block';
      rssUrlInput.removeAttribute('required');
    }
  });

  // Add Source Form Submit
  document.getElementById('form-add-source').addEventListener('submit', handleAddSourceSubmit);
}

// Helper to debounce inputs (e.g. search keyword)
function debounce(func, wait) {
  let timeout;
  return function executedFunction(...args) {
    const later = () => {
      clearTimeout(timeout);
      func(...args);
    };
    clearTimeout(timeout);
    timeout = setTimeout(later, wait);
  };
}

// Load starting data
async function loadInitialData() {
  await Promise.all([
    fetchSources(),
    fetchStats()
  ]);
  // Fetch news feed only after sources are loaded (to match ids correctly)
  await fetchNews(false);
}

// ==========================================================================
// API Handlers (REST Calls)
// ==========================================================================

async function fetchStats() {
  try {
    const res = await fetch('/api/stats');
    const json = await res.json();
    if (json.success) {
      updateStatsUI(json.data);
    }
  } catch (err) {
    console.error('Error fetching statistics:', err.message);
  }
}

async function fetchSources() {
  try {
    const res = await fetch('/api/sources');
    const json = await res.json();
    if (json.success) {
      state.sources = json.data;
      updateSourcesUI(json.data);
    }
  } catch (err) {
    console.error('Error fetching sources:', err.message);
  }
}

async function fetchNews(append = false) {
  const feedContainer = document.getElementById('news-feed-list');
  const loadMoreBtn = document.getElementById('btn-load-more');
  
  if (!append) {
    feedContainer.innerHTML = `
      <div class="loading-state">
        <i class="fa-solid fa-circle-notch fa-spin"></i>
        <p>正在获取实时快讯，请稍候...</p>
      </div>
    `;
    state.pagination.offset = 0;
  }

  try {
    const { sourceId, category, search, urgentOnly } = state.filters;
    const { limit, offset } = state.pagination;
    
    // Construct query parameters
    const params = new URLSearchParams({
      limit: limit,
      offset: offset
    });
    
    if (sourceId) params.append('sourceId', sourceId);
    if (category) params.append('category', category);
    if (search) params.append('search', search);
    if (urgentOnly) params.append('urgentOnly', 'true');

    const res = await fetch(`/api/news?${params.toString()}`);
    const json = await res.json();

    if (json.success) {
      const items = json.data;
      
      if (!append) {
        feedContainer.innerHTML = '';
        state.newsItems = [];
      }
      
      if (items.length === 0 && !append) {
        feedContainer.innerHTML = `
          <div class="empty-state">
            <i class="fa-solid fa-folder-open"></i>
            <p>暂无符合当前过滤条件的快讯内容</p>
          </div>
        `;
        loadMoreBtn.style.display = 'none';
        state.pagination.hasMore = false;
        return;
      }

      state.newsItems.push(...items);
      renderNewsItems(items, append);
      
      // Determine if there are more items
      if (items.length < limit) {
        loadMoreBtn.style.display = 'none';
        state.pagination.hasMore = false;
      } else {
        loadMoreBtn.style.display = 'block';
        state.pagination.hasMore = true;
      }
    }
  } catch (err) {
    console.error('Error fetching news feed:', err.message);
    feedContainer.innerHTML = `
      <div class="empty-state">
        <i class="fa-solid fa-circle-exclamation" style="color: var(--status-red);"></i>
        <p>数据获取出错：${err.message}</p>
      </div>
    `;
  }
}

// Reset page and reload feed
function resetAndReloadFeed() {
  state.pagination.offset = 0;
  state.pagination.hasMore = true;
  fetchNews(false);
}

// Load more paginated news items
async function loadMoreNews() {
  if (!state.pagination.hasMore) return;
  
  state.pagination.offset += state.pagination.limit;
  const loadMoreBtn = document.getElementById('btn-load-more');
  const originalHtml = loadMoreBtn.innerHTML;
  
  loadMoreBtn.setAttribute('disabled', 'disabled');
  loadMoreBtn.innerHTML = `<i class="fa-solid fa-circle-notch fa-spin"></i> <span>正在加载...</span>`;
  
  await fetchNews(true);
  
  loadMoreBtn.removeAttribute('disabled');
  loadMoreBtn.innerHTML = originalHtml;
}

// Manual synchronization execution
async function triggerManualSync() {
  if (state.isSyncing) return;
  
  state.isSyncing = true;
  const syncBtn = document.getElementById('btn-sync-now');
  const syncIcon = document.getElementById('sync-icon');
  
  syncBtn.setAttribute('disabled', 'disabled');
  syncIcon.classList.add('spinning');
  
  try {
    const res = await fetch('/api/sync', { method: 'POST' });
    const json = await res.json();
    
    if (json.success && json.data.success) {
      const summary = json.data;
      console.log('Manual sync complete:', summary);
      
      // Update UI
      await loadInitialData();
      
      // Show Toast Notification
      showToast(`数据同步完成！成功抓取 ${summary.results.length} 个信息源，写入 ${summary.totalNewItems} 条新快讯。`);
    } else {
      showToast('同步过程中发现错误：' + (json.data.error || '接口请求失败'));
    }
  } catch (err) {
    console.error('Error during manual sync:', err.message);
    showToast('同步失败，请检查网络或服务端日志：' + err.message);
  } finally {
    state.isSyncing = false;
    syncBtn.removeAttribute('disabled');
    syncIcon.classList.remove('spinning');
  }
}

// Toggle active state of a source
async function toggleSource(sourceId, isActive) {
  try {
    const res = await fetch(`/api/sources/${sourceId}/toggle`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ is_active: isActive })
    });
    
    const json = await res.json();
    if (json.success) {
      fetchStats();
      fetchSources(); // Reload active status & metadata
      // Trigger background sync for newly activated sources
      fetchNews(false);
    }
  } catch (err) {
    console.error('Error toggling source:', err.message);
  }
}

// Delete source from DB
async function handleDeleteSource(sourceId) {
  if (!confirm('你确定要删除该数据源及关联的配置吗？这不会删除已收录的历史快讯。')) return;

  try {
    const res = await fetch(`/api/sources/${sourceId}`, {
      method: 'DELETE'
    });
    
    const json = await res.json();
    if (json.success) {
      showToast('成功移除了该数据源。');
      loadInitialData();
    }
  } catch (err) {
    console.error('Error deleting source:', err.message);
  }
}

// Add new News Source Form Submit
async function handleAddSourceSubmit(e) {
  e.preventDefault();
  
  const name = document.getElementById('src-name').value.trim();
  const type = document.getElementById('src-type').value;
  const interval = parseInt(document.getElementById('src-interval').value) * 1000; // to ms
  
  let config = {
    interval_ms: interval
  };
  
  if (type === 'rss') {
    const url = document.getElementById('src-rss-url').value.trim();
    config.url = url;
  } else {
    // API
    const checkedCats = Array.from(document.querySelectorAll('input[name="api-cats"]:checked')).map(el => el.value);
    if (checkedCats.length === 0) {
      alert('对于 API 类型，请至少勾选一个监测分类！');
      return;
    }
    config.categories = checkedCats;
    config.rn = 20;
    config.sv = '7.7.5';
  }

  try {
    const res = await fetch('/api/sources', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, type, config })
    });
    
    const json = await res.json();
    if (json.success) {
      showToast(`成功接入新数据源: "${name}"。系统已开启后台轮询！`);
      
      // Reset & collapse form
      document.getElementById('form-add-source').reset();
      document.getElementById('add-source-card').classList.add('collapsed');
      
      // Reload UI
      await loadInitialData();
    } else {
      alert('添加失败: ' + json.error);
    }
  } catch (err) {
    console.error('Error adding source:', err.message);
    alert('提交数据时出错: ' + err.message);
  }
}

// ==========================================================================
// SSE Real-Time Event Listener
// ==========================================================================

function connectSSE() {
  const statusEl = document.getElementById('connection-status');
  const statusTextEl = statusEl.querySelector('.status-text');
  
  console.log('[SSE] Connecting to real-time events...');
  const eventSource = new EventSource('/api/events');

  eventSource.onopen = () => {
    console.log('[SSE] Connected to backend event stream successfully.');
    statusEl.className = 'status-badge connected';
    statusTextEl.textContent = '实时连接就绪';
  };

  eventSource.onmessage = (event) => {
    const data = JSON.parse(event.data);
    
    if (data.type === 'connected') {
      console.log('[SSE] Handshake message:', data.message);
    } else if (data.type === 'sync_complete') {
      const summary = data.data;
      console.log('[SSE] Background sync notification received:', summary);
      
      // Trigger stats refresh
      fetchStats();
      
      if (summary.totalNewItems > 0) {
        // Play notification
        showToast(`[电报流更新] 后台已抓取 ${summary.totalNewItems} 条新快讯！点击右上角立即同步刷新。`);
        
        // If the user hasn't scrolled down (scrollTop is near 0) and doesn't have search text active,
        // we can automatically refresh the list or append to top.
        const feedContainer = document.getElementById('news-feed-list');
        const scrollPosition = feedContainer.scrollTop;
        const searchInput = document.getElementById('filter-search').value;
        
        if (scrollPosition < 50 && !searchInput) {
          console.log('[SSE] Auto-reloading news feed at top scroll.');
          fetchNews(false);
        }
      }
    }
  };

  eventSource.onerror = (err) => {
    console.warn('[SSE] Connection lost. Attempting reconnect...', err);
    statusEl.className = 'status-badge disconnected';
    statusTextEl.textContent = '离线/重连中';
  };
}

// ==========================================================================
// DOM Render Helpers
// ==========================================================================

function updateStatsUI(stats) {
  document.getElementById('stat-total-articles').textContent = stats.totalArticles.toLocaleString();
  document.getElementById('stat-active-sources').innerHTML = `${stats.activeSources} <span class="sub-text">/ ${stats.totalSources}</span>`;

  const lastSyncEl = document.getElementById('stat-last-sync-time');
  
  if (stats.lastSyncTime) {
    lastSyncEl.setAttribute('data-relative-time', stats.lastSyncTime);
    lastSyncEl.removeAttribute('data-relative-prefix');
  } else {
    lastSyncEl.removeAttribute('data-relative-time');
    lastSyncEl.removeAttribute('data-relative-prefix');
    lastSyncEl.textContent = '未同步';
  }

  refreshRelativeTimeLabels();
}

function updateSourcesUI(sources) {
  // 1. Populate Filter Source Dropdown
  const filterSelect = document.getElementById('filter-source');
  const currentSelected = filterSelect.value;
  
  filterSelect.innerHTML = `<option value="">所有数据源 (All Sources)</option>`;
  sources.forEach(src => {
    const option = document.createElement('option');
    option.value = src.id;
    option.textContent = src.name;
    if (src.id === currentSelected) option.setAttribute('selected', 'selected');
    filterSelect.appendChild(option);
  });

  // 2. Populate Sidebar Config List
  const sourcesList = document.getElementById('sidebar-sources-list');
  sourcesList.innerHTML = '';

  if (sources.length === 0) {
    sourcesList.innerHTML = '<p class="empty-state-small" style="font-size:0.8rem;color:var(--text-dark);text-align:center;">暂无任何接入的数据源</p>';
    return;
  }

  sources.forEach(src => {
    const isChecked = src.is_active === 1 ? 'checked' : '';
    const typeLabel = src.type === 'api' ? 'API 接口' : 'RSS 订阅';
    const relativeSync = src.last_synced_at
      ? `<span class="source-sync-time" data-relative-time="${src.last_synced_at}">${formatRelativeTime(src.last_synced_at)}</span>`
      : '未同步';
    
    const div = document.createElement('div');
    div.className = 'source-item';
    div.innerHTML = `
      <div class="source-info">
        <span class="source-name" title="${src.name}">${src.name}</span>
        <div class="source-meta">
          <span><i class="fa-solid fa-network-wired"></i> ${typeLabel}</span>
          <span><i class="fa-solid fa-clock"></i> ${relativeSync}</span>
        </div>
      </div>
      <div class="source-actions">
        <!-- Switch Toggle -->
        <label class="switch">
          <input type="checkbox" ${isChecked} onchange="toggleSource('${src.id}', this.checked)">
          <span class="slider"></span>
        </label>
        
        <!-- Delete Button -->
        <button class="btn-icon-small" onclick="handleDeleteSource('${src.id}')" title="删除该订阅">
          <i class="fa-solid fa-trash-can" style="color:var(--text-dark); font-size:0.75rem;"></i>
        </button>
      </div>
    `;
    sourcesList.appendChild(div);
  });
}

function renderNewsItems(items, append = false) {
  const container = document.getElementById('news-feed-list');
  
  items.forEach(item => {
    // Determine Friendly source name
    const sourceRecord = state.sources.find(s => s.id === item.source_id);
    const sourceName = sourceRecord ? sourceRecord.name : item.source_id;
    
    // Friendly category badges mapping
    let categoryBadgeHtml = '';
    const cat = item.category || 'all';
    
    if (cat === 'red' || item.is_bold === 1) {
      categoryBadgeHtml = `<span class="badge badge-red"><i class="fa-solid fa-fire"></i> 加红重磅</span>`;
    } else if (cat === 'watch') {
      categoryBadgeHtml = `<span class="badge badge-watch"><i class="fa-solid fa-eye"></i> 看盘盯盘</span>`;
    } else if (cat === 'announcement') {
      categoryBadgeHtml = `<span class="badge badge-announcement"><i class="fa-solid fa-bullhorn"></i> 公司公告</span>`;
    } else if (cat === 'explain') {
      categoryBadgeHtml = `<span class="badge badge-explain"><i class="fa-solid fa-chalkboard-user"></i> 市场解读</span>`;
    } else if (cat === 'rss') {
      categoryBadgeHtml = `<span class="badge badge-rss"><i class="fa-solid fa-square-rss"></i> RSS 订阅</span>`;
    } else {
      categoryBadgeHtml = `<span class="badge badge-all"><i class="fa-solid fa-hashtag"></i> 滚动快讯</span>`;
    }

    // Format absolute time in HH:mm:ss
    const pubDate = new Date(item.published_at);
    const absTime = pubDate.toTimeString().split(' ')[0].substring(0, 5); // HH:mm
    const dateLabel = `${pubDate.getMonth() + 1}月${pubDate.getDate()}日`;
    const relTime = `${dateLabel} (${formatRelativeTime(item.published_at)})`;
    
    // Parse Stock Codes & Ticker Highlighting in content
    const processedContent = highlightStockTickers(item.content);

    const isUrgentClass = (cat === 'red' || item.is_bold === 1) ? 'urgent' : '';

    const card = document.createElement('article');
    card.className = `news-card ${isUrgentClass}`;
    card.innerHTML = `
      <div class="news-meta-row">
        <div class="meta-left">
          <span class="time-badge">${absTime}</span>
          <span class="relative-time" data-relative-time="${item.published_at}" data-relative-prefix="${dateLabel}">${relTime}</span>
          ${categoryBadgeHtml}
        </div>
        <div class="meta-right">
          <span class="source-label">
            <i class="fa-solid fa-rss"></i> ${sourceName}
          </span>
        </div>
      </div>
      
      <div class="news-body">
        ${item.title ? `<h4 class="news-title">${item.title}</h4>` : ''}
        <p class="news-content">${processedContent}</p>
      </div>

      <div class="news-footer-row">
        <div class="footer-left">
          <span><i class="fa-solid fa-eye-low-vision"></i> 阅 ${item.raw_data ? (JSON.parse(item.raw_data).reading_num || '0') : '0'}</span>
        </div>
        <div class="footer-right">
          ${item.url ? `<a href="${item.url}" target="_blank"><span>阅读官方原文</span> <i class="fa-solid fa-arrow-up-right-from-square"></i></a>` : ''}
        </div>
      </div>
    `;
    
    container.appendChild(card);
  });

  refreshRelativeTimeLabels();
}

// Global click function for tickers to search instantly
window.searchStock = function(ticker) {
  const searchInput = document.getElementById('filter-search');
  searchInput.value = ticker;
  state.filters.search = ticker;
  resetAndReloadFeed();
};

// Expose source toggles to window object
window.toggleSource = toggleSource;
window.handleDeleteSource = handleDeleteSource;

// Parse & Highlight Stock Tickers
function highlightStockTickers(content) {
  if (!content) return '';
  
  // Matches typical Chinese stock symbols: sh60xxxx, sz00xxxx, sz30xxxx, etc. or .HK symbols
  // Also matches stock names mentioned next to codes or in brackets: (300750) or (600519)
  const tickerRegex = /\b((?:sh|sz|HK|hk|sh\.|sz\.)?\d{5,6}(?:\.HK|\.hk)?)\b/gi;
  
  return content.replace(tickerRegex, (match) => {
    return `<span class="stock-ticker" onclick="searchStock('${match}')"><i class="fa-solid fa-chart-line"></i> ${match}</span>`;
  });
}

// ==========================================================================
// Time Formatter Helpers
// ==========================================================================

function refreshRelativeTimeLabels() {
  document.querySelectorAll('[data-relative-time]').forEach((element) => {
    const timestamp = element.getAttribute('data-relative-time');
    if (!timestamp) {
      element.textContent = '未同步';
      return;
    }

    const relative = formatRelativeTime(timestamp);
    const prefix = element.getAttribute('data-relative-prefix');
    element.textContent = prefix ? `${prefix} (${relative})` : relative;
  });
}

function formatRelativeTime(dateString) {
  if (!dateString) return '未同步';

  const now = new Date();
  const date = new Date(dateString);
  if (Number.isNaN(date.getTime())) return '未知';
  const diffMs = now - date;
  
  if (diffMs < 0) return '刚刚';
  
  const diffSec = Math.floor(diffMs / 1000);
  const diffMin = Math.floor(diffSec / 60);
  const diffHour = Math.floor(diffMin / 60);
  const diffDay = Math.floor(diffHour / 24);

  if (diffSec < 60) {
    return `${diffSec} 秒前`;
  } else if (diffMin < 60) {
    return `${diffMin} 分钟前`;
  } else if (diffHour < 24) {
    return `${diffHour} 小时前`;
  } else if (diffDay < 7) {
    return `${diffDay} 天前`;
  } else {
    return `${date.getMonth() + 1}月${date.getDate()}日`;
  }
}

// ==========================================================================
// Notification Toast UI Actions
// ==========================================================================

let toastTimeout;
function showToast(message) {
  const toast = document.getElementById('toast-alert');
  const toastMsg = document.getElementById('toast-message');
  
  toastMsg.textContent = message;
  toast.classList.add('active');
  
  clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => {
    hideToast();
  }, 6000); // Hide after 6 seconds
}

function hideToast() {
  const toast = document.getElementById('toast-alert');
  toast.classList.remove('active');
}
