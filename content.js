(() => {
  const views = new Map();
  const ICON = 'M8.75 21V3h2v18h-2zM18 21V8.5h2V21h-2zM4 21l.004-10h2L6 21H4zm9.248 0v-7h2v7h-2z';
  let template = null;

  // X still sends view counts in its API responses, it just doesn't render them.
  function collect(node) {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      for (const item of node) collect(item);
      return;
    }
    if (node.rest_id && node.views && node.views.count) {
      views.set(node.rest_id, Number(node.views.count));
    }
    for (const key in node) {
      const value = node[key];
      if (value && typeof value === 'object') collect(value);
    }
  }

  function handle(data) {
    collect(data);
    schedule();
  }

  const isApi = (url) => String(url).includes('/graphql/');

  const open = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (method, url) {
    if (isApi(url)) {
      this.addEventListener('load', function () {
        try {
          if (this.responseType === 'json') handle(this.response);
          else if (!this.responseType || this.responseType === 'text') handle(JSON.parse(this.responseText));
        } catch {}
      });
    }
    return open.apply(this, arguments);
  };

  const fetch = window.fetch;
  window.fetch = function (input) {
    const res = fetch.apply(this, arguments);
    const url = input instanceof Request ? input.url : input;
    if (isApi(url)) {
      res.then((r) => r.clone().json()).then(handle).catch(() => {});
    }
    return res;
  };

  function format(n) {
    for (const [size, suffix] of [[1e9, 'B'], [1e6, 'M'], [1e3, 'K']]) {
      if (n >= size) {
        const x = n / size;
        return (x < 10 ? Math.floor(x * 10) / 10 : Math.floor(x)) + suffix;
      }
    }
    return String(n);
  }

  function tweetId(article) {
    for (const time of article.querySelectorAll('a[href*="/status/"] time')) {
      if (time.closest('div[role="link"]')) continue; // quoted post
      const match = time.closest('a').getAttribute('href').match(/\/status\/(\d+)/);
      if (match) return match[1];
    }
    return null;
  }

  function counterSpan(root) {
    const box = root.querySelector('[data-testid="app-text-transition-container"]');
    return box && [...box.querySelectorAll('span')].find((s) => !s.children.length && s.textContent);
  }

  function makeTemplate(group) {
    for (const name of ['reply', 'retweet', 'like']) {
      const button = group.querySelector(`[data-testid="${name}"]`);
      if (!button || !counterSpan(button)) continue;

      const wrap = button.parentElement.cloneNode(true);

      // The counter can be mid-animation with two numbers in it, so keep just one.
      const box = wrap.querySelector('[data-testid="app-text-transition-container"]');
      const text = counterSpan(wrap);
      const keep = text.parentElement === box ? text : text.parentElement;
      box.replaceChildren(keep);
      if (keep !== text) keep.replaceChildren(text);
      text.dataset.viewText = '';

      const oldButton = wrap.firstElementChild;
      const node = document.createElement('div');
      node.className = oldButton.className;
      node.style.cursor = 'default';
      node.append(...oldButton.childNodes);
      wrap.replaceChildren(node);

      wrap.querySelectorAll('[data-testid]').forEach((el) => el.removeAttribute('data-testid'));
      const svg = wrap.querySelector('svg');
      if (svg) svg.innerHTML = `<g><path d="${ICON}"></path></g>`;
      return wrap;
    }
    return null;
  }

  function render() {
    for (const article of document.querySelectorAll('article[data-testid="tweet"]')) {
      const group = article.querySelector('[role="group"]');
      const like = group && (group.querySelector('[data-testid="like"], [data-testid="unlike"]'));
      if (!like) continue;

      // X still shows views under the main post on its own page.
      const native = article.querySelector('a[href$="/analytics"]');
      const id = tweetId(article);
      const count = !native && id && views.get(id);
      let el = group.querySelector('[data-view-count]');

      if (!count) {
        if (el) el.remove();
        continue;
      }
      if (el && el.dataset.viewCount === `${id}:${count}`) continue;

      if (!el) {
        const base = makeTemplate(group) || template;
        if (!base) continue;
        if (!template) template = base.cloneNode(true);
        el = base.cloneNode(true);
        like.parentElement.after(el);
      }

      el.dataset.viewCount = `${id}:${count}`;
      el.title = `${count.toLocaleString()} views`;
      el.setAttribute('aria-label', `${count} views`);
      el.querySelector('[data-view-text]').textContent = format(count);
    }
  }

  let queued = false;
  function schedule() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      render();
    });
  }

  new MutationObserver(schedule).observe(document.documentElement, { childList: true, subtree: true });
})();
