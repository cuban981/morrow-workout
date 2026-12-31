"""Builds public/food from ViTamin-S (MIT, https://huggingface.co/jienengchen/ViTamin-S), an image and text model.
The app ships only the image half. The food names are turned into vectors here, so run this again whenever a name in
src/data/dishes.js changes:  node tools/food_names.mjs > names.json && python tools/food_model.py pytorch_model.bin names.json
Needs torch, open_clip_torch, onnx and onnxruntime. Weights are stored as 8-bit and expanded on load, which keeps the accuracy of the full model."""
import json, os, sys, tempfile
import numpy as np, onnx, open_clip, torch
import torch.nn.functional as F
from onnx import helper, numpy_helper as nh
from onnxruntime.quantization.shape_inference import quant_pre_process

weights, names, out = sys.argv[1], json.load(open(sys.argv[2])), os.path.join(os.path.dirname(__file__), '..', 'public', 'food')
PROMPTS = ['a photo of {}, a type of food.', '{}', 'a plate of {}.']
NOT_FOOD = ['a person', 'an empty plate', 'an empty table', 'a room', 'a pet', 'a hand', 'cutlery', 'a floor', 'a screen', 'a street', 'clothes', 'a plant', 'a wall']

model = open_clip.create_model('ViTamin-S', pretrained=None)
sd = torch.load(weights, map_location='cpu', weights_only=True)
model.load_state_dict({k if k.startswith(('visual.', 'logit')) else 'text.' + k: v for k, v in sd.items()})
model.eval(); tok = open_clip.get_tokenizer('ViTamin-S')

@torch.no_grad()
def embed(texts): return torch.cat([F.normalize(model.encode_text(tok(texts[i:i + 128])), dim=-1) for i in range(0, len(texts), 128)])
rows = [(d['id'], n.lower()) for d in names for n in [d['name'], *d['also']]]
food = F.normalize(sum(embed([p.format(n) for _, n in rows]) for p in PROMPTS), dim=-1)
vec = torch.cat([food, embed(['a photo of ' + n for n in NOT_FOOD])]).numpy()
q = np.clip(np.round(vec / np.abs(vec).max(1, keepdims=True) * 127), -127, 127).astype(np.int8)
q.tofile(f'{out}/names.bin')
json.dump({'size': vec.shape[1], 'scale': round(model.logit_scale.exp().item(), 2), 'ids': [i for i, _ in rows] + [None] * len(NOT_FOOD)}, open(f'{out}/names.json', 'w'), separators=(',', ':'))

class Eye(torch.nn.Module):
    def __init__(self): super().__init__(); self.v = model.visual
    def forward(self, x): return F.normalize(self.v(x), dim=-1)
with tempfile.TemporaryDirectory() as t:
    torch.onnx.export(Eye().eval(), (torch.randn(1, 3, 224, 224),), f'{t}/a.onnx', input_names=['x'], output_names=['e'], dynamo=False, opset_version=17)
    quant_pre_process(f'{t}/a.onnx', f'{t}/b.onnx'); m = onnx.load(f'{t}/b.onnx')
g, op = m.graph, {}
for n in g.node:
    for x in n.input: op.setdefault(x, n.op_type)
for t in list(g.initializer):
    a = nh.to_array(t)
    if a.dtype != np.float32 or a.size < 2048 or a.ndim < 2: continue
    ax = a.ndim - 1 if op[t.name] == 'MatMul' else 0
    s = np.abs(a).max(tuple(d for d in range(a.ndim) if d != ax)); s = np.where(s == 0, 1, s) / 127
    shape = [1] * a.ndim; shape[ax] = -1
    g.initializer.remove(t); g.initializer.extend([nh.from_array(np.clip(np.round(a / s.reshape(shape)), -127, 127).astype(np.int8), t.name + '_q'), nh.from_array(s.astype(np.float32), t.name + '_s'), nh.from_array(np.zeros(len(s), np.int8), t.name + '_z')])
    g.node.insert(0, helper.make_node('DequantizeLinear', [t.name + '_q', t.name + '_s', t.name + '_z'], [t.name], axis=ax, name='dq_' + t.name))
del g.value_info[:]; onnx.save(m, f'{out}/eye.onnx')
print(len(rows), 'names,', os.path.getsize(f'{out}/eye.onnx'), 'bytes')
