"""Optional offline MLX runner. Only read a local Safetensors checkpoint."""
import os
os.environ["HF_HUB_OFFLINE"] = "1"
os.environ["TRANSFORMERS_OFFLINE"] = "1"
import argparse
import hashlib
import json
from pathlib import Path

import mlx.core as mx
from mlx_lm import load
from mlx_lm.generate import batch_generate
from mlx_lm.sample_utils import make_sampler

parser = argparse.ArgumentParser()
parser.add_argument("directory", type=Path)
parser.add_argument("weights", type=Path)
args = parser.parse_args()
out, weights = args.directory, args.weights
meta = json.loads((out / 'protocol.json').read_text())
requests = json.loads((out / 'inputs.json').read_text())
digest = hashlib.sha256()
with (weights / 'model.safetensors').open('rb') as stream:
    for data in iter(lambda: stream.read(1024 * 1024), b''):
        digest.update(data)
if digest.hexdigest() != '0e86d9677e519323849eac1bc272caae88567a481ff188c431f70be543d9995f':
    raise ValueError("Expected the pinned 4-bit Qwen3 1.7B weights.")
model, tok = load(str(weights.resolve()), tokenizer_config={'trust_remote_code': False})
batch_size = 12
mx.random.seed(271828)
with (out / 'responses.jsonl').open('x', encoding='utf8') as stream:
    for start in range(0, len(requests), batch_size):
        rows = requests[start:start + batch_size]
        ids = [tok.apply_chat_template(row['messages'], add_generation_prompt=True,
                                       enable_thinking=False, tokenize=True) for row in rows]
        result = batch_generate(model, tok, ids, max_tokens=meta['maxTokens'],
                               return_token_ids=True, sampler=make_sampler(temp=meta['temperature']))
        for job, prompt, text, tokens in zip(rows, ids, result.texts, result.token_ids):
            job.pop('messages')
            job['faults'] = []
            job['reply'] = {'text': text, 'model': meta['requestedModel'],
                            'stop': 'length' if len(tokens) >= meta['maxTokens'] else 'stop',
                            'inputTokens': len(prompt), 'outputTokens': len(tokens)}
            stream.write(json.dumps(job, ensure_ascii=False) + '\n')
        stream.flush()
        print(start + len(rows), '/', len(requests), flush=True)
