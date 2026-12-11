import { t } from '../i18n'
import { useEffect, useRef, useState } from 'react'
import { useToast } from '../components/toastContext'
import { isFilePickerCancelled, localFileErrorMessage, writeLocalFile, type OpenLocalFile } from '../utils/localFile'

/** Track live file bindings and update the disk snapshot after each successful save. */
export function useLocalFiles() {
  const [files, setFiles] = useState<Record<string, OpenLocalFile>>({})
  const [savingFile, setSavingFile] = useState<OpenLocalFile | null>(null)
  const busyRef = useRef(false)
  const mountedRef = useRef(true)
  const { showToast } = useToast()

  useEffect(() => {
    mountedRef.current = true
    return () => { mountedRef.current = false }
  }, [])

  const bind = (key: string, file: OpenLocalFile) => setFiles((current) => ({ ...current, [key]: file }))
  const remove = (...keys: string[]) => setFiles((current) => {
    const next = { ...current }
    keys.forEach((key) => { delete next[key] })
    return next
  })
  const swap = (first: string, second: string) => setFiles((current) => {
    const next = { ...current }
    if (current[second]) next[first] = current[second]; else delete next[first]
    if (current[first]) next[second] = current[first]; else delete next[second]
    return next
  })

  const save = async (key: string, content: string) => {
    const opened = files[key]
    if (!opened) return
    if (busyRef.current) {
      showToast(t("正在保存文件，请完成后重试"), 'info')
      return
    }
    if (opened.content === content) return
    busyRef.current = true
    setSavingFile(opened)
    try {
      const saved = await writeLocalFile(opened, content)
      if (!mountedRef.current) return
      setFiles((current) => Object.fromEntries(Object.entries(current).map(([fileKey, file]) => [fileKey, file === opened ? saved : file])))
      showToast(t("已保存 {value0}", { value0: opened.name }))
    } catch (error) {
      if (mountedRef.current) showToast(localFileErrorMessage(error, 'save'), 'error')
    } finally {
      busyRef.current = false
      if (mountedRef.current) setSavingFile(null)
    }
  }

  const reportLoadError = (error: unknown) => {
    if (mountedRef.current && !isFilePickerCancelled(error)) showToast(localFileErrorMessage(error, 'load'), 'error')
  }

  return { files, savingFile, bind, remove, swap, save, reportLoadError }
}
