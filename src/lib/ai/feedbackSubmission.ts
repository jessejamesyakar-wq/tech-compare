/** Honest acknowledgement for user-initiated feedback. No retry or durable-storage claim. */
export type FeedbackPayload = {
  messageId: string;
  userPrompt: string;
  assistantResponse: string;
  rating: 'positive' | 'negative';
  reasonCategory?: 'misunderstood' | 'other';
  userComment?: string;
};

export type FeedbackState =
  | { status: 'pending'; message: string }
  | { status: 'accepted'; message: string }
  | { status: 'failed'; message: string };

type Send = typeof fetch;

async function requestFeedback(payload: FeedbackPayload, send: Send, timeoutMs: number): Promise<FeedbackState> {
  if (!payload.userPrompt.trim() || !payload.assistantResponse.trim()) {
    return { status: 'failed', message: 'Gönderilecek soru veya yanıt bulunamadı.' };
  }
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const request = async (): Promise<FeedbackState> => {
      const response = await send('/api/ai/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
      if (!response.ok) {
        if (response.status === 429) return { status: 'failed', message: 'Çok fazla bildirim. Biraz sonra yeniden deneyebilirsin.' };
        if (response.status === 400) return { status: 'failed', message: 'Bildirim kabul edilmedi; soru veya yanıt çok uzun ya da geçersiz olabilir.' };
        return { status: 'failed', message: 'Sunucu bildirimi kabul etmedi. Yeniden deneyebilirsin.' };
      }
      const reply: unknown = await response.json();
      if (!reply || typeof reply !== 'object' || Array.isArray(reply) || !('ok' in reply) || reply.ok !== true) {
        return { status: 'failed', message: 'Bildirimin alındığı doğrulanamadı.' };
      }
      return { status: 'accepted', message: 'Sunucu bildirimi kabul etti.' };
    };
    const timeout = new Promise<FeedbackState>(resolve => {
      timer = setTimeout(() => {
        resolve({ status: 'failed', message: 'Bildirim zaman aşımına uğradı; alınıp alınmadığı doğrulanamadı.' });
        controller.abort();
      }, timeoutMs);
    });
    return await Promise.race([request(), timeout]);
  } catch {
    return { status: 'failed', message: 'Bağlantı hatası: bildirimin alındığı doğrulanamadı.' };
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

/** Per-component gate: synchronous lock, one accepted submission per key, explicit manual retry. */
export function createFeedbackSubmitter(send: Send = fetch, timeoutMs = 10000) {
  if (!Number.isFinite(timeoutMs) || timeoutMs < 1 || timeoutMs > 60000) throw new RangeError('Invalid feedback timeout');
  const pending = new Set<string>(), accepted = new Set<string>();
  return async (key: string, payload: FeedbackPayload, publish: (state: FeedbackState) => void): Promise<boolean> => {
    if (pending.has(key) || accepted.has(key)) return false;
    pending.add(key);
    try {
      publish({ status: 'pending', message: 'Gönderiliyor…' });
      const state = await requestFeedback(payload, send, timeoutMs);
      if (state.status === 'accepted') accepted.add(key);
      publish(state);
      return state.status === 'accepted';
    } finally { pending.delete(key); }
  };
}
