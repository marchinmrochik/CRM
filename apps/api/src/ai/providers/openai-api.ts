import { AiError, InvalidAnswer } from '../errors';
import { MAX_OUTPUT_CHARS, usageOf, type AiProvider, type AiRequest } from '../provider';

export class OpenAiProvider implements AiProvider {
  constructor(
    private readonly key: string,
    private readonly defaultModel: string,
    private readonly request: typeof fetch = fetch,
  ) {}
  status() {
    return !this.key ? 'not_configured' : this.defaultModel ? 'ready' : 'needs_model';
  }
  async generate(request: AiRequest) {
    const { task, instructions, input, schema, model, outputTokens, signal, onUsage } = request;
    let response: Response;
    try {
      response = await this.request('https://api.openai.com/v1/responses', {
        redirect: 'error',
        method: 'POST',
        signal,
        headers: { Authorization: `Bearer ${this.key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: model || this.defaultModel,
          store: false,
          max_output_tokens: outputTokens,
          instructions,
          input,
          text: {
            format: {
              type: 'json_schema',
              name: task.replaceAll('.', '_'),
              strict: true,
              schema,
            },
          },
        }),
      });
    } catch {
      throw new AiError('AI_UNAVAILABLE');
    }
    if (!response.ok) {
      await response.body?.cancel().catch(() => {});
      throw new AiError(httpFailure(response.status));
    }
    const text = await body(response);
    const usage = usageIn(text);
    if (usage) onUsage?.(usage);
    return answer(text);
  }
}
function httpFailure(status: number) {
  if (status === 429) return 'AI_LIMIT';
  if (status >= 500) return 'AI_UNAVAILABLE';
  // 404 means that the key has no access to the chosen model.
  return [401, 403, 404].includes(status) ? 'AI_NOT_CONFIGURED' : 'AI_FAILED';
}
async function body(response: Response) {
  const reader = response.body?.getReader();
  if (!reader) throw new InvalidAnswer('The response was empty.');
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) return Buffer.concat(chunks).toString('utf8');
      size += chunk.value.byteLength;
      if (size > MAX_OUTPUT_CHARS) break;
      chunks.push(chunk.value);
    }
    await reader.cancel();
  } catch {
    throw new AiError('AI_UNAVAILABLE');
  }
  throw new InvalidAnswer('The response exceeded the allowed size.');
}
function usageIn(text: string) {
  try {
    const { usage } = JSON.parse(text) as { usage?: Record<string, unknown> };
    return usageOf([usage?.input_tokens], usage?.output_tokens);
  } catch {
    return undefined;
  }
}
function answer(text: string): unknown {
  let parts: { type: string; text?: string }[];
  try {
    const parsed = JSON.parse(text) as {
      status?: string;
      output?: { content?: { type: string; text?: string }[] }[];
    };
    if (parsed.status !== 'completed') throw new Error();
    parts = parsed.output?.flatMap((item) => item.content ?? []) ?? [];
  } catch {
    throw new InvalidAnswer('The response was incomplete.');
  }
  if (parts.some((part) => part.type === 'refusal')) throw new AiError('AI_REFUSED');
  try {
    return JSON.parse(
      parts
        .filter((part) => part.type === 'output_text')
        .map((part) => part.text ?? '')
        .join(''),
    );
  } catch {
    throw new InvalidAnswer('The answer was not valid JSON.');
  }
}
