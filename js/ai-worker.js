const VAL = { P: 100, N: 320, B: 330, R: 500, Q: 900, K: 20000 };
const PST = {
    P: [[0, 0, 0, 0, 0, 0, 0, 0], [50, 50, 50, 50, 50, 50, 50, 50], [10, 10, 20, 30, 30, 20, 10, 10], [5, 5, 10, 27, 27, 10, 5, 5], [0, 0, 0, 24, 24, 0, 0, 0], [5, -5, -10, 0, 0, -10, -5, 5], [5, 10, 10, -20, -20, 10, 10, 5], [0, 0, 0, 0, 0, 0, 0, 0]],
    N: [[-50, -40, -30, -30, -30, -30, -40, -50], [-40, -20, 0, 0, 0, 0, -20, -40], [-30, 0, 10, 15, 15, 10, 0, -30], [-30, 5, 15, 20, 20, 15, 5, -30], [-30, 0, 15, 20, 20, 15, 0, -30], [-30, 5, 10, 15, 15, 10, 5, -30], [-40, -20, 0, 5, 5, 0, -20, -40], [-50, -40, -30, -30, -30, -30, -40, -50]],
    B: [[-20, -10, -10, -10, -10, -10, -10, -20], [-10, 0, 0, 0, 0, 0, 0, -10], [-10, 0, 5, 10, 10, 5, 0, -10], [-10, 5, 5, 10, 10, 5, 5, -10], [-10, 0, 10, 10, 10, 10, 0, -10], [-10, 10, 10, 10, 10, 10, 10, -10], [-10, 5, 0, 0, 0, 0, 5, -10], [-20, -10, -10, -10, -10, -10, -10, -20]],
    R: [[0, 0, 0, 0, 0, 0, 0, 0], [5, 10, 10, 10, 10, 10, 10, 5], [-5, 0, 0, 0, 0, 0, 0, -5], [-5, 0, 0, 0, 0, 0, 0, -5], [-5, 0, 0, 0, 0, 0, 0, -5], [-5, 0, 0, 0, 0, 0, 0, -5], [-5, 0, 0, 0, 0, 0, 0, -5], [0, 0, 0, 5, 5, 0, 0, 0]],
    Q: [[-20, -10, -10, -5, -5, -10, -10, -20], [-10, 0, 0, 0, 0, 0, 0, -10], [-10, 0, 5, 5, 5, 5, 0, -10], [-5, 0, 5, 5, 5, 5, 0, -5], [0, 0, 5, 5, 5, 5, 0, -5], [-10, 5, 5, 5, 5, 5, 0, -10], [-10, 0, 5, 0, 0, 0, 0, -10], [-20, -10, -10, -5, -5, -10, -10, -20]],
    K: [[-30, -40, -40, -50, -50, -40, -40, -30], [-30, -40, -40, -50, -50, -40, -40, -30], [-30, -40, -40, -50, -50, -40, -40, -30], [-30, -40, -40, -50, -50, -40, -40, -30], [-20, -30, -30, -40, -40, -30, -30, -20], [-10, -20, -20, -20, -20, -20, -20, -10], [20, 20, 0, 0, 0, 0, 20, 20], [20, 30, 10, 0, 0, 10, 30, 20]]
};

const isW = p => p >= 'A' && p <= 'Z';
const isB = p => p >= 'a' && p <= 'z';
const inB = (r, c) => r >= 0 && r < 8 && c >= 0 && c < 8;

let deadline = 0;
let timeUp = false;
let nodes = 0;

function checkTime() {
    if ((++nodes & 1023) === 0 && performance.now() >= deadline) timeUp = true;
    return timeUp;
}

function isAttacked(b, r, c, byW) {
    const pd = byW ? 1 : -1, ep = byW ? 'P' : 'p';
    if (inB(r + pd, c - 1) && b[r + pd][c - 1] === ep) return true;
    if (inB(r + pd, c + 1) && b[r + pd][c + 1] === ep) return true;
    const kn = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]], en = byW ? 'N' : 'n';
    for (const [dr, dc] of kn) if (inB(r + dr, c + dc) && b[r + dr][c + dc] === en) return true;
    const ek = byW ? 'K' : 'k';
    for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++)
        if ((dr || dc) && inB(r + dr, c + dc) && b[r + dr][c + dc] === ek) return true;
    const er = byW ? 'R' : 'r', eq = byW ? 'Q' : 'q', eb = byW ? 'B' : 'b';
    for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
        let nr = r + dr, nc = c + dc;
        while (inB(nr, nc)) { if (b[nr][nc] !== '.') { if (b[nr][nc] === er || b[nr][nc] === eq) return true; break; } nr += dr; nc += dc; }
    }
    for (const [dr, dc] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) {
        let nr = r + dr, nc = c + dc;
        while (inB(nr, nc)) { if (b[nr][nc] !== '.') { if (b[nr][nc] === eb || b[nr][nc] === eq) return true; break; } nr += dr; nc += dc; }
    }
    return false;
}

function inCheck(b, w) {
    const k = w ? 'K' : 'k';
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) if (b[r][c] === k) return isAttacked(b, r, c, !w);
    return false;
}

function makeM(b, m) {
    m.moved = b[m.fr][m.fc];
    m.cap = m.ep ? b[m.fr][m.tc] : b[m.tr][m.tc];
    b[m.tr][m.tc] = m.promo || m.moved;
    b[m.fr][m.fc] = '.';
    if (m.ep) b[m.fr][m.tc] = '.';
}

function unmakeM(b, m) {
    b[m.fr][m.fc] = m.moved;
    if (m.ep) { b[m.tr][m.tc] = '.'; b[m.fr][m.tc] = m.cap; }
    else b[m.tr][m.tc] = m.cap;
}

function genMoves(b, w, capsOnly) {
    const res = [];
    const add = (fr, fc, tr, tc, promo = null) => {
        const m = { fr, fc, tr, tc, promo, ep: false, castle: 0, score: 0 };
        makeM(b, m);
        if (!inCheck(b, w)) {
            if (m.cap !== '.') m.score = 10 * VAL[m.cap.toUpperCase()] - VAL[m.moved.toUpperCase()];
            if (promo) m.score += 900;
            res.push(m);
        }
        unmakeM(b, m);
    };
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
        const p = b[r][c];
        if (p === '.' || (w ? !isW(p) : !isB(p))) continue;
        const t = p.toUpperCase();
        if (t === 'P') {
            const d = w ? -1 : 1, sr = w ? 6 : 1, pr = w ? 0 : 7;
            if (!capsOnly && inB(r + d, c) && b[r + d][c] === '.') {
                add(r, c, r + d, c, r + d === pr ? (w ? 'Q' : 'q') : null);
                if (r === sr && b[r + 2 * d][c] === '.') add(r, c, r + 2 * d, c);
            }
            for (const dc of [-1, 1]) {
                const nr = r + d, nc = c + dc;
                if (inB(nr, nc) && b[nr][nc] !== '.' && (w ? isB(b[nr][nc]) : isW(b[nr][nc])))
                    add(r, c, nr, nc, nr === pr ? (w ? 'Q' : 'q') : null);
            }
        } else if (t === 'N') {
            for (const [dr, dc] of [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]]) {
                const nr = r + dr, nc = c + dc;
                if (!inB(nr, nc)) continue;
                const cap = b[nr][nc] !== '.' && (w ? isB(b[nr][nc]) : isW(b[nr][nc]));
                if (cap || (!capsOnly && b[nr][nc] === '.')) add(r, c, nr, nc);
            }
        } else if (t === 'K') {
            for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
                if (!dr && !dc) continue;
                const nr = r + dr, nc = c + dc;
                if (!inB(nr, nc)) continue;
                const cap = b[nr][nc] !== '.' && (w ? isB(b[nr][nc]) : isW(b[nr][nc]));
                if (cap || (!capsOnly && b[nr][nc] === '.')) add(r, c, nr, nc);
            }
        } else {
            const dirs = t === 'B' ? [[-1, -1], [-1, 1], [1, -1], [1, 1]] : t === 'R' ? [[-1, 0], [1, 0], [0, -1], [0, 1]] : [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [-1, 1], [1, -1], [1, 1]];
            for (const [dr, dc] of dirs) {
                let nr = r + dr, nc = c + dc;
                while (inB(nr, nc)) {
                    if (b[nr][nc] === '.') { if (!capsOnly) add(r, c, nr, nc); }
                    else { if (w ? isB(b[nr][nc]) : isW(b[nr][nc])) add(r, c, nr, nc); break; }
                    nr += dr; nc += dc;
                }
            }
        }
    }
    res.sort((a, b) => b.score - a.score);
    return res;
}

function evalBoard(b) {
    let s = 0;
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
        const p = b[r][c]; if (p === '.') continue;
        const w = isW(p), pr = w ? r : 7 - r, t = p.toUpperCase();
        s += (w ? 1 : -1) * (VAL[t] + PST[t][pr][c]);
    }
    return s;
}

function quiesce(b, a, bt, w, qd) {
    if (checkTime()) return evalBoard(b);
    const sp = evalBoard(b);
    if (qd >= 2) return sp;
    if (w) { if (sp >= bt) return bt; if (sp > a) a = sp; }
    else { if (sp <= a) return a; if (sp < bt) bt = sp; }

    const caps = genMoves(b, w, true);
    for (const m of caps) {
        makeM(b, m);
        const sc = quiesce(b, a, bt, !w, qd + 1);
        unmakeM(b, m);
        if (timeUp) break;
        if (w) { if (sc >= bt) return bt; if (sc > a) a = sc; }
        else { if (sc <= a) return a; if (sc < bt) bt = sc; }
    }
    return w ? a : bt;
}

function minimax(b, depth, a, bt, w) {
    if (checkTime()) return evalBoard(b);
    const ms = genMoves(b, w, false);
    if (!ms.length) return inCheck(b, w) ? (w ? -100000 - depth : 100000 + depth) : 0;
    if (depth === 0) return quiesce(b, a, bt, w, 0);

    if (w) {
        let maxE = -Infinity;
        for (const m of ms) {
            makeM(b, m);
            const ev = minimax(b, depth - 1, a, bt, false);
            unmakeM(b, m);
            if (timeUp) break;
            if (ev > maxE) maxE = ev;
            if (ev > a) a = ev;
            if (bt <= a) break;
        }
        return maxE;
    } else {
        let minE = Infinity;
        for (const m of ms) {
            makeM(b, m);
            const ev = minimax(b, depth - 1, a, bt, true);
            unmakeM(b, m);
            if (timeUp) break;
            if (ev < minE) minE = ev;
            if (ev < bt) bt = ev;
            if (bt <= a) break;
        }
        return minE;
    }
}

self.onmessage = e => {
    const { board, turn, level, reqId, isHint } = e.data;
    const ms = genMoves(board, turn, false);
    if (!ms.length) { self.postMessage({ best: null, reqId, isHint }); return; }

    // Strict Time Budget (ms) per Level: Beg, Norm, Club, Master, GM
    const budgets = [150, 300, 600, 1000, 1500];
    const maxDepths = [1, 2, 3, 4, 4];
    const noise = level === 0 ? 180 : (level === 1 ? 50 : 0);

    deadline = performance.now() + (budgets[level] || 1000);
    timeUp = false;
    nodes = 0;

    let bestOverall = ms[0];

    // Iterative Deepening: Depth 1 -> maxDepth until time runs out
    for (let d = 1; d <= (maxDepths[level] || 3); d++) {
        let bestThisDepth = ms[0];
        let bestV = turn ? -Infinity : Infinity;

        for (const m of ms) {
            makeM(board, m);
            let v = d === 1 ? evalBoard(board) : minimax(board, d - 1, -Infinity, Infinity, !turn);
            unmakeM(board, m);
            if (timeUp) break;
            if (noise) v += (Math.random() * noise * 2) - noise;
            if (turn ? (v > bestV) : (v < bestV)) { bestV = v; bestThisDepth = m; }
        }

        if (!timeUp) bestOverall = bestThisDepth;
        else break;
    }

    self.postMessage({ best: bestOverall, reqId, isHint });
};