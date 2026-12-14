import type { editor as Monaco } from 'monaco-editor'

type Point = { source: number; preview: number }
type Side = keyof Point

// Align the middle of each viewport, easing to exact top/bottom at the ends.
function scrollPosition(y: number, height: number, max: number) {
  if (max <= height) return y * max / (max + height)
  if (y < height) return y / 2
  if (y > max) return max - (max + height - y) / 2
  return y - height / 2
}

function measure(editor: Monaco.IStandaloneCodeEditor, body: HTMLElement, content: HTMLElement) {
  const height = editor.getLayoutInfo().height
  const sourceMax = editor.getScrollHeight() - height
  const previewMax = body.scrollHeight - body.clientHeight
  const lines = editor.getModel()?.getLineCount() ?? 0
  if (!lines || !height || !body.clientHeight || sourceMax <= 0 || previewMax <= 0) return []

  const origin = body.getBoundingClientRect().top - body.scrollTop
  const points: Point[] = [{ source: 0, preview: 0 }]
  const add = (source: number, preview: number) => {
    const previous = points[points.length - 1]
    if (source > previous.source && preview > previous.preview && source < sourceMax && preview < previewMax) {
      points.push({ source, preview })
    }
  }
  const sourceAt = (y: number) => scrollPosition(y, height, sourceMax)
  const previewAt = (y: number) => scrollPosition(y - origin, body.clientHeight, previewMax)
  let lastTallEnd = 0
  for (const block of content.querySelectorAll<HTMLElement>(':scope > [data-md-lines]')) {
    const [first, last] = block.dataset.mdLines!.split(':').map(Number)
    if (!Number.isInteger(first) || !Number.isInteger(last) || first < 1 || last < first || last > lines) continue
    const rect = block.getBoundingClientRect()
    if (!rect.height) continue
    let start = sourceAt(editor.getTopForLineNumber(first))
    let end = sourceAt(editor.getBottomForLineNumber(last))
    // A one-line image can fill several screens. Spread its traversal over
    // nearby lines so a single wheel step doesn't skip the entire image.
    if (rect.height > body.clientHeight && end - start < height / 2) {
      const margin = (height / 2 - (end - start)) / 2
      start = Math.max(lastTallEnd, start - margin)
      while (points.length > 1 && points[points.length - 1].source >= start && points[points.length - 1].source > lastTallEnd) points.pop()
      end = Math.min(sourceMax, end + margin)
      lastTallEnd = end
    }
    add(start, previewAt(rect.top))
    add(end, previewAt(rect.bottom))
  }
  points.push({ source: sourceMax, preview: previewMax })
  return points
}

function interpolate(points: Point[], from: Side, offset: number) {
  const to = from === 'source' ? 'preview' : 'source'
  let low = 0
  let high = points.length - 1
  while (low + 1 < high) {
    const mid = (low + high) >>> 1
    if (points[mid][from] <= offset) low = mid
    else high = mid
  }
  const a = points[low]
  const b = points[high]
  const progress = Math.max(0, Math.min(1, (offset - a[from]) / (b[from] - a[from])))
  return a[to] + (b[to] - a[to]) * progress
}

export function syncMarkdownScroll(editor: Monaco.IStandaloneCodeEditor, body: HTMLElement, content: HTMLElement) {
  let points: Point[] = []
  let frame = 0
  let writingEditor = false
  let previewTop = body.scrollTop

  const followEditor = () => {
    if (!points.length) return
    body.scrollTop = interpolate(points, 'source', editor.getScrollTop())
    previewTop = body.scrollTop
  }
  const followPreview = () => {
    if (!points.length || body.scrollTop === previewTop) return
    previewTop = body.scrollTop
    writingEditor = true
    try {
      editor.setScrollTop(interpolate(points, 'preview', previewTop))
    } finally {
      writingEditor = false
    }
  }
  const refresh = () => {
    if (frame) return
    frame = requestAnimationFrame(() => {
      frame = 0
      points = measure(editor, body, content)
      followEditor()
    })
  }
  const scroll = editor.onDidScrollChange((event) => {
    if (event.scrollTopChanged && !writingEditor) followEditor()
  })
  const resize = editor.onDidContentSizeChange(({ contentHeightChanged }) => {
    if (contentHeightChanged) refresh()
  })
  const layout = editor.onDidLayoutChange(refresh)
  const observer = new ResizeObserver(refresh)
  observer.observe(body)
  observer.observe(content)
  body.addEventListener('scroll', followPreview)
  refresh()
  return () => {
    cancelAnimationFrame(frame)
    observer.disconnect()
    body.removeEventListener('scroll', followPreview)
    scroll.dispose()
    resize.dispose()
    layout.dispose()
  }
}
