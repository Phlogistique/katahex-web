"""Write learnability-cards.txt from the output of scripts/learnability.ts, and print the numbers of learnability.md.
Run from ui/src/templates: uv run notes/quality-campaign/learnability.py <learnability.jsonl>"""
import collections, json, os, sys

rows = sorted(map(json.loads, open(sys.argv[1])), key=lambda r: (r['order'], r['arrival']))


def proof_page(id):
    """The worst line's number of fights on the card's proof page, and the answers drawn there."""
    path = f'data/explained/{id}.json'
    if not os.path.exists(path):
        return None, None
    page = json.load(open(path))
    nodes = page['nodes']
    memo = {}

    def depth(k):
        if k not in memo:
            memo[k] = 0
            n = nodes[k]
            if 'as' in n: memo[k] = depth(n['as'])
            elif n.get('split'): memo[k] = max(depth(q) for q in n['split']['parts'])
            elif n['groups']: memo[k] = 1 + max(depth(g['next']) for g in n['groups'])
        return memo[k]
    fights = [n for n in nodes.values() if n['groups'] and 'as' not in n]
    return depth(page['root']), sum(len({g['line'][0] for g in n['groups']}) for n in fights)


cards = {}
for r in rows:
    c = cards.setdefault(r['id'], {'id': r['id'], 'cat': r['category'], 'kind': r['kind'], 'arrivals': 0, 'intr': 0, 'cpuMs': 0})
    c['arrivals'] += 1
    c['intr'] += r['intrusions']
    c['cpuMs'] += r['cpuMs']
    for m in ('and', 'or'):
        x = r[m]
        y = c.setdefault(m, {'H': 0, 'C': 0, 'Cknown': True, 'M': 0, 'D': 0, 'Dknown': True, 'free': 0, 'easy': 0,
                             'links': collections.Counter(), 'unique': 0, 'hardOwn': 0, 'intrOwn': 0})
        y['H'] += x['hard']; y['free'] += x['free']; y['easy'] += x['easy']
        y['links'].update(min(l, 3) for l in x['easyLinks'])
        y['unique'] += sum(1 for n in x['easyCount'] if n == 1)
        y['hardOwn'] += sum(x.get('hardOwn') or []); y['intrOwn'] += x.get('intrOwn') or 0
        if 'cover' in x: y['C'] += x['cover']
        else: y['Cknown'] = False; y['C'] += x['hard']
        if 'rules' in x and not x.get('timeout') and not x.get('truncated'):
            y['M'] += x['rules']; y['D'] = max(y['D'], x['depth'])
        else:
            y['Dknown'] = False
            y['M'] += x.get('rulesAtLeast', x.get('cover', 1)); y['D'] = max(y['D'], x.get('depthAtLeast', 1 if x['hard'] else 0))


def tier(y):
    if y['H'] == 0: return '0'
    if y['Dknown']:
        if y['D'] <= 2 and y['M'] <= 4: return '1'
        if y['D'] <= 3 and y['M'] <= 12: return '2'
        return '3'
    # The depth was not settled within the work budget.
    if y['D'] >= 4 or y['M'] > 12 or y['C'] > 4: return '3'
    return '3?'


def columns(y):
    return f"H={y['H']:2} C={y['C']:2}{'' if y['Cknown'] else '?'} D={y['D']}{'' if y['Dknown'] else '+'} M={y['M']:2} T{y['tier']:3}"


with open('notes/quality-campaign/learnability-cards.txt', 'w') as f:
    for c in cards.values():
        for m in ('and', 'or'): c[m]['tier'] = tier(c[m])
        depth, answers = proof_page(c['id'])
        f.write(f"{c['cat'][:10]} {c['id']:42} n={c['intr']:3} | or {columns(c['or'])}| and {columns(c['and'])}| proof page depth={depth} answers={answers}\n")

C = list(cards.values())
TIERS = ['0', '1', '2', '3', '3?']
tiers = lambda cs, m: ' / '.join(str(sum(c[m]['tier'] == t for c in cs)) for t in TIERS)
print(f"{len(C)} cards ({dict(collections.Counter(c['kind'] for c in C))}), {len(rows)} positions, {sum(c['intr'] for c in C)} first intrusions,",
      f"CPU {sum(c['cpuMs'] for c in C) / 3.6e6:.2f} h")
for m in ('or', 'and'):
    y = lambda k: sum(c[m][k] for c in C)
    links = sum((c[m]['links'] for c in C), collections.Counter())
    print(f"\n{m}: H={y('H')}, cards with H=0: {sum(c[m]['H'] == 0 for c in C)}, free={y('free')}, easy={y('easy')} (links {dict(sorted(links.items()))}, unique answer {y('unique')})")
    known = [c for c in C if c[m]['Cknown'] and c[m]['H']]
    print(f"  answer groups on {len(known)} cards: {sum(c[m]['H'] for c in known)} hard -> {sum(c[m]['C'] for c in known)}")
    print(f"  tiers (0 / 1 / 2 / 3 / 3?): {tiers(C, m)}")
    for cat in dict.fromkeys(c['cat'] for c in C):
        print(f"    {cat} ({sum(c['cat'] == cat for c in C)}): {tiers([c for c in C if c['cat'] == cat], m)}")
escapes = [c for c in C if c['kind'] == 'escape']
print(f"\nescapes: {sum(c['intr'] for c in escapes)} first intrusions, {sum(c['or']['intrOwn'] for c in escapes)} on own cells;",
      f"or hard {sum(c['or']['H'] for c in escapes)}, on own cells {sum(c['or']['hardOwn'] for c in escapes)}")
for row in ('2nd', '3rd', '4th', '5th'):
    cs = [c for c in escapes if f'-{row}-row-' in c['id']]
    print(f"  {row} row ({len(cs)}): intrusions {sum(c['intr'] for c in cs)}, own {sum(c['or']['intrOwn'] for c in cs)}, or hard {sum(c['or']['H'] for c in cs)}")
