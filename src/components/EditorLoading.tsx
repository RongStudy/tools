import { t, useLocale } from '../i18n'
import type { EditorLoadState } from '../monaco/types'

export default function EditorLoading({ status, retry }: EditorLoadState) {
  useLocale()
  if (status === 'error') {
    return (
      <div className="tool-route-loading" role="alert">
        <div className="editor-load-error">
          <span>{t("编辑器加载失败")}</span>
          <button type="button" className="btn-small" onClick={retry}>{t("重试")}</button>
        </div>
      </div>
    )
  }
  return <div className="tool-route-loading" role="status">{t("编辑器加载中")}</div>
}
