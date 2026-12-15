"""Independent check of SismoBit's published numbers, written from scratch with numpy only
(no line of the TypeScript code is reused).

From the published daily closes in public/data/inputs/ it recomputes, for every day:
token links (correlation >= 0.5), mean Forman-Ricci curvature and the network score; and,
for sample days, Vietoris-Rips persistent homology (H1) and its landscape L1 norm. It then
compares each with public/data/sismobit.json, and re-derives the Oct 31 -> Nov 14 comparison.

    python3 scripts/independent-check.py .
"""
import json, glob, math, sys, itertools
import numpy as np

ROOT = sys.argv[1]
D = json.load(open(f'{ROOT}/public/data/sismobit.json'))
W = 40

def series(sector_id):
    f = sorted(glob.glob(f'{ROOT}/public/data/inputs/{sector_id}/*.json'))[-1]
    I = json.load(open(f))
    sec = next(s for s in D['sectors'] if s['id'] == sector_id)
    order = [c['id'] for c in sec['coins']]
    coins = {c['id']: c['closes'] for c in I['coins']}
    dates = sorted(set.intersection(*[set(d for d, p in coins[i].items() if p and p > 0) for i in order]))
    P = np.array([[coins[i][d] for i in order] for d in dates])
    R = np.diff(np.log(P), axis=0)
    return sec, dates[1:], R

def links_of(Rw, thr=0.5):
    C = np.corrcoef(Rw.T)
    n = C.shape[0]
    return {(i, j) for i in range(n) for j in range(i + 1, n) if C[i, j] >= thr}, C

def forman_mean(n, E):
    if not E: return 0.0
    deg = [0] * n
    for i, j in E: deg[i] += 1; deg[j] += 1
    return float(np.mean([4 - deg[i] - deg[j] for i, j in E]))

def h1_l1(X):
    """Vietoris-Rips H1 by Z2 column reduction (edges + triangles), returns (L1, pairs)."""
    n = len(X)
    Dm = np.sqrt(((X[:, None, :] - X[None, :, :]) ** 2).sum(-1))
    edges = sorted(((Dm[i, j], i, j) for i in range(n) for j in range(i + 1, n)))
    eidx = {(i, j): k for k, (_, i, j) in enumerate(edges)}
    # H0: union-find marks which edges kill a component (negative) vs create a loop (positive)
    parent = list(range(n))
    def find(a):
        while parent[a] != a:
            parent[a] = parent[parent[a]]; a = parent[a]
        return a
    for _, i, j in edges:
        a, b = find(i), find(j)
        if a != b: parent[a] = b
    tris = []
    for i, j, k in itertools.combinations(range(n), 3):
        f = max(Dm[i, j], Dm[i, k], Dm[j, k])
        cols = sorted([eidx[(i, j)], eidx[(i, k)], eidx[(j, k)]])
        tris.append((f, cols))
    tris.sort(key=lambda t: (t[0], t[1][::-1]))
    pivots = {}
    pairs = []
    for f, cols in tris:
        col = set(cols)
        while col:
            low = max(col)
            if low in pivots:
                col ^= pivots[low]
            else:
                pivots[low] = col
                b = edges[low][0]
                if f > b: pairs.append((b, f))
                break
    return sum((d - b) ** 2 / 4 for b, d in pairs), pairs

out = {}
for sid, check_dates in [('memes', ['2026-10-31', '2026-11-09', '2026-11-14', '2026-12-13']), ('ecosystem', ['2026-10-16', '2026-10-29', '2026-12-13'])]:
    sec, dates, R = series(sid)
    days = {d['date']: d for d in sec['days']}
    # 1. Links and curvature, every published day
    lk_bad = cv_bad = 0; n_days = 0
    for k in range(W - 1, len(dates)):
        d = dates[k]
        if d not in days: continue
        E, _ = links_of(R[k - W + 1:k + 1])
        pub = {tuple(x) for x in days[d]['links']}
        n_days += 1
        if E != pub: lk_bad += 1
        if abs(forman_mean(R.shape[1], sorted(E)) - days[d]['curvature']) > 1e-3: cv_bad += 1
    print(f'{sid}: links recomputed for {n_days} days, mismatches {lk_bad}; curvature mismatches {cv_bad}')
    # 2. Shape (L1) on sample days, independent persistent homology
    for d in check_dates:
        k = dates.index(d)
        L1, pairs = h1_l1(R[k - W + 1:k + 1])
        pub = days[d]['l1']
        top = sorted(pairs, key=lambda p: p[1] - p[0], reverse=True)[:2]
        pub_top = [(round(l['birth'], 5), round(l['death'], 5)) for l in days[d]['loops']]
        print(f'  {d}: L1 independent {L1:.6g} vs published {pub:.6g} ({"OK" if abs(L1 - pub) <= 1e-6 * max(1, pub * 1e6) and abs(L1 - pub) / pub < 1e-3 else "DIFF"}); '
              f'{len(pairs)} loops; top-2 {[(round(float(b),5), round(float(e),5)) for b, e in top]} vs stored {pub_top}')
    # 3. Network score = percentile of coupling (-curvature) among all days up to and including that day
    curv = [(d['date'], d['curvature']) for d in sec['days'] if d['curvature'] is not None]
    bad = 0; checked = 0
    for idx in range(59, len(curv)):
        hist = [-c for _, c in curv[:idx + 1]]
        x = -curv[idx][1]
        pct = 100 * sum(1 for h in hist if h <= x) / len(hist)
        pub = days[curv[idx][0]]['netScore']
        if pub is None: continue
        checked += 1
        if abs(pct - pub) > 0.01: bad += 1
    print(f'  network score as percentile of coupling: {checked} days checked, mismatches {bad}')
    # 3b. Shape score = percentile of L1 the same way (from the rounded L1 values in the published file)
    hist = []; bad = 0; checked = 0
    for d in sec['days']:
        if d['l1'] is None: continue
        hist.append(d['l1'])
        if len(hist) >= 60 and d['score'] is not None:
            checked += 1
            pct = 100 * sum(1 for h in hist if h <= d['l1']) / len(hist)
            if abs(round(pct, 2) - d['score']) > 0.011:
                bad += 1
                print(f"    {d['date']}: {round(pct, 2)} vs published {d['score']} ({sum(1 for h in hist if h == d['l1'])} equal rounded L1 values)")
    print(f'  shape score as percentile of L1: {checked} days checked, mismatches {bad}')
    out[sid] = (sec, dates, R, days)

# 4. The comparison panel: Oct 31 -> Nov 14 on memes, links formed and broken
sec, dates, R, days = out['memes']
sym = [c['symbol'] for c in sec['coins']]
a, b = '2026-10-31', '2026-11-14'
A, Ca = links_of(R[dates.index(a) - W + 1:dates.index(a) + 1])
Bn, Cb = links_of(R[dates.index(b) - W + 1:dates.index(b) + 1])
formed = sorted(Bn - A); broken = sorted(A - Bn)
print(f'memes {a} -> {b}: links {len(A)} -> {len(Bn)}; formed {[(sym[i], sym[j], round(float(Ca[i,j]),2), round(float(Cb[i,j]),2)) for i,j in formed]}')
print(f'  broken {[(sym[i], sym[j], round(float(Ca[i,j]),2), round(float(Cb[i,j]),2)) for i,j in broken]}')
L1a, _ = h1_l1(R[dates.index(a) - W + 1:dates.index(a) + 1]); L1b, _ = h1_l1(R[dates.index(b) - W + 1:dates.index(b) + 1])
print(f'  total persistence change {100 * (L1b / L1a - 1):.0f}%')
