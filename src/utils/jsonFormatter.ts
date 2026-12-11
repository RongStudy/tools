import { clampSplitRatio, DEFAULT_SPLIT_RATIO } from '../hooks/useSplitPane'
import type { JsonOperation } from './jsonText'

export type JsonDocument = {
  id: string
  name: string
  input: string
  operation: JsonOperation
  output: string
  error: string
  splitRatio: number
  schema: string
}

export const DEFAULT_JSON_DOCUMENT: JsonDocument = {
  id: 'json-1',
  name: 'JSON 1',
  input: '',
  operation: 'format',
  output: '',
  error: '',
  splitRatio: DEFAULT_SPLIT_RATIO,
  schema: '',
}

export const createJsonDocument = (documents: JsonDocument[]): JsonDocument => {
  const highestDocumentNumber = documents.reduce((highest, document) => {
    const match = /^JSON (\d+)$/.exec(document.name)
    return match ? Math.max(highest, Number(match[1])) : highest
  }, 0)
  const nextDocumentNumber = highestDocumentNumber + 1

  return {
    id: `json-${Date.now()}-${Math.random().toString(36).slice(2)}`,
    name: `JSON ${nextDocumentNumber}`,
    input: '',
    operation: 'format',
    output: '',
    error: '',
    splitRatio: DEFAULT_SPLIT_RATIO,
    schema: '',
  }
}

export const normalizeJsonDocument = (value: unknown): JsonDocument | null => {
  if (!value || typeof value !== 'object') return null

  const document = value as Partial<JsonDocument>
  if (typeof document.id !== 'string'
    || typeof document.name !== 'string'
    || typeof document.input !== 'string') {
    return null
  }

  return {
    id: document.id,
    name: document.name,
    input: document.input,
    operation: document.operation === 'compress' || document.operation === 'escape' || document.operation === 'unescape'
      ? document.operation : 'format',
    output: '',
    error: '',
    schema: typeof document.schema === 'string' ? document.schema : '',
    splitRatio: typeof document.splitRatio === 'number' && Number.isFinite(document.splitRatio)
      ? clampSplitRatio(document.splitRatio)
      : DEFAULT_SPLIT_RATIO,
  }
}

export const jsonDocumentDraft = ({ id, name, input, operation, schema, splitRatio }: JsonDocument) => (
  { id, name, input, operation, schema, splitRatio }
)

export { formatJsonString, unescapeJson } from './jsonText'
