
// GAME CONSTANTS
const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');

let width, height;
// Camera
let cameraY = 0;
let targetCameraY = 0;
let shakeTimer = 0;

// Game State
let gameState = 'MENU'; // MENU, AIMING, FLYING, GAMEOVER, GROUNDED, PAUSED
let isPaused = false;
let gameTime = 0;
let score = 0;
let lives = 3;
let basketStreak = 0;
let isPerfectStreak = 0;

// Objects
let ball = {
    x: 0, y: 0, r: 18,
    vx: 0, vy: 0, rot: 0,
    rimHit: false, stuckTimer: 0,
    trail: []
};
let shotTimer = 0;
let shotMaxTime = 0;
let fireballTimer = 0;
let magnetTimer = 0;
let coins = [];
let deadBalls = [];
let hoops = [];
let obstacles = [];
let particles = [];
let shockwaves = [];
let windForce = 0;
let lastSafeHoop = null;

let stars = [];
let bokehOrbs = [];

// Drag Input
let drag = { active: false, startX: 0, startY: 0, x: 0, y: 0 };
const uiLayer = document.getElementById('ui-layer');
const scoreEl = document.getElementById('score');
const livesEl = document.getElementById('lives');
const startBtn = document.getElementById('start-btn');
const restartBtn = document.getElementById('restart-btn');
const gameOverEl = document.getElementById('game-over-screen');
const finalScoreEl = document.getElementById('final-score');
const bestEl = document.getElementById('best');
const statusContainer = document.getElementById('status-container');
const pauseBtn = document.getElementById('pause-btn');
const pauseOverlay = document.getElementById('pause-overlay');
const resumeBtn = document.getElementById('resume-btn');
const quitBtn = document.getElementById('quit-btn');

// Feature Flags (Level Progression)
let seenFeatures = {
    wave: false,
    blockers: false,
    small: false
};

// --- PREDICTION ---
function simulateTrajectory(startVx, startVy) {
    // Clone ball state
    let simBall = { x: ball.x, y: ball.y, r: ball.r, vx: startVx, vy: startVy };
    let steps = 90; // Simulate 1.5 seconds approx

    for (let i = 0; i < steps; i++) {
        simBall.vy += 0.45; // Gravity
        simBall.x += simBall.vx;
        simBall.y += simBall.vy;

        // Walls
        if (simBall.x < simBall.r) { simBall.x = simBall.r; simBall.vx *= -0.7; }
        if (simBall.x > width - simBall.r) { simBall.x = width - simBall.r; simBall.vx *= -0.7; }

        // Floor (Fail condition usually, but maybe it bounces into hoop? limit bounces?)
        // Let's assume hitting floor is a fail for "clean" aim line, or simulate it. 
        // For now, let's keep it simple: wall bounces allowed.

        // Check Hoops
        for (let h of hoops) {
            if (h.scored) continue;
            let rimL = h.x - h.w / 2;
            let rimR = h.x + h.w / 2;

            // Simple Box/Circle check for Rim collision? 
            // To be accurate, we'd need resolveCircleCollision logic, but that modifies velocity.
            // We just need to know if it enters the "Success Zone".

            // Success Zone Logic (copied from update)
            if (simBall.vy > 0 &&
                simBall.x > rimL + 5 && simBall.x < rimR - 5 && // Bit tighter for prediction
                simBall.y > h.y && simBall.y < h.y + 20) {
                return true;
            }
        }
    }
    return false;
}

// --- CORE FUNCTIONS ---

const THEME = {
    bg: '#0f0f1a',
    ball: '#ff9500',
    ballFire: '#ff3300',
    hoop: '#aaaaaa',
    net: '#ffffff',
    rim: '#ff4400',
    rimDark: '#a12b00',
    star: '#ffffff',
    obstacle: '#ff0055',
    blocker: '#ffcc00',
    backboard: 'rgba(255, 255, 255, 0.15)', // Glass effect
    backboardBorder: 'rgba(255, 255, 255, 0.5)',
    traj: 'rgba(255, 255, 255, 0.4)'
};

function resize() {
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = width;
    canvas.height = height;
    if (stars.length === 0) initStars();
}

function initStars() {
    stars = [];
    for (let i = 0; i < 80; i++) {
        stars.push({
            x: Math.random() * width,
            y: Math.random() * height,
            size: Math.random() * 2 + 0.5,
            speed: Math.random() * 0.2,
            twinkle: Math.random() * 0.05,
            baseAlpha: 0.25 + Math.random() * 0.65,
            alpha: 1
        });
    }
    bokehOrbs = [];
    const orbColors = ['rgba(0, 242, 255, 0.09)', 'rgba(255, 45, 117, 0.08)', 'rgba(255, 149, 0, 0.08)'];
    for (let i = 0; i < 10; i++) {
        bokehOrbs.push({
            x: Math.random() * width,
            y: Math.random() * height,
            r: 45 + Math.random() * 85,
            vx: (Math.random() - 0.5) * 0.25,
            vy: (Math.random() - 0.5) * 0.25,
            color: orbColors[i % orbColors.length]
        });
    }
}

function spawnShockwave(x, y, color, maxRadius) {
    shockwaves.push({
        x: x,
        y: y,
        r: 8,
        maxR: maxRadius || 85,
        alpha: 0.9,
        color: color || '#00f2ff'
    });
}

function spawnParticles(x, y, count, color) {
    if (count >= 12) {
        spawnShockwave(x, y, color, count >= 25 ? 110 : 75);
    }
    for (let i = 0; i < count; i++) {
        particles.push({
            x: x, y: y,
            vx: (Math.random() - 0.5) * 10,
            vy: (Math.random() - 0.5) * 10 - 1.5,
            life: 1.0,
            color: color || '#fff',
            size: Math.random() * 4 + 1.5
        });
    }
}

function showFloatingText(text, x, y, color) {
    const el = document.createElement('div');
    el.className = 'pop-text';
    el.innerText = text;
    if (color) el.style.color = color;
    // Helper to project world Y to screen Y roughly
    const screenY = y - cameraY;
    let screenX = Math.max(50, Math.min(width - 50, x));
    el.style.left = screenX + 'px';
    el.style.top = screenY + 'px';
    uiLayer.appendChild(el);
    setTimeout(() => el.remove(), 1000);
}

function showWarning(text, color) {
    const el = document.createElement('div');
    el.className = 'warning-alert';
    el.innerText = text;
    if (color) el.style.color = color;
    uiLayer.appendChild(el);
    setTimeout(() => el.remove(), 4000);
    audioManager.playTone(100, 'sawtooth', 0.5, 0.05); // Alarm sound
}

function updateLivesUI() {
    livesEl.innerText = "❤ x" + lives;
}

function updateBestScore() {
    let hs = localStorage.getItem('dunk_hs') || 0;
    bestEl.innerText = 'RECORD: ' + hs;
}

function addNextHoop() {
    let lastHoop = hoops[hoops.length - 1];
    let newY = lastHoop.y - (height * 0.4);
    let side = Math.random() > 0.5 ? 1 : -1;

    if (score > 3 && Math.random() > 0.5) {
        obstacles.push(createObstacle(newY));
    }
    setWind();

    hoops.push(createHoop(newY, side));

    // Cleanup old hoops
    if (hoops.length > 5) {
        hoops.shift();
    }
    if (obstacles.length > 5) {
        obstacles.shift();
    }

    // Spawn Coins
    if (score > 5 && Math.random() < 0.2) {
        coins.push(createCoin(newY));
        if (coins.length > 5) coins.shift();
    }
}

function resetBall(hoop) {
    ball.x = hoop.x;
    ball.y = hoop.y - ball.r - 5;
    ball.vx = 0;
    ball.vy = 0;
    ball.rimHit = false;
    ball.rimHit = false;
    ball.stuckTimer = 0;
    ball.trail = [];
    gameState = 'AIMING';

    // Shot Clock Logic
    if (score >= 30) {
        shotMaxTime = 60 * 8; // Always 8 seconds
        shotTimer = shotMaxTime;
    } else {
        shotTimer = 0;
    }
}

function gameOver() {
    gameState = 'GAMEOVER';
    finalScoreEl.innerText = score;
    gameOverEl.classList.remove('hidden');
    gameOverEl.classList.add('active'); // Make visible
    // Save high score
    let hs = localStorage.getItem('dunk_hs') || 0;
    if (score > hs) localStorage.setItem('dunk_hs', score);
    updateBestScore();
    audioManager.playGameOver();

    // Show Save Score UI (if loaded)
    if (window.initLeaderboardSave) {
        window.initLeaderboardSave(score);
    }
}

function startGame() {
    canvas.className = 'bg-theme-0'; // Reset Theme
    audioManager.init(); // Initialize audio context on user interaction
    lives = 3;
    maxLives = 7; // NEW: Dynamic Max Lives
    score = 0;
    basketStreak = 0;
    isPerfectStreak = 0;
    fireballTimer = 0;
    magnetTimer = 0;
    updateLivesUI(); // Use function to set initial text
    scoreEl.innerText = score;
    gameOverEl.classList.add('hidden');
    gameOverEl.classList.remove('active'); // Reset state
    const startScreenEl = document.getElementById('start-screen');
    if (startScreenEl) {
        startScreenEl.classList.remove('active'); // Fade out start screen
        setTimeout(() => startScreenEl.classList.add('hidden'), 500); // Hide after fade
    }

    isPaused = false;
    pauseOverlay.classList.add('hidden');
    pauseOverlay.classList.remove('active');

    hoops = [];
    obstacles = [];
    deadBalls = [];
    particles = [];
    shockwaves = [];
    coins = [];
    windForce = 0;
    cameraY = 0;
    targetCameraY = 0;
    targetCameraY = 0;
    seenFeatures = { wave: false, blockers: false, small: false, shield: false };

    // Initial Hoops

    // Initial Hoops
    hoops.push(createHoop(height - 200, 1));
    hoops.push(createHoop(height - 200 - (height * 0.4), -1));
    hoops[0].scored = true; // Start in first hoop

    resetBall(hoops[0]);
    lastSafeHoop = hoops[0];
}

function shakeScreen(amount) {
    shakeTimer = amount;
}

function resetLevel() {
    // Reset to last safe hoop or restart logic?
    // Actually, game rules: if lives > 0, retry from current safe hoop.
    // If lives lost but game continues:
    // The ball is already respawned in update logic.
}

function createHoop(y, side) {
    let xPos = (side === 1) ? width - 100 : 100;
    let hoopWidth = 90;
    let movementType = 'STATIC';
    let moveSpeedX = 0;
    let moveSpeedY = 0;
    let blockers = [];

    // Difficulty scaling
    if (score > 5) {
        if (Math.random() > 0.7) {
            movementType = 'HORIZONTAL';
            moveSpeedX = (Math.random() + 0.5) * (score > 20 ? 3 : 1.5);
        }
    }
    if (score > 15) {
        if (Math.random() > 0.8) {
            movementType = 'WAVE';
            moveSpeedY = 0.05;
            moveSpeedX = 2;
            if (!seenFeatures.wave) {
                seenFeatures.wave = true;
                showFloatingText("CANESTRI ONDULATI!", width / 2, y + 100, '#00ffff');
            }
        }
    }
    // Smaller Hoops
    if (score > 25 && Math.random() > 0.8) {
        hoopWidth = 80;
        if (!seenFeatures.small) {
            seenFeatures.small = true;
            showWarning("CERCHI STRETTI", "#ff9500");
        }
    }

    // Lvl 4: Blockers
    if (score > 10 && Math.random() < Math.min(0.8, (score - 10) * 0.05)) {
        let count = (score > 25 && Math.random() > 0.5) ? 2 : 1;
        for (let i = 0; i < count; i++) {
            blockers.push({
                angle: (Math.PI * 2 * i) / count,
                speed: 0.03 + (Math.random() * 0.02),
                dist: 70,
                r: 8
            });
        }
        if (!seenFeatures.blockers) {
            seenFeatures.blockers = true;
            showWarning("DRONI DIFENSIVI", "#ff0044");
        }
    }

    // TIER: MASTER (Score > 500) - Orbital Shields
    let shield = null;
    if (score > 500 && Math.random() > 0.5) {
        shield = {
            angle: Math.random() * Math.PI * 2,
            speed: (Math.random() > 0.5 ? 1 : -1) * (0.02 + Math.random() * 0.02),
            dist: 65,
            arc: Math.PI / 1.5, // 120 degrees coverage
            active: true
        };
        if (!seenFeatures.shield) {
            seenFeatures.shield = true; // Need to add this to seenFeatures init
            showWarning("SCUDI ORBITALI", "#00ffcc");
        }
    }

    // Net Physics (Verlet)
    let net = { nodes: [], constraints: [] };
    let netWidth = 60; // Top width of net
    let netHeight = 70;
    let netCols = 5;
    let netRows = 6;

    // Init Nodes
    for (let r = 0; r < netRows; r++) {
        for (let c = 0; c < netCols; c++) {
            let px = xPos - (netWidth / 2) + (c * (netWidth / (netCols - 1)));
            let py = y + (r * (netHeight / (netRows - 1)));
            let pinned = (r === 0);
            net.nodes.push({
                x: px, y: py, oldX: px, oldY: py,
                pinned: pinned
            });
        }
    }
    // Init Constraints (Horizontal & Vertical)
    for (let r = 0; r < netRows; r++) {
        for (let c = 0; c < netCols; c++) {
            let idx = r * netCols + c;
            if (c < netCols - 1) { // Horizontal
                net.constraints.push({ p1: idx, p2: idx + 1, len: netWidth / (netCols - 1) });
            }
            if (r < netRows - 1) { // Vertical
                net.constraints.push({ p1: idx, p2: idx + netCols, len: netHeight / (netRows - 1) });
            }
        }
    }

    return {
        x: xPos,
        y: y,
        w: hoopWidth,
        scored: false,
        side: side,
        startX: xPos,
        startY: y,
        movementType: movementType,
        moveSpeedX: moveSpeedX,
        moveSpeedY: moveSpeedY,
        swish: 0,
        net: net,
        blockers: blockers,
        shield: shield,
        timeOffset: Math.random() * 100
    };
}

function createCoin(y) {
    let rand = Math.random();
    let type = 'GOLD';
    let vy = 0;

    if (rand > 0.66) {
        type = 'MALUS'; // 33% Malus
        vy = 0.5; // Falls slowly
    } else if (rand > 0.33) {
        type = 'STAR'; // 33% Star
    }
    // else 33% Gold

    return {
        x: (Math.random() * (width - 100)) + 50,
        y: y - 100 - (Math.random() * 100),
        r: 15,
        type: type,
        vy: vy,
        angle: 0
    };
}

function createObstacle(y) {
    return {
        x: width / 2 - 40,
        y: y - 180,
        w: 80,
        h: 15,
        vx: Math.random() > 0.5 ? 2.5 : -2.5,
        type: 'moving_horiz'
    };
}

function setWind() {
    if (score > 8 && Math.random() > 0.6) {
        windForce = (Math.random() - 0.5) * 0.08;
        // Visuals handled in updateStatus now
    } else {
        windForce = 0;
    }
}

// --- COLLISION ---
function resolveCircleCollision(targetX, targetY, radiusCheck) {
    let dx = ball.x - targetX;
    let dy = ball.y - targetY;
    let dist = Math.hypot(dx, dy);

    if (dist < ball.r + radiusCheck) {
        let nx = dx / dist;
        let ny = dy / dist;
        let penetration = (ball.r + radiusCheck) - dist;
        ball.x += nx * penetration;
        ball.y += ny * penetration;
        let dot = ball.vx * nx + ball.vy * ny;
        ball.vx = (ball.vx - 2 * dot * nx) * 0.65;
        ball.vy = (ball.vy - 2 * dot * ny) * 0.65;
        return true;
    }
    return false;
}

function resolveRectCollision(obs) {
    let closestX = Math.max(obs.x, Math.min(ball.x, obs.x + obs.w));
    let closestY = Math.max(obs.y, Math.min(ball.y, obs.y + obs.h));
    let dx = ball.x - closestX;
    let dy = ball.y - closestY;
    let dist = Math.hypot(dx, dy);

    if (dist < ball.r) {
        let nx, ny;
        if (dist === 0) { nx = 0; ny = -1; dist = 0.01; }
        else { nx = dx / dist; ny = dy / dist; }
        let penetration = ball.r - dist;
        ball.x += nx * penetration;
        ball.y += ny * penetration;
        let dot = ball.vx * nx + ball.vy * ny;
        ball.vx = (ball.vx - 2 * dot * nx) * 0.8;
        ball.vy = (ball.vy - 2 * dot * ny) * 0.8;
        return true;
    }
    return false;
}

function resolveBallCollision(b1, b2) {
    let dx = b2.x - b1.x;
    let dy = b2.y - b1.y;
    let dist = Math.hypot(dx, dy);

    if (dist < b1.r + b2.r) {
        // Collision!
        let nx = dx / dist;
        let ny = dy / dist;
        let penetration = (b1.r + b2.r) - dist;

        // Separate (Positional Correction)
        let percent = 0.8;
        let slop = 0.01;
        let correction = Math.max(penetration - slop, 0) / (1 + 1) * percent;

        b1.x -= nx * correction;
        b1.y -= ny * correction;
        b2.x += nx * correction;
        b2.y += ny * correction;

        // Velocity Resolution (Impulse)
        let rvx = b2.vx - b1.vx;
        let rvy = b2.vy - b1.vy;
        let velAlongNormal = rvx * nx + rvy * ny;

        // If separating, do nothing
        if (velAlongNormal > 0) return;

        // Restitution (Bounce)
        // If slow, no bounce (stacking)
        let e = 0.7;
        if (velAlongNormal > -1) e = 0;

        let j = -(1 + e) * velAlongNormal;
        j /= 2;

        let impulseX = j * nx;
        let impulseY = j * ny;

        b1.vx -= impulseX;
        b1.vy -= impulseY;
        b2.vx += impulseX;
        b2.vy += impulseY;

        // Friction (Tangent)
        let tx = -ny;
        let ty = nx;
        let dpTan = rvx * tx + rvy * ty;
        let mu = 0.1;

        let ft = -dpTan * mu;
        b1.vx -= tx * ft;
        b1.vy -= ty * ft;
        b2.vx += tx * ft;
        b2.vy += ty * ft;

        // Sound based on impact force
        if (Math.abs(velAlongNormal) > 1) {
            audioManager.playFloorBounce(Math.abs(velAlongNormal));
        }
    }
}

// --- INPUT ---
function onInputStart(x, y) {
    if (gameState !== 'AIMING') return;
    ball.trail = []; // Safety clear
    drag.active = true;
    drag.startX = x;
    drag.startY = y;
    drag.x = x;
    drag.y = y;
}

function onInputMove(x, y) {
    if (!drag.active) return;
    drag.x = x;
    drag.y = y;
}

function onInputEnd() {
    if (!drag.active) return;
    drag.active = false;
    let dx = drag.startX - drag.x;
    let dy = drag.startY - drag.y;
    // Minimum drag
    if (Math.hypot(dx, dy) > 20) {
        ball.vx = dx * 0.14;
        ball.vy = dy * 0.16;
        ball.rimHit = false;
        ball.stuckTimer = 0;
        gameState = 'FLYING';
        audioManager.playJump();
    }
}

// Listeners
window.addEventListener('mousedown', e => onInputStart(e.clientX, e.clientY));
window.addEventListener('mousemove', e => onInputMove(e.clientX, e.clientY));
window.addEventListener('mouseup', onInputEnd);

window.addEventListener('touchstart', e => {
    // Prevent default selectively if needed
    onInputStart(e.touches[0].clientX, e.touches[0].clientY);
}, { passive: false });

window.addEventListener('touchmove', e => {
    // Allow scrolling in leaderboard
    if (e.target.closest('.leaderboard-list')) return;

    e.preventDefault(); // Stop scrolling while aiming
    onInputMove(e.touches[0].clientX, e.touches[0].clientY);
}, { passive: false });

window.addEventListener('touchend', e => onInputEnd());
window.addEventListener('resize', resize);

// UI Buttons
startBtn.addEventListener('click', startGame);
restartBtn.addEventListener('click', startGame);

// Pause Logic
pauseBtn.addEventListener('click', togglePause);
resumeBtn.addEventListener('click', togglePause);
quitBtn.addEventListener('click', () => {
    togglePause(); // Unpause logic state
    gameOver(); // Force game over to return to menu/score
});

function togglePause() {
    if (gameState === 'MENU' || gameState === 'GAMEOVER') return;

    isPaused = !isPaused;

    if (isPaused) {
        pauseOverlay.classList.remove('hidden');
        pauseOverlay.classList.add('active');
        // Stop audio?
    } else {
        pauseOverlay.classList.remove('active');
        pauseOverlay.classList.add('hidden');
    }
}


// --- UPDATE & DRAW ---

function update() {
    if (isPaused) return;

    gameTime += 1;

    // Shake decay
    if (shakeTimer > 0) shakeTimer--;

    stars.forEach(s => {
        s.y += s.speed;
        if (windForce !== 0) s.x += windForce * 50;
        if (s.x > width) s.x -= width;
        if (s.x < 0) s.x += width;
        s.alpha = s.baseAlpha + Math.sin(Date.now() * s.twinkle) * 0.2;
        if (s.y > height) s.y -= height;
    });

    if (gameState === 'MENU' || gameState === 'GAMEOVER') {
        // Just ambient animation, maybe slowly pan camera or hoops
        return;
    }

    // Shot Clock Update
    if (gameState === 'AIMING' && shotTimer > 0) {
        shotTimer--;
        if (shotTimer <= 0) {
            // Timeout
            if (lives > 0) {
                lives--;
                updateLivesUI();
                showFloatingText("TEMPO SCADUTO!", ball.x, ball.y, '#ff0000');
                audioManager.playTone(100, 'sawtooth', 0.5, 0.3); // Buzzer
                resetBall(lastSafeHoop || hoops[0]);
            } else {
                gameOver();
            }
        }
    }

    if (fireballTimer > 0) fireballTimer--;
    if (magnetTimer > 0) magnetTimer--;

    // Coins Collision
    for (let i = coins.length - 1; i >= 0; i--) {
        let c = coins[i];
        let dx = ball.x - c.x;
        let dy = ball.y - c.y;
        if (Math.hypot(dx, dy) < ball.r + c.r) {
            coins.splice(i, 1);

            if (c.type === 'MALUS') {
                fireballTimer = 0;
                magnetTimer = 0;
                showFloatingText("BONUS PERSI!", c.x, c.y, '#ff0000');
                audioManager.playTone(100, 'sawtooth', 0.5, 0.4); // Negative sound
                shakeScreen(10);
                spawnParticles(c.x, c.y, 25, '#ff0000');
            } else {
                let val = c.type === 'GOLD' ? 30 : 60;
                score += (c.type === 'GOLD' ? 5 : 10);
                scoreEl.innerText = score;
                magnetTimer = Math.min(magnetTimer + val * 60, 90 * 60); // Cap at 90s
                showFloatingText("+" + val + "s MAGNETE", c.x, c.y, '#d000ff');
                audioManager.playTone(800, 'sine', 0.1);
                audioManager.playTone(1200, 'sine', 0.1, 0.1);
                spawnParticles(c.x, c.y, 15, '#ffd700');
            }
        } else {
            c.angle += 0.1;
            c.y += c.vy; // Apply gravity/movement
            if (c.y > height + 50) coins.splice(i, 1); // Remove if offscreen
        }
    }

    // Status UI Update
    statusContainer.innerHTML = ''; // Clear previous

    if (fireballTimer > 0) {
        let el = document.createElement('div');
        el.className = 'status-badge status-fire';
        el.innerText = '🔥 ' + Math.ceil(fireballTimer / 60) + 's';
        statusContainer.appendChild(el);
    }

    if (magnetTimer > 0) {
        let el = document.createElement('div');
        el.className = 'status-badge status-magnet';
        el.innerText = '🧲 ' + Math.ceil(magnetTimer / 60) + 's';
        statusContainer.appendChild(el);
    }

    if (windForce !== 0) {
        let el = document.createElement('div');
        el.className = 'status-badge status-wind';
        let dir = windForce > 0 ? ">>" : "<<";
        el.innerText = windForce > 0 ? "💨 " + dir : dir + " 💨";
        statusContainer.appendChild(el);
    }

    hoops.forEach(h => {
        if (!h.scored) {
            if (h.movementType === 'HORIZONTAL') {
                h.x += h.moveSpeedX;
                if (h.x > width - 50 || h.x < 50) h.moveSpeedX *= -1;
            } else if (h.movementType === 'WAVE') {
                h.x += h.moveSpeedX;
                if (h.x > width - 50 || h.x < 50) h.moveSpeedX *= -1;
                h.y = h.startY + Math.sin((gameTime + h.timeOffset) * h.moveSpeedY) * 30;
            }
        }
        if (h.swish > 0) h.swish -= 0.05;

        // Simulate Net
        let net = h.net;
        let diffX = h.x - h.startX; // For moving hoops, shift pinned nodes
        let diffY = h.y - h.startY;

        // 1. Verlet Integration
        for (let n of net.nodes) {
            if (n.pinned) {
                // Remap pinned nodes to hoop position (careful with indexing)
                // Or easier: shift all nodes by hoop velocity? No, pinned nodes stick effectively
                // Re-calculate pinned pos based on row/col index would be ideal but complex here.
                // Simple hack: Shift pinned nodes by hoop movement
                n.x += h.moveSpeedX;
                n.y += (h.y - h.startY) - (n.oldY - (h.startY + (n.y - h.y))); // Approximation
                n.y = h.y; // Pin top row strictly to Y
                continue;
            }
            let vx = (n.x - n.oldX) * 0.98; // Damping
            let vy = (n.y - n.oldY) * 0.98;
            n.oldX = n.x;
            n.oldY = n.y;
            n.x += vx;
            n.y += vy + 0.3; // Gravity
        }

        // 2. Constraints (Relaxation)
        for (let i = 0; i < 3; i++) {
            for (let c of net.constraints) {
                let n1 = net.nodes[c.p1];
                let n2 = net.nodes[c.p2];
                let dx = n2.x - n1.x;
                let dy = n2.y - n1.y;
                let dist = Math.hypot(dx, dy);
                let diff = (dist - c.len) / dist;
                let offsetX = dx * diff * 0.5;
                let offsetY = dy * diff * 0.5;
                if (!n1.pinned) { n1.x += offsetX; n1.y += offsetY; }
                if (!n2.pinned) { n2.x -= offsetX; n2.y -= offsetY; }
            }
        }

        // 3. Ball Collision with Net
        // Check only if ball is near hoop
        if (gameState === 'FLYING' && Math.abs(ball.y - h.y) < 100 && Math.abs(ball.x - h.x) < 50) {
            for (let n of net.nodes) {
                let dx = ball.x - n.x;
                let dy = ball.y - n.y;
                let dist = Math.hypot(dx, dy);
                if (dist < ball.r + 2) {
                    // Push node away
                    let f = (ball.r + 2 - dist) / dist;
                    n.x -= dx * f * 0.5;
                    n.y -= dy * f * 0.5;
                    // Slow ball slightly (less sticky)
                    ball.vx *= 0.995;
                    ball.vy *= 0.995;
                }
            }
        }
        // Force Refix First Row (Hack for moving hoops to keep net attached correctly)
        // A proper way requires storing relative offsets. For now, assume simple attachment.
        let netW = 60;
        for (let c = 0; c < 5; c++) {
            let n = net.nodes[c];
            n.x = h.x - (netW / 2) + (c * (netW / 4));
            n.y = h.y;
            n.pinned = true;
        }

        h.blockers.forEach(b => {
            b.angle += b.speed;
        });
    });

    obstacles.forEach(obs => {
        obs.x += obs.vx;
        if (obs.x < 0 || obs.x + obs.w > width) obs.vx *= -1;
    });

    if (gameState === 'FLYING') {
        ball.vy += 0.45; // Gravity (Reduced from 0.55)

        // TIER: ELITE (Score > 300) - Variable Wind
        if (score > 300) {
            // Wind fluctuates smoother and weaker
            windForce = Math.sin(gameTime * 0.005) * 0.04;
        }

        ball.vx += windForce;
        ball.x += ball.vx;
        ball.y += ball.vy;
        ball.rot += ball.vx * 0.1;

        // Anti-stuck
        if (Math.abs(ball.vx) < 0.2 && Math.abs(ball.vy) < 0.2) {
            ball.stuckTimer++;
            if (ball.stuckTimer > 100) {
                ball.vy = -5; ball.vx = (Math.random() - 0.5) * 4; ball.stuckTimer = 0;
            }
        } else { ball.stuckTimer = 0; }

        // Trail Logic
        if (gameTime % 2 === 0 && (Math.abs(ball.vx) > 1 || Math.abs(ball.vy) > 1)) {
            ball.trail.push({ x: ball.x, y: ball.y, r: ball.r });
            if (ball.trail.length > 8) ball.trail.shift();
        }

        // Walls
        if (ball.x < ball.r) {
            ball.x = ball.r; ball.vx *= -0.7;
            audioManager.playHit();
        }
        if (ball.x > width - ball.r) {
            ball.x = width - ball.r; ball.vx *= -0.7;
            audioManager.playHit();
        }

        // Obstacles
        for (let i = obstacles.length - 1; i >= 0; i--) {
            let obs = obstacles[i];
            let isFireball = fireballTimer > 0;

            // Check collision without resolving first to detect fireball hit
            // Simple AABB vs Circle check
            let closestX = Math.max(obs.x, Math.min(ball.x, obs.x + obs.w));
            let closestY = Math.max(obs.y, Math.min(ball.y, obs.y + obs.h));
            let dx = ball.x - closestX;
            let dy = ball.y - closestY;
            let dist = Math.hypot(dx, dy);

            if (dist < ball.r) {
                if (isFireball) {
                    // Destroy Obstacle
                    obstacles.splice(i, 1);
                    spawnParticles(ball.x, ball.y, 20, THEME.ballFire);
                    audioManager.playTone(150, 'sawtooth', 0.2);
                    showFloatingText("BOOM!", ball.x, ball.y, '#ff4400');
                    shakeScreen(5);
                } else {
                    // Standard Bounce
                    if (resolveRectCollision(obs)) {
                        spawnParticles(ball.x, ball.y, 5, THEME.obstacle);
                        audioManager.playHit();
                        audioManager.vibrate(10);
                    }
                }
            }
        }

        // Hoops
        hoops.forEach(h => {
            if (h.scored) return;

            // Blockers
            h.blockers.forEach(b => {
                let bx = h.x + Math.cos(b.angle) * b.dist;
                let by = h.y + Math.sin(b.angle) * b.dist;
                let isFireball = fireballTimer > 0;

                // Manual check to separate detection from resolution
                let dx = ball.x - bx;
                let dy = ball.y - by;
                let dist = Math.hypot(dx, dy);

                if (dist < ball.r + b.r) {
                    if (isFireball) {
                        // Destroy Blocker - no bounce
                        h.blockers.splice(h.blockers.indexOf(b), 1);
                        spawnParticles(ball.x, ball.y, 15, THEME.ballFire);
                        audioManager.playTone(200, 'square', 0.2);
                        showFloatingText("DISTRUTTO!", bx, by, '#ff4400');
                    } else {
                        // Standard Bounce
                        if (resolveCircleCollision(bx, by, b.r)) {
                            spawnParticles(ball.x, ball.y, 10, THEME.blocker);
                            audioManager.playHit();
                            audioManager.vibrate(30);
                            shakeScreen(5);
                        }
                    }
                }

            });

            // Shield Collision (Orbital Arc)
            if (h.shield && h.shield.active) {
                let s = h.shield;
                s.angle += s.speed;
                // Normalize angle
                s.angle = s.angle % (Math.PI * 2);

                let dx = ball.x - h.x;
                let dy = ball.y - h.y;
                let dist = Math.hypot(dx, dy);

                // Check if ball is hitting the shield radius
                if (Math.abs(dist - s.dist) < ball.r + 5) {
                    let angle = Math.atan2(dy, dx);
                    // Normalize standard angle to positive 0-2PI
                    if (angle < 0) angle += Math.PI * 2;

                    let sAngle = s.angle;
                    if (sAngle < 0) sAngle += Math.PI * 2;

                    // Check if angle is within arc
                    let endAngle = sAngle + s.arc;
                    let hit = false;

                    // Handle wrap-around math
                    // Simplest: Check diff
                    let angleDiff = angle - sAngle;
                    if (angleDiff < 0) angleDiff += Math.PI * 2;

                    if (angleDiff < s.arc) {
                        hit = true;
                    }

                    if (hit) {
                        // Bounce
                        // Logic: push out based on current position relative to hoop center
                        let nx = Math.cos(angle);
                        let ny = Math.sin(angle);

                        // Push away from shield radius
                        if (dist < s.dist) {
                            // Inside -> Push Inwards? No, usually push out to avoid getting stuck inside
                            // For now, let's treat it as a hard wall at s.dist
                            let pen = (s.dist - ball.r) - dist; // If inside ring? 
                            // Keep it simple: Hard bounce away from hoop center
                            ball.x = h.x + nx * (s.dist + ball.r + 2);
                            ball.y = h.y + ny * (s.dist + ball.r + 2);
                        } else {
                            ball.x = h.x + nx * (s.dist + ball.r + 2);
                            ball.y = h.y + ny * (s.dist + ball.r + 2);
                        }

                        let dot = ball.vx * nx + ball.vy * ny;
                        ball.vx = (ball.vx - 2 * dot * nx) * 0.8;
                        ball.vy = (ball.vy - 2 * dot * ny) * 0.8;

                        spawnParticles(ball.x, ball.y, 10, '#00ffcc');
                        audioManager.playHit();
                    }
                }
            }

            // Magnet Physics
            if (magnetTimer > 0) {
                let dx = h.x - ball.x;
                let dy = h.y - ball.y;
                let dist = Math.hypot(dx, dy);
                if (dist < 200 && ball.y < h.y) {
                    // Stronger pull towards center
                    ball.vx += dx * 0.05;
                    ball.vy += dy * 0.05;

                    // Damping to stop at center
                    ball.vx *= 0.85;
                    ball.vy *= 0.85;

                    if (Math.random() > 0.7) {
                        particles.push({
                            x: ball.x, y: ball.y,
                            vx: (Math.random() - 0.5) * 2, vy: (Math.random() - 0.5) * 2,
                            life: 1.0, size: Math.random() * 3, color: '#d000ff'
                        });
                    }
                }
            }

            let rimL = h.x - h.w / 2;
            let rimR = h.x + h.w / 2;

            // Rim Assist (Magnetism)
            // Gentle pull towards center if within horizontal range and near rim height
            if (gameState === 'FLYING' && ball.vy > 0) {
                let distToCenterX = h.x - ball.x;
                // Check horizontal range (within 30px of center)
                if (Math.abs(distToCenterX) < 30) {
                    // Check vertical range (ball just above or at rim level)
                    // Hoops are at h.y
                    if (ball.y < h.y + 10 && ball.y > h.y - 40) {
                        // Apply gentle horizontal force
                        ball.vx += distToCenterX * 0.15;
                        // Apply slight vertical damping to "catch" it
                        ball.vy *= 0.9;
                    }
                }
            }

            // Rim collision
            if (resolveCircleCollision(rimL, h.y, 5) || resolveCircleCollision(rimR, h.y, 5)) {
                ball.rimHit = true;
                audioManager.playHit();
                audioManager.vibrate(10);
            }

            // Scoring: ball moving down, inside X range, inside Y range
            if (ball.vy > 0 &&
                ball.x > rimL + 10 && ball.x < rimR - 10 &&
                ball.y > h.y && ball.y < h.y + 20) {

                h.scored = true;
                h.swish = 1.0;
                lastSafeHoop = h;
                basketStreak++;

                // Dynamic Max Lives (Increases every 500 pts)
                let currentMaxLives = 7 + Math.floor(score / 500);
                if (currentMaxLives > maxLives) {
                    maxLives = currentMaxLives;
                    lives++;
                    updateLivesUI();
                    showFloatingText("CAPACITÀ VITE AUMENTATA!", width / 2, h.y - 150, '#ff00ff');
                    audioManager.playTone(600, 'square', 0.4);
                }

                // Extra life on Streak
                if (basketStreak % 3 === 0) {
                    lives = Math.min(lives + 1, maxLives); // Use dynamic max
                    updateLivesUI();
                    showFloatingText("+1 VITA", width / 2, h.y - 120, '#ff2d75');
                    audioManager.playTone(600, 'sine', 0.3);
                }

                // Score Multiplier: Double points every 500 score
                let multiplier = Math.pow(2, Math.floor(score / 500));

                let points = 1 * multiplier;
                let isPerfect = !ball.rimHit;

                if (isPerfect) {
                    points = 2 * multiplier;
                    isPerfectStreak++;
                    showFloatingText((isPerfectStreak > 1 ? "PERFETTO x" + isPerfectStreak : "PERFETTO!"), width / 2, h.y - 60);
                    shakeScreen(5);
                    audioManager.vibrate([30, 30]);

                    if (isPerfectStreak >= 2) fireballTimer = 600; // 10s Reset
                } else {
                    isPerfectStreak = 0;
                    audioManager.vibrate(20);
                }

                audioManager.playScore(isPerfect);

                score += points;
                scoreEl.innerText = score;
                if (fireballTimer > 0) scoreEl.style.color = '#ff4400';
                else scoreEl.style.color = 'white';

                // TIER: JACKPOT ROUND (Every 250 pts)
                if (score > 0 && score % 250 === 0) {
                    // Trigger Jackpot
                    showFloatingText("JACKPOT ROUND!", width / 2, height / 2, '#ffd700');
                    spawnParticles(width / 2, height / 2, 50, '#ffd700');
                    audioManager.playTone(400, 'square', 0.5, 0.5);
                    // Logic handled in hoop creation or update?
                    // Simplest: Add 50 coins immediately? No, "20 seconds of no obstacles"
                    // We need a global jackpotTimer
                    // But for now, let's just give a BIG bonus of coins + lives to keep it simple as requested
                    coins.push(createCoin(h.y - 200));
                    coins.push(createCoin(h.y - 300));
                    coins.push(createCoin(h.y - 400));
                    lives = Math.min(lives + 2, 7);
                    updateLivesUI();
                    showFloatingText("+2 VITE BONUS!", width / 2, h.y - 200, '#ff2d75');
                }

                // Update Background Theme (Every 300 points)
                let themeIndex = Math.floor(score / 300) % 5;
                canvas.className = ''; // Reset
                canvas.classList.add('bg-theme-' + themeIndex);

                spawnParticles(h.x, h.y, 25, isPerfect ? '#00f2ff' : '#ffffff');
                resetBall(h);
                ball.trail = []; // Explicit clear
                targetCameraY = h.y - (height * 0.7);
                addNextHoop();
            }
        });

        // --- NEW: Check for returning to lastSafeHoop ---
        if (lastSafeHoop) {
            let lh = lastSafeHoop;
            let lRimL = lh.x - lh.w / 2;
            let lRimR = lh.x + lh.w / 2;

            // Safe Hoop Assist
            if (gameState === 'FLYING' && ball.vy > 0) {
                let distToCenterX = lh.x - ball.x;
                if (Math.abs(distToCenterX) < 30) {
                    if (ball.y < lh.y + 10 && ball.y > lh.y - 40) {
                        ball.vx += distToCenterX * 0.15;
                        ball.vy *= 0.9;
                    }
                }
            }

            if (ball.vy > 0 &&
                ball.x > lRimL + 10 && ball.x < lRimR - 10 &&
                ball.y > lh.y && ball.y < lh.y + 20) {

                // Ball fell back into the starting hoop!
                resetBall(lh);
                ball.trail = []; // Explicit clear
                showFloatingText("SALVO!", width / 2, lh.y - 80, '#00ff00');
                audioManager.playTone(300, 'sine', 0.1);
            }
        }

        let floorY = cameraY + height;

        // Update Dead Balls
        for (let i = 0; i < deadBalls.length; i++) {
            let db = deadBalls[i];
            db.vy += 0.45;
            db.x += db.vx;
            db.y += db.vy;
            db.rot += db.vx * 0.1;

            // Floor for DB
            if (db.y + db.r > floorY) {
                db.y = floorY - db.r;
                if (db.vy > 0) db.vy *= -0.6;
                db.vx *= 0.9;

                // Snap to stop to ensure Game Over triggers
                if (Math.abs(db.vx) < 0.2 && Math.abs(db.vy) < 1) {
                    db.vx = 0;
                    db.vy = 0;
                    db.life = (db.life || 1.0) - 0.02;
                }
            }
            // Walls for DB
            if (db.x < db.r) { db.x = db.r; db.vx *= -0.7; }
            if (db.x > width - db.r) { db.x = width - db.r; db.vx *= -0.7; }

            // Interaction DB vs DB
            for (let j = i + 1; j < deadBalls.length; j++) {
                resolveBallCollision(db, deadBalls[j]);
            }
        }

        // Remove dead balls
        deadBalls = deadBalls.filter(db => (db.life === undefined || db.life > 0));

        // Death Logic - Floor Bounce
        if (ball.y + ball.r > floorY) {
            // Collision with floor
            ball.y = floorY - ball.r;

            // Bounce dampening
            if (ball.vy > 0) {
                ball.vy *= -0.65;
                ball.vx *= 0.9;

                // Play sound if impact was hard enough
                if (Math.abs(ball.vy) > 2) {
                    audioManager.playTone(100, 'square', 0.1, 0.05);
                }
            }

            // Rolling friction (Increase friction to stop faster)
            ball.vx *= 0.90;
            ball.rot += ball.vx * 0.1;

            // Stop condition (Make threshold higher)
            if (Math.abs(ball.vy) < 1 && Math.abs(ball.vx) < 0.3) {
                ball.vx = 0; // Force stop

                // Check if ALL dead balls are also stopped
                let allStopped = true;
                for (let db of deadBalls) {
                    if (Math.abs(db.vx) > 0.1 || Math.abs(db.vy) > 1) {
                        allStopped = false;
                        break;
                    }
                }

                // Ball stopped on ground -> LOSE LIFE but PERSIST BALL
                if (gameState !== 'GROUNDED' && allStopped) {
                    gameState = 'GROUNDED';

                    basketStreak = 0;
                    if (lives > 1) {
                        lives--;
                        updateLivesUI();
                        showFloatingText("AHIA!", width / 2, cameraY + height / 2, '#ff2d75');
                        audioManager.playTone(150, 'sawtooth', 0.3);
                        audioManager.vibrate(200);

                        // Copy to dead balls
                        deadBalls.push({
                            x: ball.x, y: ball.y, r: ball.r,
                            vx: 0, vy: 0, rot: ball.rot
                        });

                        // Respawn active ball
                        setTimeout(() => {
                            if (lastSafeHoop) {
                                resetBall(lastSafeHoop);
                                targetCameraY = lastSafeHoop.y - (height * 0.7);
                            } else {
                                resetLevel();
                            }
                        }, 500);

                    } else {
                        lives = 0;
                        updateLivesUI();
                        gameOver();
                    }
                }
            }
        } else {
            // Not on floor, keep rotating naturally
            ball.rot += ball.vx * 0.1;

            // Check collision with Dead Balls
            deadBalls.forEach(db => {
                resolveBallCollision(ball, db);
            });
        }
    }

    cameraY += (targetCameraY - cameraY) * 0.1;

    for (let i = particles.length - 1; i >= 0; i--) {
        let p = particles[i];
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.14;
        p.vx *= 0.98;
        p.life -= 0.028;
        if (p.life <= 0) particles.splice(i, 1);
    }

    for (let i = shockwaves.length - 1; i >= 0; i--) {
        let sw = shockwaves[i];
        sw.r += (sw.maxR - sw.r) * 0.16 + 1.5;
        sw.alpha -= 0.045;
        if (sw.alpha <= 0 || sw.r >= sw.maxR) shockwaves.splice(i, 1);
    }

    for (let orb of bokehOrbs) {
        orb.x += orb.vx;
        orb.y += orb.vy;
        if (orb.x < -orb.r) orb.x = width + orb.r;
        if (orb.x > width + orb.r) orb.x = -orb.r;
        if (orb.y < -orb.r) orb.y = height + orb.r;
        if (orb.y > height + orb.r) orb.y = -orb.r;
    }
}

function draw() {
    ctx.clearRect(0, 0, width, height);

    // Apply shake
    let shakeX = 0;
    let shakeY = 0;
    if (shakeTimer > 0) {
        shakeX = (Math.random() - 0.5) * shakeTimer;
        shakeY = (Math.random() - 0.5) * shakeTimer;
    }

    ctx.save();
    ctx.translate(shakeX, shakeY);

    // Arena Spotlight Beams & Ambient Bokeh
    ctx.save();
    const beamL = ctx.createLinearGradient(0, 0, width * 0.55, height * 0.85);
    beamL.addColorStop(0, 'rgba(0, 242, 255, 0.09)');
    beamL.addColorStop(1, 'rgba(0, 242, 255, 0)');
    ctx.fillStyle = beamL;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(width * 0.65, height);
    ctx.lineTo(width * 0.15, height);
    ctx.closePath();
    ctx.fill();

    const beamR = ctx.createLinearGradient(width, 0, width * 0.45, height * 0.85);
    beamR.addColorStop(0, 'rgba(255, 45, 117, 0.08)');
    beamR.addColorStop(1, 'rgba(255, 45, 117, 0)');
    ctx.fillStyle = beamR;
    ctx.beginPath();
    ctx.moveTo(width, 0);
    ctx.lineTo(width * 0.85, height);
    ctx.lineTo(width * 0.35, height);
    ctx.closePath();
    ctx.fill();

    for (let orb of bokehOrbs) {
        let oy = (orb.y - cameraY * 0.12) % (height + orb.r * 2);
        if (oy < -orb.r) oy += height + orb.r * 2;
        const gOrb = ctx.createRadialGradient(orb.x, oy, 0, orb.x, oy, orb.r);
        gOrb.addColorStop(0, orb.color);
        gOrb.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = gOrb;
        ctx.beginPath();
        ctx.arc(orb.x, oy, orb.r, 0, Math.PI * 2);
        ctx.fill();
    }

    // Subtle Parallax Cyber-Court Grid
    const gridSize = 64;
    const gridOffsetY = ((-cameraY * 0.25) % gridSize + gridSize) % gridSize;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.03)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let gx = (width % gridSize) * 0.5; gx < width; gx += gridSize) {
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, height);
    }
    for (let gy = gridOffsetY; gy < height; gy += gridSize) {
        ctx.moveTo(0, gy);
        ctx.lineTo(width, gy);
    }
    ctx.stroke();
    ctx.restore();

    // Stars
    for (let s of stars) {
        let parallaxY = -cameraY * 0.2;
        let finalY = (s.y + parallaxY) % height;
        if (finalY < 0) finalY += height;
        ctx.fillStyle = THEME.star;
        ctx.globalAlpha = Math.max(0, Math.min(1, s.alpha));
        ctx.beginPath();
        ctx.arc(s.x, finalY, s.size, 0, Math.PI * 2);
        ctx.fill();
    }
    ctx.globalAlpha = 1.0;

    ctx.save();
    ctx.translate(0, -cameraY);

    // Obstacles (Sleek Metallic Neon Bumpers)
    obstacles.forEach(obs => {
        ctx.save();
        ctx.shadowBlur = 16;
        ctx.shadowColor = THEME.obstacle;
        const obsGrad = ctx.createLinearGradient(obs.x, obs.y, obs.x, obs.y + obs.h);
        obsGrad.addColorStop(0, '#ff4d8d');
        obsGrad.addColorStop(0.5, THEME.obstacle);
        obsGrad.addColorStop(1, '#990033');
        ctx.fillStyle = obsGrad;
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(obs.x, obs.y, obs.w, obs.h, obs.h / 2);
        else ctx.rect(obs.x, obs.y, obs.w, obs.h);
        ctx.fill();

        ctx.shadowBlur = 0;
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
        ctx.lineWidth = 1.5;
        ctx.stroke();

        // Glowing endcaps
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(obs.x + obs.h / 2, obs.y + obs.h / 2, 2.5, 0, Math.PI * 2);
        ctx.arc(obs.x + obs.w - obs.h / 2, obs.y + obs.h / 2, 2.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
    });

    // Coins (3D Glossy Tokens & Hazard Orb)
    coins.forEach(c => {
        ctx.save();
        ctx.translate(c.x, c.y);
        ctx.rotate(Math.sin(c.angle) * 0.18);

        if (c.type === 'MALUS') {
            let pulse = (Math.sin(gameTime * 0.2) + 1) * 0.5;
            let scale = 1 + pulse * 0.18;
            ctx.scale(scale, scale);

            ctx.shadowBlur = 18;
            ctx.shadowColor = '#ff1744';
            const mg = ctx.createRadialGradient(-4, -4, 2, 0, 0, c.r);
            mg.addColorStop(0, '#ff8a80');
            mg.addColorStop(0.45, '#ff1744');
            mg.addColorStop(1, '#7f0000');
            ctx.fillStyle = mg;
            ctx.beginPath();
            ctx.arc(0, 0, c.r, 0, Math.PI * 2);
            ctx.fill();

            ctx.shadowBlur = 0;
            ctx.strokeStyle = 'rgba(255, 205, 210, 0.7)';
            ctx.lineWidth = 1.8;
            ctx.stroke();

            // Crisp vector X
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 3;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(-5, -5); ctx.lineTo(5, 5);
            ctx.moveTo(5, -5); ctx.lineTo(-5, 5);
            ctx.stroke();
        } else {
            const isGold = c.type === 'GOLD';
            const mainCol = isGold ? '#ffd700' : '#d000ff';
            const darkCol = isGold ? '#9e6b00' : '#58007a';
            const lightCol = isGold ? '#fff7b2' : '#f3b8ff';

            ctx.shadowBlur = 16;
            ctx.shadowColor = mainCol;
            const cg = ctx.createRadialGradient(-4, -4, 2, 0, 0, c.r);
            cg.addColorStop(0, lightCol);
            cg.addColorStop(0.5, mainCol);
            cg.addColorStop(1, darkCol);
            ctx.fillStyle = cg;
            ctx.beginPath();
            ctx.arc(0, 0, c.r, 0, Math.PI * 2);
            ctx.fill();

            ctx.shadowBlur = 0;
            ctx.strokeStyle = 'rgba(255,255,255,0.65)';
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.arc(0, 0, c.r - 3, 0, Math.PI * 2);
            ctx.stroke();

            if (isGold) {
                ctx.fillStyle = '#ffffff';
                ctx.font = '900 13px Outfit, sans-serif';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText('$', 0, 1);
            } else {
                // Vector 5-point Star
                ctx.fillStyle = '#ffffff';
                ctx.beginPath();
                for (let s = 0; s < 10; s++) {
                    const rad = s % 2 === 0 ? 7 : 3.2;
                    const ang = (Math.PI / 5) * s - Math.PI / 2;
                    const px = Math.cos(ang) * rad;
                    const py = Math.sin(ang) * rad;
                    if (s === 0) ctx.moveTo(px, py);
                    else ctx.lineTo(px, py);
                }
                ctx.closePath();
                ctx.fill();
            }
        }

        ctx.restore();
    });

    // Hoops (Tempered Glass Backboard, Woven Net, 3D Metallic Rim)
    hoops.forEach(h => {
        let isGhost = (score > 1000);
        if (isGhost) {
            ctx.globalAlpha = 0.4 + Math.sin(gameTime * 0.05 + h.timeOffset) * 0.3;
        }

        // Magnet Visuals (Waves)
        if (magnetTimer > 0 && !h.scored) {
            ctx.save();
            ctx.translate(h.x, h.y);
            ctx.beginPath();
            let pulse = (Math.sin(gameTime * 0.1) + 1) * 0.5;
            let waveR = 100 + pulse * 150;

            ctx.arc(0, 0, waveR, 0, Math.PI * 2);
            ctx.strokeStyle = `rgba(208, 0, 255, ${0.35 - pulse * 0.25})`;
            ctx.lineWidth = 2.5;
            ctx.stroke();

            let pulse2 = (Math.sin(gameTime * 0.1 + Math.PI) + 1) * 0.5;
            let waveR2 = 100 + pulse2 * 150;
            ctx.beginPath();
            ctx.arc(0, 0, waveR2, 0, Math.PI * 2);
            ctx.strokeStyle = `rgba(208, 0, 255, ${0.35 - pulse2 * 0.25})`;
            ctx.stroke();
            ctx.restore();
        }

        let xl = h.x - h.w / 2;
        let xr = h.x + h.w / 2;
        let bbW = h.w + 34;
        let bbH = 82;
        let bbX = h.x - bbW / 2;
        let bbY = h.y - bbH - 10;

        // Backboard (Tempered Glass + Diagonal Specular Sheen)
        ctx.save();
        const bbGrad = ctx.createLinearGradient(bbX, bbY, bbX + bbW, bbY + bbH);
        bbGrad.addColorStop(0, 'rgba(255, 255, 255, 0.16)');
        bbGrad.addColorStop(0.5, 'rgba(20, 32, 54, 0.45)');
        bbGrad.addColorStop(1, 'rgba(0, 242, 255, 0.08)');
        ctx.fillStyle = bbGrad;

        if (h.swish > 0) {
            ctx.shadowBlur = 22 * h.swish;
            ctx.shadowColor = '#00f2ff';
            ctx.strokeStyle = `rgba(0, 242, 255, ${0.65 + 0.35 * h.swish})`;
        } else {
            ctx.shadowBlur = 10;
            ctx.shadowColor = h.scored ? 'rgba(0, 242, 255, 0.35)' : 'rgba(255, 255, 255, 0.15)';
            ctx.strokeStyle = h.scored ? 'rgba(0, 242, 255, 0.55)' : 'rgba(255, 255, 255, 0.5)';
        }
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(bbX, bbY, bbW, bbH, 12);
        else ctx.rect(bbX, bbY, bbW, bbH);
        ctx.fill();
        ctx.stroke();

        // Diagonal Glass Reflection
        ctx.save();
        ctx.clip();
        ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
        ctx.beginPath();
        ctx.moveTo(bbX + 12, bbY);
        ctx.lineTo(bbX + 42, bbY);
        ctx.lineTo(bbX + 10, bbY + bbH);
        ctx.lineTo(bbX - 18, bbY + bbH);
        ctx.closePath();
        ctx.fill();
        ctx.restore();

        // Inner Shooter's Square
        ctx.shadowBlur = 0;
        ctx.strokeStyle = h.swish > 0 ? 'rgba(0, 242, 255, 0.85)' : 'rgba(255, 255, 255, 0.38)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(h.x - 28, h.y - bbH + 28, 56, 38, 4);
        else ctx.rect(h.x - 28, h.y - bbH + 28, 56, 38);
        ctx.stroke();

        // Rim Bracket Mount
        ctx.fillStyle = '#475569';
        ctx.fillRect(h.x - 10, h.y - 10, 20, 10);
        ctx.restore();

        // Net Render (Dynamic Dual-Pass Woven Mesh)
        let net = h.net;
        ctx.save();
        ctx.lineWidth = 2.2;
        ctx.strokeStyle = 'rgba(0, 0, 0, 0.35)';
        ctx.beginPath();
        for (let c of net.constraints) {
            let n1 = net.nodes[c.p1];
            let n2 = net.nodes[c.p2];
            ctx.moveTo(n1.x, n1.y + 1.5);
            ctx.lineTo(n2.x, n2.y + 1.5);
        }
        ctx.stroke();

        if (h.swish > 0) {
            ctx.shadowBlur = 12 * h.swish;
            ctx.shadowColor = '#00f2ff';
            ctx.strokeStyle = `rgba(180, 252, 255, ${0.85 + 0.15 * h.swish})`;
        } else {
            ctx.strokeStyle = 'rgba(241, 245, 249, 0.85)';
        }
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        for (let c of net.constraints) {
            let n1 = net.nodes[c.p1];
            let n2 = net.nodes[c.p2];
            ctx.moveTo(n1.x, n1.y);
            ctx.lineTo(n2.x, n2.y);
        }
        ctx.stroke();
        ctx.restore();

        // 3D Metallic Rim
        ctx.save();
        ctx.lineCap = 'round';
        ctx.strokeStyle = '#7a1c00';
        ctx.lineWidth = 8;
        ctx.beginPath(); ctx.moveTo(xl, h.y + 1.5); ctx.lineTo(xr, h.y + 1.5); ctx.stroke();

        ctx.shadowBlur = 14;
        ctx.shadowColor = '#ff5722';
        const rimGrad = ctx.createLinearGradient(xl, h.y - 3, xl, h.y + 3);
        rimGrad.addColorStop(0, '#ff8a50');
        rimGrad.addColorStop(0.5, '#ff4500');
        rimGrad.addColorStop(1, '#b71c1c');
        ctx.strokeStyle = rimGrad;
        ctx.lineWidth = 6;
        ctx.beginPath(); ctx.moveTo(xl, h.y); ctx.lineTo(xr, h.y); ctx.stroke();

        // Top Specular Highlight
        ctx.shadowBlur = 0;
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
        ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(xl + 3, h.y - 1.5); ctx.lineTo(xr - 3, h.y - 1.5); ctx.stroke();

        // Metallic Rim End Bolts
        ctx.fillStyle = '#ff7043';
        ctx.beginPath(); ctx.arc(xl, h.y, 4.5, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(xr, h.y, 4.5, 0, Math.PI * 2); ctx.fill();
        ctx.restore();

        // Blockers (Glowing Defense Drones)
        h.blockers.forEach(b => {
            let bx = h.x + Math.cos(b.angle) * b.dist;
            let by = h.y + Math.sin(b.angle) * b.dist;
            ctx.save();
            ctx.shadowBlur = 14;
            ctx.shadowColor = THEME.blocker;
            ctx.fillStyle = THEME.blocker;
            ctx.beginPath();
            ctx.arc(bx, by, b.r, 0, Math.PI * 2);
            ctx.fill();
            ctx.shadowBlur = 0;
            ctx.fillStyle = '#ffffff';
            ctx.beginPath();
            ctx.arc(bx - 2, by - 2, b.r * 0.35, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
        });

        ctx.globalAlpha = 1.0;

        // Shield Render
        if (h.shield && h.shield.active) {
            let s = h.shield;
            ctx.save();
            ctx.beginPath();
            ctx.arc(h.x, h.y, s.dist, s.angle, s.angle + s.arc);
            ctx.strokeStyle = '#00ffcc';
            ctx.lineWidth = 7;
            ctx.lineCap = 'round';
            ctx.shadowBlur = 16;
            ctx.shadowColor = '#00ffcc';
            ctx.stroke();
            ctx.restore();
        }
    });

    // Shockwave Rings
    shockwaves.forEach(sw => {
        ctx.save();
        ctx.globalAlpha = Math.max(0, sw.alpha);
        ctx.strokeStyle = sw.color;
        ctx.lineWidth = 3;
        ctx.shadowBlur = 14;
        ctx.shadowColor = sw.color;
        ctx.beginPath();
        ctx.arc(sw.x, sw.y, sw.r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
    });

    // Particles (Additive Glow Sparks)
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    particles.forEach(p => {
        ctx.globalAlpha = Math.max(0, p.life);
        ctx.fillStyle = p.color;
        ctx.shadowBlur = 8;
        ctx.shadowColor = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * p.life, 0, Math.PI * 2);
        ctx.fill();
    });
    ctx.restore();

    // Trajectory Guide (AIMING)
    if (gameState === 'AIMING' && drag.active) {
        let dx = drag.startX - drag.x;
        let dy = drag.startY - drag.y;
        let simVx = dx * 0.14 + windForce;
        let simVy = dy * 0.16;

        let willScore = simulateTrajectory(simVx, simVy);
        let drawX = ball.x;
        let drawY = ball.y;
        let drawVx = simVx;
        let drawVy = simVy;

        ctx.save();
        for (let i = 0; i < 20; i++) {
            drawVy += 0.55; drawX += drawVx; drawY += drawVy;
            const tAlpha = (1 - i / 20) * (willScore ? 0.95 : 0.55);
            ctx.globalAlpha = Math.max(0.08, tAlpha);
            ctx.fillStyle = willScore ? '#39ff14' : '#ffffff';
            if (willScore) {
                ctx.shadowBlur = 10;
                ctx.shadowColor = '#39ff14';
            }
            ctx.beginPath();
            ctx.arc(drawX, drawY, Math.max(1.5, 4.5 - i * 0.16), 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.restore();
    }

    // Dead balls
    deadBalls.forEach(db => {
        ctx.save();
        ctx.translate(db.x, db.y);
        ctx.rotate(db.rot);
        if (db.life !== undefined) ctx.globalAlpha = db.life;
        const dbg = ctx.createRadialGradient(-4, -4, 2, 0, 0, db.r);
        dbg.addColorStop(0, '#c67c33');
        dbg.addColorStop(0.5, '#7c430c');
        dbg.addColorStop(1, '#3d1d02');
        ctx.fillStyle = dbg;
        ctx.beginPath(); ctx.arc(0, 0, db.r, 0, Math.PI * 2); ctx.fill();
        ctx.clip();
        ctx.strokeStyle = 'rgba(0,0,0,0.45)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-db.r, 0); ctx.lineTo(db.r, 0);
        ctx.moveTo(0, -db.r); ctx.lineTo(0, db.r);
        ctx.stroke();
        ctx.restore();
    });

    // Active Ball Tapered Comet Trail
    if (gameState === 'FLYING' && ball.trail.length > 1) {
        ctx.save();
        const trailRgb = fireballTimer > 0
            ? '255, 60, 0'
            : (magnetTimer > 0 ? '208, 0, 255' : '255, 149, 0');
        for (let i = 0; i < ball.trail.length; i++) {
            let t = ball.trail[i];
            let frac = (i + 1) / ball.trail.length;
            let r = t.r * frac * 0.92;
            ctx.fillStyle = `rgba(${trailRgb}, ${frac * 0.42})`;
            ctx.beginPath();
            ctx.arc(t.x, t.y, r, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.restore();
    }

    // Active 3D Basketball
    ctx.save();
    ctx.translate(ball.x, ball.y);
    ctx.rotate(ball.rot);

    let ballColor = (fireballTimer > 0) ? THEME.ballFire : THEME.ball;
    let grd = ctx.createRadialGradient(-ball.r * 0.32, -ball.r * 0.32, 2, 0, 0, ball.r);
    grd.addColorStop(0, '#fff3d1');
    grd.addColorStop(0.28, ballColor);
    grd.addColorStop(0.85, '#b84a00');
    grd.addColorStop(1, '#5e2100');

    if (fireballTimer > 0) {
        ctx.shadowBlur = 38 + Math.random() * 22;
        ctx.shadowColor = '#ff3300';
        ctx.save();
        ctx.globalAlpha = 0.42;
        ctx.fillStyle = '#ffaa00';
        ctx.beginPath();
        ctx.arc(0, 0, ball.r + 4 + Math.random() * 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
    } else {
        ctx.shadowBlur = 18;
        ctx.shadowColor = 'rgba(255, 149, 0, 0.7)';
    }

    ctx.fillStyle = grd;
    ctx.beginPath(); ctx.arc(0, 0, ball.r, 0, Math.PI * 2); ctx.fill();
    ctx.shadowBlur = 0;

    // Realistic Clipped Basketball Ribs & Seams
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, ball.r, 0, Math.PI * 2);
    ctx.clip();

    ctx.strokeStyle = 'rgba(30, 12, 0, 0.65)';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(-ball.r, 0); ctx.lineTo(ball.r, 0);
    ctx.moveTo(0, -ball.r); ctx.lineTo(0, ball.r);
    // Left & Right Curved Basketball Ribs
    ctx.moveTo(-ball.r * 0.55, -ball.r);
    ctx.quadraticCurveTo(-ball.r * 0.05, 0, -ball.r * 0.55, ball.r);
    ctx.moveTo(ball.r * 0.55, -ball.r);
    ctx.quadraticCurveTo(ball.r * 0.05, 0, ball.r * 0.55, ball.r);
    ctx.stroke();

    // Subtle Rim Light
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(-2, -2, ball.r - 1.5, Math.PI * 0.9, Math.PI * 1.65);
    ctx.stroke();
    ctx.restore();

    ctx.restore(); // End Ball
    ctx.restore(); // Restore camera shift
    ctx.restore(); // Restore shake

    // Shot Clock UI
    if (gameState === 'AIMING' && shotTimer > 0) {
        let pct = shotTimer / shotMaxTime;
        let color = pct > 0.5 ? '#00ff00' : (pct > 0.25 ? '#ffff00' : '#ff0000');

        ctx.save();
        ctx.translate(0, -cameraY); // Need to apply camera transform as this is World space overlay
        ctx.beginPath();
        ctx.arc(ball.x, ball.y, ball.r + 12, -Math.PI / 2, (-Math.PI / 2) + (Math.PI * 2 * pct), false);
        ctx.strokeStyle = color;
        ctx.lineWidth = 4;
        ctx.stroke();
        ctx.restore();
    }
}

function loop() {
    update();
    draw();
    requestAnimationFrame(loop);
}

// Init
// Init
resize();
updateBestScore();
requestAnimationFrame(loop);
