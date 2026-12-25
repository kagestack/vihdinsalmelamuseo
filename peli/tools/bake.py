"""Bakes peli/data/maa.bin: ground heights, road and stream profiles, water cells and the far hills.

usage: python3 bake.py <folder for elevation tiles>
Elevation: Terrarium tiles on AWS (a surface model, trees included). Map: ../data/kartta.json.
"""
import gzip, json, math, os, subprocess, sys
import numpy as np, shapely
from PIL import Image, ImageDraw
from scipy.ndimage import gaussian_filter, map_coordinates
from scipy.sparse import coo_matrix
from scipy.sparse.linalg import spsolve

HERE = os.path.dirname(os.path.abspath(__file__))
K = json.load(open(HERE + '/../data/kartta.json'))
TILES = sys.argv[1]
LA, LO, ROT = K['origin']['lat'], K['origin']['lon'], math.radians(K['origin']['rot'])
X0, Z0, STEP, NX, NZ = -3900, -1400, 4, 1251, 877
FX0, FZ0, FSTEP, FN = -9000, -7000, 100, 151
UNIT = 0.02  # metres per height step


# ---------- elevation tiles in game coordinates ----------
def lonlat(x, z):
    u = x + 0.5
    e = -math.sin(ROT) * u + math.cos(ROT) * z - 3.05
    n = math.cos(ROT) * u + math.sin(ROT) * z - 2.6
    return LO + e / (111320 * math.cos(math.radians(LA))), LA + n / 111412


def surface(x, z, zoom):
    lon, lat = lonlat(x, z)
    n = 2 ** zoom * 256
    px = (lon + 180) / 360 * n - 0.5
    py = (1 - np.arcsinh(np.tan(np.radians(lat))) / math.pi) / 2 * n - 0.5
    i0, i1 = int(px.min()) // 256, int(px.max() + 1) // 256
    j0, j1 = int(py.min()) // 256, int(py.max() + 1) // 256
    big = np.zeros(((j1 - j0 + 1) * 256, (i1 - i0 + 1) * 256))
    for i in range(i0, i1 + 1):
        for j in range(j0, j1 + 1):
            f = f'{TILES}/{zoom}_{i}_{j}.png'
            if not os.path.exists(f):
                url = f'https://elevation-tiles-prod.s3.amazonaws.com/terrarium/{zoom}/{i}/{j}.png'
                subprocess.run(['curl', '-sf', '-o', f, url], check=True)
            b = np.array(Image.open(f).convert('RGB')).astype(float)
            h = b[..., 0] * 256 + b[..., 1] + b[..., 2] / 256 - 32768
            big[(j - j0) * 256:(j - j0 + 1) * 256, (i - i0) * 256:(i - i0 + 1) * 256] = h
    return map_coordinates(big, [py - j0 * 256, px - i0 * 256], order=1)


xs, zs = X0 + STEP * np.arange(NX), Z0 + STEP * np.arange(NZ)
XX, ZZ = np.meshgrid(xs, zs)


def mask(polys):
    im = Image.new('L', (NX, NZ))
    d = ImageDraw.Draw(im)
    for rings in polys:
        for k, r in enumerate(rings):
            d.polygon([((r[i] - X0) / STEP, (r[i + 1] - Z0) / STEP) for i in range(0, len(r), 2)], fill=0 if k else 1)
    return np.array(im).astype(float)


def at(grid, x, z):
    return map_coordinates(grid, [(np.asarray(z) - Z0) / STEP, (np.asarray(x) - X0) / STEP], order=1, mode='nearest')


# ---------- ground under the trees ----------
def ground():
    dsm = surface(XX, ZZ, 14)
    water = mask([w['r'] for w in K['water']])
    canopy = 0.22 + 0 * dsm
    for polys, v in ((K['residential'], 0.35), (K['forest'], 1), (K['fields'], 0), (K['wetland'], 0.1)):
        m = mask(polys) > 0
        canopy[m] = v
    canopy[water > 0] = 0
    canopy = gaussian_filter(canopy, 13 / STEP)
    # how tall is the forest here: compare the fine detail of surface and canopy in a moving window
    s = 45 / STEP
    a, b = dsm - gaussian_filter(dsm, s), canopy - gaussian_filter(canopy, s)
    w = 260 / STEP
    tall = (gaussian_filter(a * b, w) + 14 * 0.01) / (gaussian_filter(b * b, w) + 0.01)
    tall = np.clip(tall, 9, 19)
    g = dsm - tall * canopy
    # smooth more where trees hide the ground
    rough = gaussian_filter(canopy, 5)
    k = np.clip(rough * 1.4, 0, 1)
    fine, coarse = gaussian_filter(g, 10 / STEP), gaussian_filter(g, 34 / STEP)
    print('canopy height', np.percentile(tall, [5, 50, 95]).round(1))
    return fine * (1 - k) + coarse * k, dsm


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


poly = lambda r: shapely.Polygon(np.array(r).reshape(-1, 2)).buffer(0)
line = lambda p: shapely.LineString(np.array(p).reshape(-1, 2))


def shores(g, dsm):
    """Flat water with falling beds; returns the ground, water levels and a 16 m grid of water indices."""
    W = K['water']
    lake = float(np.median(dsm[mask([W[19]['r']]) > 0]))
    river = shapely.union_all([line(s['p']).buffer(4.4) for s in K['streams'] if s['c'] == 'river'])
    levels, groups = [], {}
    for i, w in enumerate(W):
        rings = [np.array(r).reshape(-1, 2) for r in w['r']]
        p = shapely.Polygon(rings[0], rings[1:]).buffer(0)
        m = mask([w['r']]) > 0
        low = float(np.percentile(dsm[m], 10)) if m.any() else float(at(dsm, *w['r'][0][:2]))
        if w['n'] == 'Hiidenvesi' or low < lake + 2.2:
            low = lake
        levels.append(low)
        groups.setdefault(low, []).append((i, p))
    groups[lake].append((len(W), river))
    levels.append(lake)
    cells = np.zeros(((NZ - 1) // 4, (NX - 1) // 4), 'uint8')
    for low in sorted(groups, reverse=True):
        p = shapely.union_all([q for _, q in groups[low]])
        x0, z0, x1, z1 = p.bounds
        box = (XX > x0 - 70) & (XX < x1 + 70) & (ZZ > z0 - 70) & (ZZ < z1 + 70)
        pts = shapely.points(XX[box], ZZ[box])
        shapely.prepare(p)
        d = shapely.distance(p.boundary, pts) * np.where(shapely.contains(p, pts), -1, 1)
        h = g[box]
        bed = low - np.minimum(5.0 if p.area > 1e5 else 1.6, 0.25 + 0.16 * -d)
        beach = low + 0.12 + 0.075 * np.minimum(d, 12)
        reach = 45 if p.area > 1e6 else 25 if p.area > 1e5 else 16
        if low == lake:  # the river cuts deeper and has steeper banks than the lake shore
            r = shapely.distance(river, pts)
            reach = np.clip(r * 0.5, 9, 45)
            bed = np.where(r < 1, np.minimum(bed, low - 1.5), bed)
        dry = h + np.maximum(0, low + 0.4 - h) * (1 - smooth(reach, 70, d))
        g[box] = np.where(d < 0, bed, beach + (dry - beach) * smooth(1, reach, d))
        wet = np.zeros((NZ, NX), bool)
        wet[box] = d < 7
        for dz in range(5):
            for dx in range(5):
                cells[wet[dz:NZ - 4 + dz:4, dx:NX - 4 + dx:4]] = groups[low][0][0] + 1
    return g, levels, cells, lake


# ---------- roads ----------
WIDTH = dict(trunk=5.0, tertiary=3.3, unclassified=3.0, residential=2.5, service=1.7, track=1.35, unknown=1.35,
             cycleway=1.4, path=0.7, footway=0.7)
STIFF = dict(trunk=6e4, tertiary=4e3, unclassified=2e3, residential=900, service=90, track=60, unknown=60,
             cycleway=300, path=25, footway=25)
# the path past the porch is the museum's own drive; it swings round the picnic table
YARD = [32.1, 33.3, 22, 29, 12, 23.6, 3, 16.6, -4, 15.2, -16, 13.4, -30, 9, -44, 3.6, -56.6, -0.4]


def fine(p, ends):
    """Catmull-Rom through the map points, about 6 m apart. ends: neighbours before and after."""
    P = np.array(p, float).reshape(-1, 2)
    P = P[np.r_[True, np.hypot(*np.diff(P, axis=0).T) > 0.3]]
    if len(P) < 2:
        return P
    a = ends[0] if ends[0] is not None else 2 * P[0] - P[1]
    b = ends[1] if ends[1] is not None else 2 * P[-1] - P[-2]
    Q = np.vstack([a, P, b])
    out = []
    for i in range(1, len(Q) - 2):
        p0, p1, p2, p3 = Q[i - 1:i + 3]
        t = [0]
        for u, v in ((p0, p1), (p1, p2), (p2, p3)):
            t.append(t[-1] + max(1e-3, math.dist(u, v)) ** 0.5)
        n = max(1, round(math.dist(p1, p2) / 2))
        for s in np.linspace(t[1], t[2], n, endpoint=False):
            L = lambda A, B, x, y: A * (y - s) / (y - x) + B * (s - x) / (y - x)
            A1, A2, A3 = L(p0, p1, t[0], t[1]), L(p1, p2, t[1], t[2]), L(p2, p3, t[2], t[3])
            out.append(L(L(A1, A2, t[0], t[2]), L(A2, A3, t[1], t[3]), t[1], t[2]))
    out.append(Q[-2])
    out = np.array(out)
    d = np.r_[0, np.cumsum(np.hypot(*np.diff(out, axis=0).T))]
    n = max(1, round(d[-1] / 6))
    s = np.linspace(0, d[-1], n + 1)
    return np.c_[np.interp(s, d, out[:, 0]), np.interp(s, d, out[:, 1])]


def neighbours():
    """For smooth curves over the joints of split roads: the point after each road end, if one goes straight on."""
    R = K['roads']
    ends = []
    for i, r in enumerate(R):
        p = np.array(r['p']).reshape(-1, 2)
        ends += [(i, 0, p[0], p[1]), (i, 1, p[-1], p[-2])]
    out = [[None, None] for _ in R]
    for i, e, a, a2 in ends:
        best = 0.8
        for j, f, b, b2 in ends:
            if (i, e) == (j, f) or math.dist(a, b) > 1:
                continue
            u, v = (a - a2) / max(0.1, math.dist(a, a2)), (b2 - b) / max(0.1, math.dist(b, b2))
            c = float(u @ v) - (0 if R[i]['c'] == R[j]['c'] else 0.12)
            if c > best:
                best, out[i][e] = c, b2
    return out


def roads(g, lake):
    R, near = K['roads'], neighbours()
    for i, r in enumerate(R):
        if r['c'] == 'path' and math.dist(r['p'][:2], YARD[:2]) < 2 and math.dist(r['p'][-2:], YARD[-2:]) < 2:
            r['p'], r['c'], K['drive'] = YARD, 'service', i
    lines = [fine(r['p'], near[i]) for i, r in enumerate(R)]
    seg = [(i, k) for i, l in enumerate(lines) for k in range(len(l) - 1)]
    tree = shapely.STRtree([shapely.LineString(lines[i][k:k + 2]) for i, k in seg])
    first = np.cumsum([0] + [len(l) for l in lines])
    n = first[-1]
    rows, cols, vals, rhs = [], [], [], []

    def eq(w, idx, co, b):
        for i, c in zip(idx, co):
            rows.append(len(rhs)); cols.append(i); vals.append(c * w)
        rhs.append(b * w)

    # joints: an end lies on another road
    joint = np.zeros(n, bool)
    for i, l in enumerate(lines):
        if len(l) < 2:
            continue
        for e in (0, len(l) - 1):
            pt = shapely.Point(l[e])
            for s in tree.query(pt.buffer(1.8)):
                j, k = seg[s]
                if j == i:
                    continue
                a, b = lines[j][k], lines[j][k + 1]
                t = float(np.clip((l[e] - a) @ (b - a) / ((b - a) @ (b - a)), 0, 1))
                if math.dist(l[e], a + (b - a) * t) < 1.8:
                    eq(60, [first[i] + e, first[j] + k, first[j] + k + 1], [1, t - 1, -t], 0)
                    joint[first[i] + e] = True
    # crossings in the middle of both
    for s in range(len(seg)):
        i, k = seg[s]
        A = shapely.LineString(lines[i][k:k + 2])
        for q in tree.query(A):
            j, m = seg[q]
            if j <= i or not A.crosses(shapely.LineString(lines[j][m:m + 2])):
                continue
            c = A.intersection(shapely.LineString(lines[j][m:m + 2]))
            t = math.dist(c.coords[0], lines[i][k]) / math.dist(*lines[i][k:k + 2])
            u = math.dist(c.coords[0], lines[j][m]) / math.dist(*lines[j][m:m + 2])
            eq(30, [first[i] + k, first[i] + k + 1, first[j] + m, first[j] + m + 1], [1 - t, t, u - 1, -u], 0)
    # bridges
    P = np.vstack(lines)
    G = at(g, P[:, 0], P[:, 1])
    bridge = np.zeros(n, 'int16')
    weight = np.ones(n)
    spans = []
    for i, r in enumerate(R):
        if r['c'] in ('path', 'footway', 'track', 'unknown') or len(lines[i]) < 2:
            continue
        L = shapely.LineString(lines[i])
        for s in K['streams']:
            S = line(s['p'])
            c = L.intersection(S)
            wide = s['c'] == 'river'
            if c.is_empty or not (wide or r['n'] in ('Oravalantie', 'Porintie') or r['c'] == 'cycleway'):
                continue
            at_ = L.project(c.centroid)
            pt = c.centroid
            half = 8.5 if wide else 6.5
            water = lake if wide else None
            spans.append(dict(road=i, s=at_, half=half, n=r['n']))
            d = np.hypot(lines[i][:, 0] - pt.x, lines[i][:, 1] - pt.y)
            near_ = d < 26
            weight[first[i]:first[i + 1]][near_] = 0.02
            k = int(np.argmin(d))
            floor = (lake + 2.0) if wide else float(G[first[i] + k]) + 0.35
            eq(4, [first[i] + k], [1], max(floor, float(G[first[i] + k]) + 0.5))
    yard = np.hypot(P[:, 0], P[:, 1] - 6)
    for i, r in enumerate(R):
        l, o = lines[i], first[i]
        for k in range(len(l)):
            home = yard[o + k] < 34
            eq(9 if home else weight[o + k] ** 0.5, [o + k], [1], 0 if home else G[o + k])
        st = STIFF.get(r['c'], 60) ** 0.5
        for k in range(1, len(l) - 1):
            eq(st, [o + k - 1, o + k, o + k + 1], [1, -2, 1], 0)
        for e, j in ((0, 0), (1, len(l) - 1)):  # carry on straight over joints with the same kind of road
            if near[i][e] is None or len(l) < 3:
                continue
            for jj, l2 in enumerate(lines):
                if jj == i or len(l2) < 2 or R[jj]['c'] != r['c']:
                    continue
                for f, m in ((0, 1), (len(l2) - 1, len(l2) - 2)):
                    if math.dist(l2[f], l[j]) < 1 and jj > i:
                        eq(st, [o + (1 if e == 0 else len(l) - 2), o + j, first[jj] + m], [1, -2, 1], 0)
    limit = np.concatenate([np.full(len(l), 0.045 if r['c'] == 'trunk' else 0.085 if r['n'] else 0.13)
                            for l, r in zip(lines, R)])
    last = set((first[1:] - 1).tolist())
    for _ in range(5):  # solve, then hold back what is too steep and solve again
        A = coo_matrix((vals, (rows, cols)), shape=(len(rhs), n)).tocsr()
        y = spsolve((A.T @ A).tocsc(), A.T @ np.array(rhs))
        for k in range(n - 1):
            if k not in last and abs(y[k + 1] - y[k]) > limit[k] * 6:
                eq(6, [k, k + 1], [-1, 1], math.copysign(limit[k] * 6, y[k + 1] - y[k]))
    steep = [(abs(np.diff(y[first[i]:first[i + 1]])) / 6).max(initial=0) for i in range(len(R))]
    for i in [i for i in np.argsort(steep)[::-1] if R[i]['n']][:16]:
        print('steepest', R[i]['c'], R[i]['n'], round(steep[i], 3), lines[i][0].round())
    print('off the ground', np.percentile(abs(y - G), [50, 95, 99.5]).round(2))
    return lines, first, y, spans


def streams(g, road_lines):
    out = []
    for s in K['streams']:
        if s['c'] in ('river', 'fairway') or len(s['p']) < 4:
            out.append(None)
            continue
        l = fine(s['p'], (None, None))
        h = at(g, l[:, 0], l[:, 1])
        k = np.pad(h, 6, 'edge')
        h = np.convolve(k, np.ones(13) / 13, 'valid')
        out.append((l, h - (0.75 if s['c'] == 'ditch' else 0.95)))
    return out


# ---------- output ----------
def main():
    g, dsm = ground()
    yard = float(np.median(g[(np.hypot(XX - 5, ZZ - 12) < 22)]))
    g, dsm = g - yard, dsm - yard
    g, levels, cells, lake = shores(g, dsm)
    r = np.hypot(XX + 1, ZZ - 6)
    g = g * smooth(27, 75, r)
    print('yard', round(yard, 1), 'lake', round(lake, 2), 'range', g.min().round(1), g.max().round(1))
    lines, first, y, spans = roads(g, lake)
    st = streams(g, lines)
    FX, FZ = np.meshgrid(FX0 + FSTEP * np.arange(FN), FZ0 + FSTEP * np.arange(FN))
    far = surface(FX, FZ, 12) - yard

    q = np.round(g / UNIT).astype('int16')
    d = q.copy()
    d[:, 1:] = q[:, 1:] - q[:, :-1]
    d[1:, :] = d[1:, :] - np.c_[q[:-1, :1], q[:-1, 1:] - q[:-1, :-1]]
    parts = [d.astype('<i2').tobytes(), np.round(far * 10).astype('<i2').tobytes(), cells.tobytes()]

    def pack(ls):
        start, body = [], []
        for l, h in ls:
            c = np.round(l * 100).astype(int)
            start += [len(l), *c[0]]
            body.append(np.c_[np.diff(c, axis=0, prepend=c[:1]), np.round(h * 100)].astype('<i2'))
        return np.array(start, '<i4').tobytes() + np.vstack(body).tobytes(), len(ls)

    rb, rn = pack([(lines[i], y[first[i]:first[i + 1]]) for i in range(len(lines))])
    sb, sn = pack([s for s in st if s])
    parts += [rb, sb]
    head = dict(x0=X0, z0=Z0, step=STEP, nx=NX, nz=NZ, unit=UNIT, lake=round(lake, 3),
                levels=[round(v, 2) for v in levels[:-1]] + [round(lake, 2)],
                far=dict(x0=FX0, z0=FZ0, step=FSTEP, n=FN), cells=cells.shape[::-1],
                bridges=[[s['road'], round(s['s'], 1), s['half']] for s in spans], sizes=[len(p) for p in parts],
                roads=rn, streams=sn, drive=K['drive'])
    text = json.dumps(head, separators=(',', ':')).encode()
    text += b' ' * (-len(text) % 4)
    raw = len(text).to_bytes(4, 'little') + text + b''.join(p + b'\0' * (-len(p) % 4) for p in parts)
    out = gzip.compress(raw, 9, mtime=0)
    open(HERE + '/../data/maa.bin', 'wb').write(out)
    print('bytes', len(raw), len(out), [len(gzip.compress(p, 9)) for p in parts], spans)
    if len(sys.argv) > 2:
        np.savez(sys.argv[2], g=g, dsm=dsm, y=y, first=first, P=np.vstack(lines))


main()
