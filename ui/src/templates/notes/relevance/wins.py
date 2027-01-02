"""
How many real wins go through each template, for ../wins.md, from ui/:
  uv run python src/templates/notes/relevance/wins.py <wins.jsonl of wins.ts> [category...]

Columns, in percent of human games, see wins.ts: used where no simpler link does the job, used
(possible), used or in a threat, and "recognized" from the one proof of
data/static-wins-humans-games.jsonl, for the same wins. Then, in games: indispensable, and unsure.
"""
import json
import sys
from collections import Counter

DATA = 'src/templates/data'
lines = [json.loads(line) for line in open(sys.argv[1])]
catalogue = json.load(open(f'{DATA}/catalogue.json'))
proofs = {game['id']: game for game in map(json.loads, filter(str.strip, open(f'{DATA}/static-wins-humans-games.jsonl')))}
won = sum('before' in game for game in proofs.values()) / len(proofs)

chains = [line for line in lines if line['later'] is not None]
checked = [line for line in chains if line['indispensable'] is not None]
print(f"{len(lines)} wins; chain {sum(line['later'] == 0 for line in chains)} at once, {sum(line['later'] != 0 for line in chains)} later,"
      f" {len(lines) - len(chains)} never; {len(checked)} checked for indispensable; {100 * won:.1f}% of games are won so")


def count(names):
    return Counter(name for some in names for name in set(some))


needed = count([name for name, other in line['simpler'].items() if other is None] for line in chains)
used = count(line['possible'] for line in chains)
either = count(line['possible'] + line['threats'] for line in chains)
recognized = count(proofs[line['id']]['recognized'] for line in lines)
indispensable = count(line['indispensable'] for line in checked)
unsure = count(line['unsure'] for line in chains)
entries = [entry for entry in catalogue if not sys.argv[2:] or entry['category'] in sys.argv[2:]]
for entry in sorted(entries, key=lambda entry: (-needed[entry['id']], -used[entry['id']])):
    name = entry['id']
    shares = '  '.join(f'{title} {100 * won * counts[name] / len(lines):5.2f}' for title, counts in
                       [('no simpler', needed), ('used', used), ('or threat', either), ('recognized', recognized)])
    simpler = Counter(line['simpler'][name] for line in chains if line['simpler'].get(name)).most_common(2)
    print(f"{shares}  indispensable {indispensable[name]:2}  unsure {unsure[name]:2}  {name}: {entry['name']} {simpler or ''}")
