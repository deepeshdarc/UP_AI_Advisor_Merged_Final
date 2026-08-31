# V9 True Streaming Hang Fix

## Root cause
The streaming route listened for the Node request `close` event. That event can occur after the request body is received while the response is still being streamed, causing the stream AbortController to fire early. The route could then return without ending the SSE response, leaving the browser in a permanent waiting state after only a partial AI answer.

## Fix
- Observe `res.close` for client disconnects instead of `req.close`.
- Never `return` from the stream error path solely because the abort flag is set.
- Always terminate the SSE response cleanly when the response remains writable.
- Remove the response close listener after completion.

## Scope
This patch is limited to the AI presentation streaming response lifecycle. Deterministic routing, calculations, canonical scheme data, ambiguity handling, conversation context, and provider selection logic are unchanged.
