console.log('[加载] script.js 已加载');

function getRootPath() {
  const scripts = document.getElementsByTagName('script');
  for (let i = 0; i < scripts.length; i++) {
    const match = scripts[i].src && scripts[i].src.match(/^(.*\/)js\/script\.js(\?|$)/);
    if (match) return match[1];
  }
  const path = window.location.pathname;
  const dirPath = path.substring(0, path.lastIndexOf('/') + 1);
  const parts = dirPath.split('/').filter((p) => p && p.length > 0);
  return parts.length === 0 ? './' : '../'.repeat(parts.length);
}

/* 当前页面标识：兼容 /article/、/article/index.html 这类目录形式 */
function getPageKey() {
  let path = window.location.pathname;
  path = path.replace(/\/index\.html$/, '').replace(/\/+$/, '');
  const last = path.split('/').pop();
  return last || 'index';
}

let ROOT_PATH = getRootPath();
console.log('[信息] 网站根路径:', ROOT_PATH);

function setFavicon() {
  const link = document.querySelector('link[rel="icon"]');
  if (link) {
    link.href = ROOT_PATH + 'favicon.ico';
  } else {
    const newLink = document.createElement('link');
    newLink.rel = 'icon';
    newLink.href = ROOT_PATH + 'favicon.ico';
    document.head.appendChild(newLink);
  }
}
setFavicon();

/* ---------------- SPA 路由 ---------------- */
const SPA = {
  navigating: false,

  ANIM_OUT: 250,
  ANIM_IN: 300,
  SLIDE_PX: 40,

  pageStyles: [],
  pageScripts: [],

  baseStyles: [
    'css/style.css',
    'css/wallpaper.css',
    'css/skeleton.css',
    'css/article.css',
    'css/info.css',
    'css/top.css',
    'css/sidebar.css',
    'css/footer.css',
    'css/entrance.css',
    'font-awesome',
  ],

  isExternal(url) {
    try {
      return (
        new URL(url, window.location.href).origin !== window.location.origin
      );
    } catch {
      return true;
    }
  },

  isSamePage(url) {
    try {
      const a = new URL(url, window.location.href);
      const b = new URL(window.location.href);
      return a.pathname === b.pathname && a.search === b.search;
    } catch {
      return false;
    }
  },

  isBaseStyle(href) {
    return this.baseStyles.some((k) => href.includes(k));
  },

  clearPageAssets() {
    this.pageStyles.forEach((el) => el.remove());
    this.pageScripts.forEach((el) => el.remove());
    this.pageStyles = [];
    this.pageScripts = [];
  },

  injectStyles(doc, baseUrl) {
    const links = doc.querySelectorAll('link[rel="stylesheet"]');
    links.forEach((link) => {
      const href = link.getAttribute('href');
      if (!href) return;
      if (this.isBaseStyle(href)) return;

      const resolved = new URL(href, baseUrl).href;
      if (document.querySelector(`link[href="${resolved}"]`)) return;

      const newLink = document.createElement('link');
      newLink.rel = 'stylesheet';
      newLink.href = resolved;
      document.head.appendChild(newLink);
      this.pageStyles.push(newLink);
    });

    // 内联产物：页面级 <style data-page-asset="css"> 在 SPA 切换时注入
    doc.querySelectorAll('style[data-page-asset="css"]').forEach((old) => {
      const key = old.getAttribute('data-page-asset-key');
      if (key && document.querySelector(`style[data-page-asset-key="${key}"]`)) return;
      const el = document.createElement('style');
      if (key) el.setAttribute('data-page-asset-key', key);
      el.textContent = old.textContent;
      document.head.appendChild(el);
      this.pageStyles.push(el);
    });
  },

  executeExternalScripts(doc, baseUrl) {
    const scripts = doc.querySelectorAll('script[src]');
    scripts.forEach((old) => {
      const src = old.getAttribute('src');
      if (!src) return;

      if (/\/js\/(script|bg|theme)\.js(\?|$)/.test(src)) return;
      if (old.closest('.main-content')) return;

      const resolved = new URL(src, baseUrl).href;

      const s = document.createElement('script');
      s.src = resolved;
      if (old.type) s.type = old.type;
      s.async = false;
      document.head.appendChild(s);
      this.pageScripts.push(s);
    });

    // 内联产物：页面级 <script data-page-asset="js"> 在 SPA 切换时执行
    doc.querySelectorAll('script[data-page-asset="js"]').forEach((old) => {
      const s = document.createElement('script');
      s.textContent = old.textContent;
      s.async = false;
      document.head.appendChild(s);
      this.pageScripts.push(s);
    });
  },

  executeInlineScripts(container, baseUrl) {
    const scripts = container.querySelectorAll('script');
    scripts.forEach((old) => {
      const s = document.createElement('script');
      for (const attr of old.attributes) {
        s.setAttribute(attr.name, attr.value);
      }
      s.textContent = old.textContent;
      s.async = false;

      if (old.getAttribute('src')) {
        s.src = new URL(old.getAttribute('src'), baseUrl).href;
        document.head.appendChild(s);
        this.pageScripts.push(s);
      } else {
        old.parentNode.replaceChild(s, old);
      }
    });
  },

  animateOut(el) {
    const px = this.SLIDE_PX;
    const anim = el.animate(
      [
        { opacity: 1, transform: 'translateX(0)' },
        { opacity: 0, transform: `translateX(${px}px)` },
      ],
      {
        duration: this.ANIM_OUT,
        easing: 'cubic-bezier(0.4, 0, 1, 1)',
        fill: 'forwards',
      }
    );
    return anim.finished.catch(() => {});
  },

  animateIn(el) {
    const px = this.SLIDE_PX;
    const anim = el.animate(
      [
        { opacity: 0, transform: `translateX(${px}px)` },
        { opacity: 1, transform: 'translateX(0)' },
      ],
      {
        duration: this.ANIM_IN,
        easing: 'cubic-bezier(0, 0, 0.2, 1)',
        fill: 'forwards',
      }
    );
    return anim.finished.catch(() => {});
  },

  cancelAnimations(el) {
    if (typeof el.getAnimations === 'function') {
      el.getAnimations().forEach((a) => {
        try {
          a.cancel();
        } catch (_) {}
      });
    }
  },

  async navigate(url, push = true) {
    if (this.navigating) return;
    this.navigating = true;

    try {
      const targetUrl = new URL(url, window.location.href);

      if (targetUrl.origin !== window.location.origin) {
        window.location.href = targetUrl.href;
        return;
      }

      if (this.isSamePage(targetUrl.href)) return;

      // 目标是文章列表页：先把 articles.json 取起来，让它和页面 HTML、
      // 入场动画并行跑，骨架屏覆盖的时间才是真的在加载。
      if (
        window.PageManager &&
        /\/article\/(?:index\.html)?$/.test(targetUrl.pathname)
      ) {
        PageManager.prefetchArticles();
      } else if (
        window.PageManager &&
        /\/tools\/(?:index\.html)?$/.test(targetUrl.pathname)
      ) {
        PageManager.prefetchTools();
      }

      const res = await fetch(targetUrl.href);
      if (!res.ok) throw new Error('HTTP ' + res.status);

      const html = await res.text();
      const doc = new DOMParser().parseFromString(html, 'text/html');

      const newMain = doc.querySelector('.main-content');
      const currentMain = document.querySelector('.main-content');

      if (!newMain || !currentMain) {
        window.location.href = targetUrl.href;
        return;
      }

      document.dispatchEvent(new CustomEvent('spa:before-navigate'));

      this.cancelAnimations(currentMain);

      // 旧内容右滑淡出
      await this.animateOut(currentMain);

      // 清理上一页注册的卸载钩子
      if (typeof window.__pageCleanup === 'function') {
        try {
          window.__pageCleanup();
        } catch (e) {
          console.error('[SPA] pageCleanup 执行出错', e);
        }
        window.__pageCleanup = null;
      }

      // 清理旧资源 + 注入新样式
      this.clearPageAssets();
      this.injectStyles(doc, targetUrl.href);

      // 换掉主内容
      currentMain.innerHTML = newMain.innerHTML;

      // 同步类名（背景画布是固定元素，不随主内容切换）
      document.body.className = doc.body.className;

      if (doc.title) document.title = doc.title;

      if (push) {
        history.pushState(
          { spa: true },
          '',
          targetUrl.pathname + targetUrl.search + targetUrl.hash
        );
      }

      // SPA 换页后 URL 已变，重算根路径，避免相对资源被按旧目录解析
      ROOT_PATH = getRootPath();
      setFavicon();
      console.log('[信息] 网站根路径:', ROOT_PATH);

      // 重置上一页状态（骨架屏本身已经随目标页面的 HTML 一起换进来了）
      if (window.PageManager && PageManager.prepareContent) {
        PageManager.prepareContent();
      }

      // 注入并执行脚本
      this.executeExternalScripts(doc, targetUrl.href);
      this.executeInlineScripts(currentMain, targetUrl.href);

      // 取数和入场动画并行：动画还没跑完数据可能就到了，避免动画结束后再等
      const contentTask =
        window.PageManager && PageManager.initContent
          ? PageManager.initContent()
          : Promise.resolve();

      // 新内容（带骨架屏）右滑淡入
      await this.animateIn(currentMain);
      this.cancelAnimations(currentMain);

      await contentTask;

      document.dispatchEvent(
        new CustomEvent('spa:content-loaded', {
          detail: { url: targetUrl.href },
        })
      );

      window.scrollTo({ top: 0 });
    } catch (e) {
      console.error('[SPA] 导航失败，回退整页跳转', e);
      window.location.href = url;
    } finally {
      this.navigating = false;
    }
  },
};

/* 导航辅助函数 */
async function navigateTo(target) {
  const isLocal =
    location.hostname === 'localhost' ||
    location.hostname === '127.0.0.1' ||
    location.protocol === 'file:';

  let finalTarget = target;
  if (
    isLocal &&
    target &&
    !target.endsWith('.html') &&
    !target.endsWith('/')
  ) {
    finalTarget = target + '.html';
  }

  console.log('跳转到:', finalTarget);
  await SPA.navigate(finalTarget);
}

window.navigateTo = navigateTo;

/* ---------------- PageManager ---------------- */
const PageManager = {
  allArticles: [],
  articlesPromise: null,
  toolsPromise: null,
  articleCount: null,
  toolCount: null,
  skeletonHtml: null,
  searchText: '',
  activeTags: [],
  listContainer: null,
  currentPage: 1,
  pageSize: 10,
  totalPages: 0,
  filteredArticles: [],

  // localStorage 缓存键
  TAGS_CACHE_KEY: 'all_tags',
  TOOLS_TAGS_CACHE_KEY: 'all_tool_tags',

  // 列表加载失败时的文案与重试入口（文章 / 工具共用一套列表逻辑）
  listErrorText: '列表加载失败，请检查网络后重试。',
  currentListLoader: null,

  async init() {
    // 骨架屏由 article/index.html 直接输出，首屏不用等任何请求就能显示。
    // 这里同步补状态、绑事件，然后立刻并行开始取数据，不再被侧栏 / 统计项拖住。
    this.prepareContent();
    this.bindPopState();

    // 侧栏「文章 / 工具」数在任何页面都要显示；列表页会复用同一个请求
    this.prefetchArticles();
    this.prefetchTools();

    const contentTask = this.initContent();

    await Promise.all([
      this.loadTop(),
      this.loadSidebar(),
      this.loadFooter(),
    ]);

    this.bindHamburger();

    await contentTask;
  },

  /* 同步准备内容 */
  prepareContent() {
    // 重置与主内容相关的状态
    this.allArticles = [];
    this.searchText = '';
    this.activeTags = [];
    this.listContainer = null;
    this.currentPage = 1;
    this.totalPages = 0;
    this.filteredArticles = [];

    this.bindBackButton();

    const baseName = getPageKey();

    // 文章 / 工具列表页：骨架屏是 HTML 自带的，这里不再动态插，
    // 否则首屏要先跑完 JS 才有占位，数据一快就又变成「加载完才闪一下」。
    if (baseName === 'article' || baseName === 'tools') {
      // 同步渲染缓存标签，避免搜索卡片高度跳动
      const tagsFilter = document.querySelector('#tags-filter');
      const cacheKey =
        baseName === 'tools' ? this.TOOLS_TAGS_CACHE_KEY : this.TAGS_CACHE_KEY;
      if (tagsFilter && !tagsFilter.children.length) {
        try {
          const cached = localStorage.getItem(cacheKey);
          const tags = cached ? JSON.parse(cached) : null;
          if (Array.isArray(tags) && tags.length) {
            tagsFilter.innerHTML = tags
              .map(
                (tag) =>
                  `<span class="tag-filter-item" data-tag="${tag}">${tag}</span>`
              )
              .join('');
          }
        } catch (_) {}
      }
    }
  },

  /* 异步加载数据 */
  async initContent() {
    // 首次加载时 prepareContent 还没跑过，这里兜底一次（幂等）
    this.prepareContent();

    const baseName = getPageKey();
    if (baseName === 'article') {
      await this.loadArticleList();
    } else if (baseName === 'tools') {
      await this.loadToolsList();
    } else if (document.getElementById('announcement-container')) {
      // 首页公告：SPA 切回首页时主内容是新 DOM，需要重新加载
      await this.loadAnnouncement();
    }
  },

  bindPopState() {
    window.addEventListener('popstate', () => {
      SPA.navigate(window.location.href, false);
    });
  },

  async loadTop() {
    const container = document.getElementById('top-container');
    if (!container) return;

    try {
      const res = await fetch(ROOT_PATH + 'partials/top.html');
      if (!res.ok) throw new Error('Top 加载失败');
      const html = await res.text();
      container.innerHTML = html;

      // 顶栏里带主题开关，注入后同步它的状态
      if (window.Theme && window.Theme.sync) window.Theme.sync();
    } catch (error) {
      console.error('加载 top 出错:', error);
      container.innerHTML =
        '<div class="top glass-ground">顶部加载失败</div>';
    }
  },

  async loadSidebar() {
    const container = document.getElementById('sidebar-container');
    if (!container) return;

    try {
      const res = await fetch(ROOT_PATH + 'partials/sidebar.html');
      if (!res.ok) throw new Error('Sidebar 加载失败');
      const html = await res.text();
      container.innerHTML = html;
      // 侧栏可能是后到的，HTML 一插进来就补文章 / 工具数，不用等 GitHub 接口
      this.updateArticleCount();
      this.updateToolCount();
      await this.initGitHubData();
      this.bindEvents();
    } catch (error) {
      console.error('加载 sidebar 出错:', error);
      container.innerHTML =
        '<aside class="sidebar glass-ground">侧边栏加载失败</aside>';
    }
  },

  /* 文章数据：一次会话只请求一次，列表页 / 侧栏统计项共用同一个 Promise */
  fetchArticles() {
    if (!this.articlesPromise) {
      this.articlesPromise = (async () => {
        const res = await fetch(ROOT_PATH + 'articles.json');
        if (!res.ok) throw new Error('[文章] 加载文章列表失败');
        const articles = await res.json();
        // 列表固定按发布日期从新到旧展示，与 articles.json 里的书写顺序无关
        const sorted = this.sortByDateDesc(articles);

        this.articleCount = sorted.length;
        this.updateArticleCount();
        return sorted;
      })().catch((error) => {
        // 失败时丢掉缓存，重试才会真的重新发请求
        this.articlesPromise = null;
        throw error;
      });
    }

    return this.articlesPromise;
  },

  /* 工具数据：同样一次会话只请求一次 */
  fetchTools() {
    if (!this.toolsPromise) {
      this.toolsPromise = (async () => {
        const res = await fetch(ROOT_PATH + 'tools.json');
        if (!res.ok) throw new Error('[工具] 加载工具列表失败');
        const tools = await res.json();
        const sorted = this.sortByDateDesc(tools);

        this.toolCount = sorted.length;
        this.updateToolCount();
        return sorted;
      })().catch((error) => {
        this.toolsPromise = null;
        throw error;
      });
    }

    return this.toolsPromise;
  },

  /* 只预热数据，失败交给列表加载函数统一报错 */
  prefetchArticles() {
    this.fetchArticles().catch(() => {});
  },

  prefetchTools() {
    this.fetchTools().catch(() => {});
  },

  /* 侧栏「文章」数：数据或侧栏谁后到都能补上 */
  updateArticleCount() {
    if (this.articleCount == null) return;
    const el = document.getElementById('stat-articles');
    if (el) el.textContent = this.articleCount;
  },

  /* 侧栏「工具」数：数据或侧栏谁后到都能补上 */
  updateToolCount() {
    if (this.toolCount == null) return;
    const el = document.getElementById('stat-tools');
    if (el) el.textContent = this.toolCount;
  },

  async loadFooter() {
    const container = document.getElementById('footer-container');
    if (!container) return;

    try {
      const res = await fetch(ROOT_PATH + 'partials/footer.html');
      if (!res.ok) throw new Error('Footer 加载失败');
      const html = await res.text();
      container.innerHTML = html;
    } catch (error) {
      console.error('加载 footer 出错:', error);
      container.innerHTML =
        '<footer class="glass-ground"><p>页脚加载失败</p></footer>';
    }
  },

  async loadAnnouncement() {
    const container = document.getElementById('announcement-container');
    if (!container) return;

    try {
      const res = await fetch(ROOT_PATH + 'partials/announcement.html');
      if (!res.ok) throw new Error('Announcement 加载失败');
      const html = await res.text();
      container.innerHTML = html;
    } catch (error) {
      console.error('加载 announcement 出错:', error);
      container.innerHTML =
        '<article class="post glass-ground blog-post"><p>公告加载失败，请刷新页面重试。</p></article>';
    }
  },

  async fetchAndCacheGitHubData(cacheKey) {
    try {
      const username = 'kerorry';
      const headers = { 'User-Agent': 'Kerorry-Blog' };
      const [userRes, reposRes] = await Promise.all([
        fetch(`https://api.github.com/users/${username}`, { headers }),
        fetch(
          `https://api.github.com/users/${username}/repos?per_page=100`,
          { headers }
        ),
      ]);

      if (!userRes.ok || !reposRes.ok) {
        throw new Error('[GitHub] API 请求失败');
      }

      const userData = await userRes.json();
      const reposData = await reposRes.json();
      const totalStars = reposData.reduce(
        (sum, repo) => sum + repo.stargazers_count,
        0
      );

      const stats = {
        repoCount: reposData.length,
        starCount: totalStars,
        followersCount: userData.followers || 0,
      };

      localStorage.setItem(
        cacheKey,
        JSON.stringify({ data: stats, timestamp: Date.now() })
      );

      this.updateGitHubStats(
        stats.repoCount,
        stats.starCount,
        stats.followersCount
      );
    } catch (error) {
      console.error('[GitHub] 数据获取失败', error);
    }
  },

  async initGitHubData() {
    const CACHE_KEY = 'github_stats';
    const CACHE_EXPIRE = 3600000;
    const cached = localStorage.getItem(CACHE_KEY);

    if (cached) {
      try {
        const { data, timestamp } = JSON.parse(cached);
        if (data) {
          this.updateGitHubStats(
            data.repoCount,
            data.starCount,
            data.followersCount
          );
        }
        if (Date.now() - timestamp < CACHE_EXPIRE) {
          console.log('[GitHub] 数据来自缓存');
          return;
        }
      } catch (_) {}
    }

    await this.fetchAndCacheGitHubData(CACHE_KEY);
  },

  updateGitHubStats(repoCount, starCount, followersCount) {
    const reposEl = document.getElementById('stat-repos');
    const starsEl = document.getElementById('stat-stars');
    const followersEl = document.getElementById('stat-followers');

    if (reposEl && starsEl && followersEl) {
      reposEl.textContent = repoCount;
      starsEl.textContent = starCount;
      followersEl.textContent = followersCount;
    }
  },

  async loadArticleList() {
    await this.loadList(() => this.fetchArticles(), {
      tagsCacheKey: this.TAGS_CACHE_KEY,
      errorText: '文章列表加载失败，请检查网络后重试。',
    });
  },

  async loadToolsList() {
    await this.loadList(() => this.fetchTools(), {
      tagsCacheKey: this.TOOLS_TAGS_CACHE_KEY,
      errorText: '工具列表加载失败，请检查网络后重试。',
    });
  },

  async loadList(getData, options = {}) {
    const container = document.querySelector('#article-list-container');
    if (!container) return;

    this.listErrorText =
      options.errorText || '列表加载失败，请检查网络后重试。';
    this.currentListLoader = () => this.loadList(getData, options);

    const searchInput = container.querySelector('#search-input');
    const tagsFilter = container.querySelector('#tags-filter');
    const listSection = container.querySelector('#list-section');
    if (!listSection) return;

    this.listContainer = listSection;

    // 骨架屏是 HTML 自带的：第一次进来先记下它的结构，失败重试时用它还原版面
    if (listSection.querySelector('.skeleton')) {
      this.skeletonHtml = listSection.innerHTML;
    } else if (this.skeletonHtml) {
      listSection.innerHTML = this.skeletonHtml;
    }

    this.setListBusy(true);

    // 事件只绑定一次（SPA 每次替换 DOM，容器是新元素，dataset 会重置）
    if (container.dataset.bound !== '1') {
      container.dataset.bound = '1';

      container.addEventListener('click', (e) => {
        const link = e.target.closest('a.read-more');
        if (link && link.href) {
          if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
          e.preventDefault();
          window.navigateTo(link.href);
          return;
        }

        const btn = e.target.closest('.pagination-btn');
        if (btn && btn.dataset.page) {
          e.preventDefault();
          this.handlePaginationClick(btn.dataset.page);
        }
      });
    }

    // #list-section 里已经是 HTML 自带的骨架屏。数据没到之前它就一直撑着，
    // 到了就在同一帧换成真卡片：不加固定时长、不提前移除、也不再淡入一次。
    try {
      const articles = await getData();
      this.allArticles = articles;

      const tagSet = new Set();
      this.allArticles.forEach((article) => {
        if (article.tags && Array.isArray(article.tags)) {
          article.tags.forEach((t) => tagSet.add(t));
        }
      });
      const allTags = Array.from(tagSet);

      // 把标签写入 localStorage，供下次 SPA 切页同步渲染
      try {
        localStorage.setItem(
          options.tagsCacheKey || this.TAGS_CACHE_KEY,
          JSON.stringify(allTags)
        );
      } catch (_) {}

      if (tagsFilter) {
        tagsFilter.innerHTML = allTags
          .map(
            (tag) =>
              `<span class="tag-filter-item" data-tag="${tag}">${tag}</span>`
          )
          .join('');

        if (tagsFilter.dataset.bound !== '1') {
          tagsFilter.dataset.bound = '1';
          tagsFilter.addEventListener('click', (e) => {
            const target = e.target.closest('.tag-filter-item');
            if (!target) return;
            const tag = target.dataset.tag;
            if (!tag) return;

            target.classList.toggle('active');
            this.activeTags = Array.from(
              tagsFilter.querySelectorAll('.tag-filter-item.active')
            ).map((el) => el.dataset.tag);

            this.filterAndRender(true);
          });
        }
      }

      if (searchInput) {
        if (searchInput.dataset.bound !== '1') {
          searchInput.dataset.bound = '1';
          searchInput.addEventListener('input', (e) => {
            this.searchText = e.target.value.trim();
            this.filterAndRender(true);
          });
        }
      }

      this.filterAndRender(true);
      this.setListBusy(false);
    } catch (error) {
      console.error('[列表] 加载列表失败:', error);
      this.renderListError();
    }
  },

  /* aria-busy 跟着真实加载状态走，读屏用户也能知道这里还没加载完 */
  setListBusy(busy) {
    const listSection = document.getElementById('list-section');
    if (listSection) {
      listSection.setAttribute('aria-busy', busy ? 'true' : 'false');
    }
  },

  /* 失败就把骨架屏换成明确的错误态 + 重试，而不是让占位条一直闪 */
  renderListError() {
    if (!this.listContainer) return;
    this.setListBusy(false);

    this.listContainer.innerHTML = `
      <div class="list-error glass-ground">
        <p>${this.listErrorText}</p>
        <button type="button" class="retry-btn">重新加载</button>
      </div>
    `;

    const retryBtn = this.listContainer.querySelector('.retry-btn');
    if (retryBtn) {
      retryBtn.addEventListener('click', () => {
        retryBtn.disabled = true;
        if (typeof this.currentListLoader === 'function') {
          this.currentListLoader();
        }
      });
    }
  },

  /**
   * 按发布日期从新到旧排序（列表展示顺序的唯一来源）
   * 日期缺失或无法解析的条目排到最后；同一天按 id 从大到小。
   */
  sortByDateDesc(articles) {
    const toTime = (value) => {
      const time = Date.parse(value || '');
      return Number.isNaN(time) ? -Infinity : time;
    };

    return [...articles].sort((a, b) => {
      const diff = toTime(b.date) - toTime(a.date);
      if (diff !== 0 && !Number.isNaN(diff)) return diff;

      const idA = Number(a.id) || 0;
      const idB = Number(b.id) || 0;
      return idB - idA;
    });
  },

  filterAndRender(resetPage = true) {
    if (!this.listContainer) return;
    if (resetPage) this.currentPage = 1;

    const filtered = this.allArticles.filter((article) => {
      let matchText = true;

      if (this.searchText) {
        const text = this.searchText.toLowerCase();
        const title = (article.title || '').toLowerCase();
        const summary = (article.summary || '').toLowerCase();
        const author = (article.author || '').toLowerCase();
        const date = (article.date || '').toLowerCase();

        matchText =
          title.includes(text) ||
          summary.includes(text) ||
          author.includes(text) ||
          date.includes(text);
      }

      if (!matchText) return false;

      if (this.activeTags.length > 0) {
        const articleTags = article.tags || [];
        const hasAny = this.activeTags.some((tag) =>
          articleTags.includes(tag)
        );
        if (!hasAny) return false;
      }

      return true;
    });

    this.filteredArticles = filtered;
    this.totalPages = Math.ceil(filtered.length / this.pageSize) || 1;

    if (this.currentPage > this.totalPages) this.currentPage = this.totalPages;
    if (this.currentPage < 1) this.currentPage = 1;

    const start = (this.currentPage - 1) * this.pageSize;
    const end = Math.min(start + this.pageSize, filtered.length);
    const pageArticles = filtered.slice(start, end);

    this.renderArticleList(pageArticles);
    this.renderPagination();
  },

  renderArticleList(articles) {
    if (!this.listContainer) return;

    if (articles.length === 0) {
      const emptyText =
        this.allArticles.length === 0 ? '暂无文章' : '没有找到匹配的文章';
      this.listContainer.innerHTML = `
        <p style="color: var(--color-text-muted); padding: 20px; text-align: center;">
          ${emptyText}
        </p>
      `;
      return;
    }

    const listHtml = `
      <div class="article-list">
        ${articles
          .map((article) => {
            const link = ROOT_PATH + article.file;
            return `
              <article class="post glass-ground blog-post">
                <h2 class="post-title">${article.title || '无标题'}</h2>
                <div class="post-meta">
                  <span><i class="far fa-calendar"></i> ${article.date || ''}</span>
                  <span><i class="far fa-user"></i> ${article.author || '未知'}</span>
                  ${
                    article.tags && article.tags.length
                      ? `<span><i class="fas fa-tags"></i> ${article.tags.join('、')}</span>`
                      : ''
                  }
                </div>
                ${
                  article.summary
                    ? `<div class="post-content"><p>${article.summary}</p></div>`
                    : ''
                }
                <a href="${link}" class="read-more" data-target="${link}">查看全文 -></a>
              </article>
            `;
          })
          .join('')}
      </div>
    `;

    this.listContainer.innerHTML = listHtml;
  },

  renderPagination() {
    const container = document.getElementById('pagination-container');
    const line = document.getElementById('pagination-line');
    if (!container || !line) return;

    const total = this.totalPages;
    const current = this.currentPage;

    // 空列表 / 搜索无结果时不显示分页
    if (this.filteredArticles.length === 0) {
      container.style.display = 'none';
      line.style.display = 'none';
      return;
    }

    container.style.display = 'flex';
    line.style.display = 'block';

    const prevBtn = document.getElementById('prev-page');
    const nextBtn = document.getElementById('next-page');
    if (prevBtn) prevBtn.disabled = current === 1;
    if (nextBtn) nextBtn.disabled = current === total;

    const pages = this.generatePages(current, total);
    const pagesContainer = document.getElementById('pagination-pages');
    if (!pagesContainer) return;

    pagesContainer.innerHTML = pages
      .map((p) => {
        if (p === '...') {
          return `<span class="pagination-ellipsis">…</span>`;
        }
        const active = p === current ? 'active' : '';
        return `<button class="pagination-btn ${active}" data-page="${p}">${p}</button>`;
      })
      .join('');
  },

  generatePages(current, total) {
    const pages = [];
    const maxVisible = 5;

    if (total <= maxVisible) {
      for (let i = 1; i <= total; i++) pages.push(i);
      return pages;
    }

    pages.push(1);

    const start = Math.max(2, current - 1);
    const end = Math.min(total - 1, current + 1);

    if (start > 2) pages.push('...');
    for (let i = start; i <= end; i++) pages.push(i);
    if (end < total - 1) pages.push('...');

    pages.push(total);
    return pages;
  },

  handlePaginationClick(action) {
    if (action === 'prev') {
      if (this.currentPage <= 1) return;
      this.currentPage--;
    } else if (action === 'next') {
      if (this.currentPage >= this.totalPages) return;
      this.currentPage++;
    } else {
      const page = parseInt(action, 10);
      if (isNaN(page) || page < 1 || page > this.totalPages) return;
      if (page === this.currentPage) return;
      this.currentPage = page;
    }

    this.filterAndRender(false);

    if (this.listContainer) {
      this.listContainer.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
    }
  },

  bindEvents() {
    const menuContainer = document.querySelector('.menu-links');
    if (!menuContainer) return;

    menuContainer.addEventListener('click', (event) => {
      const link = event.target.closest('a');
      if (!link || !link.href) return;

      if (
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.button !== 0
      )
        return;

      event.preventDefault();
      window.navigateTo(link.href);
    });
  },

  bindBackButton() {
    const backLink = document.getElementById('back-article-link');
    if (!backLink) return;

    const isToolsPage = /\/tools(?:\/|$)/.test(window.location.pathname);
    const target = ROOT_PATH + (isToolsPage ? 'tools/' : 'article/');
    backLink.href = target;
    backLink.textContent = isToolsPage ? '← 返回工具列表' : '← 返回文章列表';

    if (backLink.dataset.bound === '1') return;
    backLink.dataset.bound = '1';

    backLink.addEventListener('click', (e) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
      e.preventDefault();
      window.navigateTo(target);
    });
  },

  bindHamburger() {
    const hamburger = document.getElementById('hamburgerBtn');
    const sidebar = document.querySelector('.sidebar');
    const overlay = document.getElementById('sidebarOverlay');

    if (!hamburger || !sidebar || !overlay) {
      console.warn('[导航] 汉堡菜单元素未找到，可能不在移动端');
      return;
    }

    function toggleSidebar() {
      sidebar.classList.toggle('open');
      overlay.classList.toggle('active');
      document.body.classList.toggle('no-scroll');

      const icon = hamburger.querySelector('i');
      if (icon) {
        icon.className = sidebar.classList.contains('open')
          ? 'fas fa-times'
          : 'fas fa-bars';
      }
    }

    hamburger.addEventListener('click', toggleSidebar);
    overlay.addEventListener('click', toggleSidebar);

    window.addEventListener('resize', () => {
      if (window.innerWidth > 768) {
        sidebar.classList.remove('open');
        overlay.classList.remove('active');
        document.body.classList.remove('no-scroll');

        const icon = hamburger.querySelector('i');
        if (icon) icon.className = 'fas fa-bars';
      }
    });
  },
};

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => {
    console.log('[DOM] 已加载，初始化...');
    PageManager.init();
  });
} else {
  console.log('[DOM] 已就绪，初始化...');
  PageManager.init();
}

window.PageManager = PageManager;
window.SPA = SPA;