"""
How often weak and strong human players answer an attack inside a template with a move that loses it.

    python3 misdefence.py <export.json.gz> <attacks.jsonl> <keep.json>      (see attacks.ts, keep.ts)

A player's strength is fitted on all their PlayHex games, against bots included (Bradley-Terry: each
win is as likely as the difference of strengths says). Players with under 10 games are left out, and
so are the false twins' attacks where a true template covers most of the same cells.
"""
import collections
import gzip
import itertools
import json
import math
import sys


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


def main(source, attacks, keep):
    games = json.load(gzip.open(source))
    strength = strengths(games)
    players = {game['id']: {'red': game['playerRed'], 'blue': game['playerBlue']} for game in games}
    keep = json.load(open(keep))
    answers = collections.defaultdict(list)
    for game, lines in itertools.groupby(map(json.loads, open(attacks)), key=lambda row: row['game']):
        rows = [row for row in lines if not row['own']]
        true = collections.defaultdict(list)
        for row in rows:
            if not row['id'].startswith(('fake:', 'ladder-creation')):
                true[row['k']].append(set(row['carrier']))
        for row in rows:
            cells = set(row['carrier'])
            kept = (keep.get(row['id'].removeprefix('fake:')) or {}).get(str(row['attacked']))
            player = players[game][row['player']]
            if not kept or -1 in kept or row['reply'] is None or player not in strength:
                continue
            if row['id'].startswith('fake:') and any(2 * len(cells & other) > len(cells) for other in true[row['k']]):
                continue
            answers[row['id']].append((strength[player], row['reply'] >= 0 and row['reply'] not in kept))
    ranked = sorted(value for rows in answers.values() for value, _ in rows)
    low, high = ranked[len(ranked) // 3], ranked[2 * len(ranked) // 3]
    for template, rows in sorted(answers.items(), key=lambda item: -len(item[1])):
        weak, strong = ([wrong for value, wrong in rows if value < low], [wrong for value, wrong in rows if value > high])
        if min(len(weak), len(strong)) >= 50:
            print(f'{template}: weak players {100 * sum(weak) / len(weak):.0f}% of {len(weak)}, strong {100 * sum(strong) / len(strong):.0f}% of {len(strong)}')


if __name__ == '__main__':
    main(*sys.argv[1:])
