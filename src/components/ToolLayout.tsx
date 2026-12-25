import { t, useLocale } from '../i18n'
import type { ReactNode } from 'react'
import '../styles/common.css'
import './ToolLayout.css'

type ToolLayoutProps = {
  title: string
  actions?: ReactNode
  controls?: ReactNode
  status?: ReactNode
  temporary?: boolean
  hideHeader?: boolean
  className?: string
  children: ReactNode
}

const ToolLayout = ({
  title,
  actions,
  controls,
  status,
  temporary,
  hideHeader = false,
  className = '',
  children,
}: ToolLayoutProps) => {
  useLocale()
  return (
    <section className={`tool-layout ${className}`.trim()}>
      {temporary && <div className="tool-temporary-notice" role="status">{t('临时模式不保存草稿，请在离开前导出或复制内容。')}</div>}
      {!hideHeader && (
        <>
          <header className="tool-layout-header">
            <div className="tool-layout-title">
              <h2>{title}</h2>
            </div>
            {actions && <div className="tool-layout-actions">{actions}</div>}
          </header>
        </>
      )}
      {!hideHeader && controls && <div className="tool-layout-controls">{controls}</div>}
      {children}
      {!hideHeader && status !== undefined && (
        <div className="tool-layout-status" aria-live="polite">
          {status || <span>{t("就绪")}</span>}
        </div>
      )}
    </section>
  )
}

export default ToolLayout
