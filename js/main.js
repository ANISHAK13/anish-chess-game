const UNI = { K: '♔', Q: '♕', R: '♖', B: '♗', N: '♘', P: '♙', k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' };
const VAL = { P: 1, N: 3, B: 3, R: 5, Q: 9, K: 0 };
const LVLS = ['Beginner', 'Normal', 'Club', 'Master', 'GM'];
const TIMERS = [0, 300, 600, 900], TNAMES = ['Timer: OFF', 'Timer: 5m', 'Timer: 10m', 'Timer: 15m'];
const THEMES = [
    { n: 'Obsidian', l: '#c3baa8', d: '#4c4844', ll: '#e0c66c', ld: '#94803e', f: '#1b191d', tr: '#e4ba3e' },
    { n: 'Walnut', l: '#ecd6b2', d: '#a8764e', ll: '#f4e276', ld: '#cdaf44', f: '#442a1a', tr: '#d4af37' },
    { n: 'Emerald', l: '#ecefd6', d: '#688e54', ll: '#f2f480', ld: '#aec444', f: '#1e2a22', tr: '#9bcd78' },
    { n: 'Cyber', l: '#d6dee8', d: '#5c728a', ll: '#91d0f2', ld: '#4e94c2', f: '#141a26', tr: '#44c0f0' }
];

// Calibrated 5-Tier Stockfish Engine (Beginner 700 ELO -> GM 3200+ ELO)
const SF_CONFIG = [
    { skill: 0, depth: 1, time: 120, multipv: 6, blunderChance: 0.45 }, // Beginner: relaxed, human-like
    { skill: 3, depth: 3, time: 260, multipv: 3, blunderChance: 0.22 }, // Normal: balanced casual
    { skill: 10, depth: 8, time: 600, multipv: 1, blunderChance: 0.00 }, // Club (~1800 ELO)
    { skill: 16, depth: 12, time: 1000, multipv: 1, blunderChance: 0.00 }, // Master (~2400 ELO)
    { skill: 20, depth: 18, time: 1500, multipv: 1, blunderChance: 0.00 }  // GM (~3200+ ELO)
];

const canvas = document.getElementById('chess-canvas');
const ctx = canvas.getContext('2d');

// Stockfish Engine State
let sfWorker = null;
let sfReady = false;
let sfIsHint = false;
let sfTurnWhite = false;
let searchToken = 0;
let activeToken = 0;
let aiWatchdog = null;
let pvMoves = [];
let mateScore = null;

function safeAudio(fn) {
    try { if (typeof ChessAudio !== 'undefined' && ChessAudio[fn]) ChessAudio[fn](); } catch (e) { }
}

function initStockfish() {
    try {
        sfWorker = new Worker('js/stockfish.js');
        sfWorker.onmessage = e => handleStockfishMsg(e.data);
        sfWorker.onerror = () => { sfWorker = null; sfReady = false; };
        sfWorker.postMessage('uci');
    } catch (e) {
        sfWorker = null;
    }
}

// Core Game State
let board = [], castle = 15, ep = null, whiteTurn = true, halfMove = 0, fullMove = 1;
let gameMode = 1, aiLvl = 1, timerIdx = 0, themeIdx = 0;
let flipped = false, gameOver = false, aiBusy = false;
let sel = null, hover = null, dragging = false, dragPos = { x: 0, y: 0 };
let legalMoves = [], history = [], posHistory = [], lastMove = null, hintMove = null, pendingPromo = null;
let wTime = 0, bTime = 0, tileSize = 64, boardPx = 512;

// 120 FPS Animation States
let anim = null, ripple = null, sparks = [], evalCur = 0, evalDisp = 0;
let lastFrameTime = performance.now(), fpsFrames = 0, fpsTimer = 0;

// Remote Live Config (VS Code Control)
fetch('config.json?t=' + Date.now()).then(r => r.json()).then(cfg => {
    if (cfg.maintenanceMode) {
        const ms = document.getElementById('maint-screen');
        if (ms) { ms.classList.remove('hidden'); document.getElementById('maint-msg').textContent = cfg.maintenanceMessage || 'Under Maintenance'; }
    }
    if (cfg.appTitle) {
        document.getElementById('intro-title').textContent = cfg.appTitle;
        document.getElementById('nav-title').textContent = cfg.appTitle;
    }
    if (cfg.appSubtitle) document.getElementById('intro-sub').textContent = cfg.appSubtitle;
    if (cfg.announcement) {
        const b = document.getElementById('banner');
        if (b) { b.textContent = cfg.announcement; b.classList.remove('hidden'); }
    }
    if (typeof cfg.defaultTheme === 'number') { themeIdx = cfg.defaultTheme % THEMES.length; applyThemeUI(); }
    if (typeof cfg.defaultAiLevel === 'number') { aiLvl = cfg.defaultAiLevel % 5; updateUI(); }
}).catch(() => { });

// Cinematic Intro Particles
const introCanvas = document.getElementById('intro-canvas');
if (introCanvas) introCanvas.style.pointerEvents = 'none';
const ictx = introCanvas ? introCanvas.getContext('2d') : null;
let introActive = !!introCanvas, introParts = [];

function resizeIntro() {
    if (!introCanvas) return;
    introCanvas.width = window.innerWidth;
    introCanvas.height = window.innerHeight;
    introParts = Array.from({ length: 55 }, () => ({
        x: Math.random() * introCanvas.width,
        y: Math.random() * introCanvas.height,
        vy: -(25 + Math.random() * 55),
        s: 1.5 + Math.random() * 2.5
    }));
}
resizeIntro();

function enterArena() {
    if (!introActive) return;
    introActive = false;
    const el = document.getElementById('intro-screen');
    if (el) {
        el.classList.add('fade-out');
        setTimeout(() => el.classList.add('hidden'), 600);
    }
}

const enterBtn = document.getElementById('btn-enter');
if (enterBtn) enterBtn.addEventListener('click', enterArena);

window.addEventListener('keydown', e => {
    if (introActive && (e.code === 'Space' || e.code === 'Enter')) { enterArena(); return; }
    if (introActive || pendingPromo) return;
    if (e.key === 'z' || e.key === 'Z') document.getElementById('btn-undo').click();
    else if (e.key === 'f' || e.key === 'F') document.getElementById('btn-flip').click();
    else if (e.key === 'h' || e.key === 'H') document.getElementById('btn-hint').click();
    else if (e.key === 'r' || e.key === 'R') resetGame();
});

// High-DPI Responsive Board Sizing
function resizeBoard() {
    const isMobile = window.innerWidth <= 860;
    const maxW = isMobile ? window.innerWidth - 64 : Math.min(window.innerWidth - 410, window.innerHeight - 60);
    boardPx = Math.max(280, Math.min(640, Math.floor(maxW / 8) * 8));
    tileSize = boardPx / 8;
    const dpr = window.devicePixelRatio || 1;
    canvas.style.width = boardPx + 'px';
    canvas.style.height = boardPx + 'px';
    canvas.width = Math.floor(boardPx * dpr);
    canvas.height = Math.floor(boardPx * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener('resize', () => { resizeBoard(); if (introActive) resizeIntro(); });

const isW = p => p >= 'A' && p <= 'Z';
const isB = p => p >= 'a' && p <= 'z';
const inB = (r, c) => r >= 0 && r < 8 && c >= 0 && c < 8;

function getPosKey() {
    let fen = '';
    for (let r = 0; r < 8; r++) {
        let empty = 0;
        for (let c = 0; c < 8; c++) {
            if (board[r][c] === '.') empty++;
            else { if (empty) { fen += empty; empty = 0; } fen += board[r][c]; }
        }
        if (empty) fen += empty;
        if (r < 7) fen += '/';
    }
    let cStr = '';
    if (castle & 1) cStr += 'K';
    if (castle & 2) cStr += 'Q';
    if (castle & 4) cStr += 'k';
    if (castle & 8) cStr += 'q';
    const epStr = ep ? (String.fromCharCode(97 + ep.c) + (8 - ep.r)) : '-';
    return `${fen} ${whiteTurn ? 'w' : 'b'} ${cStr || '-'} ${epStr}`;
}

function boardToFEN() {
    return `${getPosKey()} ${halfMove} ${fullMove}`;
}

function isInsufficientMaterial() {
    const pieces = [];
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
        const p = board[r][c];
        if (p !== '.' && p.toUpperCase() !== 'K') pieces.push({ p: p.toUpperCase(), color: (r + c) % 2 });
    }
    if (pieces.length === 0) return true;
    if (pieces.length === 1 && (pieces[0].p === 'B' || pieces[0].p === 'N')) return true;
    if (pieces.length === 2 && pieces[0].p === 'B' && pieces[1].p === 'B' && pieces[0].color === pieces[1].color) return true;
    return false;
}

function isThreefoldRepetition() {
    const cur = getPosKey();
    let count = 0;
    for (const k of posHistory) if (k === cur) count++;
    return count >= 3;
}

function pickFallbackMove(moves) {
    let best = moves[0], bestSc = -999;
    for (const m of moves) {
        let sc = Math.random() * 2.5;
        const t = board[m.tr][m.tc];
        if (t !== '.') sc += VAL[t.toUpperCase()] * 10 - VAL[board[m.fr][m.fc].toUpperCase()];
        if (m.tr >= 2 && m.tr <= 5 && m.tc >= 2 && m.tc <= 5) sc += 1.2;
        if (sc > bestSc) { bestSc = sc; best = m; }
    }
    return best;
}

function askStockfish(isHint) {
    if (!sfWorker) return;
    clearTimeout(aiWatchdog);
    sfIsHint = isHint;
    sfTurnWhite = whiteTurn;
    activeToken = ++searchToken;
    pvMoves = [];
    const cfg = isHint ? SF_CONFIG[4] : SF_CONFIG[aiLvl];

    sfWorker.postMessage('stop');
    sfWorker.postMessage(`setoption name Skill Level value ${cfg.skill}`);
    sfWorker.postMessage(`setoption name MultiPV value ${isHint ? 1 : cfg.multipv}`);
    sfWorker.postMessage(`position fen ${boardToFEN()}`);
    sfWorker.postMessage(`go depth ${cfg.depth} movetime ${cfg.time}`);

    // Crash/Hang Watchdog: AI can never freeze
    if (!isHint) {
        const tok = activeToken;
        aiWatchdog = setTimeout(() => {
            if (tok !== activeToken || !aiBusy || gameOver) return;
            sfWorker.postMessage('stop');
            aiBusy = false;
            document.getElementById('ai-scan').classList.add('hidden');
            if (!whiteTurn && gameMode === 1 && legalMoves.length) executeMove(pickFallbackMove(legalMoves), true);
        }, cfg.time + 2200);
    }
}

function handleStockfishMsg(line) {
    if (typeof line !== 'string') return;
    if (line === 'uciok') { sfReady = true; return; }
    if (activeToken !== searchToken) return;

    const pvMatch = line.match(/multipv (\d+).*?\bpv ([a-h][1-8][a-h][1-8][qrbn]?)/);
    if (pvMatch) {
        const idx = parseInt(pvMatch[1], 10) - 1;
        pvMoves[idx] = pvMatch[2];
    }

    const mateMatch = line.match(/score mate (-?\d+)/);
    if (mateMatch) {
        const m = parseInt(mateMatch[1], 10);
        mateScore = Math.abs(m);
        evalCur = (sfTurnWhite ? (m > 0 ? 15 : -15) : (m > 0 ? -15 : 15));
    } else {
        const cpMatch = line.match(/score cp (-?\d+)/);
        if (cpMatch) {
            mateScore = null;
            const cp = parseInt(cpMatch[1], 10);
            evalCur = (sfTurnWhite ? cp : -cp) / 100;
        }
    }

    const bm = line.match(/^bestmove\s([a-h][1-8])([a-h][1-8])([qrbn])?/);
    if (bm) {
        clearTimeout(aiWatchdog);
        const cfg = sfIsHint ? SF_CONFIG[4] : SF_CONFIG[aiLvl];
        let chosen = bm[0].replace(/^bestmove\s/, '').split(' ')[0];

        // Human-like move selection for Beginner & Normal
        if (!sfIsHint && cfg.multipv > 1 && pvMoves.length > 1) {
            const validPvs = pvMoves.filter(Boolean);
            if (validPvs.length > 1) {
                const useSofter = Math.random() < cfg.blunderChance || aiLvl === 0;
                if (useSofter) {
                    const minIdx = aiLvl === 0 ? Math.min(2, validPvs.length - 1) : 1;
                    const pick = minIdx + Math.floor(Math.random() * (validPvs.length - minIdx));
                    chosen = validPvs[pick] || chosen;
                }
            }
        }

        const uciMatch = chosen.match(/^([a-h][1-8])([a-h][1-8])([qrbn])?/);
        let m = null;
        if (uciMatch) {
            const fc = uciMatch[1].charCodeAt(0) - 97, fr = 8 - parseInt(uciMatch[1][1], 10);
            const tc = uciMatch[2].charCodeAt(0) - 97, tr = 8 - parseInt(uciMatch[2][1], 10);
            const promoChar = uciMatch[3] || null;
            const found = legalMoves.find(x => x.fr === fr && x.fc === fc && x.tr === tr && x.tc === tc);
            if (found) {
                m = { ...found };
                if (promoChar) m.promo = sfTurnWhite ? promoChar.toUpperCase() : promoChar.toLowerCase();
            }
        }
        if (!m && legalMoves.length) m = { ...pickFallbackMove(legalMoves) };

        if (sfIsHint) {
            if (m) hintMove = m;
            return;
        }

        aiBusy = false;
        document.getElementById('ai-scan').classList.add('hidden');
        if (!gameOver && !whiteTurn && gameMode === 1 && m) {
            executeMove(m, true);
        }
    }
}

function isAttacked(r, c, byW) {
    const pd = byW ? 1 : -1, epP = byW ? 'P' : 'p';
    if (inB(r + pd, c - 1) && board[r + pd][c - 1] === epP) return true;
    if (inB(r + pd, c + 1) && board[r + pd][c + 1] === epP) return true;
    const kn = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]], en = byW ? 'N' : 'n';
    for (const [dr, dc] of kn) if (inB(r + dr, c + dc) && board[r + dr][c + dc] === en) return true;
    const ek = byW ? 'K' : 'k';
    for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++)
        if ((dr || dc) && inB(r + dr, c + dc) && board[r + dr][c + dc] === ek) return true;
    const er = byW ? 'R' : 'r', eq = byW ? 'Q' : 'q', eb = byW ? 'B' : 'b';
    for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
        let nr = r + dr, nc = c + dc;
        while (inB(nr, nc)) { if (board[nr][nc] !== '.') { if (board[nr][nc] === er || board[nr][nc] === eq) return true; break; } nr += dr; nc += dc; }
    }
    for (const [dr, dc] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) {
        let nr = r + dr, nc = c + dc;
        while (inB(nr, nc)) { if (board[nr][nc] !== '.') { if (board[nr][nc] === eb || board[nr][nc] === eq) return true; break; } nr += dr; nc += dc; }
    }
    return false;
}

function inCheck(w) {
    const k = w ? 'K' : 'k';
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) if (board[r][c] === k) return isAttacked(r, c, !w);
    return false;
}

function makeM(m) {
    m.prevCastle = castle; m.prevEp = ep; m.prevHalf = halfMove; m.prevFull = fullMove;
    m.moved = board[m.fr][m.fc];
    m.cap = m.ep ? board[m.fr][m.tc] : board[m.tr][m.tc];
    board[m.tr][m.tc] = m.promo || m.moved;
    board[m.fr][m.fc] = '.';
    if (m.ep) board[m.fr][m.tc] = '.';
    if (m.castle === 1) { board[m.fr][5] = board[m.fr][7]; board[m.fr][7] = '.'; }
    if (m.castle === 2) { board[m.fr][3] = board[m.fr][0]; board[m.fr][0] = '.'; }
    ep = (m.moved.toUpperCase() === 'P' && Math.abs(m.tr - m.fr) === 2) ? { r: (m.fr + m.tr) / 2, c: m.fc } : null;
    if (m.moved === 'K') castle &= ~3; if (m.moved === 'k') castle &= ~12;
    if ((m.fr === 7 && m.fc === 7) || (m.tr === 7 && m.tc === 7)) castle &= ~1;
    if ((m.fr === 7 && m.fc === 0) || (m.tr === 7 && m.tc === 0)) castle &= ~2;
    if ((m.fr === 0 && m.fc === 7) || (m.tr === 0 && m.tc === 7)) castle &= ~4;
    if ((m.fr === 0 && m.fc === 0) || (m.tr === 0 && m.tc === 0)) castle &= ~8;
    halfMove = (m.moved.toUpperCase() === 'P' || m.cap !== '.') ? 0 : halfMove + 1;
    if (isB(m.moved)) fullMove++;
}

function unmakeM(m) {
    castle = m.prevCastle; ep = m.prevEp; halfMove = m.prevHalf; fullMove = m.prevFull;
    board[m.fr][m.fc] = m.moved;
    if (m.ep) { board[m.tr][m.tc] = '.'; board[m.fr][m.tc] = m.cap; }
    else board[m.tr][m.tc] = m.cap;
    if (m.castle === 1) { board[m.fr][7] = board[m.fr][5]; board[m.fr][5] = '.'; }
    if (m.castle === 2) { board[m.fr][0] = board[m.fr][3]; board[m.fr][3] = '.'; }
}

function genLegal(w) {
    const res = [];
    const add = (fr, fc, tr, tc, promo = null, isEp = false, isCastle = 0) => {
        const m = { fr, fc, tr, tc, promo, ep: isEp, castle: isCastle };
        makeM(m); if (!inCheck(w)) res.push(m); unmakeM(m);
    };
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
        const p = board[r][c]; if (p === '.' || (w ? !isW(p) : !isB(p))) continue;
        const t = p.toUpperCase();
        if (t === 'P') {
            const d = w ? -1 : 1, sr = w ? 6 : 1, pr = w ? 0 : 7;
            if (inB(r + d, c) && board[r + d][c] === '.') {
                add(r, c, r + d, c, r + d === pr ? (w ? 'Q' : 'q') : null);
                if (r === sr && board[r + 2 * d][c] === '.') add(r, c, r + 2 * d, c);
            }
            for (const dc of [-1, 1]) {
                const nr = r + d, nc = c + dc;
                if (!inB(nr, nc)) continue;
                if (board[nr][nc] !== '.' && (w ? isB(board[nr][nc]) : isW(board[nr][nc])))
                    add(r, c, nr, nc, nr === pr ? (w ? 'Q' : 'q') : null);
                else if (ep && nr === ep.r && nc === ep.c) add(r, c, nr, nc, null, true);
            }
        } else if (t === 'N') {
            for (const [dr, dc] of [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]]) {
                const nr = r + dr, nc = c + dc;
                if (inB(nr, nc) && (board[nr][nc] === '.' || (w ? isB(board[nr][nc]) : isW(board[nr][nc])))) add(r, c, nr, nc);
            }
        } else if (t === 'K') {
            for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
                if (!dr && !dc) continue;
                const nr = r + dr, nc = c + dc;
                if (inB(nr, nc) && (board[nr][nc] === '.' || (w ? isB(board[nr][nc]) : isW(board[nr][nc])))) add(r, c, nr, nc);
            }
            if (!inCheck(w)) {
                const row = w ? 7 : 0;
                if (r === row && c === 4) {
                    if ((castle & (w ? 1 : 4)) && board[row][5] === '.' && board[row][6] === '.' && !isAttacked(row, 5, !w) && !isAttacked(row, 6, !w))
                        add(row, 4, row, 6, null, false, 1);
                    if ((castle & (w ? 2 : 8)) && board[row][1] === '.' && board[row][2] === '.' && board[row][3] === '.' && !isAttacked(row, 3, !w) && !isAttacked(row, 2, !w))
                        add(row, 4, row, 2, null, false, 2);
                }
            }
        } else {
            const dirs = t === 'B' ? [[-1, -1], [-1, 1], [1, -1], [1, 1]] : t === 'R' ? [[-1, 0], [1, 0], [0, -1], [0, 1]] : [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [-1, 1], [1, -1], [1, 1]];
            for (const [dr, dc] of dirs) {
                let nr = r + dr, nc = c + dc;
                while (inB(nr, nc)) {
                    if (board[nr][nc] === '.') add(r, c, nr, nc);
                    else { if (w ? isB(board[nr][nc]) : isW(board[nr][nc])) add(r, c, nr, nc); break; }
                    nr += dr; nc += dc;
                }
            }
        }
    }
    return res;
}

function buildSAN(m, isChk, isMate) {
    if (m.castle === 1) return 'O-O' + (isMate ? '#' : isChk ? '+' : '');
    if (m.castle === 2) return 'O-O-O' + (isMate ? '#' : isChk ? '+' : '');
    const p = m.moved.toUpperCase();
    const fFile = String.fromCharCode(97 + m.fc);
    const tSq = String.fromCharCode(97 + m.tc) + (8 - m.tr);
    const isCap = m.cap !== '.' || m.ep;
    let s = p === 'P' ? (isCap ? fFile + 'x' : '') + tSq : p + (isCap ? 'x' : '') + tSq;
    if (m.promo) s += '=' + m.promo.toUpperCase();
    if (isMate) s += '#';
    else if (isChk) s += '+';
    return s;
}

function calcMaterial() {
    let s = 0;
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
        const p = board[r][c]; if (p === '.') continue;
        s += (isW(p) ? 1 : -1) * VAL[p.toUpperCase()];
    }
    return s;
}

function spawnSparks(r, c) {
    const dr = flipped ? 7 - r : r, dc = flipped ? 7 - c : c;
    const cx = (dc + 0.5) * tileSize, cy = (dr + 0.5) * tileSize;
    for (let i = 0; i < 24; i++) {
        const ang = (Math.PI * 2 * i) / 24, spd = 90 + Math.random() * 140;
        sparks.push({ x: cx, y: cy, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd, life: 1, col: i % 2 ? '#f5c842' : '#ff5252' });
    }
}

function triggerGameOver(txt) {
    gameOver = true;
    safeAudio('gameOver');
    setStatus(txt);
    document.getElementById('gameover-text').textContent = txt;
    document.getElementById('gameover-banner').classList.remove('hidden');
}

function executeMove(m, glide = true) {
    const isCap = board[m.tr][m.tc] !== '.' || m.ep;
    makeM(m);
    whiteTurn = !whiteTurn;
    posHistory.push(getPosKey());
    sel = null; dragging = false; hintMove = null;
    legalMoves = genLegal(whiteTurn);

    const chk = inCheck(whiteTurn);
    const mate = !legalMoves.length && chk;
    m.san = buildSAN(m, chk, mate);
    history.push(m); lastMove = m;

    if (glide) anim = { m, t: 0 }; else anim = null;
    ripple = { r: m.tr, c: m.tc, t: 0 };
    if (isCap) spawnSparks(m.tr, m.tc);
    if (!sfWorker) { mateScore = null; evalCur = calcMaterial(); }

    if (!legalMoves.length) {
        triggerGameOver(chk ? `CHECKMATE! ${whiteTurn ? 'Black' : 'White'} Wins!` : 'STALEMATE! Draw.');
    } else if (isInsufficientMaterial()) {
        triggerGameOver('DRAW! Insufficient Material.');
    } else if (isThreefoldRepetition()) {
        triggerGameOver('DRAW! Threefold Repetition.');
    } else if (halfMove >= 100) {
        triggerGameOver('DRAW! 50-Move Rule.');
    } else if (chk) {
        safeAudio('check'); setStatus(`${whiteTurn ? 'White' : 'Black'} is in CHECK!`);
    } else {
        isCap ? safeAudio('capture') : safeAudio('move');
        setStatus(`${whiteTurn ? 'White' : 'Black'}'s Turn`);
    }

    updateUI();
    if (!gameOver && gameMode === 1 && !whiteTurn) {
        aiBusy = true;
        document.getElementById('ai-scan').classList.remove('hidden');
        setStatus(`Stockfish (${LVLS[aiLvl]}) Thinking...`);
        if (sfWorker) {
            askStockfish(false);
        } else {
            setTimeout(() => {
                aiBusy = false;
                document.getElementById('ai-scan').classList.add('hidden');
                if (!gameOver && legalMoves.length) executeMove({ ...pickFallbackMove(legalMoves) }, true);
            }, 260);
        }
    }
}

// Unified Mouse + Touch Pointer Controls
function getSqFromEvent(e) {
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left, y = e.clientY - rect.top;
    const dc = Math.floor(x / tileSize), dr = Math.floor(y / tileSize);
    if (dc < 0 || dc > 7 || dr < 0 || dr > 7) return null;
    return { r: flipped ? 7 - dr : dr, c: flipped ? 7 - dc : dc, x, y };
}

function tryPlay(fr, fc, tr, tc, glide) {
    const found = legalMoves.find(x => x.fr === fr && x.fc === fc && x.tr === tr && x.tc === tc);
    if (!found) return false;
    const m = { ...found };
    if (m.promo) {
        pendingPromo = m;
        const box = document.getElementById('promo-choices'); box.innerHTML = '';
        ['Q', 'R', 'B', 'N'].forEach(ch => {
            const btn = document.createElement('button');
            btn.className = 'promo-btn';
            btn.textContent = UNI[whiteTurn ? ch : ch.toLowerCase()];
            btn.onclick = () => {
                pendingPromo.promo = whiteTurn ? ch : ch.toLowerCase();
                document.getElementById('promo-modal').classList.add('hidden');
                executeMove(pendingPromo, true); pendingPromo = null;
            };
            box.appendChild(btn);
        });
        document.getElementById('promo-modal').classList.remove('hidden');
    } else executeMove(m, glide);
    return true;
}

canvas.addEventListener('pointerdown', e => {
    if (gameOver || aiBusy || pendingPromo || (gameMode === 1 && !whiteTurn)) return;
    const sq = getSqFromEvent(e); if (!sq) return;
    if (sel && tryPlay(sel.r, sel.c, sq.r, sq.c, true)) return;
    const p = board[sq.r][sq.c];
    if ((whiteTurn && isW(p)) || (!whiteTurn && isB(p))) {
        sel = { r: sq.r, c: sq.c }; dragging = true; dragPos = { x: sq.x, y: sq.y };
        canvas.setPointerCapture(e.pointerId);
    } else sel = null;
});

canvas.addEventListener('pointermove', e => {
    const sq = getSqFromEvent(e);
    hover = sq ? { r: sq.r, c: sq.c } : null;
    if (dragging) {
        const rect = canvas.getBoundingClientRect();
        dragPos = { x: e.clientX - rect.left, y: e.clientY - rect.top };
    }
});

canvas.addEventListener('pointerup', e => {
    if (!dragging) return;
    dragging = false;
    const sq = getSqFromEvent(e);
    if (sq && sel && (sq.r !== sel.r || sq.c !== sel.c)) tryPlay(sel.r, sel.c, sq.r, sq.c, false);
});

// ================= 120 FPS RENDER LOOP =================
function drawPiece(p, x, y, lift = 0) {
    ctx.font = `${Math.floor(tileSize * 0.74)}px "Segoe UI Symbol", "Apple Color Emoji", serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.fillText(UNI[p], x + 2 + lift * 0.3, y + 4 + lift * 0.5);
    ctx.fillStyle = isW(p) ? '#fffdf5' : '#14171f';
    ctx.strokeStyle = isW(p) ? '#3a3530' : '#7b8499';
    ctx.lineWidth = 1.25;
    ctx.strokeText(UNI[p], x, y - lift);
    ctx.fillText(UNI[p], x, y - lift);
}

function loop(now) {
    const dt = Math.min(0.05, (now - lastFrameTime) / 1000);
    lastFrameTime = now;

    fpsFrames++; fpsTimer += dt;
    if (fpsTimer >= 0.5) {
        const fb = document.getElementById('fps-badge');
        if (fb) fb.textContent = Math.round(fpsFrames / fpsTimer) + ' FPS';
        fpsFrames = 0; fpsTimer = 0;
    }

    if (introActive && ictx) {
        ictx.clearRect(0, 0, introCanvas.width, introCanvas.height);
        ictx.fillStyle = 'rgba(245, 200, 66, 0.7)';
        for (const p of introParts) {
            p.y += p.vy * dt;
            if (p.y < 0) { p.y = introCanvas.height; p.x = Math.random() * introCanvas.width; }
            ictx.beginPath(); ictx.arc(p.x, p.y, p.s, 0, Math.PI * 2); ictx.fill();
        }
    }

    // Smooth Grandmaster Evaluation Bar
    if (Math.abs(evalCur - evalDisp) > 0.01) {
        evalDisp += (evalCur - evalDisp) * Math.min(1, dt * 8);
        const pct = Math.max(5, Math.min(95, 50 + evalDisp * 5));
        document.getElementById('eval-fill').style.height = pct + '%';
        document.getElementById('eval-text').textContent = mateScore !== null ? `M${mateScore}` : Math.abs(evalDisp).toFixed(1);
    }

    const th = THEMES[themeIdx];
    const coordFont = `600 ${Math.max(9, Math.floor(tileSize * 0.16))}px system-ui, sans-serif`;

    for (let dr = 0; dr < 8; dr++) {
        for (let dc = 0; dc < 8; dc++) {
            const r = flipped ? 7 - dr : dr, c = flipped ? 7 - dc : dc;
            const isL = (r + c) % 2 === 0;
            let col = isL ? th.l : th.d;
            if (lastMove && ((r === lastMove.fr && c === lastMove.fc) || (r === lastMove.tr && c === lastMove.tc))) col = isL ? th.ll : th.ld;
            if (hintMove && ((r === hintMove.fr && c === hintMove.fc) || (r === hintMove.tr && c === hintMove.tc))) col = '#45c3eb';
            if (sel && sel.r === r && sel.c === c) col = '#bace30';
            if ((board[r][c] === 'K' && inCheck(true)) || (board[r][c] === 'k' && inCheck(false))) {
                const pulse = Math.floor(22 * Math.sin(now * 0.01));
                col = `rgb(${220 + pulse}, 44, 48)`;
            }
            const x = dc * tileSize, y = dr * tileSize;
            ctx.fillStyle = col;
            ctx.fillRect(x, y, tileSize, tileSize);

            // Pro Board Coordinates (Rank 1-8 & File a-h)
            if (dc === 0) {
                ctx.font = coordFont; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
                ctx.fillStyle = isL ? th.d : th.l;
                ctx.fillText(String(8 - r), x + 3, y + 3);
            }
            if (dr === 7) {
                ctx.font = coordFont; ctx.textAlign = 'right'; ctx.textBaseline = 'bottom';
                ctx.fillStyle = isL ? th.d : th.l;
                ctx.fillText(String.fromCharCode(97 + c), x + tileSize - 3, y + tileSize - 2);
            }

            if (hover && hover.r === r && hover.c === c && !gameOver) {
                ctx.strokeStyle = 'rgba(245,200,66,0.85)'; ctx.lineWidth = 2;
                ctx.strokeRect(x + 1, y + 1, tileSize - 2, tileSize - 2);
            }

            if (anim && r === anim.m.tr && c === anim.m.tc) continue;
            if (dragging && sel && r === sel.r && c === sel.c) continue;
            if (board[r][c] !== '.') drawPiece(board[r][c], x + tileSize / 2, y + tileSize / 2);
        }
    }

    if (ripple) {
        ripple.t += dt * 3.2;
        if (ripple.t >= 1) ripple = null;
        else {
            const dr = flipped ? 7 - ripple.r : ripple.r, dc = flipped ? 7 - ripple.c : ripple.c;
            ctx.strokeStyle = `rgba(245,200,66,${1 - ripple.t})`; ctx.lineWidth = 2.5;
            ctx.beginPath(); ctx.arc((dc + 0.5) * tileSize, (dr + 0.5) * tileSize, 10 + ripple.t * tileSize * 0.45, 0, Math.PI * 2); ctx.stroke();
        }
    }

    if (sel) {
        for (const m of legalMoves) {
            if (m.fr !== sel.r || m.fc !== sel.c) continue;
            const dr = flipped ? 7 - m.tr : m.tr, dc = flipped ? 7 - m.tc : m.tc;
            const cx = (dc + 0.5) * tileSize, cy = (dr + 0.5) * tileSize;
            ctx.beginPath();
            if (board[m.tr][m.tc] === '.' && !m.ep) {
                ctx.fillStyle = 'rgba(0,0,0,0.32)'; ctx.arc(cx, cy, tileSize * 0.14, 0, Math.PI * 2); ctx.fill();
            } else {
                ctx.strokeStyle = 'rgba(245,200,66,0.92)'; ctx.lineWidth = 3.5;
                ctx.arc(cx, cy, tileSize * 0.42, 0, Math.PI * 2); ctx.stroke();
            }
        }
    }

    if (anim) {
        anim.t += dt * 6.5;
        if (anim.t >= 1) anim = null;
        else {
            const e = 1 - Math.pow(1 - anim.t, 3);
            const sfr = flipped ? 7 - anim.m.fr : anim.m.fr, sfc = flipped ? 7 - anim.m.fc : anim.m.fc;
            const str = flipped ? 7 - anim.m.tr : anim.m.tr, stc = flipped ? 7 - anim.m.tc : anim.m.tc;
            const x = (sfc + (stc - sfc) * e + 0.5) * tileSize;
            const y = (sfr + (str - sfr) * e + 0.5) * tileSize;
            drawPiece(board[anim.m.tr][anim.m.tc], x, y, Math.sin(anim.t * Math.PI) * 14);
        }
    }

    if (dragging && sel && board[sel.r][sel.c] !== '.') drawPiece(board[sel.r][sel.c], dragPos.x, dragPos.y, 10);

    for (let i = sparks.length - 1; i >= 0; i--) {
        const s = sparks[i];
        s.x += s.vx * dt; s.y += s.vy * dt; s.life -= dt * 2.4;
        if (s.life <= 0) { sparks.splice(i, 1); continue; }
        ctx.fillStyle = s.col; ctx.globalAlpha = s.life;
        ctx.beginPath(); ctx.arc(s.x, s.y, 3 * s.life, 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = 1;
    }

    requestAnimationFrame(loop);
}

// UI Helpers & Controls
function setStatus(s) { document.getElementById('status-text').textContent = s; }
const fmt = s => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;

function applyThemeUI() {
    const th = THEMES[themeIdx];
    document.getElementById('canvas-frame').style.background = th.f;
    document.getElementById('canvas-frame').style.borderColor = th.tr;
    document.getElementById('btn-theme').textContent = th.n;
}

function updateUI() {
    document.getElementById('card-w').classList.toggle('active', whiteTurn);
    document.getElementById('card-b').classList.toggle('active', !whiteTurn);
    document.getElementById('btn-mode').textContent = gameMode === 1 ? 'Mode: vs AI' : 'Mode: 2P';
    const lvlBtn = document.getElementById('btn-lvl');
    lvlBtn.textContent = 'Lvl: ' + LVLS[aiLvl];
    lvlBtn.className = `btn lvl-${aiLvl}`;
    document.getElementById('lbl-b').textContent = gameMode === 1 ? `BLACK (${LVLS[aiLvl]})` : 'BLACK PLAYER';
    document.getElementById('btn-timer').textContent = TNAMES[timerIdx];
    document.getElementById('clk-w').textContent = timerIdx === 0 ? '--:--' : fmt(wTime);
    document.getElementById('clk-b').textContent = timerIdx === 0 ? '--:--' : fmt(bTime);

    let wCap = '', bCap = '';
    for (const m of history) if (m.cap !== '.') { if (isB(m.cap)) wCap += UNI[m.cap]; else bCap += UNI[m.cap]; }
    document.getElementById('cap-w').textContent = wCap;
    document.getElementById('cap-b').textContent = bCap;
    const adv = calcMaterial();
    document.getElementById('adv-w').textContent = adv > 0 ? `+${adv}` : '';
    document.getElementById('adv-b').textContent = adv < 0 ? `+${-adv}` : '';

    const hl = document.getElementById('hist-list');
    hl.innerHTML = history.map((m, i) => `<div>${i + 1}. ${m.san || (String.fromCharCode(97 + m.fc) + (8 - m.fr) + '-' + String.fromCharCode(97 + m.tc) + (8 - m.tr))}</div>`).join('');
    hl.scrollTop = hl.scrollHeight;
}

function resetGame() {
    clearTimeout(aiWatchdog);
    searchToken++;
    if (sfWorker) sfWorker.postMessage('stop');
    board = ["rnbqkbnr", "pppppppp", "........", "........", "........", "........", "PPPPPPPP", "RNBQKBNR"].map(r => r.split(''));
    castle = 15; ep = null; whiteTurn = true; halfMove = 0; fullMove = 1;
    gameOver = false; aiBusy = false; mateScore = null;
    sel = null; dragging = false; history = []; posHistory = [getPosKey()];
    lastMove = null; hintMove = null; anim = null; pendingPromo = null;
    wTime = bTime = TIMERS[timerIdx]; evalCur = evalDisp = 0;
    document.getElementById('eval-fill').style.height = '50%';
    document.getElementById('eval-text').textContent = '0.0';
    document.getElementById('gameover-banner').classList.add('hidden');
    document.getElementById('promo-modal').classList.add('hidden');
    document.getElementById('ai-scan').classList.add('hidden');
    legalMoves = genLegal(true);
    setStatus("White's Turn");
    applyThemeUI(); updateUI();
}
window.resetGame = resetGame;

document.getElementById('btn-mode').onclick = () => { gameMode = gameMode === 1 ? 2 : 1; resetGame(); };
document.getElementById('btn-lvl').onclick = () => { aiLvl = (aiLvl + 1) % 5; updateUI(); };
document.getElementById('btn-timer').onclick = () => { timerIdx = (timerIdx + 1) % 4; wTime = bTime = TIMERS[timerIdx]; updateUI(); };
document.getElementById('btn-theme').onclick = () => { themeIdx = (themeIdx + 1) % THEMES.length; applyThemeUI(); };
document.getElementById('btn-flip').onclick = () => { flipped = !flipped; };
document.getElementById('btn-reset').onclick = resetGame;
document.getElementById('btn-hint').onclick = () => {
    if (gameOver || aiBusy || !legalMoves.length) return;
    if (sfWorker) askStockfish(true);
    else hintMove = pickFallbackMove(legalMoves);
};
document.getElementById('btn-undo').onclick = () => {
    if (!history.length || aiBusy) return;
    clearTimeout(aiWatchdog);
    searchToken++;
    const steps = (gameMode === 1 && whiteTurn && history.length >= 2) ? 2 : 1;
    for (let i = 0; i < steps && history.length; i++) {
        unmakeM(history.pop());
        posHistory.pop();
        whiteTurn = !whiteTurn;
    }
    lastMove = history.length ? history[history.length - 1] : null;
    gameOver = false; sel = null; hintMove = null; mateScore = null;
    document.getElementById('gameover-banner').classList.add('hidden');
    legalMoves = genLegal(whiteTurn);
    evalCur = calcMaterial();
    setStatus(`${whiteTurn ? 'White' : 'Black'}'s Turn`);
    updateUI();
};

setInterval(() => {
    if (timerIdx > 0 && !gameOver && history.length > 0 && !pendingPromo) {
        if (whiteTurn) { if (--wTime <= 0) triggerGameOver('TIME OUT! Black Wins!'); }
        else { if (--bTime <= 0) triggerGameOver('TIME OUT! White Wins!'); }
        updateUI();
    }
}, 1000);

initStockfish();
resizeBoard();
resetGame();
requestAnimationFrame(loop);