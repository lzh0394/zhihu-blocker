// ==UserScript==
// @name         知乎内容屏蔽器
// @namespace    local.zhihu.blocker
// @version      0.1.0
// @description  按自定义关键词和作者屏蔽知乎推荐、回答、文章及搜索结果
// @author       local
// @match        https://www.zhihu.com/*
// @match        https://zhihu.com/*
// @run-at       document-idle
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// @noframes
// ==/UserScript==

(function () {
  'use strict';

  const STORAGE_KEY = 'zhihu-blocker-config-v1';
  const HIDDEN_ATTRIBUTE = 'data-zhihu-blocker-hidden';
  const CARD_SELECTOR = [
    '.TopstoryItem',
    '.List-item',
    '.SearchResult-Card',
    '.ArticleItem',
    '.ContentItem'
  ].join(',');

  const DEFAULT_CONFIG = Object.freeze({
    enabled: true,
    keywords: [],
    authors: []
  });

  let config = loadConfig();
  let hiddenCount = 0;
  let scanScheduled = false;
  let ui = null;

  function normalizeList(value) {
    if (!Array.isArray(value)) return [];
    return [...new Set(value
      .filter((item) => typeof item === 'string')
      .map((item) => item.trim())
      .filter(Boolean))];
  }

  function normalizeConfig(value) {
    return {
      enabled: typeof value?.enabled === 'boolean' ? value.enabled : true,
      keywords: normalizeList(value?.keywords),
      authors: normalizeList(value?.authors)
    };
  }

  function loadConfig() {
    try {
      if (typeof GM_getValue === 'function') {
        return normalizeConfig(GM_getValue(STORAGE_KEY, DEFAULT_CONFIG));
      }
      const saved = localStorage.getItem(STORAGE_KEY);
      return normalizeConfig(saved ? JSON.parse(saved) : DEFAULT_CONFIG);
    } catch (error) {
      console.warn('[知乎内容屏蔽器] 无法读取设置，已使用默认设置。', error);
      return normalizeConfig(DEFAULT_CONFIG);
    }
  }

  function saveConfig() {
    if (typeof GM_setValue === 'function') {
      GM_setValue(STORAGE_KEY, config);
      return;
    }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
  }

  function normalizeText(value) {
    return (value || '').replace(/\s+/g, ' ').trim().toLocaleLowerCase();
  }

  function getAuthorNames(card) {
    const elements = card.querySelectorAll([
      '.AuthorInfo-name',
      'a.UserLink-link[href*="/people/"]',
      '[itemprop="author"]'
    ].join(','));
    const names = new Set();

    for (const element of elements) {
      const authorLink = element.matches('.AuthorInfo-name')
        ? element.querySelector('a[href*="/people/"]')
        : null;
      const value = element.getAttribute('content')
        || authorLink?.textContent
        || element.textContent;
      const name = normalizeText(value).replace(/^作者\s*[:：]\s*/, '');
      if (name) names.add(name);
    }

    return names;
  }

  function getBlockReason(card, keywords, authors) {
    const text = normalizeText(card.textContent);
    const keyword = keywords.find((item) => text.includes(normalizeText(item)));
    if (keyword) return `关键词：${keyword}`;

    if (authors.length > 0) {
      const blockedAuthors = new Set(authors.map(normalizeText));
      for (const name of getAuthorNames(card)) {
        if (blockedAuthors.has(name)) return `作者：${name}`;
      }
    }

    return null;
  }

  function getOutermostCards() {
    return [...document.querySelectorAll(CARD_SELECTOR)].filter((card) => {
      return !card.parentElement?.closest(CARD_SELECTOR);
    });
  }

  function applyFilters() {
    scanScheduled = false;
    const keywords = config.keywords;
    const authors = config.authors;
    hiddenCount = 0;

    for (const card of getOutermostCards()) {
      const reason = config.enabled ? getBlockReason(card, keywords, authors) : null;
      if (reason) {
        card.setAttribute(HIDDEN_ATTRIBUTE, 'true');
        card.setAttribute('data-zhihu-blocker-reason', reason);
        hiddenCount += 1;
      } else {
        card.removeAttribute(HIDDEN_ATTRIBUTE);
        card.removeAttribute('data-zhihu-blocker-reason');
      }
    }

    updateCount();
  }

  function scheduleScan() {
    if (scanScheduled) return;
    scanScheduled = true;
    requestAnimationFrame(applyFilters);
  }

  function updateCount() {
    if (!ui) return;
    ui.count.textContent = String(hiddenCount);
    ui.launcher.title = config.enabled
      ? `已屏蔽 ${hiddenCount} 条内容，点击修改规则`
      : '屏蔽功能已停用，点击修改规则';
  }

  function createUI() {
    const host = document.createElement('div');
    const shadow = host.attachShadow({ mode: 'open' });
    shadow.innerHTML = `
      <style>
        :host { all: initial; }
        *, *::before, *::after { box-sizing: border-box; }
        #launcher {
          position: fixed; right: 20px; bottom: 20px; z-index: 2147483646;
          border: 0; border-radius: 18px; padding: 9px 13px;
          color: #fff; background: #056de8; cursor: pointer;
          font: 13px/1.2 -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
          box-shadow: 0 2px 12px rgba(0, 0, 0, .22);
        }
        #overlay {
          display: none; position: fixed; inset: 0; z-index: 2147483647;
          align-items: center; justify-content: center; padding: 20px;
          background: rgba(0, 0, 0, .38);
        }
        #overlay.open { display: flex; }
        #panel {
          width: min(460px, 100%); max-height: 90vh; overflow: auto;
          border-radius: 12px; padding: 22px; color: #1a1a1a; background: #fff;
          font: 14px/1.5 -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
          box-shadow: 0 12px 40px rgba(0, 0, 0, .25);
        }
        h2 { margin: 0 0 6px; font-size: 20px; }
        p { margin: 0 0 16px; color: #646464; }
        label.field { display: block; margin: 14px 0 6px; font-weight: 600; }
        textarea {
          display: block; width: 100%; min-height: 92px; resize: vertical;
          border: 1px solid #d9d9d9; border-radius: 7px; padding: 9px;
          color: #1a1a1a; background: #fff; font: 14px/1.5 sans-serif;
        }
        textarea:focus { outline: 2px solid #056de8; outline-offset: 1px; }
        .enabled { display: flex; gap: 8px; align-items: center; margin-top: 16px; }
        .hint { margin: 5px 0 0; font-size: 12px; }
        .actions { display: flex; justify-content: flex-end; gap: 9px; margin-top: 20px; }
        button {
          border: 1px solid #d9d9d9; border-radius: 6px; padding: 7px 14px;
          color: #1a1a1a; background: #fff; cursor: pointer; font-size: 14px;
        }
        button.primary { border-color: #056de8; color: #fff; background: #056de8; }
        button.danger { margin-right: auto; color: #d9363e; }
        #status { min-height: 20px; margin: 12px 0 0; color: #177245; }
      </style>
      <button id="launcher" type="button">知乎屏蔽 <span id="count">0</span></button>
      <div id="overlay">
        <section id="panel" role="dialog" aria-modal="true" aria-labelledby="title">
          <h2 id="title">知乎内容屏蔽</h2>
          <p>只隐藏当前浏览器中的卡片，不会删除或修改知乎数据。</p>
          <label class="field" for="keywords">关键词（每行一个）</label>
          <textarea id="keywords" placeholder="例如：&#10;带货&#10;盐选"></textarea>
          <p class="hint">匹配卡片中的标题、摘要等全部文字，不区分英文字母大小写。</p>
          <label class="field" for="authors">作者（每行一个）</label>
          <textarea id="authors" placeholder="例如：&#10;某作者昵称"></textarea>
          <p class="hint">作者昵称采用精确匹配，请填写完整昵称。</p>
          <label class="enabled"><input id="enabled" type="checkbox"> 启用屏蔽</label>
          <div class="actions">
            <button id="clear" class="danger" type="button">清空规则</button>
            <button id="cancel" type="button">取消</button>
            <button id="save" class="primary" type="button">保存并应用</button>
          </div>
          <p id="status" role="status"></p>
        </section>
      </div>
    `;

    document.documentElement.appendChild(host);
    ui = {
      launcher: shadow.getElementById('launcher'),
      count: shadow.getElementById('count'),
      overlay: shadow.getElementById('overlay'),
      keywords: shadow.getElementById('keywords'),
      authors: shadow.getElementById('authors'),
      enabled: shadow.getElementById('enabled'),
      status: shadow.getElementById('status')
    };

    ui.launcher.addEventListener('click', openPanel);
    shadow.getElementById('cancel').addEventListener('click', closePanel);
    shadow.getElementById('clear').addEventListener('click', () => {
      ui.keywords.value = '';
      ui.authors.value = '';
      ui.keywords.focus();
    });
    shadow.getElementById('save').addEventListener('click', saveFromPanel);
    ui.overlay.addEventListener('click', (event) => {
      if (event.target === ui.overlay) closePanel();
    });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && ui.overlay.classList.contains('open')) closePanel();
    });
    updateCount();
  }

  function linesToList(value) {
    return normalizeList(value.split(/\r?\n/));
  }

  function saveFromPanel() {
    try {
      config = normalizeConfig({
        enabled: ui.enabled.checked,
        keywords: linesToList(ui.keywords.value),
        authors: linesToList(ui.authors.value)
      });
      saveConfig();
      applyFilters();
      ui.status.textContent = '设置已保存并应用。';
      setTimeout(closePanel, 250);
    } catch (error) {
      console.error('[知乎内容屏蔽器] 保存设置失败。', error);
      ui.status.textContent = '保存失败，请检查浏览器存储权限。';
    }
  }

  function openPanel() {
    if (!ui) return;
    ui.keywords.value = config.keywords.join('\n');
    ui.authors.value = config.authors.join('\n');
    ui.enabled.checked = config.enabled;
    ui.status.textContent = '';
    ui.overlay.classList.add('open');
    ui.keywords.focus();
  }

  function closePanel() {
    ui?.overlay.classList.remove('open');
    ui?.launcher.focus();
  }

  function init() {
    const style = document.createElement('style');
    style.textContent = `[${HIDDEN_ATTRIBUTE}="true"] { display: none !important; }`;
    document.documentElement.appendChild(style);

    createUI();
    applyFilters();

    const observer = new MutationObserver(scheduleScan);
    observer.observe(document.body, { childList: true, subtree: true });

    if (typeof GM_registerMenuCommand === 'function') {
      GM_registerMenuCommand('打开知乎屏蔽设置', openPanel);
    }
  }

  init();
})();
