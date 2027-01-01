// Checks the proof of ../two-stones-on-the-fifth-row.md by plain search, without the trainer's solver or its templates.
//   g++ -O2 -o /tmp/check two-stones-on-the-fifth-row.cpp && /tmp/check
// With arguments, one line of play, Blue to move after it: /tmp/check Be2 Rd2. THIRD_ROW_ONLY=1 counts 3rd row ladders only.
//
// Cells are (column c, row r), row 1 on Red's edge, and (c, r) touches (c, r-1) and (c+1, r-1). The left stone A is (0, 5).
#include <algorithm>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <string>
#include <unordered_map>
#include <vector>
using namespace std;
typedef uint64_t Cells;

const int WIDTH = 12;
/** An empty cell that touches nothing: Blue takes it to play beyond the drawn cells. */
const Cells FAR = 1ull << 63;
Cells cell(int c, int r) { return c < 0 || c >= WIDTH || r < 1 || r > 5 ? 0 : 1ull << ((r - 1) * WIDTH + c); }
/** Names as in the catalogue's diagram, where A is e1. */
string nameOf(int i) { int c = i % WIDTH, r = i / WIDTH + 1; return string(1, 'a' + c + r - 1) + char('0' + 6 - r); }
Cells parse(const char *name) { int r = 6 - (name[1] - '0'); return cell(name[0] - 'a' - (r - 1), r); }

/** The cells neither red nor empty are Blue's. */
struct Position { Cells red, empty; };
struct Result { bool wins; Cells used; int depth; };
struct Hash { size_t operator()(const pair<Cells, Cells> &p) const { Cells x = p.first * 0x9E3779B97F4A7C15ull ^ (p.second + 0x7f4a7c15) * 0xC2B2AE3D27D4EB4Full; return x ^ x >> 29; } };

/**
 * Searches for a red connection from a goal cell to the edge. `used` is the empty cells the win needs: Blue's moves
 * elsewhere change nothing, so Blue only tries cells of every win found so far.
 */
struct Search {
    Cells goal, region;
    /** Searches the small positions of `ladder`. If null, ladders do not win. */
    Search *ladders;
    Cells near[60], edge = 0;
    unordered_map<pair<Cells, Cells>, Result, Hash> red, blue, ladderWins;

    Search(Cells goal, Cells region, Search *ladders) : goal(goal), region(region), ladders(ladders) {
        for (int r = 1; r <= 5; r++) for (int c = 0; c < WIDTH; c++)
            near[(r - 1) * WIDTH + c] = cell(c + 1, r) | cell(c - 1, r) | cell(c, r - 1) | cell(c + 1, r - 1) | cell(c, r + 1) | cell(c - 1, r + 1);
        for (int c = 0; c < WIDTH; c++) edge |= cell(c, 1);
    }
    Cells around(Cells cells) { Cells all = 0; for (; cells; cells &= cells - 1) all |= near[__builtin_ctzll(cells)]; return all; }
    Cells group(Cells from, Cells red) { Cells all = from & red; for (;;) { Cells more = all | (around(all) & red); if (more == all) return all; all = more; } }
    bool connected(Cells red) { return group(goal, red) & edge; }
    /** How many more red stones a connection takes if Blue passes; 99 if Blue has cut. */
    int distance(Position p) {
        Cells reached = group(goal, p.red);
        for (int d = 0; d < 60; d++) {
            if (reached & edge) return d;
            Cells more = reached | (around(reached) & p.empty) | (d == 0 ? goal & p.empty : 0);
            more |= group(around(more), p.red);
            if (more == reached) return 99;
            reached = more;
        }
        return 99;
    }

    /**
     * A red stone on (x, k), k = 2 or 3, with every cell to its right clear. By the switchback, Blue to move, Red
     * connects this stone to the edge, or connects "a" = (x, k+2) to it, and leaves the cells to the left alone. Blue
     * decides which of the two, and when. Until then Blue may also play on the left, where Red answers.
     */
    Result ladder(Position p) {
        Cells blueCells = region & ~p.red & ~p.empty;
        if (p.empty & FAR) for (int k = 3; k >= (getenv("THIRD_ROW_ONLY") ? 3 : 2); k--) for (int x = 0; x <= 3; x++) {
            Cells a = cell(x, k + 2), ahead = FAR, left = 0;
            for (int r = 1; r <= 5; r++) for (int c = 0; c < WIDTH; c++) {
                if (c > x && (r <= k + 2 || c >= 3)) ahead |= cell(c, r);
                if (c < x || (c == x && r >= k && r <= k + 2)) left |= cell(c, r);
            }
            if (k == 2) ahead |= cell(3, 5);
            if (!(p.red & cell(x, k)) || blueCells & (a | ahead)) continue;
            // Red stones that join to the edge the ladder stone, or a.
            Cells underStone = 0, besideA = cell(x + 1, k + 2);
            for (int r = 1; r < k; r++) underStone |= cell(x + 1, r);
            for (int r = 1; r <= k + 1; r++) besideA |= cell(x + 2, r);
            unordered_map<pair<Cells, Cells>, Result, Hash> seen;
            Result result = comesBack({ p.red & left, p.empty & left & ~a }, a, underStone, besideA, seen);
            if (result.wins) return { true, result.used | ((a | ahead) & p.empty), 0 };
        }
        return { false, 0, 0 };
    }

    /** Whether A connects with the cells on the left, `p`, wherever and whenever Blue lets the switchback end. */
    Result comesBack(Position p, Cells a, Cells underStone, Cells besideA, unordered_map<pair<Cells, Cells>, Result, Hash> &seen) {
        auto key = make_pair(p.red, p.empty);
        if (seen.count(key)) return seen[key];
        Result result = { true, 0, 0 };
        for (Cells joined : { underStone, besideA | a }) {
            Result end = { false, 0, 0 };
            for (int depth = 0; depth <= 7 && !end.wins; depth++) end = ladders->blueToMove({ p.red | joined, p.empty }, depth);
            if (!end.wins) return seen[key] = end;
            result.used |= end.used;
        }
        // An answer may need more cells, which Blue may take first.
        for (Cells tried = 0; result.wins && result.used & ~tried;) {
            Cells rest = result.used & ~tried, blue = rest & -rest;
            tried |= blue;
            Result answer = { false, 0, 0 };
            for (Cells replies = p.empty & ~blue; replies && !answer.wins; replies &= replies - 1) {
                Cells reply = replies & -replies;
                answer = comesBack({ p.red | reply, p.empty & ~blue & ~reply }, a, underStone, besideA, seen);
                answer.used |= reply;
            }
            result = { answer.wins, result.used | answer.used, 0 };
        }
        return seen[key] = result;
    }

    /** Whether Red wins with Blue to move, and at most `depth` more red stones. */
    Result blueToMove(Position p, int depth) {
        if (connected(p.red)) return { true, 0, 0 };
        bool open = ladders && p.empty & FAR;
        if (distance(p) > depth && !open) return { false, 0, depth };
        auto key = make_pair(p.red, p.empty);
        auto known = blue.find(key);
        if (known != blue.end() && (known->second.wins || known->second.depth >= depth)) return known->second;
        if (open) {
            if (!ladderWins.count(key)) ladderWins[key] = ladder(p);
            if (ladderWins[key].wins) return blue[key] = ladderWins[key];
        }
        Result result = redToMove(p, depth);
        for (Cells must = result.used; result.wins && must;) {
            int best = -1, farthest = -1;
            for (Cells rest = must; rest; rest &= rest - 1) {
                int i = __builtin_ctzll(rest), d = distance({ p.red, p.empty & ~(1ull << i) });
                if (d > farthest) farthest = d, best = i;
            }
            Result after = redToMove({ p.red, p.empty & ~(1ull << best) }, depth);
            must &= after.used & ~(1ull << best);
            result = { after.wins, result.used | after.used, depth };
        }
        return blue[key] = { result.wins, result.used, depth };
    }

    Result redToMove(Position p, int depth) {
        if (connected(p.red)) return { true, 0, 0 };
        bool open = ladders && p.empty & FAR;
        if (!depth || (distance(p) > depth && !open)) return { false, 0, depth };
        auto key = make_pair(p.red, p.empty);
        auto known = red.find(key);
        if (known != red.end() && (known->second.wins || known->second.depth >= depth)) return known->second;
        vector<pair<int, Cells>> moves;
        for (Cells rest = p.empty & ~FAR; rest; rest &= rest - 1) {
            Cells m = rest & -rest;
            int d = distance({ p.red | m, p.empty & ~m });
            if (d < depth || open) moves.push_back({ d, m });
        }
        sort(moves.begin(), moves.end());
        for (auto [d, m] : moves) {
            Result result = blueToMove({ p.red | m, p.empty & ~m }, depth - 1);
            if (result.wins) return red[key] = { true, result.used | m, depth };
        }
        return red[key] = { false, 0, depth };
    }

    /** The fewest red stones that win with Blue to move, or -1 if more than `most`. */
    int stones(Position p, int most) {
        for (int depth = 0; depth <= most; depth++) if (blueToMove(p, depth).wins) return depth;
        return -1;
    }
};

/**
 * Red's second move in the note's strategy, by Blue's first move, Red's first and Blue's second; empty where the note
 * gives none.
 */
string secondMove(const string &blue, const string &red, const string &next) {
    // The halves of each bridge, then the end of the lower bridge and the step down if Blue takes that end.
    struct Plan { vector<pair<string, string>> halves; string end, step; };
    Plan plan = red == "d2" ? Plan{ { { "c3", "d3" } }, "c4", "d3" }
        : red == "e2" ? Plan{ { { "d3", "e3" } }, "d4", "e3" }
        : red == "f2" ? Plan{ { { "e3", "f3" }, { "e2", "f1" } }, "e4", "f3" }
        : Plan{ { { "d2", "e2" } }, blue == "elsewhere" ? "c4" : "", blue == "elsewhere" ? "d4" : "" };
    for (auto [one, other] : plan.halves) {
        if (next == one && blue != other) return other;
        if (next == other && blue != one) return one;
    }
    if (red == "f2" && next == "e5") return "f3";
    return next == plan.end ? plan.step : plan.end;
}

/** The switchback condition: a ladder stone on (0, k), the other stone B on (ahead, 5), Blue to move. */
bool switchback(int k, int ahead) {
    Cells a = cell(0, k + 2), b = cell(ahead, 5), clear = a | cell(0, 5);
    for (int r = 1; r <= k + 2; r++) for (int c = 1; c <= ahead + 5 - r; c++) clear |= cell(c, r);
    return Search(cell(0, k) | a, clear | b, nullptr).stones({ cell(0, k) | b, clear & ~b }, 9) >= 0;
}

int main(int argc, char **argv) {
    setvbuf(stdout, nullptr, _IOLBF, 0);
    Cells A = cell(0, 5), region = 0;
    for (int r = 1; r <= 5; r++) for (int c = 0; c <= 4 + 5 - r; c++) region |= cell(c, r);
    Search small(A, region, nullptr);
    Position start = { A, (region & ~A) | FAR };
    auto play = [](Position p, char colour, Cells m) { return Position{ colour == 'R' ? p.red | m : p.red, p.empty & ~m }; };
    if (argc > 1) {
        for (int i = 1; i < argc; i++) start = play(start, argv[i][0], parse(argv[i] + 1));
        int most = getenv("DEPTH") ? atoi(getenv("DEPTH")) : 7;
        printf("Red wins within this many stones (-1: not within %d): %d\n", most, Search(A, region, &small).stones(start, most));
        return 0;
    }
    bool holds = true;
    for (auto [k, ahead] : vector<pair<int, int>>{ { 2, 1 }, { 3, 1 }, { 3, 2 } }) {
        bool ok = switchback(k, ahead);
        holds &= ok;
        printf("row %d ladder, switchback %d ahead: %s\n", k, ahead, ok ? "holds" : "FAILS");
    }
    Search search(A, region, &small);
    auto nameOfMove = [](Cells m) { return m == FAR ? string("elsewhere") : nameOf(__builtin_ctzll(m)); };
    for (Cells rest = start.empty; rest; rest &= rest - 1) {
        string blue = nameOfMove(rest & -rest), reply = blue == "d2" ? "e2" : blue == "e2" ? "d2" : blue == "d3" ? "f2" : "d3";
        Position first = play(play(start, 'B', rest & -rest), 'R', parse(reply.c_str()));
        bool ok = search.stones(first, 7) >= 0;
        string lost;
        for (Cells others = first.empty; others; others &= others - 1) {
            string next = nameOfMove(others & -others), second = secondMove(blue, reply, next);
            if (second.empty() || search.stones(play(play(first, 'B', others & -others), 'R', parse(second.c_str())), 7) >= 0) continue;
            lost += " " + next + " " + second;
        }
        holds &= ok && lost.empty();
        printf("Blue %s, Red %s: %s%s\n", blue.c_str(), reply.c_str(), ok ? "connects" : "FAILS", lost.empty() ? "" : (", second moves that FAIL:" + lost).c_str());
    }
    // Blue has cut the bridge from A to d3, and Red's stone on f1 is not joined to the edge.
    Position cut = start;
    for (string move : { "Bd2", "Rd3", "Be2" }) cut = play(cut, move[0], parse(move.c_str() + 1));
    bool lost = search.stones(cut, 5) < 0;
    holds &= lost;
    printf("Blue d2, Red d3, Blue e2: %s\n", lost ? "Red does not connect within 5 stones" : "FAILS, as Red connects");
    puts(holds ? "Every check holds." : "Some check FAILS.");
    return !holds;
}
