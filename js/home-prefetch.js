function isSameOriginHttp(url, base) {
  if (url.origin !== base.origin) return false
  return url.protocol === 'http:' || url.protocol === 'https:'
}

function pageAssets(href, baseHref) {
  try {
    const base = new URL(baseHref)
    const url = new URL(href, base)
    if (!isSameOriginHttp(url, base)) return []
    const parts = url.pathname.replace(/\/+$/, '').split('/')
    const slug = parts[parts.length - 1]
    if (!slug) return []
    const dir = url.origin + url.pathname.replace(/\/?$/, '/')
    return [dir + slug + '.css', dir + slug + '.js']
  } catch {
    return []
  }
}

function createPrefetcher(doc, baseHref) {
  const seen = Object.create(null)
  let base
  try {
    base = new URL(baseHref)
  } catch {
    return {
      prefetch() {},
      onIntent() {},
      pageAssets: () => [],
    }
  }

  function prefetch(url) {
    if (!url || seen[url]) return
    seen[url] = true
    const link = doc.createElement('link')
    link.rel = 'prefetch'
    link.href = url
    doc.head.appendChild(link)
  }

  function onIntent(event) {
    const target = event.target
    if (!target || typeof target.closest !== 'function') return
    const anchor = target.closest('a.index__link')
    const href = anchor && anchor.getAttribute('href')
    if (!href) return
    let resolved
    try {
      resolved = new URL(href, base)
    } catch {
      return
    }
    if (!isSameOriginHttp(resolved, base)) return
    prefetch(resolved.href)
    for (const asset of pageAssets(resolved.href, base.href)) {
      prefetch(asset)
    }
  }

  return {
    prefetch,
    onIntent,
    pageAssets: (href) => pageAssets(href, base.href),
  }
}

function initHomePrefetch(
  root = document,
  baseHref = root.defaultView.location.href,
) {
  const { onIntent } = createPrefetcher(root, baseHref)
  root.addEventListener('pointerover', onIntent, {
    capture: true,
    passive: true,
  })
  root.addEventListener('focusin', onIntent, { capture: true })
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    pageAssets,
    createPrefetcher,
    initHomePrefetch,
    isSameOriginHttp,
  }
} else {
  initHomePrefetch(document)
}
