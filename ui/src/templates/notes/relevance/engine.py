"""Raw answers of KataHex's net, through the native engine's analysis mode: no search, one evaluation a position."""
import json
import os
import re
import subprocess

ENGINE = os.environ.get('KATAHEX', './katahex')
NET = os.environ.get('NET', './net.bin.gz')
CONFIG = os.environ.get('CONFIG', './analysis_example.cfg')
THREADS = int(os.environ.get('THREADS', '1'))


class Engine:
    def __init__(self):
        override = (f'numAnalysisThreads={THREADS},numSearchThreadsPerAnalysisThread=1,nnMaxBatchSize={max(8, THREADS)},'
                    'nnCacheSizePowerOfTwo=18,maxBoardSizeForNNBuffer=14,nnRandomize=false,logToStderr=false')
        # The CPU build uses every core unless told otherwise.
        if 'EIGEN_THREADS' in os.environ:
            override += f',numEigenThreadsPerModel={os.environ["EIGEN_THREADS"]}'
        self.process = subprocess.Popen([ENGINE, 'analysis', '-model', NET, '-config', CONFIG, '-override-config', override],
                                        stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True)

    def ask(self, positions, policy=False):
        """For each (size, red cells, blue cells, 'red' or 'blue' to move): the mover's win rate, and [(share, move)] if `policy`."""
        for i, (n, red, blue, mover) in enumerate(positions):
            self.process.stdin.write(json.dumps({
                'id': str(i), 'boardXSize': n, 'boardYSize': n, 'moves': [],
                'initialStones': [['B', c] for c in red] + [['W', c] for c in blue], 'initialPlayer': 'B' if mover == 'red' else 'W',
                'rules': 'tromp-taylor', 'komi': 0, 'maxVisits': 1, 'includePolicy': policy, 'analyzeTurns': [0]}) + '\n')
        self.process.stdin.flush()
        answers = [None] * len(positions)
        for _ in positions:
            reply = json.loads(self.process.stdout.readline())
            if 'error' in reply:
                raise RuntimeError(reply)
            i = int(reply['id'])
            n, _, _, mover = positions[i]
            win = reply['rootInfo']['winrate']  # Red's: the config reports for Black, who joins rows 1 and n.
            shares = [(share, f'{chr(97 + j % n)}{j // n + 1}') for j, share in enumerate(reply['policy'][:n * n]) if share >= 0] if policy else None
            answers[i] = (win if mover == 'red' else 1 - win, shares)
        return answers


def stones(moves):
    """Red's and Blue's cells after the moves. A swap turns Red's first stone into Blue's, mirrored."""
    red, blue = [], []
    for i, move in enumerate(moves):
        if move == 'swap-pieces':
            column, row = ord(red[0][0]) - 96, int(red[0][1:])
            red, blue = [], [f'{chr(96 + row)}{column}']
        elif re.fullmatch(r'[a-z]\d+', move):
            (blue if i % 2 else red).append(move)
    return red, blue


def after(position, move):
    """The position once its mover has played."""
    n, red, blue, mover = position
    return (n, red + [move], blue, 'blue') if mover == 'red' else (n, red, blue + [move], 'red')
