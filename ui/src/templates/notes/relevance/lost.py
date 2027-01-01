"""
Templates lost per 100 games, by level of player: attacks after which the owner's reply, inside the
template or elsewhere, loses it by the exact solver and no other template connects the same stones.
"Wrong" are those lost by a reply inside the template: the owner was defending it, or at least near it.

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

    # For each template and level, by game: replies, templates lost, replies inside, templates lost by those, replies not judged.
    counts = collections.defaultdict(lambda: collections.defaultdict(lambda: np.zeros(5, int)))
    joined = collections.defaultdict(lambda: np.zeros(2, int))
    for line in open(attacks):
        row = json.loads(line)
        if row['reply'] is None:
            continue
        known, name = verdicts[row['id']], row['id']
        if row['broken'] is not None:
            # A control only if Blue's stone does break the template.
            if known[f'{row["broken"]} -1'] is not False:
                continue
            name = f'broken:{name}'
        kept = known[f'{row["attacked"]} {row["reply"]}']
        lost = kept is False and not row['relinked']
        game = number[row['game']]
        inside = row['reply'] >= 0
        for level in levels(players[game][row['player']]):
            counts[name, level][game] += [1, lost, inside, lost and inside, kept is None]
        if lost and games[game]['outcome'] == 'path':
            joined[name] += [1, row['joined']]

    weights = np.random.default_rng(1).poisson(1, (RESAMPLINGS, len(games))).astype(np.float32)
    totals = {level: weights @ count for level, count in sides.items()}

    def estimate(name, level):
        by_game = counts.get((name, level))
        if not by_game:
            return None
        at, table = np.array(list(by_game)), np.array(list(by_game.values()))
        replies, lost, inside, wrong, unknown = (int(total) for total in table.sum(0))
        resampled = weights[:, at] @ table[:, :4]

        def interval(value, samples):
            return [value, *(float(end) for end in np.percentile(samples, [2.5, 97.5]))]

        return {
            'replies': replies, 'inside': inside, 'unknown': unknown,
            'lost': interval(100 * lost / sides[level].sum(), 100 * resampled[:, 1] / totals[level]),
            'lostShare': interval(100 * lost / replies, 100 * resampled[:, 1] / np.maximum(1, resampled[:, 0])),
            'wrong': interval(100 * wrong / sides[level].sum(), 100 * resampled[:, 3] / totals[level]),
            'wrongShare': interval(100 * wrong / max(1, inside), 100 * resampled[:, 3] / np.maximum(1, resampled[:, 2])),
        }

    names = {name for name, _ in counts}
    result = {name: {level: estimate(name, level) for level in sides} | {'joined': joined[name].tolist()} for name in names}
    json.dump(result, open(out, 'w'))

    def show(value, low, high):
        return f'{value:.2f} ({low:.2f} to {high:.2f})'

    for name in sorted((n for n in names if not n.startswith('broken:')), key=lambda n: -result[n]['all']['lost'][0]):
        print(name)
        for label, level in ((name, 'all'), (name, 'weak'), (name, 'strong'), (f'broken:{name}', 'all')):
            e = result.get(label, {}).get(level)
            if e:
                print(f'  {"control" if label != name else level}: lost {show(*e["lost"])} per 100 games, {e["lostShare"][0]:.0f}% of {e["replies"]} replies; '
                      f'wrong {show(*e["wrong"])}, {e["wrongShare"][0]:.0f}% of {e["inside"]} replies inside; {e["unknown"]} not judged')


if __name__ == '__main__':
    main(*sys.argv[1:])
