const stylesheets = () => Array.from(document.head.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]'))

const reloadStylesheet = (failed: HTMLLinkElement) => new Promise<void>((resolve, reject) => {
  const replacement = failed.cloneNode() as HTMLLinkElement
  replacement.onload = () => {
    replacement.onload = null
    replacement.onerror = null
    failed.remove()
    resolve()
  }
  replacement.onerror = () => {
    replacement.onload = null
    replacement.onerror = null
    replacement.remove()
    reject(new Error(`Could not reload stylesheet ${failed.href}`))
  }

  if (failed.isConnected) failed.after(replacement)
  else document.head.append(replacement)
})

export const withStylesheetRetry = <T,>(loadModule: () => Promise<T>): (() => Promise<T>) => {
  const failedStyles = new Set<HTMLLinkElement>()
  let pending: Promise<T> | undefined

  const attempt = async () => {
    if (failedStyles.size) {
      // Let every retry settle so a failed member cannot race with the next attempt.
      const results = await Promise.allSettled([...failedStyles].map(async (link) => {
        await reloadStylesheet(link)
        failedStyles.delete(link)
      }))
      const failure = results.find((result) => result.status === 'rejected')
      if (failure) throw failure.reason
    }

    const existing = new Set(stylesheets())
    const loading = loadModule()
    // Vite appends an async module's stylesheet links before returning its import promise.
    // It remembers those URLs even when the links report a load error.
    const added = stylesheets().filter((link) => !existing.has(link))
    const settled = added.map((link) => new Promise<void>((resolve) => {
      const finish = (event: Event) => {
        link.removeEventListener('load', finish)
        link.removeEventListener('error', finish)
        if (event.type === 'error') failedStyles.add(link)
        resolve()
      }
      link.addEventListener('load', finish)
      link.addEventListener('error', finish)
    }))
    try {
      return await loading
    } finally {
      // The import can reject on the first error while other stylesheet events are pending.
      await Promise.all(settled)
    }
  }

  return () => {
    pending ??= attempt().catch((error: unknown) => {
      pending = undefined
      throw error
    })
    return pending
  }
}
