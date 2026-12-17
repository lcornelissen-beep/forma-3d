/** Turns a finished Messages API answer into the server-sent events the streaming client reads. */
export function sse(msg: any): string {
  const ev = (type: string, data: any) => `event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`;
  const usage = msg.usage ?? { input_tokens: 10, output_tokens: 10 };
  let out = ev('message_start', { message: { id: msg.id ?? 'msg_test', type: 'message', role: 'assistant', model: msg.model ?? 'claude-opus-5-5', content: [], stop_reason: null, stop_sequence: null, usage: { ...usage, output_tokens: 0 } } });
  (msg.content ?? []).forEach((b: any, index: number) => {
    if (b.type === 'text') {
      out += ev('content_block_start', { index, content_block: { type: 'text', text: '' } });
      out += ev('content_block_delta', { index, delta: { type: 'text_delta', text: b.text } });
    } else if (b.type === 'tool_use') {
      out += ev('content_block_start', { index, content_block: { type: 'tool_use', id: b.id, name: b.name, input: {} } });
      out += ev('content_block_delta', { index, delta: { type: 'input_json_delta', partial_json: JSON.stringify(b.input ?? {}) } });
    } else {
      out += ev('content_block_start', { index, content_block: b });
    }
    out += ev('content_block_stop', { index });
  });
  out += ev('message_delta', { delta: { stop_reason: msg.stop_reason ?? 'end_turn', stop_sequence: null }, usage: { output_tokens: usage.output_tokens ?? 10 } });
  out += ev('message_stop', {});
  return out;
}
