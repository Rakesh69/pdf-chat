export interface SSEEvent {
  event: string
  data: unknown
}

/** Minimal Server-Sent-Events parser for a fetch() response body. */
export async function* readSSE(body: ReadableStream<Uint8Array>): AsyncGenerator<SSEEvent> {
  const reader = body.getReader()
  const decoder = new TextDecoder()
  let buffer = ""
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      let sep: number
      while ((sep = buffer.indexOf("\n\n")) !== -1) {
        const raw = buffer.slice(0, sep)
        buffer = buffer.slice(sep + 2)
        let event = "message"
        const data: string[] = []
        for (const line of raw.split("\n")) {
          if (line.startsWith("event:")) event = line.slice(6).trim()
          else if (line.startsWith("data:")) data.push(line.slice(5).trimStart())
        }
        if (data.length) yield { event, data: JSON.parse(data.join("\n")) }
      }
    }
  } finally {
    reader.releaseLock()
  }
}
