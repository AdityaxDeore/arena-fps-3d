#!/usr/bin/env python3
"""Scratch: crop a 1 m x 1 m (or tile fraction) square from a texture to eyeball its feature pitch. python3 -I scripts/crop_tex.py key out.png"""
import sys
from PIL import Image
im = Image.open(f'public/assets/tex/{sys.argv[1]}_diff.webp').convert('RGB')
w = im.size[0] // 2
im.crop((0, 0, w, w)).resize((512, 512)).save(sys.argv[2])
