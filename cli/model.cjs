'use strict';
// Only explicit plan/benchmark requests use a model. No ambient proxy, redirects,
// tool calls, automatic fallback or API key discovery.
const http = require('node:http');
const { check, fail } = require('./io.cjs');

function endpoint() {
  const base = process.env.SPRITEPROOF_BASE_URL;
  check(
    base,
    'MODEL_URL',
    'Set SPRITEPROOF_BASE_URL to an explicit loopback API, e.g. http://127.0.0.1:8080/v1.'
  );
  let url;
  try {
    url = new URL(base);
  } catch {
    fail('MODEL_URL', 'Invalid SPRITEPROOF_BASE_URL.');
  }
  check(
    url.protocol === 'http:' &&
      ['127.0.0.1', '[::1]', 'localhost'].includes(url.hostname) &&
      !url.username &&
      !url.password &&
      !url.search &&
      !url.hash,
    'MODEL_URL',
    'Only HTTP loopback model APIs without embedded credentials are supported.'
  );
  if (url.hostname === 'localhost') url.hostname = '127.0.0.1';
  url.pathname = url.pathname.replace(/\/+$/, '') + '/chat/completions';
  return url;
}

function post(url, payload, timeout) {
  return new Promise((resolve, reject) => {
    const error = (code, message) => reject(Object.assign(new Error(message), { code }));
    const req = http.request(
      url,
      {
        method: 'POST',
        agent: false,
        headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) },
      },
      (res) => {
        if (res.statusCode !== 200) {
          res.resume();
          return error('HTTP_' + res.statusCode, 'Model gateway returned HTTP ' + res.statusCode);
        }
        let text = '';
        res.setEncoding('utf8');
        res.on('data', (part) => {
          text += part;
          if (text.length > 128 * 1024) {
            error('MODEL_SIZE', 'Model response too large.');
            req.destroy();
          }
        });
        res.on('end', () => resolve(text));
        res.on('error', reject);
      }
    );
    const timer = setTimeout(() => {
      error('MODEL_TIMEOUT', 'Model request timed out.');
      req.destroy();
    }, timeout);
    req.on('close', () => clearTimeout(timer));
    req.on('error', reject);
    req.end(payload);
  });
}

async function complete(messages, options = {}) {
  const model = process.env.SPRITEPROOF_MODEL;
  check(model && model.length <= 180, 'MODEL_ID', 'Set SPRITEPROOF_MODEL to a local model ID.');
  const body = JSON.stringify({
    model,
    messages,
    stream: false,
    temperature: options.temperature ?? 0,
    max_tokens: 512,
    chat_template_kwargs: { enable_thinking: false },
  });
  const start = Date.now();
  const text = await post(endpoint(), body, options.timeout ?? 90000);
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    fail('MODEL_JSON', 'Model API did not return JSON.');
  }
  const choice = data?.choices?.[0];
  check(typeof choice?.message?.content === 'string', 'MODEL_RESPONSE', 'No model message returned.');
  return {
    model: data.model ?? model,
    text: choice.message.content,
    stop: choice.finish_reason,
    ms: Date.now() - start,
    inputTokens: data.usage?.prompt_tokens,
    outputTokens: data.usage?.completion_tokens,
  };
}

function parseReply(reply) {
  check(!reply.stop || reply.stop === 'stop', 'MODEL_STOP', 'Incomplete model output.');
  const text = reply.text.trim().replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/i, '$1');
  try {
    return JSON.parse(text);
  } catch {
    fail('MODEL_JSON', 'Expected one JSON object from the model.');
  }
}
module.exports = { complete, parseReply, endpoint };
