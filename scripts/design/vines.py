import math, sys
LEAF = ("M0,30 C-4,22 -18,24 -26,14 C-20,12 -24,4 -30,-2 C-20,-2 -18,-10 -22,-20 C-12,-14 -8,-22 -6,-30 "
        "C-2,-22 2,-22 6,-30 C8,-22 12,-14 22,-20 C18,-10 20,-2 30,-2 C24,4 20,12 26,14 C18,24 4,22 0,30 Z")
VEINS = "M0,30 L0,-24 M0,12 L-19,-12 M0,12 L19,-12 M0,20 L-22,8 M0,20 L22,8"
FILLS = ['#a9bea4', '#9fb59b', '#b4c6ae', '#98ae95']
STEM = '#82997e'
def leaf(x, y, rot, s, i):
    return (f'<g transform="translate({x:.1f},{y:.1f}) rotate({rot:.1f}) scale({s:.2f})">'
            f'<path d="{LEAF}" fill="{FILLS[i % 4]}" fill-opacity="0.78" stroke="{STEM}" stroke-width="1.1" stroke-opacity="0.7"/>'
            f'<path d="{VEINS}" fill="none" stroke="{STEM}" stroke-width="0.9" stroke-opacity="0.55"/></g>')
def grapes(x, y, s):
    out = []
    rows = [5, 4, 4, 3, 2, 1]
    for r, n in enumerate(rows):
        for k in range(n):
            cx = x + (k - (n - 1) / 2) * 11 * s + (2 if r % 2 else 0) * s
            cy = y + r * 9.5 * s
            out.append(f'<circle cx="{cx:.1f}" cy="{cy:.1f}" r="{6*s:.1f}" fill="#bccbb4" fill-opacity="0.72" stroke="{STEM}" stroke-width="0.9" stroke-opacity="0.6"/>')
    out.append(f'<path d="M{x:.1f},{y-6*s:.1f} q2,-10 -4,-16" fill="none" stroke="{STEM}" stroke-width="1.4" stroke-opacity="0.7"/>')
    return ''.join(out)
def tendril(x, y, dirn, s):
    pts = []
    for t in range(0, 70):
        a = t * 0.28
        r = (22 - t * 0.3) * s
        pts.append((x + dirn * (t * 0.9 * s) + math.cos(a) * r * 0.35, y + math.sin(a) * r * 0.35 - t * 0.2 * s))
    d = 'M' + ' L'.join(f'{px:.1f},{py:.1f}' for px, py in pts)
    return f'<path d="{d}" fill="none" stroke="{STEM}" stroke-width="1" stroke-opacity="0.6" stroke-linecap="round"/>'
def svg(w, h, body):
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}">{body}</svg>'

# Horizontal vine across the top (for a page header), drooping toward the right.
w, h = 1200, 260
pts = [(x, 40 + 28 * math.sin(x / 140) + x * 0.04) for x in range(-10, w + 10, 8)]
stem = 'M' + ' L'.join(f'{x:.1f},{y:.1f}' for x, y in pts)
body = [f'<path d="{stem}" fill="none" stroke="{STEM}" stroke-width="3" stroke-opacity="0.75" stroke-linecap="round"/>']
for i, x in enumerate(range(40, w, 92)):
    y = 40 + 28 * math.sin(x / 140) + x * 0.04
    up = i % 2 == 0
    body.append(leaf(x, y + (-22 if up else 26), (-160 if up else 15) + (i * 23) % 40, 0.9 + (i % 3) * 0.18, i))
    if i % 4 == 2: body.append(grapes(x + 30, y + 22, 1.0 + (i % 2) * 0.2))
    if i % 3 == 1: body.append(tendril(x + 10, y, 1 if i % 2 else -1, 0.8))
open(sys.argv[1] + '/vine-top.svg', 'w').write(svg(w, h, ''.join(body)))

# Vertical vine for a page side.
w, h = 220, 1100
pts = [(110 + 34 * math.sin(y / 120), y) for y in range(-10, h + 10, 8)]
stem = 'M' + ' L'.join(f'{x:.1f},{y:.1f}' for x, y in pts)
body = [f'<path d="{stem}" fill="none" stroke="{STEM}" stroke-width="3" stroke-opacity="0.75" stroke-linecap="round"/>']
for i, y in enumerate(range(40, h, 96)):
    x = 110 + 34 * math.sin(y / 120)
    left = i % 2 == 0
    body.append(leaf(x + (-30 if left else 30), y, (-70 if left else 70) + (i * 17) % 30, 0.95 + (i % 3) * 0.15, i))
    if i % 3 == 1: body.append(grapes(x + (24 if left else -24), y + 18, 0.95))
    if i % 4 == 3: body.append(tendril(x, y + 20, 1 if left else -1, 0.7))
open(sys.argv[1] + '/vine-side.svg', 'w').write(svg(w, h, ''.join(body)))
print('ok')
