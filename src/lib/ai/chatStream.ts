export interface ChatStreamEvent { event: string; data: string }

function parseFrame(frame: string): ChatStreamEvent | null {
  let event = 'text';
  const data: string[] = [];
  for (const line of frame.split(/\r\n|\r|\n/)) {
    if (line.startsWith(':')) continue;
    const colon = line.indexOf(':');
    const field = colon < 0 ? line : line.slice(0, colon);
    const value = colon < 0 ? '' : line.slice(colon + 1).replace(/^ /, '');
    if (field === 'event') event = value;
    if (field === 'data') data.push(value);
  }
  return data.length ? { event, data: data.join('\n') } : null;
}

/** Bounded SSE reader, including a stream that stalls after sending its panel. */
export async function* readChatEvents(body: ReadableStream<Uint8Array>, options: {
  signal: AbortSignal; idleMs?: number; totalMs?: number; onChunk?: () => void;
}): AsyncGenerator<ChatStreamEvent> {
  const checkAborted = () => { if (options.signal.aborted) throw new DOMException('Durduruldu', 'AbortError'); };
  const isDone = (frame: ChatStreamEvent) => {
    if (frame.event === 'done' && frame.data !== '[DONE]') throw new Error('Yanıt tamamlanma işareti doğrulanamadı.');
    return frame.event === 'done' || frame.data === '[DONE]';
  };
  const reader = body.getReader();
  const decoder = new TextDecoder();
  const deadline = Date.now() + (options.totalMs ?? 90000);
  let buffer = '';
  let bytes = 0;
  let deliveredText = false;
  const checkFrame = (frame: ChatStreamEvent) => {
    if (frame.event === 'text' && frame.data !== '[DONE]') deliveredText = true;
    if (frame.event !== 'status' || !deliveredText) return;
    let status: { reason?: string };
    try { status = JSON.parse(frame.data); } catch { return; }
    if (status?.reason === 'stream_interrupted') throw new Error('Model yanıtı tamamlanmadan bağlantı kesildi. Lütfen yeniden dene.');
  };
  try {
    while (true) {
      checkAborted();
      const remaining = deadline - Date.now();
      if (remaining <= 0) throw new Error('Yanıt süresi doldu. Lütfen tekrar dene.');
      let timer: ReturnType<typeof setTimeout> | undefined;
      let onAbort: () => void = () => {};
      const interrupted = new Promise<never>((_, reject) => {
        onAbort = () => reject(new DOMException('Durduruldu', 'AbortError'));
        options.signal.addEventListener('abort', onAbort, { once: true });
        timer = setTimeout(() => reject(new Error('Yanıt akışı durdu. Lütfen tekrar dene.')), Math.min(remaining, options.idleMs ?? 30000));
      });
      const chunk = await Promise.race([reader.read(), interrupted]).finally(() => {
        clearTimeout(timer);
        options.signal.removeEventListener('abort', onAbort);
      });
      checkAborted();
      if (chunk.done) { buffer += decoder.decode(); break; }
      options.onChunk?.();
      checkAborted();
      bytes += chunk.value.byteLength;
      if (bytes > 2_000_000) throw new Error('Yanıt boyut sınırını aştı.');
      buffer += decoder.decode(chunk.value, { stream: true });
      let separator: RegExpExecArray | null;
      while ((separator = /\r\n\r\n|\n\n|\r\r/.exec(buffer))) {
        checkAborted();
        const frame = parseFrame(buffer.slice(0, separator.index));
        buffer = buffer.slice(separator.index + separator[0].length);
        if (!frame) continue;
        if (isDone(frame)) return;
        checkFrame(frame);
        yield frame;
      }
    }
    checkAborted();
    const tail = parseFrame(buffer);
    if (tail) {
      if (isDone(tail)) return;
      checkFrame(tail);
      yield tail;
    }
    checkAborted();
    throw new Error('Yanıt tamamlanmadan bağlantı kesildi. Lütfen yeniden dene.');
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

/** Keep delivered text visible, but mark the turn as failed (not chat history). */
export function formatChatStreamFailure(partial: string, detail: string): string {
  const warning = '⚠️ RoboPengu Bağlantı Hatası: ' + detail;
  const visible = partial.replace(/\[\/?(?:VOICE_SUMMARY|SUMMARY_CHAT|DEEP_ANALYSIS)\]/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  return visible ? warning + '\n\n' + visible : warning;
}
