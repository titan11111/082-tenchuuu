// ゲーム設定
const GAME_CONFIG = {
    canvasWidth: 800,
    canvasHeight: 600,
    playerSpeed: 4.8,      // 4 → 4.8 (1.2倍)
    enemySpeed: 1.2,       // 1 → 1.2 (1.2倍)
    samuraiSpeed: 2.4,     // 2.0 → 2.4 (1.2倍)
    ghostSpeed: 0.96,      // 0.8 → 0.96 (1.2倍)
    swordRange: 50,
    shurikenRange: 200,
    shurikenSpeed: 8,
    bombRange: 100
};

let gameState = {
    currentStage: 1,
    totalStages: 5,
    isPlaying: false,
    startTime: 0,
    elapsedTime: 0,
    totalTime: 0,
    shurikenCount: 3,
    bombCount: 1,
    alertLevel: 0
};

// BGM管理 - 4つの場面で使用
let bgm = {
    title: null,        // 場面1: タイトル/メニュー/チュートリアル画面用 (Moonlit Shadows.mp3)
    gameplay: null,     // 場面2: ゲーム中（通常・警戒度50%未満） (Shadow in the Fog.mp3)
    tense: null,        // 場面3: ゲーム中（警戒度50%以上・緊張シーン） (Shadow in the Fog (1).mp3)
    ending: null,       // 場面4: エンディング/ゲームクリア画面用 (Moonlit Shadows (1).mp3)
    current: null       // 現在再生中のBGM
};

let player = { x: 0, y: 0, width: 30, height: 40, speed: GAME_CONFIG.playerSpeed, isHiding: false, direction: 0 };
let enemies = [], obstacles = [], hideSpots = [], lanterns = [], particles = [], projectiles = [], slashEffects = [];
let goal = { x: 0, y: 0, width: 50, height: 50 };
let canvas, ctx, timerInterval, audioContext, keys = {};

function init() {
    canvas = document.getElementById('gameCanvas');
    ctx = canvas.getContext('2d');
    canvas.width = GAME_CONFIG.canvasWidth;
    canvas.height = GAME_CONFIG.canvasHeight;
    
    // キャンバスの初期リサイズ
    resizeCanvas();
    
    // BGMの初期化
    initBGM();
    
    try {
        audioContext = new (window.AudioContext || window.webkitAudioContext)();
    } catch (e) {
        console.log('Audio not supported');
    }
    
    setupEventListeners();
    
    // iOS Safari の初期化処理
    if (/iPad|iPhone|iPod/.test(navigator.userAgent)) {
        // タッチイベントの最適化
        document.body.addEventListener('touchstart', (e) => {
            // 必要に応じて処理
        }, { passive: true });
        
        // ダブルタップズーム防止（既にviewportで設定済みだが念のため）
        let lastTouchEnd = 0;
        document.addEventListener('touchend', (e) => {
            const now = Date.now();
            if (now - lastTouchEnd <= 300) {
                e.preventDefault();
            }
            lastTouchEnd = now;
        }, { passive: false });
    }
}

// ダブルタップ防止用のタイマー
let lastTapTime = 0;
const DOUBLE_TAP_DELAY = 300;

// ダブルタップ防止付きイベントハンドラー
function preventDoubleTap(callback) {
    return function(e) {
        e.preventDefault();
        const currentTime = Date.now();
        const tapLength = currentTime - lastTapTime;
        if (tapLength < DOUBLE_TAP_DELAY && tapLength > 0) {
            return; // ダブルタップを無視
        }
        lastTapTime = currentTime;
        callback(e);
    };
}

// タッチイベント最適化（300ms遅延を防ぐ）
function addTouchOptimizedListener(element, callback) {
    let touchStartTime = 0;
    let touchMoved = false;
    
    element.addEventListener('touchstart', (e) => {
        touchStartTime = Date.now();
        touchMoved = false;
    }, { passive: true });
    
    element.addEventListener('touchmove', (e) => {
        touchMoved = true;
    }, { passive: true });
    
    element.addEventListener('touchend', (e) => {
        e.preventDefault();
        const touchDuration = Date.now() - touchStartTime;
        // タッチが短時間で移動していない場合のみ実行
        if (!touchMoved && touchDuration < 300) {
            callback(e);
        }
    }, { passive: false });
    
    // クリックイベントも残す（PC用）
    element.addEventListener('click', (e) => {
        callback(e);
    });
}

function setupEventListeners() {
    // スタートボタン - タッチ最適化
    const startBtn = document.getElementById('startBtn');
    addTouchOptimizedListener(startBtn, () => {
        // 初回タップ時にタイトルBGMを開始（iOS Safari対応）
        if (!bgm.current) {
            playBGM('title');
        }
        showScreen('tutorialScreen');
        playSound('select');
    });
    
    // チュートリアルボタン - タッチ最適化
    const tutorialBtn = document.getElementById('tutorialBtn');
    addTouchOptimizedListener(tutorialBtn, startGame);
    
    // その他のボタン - タッチ最適化
    addTouchOptimizedListener(document.getElementById('nextStageBtn'), nextStage);
    addTouchOptimizedListener(document.getElementById('restartBtn'), () => {
        resetGame();
        startGame();
    });
    addTouchOptimizedListener(document.getElementById('retryBtn'), () => {
        startStage(gameState.currentStage);
        showScreen('gameScreen');
        playBGM('gameplay'); // リトライ時はゲームBGMを開始
    });
    addTouchOptimizedListener(document.getElementById('titleBtn'), () => {
        stopBGM();
        resetGame();
        playBGM('title');
        showScreen('startScreen');
    });
    addTouchOptimizedListener(document.getElementById('assassinateButton'), assassinateLord);
    
    // キーボードイベント
    document.addEventListener('keydown', (e) => {
        keys[e.key] = true;
        if (e.key === 'a' || e.key === 'A') attackWithSword();
        if (e.key === 'b' || e.key === 'B') throwBomb();
        if (e.key === 'c' || e.key === 'C') throwShuriken();
    });
    document.addEventListener('keyup', (e) => { keys[e.key] = false; });
    
    // 移動ボタン - タッチ最適化
    ['upBtn', 'downBtn', 'leftBtn', 'rightBtn'].forEach(id => {
        const btn = document.getElementById(id);
        btn.addEventListener('touchstart', (e) => {
            e.preventDefault();
            keys[id] = true;
        }, { passive: false });
        btn.addEventListener('touchend', (e) => {
            e.preventDefault();
            keys[id] = false;
        }, { passive: false });
        btn.addEventListener('touchcancel', (e) => {
            e.preventDefault();
            keys[id] = false;
        }, { passive: false });
    });
    
    // 攻撃ボタン - タッチ最適化とダブルタップ防止
    const attackBtnA = document.getElementById('btnA');
    addTouchOptimizedListener(attackBtnA, preventDoubleTap(() => attackWithSword()));
    
    const attackBtnB = document.getElementById('btnB');
    addTouchOptimizedListener(attackBtnB, preventDoubleTap(() => throwBomb()));
    
    const attackBtnC = document.getElementById('btnC');
    addTouchOptimizedListener(attackBtnC, preventDoubleTap(() => throwShuriken()));
    
    // iOS Safari のバウンススクロール防止
    document.addEventListener('touchmove', (e) => {
        if (e.target === document.body || e.target === document.documentElement) {
            e.preventDefault();
        }
    }, { passive: false });
    
    // 画面の向き変更時のリサイズ処理
    window.addEventListener('orientationchange', () => {
        setTimeout(() => {
            // キャンバスのサイズを再計算
            if (canvas) {
                resizeCanvas();
            }
        }, 100);
    });
    
    window.addEventListener('resize', () => {
        if (canvas) {
            resizeCanvas();
        }
    });
}

// キャンバスのリサイズ処理
function resizeCanvas() {
    if (!canvas) return;
    
    const maxWidth = window.innerWidth - 40;
    const maxHeight = window.innerHeight - 200;
    const aspectRatio = GAME_CONFIG.canvasWidth / GAME_CONFIG.canvasHeight;
    
    let newWidth = GAME_CONFIG.canvasWidth;
    let newHeight = GAME_CONFIG.canvasHeight;
    
    if (maxWidth < GAME_CONFIG.canvasWidth) {
        newWidth = maxWidth;
        newHeight = newWidth / aspectRatio;
    }
    
    if (maxHeight < newHeight) {
        newHeight = maxHeight;
        newWidth = newHeight * aspectRatio;
    }
    
    canvas.style.width = newWidth + 'px';
    canvas.style.height = newHeight + 'px';
}

function showScreen(screenId) {
    document.querySelectorAll('.screen').forEach(s => s.classList.add('hidden'));
    document.getElementById(screenId).classList.remove('hidden');
    
    // 画面に応じてBGMを切り替え（ゲーム画面以外の場合のみ）
    if (screenId === 'startScreen' || screenId === 'tutorialScreen') {
        // タイトル/チュートリアル画面ではタイトルBGMを再生
        if (bgm.current !== bgm.title) {
            playBGM('title');
        }
    } else if (screenId === 'gameOverScreen') {
        // ゲームオーバー画面ではBGMを停止（既にgameOver関数で停止済み）
        // ここでは何もしない
    }
}

function startGame() {
    playSound('start');
    resetGame();
    startStage(1);
    showScreen('gameScreen');
    playBGM('gameplay');
}

function resetGame() {
    gameState = { currentStage: 1, totalStages: 5, isPlaying: false, startTime: 0, elapsedTime: 0, totalTime: 0, shurikenCount: 3, bombCount: 1, alertLevel: 0 };
}

// BGMの初期化
function initBGM() {
    // 場面1: タイトル/メニュー/チュートリアル画面用
    bgm.title = new Audio('audio/Moonlit Shadows.mp3');
    bgm.title.loop = true;
    bgm.title.volume = 0.5;
    
    // 場面2: ゲーム中（通常・警戒度50%未満）
    bgm.gameplay = new Audio('audio/Shadow in the Fog.mp3');
    bgm.gameplay.loop = true;
    bgm.gameplay.volume = 0.4;
    
    // 場面3: ゲーム中（警戒度50%以上・緊張シーン）
    bgm.tense = new Audio('audio/Shadow in the Fog (1).mp3');
    bgm.tense.loop = true;
    bgm.tense.volume = 0.5;
    
    // 場面4: エンディング/ゲームクリア画面用
    bgm.ending = new Audio('audio/Moonlit Shadows (1).mp3');
    bgm.ending.loop = false;
    bgm.ending.volume = 0.6;
    
    // エラーハンドリング
    Object.values(bgm).forEach(audio => {
        if (audio && audio instanceof Audio) {
            audio.addEventListener('error', (e) => {
                console.log('BGM load error:', e);
            });
        }
    });
}

function startStage(stageNum) {
    gameState.currentStage = stageNum;
    gameState.isPlaying = true;
    gameState.startTime = Date.now();
    gameState.elapsedTime = 0;
    gameState.shurikenCount = 3;
    gameState.bombCount = 1;
    gameState.alertLevel = 0;
    
    document.getElementById('currentStage').textContent = stageNum;
    updateWeaponDisplay();
    updateAlertDisplay();
    generateStage(stageNum);
    
    if (timerInterval) clearInterval(timerInterval);
    timerInterval = setInterval(updateTimer, 100);
    gameLoop();
}

function generateStage(stageNum) {
    enemies = [];
    obstacles = [];
    hideSpots = [];
    lanterns = [];
    particles = [];
    projectiles = [];
    slashEffects = [];
    
    player.x = 50;
    player.y = 50;
    player.isHiding = false;
    player.direction = 0;
    
    goal.x = GAME_CONFIG.canvasWidth - 100;
    goal.y = GAME_CONFIG.canvasHeight - 100;
    
    createWalls(stageNum);
    createHideSpots(stageNum);
    createLanterns(stageNum);
    createEnemies(stageNum);
}

function createWalls(stageNum) {
    const w = 20;
    obstacles.push({ x: 0, y: 0, width: GAME_CONFIG.canvasWidth, height: w });
    obstacles.push({ x: 0, y: GAME_CONFIG.canvasHeight - w, width: GAME_CONFIG.canvasWidth, height: w });
    obstacles.push({ x: 0, y: 0, width: w, height: GAME_CONFIG.canvasHeight });
    obstacles.push({ x: GAME_CONFIG.canvasWidth - w, y: 0, width: w, height: GAME_CONFIG.canvasHeight });
    
    if (stageNum >= 2) {
        obstacles.push({ x: 200, y: 150, width: 20, height: 200 });
        obstacles.push({ x: 500, y: 250, width: 20, height: 200 });
    }
    if (stageNum >= 4) {
        obstacles.push({ x: 350, y: 100, width: 100, height: 20 });
        obstacles.push({ x: 400, y: 400, width: 150, height: 20 });
    }
}

function createHideSpots(stageNum) {
    const spots = [
        { x: 150, y: 200, width: 40, height: 45, type: 'plant' },
        { x: 400, y: 150, width: 40, height: 40, type: 'box' },
        { x: 600, y: 350, width: 50, height: 60, type: 'screen' }
    ];
    
    if (stageNum >= 3) {
        spots.push({ x: 250, y: 450, width: 40, height: 45, type: 'plant' });
        spots.push({ x: 550, y: 100, width: 40, height: 40, type: 'box' });
    }
    
    hideSpots = spots;
}

function createLanterns(stageNum) {
    // 行燈を配置
    lanterns = [
        { x: 120, y: 80 },
        { x: 680, y: 80 },
        { x: 120, y: 480 },
        { x: 680, y: 480 },
        { x: 400, y: 280 }
    ];
    
    if (stageNum >= 3) {
        lanterns.push({ x: 300, y: 200 });
        lanterns.push({ x: 500, y: 400 });
    }
}

function createEnemies(stageNum) {
    const configs = {
        1: [
            { x: 300, y: 300, type: 'warrior', behavior: 'patrol', path: [[300, 300], [300, 450], [450, 450], [450, 300]], waitTime: 0, waitMax: 60 },
            { x: 500, y: 200, type: 'warrior', behavior: 'guard', path: [[500, 200]], waitTime: 0, waitMax: 80, guardAngles: [0, Math.PI/2, Math.PI, -Math.PI/2] }
        ],
        2: [
            { x: 250, y: 250, type: 'warrior', behavior: 'zigzag', path: [[250, 250], [380, 250], [320, 380], [250, 380]], waitTime: 0, waitMax: 40 },
            { x: 450, y: 300, type: 'samurai', behavior: 'rush', path: [[450, 300], [600, 300], [600, 450], [450, 450]], waitTime: 0, waitMax: 0 },
            { x: 600, y: 150, type: 'warrior', behavior: 'random', path: [[600, 150], [700, 150], [700, 280], [600, 280], [650, 200]], waitTime: 0, waitMax: 120 }
        ],
        3: [
            { x: 200, y: 200, type: 'warrior', behavior: 'patrol', path: [[200, 200], [320, 200], [320, 320], [200, 320]], waitTime: 0, waitMax: 60 },
            { x: 400, y: 250, type: 'samurai', behavior: 'rush', path: [[400, 250], [550, 250], [550, 400], [400, 400]], waitTime: 0, waitMax: 0 },
            { x: 550, y: 400, type: 'samurai', behavior: 'zigzag', path: [[550, 400], [680, 400], [620, 530], [550, 530]], waitTime: 0, waitMax: 50 },
            { x: 180, y: 450, type: 'warrior', behavior: 'guard', path: [[180, 450]], waitTime: 0, waitMax: 60, guardAngles: [0, Math.PI/4, Math.PI/2, -Math.PI/2] },
            { x: 300, y: 450, type: 'ghost', behavior: 'chase', path: [], waitTime: 0, waitMax: 0 }
        ],
        4: [
            { x: 250, y: 200, type: 'samurai', behavior: 'rush', path: [[250, 200], [380, 200], [380, 330], [250, 330]], waitTime: 0, waitMax: 0 },
            { x: 450, y: 250, type: 'samurai', behavior: 'zigzag', path: [[450, 250], [580, 250], [520, 380], [450, 380]], waitTime: 0, waitMax: 30 },
            { x: 600, y: 350, type: 'samurai', behavior: 'patrol', path: [[600, 350], [730, 350], [730, 480], [600, 480]], waitTime: 0, waitMax: 50 },
            { x: 350, y: 450, type: 'ghost', behavior: 'chase', path: [], waitTime: 0, waitMax: 0 },
            { x: 200, y: 350, type: 'warrior', behavior: 'guard', path: [[200, 350]], waitTime: 0, waitMax: 70, guardAngles: [0, Math.PI/3, Math.PI*2/3, Math.PI] },
            { x: 120, y: 250, type: 'warrior', behavior: 'random', path: [[120, 250], [220, 250], [220, 350], [120, 350]], waitTime: 0, waitMax: 100 }
        ],
        5: [
            { x: 200, y: 150, type: 'samurai', behavior: 'rush', path: [[200, 150], [330, 150], [330, 280], [200, 280]], waitTime: 0, waitMax: 0 },
            { x: 400, y: 200, type: 'samurai', behavior: 'zigzag', path: [[400, 200], [530, 200], [470, 330], [400, 330]], waitTime: 0, waitMax: 40 },
            { x: 550, y: 300, type: 'samurai', behavior: 'rush', path: [[550, 300], [680, 300], [680, 430], [550, 430]], waitTime: 0, waitMax: 0 },
            { x: 300, y: 400, type: 'ghost', behavior: 'chase', path: [], waitTime: 0, waitMax: 0 },
            { x: 500, y: 450, type: 'samurai', behavior: 'patrol', path: [[500, 450], [630, 450], [630, 550], [500, 550]], waitTime: 0, waitMax: 60 },
            { x: 650, y: 180, type: 'ghost', behavior: 'chase', path: [], waitTime: 0, waitMax: 0 },
            { x: 150, y: 400, type: 'warrior', behavior: 'guard', path: [[150, 400]], waitTime: 0, waitMax: 50, guardAngles: [0, Math.PI/2, Math.PI, -Math.PI/2] }
        ]
    };
    
    const config = configs[stageNum] || configs[1];
    
    config.forEach(e => {
        enemies.push({
            x: e.x,
            y: e.y,
            width: 30,
            height: 40,
            type: e.type,
            behavior: e.behavior,
            speed: e.type === 'samurai' ? GAME_CONFIG.samuraiSpeed : e.type === 'ghost' ? GAME_CONFIG.ghostSpeed : GAME_CONFIG.enemySpeed,
            path: e.path,
            pathIndex: 0,
            direction: 0,
            waitTime: e.waitTime,
            waitMax: e.waitMax,
            isWaiting: false,
            guardAngles: e.guardAngles || [],
            guardAngleIndex: 0
        });
    });
}

function updateTimer() {
    if (!gameState.isPlaying) return;
    gameState.elapsedTime = (Date.now() - gameState.startTime) / 1000;
    document.getElementById('timeDisplay').textContent = gameState.elapsedTime.toFixed(1);
}

function updateWeaponDisplay() {
    document.getElementById('shurikenCount').textContent = gameState.shurikenCount;
    document.getElementById('bombCount').textContent = gameState.bombCount;
}

function updateAlertDisplay() {
    document.getElementById('alertValue').textContent = Math.floor(gameState.alertLevel);
}

function increaseAlert(amount) {
    gameState.alertLevel = Math.min(100, gameState.alertLevel + amount);
    updateAlertDisplay();
    updateBGMByAlertLevel(); // 警戒度に応じてBGMを切り替え
    if (gameState.alertLevel >= 100) gameOver('警戒レベルが最大に達した！');
}

// 武器攻撃
function attackWithSword() {
    if (!gameState.isPlaying) return;
    
    playSound('slash');
    
    slashEffects.push({
        x: player.x + player.width / 2,
        y: player.y + player.height / 2,
        angle: player.direction,
        life: 15
    });
    
    enemies = enemies.filter(enemy => {
        if (enemy.type === 'ghost') return true; // 幽霊は倒せない
        
        const dist = Math.hypot(enemy.x - player.x, enemy.y - player.y);
        if (dist < GAME_CONFIG.swordRange) {
            createBloodEffect(enemy.x + enemy.width / 2, enemy.y + enemy.height / 2);
            return false;
        }
        return true;
    });
}

function throwShuriken() {
    if (!gameState.isPlaying || gameState.shurikenCount <= 0) return;
    
    gameState.shurikenCount--;
    updateWeaponDisplay();
    playSound('throw');
    
    let nearestEnemy = null;
    let nearestDist = GAME_CONFIG.shurikenRange;
    
    enemies.forEach(enemy => {
        if (enemy.type === 'ghost') return; // 幽霊は無視
        const dist = Math.hypot(enemy.x - player.x, enemy.y - player.y);
        if (dist < nearestDist) {
            nearestDist = dist;
            nearestEnemy = enemy;
        }
    });
    
    let targetX, targetY;
    if (nearestEnemy) {
        targetX = nearestEnemy.x + nearestEnemy.width / 2;
        targetY = nearestEnemy.y + nearestEnemy.height / 2;
    } else {
        targetX = player.x + Math.cos(player.direction) * 200;
        targetY = player.y + Math.sin(player.direction) * 200;
    }
    
    const angle = Math.atan2(targetY - player.y, targetX - player.x);
    
    projectiles.push({
        type: 'shuriken',
        x: player.x + player.width / 2,
        y: player.y + player.height / 2,
        vx: Math.cos(angle) * GAME_CONFIG.shurikenSpeed,
        vy: Math.sin(angle) * GAME_CONFIG.shurikenSpeed,
        rotation: 0,
        life: 100
    });
}

function throwBomb() {
    if (!gameState.isPlaying || gameState.bombCount <= 0) return;
    
    gameState.bombCount--;
    updateWeaponDisplay();
    playSound('throw');
    
    const targetX = player.x + Math.cos(player.direction) * 150;
    const targetY = player.y + Math.sin(player.direction) * 150;
    const angle = Math.atan2(targetY - player.y, targetX - player.x);
    
    projectiles.push({
        type: 'bomb',
        x: player.x + player.width / 2,
        y: player.y + player.height / 2,
        vx: Math.cos(angle) * 6,
        vy: Math.sin(angle) * 6,
        life: 30
    });
    
    increaseAlert(20);
}

function createBloodEffect(x, y) {
    for (let i = 0; i < 30; i++) {
        particles.push({
            x: x,
            y: y,
            vx: (Math.random() - 0.5) * 6,
            vy: (Math.random() - 0.5) * 6 - 2,
            life: 40,
            color: '#8b0000',
            size: Math.random() * 4 + 2
        });
    }
}

function createExplosion(x, y) {
    playSound('explosion');
    
    for (let i = 0; i < 50; i++) {
        particles.push({
            x: x,
            y: y,
            vx: (Math.random() - 0.5) * 10,
            vy: (Math.random() - 0.5) * 10,
            life: 50,
            color: ['#ff4500', '#ff8c00', '#ffd700'][Math.floor(Math.random() * 3)],
            size: Math.random() * 8 + 4
        });
    }
    
    enemies = enemies.filter(enemy => {
        if (enemy.type === 'ghost') return true; // 幽霊は倒せない
        
        const dist = Math.hypot(enemy.x - x, enemy.y - y);
        if (dist < GAME_CONFIG.bombRange) {
            createBloodEffect(enemy.x + enemy.width / 2, enemy.y + enemy.height / 2);
            return false;
        }
        return true;
    });
}

function assassinateLord() {
    if (!gameState.isPlaying) return;
    
    stopBGM();
    gameState.isPlaying = false;
    
    // 暗殺ボタンを隠す
    document.getElementById('assassinateBtn').classList.add('hidden');
    
    // 「天誅！」の音声
    playTenchuSound();
    
    // 忍者が殿様に向かって斬りつけるアニメーション
    let assassinationFrame = 0;
    const totalFrames = 30;
    const startX = player.x;
    const startY = player.y;
    const targetX = goal.x + goal.width / 2 - player.width / 2;
    const targetY = goal.y + goal.height / 2 - player.height / 2;
    
    const assassinationInterval = setInterval(() => {
        assassinationFrame++;
        
        // 忍者を殿様に向かって移動
        const progress = assassinationFrame / totalFrames;
        player.x = startX + (targetX - startX) * progress;
        player.y = startY + (targetY - startY) * progress;
        player.direction = Math.atan2(targetY - startY, targetX - startX);
        
        // 斬撃エフェクト
        if (assassinationFrame > totalFrames * 0.7) {
            slashEffects.push({
                x: goal.x + goal.width / 2,
                y: goal.y + goal.height / 2,
                angle: Math.random() * Math.PI * 2,
                life: 20
            });
        }
        
        if (assassinationFrame >= totalFrames) {
            clearInterval(assassinationInterval);
            
            // 大量の血しぶき
            for (let i = 0; i < 150; i++) {
                particles.push({
                    x: goal.x + goal.width / 2,
                    y: goal.y + goal.height / 2,
                    vx: (Math.random() - 0.5) * 15,
                    vy: (Math.random() - 0.5) * 15 - 5,
                    life: 80,
                    color: '#ff0000',
                    size: Math.random() * 6 + 3
                });
            }
            
            // 画面フラッシュ
            let flashCount = 0;
            const flashInterval = setInterval(() => {
                canvas.style.filter = flashCount % 2 === 0 ? 'brightness(2) saturate(0) sepia(1) hue-rotate(-50deg)' : 'none';
                flashCount++;
                if (flashCount > 8) {
                    clearInterval(flashInterval);
                    canvas.style.filter = 'none';
                    setTimeout(() => stageClear(), 1000);
                }
            }, 100);
        }
    }, 33); // 30fps
}

function gameLoop() {
    if (!gameState.isPlaying) return;
    update();
    draw();
    requestAnimationFrame(gameLoop);
}

function update() {
    let dx = 0, dy = 0;
    
    if (keys['ArrowUp'] || keys['upBtn']) dy = -player.speed;
    if (keys['ArrowDown'] || keys['downBtn']) dy = player.speed;
    if (keys['ArrowLeft'] || keys['leftBtn']) dx = -player.speed;
    if (keys['ArrowRight'] || keys['rightBtn']) dx = player.speed;
    
    if (dx !== 0 || dy !== 0) {
        player.direction = Math.atan2(dy, dx);
    }
    
    const newX = player.x + dx;
    const newY = player.y + dy;
    
    let canMove = true;
    for (let obs of obstacles) {
        if (checkCollision({ x: newX, y: newY, width: player.width, height: player.height }, obs)) {
            canMove = false;
            break;
        }
    }
    
    if (canMove) {
        player.x = newX;
        player.y = newY;
    }
    
    player.x = Math.max(20, Math.min(player.x, GAME_CONFIG.canvasWidth - player.width - 20));
    player.y = Math.max(20, Math.min(player.y, GAME_CONFIG.canvasHeight - player.height - 20));
    
    player.isHiding = false;
    for (let spot of hideSpots) {
        if (checkCollision(player, spot)) {
            player.isHiding = true;
            break;
        }
    }
    
    // 敵の移動
    enemies.forEach(enemy => {
        if (enemy.behavior === 'chase') {
            // 追跡型（幽霊）
            const dx = player.x - enemy.x;
            const dy = player.y - enemy.y;
            const dist = Math.sqrt(dx * dx + dy * dy);
            
            if (dist > 5) {
                enemy.x += (dx / dist) * enemy.speed;
                enemy.y += (dy / dist) * enemy.speed;
                enemy.direction = Math.atan2(dy, dx);
            }
        } else if (enemy.behavior === 'guard') {
            // 定点警備（その場で向きを変える）
            if (enemy.isWaiting) {
                enemy.waitTime--;
                if (enemy.waitTime <= 0) {
                    enemy.isWaiting = false;
                    enemy.guardAngleIndex = (enemy.guardAngleIndex + 1) % enemy.guardAngles.length;
                    enemy.direction = enemy.guardAngles[enemy.guardAngleIndex];
                }
            } else {
                enemy.isWaiting = true;
                enemy.waitTime = enemy.waitMax;
            }
        } else if (enemy.behavior === 'rush') {
            // 急速巡回（止まらず速く動く）
            const target = enemy.path[enemy.pathIndex];
            const dx = target[0] - enemy.x;
            const dy = target[1] - enemy.y;
            const dist = Math.sqrt(dx * dx + dy * dy);
            
            if (dist < 5) {
                enemy.pathIndex = (enemy.pathIndex + 1) % enemy.path.length;
            } else {
                const alertBonus = gameState.alertLevel / 100;
                enemy.x += (dx / dist) * enemy.speed * 1.5 * (1 + alertBonus); // 1.5倍速
                enemy.y += (dy / dist) * enemy.speed * 1.5 * (1 + alertBonus);
                enemy.direction = Math.atan2(dy, dx);
            }
        } else if (enemy.behavior === 'zigzag') {
            // ジグザグ移動
            if (enemy.isWaiting) {
                enemy.waitTime--;
                if (enemy.waitTime <= 0) {
                    enemy.isWaiting = false;
                }
                return;
            }
            
            const target = enemy.path[enemy.pathIndex];
            const dx = target[0] - enemy.x;
            const dy = target[1] - enemy.y;
            const dist = Math.sqrt(dx * dx + dy * dy);
            
            if (dist < 5) {
                enemy.pathIndex = (enemy.pathIndex + 1) % enemy.path.length;
                
                if (Math.random() < 0.4) {
                    enemy.isWaiting = true;
                    enemy.waitTime = enemy.waitMax;
                }
            } else {
                const alertBonus = gameState.alertLevel / 100;
                const zigzagOffset = Math.sin(Date.now() / 200 + enemy.x) * 15;
                enemy.x += (dx / dist) * enemy.speed * (1 + alertBonus) + Math.cos(enemy.direction + Math.PI/2) * 0.5;
                enemy.y += (dy / dist) * enemy.speed * (1 + alertBonus) + Math.sin(enemy.direction + Math.PI/2) * 0.5;
                enemy.direction = Math.atan2(dy, dx);
            }
        } else if (enemy.behavior === 'patrol' || enemy.behavior === 'random') {
            // 既存の巡回・ランダム
            if (enemy.isWaiting) {
                enemy.waitTime--;
                if (enemy.waitTime <= 0) {
                    enemy.isWaiting = false;
                }
                return;
            }
            
            const target = enemy.path[enemy.pathIndex];
            const dx = target[0] - enemy.x;
            const dy = target[1] - enemy.y;
            const dist = Math.sqrt(dx * dx + dy * dy);
            
            if (dist < 5) {
                enemy.pathIndex = (enemy.pathIndex + 1) % enemy.path.length;
                
                if (enemy.behavior === 'random' && Math.random() < 0.3) {
                    enemy.isWaiting = true;
                    enemy.waitTime = enemy.waitMax;
                }
            } else {
                const alertBonus = gameState.alertLevel / 100;
                enemy.x += (dx / dist) * enemy.speed * (1 + alertBonus);
                enemy.y += (dy / dist) * enemy.speed * (1 + alertBonus);
                enemy.direction = Math.atan2(dy, dx);
            }
        }
    });
    
    // 敵との接触判定
    if (!player.isHiding) {
        for (let enemy of enemies) {
            if (checkCollision(player, enemy)) {
                if (enemy.type === 'ghost' || isPlayerInEnemyVision(player, enemy)) {
                    increaseAlert(15);
                    playSound('caught');
                }
            }
        }
    }
    
    // 飛び道具更新
    projectiles = projectiles.filter(proj => {
        proj.x += proj.vx;
        proj.y += proj.vy;
        proj.life--;
        
        if (proj.type === 'shuriken') {
            proj.rotation += 0.3;
            
            // 当たり判定を拡大（20 → 30）
            for (let i = enemies.length - 1; i >= 0; i--) {
                const enemy = enemies[i];
                if (enemy.type === 'ghost') continue;
                
                const dist = Math.hypot((enemy.x + enemy.width/2) - proj.x, (enemy.y + enemy.height/2) - proj.y);
                if (dist < 30) { // 判定範囲を拡大
                    createBloodEffect(enemy.x + enemy.width / 2, enemy.y + enemy.height / 2);
                    enemies.splice(i, 1);
                    return false;
                }
            }
        } else if (proj.type === 'bomb') {
            if (proj.life <= 0) {
                createExplosion(proj.x, proj.y);
                return false;
            }
        }
        
        return proj.life > 0 && proj.x > 0 && proj.x < GAME_CONFIG.canvasWidth && proj.y > 0 && proj.y < GAME_CONFIG.canvasHeight;
    });
    
    particles = particles.filter(p => {
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.3;
        p.life--;
        return p.life > 0;
    });
    
    slashEffects = slashEffects.filter(s => {
        s.life--;
        return s.life > 0;
    });
    
    const distToLord = Math.hypot(player.x - goal.x, player.y - goal.y);
    if (distToLord < 80) {
        document.getElementById('assassinateBtn').classList.remove('hidden');
    } else {
        document.getElementById('assassinateBtn').classList.add('hidden');
    }
}

function draw() {
    // 夜空の背景
    const gradient = ctx.createLinearGradient(0, 0, 0, GAME_CONFIG.canvasHeight);
    gradient.addColorStop(0, '#0a0a1a');
    gradient.addColorStop(1, '#1a1a2e');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, GAME_CONFIG.canvasWidth, GAME_CONFIG.canvasHeight);
    
    // 月
    ctx.fillStyle = '#f0e68c';
    ctx.beginPath();
    ctx.arc(700, 80, 40, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#e6db74';
    ctx.beginPath();
    ctx.arc(710, 75, 35, 0, Math.PI * 2);
    ctx.fill();
    
    // 壁
    ctx.fillStyle = '#2c2416';
    obstacles.forEach(obs => ctx.fillRect(obs.x, obs.y, obs.width, obs.height));
    
    // 行燈（あんどん）
    lanterns.forEach(lantern => {
        const flicker = Math.sin(Date.now() / 150 + lantern.x) * 1.5 + 6;
        
        // 光の範囲
        const glowGradient = ctx.createRadialGradient(lantern.x, lantern.y + 15, 0, lantern.x, lantern.y + 15, 60 + flicker);
        glowGradient.addColorStop(0, 'rgba(255, 200, 100, 0.3)');
        glowGradient.addColorStop(0.5, 'rgba(255, 180, 80, 0.1)');
        glowGradient.addColorStop(1, 'rgba(255, 160, 60, 0)');
        ctx.fillStyle = glowGradient;
        ctx.fillRect(lantern.x - 70, lantern.y - 55, 140, 140);
        
        // 木枠
        ctx.fillStyle = '#3e2723';
        ctx.fillRect(lantern.x - 15, lantern.y, 4, 40);
        ctx.fillRect(lantern.x + 11, lantern.y, 4, 40);
        ctx.fillRect(lantern.x - 15, lantern.y, 30, 4);
        ctx.fillRect(lantern.x - 15, lantern.y + 36, 30, 4);
        
        // 和紙
        ctx.fillStyle = 'rgba(255, 248, 220, 0.8)';
        ctx.fillRect(lantern.x - 11, lantern.y + 4, 22, 32);
        
        // 炎
        ctx.fillStyle = `rgba(255, 140, 0, ${0.7 + Math.sin(Date.now() / 100 + lantern.x) * 0.3})`;
        ctx.beginPath();
        ctx.arc(lantern.x, lantern.y + 20, flicker, 0, Math.PI * 2);
        ctx.fill();
        
        ctx.fillStyle = `rgba(255, 200, 50, ${0.8 + Math.sin(Date.now() / 80 + lantern.x) * 0.2})`;
        ctx.beginPath();
        ctx.arc(lantern.x, lantern.y + 20, flicker * 0.6, 0, Math.PI * 2);
        ctx.fill();
    });
    
    // 隠れ場所
    hideSpots.forEach(spot => {
        if (spot.type === 'plant') drawPlant(spot.x, spot.y);
        else if (spot.type === 'box') drawBox(spot.x, spot.y);
        else if (spot.type === 'screen') drawScreen(spot.x, spot.y);
    });
    
    // ゴール（殿様）
    drawLord(goal.x, goal.y);
    
    // 敵
    enemies.forEach(enemy => {
        if (enemy.type !== 'ghost') {
            ctx.fillStyle = 'rgba(255, 0, 0, 0.1)';
            ctx.beginPath();
            ctx.moveTo(enemy.x + enemy.width / 2, enemy.y + enemy.height / 2);
            ctx.arc(enemy.x + enemy.width / 2, enemy.y + enemy.height / 2, 100, enemy.direction - Math.PI / 6, enemy.direction + Math.PI / 6);
            ctx.closePath();
            ctx.fill();
        }
        
        if (enemy.type === 'samurai') drawSamurai(enemy.x, enemy.y, enemy.direction);
        else if (enemy.type === 'ghost') drawGhost(enemy.x, enemy.y);
        else drawWarrior(enemy.x, enemy.y, enemy.direction);
    });
    
    // 飛び道具
    projectiles.forEach(proj => {
        if (proj.type === 'shuriken') {
            ctx.save();
            ctx.translate(proj.x, proj.y);
            ctx.rotate(proj.rotation);
            drawShuriken(0, 0);
            ctx.restore();
        } else if (proj.type === 'bomb') {
            drawBomb(proj.x, proj.y);
        }
    });
    
    // パーティクル
    particles.forEach(p => {
        ctx.fillStyle = p.color;
        ctx.globalAlpha = p.life / 40;
        ctx.fillRect(p.x, p.y, p.size, p.size);
        ctx.globalAlpha = 1;
    });
    
    // 斬撃エフェクト
    slashEffects.forEach(s => {
        ctx.save();
        ctx.translate(s.x, s.y);
        ctx.rotate(s.angle);
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 4;
        ctx.globalAlpha = s.life / 15;
        ctx.beginPath();
        ctx.moveTo(-30, 0);
        ctx.lineTo(30, 0);
        ctx.stroke();
        ctx.globalAlpha = 1;
        ctx.restore();
    });
    
    // プレイヤー
    if (player.isHiding) ctx.globalAlpha = 0.3;
    drawNinja(player.x, player.y);
    
    if (!player.isHiding) {
        ctx.save();
        ctx.translate(player.x + player.width / 2, player.y + player.height / 2);
        ctx.rotate(player.direction);
        drawSwordInHand(15, 0);
        ctx.restore();
    }
    
    ctx.globalAlpha = 1.0;
}

// キャラクター描画
function drawNinja(x, y) {
    ctx.fillStyle = '#000';
    ctx.fillRect(x + 5, y + 10, 20, 25);
    ctx.fillRect(x + 3, y, 24, 15);
    ctx.fillStyle = '#fff';
    ctx.fillRect(x + 8, y + 5, 4, 3);
    ctx.fillRect(x + 18, y + 5, 4, 3);
}

function drawSwordInHand(x, y) {
    ctx.strokeStyle = '#c0c0c0';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 25, y);
    ctx.stroke();
    
    ctx.fillStyle = '#8b4513';
    ctx.fillRect(x - 8, y - 2, 8, 4);
}

function drawWarrior(x, y, dir) {
    // 体（灰色の着物）
    ctx.fillStyle = '#7f8c8d';
    ctx.fillRect(x + 5, y + 15, 20, 20);
    
    // 袖
    ctx.fillStyle = '#95a5a6';
    ctx.fillRect(x + 2, y + 18, 6, 10);
    ctx.fillRect(x + 22, y + 18, 6, 10);
    
    // 帯
    ctx.fillStyle = '#34495e';
    ctx.fillRect(x + 7, y + 24, 16, 4);
    
    // 頭
    ctx.fillStyle = '#f0d9b5';
    ctx.fillRect(x + 8, y + 2, 14, 13);
    
    // 髷（まげ）
    ctx.fillStyle = '#000';
    ctx.fillRect(x + 12, y, 6, 5);
    
    // 刀
    ctx.strokeStyle = '#888';
    ctx.lineWidth = 2;
    const swordX = x + 15 + Math.cos(dir) * 12;
    const swordY = y + 25 + Math.sin(dir) * 12;
    ctx.beginPath();
    ctx.moveTo(x + 15, y + 25);
    ctx.lineTo(swordX, swordY);
    ctx.stroke();
}

function drawSamurai(x, y, dir) {
    // 鎧（赤）
    ctx.fillStyle = '#c0392b';
    ctx.fillRect(x + 4, y + 15, 22, 22);
    
    // 鎧の模様（威糸）
    ctx.strokeStyle = '#922b21';
    ctx.lineWidth = 1;
    for (let i = 0; i < 4; i++) {
        ctx.beginPath();
        ctx.moveTo(x + 4, y + 17 + i * 5);
        ctx.lineTo(x + 26, y + 17 + i * 5);
        ctx.stroke();
    }
    
    // 肩当て
    ctx.fillStyle = '#8b0000';
    ctx.fillRect(x, y + 14, 6, 8);
    ctx.fillRect(x + 24, y + 14, 6, 8);
    
    // 兜（大きく立派）
    ctx.fillStyle = '#8b0000';
    ctx.fillRect(x + 3, y, 24, 15);
    
    // 兜の縁
    ctx.fillStyle = '#ffd700';
    ctx.fillRect(x + 3, y + 12, 24, 3);
    
    // 前立て（金の角）
    ctx.fillStyle = '#ffd700';
    ctx.fillRect(x + 2, y + 2, 4, 10);
    ctx.fillRect(x + 24, y + 2, 4, 10);
    
    // 頬当て
    ctx.fillStyle = '#8b0000';
    ctx.fillRect(x + 5, y + 15, 4, 5);
    ctx.fillRect(x + 21, y + 15, 4, 5);
    
    // 金色の刀（太くて立派）
    ctx.strokeStyle = '#ffd700';
    ctx.lineWidth = 4;
    const swordX = x + 15 + Math.cos(dir) * 15;
    const swordY = y + 25 + Math.sin(dir) * 15;
    ctx.beginPath();
    ctx.moveTo(x + 15, y + 25);
    ctx.lineTo(swordX, swordY);
    ctx.stroke();
    
    // 刀の鍔
    ctx.fillStyle = '#ffd700';
    ctx.beginPath();
    ctx.arc(x + 15, y + 25, 3, 0, Math.PI * 2);
    ctx.fill();
}

function drawGhost(x, y) {
    const floatOffset = Math.sin(Date.now() / 200 + x) * 3;
    const ghostY = y + floatOffset;
    
    // 半透明の白い体
    ctx.globalAlpha = 0.7;
    
    // 体（白い布のような形）
    ctx.fillStyle = '#f0f0f0';
    ctx.beginPath();
    ctx.arc(x + 15, ghostY + 15, 15, Math.PI, 0);
    ctx.lineTo(x + 30, ghostY + 35);
    ctx.lineTo(x + 25, ghostY + 40);
    ctx.lineTo(x + 20, ghostY + 35);
    ctx.lineTo(x + 15, ghostY + 40);
    ctx.lineTo(x + 10, ghostY + 35);
    ctx.lineTo(x + 5, ghostY + 40);
    ctx.lineTo(x, ghostY + 35);
    ctx.closePath();
    ctx.fill();
    
    // 顔（恐ろしい）
    ctx.fillStyle = '#1a1a1a';
    
    // 目（空洞）
    ctx.beginPath();
    ctx.arc(x + 9, ghostY + 13, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x + 21, ghostY + 13, 3, 0, Math.PI * 2);
    ctx.fill();
    
    // 口（開いた恐ろしい口）
    ctx.beginPath();
    ctx.arc(x + 15, ghostY + 22, 5, 0, Math.PI);
    ctx.fill();
    
    // オーラ（薄い青白い光）
    ctx.globalAlpha = 0.2;
    const auraGradient = ctx.createRadialGradient(x + 15, ghostY + 20, 0, x + 15, ghostY + 20, 40);
    auraGradient.addColorStop(0, 'rgba(200, 220, 255, 0.4)');
    auraGradient.addColorStop(1, 'rgba(200, 220, 255, 0)');
    ctx.fillStyle = auraGradient;
    ctx.fillRect(x - 25, ghostY - 20, 80, 80);
    
    ctx.globalAlpha = 1;
}

function drawLord(x, y) {
    ctx.fillStyle = '#ffd700';
    ctx.fillRect(x + 5, y + 15, 40, 30);
    ctx.fillStyle = '#f39c12';
    for (let i = 0; i < 3; i++) {
        ctx.fillRect(x + 10, y + 20 + i * 8, 5, 5);
        ctx.fillRect(x + 35, y + 20 + i * 8, 5, 5);
    }
    ctx.fillStyle = '#f0d9b5';
    ctx.fillRect(x + 15, y + 5, 20, 15);
    ctx.fillStyle = '#000';
    ctx.fillRect(x + 15, y, 20, 8);
    ctx.fillRect(x + 20, y - 5, 10, 5);
    ctx.fillStyle = '#e74c3c';
    ctx.beginPath();
    ctx.moveTo(x + 45, y + 25);
    ctx.lineTo(x + 48, y + 20);
    ctx.lineTo(x + 48, y + 30);
    ctx.closePath();
    ctx.fill();
}

function drawPlant(x, y) {
    ctx.fillStyle = '#8B4513';
    ctx.fillRect(x + 5, y + 25, 30, 20);
    ctx.fillStyle = '#654321';
    ctx.fillRect(x + 5, y + 25, 30, 5);
    ctx.fillStyle = '#27ae60';
    ctx.beginPath();
    ctx.arc(x + 12, y + 15, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x + 20, y + 10, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x + 28, y + 15, 8, 0, Math.PI * 2);
    ctx.fill();
}

function drawBox(x, y) {
    ctx.fillStyle = '#8B4513';
    ctx.fillRect(x, y, 40, 40);
    ctx.strokeStyle = '#654321';
    ctx.lineWidth = 2;
    for (let i = 0; i < 4; i++) {
        ctx.beginPath();
        ctx.moveTo(x, y + i * 10);
        ctx.lineTo(x + 40, y + i * 10);
        ctx.stroke();
    }
    ctx.fillStyle = '#444';
    ctx.fillRect(x + 5, y + 5, 3, 3);
    ctx.fillRect(x + 32, y + 5, 3, 3);
    ctx.fillRect(x + 5, y + 32, 3, 3);
    ctx.fillRect(x + 32, y + 32, 3, 3);
}

function drawScreen(x, y) {
    for (let i = 0; i < 3; i++) {
        ctx.fillStyle = '#f39c12';
        ctx.fillRect(x + i * 16, y, 15, 60);
        ctx.strokeStyle = '#e67e22';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x + i * 16, y + 20);
        ctx.quadraticCurveTo(x + i * 16 + 7, y + 15, x + i * 16 + 15, y + 20);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(x + i * 16, y + 40);
        ctx.quadraticCurveTo(x + i * 16 + 7, y + 35, x + i * 16 + 15, y + 40);
        ctx.stroke();
    }
    ctx.strokeStyle = '#5d4e37';
    ctx.lineWidth = 3;
    ctx.strokeRect(x, y, 48, 60);
}

function drawShuriken(x, y) {
    ctx.fillStyle = '#888';
    for (let i = 0; i < 4; i++) {
        ctx.save();
        ctx.rotate((Math.PI / 2) * i);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(10, -3);
        ctx.lineTo(10, 3);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
    }
    ctx.fillStyle = '#444';
    ctx.beginPath();
    ctx.arc(x, y, 3, 0, Math.PI * 2);
    ctx.fill();
}

function drawBomb(x, y) {
    ctx.fillStyle = '#2c2c2c';
    ctx.beginPath();
    ctx.arc(x, y, 8, 0, Math.PI * 2);
    ctx.fill();
    
    ctx.strokeStyle = '#8b4513';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x, y - 8);
    ctx.lineTo(x + 3, y - 12);
    ctx.stroke();
    
    ctx.fillStyle = '#ff4500';
    ctx.beginPath();
    ctx.arc(x + 3, y - 12, 2, 0, Math.PI * 2);
    ctx.fill();
}

function checkCollision(rect1, rect2) {
    return rect1.x < rect2.x + rect2.width && rect1.x + rect1.width > rect2.x &&
           rect1.y < rect2.y + rect2.height && rect1.y + rect1.height > rect2.y;
}

function isPlayerInEnemyVision(p, e) {
    const dx = p.x - e.x;
    const dy = p.y - e.y;
    const dist = Math.sqrt(dx * dx + dy * dy);
    
    if (dist > 100) return false;
    
    const angleToPlayer = Math.atan2(dy, dx);
    let angleDiff = angleToPlayer - e.direction;
    
    while (angleDiff > Math.PI) angleDiff -= 2 * Math.PI;
    while (angleDiff < -Math.PI) angleDiff += 2 * Math.PI;
    
    return Math.abs(angleDiff) < Math.PI / 6;
}

function stageClear() {
    gameState.isPlaying = false;
    clearInterval(timerInterval);
    stopBGM(); // ステージクリア時はBGMを停止
    playSound('clear');
    
    gameState.totalTime += gameState.elapsedTime;
    
    document.getElementById('clearTime').textContent = `クリアタイム: ${gameState.elapsedTime.toFixed(1)}秒`;
    document.getElementById('clearAlert').textContent = `警戒度: ${Math.floor(gameState.alertLevel)}%`;
    
    if (gameState.currentStage >= gameState.totalStages) {
        gameComplete();
    } else {
        showScreen('clearScreen');
    }
}

function nextStage() {
    startStage(gameState.currentStage + 1);
    showScreen('gameScreen');
    playBGM('gameplay');
}

function gameComplete() {
    document.getElementById('totalTime').textContent = `総クリアタイム: ${gameState.totalTime.toFixed(1)}秒`;
    stopBGM();
    playBGM('ending');
    showScreen('gameCompleteScreen');
}

function gameOver(message) {
    gameState.isPlaying = false;
    clearInterval(timerInterval);
    stopBGM();
    playSound('gameover');
    document.getElementById('gameOverMessage').textContent = message;
    showScreen('gameOverScreen');
}

// BGMを停止
function stopBGM() {
    if (bgm.current) {
        try {
            bgm.current.pause();
            bgm.current.currentTime = 0;
            bgm.current = null;
        } catch (e) {
            console.log('Stop BGM error:', e);
        }
    }
}

// BGMを再生（タイプ指定）
// type: 'title' (場面1), 'gameplay' (場面2), 'tense' (場面3), 'ending' (場面4)
function playBGM(type) {
    stopBGM();
    
    const bgmToPlay = bgm[type];
    if (!bgmToPlay) {
        console.log(`BGM type "${type}" not found`);
        return;
    }
    
    try {
        bgm.current = bgmToPlay;
        // 再生位置を最初に戻す（ループ用）
        bgmToPlay.currentTime = 0;
        const playPromise = bgmToPlay.play();
        if (playPromise !== undefined) {
            playPromise.catch(error => {
                console.log('BGM play error:', error);
                // iOS Safariなど、ユーザー操作が必要な場合は無視
            });
        }
    } catch (e) {
        console.log('BGM play error:', e);
    }
}

// 警戒度に応じてBGMを切り替え（場面2と場面3の切り替え）
function updateBGMByAlertLevel() {
    if (!gameState.isPlaying) return;
    
    // 場面3: 警戒度が50%以上の場合は緊張感のあるBGMに
    if (gameState.alertLevel >= 50) {
        if (bgm.current !== bgm.tense) {
            playBGM('tense');
        }
    } else {
        // 場面2: 通常のゲームBGM
        if (bgm.current !== bgm.gameplay) {
            playBGM('gameplay');
        }
    }
}

function playSound(type) {
    if (!audioContext) return;
    
    try {
        const osc = audioContext.createOscillator();
        const gain = audioContext.createGain();
        
        osc.connect(gain);
        gain.connect(audioContext.destination);
        
        const sounds = {
            select: { freq: 400, duration: 0.1 },
            start: { freq: 600, duration: 0.2 },
            slash: { freq: 1200, duration: 0.1 },
            throw: { freq: 600, duration: 0.15 },
            explosion: { freq: 80, duration: 0.4 },
            caught: { freq: 200, duration: 0.5 },
            clear: { freq: 800, duration: 0.3 },
            gameover: { freq: 150, duration: 0.6 },
            assassinate: { freq: 50, duration: 1.2 }
        };
        
        const sound = sounds[type] || sounds.select;
        
        osc.frequency.value = sound.freq;
        osc.type = type === 'assassinate' || type === 'explosion' ? 'sawtooth' : 'sine';
        gain.gain.value = type === 'assassinate' ? 0.3 : type === 'explosion' ? 0.2 : 0.1;
        
        osc.start();
        osc.stop(audioContext.currentTime + sound.duration);
    } catch (e) {
        console.log('Sound error:', e);
    }
}

// 「天誅！」の音声を生成（改良版）
function playTenchuSound() {
    if (!audioContext) return;
    
    try {
        // より強い「テン」の音
        const osc1 = audioContext.createOscillator();
        const gain1 = audioContext.createGain();
        osc1.connect(gain1);
        gain1.connect(audioContext.destination);
        osc1.frequency.value = 500; // 400 → 500に上げる
        osc1.type = 'square';
        gain1.gain.setValueAtTime(0.5, audioContext.currentTime); // 0.3 → 0.5
        gain1.gain.exponentialRampToValueAtTime(0.01, audioContext.currentTime + 0.2);
        osc1.start(audioContext.currentTime);
        osc1.stop(audioContext.currentTime + 0.2);
        
        // 強い「チュー」の音
        const osc2 = audioContext.createOscillator();
        const gain2 = audioContext.createGain();
        osc2.connect(gain2);
        gain2.connect(audioContext.destination);
        osc2.frequency.value = 350; // 300 → 350
        osc2.type = 'sawtooth';
        gain2.gain.setValueAtTime(0.5, audioContext.currentTime + 0.2); // 0.3 → 0.5
        gain2.gain.exponentialRampToValueAtTime(0.01, audioContext.currentTime + 0.7);
        osc2.start(audioContext.currentTime + 0.2);
        osc2.stop(audioContext.currentTime + 0.7);
        
        // 低音の重み
        const osc3 = audioContext.createOscillator();
        const gain3 = audioContext.createGain();
        osc3.connect(gain3);
        gain3.connect(audioContext.destination);
        osc3.frequency.value = 150;
        osc3.type = 'sine';
        gain3.gain.setValueAtTime(0.4, audioContext.currentTime);
        gain3.gain.exponentialRampToValueAtTime(0.01, audioContext.currentTime + 0.7);
        osc3.start(audioContext.currentTime);
        osc3.stop(audioContext.currentTime + 0.7);
        
        // ノイズ（息の音）強化
        const bufferSize = audioContext.sampleRate * 0.7;
        const buffer = audioContext.createBuffer(1, bufferSize, audioContext.sampleRate);
        const output = buffer.getChannelData(0);
        for (let i = 0; i < bufferSize; i++) {
            output[i] = Math.random() * 2 - 1;
        }
        const noise = audioContext.createBufferSource();
        noise.buffer = buffer;
        const noiseGain = audioContext.createGain();
        const noiseFilter = audioContext.createBiquadFilter();
        noiseFilter.type = 'bandpass';
        noiseFilter.frequency.value = 2000;
        noise.connect(noiseFilter);
        noiseFilter.connect(noiseGain);
        noiseGain.connect(audioContext.destination);
        noiseGain.gain.setValueAtTime(0.2, audioContext.currentTime); // 0.1 → 0.2
        noiseGain.gain.exponentialRampToValueAtTime(0.01, audioContext.currentTime + 0.7);
        noise.start(audioContext.currentTime);
        noise.stop(audioContext.currentTime + 0.7);
        
    } catch (e) {
        console.log('Tenchu sound error:', e);
    }
}

window.addEventListener('load', init);
