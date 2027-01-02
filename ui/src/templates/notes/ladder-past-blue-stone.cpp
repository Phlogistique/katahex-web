// Checks the proof of ladder-past-blue-stone.md by plain search: no templates, no bridges, and none of the trainer's code.
//   g++ -O2 -std=c++20 -o /tmp/past ladder-past-blue-stone.cpp && /tmp/past
//
// Cells are (column c, row r), row 1 on Red's edge, and (c, r) touches (c, r-1) and (c+1, r-1). On the note's diagram a
// column here is a slanted line, such as d2, e3 and f4.
// Red's front stone is in column 0, and the lone red stone X is in column n, on row 3.
#include <algorithm>
#include <cstdint>
#include <cstdio>
#include <string>
#include <tuple>
#include <unordered_map>
#include <vector>
using namespace std;
typedef uint64_t Cells;

const int WIDTH = 15;
/** An empty cell that touches nothing: every cell beyond the drawn ones. */
const Cells FAR = 1ull << 63;
/** An empty cell that touches nothing: the cells behind a jump stone, while Blue has left them alone. */
const Cells BEHIND = 1ull << 62;
Cells cell(int c, int r) { return c < 0 || c >= WIDTH || r < 1 || r > 4 ? 0 : 1ull << ((r - 1) * WIDTH + c); }
Cells column(int c) { return cell(c, 1) | cell(c, 2) | cell(c, 3) | cell(c, 4); }

/** The cells neither red nor empty are Blue's. */
struct Position { Cells red, empty; };
/** `used`: the empty cells the win needs. Blue's moves elsewhere change nothing. */
struct Result { bool wins; Cells used; int depth; };
struct Hash { size_t operator()(const pair<Cells, Cells> &p) const { Cells x = p.first * 0x9E3779B97F4A7C15ull ^ (p.second + 0x7f4a7c15) * 0xC2B2AE3D27D4EB4Full; return x ^ x >> 29; } };

/** A ladder: Red's front stone is on this row and joined to her wall. Jump: see the note's "state J". */
enum Front { Jump = 1, Row2, Row3, Row4 };

struct Search {
    Front front;
    /** X's column, or 0 if X is beyond the drawn columns. */
    int n, columns;
    Cells near[60], edge = 0, drawn = 0, X = 0;
    unordered_map<pair<Cells, Cells>, Result, Hash> red, blue;

    Search(Front front, int n, int columns) : front(front), n(n), columns(columns) {
        for (int r = 1; r <= 4; r++) for (int c = 0; c < WIDTH; c++) {
            near[(r - 1) * WIDTH + c] = cell(c + 1, r) | cell(c - 1, r) | cell(c, r - 1) | cell(c + 1, r - 1) | cell(c, r + 1) | cell(c - 1, r + 1);
            // X's shape: row 4 up to X's letter, the rows below one letter further.
            if (c > 0 && (n ? c <= (r == 4 ? n - 1 : n + 4 - r) : c <= columns)) drawn |= cell(c, r);
        }
        for (int c = 0; c < WIDTH; c++) edge |= cell(c, 1);
        if (n) X = cell(n, 3);
    }
    Position start() {
        return { cell(0, front == Jump ? 2 : front) | X, (drawn & ~X) | (front == Jump ? BEHIND : 0) | (n ? 0 : FAR) };
    }

    Cells around(Cells cells) { Cells all = 0; for (; cells; cells &= cells - 1) all |= near[__builtin_ctzll(cells)]; return all; }
    Cells group(Cells from, Cells red) { Cells all = from & red; for (;;) { Cells more = all | (around(all) & red); if (more == all) return all; all = more; } }
    /** What Blue may turn a pending jump into: the cut, where Red's 4th row stone is joined to the wall, or the front stone joined. */
    Position cut(Position p) { return { p.red | cell(0, 4), p.empty & ~BEHIND }; }
    Position joined(Position p) { return { p.red, p.empty & ~BEHIND }; }
    /** Red's stones joined to the wall, no jump pending. */
    Cells wall(Position p) { return group(front != Jump ? cell(0, front) : p.red & cell(0, 4) ? cell(0, 4) : cell(0, 2), p.red); }
    /** How many more red stones a connection takes if Blue passes; 99 if Blue has cut. */
    int distance(Position p) {
        Cells reached = wall(p);
        for (int d = 0;; d++) {
            if (reached & edge) return d;
            Cells more = reached | (around(reached) & p.empty);
            more |= group(around(more), p.red);
            if (more == reached) return 99;
            reached = more;
        }
    }

    /** Red's stones joined to the wall, also by bridges with cells of their own in `free`, which go to `used`. */
    Cells bridged(Position p, Cells free, Cells &used) {
        Cells all = wall(p);
        for (Cells rest = p.red & ~all; rest;) {
            Cells other = group(rest & -rest, p.red), shared = around(all) & around(other) & free & ~used, one = shared & -shared;
            rest &= ~other;
            if (shared == one) continue;
            used |= one | ((shared & ~one) & -(shared & ~one));
            all |= other;
            rest = p.red & ~all;
        }
        return all;
    }

    /**
     * The hypotheses, Blue to move: Red wins from a front stone in a column x with every cell of the columns after x
     * clear. x = 0, the same distance, only from a jump to a ladder: the ladders are proven first.
     */
    Result known(Position p) {
        if (!n && !(p.empty & FAR)) return { false, 0, 0 };
        bool pending = p.empty & BEHIND;
        Cells ahead = 0;
        if (n) for (int c = n; c < WIDTH; c++) ahead |= column(c) & drawn;
        for (int x = n ? n - 1 : columns; x >= 0; x--) {
            if (ahead & ~p.empty & ~X) break;
            Cells bridges = 0, stones = pending ? wall(cut(p)) & wall(joined(p)) : bridged(p, p.empty & ~ahead, bridges);
            Cells used = (ahead & p.empty) | bridges | (n ? 0 : FAR);
            for (int row = 2; row <= 4; row++) if (stones & cell(x, row) && (x > 0 || front == Jump)) return { true, used | (pending ? BEHIND : 0), 0 };
            // The jump stone pushed to x: the red row 2 is solid, and rows 3 and 4 above it are clear.
            Cells row2 = 0, above = 0;
            for (int c = 1; c <= x; c++) row2 |= cell(c, 2), above |= cell(c, 3) | cell(c, 4);
            if (pending && x > 0 && !(row2 & ~p.red) && !(above & ~p.empty)) return { true, used | above | BEHIND, 0 };
            ahead |= column(x) & drawn;
        }
        return { false, 0, 0 };
    }

    /** Whether Red wins with Blue to move, and at most `depth` more red stones. */
    Result blueToMove(Position p, int depth) {
        bool pending = p.empty & BEHIND;
        if (!pending && wall(p) & edge) return { true, 0, 0 };
        auto key = make_pair(p.red, p.empty);
        auto it = blue.find(key);
        if (it != blue.end() && (it->second.wins || it->second.depth >= depth)) return it->second;
        if (Result result = known(p); result.wins) return blue[key] = result;
        Result result = redToMove(p, depth);
        // The cells of a win that Blue has not tried. He may also settle a pending jump, and moves again.
        Cells must = result.used & ~BEHIND;
        if (pending) for (Position next : { cut(p), joined(p) }) if (result.wins) {
            Result after = blueToMove(next, depth);
            result = { after.wins, result.used | after.used | BEHIND, depth };
        }
        while (result.wins && must) {
            Cells move = 0;
            int farthest = -1;
            for (Cells rest = must; rest; rest &= rest - 1) {
                int d = distance({ p.red, p.empty & ~(rest & -rest) });
                if (d > farthest) farthest = d, move = rest & -rest;
            }
            Result after = redToMove({ p.red, p.empty & ~move }, depth);
            must &= after.used & ~move;
            result = { after.wins, result.used | after.used | move, depth };
        }
        return blue[key] = { result.wins, result.used, depth };
    }

    Result redToMove(Position p, int depth) {
        bool pending = p.empty & BEHIND;
        if (!pending && wall(p) & edge) return { true, 0, 0 };
        bool open = n || p.empty & FAR;
        if (!depth || (distance(p) > depth && !open)) return { false, 0, depth };
        auto key = make_pair(p.red, p.empty);
        auto it = red.find(key);
        if (it != red.end() && (it->second.wins || it->second.depth >= depth)) return it->second;
        vector<pair<int, Cells>> moves;
        for (Cells rest = p.empty & ~FAR; rest; rest &= rest - 1) {
            Cells m = rest & -rest;
            int d = distance(play(p, m));
            if (d < depth || open) moves.push_back({ d, m });
        }
        sort(moves.begin(), moves.end());
        for (auto [d, m] : moves) {
            Result result = blueToMove(play(p, m), depth - 1);
            if (result.wins) return red[key] = { true, result.used | m, depth };
        }
        return red[key] = { false, 0, depth };
    }
    /** Behind a pending jump, Red's move is the cell above the jump stone: see the note's "cap". */
    Position play(Position p, Cells m) { return { p.red | (m == BEHIND ? cell(0, 3) : m), p.empty & ~m }; }

    /** The fewest red stones that win with Blue to move, or -1 if more than `most`. */
    int stones(int most) {
        for (int depth = 0; depth <= most; depth++) if (blueToMove(start(), depth).wins) return depth;
        return -1;
    }

    /** Whether Red, answering Blue, keeps `holds` true at some point. */
    template<class F> bool answers(Position p, F holds) {
        for (Cells rest = p.empty & ~BEHIND; rest; rest &= rest - 1) {
            Position next = { p.red, p.empty & ~(rest & -rest) };
            bool answered = holds(next);
            for (Cells replies = next.empty; replies && !answered; replies &= replies - 1) answered = holds(play(next, replies & -replies));
            if (!answered) return false;
        }
        return true;
    }
    /** Whether Red joins `stone` to the wall, Blue to move. */
    bool joins(Position p, Cells stone) {
        if (p.empty & BEHIND) return joins(cut(p), stone) && joins(joined(p), stone) && answers(p, [&](Position q) { return joins(q, stone); });
        return wall(p) & stone || ((p.empty & ~BEHIND) && answers(p, [&](Position q) { return joins(q, stone); }));
    }
    /**
     * Whether the cells behind a jump stone in column x do what the note's state J says, Blue to move: at any time Red
     * can play the cap, and in the end she joins the jump stone, or the 4th row stone above it.
     */
    bool behind(Position p, int x) {
        Cells stone = cell(x, 2), top = cell(x, 4), cap = cell(x, 3);
        if (joins(p, stone) || (p.red & top && joins(p, top))) return true;
        if (!(p.empty & cap) || !joins(play(p, cap), stone)) return false;
        if (p.empty & BEHIND && !(behind(cut(p), x) && behind(joined(p), x))) return false;
        return answers(p, [&](Position q) { return behind(q, x); });
    }
};

int main() {
    setvbuf(stdout, nullptr, _IOLBF, 0);
    bool good = true;
    auto report = [&](const string &what, bool holds) { good &= holds; printf("%s: %s\n", what.c_str(), holds ? "holds" : "FAILS"); };

    // Behind the jump. Red's wall is b2 b3 b4, here in columns 2, 1 and 0, the blue stone is under d2, and the jump is d2.
    Cells redWall = cell(0, 4) | cell(1, 3) | cell(2, 2), jump = cell(4, 2);
    Position first = { redWall | jump, cell(3, 2) | cell(2, 3) | cell(3, 3) | cell(4, 3) | cell(1, 4) | cell(2, 4) | cell(3, 4) | cell(4, 4) };
    report("Behind the first jump stone", Search(Row4, 0, 0).behind(first, 4));
    // The note's answers there: d4 to c2, and c2 to the others. In these columns c2 is (3, 2) and d4 is (2, 4).
    bool answered = true;
    for (Cells rest = first.empty; rest; rest &= rest - 1) {
        Cells move = rest & -rest, answer = move == cell(3, 2) ? cell(2, 4) : cell(3, 2);
        answered &= Search(Row4, 0, 0).behind({ first.red | answer, first.empty & ~move & ~answer }, 4);
    }
    report("The answers behind the first jump stone", answered);
    Position pushed = { cell(0, 2) | cell(1, 2), BEHIND | cell(1, 3) | cell(1, 4) };
    report("Behind it after one more push", Search(Jump, 0, 0).behind(pushed, 1));

    // The closest distances, in the same columns, without hypotheses.
    for (int d = 1; d <= 2; d++) {
        Cells X = cell(d + 2, 3), empty = 0;
        for (int r = 1; r <= 4; r++) for (int letter = r == 1 ? 4 : 3; letter <= (r == 4 ? 3 : 4) + d; letter++) empty |= cell(letter - r + 2, r);
        Cells move = d == 1 ? cell(5, 2) : jump;
        Search search(Row4, 0, 0);
        bool wins = false;
        for (int depth = 0; depth <= 7 && !wins; depth++) wins = search.blueToMove({ redWall | X | move, empty & ~X & ~move }, depth).wins;
        report("X " + to_string(d) + " past the blue stone, Red jumps to " + (d == 1 ? "e2" : "d2"), wins);
    }

    // Each claim for every n: its first cases, then the step, with as many columns drawn.
    for (auto [front, name, columns] : vector<tuple<Front, string, int>>{ { Row2, "2nd row ladder", 1 }, { Row3, "3rd row ladder", 2 }, { Row4, "4th row ladder", 4 }, { Jump, "State J", 3 } }) {
        for (int n = 1; n <= columns; n++) report(name + ", X " + to_string(n) + " ahead", Search(front, n, 0).stones(7) >= 0);
        report(name + ", X more than " + to_string(columns) + " ahead", Search(front, 0, columns).stones(7) >= 0);
        // The step must be able to fail.
        if (columns > 1) report(name + ", the step does not work with a line less", Search(front, 0, columns - 1).stones(12) < 0);
    }
    // The note's answers after the jump. In these columns d1, e2, f2 and f3 are (1, 1), (1, 2), (2, 2) and (1, 3), and the cap is e3.
    for (int n : { 2, 3, 0 }) {
        Search search(Jump, n, 3);
        Position start = search.start();
        bool wins = true;
        for (Cells rest = start.empty & ~BEHIND; rest; rest &= rest - 1) {
            Cells move = rest & -rest, answer = move == cell(1, 1) ? cell(1, 2) : move == cell(2, 2) ? cell(1, 3) : BEHIND;
            wins &= search.blueToMove(search.play({ start.red, start.empty & ~move }, answer), 7).wins;
        }
        report("The answers, X " + (n ? to_string(n + 2) : "6 or more") + " past the blue stone", wins);
    }
    puts(good ? "Every check holds." : "Some check FAILS.");
    return !good;
}
