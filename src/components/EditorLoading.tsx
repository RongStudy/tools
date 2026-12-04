import { t, useLocale } from '../i18n'
import type { EditorLoadState } from '../monaco/types'

export default function EditorLoading(state: EditorLoadState) {
  useLocale()
  if (state.status === 'idle') {
    return (
      <div className="tool-route-loading">
        <button type="button" className="btn-small" disabled={!state.start} onClick={state.start}>{t("加载编辑器")}</button>
      </div>
    )
  }
  if (state.status === 'error') {
    return (
      <div className="tool-route-loading" role="alert">
        <div className="editor-load-error">
          <span>{t("编辑器加载失败")}</span>
          <button type="button" className="btn-small" onClick={state.retry}>{t("重试")}</button>
        </div>
      </div>
    )
  }
  return <div className="tool-route-loading" role="status">{t("编辑器加载中")}</div>
}
