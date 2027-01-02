"""
How often weak and strong players lose a template by their answer to an attack inside it, and what the
wrong answer costs them, for ../relevance.md.

The attacks that need no answer, as the stones stay connected if the owner passes, are left out. An
answer is "inside" if it is in the template's empty cells. It is "wrong" if the stones can then be cut, by
the exact solver on the position around the template (verdicts.ts), and no other template connects them;
else it is "right". A template is "lost" by a wrong answer, inside or elsewhere. Where the solver gave up, a
share is a range: the lowest and highest it can be, whatever the missing verdicts are.

The cost of a wrong answer: in games played to the end, how much less often the stones end up
connected than after a right answer to an attack on the same cell. The cells are averaged with the
weight wrong x right / (wrong + right), from the number of answers of each kind: a cell counts more if
it has many of both, and not at all if it has none of one.

    uv run --with numpy python lost.py <export.json.gz> <attacks.jsonl> <verdicts.json> <out.json>

attacks.ts and verdicts.ts make the two inputs; templates without verdicts are skipped. "Per 100 games" counts one
player's games. The standard errors come from 1000 resamplings of the players, each with all their
games. A player's strength is fitted on all their PlayHex games, against bots included (Bradley-Terry); the
levels are the weakest and strongest third of the games of players with 10 games or more.
"""
import collections
import gzip
import json
import math
import sys

import numpy as np

RESAMPLINGS = 1000
# A share of fewer replies than this, in either group of players, is not compared.
ENOUGH = 50
# Nor is the cost, with fewer wrong or right answers than this on the cells that have both.
ENOUGH_ENDINGS = 20


def win_chance(gap):
    return 1 / (1 + math.exp(-max(-30, min(30, gap))))


def strengths(games):
    wins, played, against = collections.Counter(), collections.Counter(), collections.defaultdict(collections.Counter)
    for game in games:
        red, blue = game['playerRed'], game['playerBlue']
        if game['boardsize'] < 9 or game['handicap'] != 0 or red == blue:
            continue
        wins[red if game['winner'] == 'red' else blue] += 1
        for player, other in ((red, blue), (blue, red)):
            played[player] += 1
            against[player][other] += 1
    strength = dict.fromkeys(played, 0.)
    for _ in range(50):
        for player in strength:
            chances = [(count, win_chance(strength[player] - strength[other])) for other, count in against[player].items()]
            # A Newton step, pulled slightly towards 0 so that an unbeaten player stays finite.
            slope = wins[player] - sum(count * chance for count, chance in chances) - .3 * strength[player]
            curve = sum(count * chance * (1 - chance) for count, chance in chances) + .3
            strength[player] += max(-1, min(1, slope / curve))
    return {player: value for player, value in strength.items() if played[player] >= 10}


def main(source, attacks, verdicts, out):
    everything = json.load(gzip.open(source))
    strength = strengths(everything)
    games = [g for g in everything if g['playerRedType'] == g['playerBlueType'] == 'player' and 11 <= g['boardsize'] <= 14 and g['handicap'] == 0]
    del everything
    verdicts = json.load(open(verdicts))
    number = {game['id']: i for i, game in enumerate(games)}
    players = [{'red': game['playerRed'], 'blue': game['playerBlue']} for game in games]
    ranked = sorted(strength[p] for both in players for p in both.values() if p in strength)
    low, high = ranked[len(ranked) // 3], ranked[2 * len(ranked) // 3]

    def levels(player):
        value = strength.get(player)
        return ['all', *(['weak'] if value is not None and value < low else []), *(['strong'] if value is not None and value > high else [])]

    people = {player: i for i, player in enumerate(sorted({p for both in players for p in both.values()}))}
    sides = {level: np.zeros(len(people)) for level in ('all', 'weak', 'strong')}
    for both in players:
        for player in both.values():
            for level in levels(player):
                sides[level][people[player]] += 1
    print({level: (int(count.sum()), int((count > 0).sum())) for level, count in sides.items()}, '(player-games, players)')

    # For each template and level, by player. `safe`: right answers inside to an attack that may have needed none.
    columns = ['attacks', 'idle', 'lost', 'unknown', 'wrong', 'right', 'safe', 'unknownInside']
    counts = collections.defaultdict(lambda: collections.defaultdict(lambda: np.zeros(len(columns), int)))
    # And by attacked cell, in games played to the end: wrong answers, those with the stones connected at the end, and the same for right ones.
    endings = collections.defaultdict(lambda: collections.defaultdict(lambda: collections.defaultdict(lambda: np.zeros(4, int))))
    for line in open(attacks):
        row = json.loads(line)
        name = row['id']
        if row['reply'] is None or name not in verdicts:
            continue
        kept = verdicts[name][f'{row["board"]} {row["at"]}']
        # A pass has no verdict where the reply loses, as it would lose too.
        passed = verdicts[name].get(f'{row["board"]} -1')
        inside = row['reply'] >= 0 and not passed
        lost, unknown = kept is False and not row['relinked'], kept is None and not row['relinked']
        wrong, right = lost and inside, inside and not lost and not unknown
        game = number[row['game']]
        player = players[game][row['player']]
        for level in levels(player):
            counts[name, level][people[player]] += [1, passed is True, lost, unknown, wrong, right, right and passed is None, inside and unknown]
            if (wrong or right) and games[game]['outcome'] == 'path':
                endings[name, level][row['attacked']][people[player]] += [wrong, wrong and row['joined'], right, right and row['joined']]

    weights = np.random.default_rng(1).poisson(1, (RESAMPLINGS, len(people))).astype(np.float32)

    def cost(by_cell):
        """The cost of a wrong answer and its standard error, or None if there are too few cases."""
        gaps, cells = [], []
        for by_player in by_cell.values():
            at, rows = np.array(list(by_player)), np.array(list(by_player.values()))
            # The first line is the games as they are, the others the resamplings.
            wrong, wrong_joined, right, right_joined = np.vstack([rows.sum(0), weights[:, at] @ rows]).T
            if wrong[0] and right[0]:
                both = np.maximum(1, wrong + right)
                # Weight x (share connected after right - share after wrong), and the weight.
                gaps.append(((right_joined * wrong - wrong_joined * right) / both, wrong * right / both))
                cells.append((wrong[0], right[0]))
        if not cells or min(np.sum(cells, 0)) < ENOUGH_ENDINGS:
            return None
        gap, weight = np.sum(gaps, 0)
        costs = 100 * gap / np.maximum(1e-9, weight)
        return float(costs[0]), float(np.std(costs[1:]))

    result = {}
    for name in {name for name, _ in counts}:
        result[name], lowest, highest = {}, {}, {}
        for level, count in sides.items():
            by_player = counts[name, level]
            at, rows = np.array(list(by_player), int), np.array(list(by_player.values())).reshape(-1, len(columns))
            table = dict(zip(columns, np.vstack([rows.sum(0), weights[:, at] @ rows]).T))
            wrong, right, missing = table['wrong'], table['right'], table['unknownInside']
            lowest[level] = 100 * wrong / np.maximum(1, wrong + right + missing)
            highest[level] = 100 * (wrong + missing) / np.maximum(1, wrong + right + missing - table['safe'])
            result[name][level] = {key: int(values[0]) for key, values in table.items()} | {
                'lostPer100': [100 * float(lost) / count.sum() for lost in (table['lost'][0], table['lost'][0] + table['unknown'][0])],
                'wrongShare': [float(lowest[level][0]), float(highest[level][0])], 'cost': cost(endings[name, level])}
        enough = min(result[name][level]['wrong'] + result[name][level]['right'] for level in ('weak', 'strong')) >= ENOUGH
        # The smallest difference the missing verdicts allow.
        for key, a, b in (('weaker', 'weak', 'strong'), ('stronger', 'strong', 'weak')):
            gap = lowest[a] - highest[b]
            result[name][key] = [float(gap[0]), float(np.std(gap[1:]))] if enough else None
    json.dump(result, open(out, 'w'))
    report(result)


def report(result):
    def span(values):
        return ' to '.join(dict.fromkeys(f'{value:.1f}' for value in values))

    def points(change):
        return 'not measured' if change is None else f'{change[0]:.0f} ± {change[1]:.0f}'

    def clear(change):
        return change is not None and change[0] > 2 * change[1]

    groups = collections.defaultdict(list)
    for name, e in result.items():
        groups['too few answers' if e['weaker'] is None else 'strong players are wrong more often' if clear(e['stronger']) else
               'no clear difference' if not clear(e['weaker']) else
               'weak players are wrong more often, at a cost' if clear(e['weak']['cost']) else 'weak players are wrong more often, cost unclear'].append(name)
    for group, members in groups.items():
        print(f'\n{group}')
        for name in sorted(members, key=lambda name: -result[name]['all']['attacks']):
            print(f'  {name}: {points(result[name]["weaker"])} points more')
            for level in ('all', 'weak', 'strong'):
                e = result[name][level]
                print(f'    {level}: {e["idle"]} of {e["attacks"]} attacks need no answer; lost {span(e["lostPer100"])} per 100 games; inside, {e["wrong"]} wrong, {e["right"]} right, '
                      f'{e["unknownInside"]} not judged: {span(e["wrongShare"])}% wrong; cost {points(e["cost"])}')


if __name__ == '__main__':
    main(*sys.argv[1:])
