"""Print the teaching order, or sort data/catalogue.json in it with --write. Run from ui/src/templates (README.md, "Card order")."""
import collections, json, re, sys

catalogue = json.load(open('data/catalogue.json'))
occurrence = json.load(open('data/occurrence.json'))
see_also = json.load(open('data/see-also.json'))
kills = json.load(open('data/kills.json'))
# By card, for each intrusion of its defence the naive player can answer: the sets of cards, any
# one of which lets it answer (scripts/alternatives.ts).
alternatives = json.load(open('notes/quality-campaign/alternatives.json'))

# The cards the owner asked to come first, then the 2nd row ladder escapes.
CORE = ['bridge', 'edge-ii', 'fork', 'ziggurat', 'iv-1a', 'iv-2a', 'iv-2b', 'iv-2d']
EARLY = re.compile(r'ladder-escape-2nd-row-\d+$')
# Selinger's ladder L_k comes before the escapes of its row.
ESCAPE = re.compile(r'ladder-escape-(\d)')

# From the answer hierarchy of the learnability measure: 1 + the levels of the hard answers summed,
# or None for a card nobody can learn (learnability.py).
effort = {}
for line in open('notes/quality-campaign/learnability-cards.txt'):
    m = re.search(r' (\S+) +n= .* effort=(\w+)$', line)
    effort[m[1]] = None if m[2] == 'None' else int(m[2])

used = collections.Counter(x for uses in see_also.values() for x in uses)

def attacked(id):
    counts = occurrence['patterns'].get(id)
    return 100 * counts['attacked'] / occurrence['games'] if counts else 0

def value(e):
    """Percent of games where the opponent attacks it, plus one per other proof that uses it."""
    return attacked(e['id']) + used[e['id']]

def cost(e):
    """The card's effort, 1 for a card drilled by cells, carrier or another card, or None for a card nobody can learn or that was not measured."""
    if e['id'] in kills or e.get('exercise') in ('cells', 'carrier') or 'drilledBy' in e:
        return 1
    return effort.get(e['id'])

by_id = {e['id']: e for e in catalogue}
learnable = sorted((e for e in catalogue if cost(e)), key=lambda e: -value(e) / cost(e))
rest = sorted((e for e in catalogue if not cost(e)), key=lambda e: -value(e))
early = [e for e in learnable if EARLY.match(e['id'])]

result, placed, done = [], set(), set()
def place(e):
    if e['id'] in placed: return
    placed.add(e['id'])
    escape = ESCAPE.match(e['id'])
    for p in e['prerequisites'] + ([f'ladder-row-{escape[1]}'] if escape else []):
        if p in by_id: place(by_id[p])
    # For each intrusion still hard, the set of learnable cards that costs least to learn first.
    def need(entries):
        for sets in entries:
            if isinstance(sets, dict):
                need(sets['after'])
                continue
            if not sets or any(done.issuperset(s) for s in sets): continue
            usable = [s for s in sets if all(a in done or a not in placed and cost(by_id[a]) for a in s)]
            if usable:
                for a in min(usable, key=lambda s: sum(cost(by_id[a]) for a in s if a not in done)): place(by_id[a])
            elif cost(e):
                print(e['id'], 'stays hard unless the player learns one of', sets, file=sys.stderr)
    need(alternatives.get(e['id'], []))
    result.append(e)
    done.add(e['id'])
for e in [by_id[i] for i in CORE] + early + learnable + rest:
    place(e)
assert len(result) == len(catalogue)

if '--write' in sys.argv:
    # Move the entries' text as it is: the file keeps short arrays on one line.
    blocks = re.findall(r'^ \{\n.*?^ \}', open('data/catalogue.json').read(), re.M | re.S)
    text = {json.loads(b)['id']: b for b in blocks}
    open('data/catalogue.json', 'w').write('[\n' + ',\n'.join(text[e['id']] for e in result) + '\n]\n')
for i, e in enumerate(result):
    print(i, e['id'], 'attacked=%.2f%%' % attacked(e['id']), 'used=%d' % used[e['id']], 'effort=%s' % cost(e))
