"""
Templates lost per 100 games, by level of player: attacks after which the owner's reply, inside the
template or elsewhere, no longer connects its stones, by the exact solver on the real position
around the template (verdicts.ts), and no other template connects them. "Wrong" are those lost by a
reply inside the template: the owner was defending it, or at least near it. "Right" are the replies
inside that keep the connection. Attacks that need no answer, as the stones stay connected if the
owner passes, are left out. Shares are of the replies the solver could judge.

At the end it sorts the templates whose weak owners answer wrongly inside more often than strong ones,
by the cost of a wrong answer: in games played to the end, how much less often the stones end up
connected than after a right answer to an attack on the same cell. The cells are averaged with the
weight wrong x right / (wrong + right), from the number of answers of each kind: a cell counts more if
it has many of both, and not at all if it has none of one.

    uv run --with numpy python lost.py <export.json.gz> <attacks.jsonl> <verdicts.json> <out.json>

attacks.ts and verdicts.ts make the two inputs. "Per 100 games" counts one player's games. The
intervals are 95%, from 1000 resamplings of the games. A player's strength is fitted on all their
PlayHex games, against bots included (Bradley-Terry); the levels are the weakest and strongest third
of the games of players with 10 games or more.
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
# A template with a larger share of replies inside not judged is at best possible: those left out may differ.
UNJUDGED = .05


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

    sides = {level: np.zeros(len(games)) for level in ('all', 'weak', 'strong')}
    people = collections.defaultdict(set)
    for i, both in enumerate(players):
        for player in both.values():
            for level in levels(player):
                sides[level][i] += 1
                people[level].add(player)
    print({level: (int(count.sum()), len(people[level])) for level, count in sides.items()}, '(player-games, players)')

    # For each template and level, by game.
    columns = ['attacks', 'needed', 'judged', 'lost', 'inside', 'wrong', 'unknown', 'unknownInside', 'lostAndEnded', 'lostAndJoined']
    counts = collections.defaultdict(lambda: collections.defaultdict(lambda: np.zeros(len(columns), int)))
    # And by attacked cell, in games played to the end: wrong answers, those with the stones connected at the end, and the same for right ones.
    endings = collections.defaultdict(lambda: collections.defaultdict(lambda: collections.defaultdict(lambda: np.zeros(4, int))))
    for line in open(attacks):
        row = json.loads(line)
        if row['reply'] is None:
            continue
        known, name = verdicts[row['id']], row['id']
        kept = known[f'{row["board"]} {row["at"]}']
        # A pass has no verdict where the reply loses, as it would lose too.
        needed = not known.get(f'{row["board"]} -1')
        judged, inside = needed and kept is not None, needed and row['reply'] >= 0
        lost = kept is False and not row['relinked']
        wrong, right = lost and inside, kept is True and inside
        game = number[row['game']]
        ended = games[game]['outcome'] == 'path'
        for level in levels(players[game][row['player']]):
            counts[name, level][game] += [1, needed, judged, lost, judged and inside, wrong, needed and not judged, inside and not judged,
                                          lost and ended, lost and ended and row['joined']]
            if (wrong or right) and ended:
                endings[name, level][row['attacked']][game] += [wrong, wrong and row['joined'], right, right and row['joined']]

    weights = np.random.default_rng(1).poisson(1, (RESAMPLINGS, len(games))).astype(np.float32)
    totals = {level: weights @ count for level, count in sides.items()}

    def share(table, resampled, part, whole):
        """A percentage, its value in each resampling, and the number of cases."""
        i, j = columns.index(part), columns.index(whole)
        return 100 * table[i] / max(1, table[j]), 100 * resampled[:, i] / np.maximum(1, resampled[:, j]), int(table[j])

    def interval(value, samples):
        return [float(value), *(float(end) for end in np.percentile(samples, [2.5, 97.5]))]

    def difference(a, b, enough):
        """a - b and its standard error, or None if either has too few cases."""
        return (a[0] - b[0], float(np.std(a[1] - b[1]))) if min(a[2], b[2]) >= enough else None

    def cost(by_cell):
        """The cost of a wrong answer and its standard error, or None if there are too few cases."""
        gaps, cells = [], []
        for by_game in by_cell.values():
            at, rows = np.array(list(by_game)), np.array(list(by_game.values()))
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
        levels_of, shares = {}, {}
        for level in sides:
            by_game = counts.get((name, level))
            if not by_game:
                continue
            at, rows = np.array(list(by_game)), np.array(list(by_game.values()))
            table, resampled = rows.sum(0), weights[:, at] @ rows
            shares[level] = {key: share(table, resampled, *parts) for key, parts in {
                'lostShare': ('lost', 'judged'), 'wrongShare': ('wrong', 'inside')}.items()}
            levels_of[level] = dict(zip(columns, map(int, table))) | {
                f'{key}Per100': interval(100 * table[columns.index(key)] / sides[level].sum(), 100 * resampled[:, columns.index(key)] / totals[level])
                for key in ('lost', 'wrong')} | {key: interval(*value[:2]) for key, value in shares[level].items()} | {
                'cost': cost(endings[name, level])}
        fall = {key: difference(shares['weak'][key], shares['strong'][key], ENOUGH) if 'weak' in shares and 'strong' in shares else None for key in ('lostShare', 'wrongShare')}
        result[name] = levels_of | {'fall': fall}
    json.dump(result, open(out, 'w'))
    report(result)


def report(result):
    def show(value, low, high):
        return f'{value:.2f} ({low:.2f} to {high:.2f})'

    def points(change):
        return 'not measured' if change is None else f'{change[0]:.0f} ± {change[1]:.0f} points'

    def clear(change):
        """1 or -1 if the change is over two standard errors, else 0."""
        return 0 if change is None or abs(change[0]) <= 2 * change[1] else 1 if change[0] > 0 else -1

    names = sorted(result, key=lambda n: -result[n]['all']['lostPer100'][0])
    for name in names:
        print(name)
        for level in ('all', 'weak', 'strong'):
            e = result[name].get(level)
            if e:
                print(f'  {level}: {e["needed"]} of {e["attacks"]} attacks need an answer; lost {show(*e["lostPer100"])} per 100 games, {e["lostShare"][0]:.0f}% of {e["judged"]} replies, '
                      f'{e["lostAndJoined"]} of {e["lostAndEnded"]} connected at the end; wrong {show(*e["wrongPer100"])}, {e["wrongShare"][0]:.1f}% of {e["inside"]} replies inside; '
                      f'{e["unknown"]} not judged, {e["unknownInside"]} inside; cost of a wrong answer {points(e["cost"])}')
    for key in ('lostShare', 'wrongShare'):
        changes = [result[n]['fall'][key] for n in names if result[n]['fall'][key]]
        print(f'{key}: {len(changes)} compared, lower for strong players in {sum(clear(c) > 0 for c in changes)}, higher in {sum(clear(c) < 0 for c in changes)}')
    groups = collections.defaultdict(list)
    for name in names:
        change = clear(result[name]['fall']['wrongShare'])
        cost = result[name].get('weak', {}).get('cost')
        known = result[name]['all']['unknownInside'] <= UNJUDGED * (result[name]['all']['unknownInside'] + result[name]['all']['inside'])
        if change:
            groups['strong players are wrong more often' if change < 0 else 'supported' if clear(cost) > 0 and known else
                   'possible' if cost is None or cost[0] > 0 else 'no sign of a cost'].append(name)
    for group, members in groups.items():
        print(f'\n{group}')
        for name in members:
            weak, strong = result[name]['weak'], result[name]['strong']
            print(f'  {name}: wrong {weak["wrongShare"][0]:.1f}% of {weak["inside"]} weak, {strong["wrongShare"][0]:.1f}% of {strong["inside"]} strong, '
                  f'not judged {weak["unknownInside"]}, {strong["unknownInside"]}; cost: weak {points(weak["cost"])}, strong {points(strong["cost"])}')


if __name__ == '__main__':
    main(*sys.argv[1:])
