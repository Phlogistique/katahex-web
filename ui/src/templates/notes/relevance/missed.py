"""
What KataHex would have played in human games, against what was played.

    python3 missed.py positions <export.json.gz> <out.jsonl> <games> <part> <parts>
    node build/attacks.cjs <out.jsonl> <made.jsonl>      (from ui/, see attacks.ts)
    node build/attacks.cjs <export.json.gz> <attacks.jsonl>
    python3 missed.py report <attacks.jsonl> <made.jsonl>...

`positions` takes `games` games spread over the export and does every `parts`-th of them, from `part`.
It writes one line for each position where the net's favourite move is not the one played and the game
is open: both moves, and the win rate after each. attacks.ts then finds the templates each move makes,
and the moves a player spent inside their own template while nobody attacked it. `report` prints the
wins lost both ways, for each template and for its false twin.
"""
import collections
import gzip
import json
import math
import sys

from engine import Engine, after, stones

OPEN = .001


def human(win):
    """The win rate a human has where the net says `win`, fitted on 569 positions of human games."""
    win = max(1e-5, min(1 - 1e-5, win))
    return 1 / (1 + math.exp(-(.24 * math.log(win / (1 - win)) + .4)))


def positions(source, out, count, part, parts):
    games = [g for g in json.load(gzip.open(source)) if g['playerRedType'] == g['playerBlueType'] == 'player'
             and g['handicap'] == 0 and 11 <= g['boardsize'] <= 14 and len(g['moves'].split()) > 6]
    games = games[::max(1, len(games) // count)][:count][part::parts]
    engine = Engine()
    asked = kept = 0
    with open(out, 'w') as file:
        for game in games:
            moves = game['moves'].split()
            turns = [k for k in range(2, len(moves)) if moves[k][1:].isdigit()]
            boards = [(game['boardsize'], *stones(moves[:k]), 'blue' if k % 2 else 'red') for k in turns]
            views = engine.ask(boards, policy=True)
            different = [(k, board, max(shares)[1]) for k, board, (win, shares) in zip(turns, boards, views)
                         if OPEN < win < 1 - OPEN and max(shares)[1] != moves[k]]
            wins = engine.ask([after(board, move) for k, board, best in different for move in (best, moves[k])])
            asked += len(boards) + len(wins)
            kept += len(different)
            for (k, board, best), (best_win, _), (played_win, _) in zip(different, wins[::2], wins[1::2]):
                mover = board[3]
                file.write(json.dumps({
                    'game': game['id'], 'n': board[0], 'k': k, 'player': game[f'player{mover.capitalize()}'], 'favourite': best, 'best': 1 - best_win, 'played': 1 - played_win,
                    'lines': {'best': moves[:k] + [best], 'played': moves[:k + 1]}}) + '\n')
            file.flush()
    print(f'{len(games)} games, {asked} evaluations, {kept} positions')


def report(attacks, paths):
    spent = collections.defaultdict(list)
    for line in open(attacks):
        move = json.loads(line)
        if move['own']:
            spent[move['game'], move['k'] - 1].append((move['id'], set(move['carrier'])))
    only_best, only_played = collections.defaultdict(set), collections.defaultdict(set)
    missed, wasted = collections.Counter(), collections.Counter()
    games = set()
    for path in paths:
        for line in open(path):
            row = json.loads(line)
            games.add(row['game'])
            best, played = set(row['made']['best']), set(row['made']['played'])
            loss = max(0, human(row['best']) - human(row['played']))
            for template in best - played:
                only_best[template].add(row['game'])
                missed[template] += loss
            for template in played - best:
                only_played[template].add(row['game'])
            here = spent[row['game'], row['k']]
            # A move KataHex would also have played inside the template was not wasted.
            for template in {t for t, cells in here if row['favourite'] not in cells}:
                wasted[template] += loss
    for template in sorted(missed | wasted, key=lambda t: -(missed + wasted)[t]):
        print(f'{template}: wins lost per 100 games by not making it {100 * missed[template] / len(games):.2f}, '
              f'by a wasted move inside it {100 * wasted[template] / len(games):.2f}; '
              f'made by KataHex alone in {len(only_best[template])} games, by the human alone in {len(only_played[template])}')


if __name__ == '__main__':
    if sys.argv[1] == 'positions':
        positions(*sys.argv[2:4], *map(int, sys.argv[4:]))
    else:
        report(sys.argv[2], sys.argv[3:])
