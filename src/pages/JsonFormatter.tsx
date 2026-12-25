import { t, useLocale } from '../i18n'
import { describeSizeChange, getTextMetrics } from '../utils/textMetrics'
import EditorLoading from '../components/EditorLoading'
import EditorStatusBar from '../components/EditorStatusBar'
import { navigateDocumentTabs } from '../utils/documentTabs'
import DocumentTab from '../components/DocumentTab'
import { useMemo, useState, useRef, useEffect, useCallback } from 'react'
import Editor from '@monaco-editor/react'
import SplitPaneDivider from '../components/SplitPaneDivider'
import {
  getSplitPaneGridStyle,
} from '../hooks/useSplitPane'
import { useEscapeToClose } from '../hooks/useEscapeToClose'
import ToolLayout from '../components/ToolLayout'
import ToolOptions from '../components/ToolOptions'
import SaveFileDialog, { type SaveFileRequest } from '../components/SaveFileDialog'
import JsonSchemaDialog from '../components/JsonSchemaDialog'
import { modelPath, useMonacoModels } from '../hooks/useMonacoModels'
import { languageEditorOptions } from '../monaco/languageCapabilities'
import { configureJsonSchemas } from '../monaco/jsonSchema'
import { withInitialDraft, type DraftProps } from '../components/withInitialDraft'
import type { editor as MonacoEditorNamespace } from 'monaco-editor'
import { useToast } from '../components/toastContext'
import { useAppTheme } from '../themeContext'
import { writeTextToClipboard } from '../utils/clipboard'
import {
  createJsonDocument,
  DEFAULT_JSON_DOCUMENT,
  jsonDocumentDraft,
  normalizeJsonDocument,
  type JsonDocument,
} from '../utils/jsonFormatter'
import { useDraftPersistence } from '../hooks/useDraftPersistence'
import { useJsonTasks } from '../hooks/useJsonTasks'
import type { JsonOperation } from '../utils/jsonText'
import type { MonacoEditor } from '../types/monaco'
import './JsonFormatter.css'
import '../styles/common.css'

const JSON_FORMATTER_DRAFT_KEY = 'dev-tools:json-formatter:draft'

type JsonFormatterDraft = {
  activeDocumentId: string
  documents: JsonDocument[]
  indentSize: number
}

type LegacyJsonFormatterDraft = {
  input: string
  indentSize: number
}

const DEFAULT_JSON_FORMATTER_DRAFT: JsonFormatterDraft = {
  activeDocumentId: DEFAULT_JSON_DOCUMENT.id,
  documents: [DEFAULT_JSON_DOCUMENT],
  indentSize: 2,
}

const normalizeJsonFormatterDraft = (savedDraft: unknown): JsonFormatterDraft => {
  if (!savedDraft || typeof savedDraft !== 'object') return DEFAULT_JSON_FORMATTER_DRAFT

  const draft = savedDraft as Partial<JsonFormatterDraft & LegacyJsonFormatterDraft>
  if (Array.isArray(draft.documents)) {
    const documents = draft.documents
      .map(normalizeJsonDocument)
      .filter((document): document is JsonDocument => document !== null)
    const activeDocumentId = documents.some((document) => document.id === draft.activeDocumentId)
      ? draft.activeDocumentId as string
      : documents[0]?.id

    if (documents.length && activeDocumentId && typeof draft.indentSize === 'number') {
      return { activeDocumentId, documents, indentSize: draft.indentSize }
    }
  }

  if (typeof draft.input === 'string' && typeof draft.indentSize === 'number') {
    return {
      activeDocumentId: DEFAULT_JSON_DOCUMENT.id,
      documents: [{ ...DEFAULT_JSON_DOCUMENT, input: draft.input }],
      indentSize: draft.indentSize,
    }
  }

  return DEFAULT_JSON_FORMATTER_DRAFT
}

const persistJsonDraft = ({ documents, ...draft }: JsonFormatterDraft) => ({ ...draft, documents: documents.map(jsonDocumentDraft) })
const migrateJsonDraft = (value: unknown) => persistJsonDraft(normalizeJsonFormatterDraft(value))

const JsonFormatter = ({ editorLoad, initialDraft, initialSnapshot, temporary }: DraftProps<JsonFormatterDraft>) => {
  useLocale()
  const { monacoTheme } = useAppTheme()
  const [documents, setDocuments] = useState(initialDraft.documents)
  const [activeDocumentId, setActiveDocumentId] = useState(initialDraft.activeDocumentId)
  const [indentSize, setIndentSize] = useState(initialDraft.indentSize)
  const [draftRevision, setDraftRevision] = useState(0)
  const [fullscreenMode, setFullscreenMode] = useState<'none' | 'output' | 'both'>('none')
  const [saveRequest, setSaveRequest] = useState<SaveFileRequest | null>(null)
  const [showSchema, setShowSchema] = useState(false)
  const [monacoMounted, setMonacoMounted] = useState(false)
  const [diagnostics, setDiagnostics] = useState<{ path: string; markers: MonacoEditorNamespace.IMarker[] }>({ path: '', markers: [] })
  const editorRef = useRef<MonacoEditor | null>(null)
  const outputEditorRef = useRef<MonacoEditor | null>(null)
  const editorContainerRef = useRef<HTMLDivElement>(null)

  const { showToast } = useToast()
  const isOutputFullscreen = fullscreenMode === 'output'
  const isDualFullscreen = fullscreenMode === 'both'
  const isFullscreen = fullscreenMode !== 'none'
  const editorFeedback = editorLoad && editorLoad.status !== 'ready' ? <EditorLoading {...editorLoad} /> : null
  const activeDocument = documents.find((document) => document.id === activeDocumentId) ?? documents[0]
  const { input, output, error, splitRatio } = activeDocument
  const editorGridStyle = getSplitPaneGridStyle(splitRatio)
  const inputPath = modelPath('json', activeDocument.id, 'input.json')
  const registerMonaco = useMonacoModels(documents.flatMap(({ id }) => [modelPath('json', id, 'input.json'), modelPath('json', id, 'output.json')]))
  const schemaDocuments = JSON.stringify(documents.map(({ id, schema }) => ({ path: modelPath('json', id, 'input.json'), schema })))

  useEffect(() => {
    if (!monacoMounted) return
    let cancelled = false
    void import('monaco-editor/languages/features/json/register').then(({ jsonDefaults }) => {
      if (!cancelled) configureJsonSchemas(jsonDefaults, JSON.parse(schemaDocuments))
    })
    return () => { cancelled = true }
  }, [monacoMounted, schemaDocuments])

  const handleValidate = useCallback((markers: MonacoEditorNamespace.IMarker[]) => {
    const path = editorRef.current?.getModel()?.uri.toString() ?? ''
    setDiagnostics({ path, markers })
  }, [])

  const draft = useMemo(() => persistJsonDraft({ activeDocumentId, documents, indentSize }), [activeDocumentId, documents, indentSize])
  const { process, cancel, reset, busyIds } = useJsonTasks()
  const resumePreview = useCallback(({ id, input, operation }: JsonDocument, indent: number) => {
    if (!input) return
    process(id, input, operation, indent, (result) => {
      setDocuments((current) => current.map((item) => (
        item.id === id && item.input === input && item.operation === operation ? { ...item, ...result } : item
      )))
    })
  }, [process])

  useEffect(() => {
    const initial = initialDraft.documents.find(({ id }) => id === initialDraft.activeDocumentId)
    if (initial) resumePreview(initial, initialDraft.indentSize)
  }, [initialDraft, resumePreview])

  // Processing results can arrive after clearing a saved draft without a new edit.
  const clearSavedDraft = useDraftPersistence(JSON_FORMATTER_DRAFT_KEY, draft, draftRevision, {
    initialSnapshot, temporary,
    migrate: migrateJsonDraft,
    restore: (saved) => {
      const next = normalizeJsonFormatterDraft(saved)
      reset()
      setDocuments(next.documents)
      setActiveDocumentId(next.activeDocumentId)
      setIndentSize(next.indentSize)
      setShowSchema(false)
      setSaveRequest(null)
      const active = next.documents.find(({ id }) => id === next.activeDocumentId)
      if (active) resumePreview(active, next.indentSize)
    },
  })

  const exitFullscreen = useCallback(() => {
    setFullscreenMode('none')
  }, [])

  const toggleOutputFullscreen = useCallback(() => {
    setFullscreenMode((currentMode) => currentMode === 'none' ? 'output' : 'none')
  }, [])

  const toggleDualFullscreen = useCallback(() => {
    setFullscreenMode((currentMode) => currentMode === 'none' ? 'both' : 'none')
  }, [])

  useEscapeToClose(isFullscreen, exitFullscreen)

  useEffect(() => {
    const frameId = window.requestAnimationFrame(() => {
      editorRef.current?.layout()
      outputEditorRef.current?.layout()
    })

    return () => window.cancelAnimationFrame(frameId)
  }, [activeDocumentId, error, fullscreenMode, splitRatio])

  const updateActiveDocument = (updates: Partial<Pick<JsonDocument, 'input' | 'operation' | 'output' | 'error' | 'splitRatio' | 'schema'>>) => {
    setDraftRevision((revision) => revision + 1)
    setDocuments((currentDocuments) => currentDocuments.map((document) => (
      document.id === activeDocumentId ? { ...document, ...updates } : document
    )))
  }

  const processInput = (text: string, operation: JsonOperation, nextIndentSize = indentSize, debounce = false) => {
    const documentId = activeDocumentId
    updateActiveDocument({ input: text, operation, output: '', error: '' })
    process(documentId, text, operation, nextIndentSize, (result) => {
      setDocuments((current) => current.map((document) => (
        document.id === documentId && document.input === text ? { ...document, ...result } : document
      )))
    }, debounce)
  }
  const formatJson = () => processInput(input, 'format')
  const compressJson = () => processInput(input, 'compress')
  const escapeJson = () => processInput(input, 'escape')
  const unescapeJsonAction = () => processInput(input, 'unescape')
  const handleInputChange = (value: string | undefined, nextIndentSize = indentSize) => {
    processInput(value ?? '', 'format', nextIndentSize, true)
  }

  // 复制到剪贴板
  const copyToClipboard = async (text: string) => {
    const success = await writeTextToClipboard(text)
    if (success) {
      showToast(t("已复制到剪贴板"))
    } else {
      showToast(t("复制失败"), 'error')
    }
  }

  // 清空内容
  const clearAll = () => {
    cancel(activeDocumentId)
    updateActiveDocument({ input: '', operation: 'format', output: '', error: '' })
  }

  const selectDocument = (document: JsonDocument) => {
    if (document.id === activeDocumentId) return
    setDraftRevision((revision) => revision + 1)
    setActiveDocumentId(document.id)
    if (!document.output && !document.error && !busyIds.includes(document.id)) resumePreview(document, indentSize)
  }

  const addDocument = () => {
    setDraftRevision((revision) => revision + 1)
    const document = createJsonDocument(documents)
    setDocuments((currentDocuments) => [...currentDocuments, document])
    setActiveDocumentId(document.id)
  }

  const closeDocument = (documentId: string) => {
    cancel(documentId)
    if (documents.length === 1) {
      clearAll()
      return
    }

    const currentIndex = documents.findIndex((document) => document.id === documentId)
    setDraftRevision((revision) => revision + 1)
    const nextActiveDocument = documents[currentIndex + 1] ?? documents[currentIndex - 1]
    setDocuments((currentDocuments) => currentDocuments.filter((document) => document.id !== documentId))
    if (documentId === activeDocumentId) {
      selectDocument(nextActiveDocument)
    }
  }

  const toolbar = (
    <div className="toolbar">
      <button onClick={formatJson} className="btn btn-primary">{t("格式化")}</button>
      <button onClick={compressJson} className="btn btn-secondary">{t("压缩")}</button>
      <ToolOptions count={Number(Boolean(activeDocument.schema))} closeOnAction>
      <div className="indent-control">
        <label htmlFor="json-indent-size">{t("缩进:")}</label>
        <select
          id="json-indent-size"
          name="jsonIndentSize"
          value={indentSize}
          onChange={(e) => {
            const newSize = Number(e.target.value)
            setIndentSize(newSize)
            if (input.trim()) {
              handleInputChange(input, newSize)
            } else {
              setDraftRevision((revision) => revision + 1)
            }
          }}
        >
          <option value={2}>{t("2 空格")}</option>
          <option value={4}>{t("4 空格")}</option>
          <option value={0}>{t("无缩进")}</option>
        </select>
      </div>
      <button onClick={escapeJson} className="btn btn-secondary">{t("转义")}</button>
      <button onClick={unescapeJsonAction} className="btn btn-secondary">{t("解转义")}</button>
      <button onClick={() => setShowSchema(true)} className="btn btn-secondary" aria-pressed={Boolean(activeDocument.schema)}>Schema{activeDocument.schema ? t(" · 已启用") : ''}</button>
      {!temporary && <>
        <hr className="tool-options-divider" />
        <button type="button" className="btn btn-secondary" onClick={clearSavedDraft}>{t("清除已保存草稿")}</button>
      </>}
      </ToolOptions>
      <button onClick={clearAll} className="btn btn-danger">{t("清空")}</button>
    </div>
  )

  const firstDiagnostic = diagnostics.path === inputPath ? diagnostics.markers[0] : undefined
  const sizeChange = input && output
    ? describeSizeChange(getTextMetrics(input).bytes, getTextMetrics(output).bytes)
    : ''

  return (
    <ToolLayout
      temporary={temporary}
      className={`json-formatter ${isFullscreen ? 'fullscreen-mode' : ''}`}
      title={t("JSON格式化")}
      actions={toolbar}
      hideHeader={isFullscreen}
    >
      {!isFullscreen && (
        <div className="json-document-tabs document-tabs" role="tablist" onKeyDown={navigateDocumentTabs} aria-label={t("JSON 文档")}>
          <div className="json-document-tab-list document-tab-list">
            {documents.map((document) => (
              <DocumentTab
                key={document.id}
                prefix="json-document"
                name={document.name}
                selected={document.id === activeDocumentId}
                onSelect={() => selectDocument(document)}
                onRename={(name) => {
                  setDraftRevision((revision) => revision + 1)
                  setDocuments((current) => current.map((item) => item.id === document.id ? { ...item, name } : item))
                }}
                onClose={documents.length > 1 ? () => closeDocument(document.id) : undefined}
              />
            ))}
          </div>
          <button type="button" className="btn-small json-document-add document-tab-add" onClick={addDocument}>
            {t("新建 JSON")}</button>
        </div>
      )}
      <div
        ref={editorContainerRef}
        data-testid="json-editor-container"
        className={`editor-container ${isOutputFullscreen ? 'fullscreen-container' : ''} ${isDualFullscreen ? 'dual-fullscreen-container' : ''}`}
        style={editorGridStyle}
      >
        {!isOutputFullscreen && (
          <div className={`editor-panel ${isDualFullscreen ? 'fullscreen-panel' : ''}`}>
            <div className="panel-header">
              <span>{t("输入")}</span>
              <div className="panel-actions">
                <button
                  onClick={() => copyToClipboard(input)}
                  className="btn-small"
                  disabled={!input}
                >
                  {t("复制")}</button>
                <button
                  onClick={toggleDualFullscreen}
                  className="btn-small btn-fullscreen"
                  title={isDualFullscreen ? t("退出全屏") : t("输入输出全屏")}
                >
                  {isDualFullscreen ? t("⤓ 退出全屏") : t("⛶ 全屏")}
                </button>
              </div>
            </div>
            <div className="json-editor-body">
              {editorFeedback ?? <Editor
                height="100%"
                defaultLanguage="json"
                path={inputPath}
                keepCurrentModel
                value={input}
                loading={<div className="monaco-loading">{t("编辑器加载中")}</div>}
                onChange={(value) => handleInputChange(value)}
                onValidate={handleValidate}
                theme={monacoTheme}
                options={{
                  ...languageEditorOptions,
                  minimap: { enabled: false },
                  fontSize: isDualFullscreen ? 16 : 14,
                  wordWrap: 'on',
                  automaticLayout: true,
                  fixedOverflowWidgets: true,
                  scrollBeyondLastLine: false,
                  ariaLabel: t("JSON 输入"),
                }}
                onMount={(editor, monaco) => {
                  editorRef.current = editor
                  registerMonaco(monaco)
                  setMonacoMounted(true)
                }}
              />}
            </div>
            <EditorStatusBar text={input} label={t("JSON 输入")} error={error || firstDiagnostic?.message}>
              {firstDiagnostic && <button type="button" className="btn-small" onClick={() => {
                editorRef.current?.setPosition({ lineNumber: firstDiagnostic.startLineNumber, column: firstDiagnostic.startColumn })
                editorRef.current?.revealLineInCenter(firstDiagnostic.startLineNumber)
                editorRef.current?.focus()
              }}>{t("定位")}{firstDiagnostic.startLineNumber}:{firstDiagnostic.startColumn}</button>}
            </EditorStatusBar>
          </div>
        )}

        {!isOutputFullscreen && (
          <SplitPaneDivider
            containerRef={editorContainerRef}
            ratio={splitRatio}
            onRatioChange={(nextRatio) => updateActiveDocument({ splitRatio: nextRatio })}
            label={t("调整输入输出宽度")}
          />
        )}

        <div className={`editor-panel ${isFullscreen ? 'fullscreen-panel' : ''}`}>
          <div className="panel-header">
            <span>{t("输出")}{busyIds.includes(activeDocumentId) && <span role="status"> {t("· 处理中…")}</span>}</span>
            <div className="panel-actions">
              <button
                type="button"
                className="btn-small"
                disabled={!output}
                onClick={() => setSaveRequest({ content: output, defaultFilename: `${activeDocument.name}.json`, mimeType: 'application/json;charset=utf-8' })}
              >
                {t("保存到文件")}</button>
              <button
                onClick={() => copyToClipboard(output)}
                className="btn-small"
                disabled={!output}
              >
                {t("复制")}</button>
              <button
                onClick={toggleOutputFullscreen}
                className="btn-small btn-fullscreen"
                title={isFullscreen ? t("退出全屏") : t("全屏查看")}
              >
                {isFullscreen ? t("⤓ 退出全屏") : t("⛶ 全屏")}
              </button>
            </div>
          </div>
          <div className="json-editor-body">
            {editorFeedback ? (isOutputFullscreen && editorFeedback) : <Editor
              height="100%"
              defaultLanguage="json"
              path={modelPath('json', activeDocument.id, 'output.json')}
              keepCurrentModel
              value={output}
              loading={<div className="monaco-loading">{t("编辑器加载中")}</div>}
              theme={monacoTheme}
              options={{
                minimap: { enabled: !isFullscreen },
                fontSize: isFullscreen ? 16 : 14,
                wordWrap: 'on',
                automaticLayout: true,
                fixedOverflowWidgets: true,
                scrollBeyondLastLine: false,
                readOnly: true,
                ariaLabel: t("JSON 输出"),
                guides: {
                  bracketPairs: 'active',
                  bracketPairsHorizontal: 'active',
                },
                bracketPairColorization: { enabled: true },
              }}
              onMount={(editor, monaco) => {
                outputEditorRef.current = editor
                registerMonaco(monaco)
              }}
            />}
          </div>
          <EditorStatusBar text={output} label={t("JSON 输出")}>{sizeChange}</EditorStatusBar>
        </div>
      </div>
      {saveRequest && <SaveFileDialog {...saveRequest} onClose={() => setSaveRequest(null)} />}
      {showSchema && <JsonSchemaDialog value={activeDocument.schema} onSave={(schema) => updateActiveDocument({ schema })} onClose={() => setShowSchema(false)} />}
    </ToolLayout>
  )
}

const JsonFormatterPage = withInitialDraft(JSON_FORMATTER_DRAFT_KEY, normalizeJsonFormatterDraft, JsonFormatter)
export default JsonFormatterPage
