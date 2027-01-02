"""
How many real wins go through each template, for ../wins.md, from ui/:
  uv run python src/templates/notes/relevance/wins.py <wins.jsonl of wins.ts> [category...]

Columns, in percent of human games: possible, threats, unsure and indispensable as in wins.ts, and
"recognized", from the one proof of data/static-wins-humans-games.jsonl, for the same wins.
"""
import json
import sys
from collections import Counter
from math import sqrt

DATA = 'src/templates/data'
lines = [json.loads(line) for line in open(sys.argv[1])]
catalogue = json.load(open(f'{DATA}/catalogue.json'))
humans = json.load(open(f'{DATA}/static-wins-humans.json'))
proofs = {game['id']: game for game in map(json.loads, filter(str.strip, open(f'{DATA}/static-wins-humans-games.jsonl')))}
won = humans['won'] / humans['games']

chains = [line for line in lines if line['later'] is not None]
checked = [line for line in chains if line['indispensable'] is not None]
print(f"{len(lines)} wins; chain {sum(line['later'] == 0 for line in chains)} at once, {sum(line['later'] != 0 for line in chains)} later,"
      f" {len(lines) - len(chains)} never; {len(checked)} checked for indispensable; {100 * won:.0f}% of games are won so")


def count(key, of):
    return Counter(name for line in of for name in set(line[key]))


possible, threats, unsure, indispensable = count('possible', chains), count('threats', chains), count('unsure', chains), count('indispensable', checked)
recognized = count('recognized', [proofs[line['id']] for line in lines])
rows = []
for entry in catalogue:
    name = entry['id']
    if sys.argv[2:] and entry['category'] not in sys.argv[2:]:
        continue
    share = possible[name] / len(lines)
    rows.append((100 * won * share, 100 * won * sqrt(share * (1 - share) / len(lines)), 100 * won * threats[name] / len(lines), 100 * won * unsure[name] / len(lines),
                 100 * won * indispensable[name] / len(checked), 100 * won * recognized[name] / len(lines), name, entry['name']))
rank = {row[6]: k + 1 for k, row in enumerate(sorted(rows, key=lambda row: -row[5]))}
for k, (p, error, t, u, i, r, name, title) in enumerate(sorted(rows, reverse=True)):
    print(f"{k + 1:3} {p:6.2f} ± {error:.2f}  threats {t:5.2f}  unsure {u:5.2f}  indispensable {i:5.2f}  recognized {r:5.2f} (rank {rank[name]})  {'CHANGES ' if (p >= 0.5) != (r >= 0.5) else ''}{name}: {title}")
