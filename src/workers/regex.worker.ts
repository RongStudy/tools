/// <reference lib="webworker" />

import { evaluateRegex, type RegexTaskInput, type RegexTaskResponse } from '../utils/regex'

self.onmessage = (event: MessageEvent<RegexTaskInput>) => {
  let response: RegexTaskResponse
  try {
    response = { ok: true, result: evaluateRegex(event.data) }
  } catch (error) {
    response = {
      ok: false,
      error: error instanceof Error ? error.message : String(error),
      invalidPattern: error instanceof SyntaxError,
    }
  }
  self.postMessage(response)
}

export {}
