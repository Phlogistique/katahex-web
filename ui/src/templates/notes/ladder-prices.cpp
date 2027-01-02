// Checks the rules of ladder-prices.md by plain search: no templates, no bridges, and none of the trainer's code.
//   g++ -O2 -std=c++20 -o /tmp/prices ladder-prices.cpp && /tmp/prices
#include <algorithm>
#include <cstdint>
#include <cstdio>
#include <string>
#include <unordered_map>
#include <vector>
using namespace std;
typedef uint64_t Cells;

struct Position { Cells red, empty; bool operator==(const Position &p) const { return red == p.red && empty == p.empty; } };
struct Hash { size_t operator()(const Position &p) const { uint64_t x = p.red * 0x9E3779B97F4A7C15ull ^ (p.empty + 77) * 0xC2B2AE3D27D4EB4Full; return x ^ x >> 31; } };
/** `used`: the empty cells the winner needs. The loser's moves elsewhere change nothing. */
struct Result { bool redWins; Cells used; };

/**
 * Rows from top to bottom, each shifted half a cell to the right of the one above. T: the runner's stones. F: the floor.
 * r: another red stone. b: blue. Red joins T to F, and Blue moves first.
 */
struct Board {
    vector<Cells> near;
    vector<string> names;
    Cells runner = 0, floor = 0, all;
    unordered_map<Position, Result, Hash> known[2];

    Board(const vector<string> &rows) {
        vector<pair<int, int>> cells;
        for (int r = 0; r < (int)rows.size(); r++) for (int c = 0; c < (int)rows[r].size(); c++) if (rows[r][c] == '.') {
            cells.push_back({r, c});
            names.push_back(string(1, 'a' + c) + to_string(rows.size() - 1 - r));
        }
        all = (1ull << cells.size()) - 1;
        for (size_t i = 0; i < cells.size(); i++) {
            // Cells that touch the same r stones count as neighbours.
            vector<pair<int, int>> todo{cells[i]}, seen{cells[i]};
            near.push_back(0);
            while (!todo.empty()) {
                auto [r, c] = todo.back(); todo.pop_back();
                for (auto [y, x] : {pair{r, c + 1}, {r, c - 1}, {r + 1, c}, {r - 1, c}, {r + 1, c - 1}, {r - 1, c + 1}}) {
                    if (y < 0 || y >= (int)rows.size() || x < 0 || x >= (int)rows[y].size() || count(seen.begin(), seen.end(), pair{y, x})) continue;
                    seen.push_back({y, x});
                    if (rows[y][x] == '.') near[i] |= 1ull << (find(cells.begin(), cells.end(), pair{y, x}) - cells.begin());
                    if (rows[y][x] == 'T') runner |= 1ull << i;
                    if (rows[y][x] == 'F') floor |= 1ull << i;
                    if (rows[y][x] == 'r') todo.push_back({y, x});
                }
            }
        }
    }
    Cells group(Cells from, Cells red) {
        Cells all = from & red;
        for (Cells todo = all; todo;) { int i = __builtin_ctzll(todo); todo &= todo - 1; Cells more = near[i] & red & ~all; all |= more; todo |= more; }
        return all;
    }
    Cells around(Cells cells) { Cells all = 0; for (; cells; cells &= cells - 1) all |= near[__builtin_ctzll(cells)]; return all; }
    /** How many stones Red needs to reach each cell, the cell included; 99 if Blue has cut it off. */
    vector<int> cost(Cells from, Position p) {
        vector<int> costs(near.size(), 99);
        Cells done = 0;
        for (int k = 1; from; k++) {
            from |= around(group(from, p.red));
            Cells cells = from & p.empty & ~done;
            for (Cells s = cells; s; s &= s - 1) costs[__builtin_ctzll(s)] = k;
            done |= cells;
            from = around(cells) & ~done;
        }
        return costs;
    }
    Result solve(Position p, bool redMoves) {
        if (group(runner, p.red) & floor) return {true, 0};
        if (auto it = known[redMoves].find(p); it != known[redMoves].end()) return it->second;
        vector<int> above = cost(runner, p), below = cost(floor, p);
        vector<pair<int, int>> moves;
        for (size_t i = 0; i < near.size(); i++) if (p.empty >> i & 1 && above[i] + below[i] < 99) moves.push_back({above[i] + below[i], (int)i});
        if (moves.empty()) return {false, 0};
        sort(moves.begin(), moves.end());
        Cells worthTrying = p.empty, used = 0;
        if (!redMoves) {
            Result pass = solve(p, true);
            if (!pass.redWins) return known[0][p] = pass;
            worthTrying = used = pass.used;
        }
        for (auto [_, i] : moves) if (worthTrying >> i & 1) {
            Cells move = 1ull << i;
            Result r = solve({redMoves ? p.red | move : p.red, p.empty & ~move}, !redMoves);
            if (r.redWins == redMoves) return known[redMoves][p] = {redMoves, r.used | move};
            worthTrying &= r.used;
            used |= r.used;
        }
        return known[redMoves][p] = {!redMoves, used};
    }
};

/** A ladder on row 2 or 3 above the edge, with room up to column `last`. */
vector<string> ladder(int row, char last) {
    int width = last - 'a' + 1;
    vector<string> rows;
    for (int y = row == 2 ? 5 : 6; y >= 0; y--) {
        int behind = y >= row ? row : y;
        string cells = string(behind, y >= row ? 'T' : 'b') + string(width - behind, '.') + "b";
        rows.push_back(y == 0 ? string(width + 1, 'F') : rows.empty() ? string(row, 'T') + string(width + 1 - row, 'b') : cells);
    }
    return rows;
}

struct Chain { const char *name; bool redWins; vector<string> rows; };
const vector<Chain> CHAINS = {
    {"2nd row ladder, step down, wall of one", false, {
        "TTbbbbbb",
        "TT.....b",
        "TT....bb",
        "b....bbb",
        "FF..Fbbb",
        "bFFFbbbb"}},
    {"2nd row ladder, step down, wall of two", true, {
        "TTbbbbbb",
        "TT.....b",
        "TT....bb",
        "b....Fbb",
        "FF..Fbbb",
        "bFFFbbbb"}},
    {"2nd row ladder, bridge down, wall of two", false, {
        "TTbbbbbbb",
        "TT......b",
        "TT.....bb",
        "b.....Fbb",
        "FFb..Fbbb",
        "bFFFFbbbb"}},
    {"2nd row ladder, bridge down, wall of three", true, {
        "TTbbbbbbb",
        "TT......b",
        "TT.....Fb",
        "b.....Fbb",
        "FFb..Fbbb",
        "bFFFFbbbb"}},
    {"2nd row ladder, bridge up, wall of one", true, {
        "TTbbbbbbb",
        "TT......b",
        "TT.....bb",
        "TT....Fbb",
        "b.bFFFbbb",
        "FFFbbbbbb"}},
    {"2nd row ladder, bridge up cut from below, no wall", true, {
        "TTbbbbbbbb",
        "TT.......b",
        "TT......bb",
        "TT.....bbb",
        "b.FFFFbbbb",
        "FFbbbbbbbb"}},
    {"2nd row ladder, bridge down cut from below, wall of one", false, {
        "TTbbbbbbb",
        "TT......b",
        "TT.....bb",
        "b.....bbb",
        "FFF..Fbbb",
        "bbFFFbbbb"}},
    {"2nd row ladder, bridge down cut from below, wall of two", true, {
        "TTbbbbbbb",
        "TT......b",
        "TT.....bb",
        "b.....Fbb",
        "FFF..Fbbb",
        "bbFFFbbbb"}},
    {"3rd row ladder, bridge up, wall of two", false, {
        "TTTbbbbbb",
        "TTT.....b",
        "TTT....bb",
        "TTT...Fbb",
        "bb...Fbbb",
        "b.bFFbbbb",
        "FFFbbbbbb"}},
    {"3rd row ladder, bridge up, wall of three", true, {
        "TTTbbbbbb",
        "TTT.....b",
        "TTT....Fb",
        "TTT...Fbb",
        "bb...Fbbb",
        "b.bFFbbbb",
        "FFFbbbbbb"}},
    {"2nd row ladder, bridge down, wall of two on the bridge's last stone", true, {
        "TTbbbbb",
        "TT....b",
        "TT...bb",
        "b...Fbb",
        "FFbFbbb"}},
    {"2nd row ladder, bridge down right at the front stone, wall of three", false, {
        "TTbbbbbb",
        "TT.....b",
        "TT....Fb",
        "b....Fbb",
        "Fb..Fbbb",
        "FFFFbbbb"}},
    {"3rd row ladder, bridge up, wall of two on the bridge's last stone", true, {
        "TTTbbbbb",
        "TTT....b",
        "TTT...bb",
        "TTT..Fbb",
        "bb..Fbbb",
        "b.bFbbbb",
        "FFFbbbbb"}},
};

bool good = true;
/** `stones`: those already on the board, such as "Bc1 Rg3". Blue moves next. */
void check(const string &name, bool redWins, const vector<string> &rows, const string &stones = "") {
    Board board(rows);
    Position start{0, board.all};
    for (size_t i = 0; i + 2 < stones.size(); i += 4) {
        Cells cell = 1ull << (find(board.names.begin(), board.names.end(), stones.substr(i + 1, 2)) - board.names.begin());
        start.empty &= ~cell;
        if (stones[i] == 'R') start.red |= cell;
    }
    bool found = board.solve(start, false).redWins, right = found == redWins;
    printf("%s: %s wins%s\n", (stones.empty() ? name : name + " " + stones).c_str(), found ? "Red" : "Blue", right ? "" : " (WRONG)");
    fflush(stdout);
    good &= right;
}
string at(char column, int row) { return string(1, column) + to_string(row); }

int main() {
    auto second = [](bool redWins, char last, string stones) { check("2nd row ladder", redWins, ladder(2, last), stones); };
    auto third = [](bool redWins, char last, string stones) { check("3rd row ladder", redWins, ladder(3, last), stones); };

    // A red stone ahead, with a blue one on the 1st row, then on the 2nd.
    for (char c = 'd'; c <= 'g'; c++) {
        second(true, c + 1, "Bc1 R" + at(c, 3));
        second(c <= 'e', c + 2, "Bc1 R" + at(c, 2));
        second(c == 'e', c + 1, "Bc2 R" + at(c, 3));
        second(false, c + 1, "Bc1 R" + at(c, 1));
    }

    // The first move, then the answers.
    second(false, 'h', "Bc1 Rg3 Bb1 Rc2");
    second(false, 'e', "Bc1 Rd3 Bb1 Rd2");
    for (string line : {"", " Bc2 Rd4", " Bd1 Re1", " Bd2 Re3", " Be1 Rd1"}) second(true, 'e', "Bc1 Rd3 Bb1 Re2" + line);
    for (string line : {"", " Bc2 Rd4", " Bd1 Rf2", " Be2 Rd1", " Bf2 Rd1"}) second(true, 'f', "Bc1 Re3 Bb1 Rd2" + line);
    for (string line : {"", " Bc2 Rd4", " Bd1 Re2", " Be2 Re3", " Bf2 Re2"}) second(true, 'g', "Bc1 Rf3 Bb1 Rd2" + line);
    for (char c = 'g'; c <= 'h'; c++)
        for (string line : {"", " Bc2 Rd4", " Bd1 Re2", " Be2 Re3", " Bf2 Rf3"}) second(true, c + 1, "Bc1 R" + at(c, 3) + " Bb1 Rd2" + line);

    // Two blue stones on the 1st row.
    for (char c = 'd'; c <= 'f'; c++) {
        second(false, c + 2, "Bc1 R" + at(c, 3) + " B" + at(c + 1, 1));
        second(true, c + 3, "Bc1 R" + at(c, 3) + " B" + at(c + 2, 1));
    }

    // Walls after a blue stone on the 1st row.
    second(true, 'e', "Bc1 Rd1 Re2");
    second(true, 'f', "Bc1 Re1 Re2");
    second(false, 'g', "Bc1 Re1 Rf2");
    second(false, 'h', "Bc1 Rf1 Rf2");
    second(true, 'h', "Bc1 Rf1 Rf2 Rf3");
    second(true, 'i', "Bc1 Rf1 Rg2 Rh3");

    third(true, 'h', "Rg3");
    for (char c = 'e'; c <= 'g'; c++) {
        third(false, c + 1, "Bd1 R" + at(c, 3));
        third(c == 'f', c + 1, "Bd2 R" + at(c, 3));
    }
    third(true, 'h', "Bf1 Rg3");
    third(true, 'g', "Bb1 Rf3");
    for (auto &chain : CHAINS) check(chain.name, chain.redWins, chain.rows);
    return !good;
}
