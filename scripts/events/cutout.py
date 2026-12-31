"""Black-and-white cut-out of a player photo, as the pages use them.

    python3 scripts/events/cutout.py PHOTO.jpg public/players/wrb/NAME-cut.webp X Y WIDTH

X, Y and WIDTH frame the head and chest, as fractions of the photo: X and WIDTH of its width, Y of its height. Leave the
chess set out of the frame where possible. Needs numpy, pillow and onnxruntime, and two models of the rembg project
(https://github.com/danielgatis/rembg/releases/tag/v0.0.0) in MODELS (default /tmp/models): isnet-general-use.onnx, u2net_human_seg.onnx.
It writes PHOTO.jpg.check.png as well, on a strong color: look at it for holes and leftovers before using the file.
"""
import os
import sys

import numpy as np
import onnxruntime as ort
from PIL import Image, ImageFilter, ImageOps

SIZE = (704, 948)
MODELS = os.environ.get('MODELS', '/tmp/models')


def run(model, im, side, mean, std):
    session = ort.InferenceSession(f'{MODELS}/{model}.onnx')
    a = (np.asarray(im.resize((side, side), Image.BICUBIC), np.float32) / 255 - mean) / std
    m = session.run(None, {session.get_inputs()[0].name: a.astype(np.float32).transpose(2, 0, 1)[None]})[0][0, 0]
    m = (m - m.min()) / (m.max() - m.min())
    return np.asarray(Image.fromarray(m).resize((1024, 1024), Image.BICUBIC))


def soft(mask, grow):
    kind = ImageFilter.MaxFilter if grow > 0 else ImageFilter.MinFilter
    return np.asarray(Image.fromarray((mask * 255).astype('uint8')).filter(kind(abs(grow))).filter(ImageFilter.GaussianBlur(6)), np.float32) / 255


src, out, x, y, w = sys.argv[1], sys.argv[2], *map(float, sys.argv[3:6])
photo = Image.open(src).convert('RGB')
left, top, width = x * photo.width, y * photo.height, w * photo.width
im = photo.crop((int(left), int(top), int(left + width), min(photo.height, int(top + width * SIZE[1] / SIZE[0]))))
edges = run('isnet-general-use', im, 1024, .5, 1)
person = run('u2net_human_seg', im, 320, np.array([.485, .456, .406]), np.array([.229, .224, .225]))
# Fine edges from the first model; the second one fills the body and keeps things in the background out.
alpha = np.maximum(np.clip((edges - .08) / .84, 0, 1) * soft(person > .3, 41), soft(person > .9, -31))
gray = ImageOps.autocontrast(ImageOps.grayscale(im), cutoff=.5)
cut = Image.merge('LA', (gray, Image.fromarray((alpha * 255).astype('uint8')).resize(im.size, Image.BICUBIC))).convert('RGBA')
height = round(cut.height * SIZE[0] / cut.width)
page = Image.new('RGBA', SIZE)
page.paste(cut.resize((SIZE[0], height), Image.BICUBIC), (0, SIZE[1] - height))
page.save(out, quality=84, method=6)
check = Image.new('RGBA', SIZE, (230, 100, 40, 255))
check.alpha_composite(page)
check.convert('RGB').save(f'{src}.check.png')
