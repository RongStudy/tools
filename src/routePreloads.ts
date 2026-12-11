import { canUseWorkbench, getDeviceKind } from './utils/device'

if (canUseWorkbench(getDeviceKind(), window.innerWidth)) {
  for (const id of ['workbench-route-preloads', 'tool-route-preloads', 'editor-route-preloads']) {
    const hints = document.getElementById(id)
    if (hints instanceof HTMLTemplateElement) document.head.append(hints.content)
  }
}
