import type { KeyboardEvent } from 'react'

export const navigateDocumentTabs = (event: KeyboardEvent<HTMLDivElement>) => {
  const tabs = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]'))
  const index = tabs.findIndex((tab) => tab === event.target)
  if (index < 0) return
  let next: HTMLButtonElement
  switch (event.key) {
    case 'ArrowLeft': next = tabs[(index + tabs.length - 1) % tabs.length]; break
    case 'ArrowRight': next = tabs[(index + 1) % tabs.length]; break
    case 'Home': next = tabs[0]; break
    case 'End': next = tabs[tabs.length - 1]; break
    default: return
  }
  event.preventDefault()
  next.focus()
  next.click()
}
