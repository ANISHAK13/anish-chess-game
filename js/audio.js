const ChessAudio = (() => {
    let ctx = null;
    function init() {
        if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
        if (ctx.state === 'suspended') ctx.resume();
    }
    function tone(freq, dur, type = 'triangle', vol = 0.15, delay = 0) {
        try {
            init();
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = type;
            osc.frequency.setValueAtTime(freq, ctx.currentTime + delay);
            gain.gain.setValueAtTime(vol, ctx.currentTime + delay);
            gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + delay + dur);
            osc.connect(gain); gain.connect(ctx.destination);
            osc.start(ctx.currentTime + delay);
            osc.stop(ctx.currentTime + delay + dur);
        } catch (e) { }
    }
    return {
        move: () => tone(220, 0.06, 'sine', 0.18),
        capture: () => { tone(160, 0.08, 'triangle', 0.25); tone(95, 0.09, 'sine', 0.2, 0.03); },
        check: () => { tone(780, 0.09, 'sine', 0.16); tone(620, 0.12, 'sine', 0.16, 0.08); },
        gameOver: () => { tone(523, 0.12, 'triangle', 0.18, 0); tone(659, 0.12, 'triangle', 0.18, 0.1); tone(784, 0.25, 'triangle', 0.2, 0.2); }
    };
})();