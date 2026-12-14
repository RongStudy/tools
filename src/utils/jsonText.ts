import { t } from '../i18n'
import { createScanner, visit, printParseErrorCode, format, applyEdits } from 'jsonc-parser'

const validate = (text: string) => {
  let error = ''
  visit(text, {
    onError: (code, offset) => { error ||= t("{value0} (位置 {value1})", { value0: printParseErrorCode(code), value1: offset + 1 }) },
  }, { disallowComments: true, allowTrailingComma: false })
  if (error) throw new Error(error)
}

export const unescapeJson = (value: string): string => {
  let result = value
  // Decode string wrappers only; never convert number tokens to JS numbers.
  for (let depth = 0; depth < 64; depth++) {
    try {
      validate(result)
      if (!result.trim().startsWith('"')) return result
      const decoded: unknown = JSON.parse(result)
      if (typeof decoded !== 'string' || decoded === result) return result
      result = decoded
    } catch {
      const decoded = result
        .replace(/\\"/g, '"')
        .replace(/\\n/g, '\n')
        .replace(/\\r/g, '\r')
        .replace(/\\t/g, '\t')
        .replace(/\\\\/g, '\\')
      if (decoded === result) return result
      result = decoded
    }
  }
  return result
}

export const formatJsonString = (value: string, indentSize: number): string => {
  const source = value.trim()
  const decoded = unescapeJson(source).trim()
  // Keep the existing convenience for escaped objects/arrays. A quoted primitive is already valid JSON.
  const text = !source.startsWith('"') || (decoded.startsWith('{') || decoded.startsWith('[')) && isValidJson(decoded)
    ? decoded
    : source
  validate(text)
  const spaces = Math.max(0, Math.min(10, indentSize))
  if (spaces) {
    const edits = format(text, undefined, { insertSpaces: true, tabSize: spaces, eol: '\n' })
    if (!edits.length) return text
    // The formatter emits edits in source order. Rebuild once, avoiding a
    // full copy of a dense array for every inserted newline.
    const parts: string[] = []
    let cursor = 0
    for (const { offset, length, content } of edits) {
      if (offset < cursor) return applyEdits(text, edits)
      parts.push(text.slice(cursor, offset), content)
      cursor = offset + length
    }
    parts.push(text.slice(cursor))
    return parts.join('')
  }
  const scanner = createScanner(text, true)
  const parts: string[] = []
  for (scanner.scan(); scanner.getTokenLength() > 0; scanner.scan()) {
    parts.push(text.slice(scanner.getTokenOffset(), scanner.getTokenOffset() + scanner.getTokenLength()))
  }
  return parts.join('')
}

const isValidJson = (text: string) => {
  try {
    validate(text)
    return true
  } catch {
    return false
  }
}

export type JsonOperation = 'format' | 'compress' | 'escape' | 'unescape'
export const transformJson = (text: string, operation: JsonOperation, indentSize: number): string => {
  if (!text.trim()) return ''
  if (operation === 'escape') return JSON.stringify(text.trim())
  if (operation === 'unescape') return unescapeJson(text.trim())
  return formatJsonString(text, operation === 'compress' ? 0 : indentSize)
}
