import { Component, lazy, type ComponentType } from 'react'
import { t } from '../i18n'
import { withStylesheetRetry } from './withStylesheetRetry'

// Keep failures local to this route. React.lazy caches rejected imports, so
// each retry also needs a new lazy component, not just a boundary reset.
export function retryableLazy<Props extends object>(loader: () => Promise<{ default: ComponentType<Props> }>) {
  const load = withStylesheetRetry(loader)
  let current = lazy(load)
  return class Retryable extends Component<Props> {
    state = { failed: false, Page: current }

    static getDerivedStateFromError() {
      return { failed: true }
    }

    retry = () => {
      current = lazy(load)
      this.setState({ failed: false, Page: current })
    }

    render() {
      const { failed, Page } = this.state
      if (!failed) return <Page {...this.props} />
      return <div className="tool-load-error" role="alert">
        <span>{t('工具加载失败')}</span>
        <button type="button" className="btn-small" onClick={this.retry}>
          {t('重试')}
        </button>
      </div>
    }
  }
}
