"""Trains the small U-Net that runs inside the ENZ Time-Gate Bench (views "DeepTimeGate" and "Try it").

It is a teaching toy: about 0.1 million parameters, trained only on pictures made by the page's own wave model.
It is not the DeepTimeGate network of the paper (124 million parameters, trained on measured data).

    pip install jax optax numpy pillow scipy
    python train_toy_unet.py OUTPUT_DIR [steps]

Writes toy-unet.bin (int8 weights, one scale per output channel) and toy-unet.json (shapes and scales).
"""
import sys, os, json, time, math
import numpy as np
from concurrent.futures import ProcessPoolExecutor

N = 128
CH = (8, 16, 32, 48)
VIG = 0.62            # the same roll-off as `vignette()` in src/optics.js


def make_targets(args):
    """Random line art, letters, bars, rings and blobs, 128 x 128, values 0...1."""
    seed, count = args
    from PIL import Image, ImageDraw, ImageFont, ImageFilter
    import glob
    rng = np.random.default_rng(seed)
    fonts = [f for f in glob.glob('/usr/share/fonts/**/*.ttf', recursive=True) if 'mono' not in f.lower()][:24]
    text = 'ABCDEFGHJKLMNOPQRSTUVWXYZabdeghkmnpqrs0123456789+=?!&@#%'
    S = 2
    out = np.zeros((count, N, N), np.uint8)
    for k in range(count):
        im = Image.new('L', (N * S, N * S), 0)
        d = ImageDraw.Draw(im)
        for _ in range(rng.integers(1, 5)):
            kind = rng.integers(0, 7)
            v = int(rng.integers(150, 256))
            x, y = rng.uniform(.05, .95, 2) * N * S
            if kind == 0:                                   # bars
                w = rng.uniform(3, 9) * S; L = w * rng.uniform(3.5, 6); hor = rng.random() < .5
                for i in range(-1, 2):
                    a = (x - L / 2, y + 2 * i * w - w / 2, x + L / 2, y + 2 * i * w + w / 2)
                    d.rectangle(a if hor else (a[1] - y + x, a[0] - x + y, a[3] - y + x, a[2] - x + y), fill=v)
            elif kind in (1, 2) and fonts:                   # text
                f = ImageFont.truetype(fonts[rng.integers(len(fonts))], int(rng.uniform(16, 78) * S))
                s = ''.join(text[i] for i in rng.integers(0, len(text), rng.integers(1, 6)))
                d.text((x, y), s, fill=v, font=f, anchor='mm', stroke_width=int(rng.integers(0, 4)), stroke_fill=v)
            elif kind == 3:                                 # ring or disc
                r = rng.uniform(6, 44) * S; w = int(rng.uniform(2, 14) * S)
                d.ellipse((x - r, y - r, x + r, y + r), outline=v, width=w, fill=v if rng.random() < .25 else None)
            elif kind == 4:                                 # polygon
                m = rng.integers(3, 7); r = rng.uniform(8, 36) * S; a = np.sort(rng.uniform(0, 2 * np.pi, m))
                pts = [(x + r * math.cos(t), y + r * math.sin(t)) for t in a]
                if rng.random() < .5: d.polygon(pts, fill=v)
                else: d.line(pts + pts[:1], fill=v, width=int(rng.uniform(2, 7) * S), joint='curve')
            else:                                           # a hand-drawn stroke
                m = 60; p = np.cumsum(np.cumsum(rng.normal(0, .55, (m, 2)), 0) * .12 + rng.normal(0, 2.2, 2), 0) * S
                p += (x, y) - p.mean(0); w = rng.uniform(1.6, 6) * S
                d.line([tuple(q) for q in p], fill=v, width=int(2 * w), joint='curve')
                for q in (p[0], p[-1]): d.ellipse((q[0] - w, q[1] - w, q[0] + w, q[1] + w), fill=v)
        im = im.rotate(float(rng.normal(0, 8)), resample=Image.BILINEAR)
        im = im.filter(ImageFilter.GaussianBlur(.6 * S)).resize((N, N), Image.BOX)
        out[k] = np.asarray(im)
    return out


def main():
    out_dir = sys.argv[1]; steps = int(sys.argv[2]) if len(sys.argv) > 2 else 3000
    os.makedirs(out_dir, exist_ok=True)
    pool_file = os.path.join(out_dir, 'targets.npy')
    if os.path.exists(pool_file): T = np.load(pool_file)
    else:
        with ProcessPoolExecutor(4) as ex: T = np.concatenate(list(ex.map(make_targets, [(s, 500) for s in range(16)])))
        np.save(pool_file, T)
    print('targets', T.shape, flush=True)

    import jax, jax.numpy as jnp, optax
    yy, xx = jnp.mgrid[0:N, 0:N]; u = (xx + .5) / N * 2 - 1; v = (yy + .5) / N * 2 - 1; r2 = u * u + v * v
    V = jnp.exp(-r2 / VIG ** 2)
    k = jnp.fft.fftfreq(N); K2 = k[None] ** 2 + k[:, None] ** 2
    gauss = lambda s: jnp.exp(-2 * jnp.pi ** 2 * K2 * s * s)
    filt = lambda x, H: jnp.fft.ifft2(jnp.fft.fft2(x) * H)
    PUPIL = (K2 < (1 / (2 * .011 * N)) ** 2 / 1.0).astype(jnp.float32); PN = 1 / jnp.sqrt(PUPIL.mean())

    def degrade(key, t):
        """what the time gate delivers: vignetted, a little blurred, with leftover speckle and camera noise"""
        a, b, c, d, e, f = jax.random.split(key, 6); B = t.shape[0]
        blur = jax.random.uniform(a, (B, 1, 1), minval=.2, maxval=1.1)
        base = jnp.clip(filt(t, gauss(blur)).real, 0)
        leak = jax.random.uniform(b, (B, 1, 1)) ** 2 * .10
        sp = filt((jax.random.normal(c, t.shape) + 1j * jax.random.normal(d, t.shape)) / jnp.sqrt(2), PUPIL) * PN
        halo = jnp.clip(filt(t, gauss(6.)).real, 0)
        I = jnp.abs(jnp.sqrt(base + 1e-6) + jnp.sqrt(leak * halo) * sp) ** 2 * V
        I = I / jnp.maximum(jnp.quantile(I.reshape(B, -1), .998, axis=1)[:, None, None], 1e-3)
        sig = jax.random.uniform(e, (B, 1, 1), minval=.004, maxval=.02)
        return jnp.clip(I + sig * jax.random.normal(f, I.shape), 0, 1)

    # ----- network: parameters are a flat list of (kernel, bias); the page runs the layers in this order
    c0, c1, c2, c3 = CH
    SPEC = [('e0a', 2, c0), ('e0b', c0, c0), ('e1a', c0, c1), ('e1b', c1, c1), ('e2a', c1, c2), ('e2b', c2, c2), ('ba', c2, c3), ('bb', c3, c3),
            ('d2a', c3 + c2, c2), ('d2b', c2, c2), ('d1a', c2 + c1, c1), ('d1b', c1, c1), ('d0a', c1 + c0, c0), ('d0b', c0, c0), ('out', c0, 1)]
    def init(key):
        P = {}
        for n, i, o in SPEC:
            key, q = jax.random.split(key); ks = 1 if n == 'out' else 3
            P[n] = dict(w=jax.random.normal(q, (o, i, ks, ks)) * math.sqrt(2 / (i * ks * ks)) * (.5 if n == 'out' else 1), b=jnp.zeros(o))
        return P
    conv = lambda p, x: jax.lax.conv_general_dilated(x, p['w'], (1, 1), 'SAME') + p['b'][None, :, None, None]
    act = lambda x: jnp.maximum(x, .1 * x)
    pool = lambda x: jax.lax.reduce_window(x, 0., jax.lax.add, (1, 1, 2, 2), (1, 1, 2, 2), 'VALID') / 4
    up = lambda x: jnp.repeat(jnp.repeat(x, 2, 2), 2, 3)
    def net(P, x):
        B = x.shape[0]; h = jnp.stack([jnp.sqrt(x), jnp.broadcast_to(r2 / 2, x.shape)], 1)
        two = lambda n, h: act(conv(P[n + 'b'], act(conv(P[n + 'a'], h))))
        e0 = two('e0', h); e1 = two('e1', pool(e0)); e2 = two('e2', pool(e1)); b = two('b', pool(e2))
        d2 = two('d2', jnp.concatenate([up(b), e2], 1)); d1 = two('d1', jnp.concatenate([up(d2), e1], 1)); d0 = two('d0', jnp.concatenate([up(d1), e0], 1))
        return conv(P['out'], d0)[:, 0]                         # before the sigmoid

    P = init(jax.random.key(0)); print('parameters', sum(x.size for x in jax.tree.leaves(P)), flush=True)
    sched = optax.warmup_cosine_decay_schedule(1e-4, 2e-3, 300, steps, 2e-5); opt = optax.chain(optax.clip_by_global_norm(1.), optax.adam(sched)); S = opt.init(P)
    W = jnp.exp(-jnp.maximum(r2 - 1., 0) * 1.5)                 # the far corners carry almost no light: weigh them less
    # cross-entropy keeps its gradient when most of a picture is dark; a plain L1 loss collapses to an empty output
    def loss(P, key, t):
        z = net(P, degrade(key, t)); y = jax.nn.sigmoid(z); e = y - t
        return ((optax.sigmoid_binary_cross_entropy(z, t) + jnp.abs(e) + 2 * e * e) * W).mean()
    @jax.jit
    def step(P, S, key, t): l, g = jax.value_and_grad(loss)(P, key, t); up_, S = opt.update(g, S); return optax.apply_updates(P, up_), S, l
    @jax.jit
    def evaluate(P, key, t): x = degrade(key, t); y = jax.nn.sigmoid(net(P, x)); return x, y, 10 * jnp.log10(1 / ((y - t) ** 2).mean((1, 2))), 10 * jnp.log10(1 / ((x - t) ** 2).mean((1, 2)))
    R = np.random.default_rng(1); val = jnp.asarray(T[:64] / 255., jnp.float32); key = jax.random.key(3); t0 = time.time(); run = None; BATCH = 12
    for i in range(steps):
        idx = R.integers(64, len(T), BATCH); t = T[idx].astype(np.float32) / 255
        if R.random() < .5: t = t[:, :, ::-1]
        if R.random() < .5: t = t[:, ::-1]
        key, q = jax.random.split(key); P, S, l = step(P, S, q, jnp.asarray(t.copy())); l = float(l); run = l if run is None else .98 * run + .02 * l
        if i % 100 == 0 or i == steps - 1:
            x, y, pn, px = evaluate(P, jax.random.key(9), val); print(f'{i:5d} loss {run:.4f}  PSNR in {px.mean():.2f} -> out {pn.mean():.2f}   {time.time() - t0:.0f} s', flush=True)
            save(P, SPEC, out_dir); np.save(os.path.join(out_dir, 'val.npy'), np.stack([np.asarray(x[:16]), np.asarray(y[:16]), np.asarray(val[:16])]))


def save(P, SPEC, out_dir):
    man, blobs, off = [], [], 0
    for n, i, o in SPEC:
        w = np.asarray(P[n]['w']); s = np.abs(w).reshape(o, -1).max(1) / 127; s[s == 0] = 1
        q = np.clip(np.round(w / s[:, None, None, None]), -127, 127).astype(np.int8); blobs.append(q.tobytes())
        man.append(dict(name=n, inp=i, out=o, k=w.shape[2], at=off, scale=[round(float(v), 7) for v in s], bias=[round(float(v), 5) for v in np.asarray(P[n]['b'])])); off += q.size
    open(os.path.join(out_dir, 'toy-unet.bin'), 'wb').write(b''.join(blobs)); json.dump(dict(size=N, channels=CH, layers=man), open(os.path.join(out_dir, 'toy-unet.json'), 'w'))


if __name__ == '__main__': main()
