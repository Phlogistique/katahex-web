// Checks the induction steps of Selinger's theorems 12 and 13 on switchbacks, for any pattern P on the right and any distance.
//   g++ -O2 -std=c++20 -o /tmp/step switchback-step.cpp && /tmp/step
//
// Cells are (column c, row r), row 1 on Red's edge, and (c, r) touches (c, r-1) and (c+1, r-1). The ladder stone is
// (x, k), Blue to move. The "turn" is the cell a = (x, k+2), and the "gap" is low = (x, k+1) and high = (x-1, k+2).
//
// A switchback with n clear columns before P: Red joins the ladder stone to the edge, or a to the edge with the gap free
// for the ladder back. To prove n + d from n, ..., n + d - 1, only the d columns next to the ladder stone are drawn, and
// one cell stands for the rest. Once Red has a ladder stone 1 to d columns further with its cells clear, those cells are
// a switchback by hypothesis. They then become a choice: at any time Blue takes one of its results, and Blue moves next.
//
// Selinger's definition needs one more condition: at n = 0, where the gap lies in P, Blue has neither of its cells.
// Otherwise the step is false. The trainer's definition does not need it. There the gap is part of the switchback, and
// Red may use it elsewhere only once a is joined to the edge: Blue is then to move, and the gap is still free, or Blue
// has low and Red has high.
#include <cstdio>
#include <set>
#include <string>
#include <unordered_map>
#include <vector>
using namespace std;
typedef pair<int, int> Cell;
/** One letter for each cell. '.': empty, 'r': red, 'e': red and joined to the edge, 'b': Blue's, '#': not drawn. */
typedef string Cells;

struct Step {
    int k, columns;
    /** Selinger's definition: Red may not use the gap. Otherwise the trainer's (ladders.ts), where she may, and may have `high` with Blue on `low`. */
    bool strict;
    /** Which distances the hypothesis covers, in columns after the ladder stone. */
    set<int> known;

    /** `choice`: the ladder stone of the switchback in use, or 0. `rest`: whether Blue has left the cells not drawn alone. */
    struct State { Cells cells; bool rest; int choice; };
    unordered_map<string, bool> seen;

    /** Columns -1 to k + columns, and the rows 1 to k + 2. */
    int width() { return k + columns + 2; }
    int at(Cell cell) { return (cell.second - 1) * width() + cell.first + 1; }
    Cell cellAt(int i) { return { i % width() - 1, i / width() + 1 }; }

    Cell low(int x) { return { x, k + 1 }; }
    Cell high(int x) { return { x - 1, k + 2 }; }
    Cell turn(int x) { return { x, k + 2 }; }
    /** The cells of the switchback for a ladder stone at x. */
    bool inside(Cell cell, int x) {
        return (cell.first > x && cell.second <= k + 2) || cell == turn(x) || (!strict && (cell == low(x) || cell == high(x)));
    }

    State start() {
        Cells cells((k + 2) * width(), '#');
        for (int r = 1; r <= k + 2; r++) for (int c = -1; c <= k + columns; c++) {
            bool clear = r < k ? c >= 1 && c + r <= k + columns : c + r > k && c + r <= k + columns;
            if (clear) cells[at({ c, r })] = '.';
        }
        // The gap of each switchback is free (see above), and the switchback does not use it.
        if (strict) {
            for (int x : known) cells[at(low(x))] = cells[at(high(x))] = '.';
            cells[at(low(0))] = cells[at(high(0))] = '#';
        }
        cells[at({ 0, k })] = 'r';
        return { cells, true, 0 };
    }

    bool joined(const Cells &cells, Cell from) {
        auto red = [&](Cell cell) {
            auto [c, r] = cell;
            return c >= -1 && c <= k + columns && r >= 1 && r <= k + 2 && (cells[at(cell)] == 'r' || cells[at(cell)] == 'e');
        };
        if (!red(from)) return false;
        vector<Cell> queue{ from };
        vector<bool> done(cells.size());
        for (size_t i = 0; i < queue.size(); i++) {
            auto [c, r] = queue[i];
            if (done[at(queue[i])]) continue;
            done[at(queue[i])] = true;
            if (r == 1 || cells[at(queue[i])] == 'e') return true;
            for (Cell next : { Cell{ c + 1, r }, { c - 1, r }, { c, r - 1 }, { c + 1, r - 1 }, { c, r + 1 }, { c - 1, r + 1 } })
                if (red(next)) queue.push_back(next);
        }
        return false;
    }
    bool won(const Cells &cells) {
        if (joined(cells, { 0, k })) return true;
        if (!joined(cells, turn(0))) return false;
        char l = cells[at(low(0))], h = cells[at(high(0))];
        return strict || h == 'r' || (l != 'b' && h != 'b');
    }

    /** Whether Red wins, Blue to move. */
    bool wins(const State &state) {
        if (won(state.cells)) return true;
        string key = state.cells + char('0' + state.choice) + char('0' + state.rest);
        if (auto it = seen.find(key); it != seen.end()) return it->second;
        return seen[key] = (state.rest && !state.choice && usesKnown(state)) || answersAll(state);
    }

    /** Whether Red wins by taking some ladder stone's cells for a switchback. */
    bool usesKnown(const State &state) {
        for (int x : known) {
            State next = state;
            next.choice = x;
            bool clear = state.cells[at({ x, k })] == 'r';
            for (size_t i = 0; i < next.cells.size(); i++) if (inside(cellAt(i), x)) {
                clear &= next.cells[i] == '.' || next.cells[i] == '#';
                next.cells[i] = '#';
            }
            if (clear && wins(next)) return true;
        }
        return false;
    }

    bool answersAll(const State &state) {
        bool canPlay = state.choice || state.rest;
        if (state.choice) for (Cells result : results(state)) if (!wins({ result, false, 0 })) return false;
        if (state.rest && !state.choice && !answers({ state.cells, false, 0 })) return false;
        for (size_t i = 0; i < state.cells.size(); i++) if (state.cells[i] == '.') {
            State next = state;
            next.cells[i] = 'b';
            canPlay = true;
            if (!answers(next)) return false;
        }
        // With no cell left, Red has not connected.
        return canPlay;
    }
    /** Whether Red wins after Blue's move, by an answer or by none: a red stone never harms her. */
    bool answers(const State &state) {
        if (wins(state)) return true;
        for (size_t i = 0; i < state.cells.size(); i++) if (state.cells[i] == '.') {
            State next = state;
            next.cells[i] = 'r';
            if (wins(next)) return true;
        }
        return false;
    }

    /** What Blue may turn the switchback into. */
    vector<Cells> results(const State &state) {
        int x = state.choice;
        Cells stone = state.cells, back = state.cells;
        stone[at({ x, k })] = back[at(turn(x))] = 'e';
        if (strict) return { stone, back };
        Cells pushed = back;
        back[at(low(x))] = back[at(high(x))] = '.';
        pushed[at(low(x))] = 'b', pushed[at(high(x))] = 'r';
        return { stone, back, pushed };
    }
};

int main() {
    bool good = true;
    auto check = [&](int k, int columns, set<int> known, bool expected) {
        for (bool strict : { true, false }) {
            Step step{ k, columns, strict, known, {} };
            bool holds = step.wins(step.start());
            string from;
            for (int x : known) from += (from.empty() ? "n + " : " and n + ") + to_string(columns - x);
            printf("row %d, %s definition: n + %d %s from %s (%zu positions)%s\n", k, strict ? "Selinger's" : "the trainer's",
                columns, holds ? "follows" : "does not follow", from.c_str(), step.seen.size(), holds == expected ? "" : " UNEXPECTED");
            good &= holds == expected;
        }
    };
    check(2, 1, { 1 }, true);
    check(3, 2, { 1, 2 }, true);
    // The test must be able to fail. The argument needs both hypotheses on row 3: Blue may push or yield.
    check(3, 2, { 1 }, false);
    check(3, 2, { 2 }, false);
    return !good;
}
