import { retryableLazy } from './utils/retryableLazy'
import { Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react'
import MobileAccessNotice from './components/MobileAccessNotice'
import { ThemeProvider } from './theme'
import { canUseWorkbench, getDeviceKind } from './utils/device'

const Workbench = retryableLazy(() => import('./Workbench'))

function TabletNotice() {
  const dialog = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const element = dialog.current!
    if (element.showModal) element.showModal()
    else element.setAttribute('open', '')
    const blockShortcuts = (event: KeyboardEvent) => event.stopPropagation()
    window.addEventListener('keydown', blockShortcuts, true)
    return () => {
      window.removeEventListener('keydown', blockShortcuts, true)
      element.close?.()
    }
  }, [])
  return <dialog ref={dialog} className="tablet-notice" aria-labelledby="mobile-access-title" onCancel={(event) => event.preventDefault()}>
    <MobileAccessNotice tablet />
  </dialog>
}

function App() {
  const [device] = useState(getDeviceKind)
  const [allowed, setAllowed] = useState(() => canUseWorkbench(device, window.innerWidth))
  const [started, setStarted] = useState(allowed)

  useEffect(() => {
    if (device !== 'tablet') return
    const updateWidth = () => {
      const next = canUseWorkbench(device, window.innerWidth)
      if (next) setStarted(true)
      setAllowed(next)
    }
    window.addEventListener('resize', updateWidth)
    return () => window.removeEventListener('resize', updateWidth)
  }, [device])

  if (!started) {
    return (
      <ThemeProvider>
        <MobileAccessNotice tablet={device === 'tablet'} />
      </ThemeProvider>
    )
  }

  return (
    <>
      <div hidden={!allowed} inert={!allowed}>
        <Suspense fallback={null}>
          <Workbench />
        </Suspense>
      </div>
      {!allowed && <TabletNotice />}
    </>
  )
}

export default App
