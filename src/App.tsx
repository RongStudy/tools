import { lazy, Suspense, useEffect, useState } from 'react'
import MobileAccessNotice from './components/MobileAccessNotice'
import { ThemeProvider } from './theme'
import { canUseWorkbench, getDeviceKind } from './utils/device'

const Workbench = lazy(() => import('./Workbench'))

function App() {
  const [device] = useState(getDeviceKind)
  const [viewportWidth, setViewportWidth] = useState(() => window.innerWidth)

  useEffect(() => {
    if (device !== 'tablet') return
    const updateWidth = () => setViewportWidth(window.innerWidth)
    window.addEventListener('resize', updateWidth)
    return () => window.removeEventListener('resize', updateWidth)
  }, [device])

  if (!canUseWorkbench(device, viewportWidth)) {
    return (
      <ThemeProvider>
        <MobileAccessNotice tablet={device === 'tablet'} />
      </ThemeProvider>
    )
  }

  return (
    <Suspense fallback={null}>
      <Workbench />
    </Suspense>
  )
}

export default App
