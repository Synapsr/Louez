"""Lumières — the brand's grainy gradients (see docs/design/DA.md).

Renders a blurred, streaked gradient: a scalar field (projection on the flow
direction + warped noise) mapped through colour stops interpolated in OKLCH,
optional soft lights, an anisotropic "long exposure" blur along the flow,
fine streak lines and a final soft blur. The grain is NOT baked in: the app
adds it live in CSS (textures/grain.png in overlay), so the images stay ~20 KB.

Usage (from docs/design/lumieres): python3 lumieres.py specs.json [name ...]   -> <name>.png (1600x1000,
or the spec's "size") and <name>-1440.png (1440 px wide)
Then:  cwebp -q 80 -m 6 -sharp_yuv <name>-1440.png -o <name>.webp
Needs numpy and Pillow.
"""
import json
import sys

import numpy as np
from PIL import Image


def hex2lin(h):
    c = np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)]) / 255.0
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def lin2oklab(c):
    r, g, b = c[..., 0], c[..., 1], c[..., 2]
    l = 0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b
    m = 0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b
    s = 0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b
    l, m, s = np.cbrt(l), np.cbrt(m), np.cbrt(s)
    return np.stack([
        0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
        1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
        0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s,
    ], -1)


def oklab2lin(o):
    L, a, b = o[..., 0], o[..., 1], o[..., 2]
    l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3
    m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3
    s = (L - 0.0894841775 * a - 1.2914855480 * b) ** 3
    return np.stack([
        4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
        -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
        -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s,
    ], -1)


def lin2srgb(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= 0.0031308, 12.92 * c, 1.055 * c ** (1 / 2.4) - 0.055)


def _gb(img, sx, sy, ang):
    H, W = img.shape[:2]
    fy = np.fft.fftfreq(H)[:, None]
    fx = np.fft.fftfreq(W)[None, :]
    ca, sa = np.cos(ang), np.sin(ang)
    u = fx * ca + fy * sa
    v = -fx * sa + fy * ca
    k = np.exp(-2 * np.pi ** 2 * ((u * sx) ** 2 + (v * sy) ** 2))
    if img.ndim == 2:
        return np.real(np.fft.ifft2(np.fft.fft2(img) * k))
    return np.stack([np.real(np.fft.ifft2(np.fft.fft2(img[..., i]) * k)) for i in range(img.shape[2])], -1)


def gauss_blur(img, sx, sy=None, ang=0.0):
    """Anisotropic gaussian (sx along `ang`, sy across), reflect-padded so the
    FFT does not wrap one edge onto the other."""
    sy = sx if sy is None else sy
    p = int(min(max(sx, sy) * 3, min(img.shape[:2]) - 1))
    pw = ((p, p), (p, p)) + (((0, 0),) if img.ndim == 3 else ())
    out = _gb(np.pad(img, pw, mode="reflect"), sx, sy, ang)
    return out[p:-p, p:-p] if p > 0 else out


def noise(H, W, scale, rng):
    n = gauss_blur(rng.standard_normal((H, W)), scale)
    return n / (n.std() + 1e-9)


def render(spec, W=1600, H=1000):
    rng = np.random.default_rng(spec.get("seed", 1))
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    x, y = xx / W, yy / H
    ang = np.radians(spec.get("angle", -20))
    d = (x - 0.5) * np.cos(ang + np.pi / 2) * W / H + (y - 0.5) * np.sin(ang + np.pi / 2)
    t = d * spec.get("spread", 1.0)
    for amp, sc in spec.get("warp", [(0.35, 180), (0.12, 60)]):
        t = t + amp * noise(H, W, sc, rng) * 0.5
    t = (t - t.min()) / (t.max() - t.min())
    t = np.clip((t - 0.5) * spec.get("contrast", 1.0) + 0.5 + spec.get("shift", 0), 0, 1)

    stops = spec["stops"]
    pos = np.array([s[0] for s in stops])
    cols = lin2oklab(np.array([hex2lin(s[1]) for s in stops]))
    # OKLCH interpolation: blue → apricot passes through rose, not grey.
    L = cols[:, 0]
    C = np.hypot(cols[:, 1], cols[:, 2])
    Hh = np.unwrap(np.arctan2(cols[:, 2], cols[:, 1]))
    Li, Ci, Hi = (np.interp(t, pos, v) for v in (L, C, Hh))
    img = np.stack([Li, Ci * np.cos(Hi), Ci * np.sin(Hi)], -1)

    for cx, cy, r, h, amt in spec.get("blobs", []):
        c = lin2oklab(hex2lin(h)[None, None, :])
        m = np.exp(-(((x - cx) * W / H) ** 2 + (y - cy) ** 2) / (2 * r * r)) * amt
        img = img * (1 - m[..., None]) + c * m[..., None]

    img = gauss_blur(img, spec.get("streak_len", 60), spec.get("streak_w", 6), ang)
    st = gauss_blur(rng.standard_normal((H, W)), spec.get("line_len", 140), 1.2, ang)
    img[..., 0] += st / (st.std() + 1e-9) * spec.get("lines", 0.012)
    img = gauss_blur(img, spec.get("blur", 8))
    return Image.fromarray((lin2srgb(oklab2lin(img)) * 255 + 0.5).astype(np.uint8))


if __name__ == "__main__":
    specs = json.load(open(sys.argv[1]))
    for name in sys.argv[2:] or list(specs):
        W, H = specs[name].get("size", (1600, 1000))
        im = render(specs[name], W, H)
        im.save(f"{name}.png")
        im.resize((1440, round(1440 * H / W)), Image.LANCZOS).save(f"{name}-1440.png")
        print("ok", name)
