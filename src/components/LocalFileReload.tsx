import { t } from '../i18n'
import type { useLocalFileSources } from '../hooks/useLocalFileSources'
import WorkspaceConfirm from './WorkspaceConfirm'
import { downloadFile } from '../utils/downloadFile'

type Sources = ReturnType<typeof useLocalFileSources>

export default function LocalFileReload({ files }: { files: Sources }) {
  const pending = files.confirmation
  const action = files.discard?.action
  return <>
    <input type="file" hidden ref={files.input} aria-label={t('重新选择文件')} onChange={(event) => {
      const file = event.currentTarget.files?.[0]
      event.currentTarget.value = ''
      files.acceptPicker(file)
    }} />
    {pending && <WorkspaceConfirm title={t('重新加载文件')}
      description={t('重新加载会用磁盘内容替换当前编辑。')} busy={Boolean(files.busy)} onCancel={() => files.setConfirmation(undefined)}>
      <p>{pending.name}</p>
      <button type="button" className="btn btn-secondary" onClick={() => downloadFile(pending.content, pending.name, 'text/plain;charset=utf-8')}>{t('下载副本')}</button>
      <button type="button" className="btn btn-danger" onClick={() => { void files.reload(pending) }}>{t('丢弃编辑并重新加载')}</button>
    </WorkspaceConfirm>}
    {files.discard && <WorkspaceConfirm title={t('有未保存的文件')}
      description={action === 'replace' ? t('载入新文件将丢弃尚未写回原文件的修改。')
        : action === 'clear' ? t('清空将丢弃尚未写回原文件的修改。') : t('关闭将丢弃尚未写回原文件的修改。')} busy={Boolean(files.busy)} onCancel={() => files.setDiscard(undefined)}>
      {files.discard.sources.map((source) => <button type="button" key={source.key} className="btn btn-secondary"
        onClick={() => downloadFile(source.content, source.name, 'text/plain;charset=utf-8')}>{t('下载副本 · {value0}', { value0: source.name })}</button>)}
      <button type="button" className="btn btn-danger" onClick={() => {
        files.discard?.confirm()
        files.setDiscard(undefined)
      }}>{action === 'replace' ? t('丢弃并载入') : action === 'clear' ? t('丢弃并清空') : t('丢弃并关闭')}</button>
    </WorkspaceConfirm>}
  </>
}
