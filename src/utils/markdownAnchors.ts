// Keep generated IDs out of the live workbench. Multiple previews can have
// identically named headings, and the extension uses the hash for routing.
function headingSlug(text: string) {
  return text.trim().toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\p{S}_\- ]/gu, '')
    .replace(/ /g, '-')
}

function markdownAnchors(container: HTMLElement) {
  const anchors = new Map<string, HTMLElement>()
  for (const element of container.querySelectorAll<HTMLElement>('[id], a[name]')) {
    if (element.closest('svg')) continue
    for (const name of [element.id, element.getAttribute('name')]) {
      if (name && !anchors.has(name)) anchors.set(name, element)
    }
  }

  const nextSuffix = new Map<string, number>()
  for (const heading of container.querySelectorAll<HTMLElement>('h1, h2, h3, h4, h5, h6')) {
    if (heading.closest('svg')) continue
    const base = headingSlug(heading.textContent ?? '')
    if (!base || anchors.get(base) === heading) continue
    let slug = base
    if (anchors.has(base)) {
      let suffix = nextSuffix.get(base) ?? 1
      do {
        slug = `${base}-${suffix++}`
      } while (anchors.has(slug))
      nextSuffix.set(base, suffix)
    }
    anchors.set(slug, heading)
  }
  return anchors
}

export function decodeFragment(hash: string) {
  try { return decodeURIComponent(hash.slice(1)) } catch { return hash.slice(1) }
}

function resolveAnchor(anchors: Map<string, HTMLElement>, fragment: string) {
  return anchors.get(fragment) ?? anchors.get(headingSlug(fragment))
}

export function jumpToMarkdownAnchor(container: HTMLElement, region: HTMLElement, fragment: string) {
  const target = fragment && resolveAnchor(markdownAnchors(container), fragment)
  if (!target) {
    if (fragment && fragment.toLowerCase() !== 'top') return
    region.focus({ preventScroll: true })
    region.scrollTop = 0
    return region
  }
  if (!target.hasAttribute('tabindex') && (target.tabIndex < 0 || target.matches('a:not([href])'))) target.tabIndex = -1
  target.focus({ preventScroll: true })
  // Only scroll the preview, including when the panels are stacked.
  scrollToAnchor(region, target)
  return target
}

export function scrollToAnchor(region: HTMLElement, target: HTMLElement) {
  region.scrollTop += target.getBoundingClientRect().top - region.getBoundingClientRect().top - 12
}

// The standalone HTML has no application click handler. Give the cloned
// headings real IDs and resolve alternative spellings to native fragments.
export function prepareExportAnchors(container: HTMLElement) {
  const anchors = markdownAnchors(container)
  for (const [slug, target] of anchors) {
    if (!target.id && target instanceof HTMLHeadingElement) target.id = slug
  }
  for (const link of container.querySelectorAll<HTMLAnchorElement>('a[href^="#"]')) {
    if (link.closest('svg')) continue
    const fragment = decodeFragment(link.getAttribute('href')!)
    if (anchors.get(fragment)?.id === fragment) continue
    const target = resolveAnchor(anchors, fragment)
    const name = target?.id || target?.getAttribute('name')
    if (name) link.setAttribute('href', '#' + encodeURIComponent(name))
  }
}
