"""Draw the grape-vine decor: vine-top.svg (1200x260) and vine-side.svg (220x1100).

    python3 -I scripts/design/vines.py food-nutrition-app/public/decor

Everything hangs off one stem curve per vine. The vine grows node by node along that curve
(the same function draws the stem), as a grapevine does: a leaf at every node, alternating
sides, and opposite each leaf a grape cluster, a tendril or nothing. Every leaf petiole,
cluster stalk and tendril starts at a point computed on the stem; each leaf's base (where
its veins meet) sits at the end of its petiole and each cluster hangs, under gravity, from
the end of its stalk. A node's parts are tried at a few sizes and angles and moved along the
stem until they clear the stem, everything already drawn and the art's edges, so nothing
overlaps; then self_check() asserts all of that again before anything is written.

Placement rules that come from the page (components/decor, VINE_THEME.md):
- vine-top is tiled sideways with every other copy mirrored (TopVine.tsx), so the stem has
  zero slope at both ends (the copies join without a kink) and nothing but the stem comes
  within EDGE px of either end (a copy never runs into its mirror image). Its box starts 30px
  above the page, so the top 30px are off-screen; over the content column the art fades out
  from y 100 to y 156, and in the margins it fades from y 173: nothing is drawn below 172.
- vine-side is drawn in a 200px-wide box hung 40px off the page edge (object-fit: cover), so
  only x 50-210 shows for a left-hand vine and x 10-170 for a right-hand one: clusters stay
  inside x 54-166 so they show whole on either side, and nothing is drawn outside x 12-208.
"""
import math
import random
import sys

STEM = '#82997e'
FILLS = ['#a9bea4', '#9fb59b', '#b4c6ae', '#98ae95']
BERRIES = ['#bccbb4', '#b5c5ad', '#c2d0bb']
HIGHLIGHT = '#e6ece2'

# ---------------------------------------------------------------- small vector helpers

def add(a, b): return (a[0] + b[0], a[1] + b[1])
def sub(a, b): return (a[0] - b[0], a[1] - b[1])
def mul(a, k): return (a[0] * k, a[1] * k)
def norm(a):
    d = math.hypot(*a)
    return (a[0] / d, a[1] / d)
def rot(a, deg):
    c, s = math.cos(math.radians(deg)), math.sin(math.radians(deg))
    return (a[0] * c - a[1] * s, a[0] * s + a[1] * c)
def dist(a, b): return math.hypot(a[0] - b[0], a[1] - b[1])
def angle_between(a, b):
    """Signed angle (deg) that rotates direction a onto b."""
    return math.degrees(math.atan2(a[0] * b[1] - a[1] * b[0], a[0] * b[0] + a[1] * b[1]))

def seg_dist(p, a, b):
    ab = sub(b, a)
    L2 = ab[0] ** 2 + ab[1] ** 2
    t = 0 if L2 == 0 else max(0, min(1, ((p[0] - a[0]) * ab[0] + (p[1] - a[1]) * ab[1]) / L2))
    return dist(p, add(a, mul(ab, t)))

def inside(poly, p):
    x, y = p
    hit = False
    j = len(poly) - 1
    for i in range(len(poly)):
        xi, yi = poly[i]
        xj, yj = poly[j]
        if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / (yj - yi) + xi:
            hit = not hit
        j = i
    return hit

def bezier(p0, p1, p2, p3, n):
    out = []
    for i in range(n + 1):
        t = i / n
        u = 1 - t
        out.append((u ** 3 * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t ** 3 * p3[0],
                    u ** 3 * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t ** 3 * p3[1]))
    return out

def fmt(p): return f'{p[0]:.1f},{p[1]:.1f}'
def polyline(pts): return 'M' + ' L'.join(fmt(p) for p in pts)

# ---------------------------------------------------------------- the stem

class Stem:
    """A stem drawn from a function of one parameter t (x for the top vine, y for the side
    vine), sampled every `step` px. Attachment points come from the same function."""

    def __init__(self, fn, t0, t1, axis, forward, step=2.0):
        self.fn, self.axis, self.forward = fn, axis, forward
        n = int(round((t1 - t0) / step))
        self.ts = [t0 + i * step for i in range(n + 1)]
        self.pts = [fn(t) for t in self.ts]
        self.step = step

    def at(self, t): return self.fn(t)

    def growth(self, t):
        """Unit tangent pointing the way the vine grows."""
        return norm(mul(sub(self.fn(t + 0.5), self.fn(t - 0.5)), self.forward))

    def dist(self, p, lo=None, hi=None):
        """Distance from p to the drawn stem polyline (only segments with t in [lo, hi])."""
        best = 1e9
        for i in range(len(self.pts) - 1):
            if lo is not None and (self.ts[i + 1] < lo or self.ts[i] > hi):
                continue
            best = min(best, seg_dist(p, self.pts[i], self.pts[i + 1]))
        return best

    def near(self, p, d):
        """Is p within d of the stem? (Looks only at the part of the stem it could be near.)"""
        t = p[self.axis]
        return self.dist(p, t - d - 2, t + d + 2) < d

    def svg(self):
        return (f'<path d="{polyline(self.pts)}" fill="none" stroke="{STEM}" stroke-width="3" '
                f'stroke-opacity="0.75" stroke-linecap="round" stroke-linejoin="round"/>')

# ---------------------------------------------------------------- parts of the vine

class Part:
    """Something drawn on the vine, with the shapes used to keep parts apart: circles
    (x, y, r) and polygons. `start` is where it joins the stem; `base` circles (the first
    few px of a stalk, which start on the stem) are exempt from the stem-clearance test."""

    def __init__(self, kind, start, svg, circles=(), polys=(), base=(), joint=None):
        self.kind, self.start, self.svg = kind, start, svg
        self.circles, self.polys, self.base = list(circles), list(polys), list(base)
        self.joint = joint  # (stalk end, what it must touch) for the self-check
        xs = [c[0] - c[2] for c in self.circles + self.base] + [p[0] for poly in self.polys for p in poly]
        xe = [c[0] + c[2] for c in self.circles + self.base] + [p[0] for poly in self.polys for p in poly]
        ys = [c[1] - c[2] for c in self.circles + self.base] + [p[1] for poly in self.polys for p in poly]
        ye = [c[1] + c[2] for c in self.circles + self.base] + [p[1] for poly in self.polys for p in poly]
        self.box = (min(xs), min(ys), max(xe), max(ye))

def boxes_apart(a, b, m):
    return a[2] + m < b[0] or b[2] + m < a[0] or a[3] + m < b[1] or b[3] + m < a[1]

def touches(a, b, m):
    """Do parts a and b come within m px of each other?"""
    if boxes_apart(a.box, b.box, m):
        return False
    ca, cb = a.circles + a.base, b.circles + b.base
    # Two stalks may share a node (a leaf and the cluster opposite it), so bases may meet.
    for circles, others in ((a.circles, cb), (a.base, b.circles)):
        for (x, y, r) in circles:
            for (u, v, s) in others:
                if math.hypot(x - u, y - v) < r + s + m:
                    return True
    for circles, polys in ((ca, b.polys), (cb, a.polys)):
        for poly in polys:
            for (x, y, r) in circles:
                if inside(poly, (x, y)) or min(seg_dist((x, y), poly[i - 1], poly[i]) for i in range(len(poly))) < r + m:
                    return True
    for pa in a.polys:
        for pb in b.polys:
            if any(inside(pb, p) for p in pa) or any(inside(pa, p) for p in pb):
                return True
            for p in pa:
                for q in pb[::2]:
                    if dist(p, q) < m:
                        return True
    return False

def clears_stem(part, stem, m):
    for (x, y, r) in part.circles:
        if stem.near((x, y), r + 1.5 + m):
            return False
    for poly in part.polys:
        if any(stem.near(p, 1.5 + m) for p in poly):
            return False
        x0, y0, x1, y1 = part.box
        if any(x0 <= p[0] <= x1 and y0 <= p[1] <= y1 and inside(poly, p) for p in stem.pts):
            return False
    return True

def within(part, box):
    x0, y0, x1, y1 = box
    return part.box[0] >= x0 and part.box[1] >= y0 and part.box[2] <= x1 and part.box[3] <= y1

def stalk_circles(p0, pts, r, base_len=9.0):
    """A stalk as circles, split into its base (within base_len of the stem, where it is
    allowed to touch the stem it grows from) and the rest."""
    cs = [(x, y, r) for (x, y) in pts]
    return [c for c in cs if dist(p0, c[:2]) >= base_len], [c for c in cs if dist(p0, c[:2]) < base_len]

# -- leaf: a five-lobed, toothed grape leaf; the veins meet at the petiole's end.
# Lobe outline in polar form about the petiole junction: (angle from the leaf's tip direction, radius).
LOBES = [(0, 1.0), (28, 0.78), (55, 0.94), (86, 0.72), (118, 0.76), (148, 0.5), (170, 0.2), (180, 0.0)]
VEIN_TIPS = [0, 55, -55, 118, -118]

def lobe_radius(theta):
    a = abs(theta)
    for (t0, r0), (t1, r1) in zip(LOBES, LOBES[1:]):
        if t0 <= a <= t1:
            u = (a - t0) / (t1 - t0)
            return r0 + (r1 - r0) * (1 - math.cos(math.pi * u)) / 2
    return 0.0

def leaf_outline(size, n=150):
    """Leaf outline in its own frame: junction at (0,0), tip along (0,-size)."""
    pts = []
    for i in range(n):
        th = -180 + 360 * i / n
        r = lobe_radius(th)
        if abs(th) < 166:  # serrated edge, teeth leaning toward the lobe tips
            tooth = ((abs(th) / 9.0) % 1.0)
            r *= 1 + 0.07 * (1 - tooth) * min(1, (166 - abs(th)) / 20)
        rad = math.radians(th)
        pts.append((r * size * math.sin(rad), -r * size * math.cos(rad)))
    return pts

def leaf_part(stem, t, out, size, petiole_deg, leaf_deg, fill_i, petiole=0.9):
    """A leaf on the stem at t, on side `out` (unit normal). petiole_deg: angle from `out`
    toward the growth direction at which the petiole leaves the stem; leaf_deg: same for
    the leaf's tip direction."""
    p0 = stem.at(t)
    fwd = stem.growth(t)
    toward = 1 if angle_between(out, fwd) > 0 else -1
    d0 = rot(out, petiole_deg * toward)
    d1 = rot(out, leaf_deg * toward)
    L = petiole * size  # grape petioles are nearly as long as the blade
    c1 = add(p0, mul(d0, L * 0.55))
    j = add(c1, mul(d1, L * 0.5))
    c2 = sub(j, mul(d1, L * 0.25))
    stalk = bezier(p0, c1, c2, j, 12)
    ang = math.degrees(math.atan2(d1[0], -d1[1]))  # rotate the leaf frame's (0,-1) onto d1
    outline = [add(j, rot(p, ang)) for p in leaf_outline(size)]
    veins = []
    for th in VEIN_TIPS:
        tip = add(j, rot((0, -lobe_radius(th) * size * 0.86), ang + th))
        mid = add(j, rot((0, -lobe_radius(th) * size * 0.45), ang + th * 0.92))
        veins.append(f'M{fmt(j)} Q{fmt(mid)} {fmt(tip)}')
    svg = (f'<path d="{polyline(stalk)}" fill="none" stroke="{STEM}" stroke-width="1.5" stroke-opacity="0.72" stroke-linecap="round"/>'
           f'<path d="{polyline(outline)} Z" fill="{FILLS[fill_i % 4]}" fill-opacity="0.78" stroke="{STEM}" stroke-width="1.1" '
           f'stroke-opacity="0.7" stroke-linejoin="round"/>'
           f'<path d="{" ".join(veins)}" fill="none" stroke="{STEM}" stroke-width="0.9" stroke-opacity="0.55" stroke-linecap="round"/>')
    stalk_c, base = stalk_circles(p0, stalk, 1.0)
    return Part('leaf', p0, svg, circles=stalk_c, polys=[outline], base=base, joint=(j, 'veins'))

# -- grape cluster: hangs straight down (give or take a few degrees) from its stalk's end.
# Berries per row, top to bottom: broad shoulders, tapering to a point.
WIDE = [[3, 5, 5, 4, 3, 2, 1], [2, 4, 5, 4, 3, 3, 2, 1], [3, 4, 4, 4, 3, 2, 1], [2, 4, 4, 3, 2, 1]]
NARROW = [[3, 4, 4, 3, 3, 2, 1], [2, 4, 4, 4, 3, 2, 2, 1], [3, 4, 3, 3, 2, 1], [2, 3, 4, 3, 3, 2, 1]]

def berries(top, rows, r, tilt, rng):
    """Berries packed hexagonally below `top`, broad shoulders tapering to a point."""
    dx = 2 * r * 0.86
    dy = dx * 0.87
    flat = []
    centre = 0.0
    prev = None
    for k, n in enumerate(rows):
        if prev is not None and n % 2 == prev % 2:
            centre = dx / 2 if centre == 0 else 0.0  # rows of the same parity sit half a berry over
        prev = n
        for i in range(n):
            x = centre + (i - (n - 1) / 2) * dx + rng.uniform(-0.5, 0.5)
            y = r * 0.75 + k * dy + rng.uniform(-0.4, 0.4)
            rr = r * rng.uniform(0.9, 1.06)
            if i in (0, n - 1) and k > 1 and rng.random() < 0.3:
                rr = r * 0.8
            flat.append((x, y, rr))
    # Hang it with its weight under the stalk.
    mx = sum(b[0] for b in flat) / len(flat)
    out = []
    for x, y, rr in flat:
        p = rot((x - mx, y), tilt)
        out.append((top[0] + p[0], top[1] + p[1], rr))
    return out

def cluster_part(stem, t, out, reach, drop, rows, r, tilt, rng, lead=0.0):
    """A cluster on the stem at t, on side `out`: the stalk (peduncle) leaves the stem
    outward and a little forward, then turns down; the cluster hangs from its end."""
    p0 = stem.at(t)
    fwd = stem.growth(t)
    toward = 1 if angle_between(out, fwd) > 0 else -1
    d0 = rot(out, 35 * toward)
    end = add(add(add(p0, mul(out, reach)), mul(fwd, lead)), (0, drop))
    c1 = add(p0, mul(d0, reach * 0.65))
    c2 = add(end, (0, -max(6, drop * 0.9)))
    stalk = bezier(p0, c1, c2, end, 14)
    bs = berries(end, rows, r, tilt, rng)
    bs.sort(key=lambda b: (b[1], b[0]))
    parts = [f'<path d="{polyline(stalk)}" fill="none" stroke="{STEM}" stroke-width="1.6" stroke-opacity="0.72" stroke-linecap="round"/>']
    for n, (x, y, rr) in enumerate(bs):
        parts.append(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{rr:.1f}" fill="{BERRIES[n % 3]}" fill-opacity="0.74" '
                     f'stroke="{STEM}" stroke-width="0.9" stroke-opacity="0.6"/>')
        parts.append(f'<circle cx="{x - rr * 0.36:.1f}" cy="{y - rr * 0.36:.1f}" r="{rr * 0.26:.1f}" fill="{HIGHLIGHT}" fill-opacity="0.55"/>')
    stalk_c, base = stalk_circles(p0, stalk, 1.0)
    return Part('cluster', p0, ''.join(parts), circles=stalk_c + bs, base=base, joint=(end, bs))

# -- tendril: leaves the stem, runs out and coils up at its tip (an Euler spiral).
def tendril_part(stem, t, out, length, curl, sign, out_deg):
    p0 = stem.at(t)
    fwd = stem.growth(t)
    toward = 1 if angle_between(out, fwd) > 0 else -1
    head = math.atan2(*reversed(rot(out, out_deg * toward)))
    pts = [p0]
    p = p0
    ds = 1.0
    n = int(length / ds)
    for i in range(n):
        s = i / n
        head += sign * curl * (s ** 1.7) * ds
        p = (p[0] + math.cos(head) * ds, p[1] + math.sin(head) * ds)
        pts.append(p)
    d = polyline(pts[::2] + [pts[-1]])
    svg = f'<path d="{d}" fill="none" stroke="{STEM}" stroke-width="1.1" stroke-opacity="0.62" stroke-linecap="round" stroke-linejoin="round"/>'
    cs, base = stalk_circles(p0, pts[::2], 0.8)
    return Part('tendril', p0, svg, circles=cs, base=base)

# ---------------------------------------------------------------- growing a vine

def grow(stem, cfg, seed):
    """Walk along the stem placing nodes. Each node: a leaf on alternating sides, and
    opposite it the next companion in cfg['pattern'] ('cluster', 'tendril' or None)."""
    rng = random.Random(seed)
    parts = []
    t = cfg['t_start']
    node = 0
    pattern = cfg['pattern']
    owed_cluster = False

    def fits(part, extra_box=None):
        if not within(part, extra_box or cfg['box']):
            return False
        if not clears_stem(part, stem, 2.5):
            return False
        # Clusters get more room, so no leaf crowds them.
        return not any(touches(part, q, cfg['gap'] * (3 if 'cluster' in (part.kind, q.kind) else 1)) for q in parts)

    while t < cfg['t_end']:
        side = cfg['sides'][node % 2]
        leaf = None
        tt = t
        while leaf is None and tt < cfg['t_end']:
            out = cfg['out'](stem, tt, side)
            size0 = cfg['leaf_size'] * rng.uniform(0.85, 1.12)
            pet, lf = cfg['leaf_angles'](side, rng)
            for size in (size0, size0 * 0.88, size0 * 0.76):
                for da in (0, 12, -12, 24, -24, -36):
                    cand = leaf_part(stem, tt, out, size, pet + da * 0.5, lf + da, node, cfg['petiole'])
                    if fits(cand):
                        leaf = cand
                        break
                if leaf:
                    break
            if leaf is None:
                tt += 4
        if leaf is None:
            break
        parts.append(leaf)
        t = tt
        want = pattern[node % len(pattern)]
        if owed_cluster and cfg['cluster_ok'](side):
            want, owed_cluster = 'cluster', False
        if want == 'cluster' and not cfg['cluster_ok'](side):
            want, owed_cluster = 'tendril', True
        opp = cfg['out'](stem, t, cfg['sides'][(node + 1) % 2])
        placed = None
        if want == 'cluster':
            for rows in rng.sample(cfg['shapes'], len(cfg['shapes'])):
                for reach in cfg['cluster_reach']:
                    tilt = rng.uniform(-6, 6)
                    cand = cluster_part(stem, t, opp, reach, cfg['cluster_drop'], rows, cfg['berry_r'], tilt, rng, cfg['cluster_lead'])
                    if fits(cand, cfg.get('cluster_box')):
                        placed = cand
                        break
                if placed:
                    break
            if placed is None:
                owed_cluster = True
        if placed is None and want in ('cluster', 'tendril'):
            for sign in cfg['tendril_signs'](side):
                for length in (64, 54, 44):
                    cand = tendril_part(stem, t, opp, length, 0.55, sign, cfg['tendril_deg'])
                    if fits(cand):
                        placed = cand
                        break
                if placed:
                    break
        if placed:
            parts.append(placed)
        node += 1
        t += cfg['internode'] * rng.uniform(0.9, 1.1)
    return parts

def self_check(name, stem, parts, cfg):
    """Every part starts on the stem; leaves sit on their petioles, clusters on their
    stalks; nothing overlaps, nothing crosses the stem, everything stays in bounds."""
    assert parts, name
    for p in parts:
        d = stem.dist(p.start)
        assert d < 1.0, f'{name}: {p.kind} starts {d:.2f}px off the stem at {fmt(p.start)}'
        end, what = p.joint or (None, None)
        if p.kind == 'cluster':
            gap = min(dist(end, (x, y)) - r for x, y, r in what)
            assert gap < 1.5, f'{name}: cluster at {fmt(p.start)} hangs {gap:.1f}px below its stalk'
            assert within(p, cfg.get('cluster_box') or cfg['box']), f'{name}: cluster at {fmt(p.start)} out of bounds'
        if p.kind == 'leaf':
            outline = p.polys[0]
            d = min(dist(end, q) for q in outline)
            assert d < 1.0, f'{name}: leaf at {fmt(p.start)} base is {d:.1f}px off its petiole'
        assert within(p, cfg['box']), f'{name}: {p.kind} at {fmt(p.start)} out of bounds {p.box}'
        assert clears_stem(p, stem, 2.0), f'{name}: {p.kind} at {fmt(p.start)} crosses the stem'
    for i, a in enumerate(parts):
        for b in parts[i + 1:]:
            assert not touches(a, b, 0.5), f'{name}: {a.kind} at {fmt(a.start)} overlaps {b.kind} at {fmt(b.start)}'
    kinds = [p.kind for p in parts]
    print(f'{name}: {kinds.count("leaf")} leaves, {kinds.count("cluster")} clusters, {kinds.count("tendril")} tendrils; all attached')

def svg(w, h, body):
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}">{body}</svg>'

def draw(w, h, stem, parts):
    # Tendrils go under the stem, so each grows out from beneath it; leaves and clusters (with their stalks) on top.
    tendrils = [p.svg for p in parts if p.kind == 'tendril']
    rest = [p.svg for p in parts if p.kind != 'tendril']
    return svg(w, h, ''.join(tendrils) + stem.svg() + ''.join(rest))

# ---------------------------------------------------------------- the two vines

TOP_W, TOP_H, EDGE = 1200, 260, 10

def top_fn(x):
    u = math.pi * x / TOP_W  # cos(k*u) has zero slope at both ends, so mirrored copies join smoothly
    return (x, 91 - 3 * math.cos(u) + 7 * math.cos(3 * u) + 3 * math.cos(5 * u))

def top_out(stem, t, side):
    f = stem.growth(t)
    n = (f[1], -f[0])  # left of the growth direction: up, for a vine growing to the right
    return n if side == 'up' else mul(n, -1)

TOP = dict(
    t_start=40, t_end=TOP_W - 24, internode=84,
    sides=['up', 'down'],
    pattern=['tendril', 'cluster', None, 'cluster', 'tendril', None],
    out=top_out,
    leaf_size=36,
    petiole=0.72,
    # (petiole angle, leaf angle) from straight out toward the growth direction: up-side leaves stand up
    # and lean forward a little, down-side leaves hang and lean forward more.
    leaf_angles=lambda side, rng: (30, rng.uniform(5, 28)) if side == 'up' else (30, rng.uniform(25, 40)),
    cluster_ok=lambda side: side == 'up',  # a cluster hangs below the stem, opposite an up-side leaf
    shapes=WIDE,
    cluster_reach=[10, 16, 22],
    cluster_drop=8,
    cluster_lead=10,  # the stalk swings a little forward, so it does not read as the petiole running on
    berry_r=5.2,
    tendril_signs=lambda side: (-1, 1),
    tendril_deg=50,
    gap=2.0,
    box=(EDGE, 4, TOP_W - EDGE, 172),
)

SIDE_W, SIDE_H = 220, 1100

def side_fn(y):
    return (110 + 17 * math.sin(y / 118 + 0.6) + 5 * math.sin(y / 47 + 1.3), y)

def side_out(stem, t, side):
    f = stem.growth(t)  # growing up the page
    n = (f[1], -f[0])
    n = n if n[0] < 0 else mul(n, -1)  # the left-hand normal
    return n if side == 'left' else mul(n, -1)

SIDE = dict(
    t_start=36, t_end=SIDE_H - 30, internode=92,
    sides=['left', 'right'],
    pattern=['cluster', 'tendril', None, 'tendril', 'cluster', None],
    out=side_out,
    leaf_size=37,
    petiole=0.9,
    leaf_angles=lambda side, rng: (30, rng.uniform(15, 38)),
    cluster_ok=lambda side: True,
    shapes=NARROW,
    cluster_reach=[24, 28, 32, 36],
    cluster_drop=6,
    cluster_lead=0,
    berry_r=5.0,
    tendril_signs=lambda side: (1, -1),
    tendril_deg=40,
    gap=2.0,
    box=(12, 4, SIDE_W - 12, SIDE_H - 4),
    cluster_box=(54, 4, 166, SIDE_H - 4),
)

def main(out_dir):
    for name, fn, lo, hi, axis, (w, h), cfg, seed in (
        ('vine-top', top_fn, 0, TOP_W, 0, (TOP_W, TOP_H), TOP, 7),
        ('vine-side', side_fn, -10, SIDE_H + 10, 1, (SIDE_W, SIDE_H), SIDE, 11),
    ):
        # The top vine grows left to right (+x); the side vine grows up the page (-y).
        stem = Stem(fn, lo, hi, axis, forward=1 if axis == 0 else -1)
        parts = grow(stem, cfg, seed)
        self_check(name, stem, parts, cfg)
        if name == 'vine-top':
            for x in (0, TOP_W):
                slope = (fn(x + 0.01)[1] - fn(x - 0.01)[1]) / 0.02
                assert abs(slope) < 1e-6, f'vine-top: stem slope {slope} at x={x}; mirrored copies would kink'
        with open(f'{out_dir}/{name}.svg', 'w') as f:
            f.write(draw(w, h, stem, parts))

if __name__ == '__main__':
    main(sys.argv[1])
