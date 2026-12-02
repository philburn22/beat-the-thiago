// Punch types
const MOVES = {
  jab:      { name: "JAB",      mult: 0.8, crit: 0.10 },
  right:    { name: "CROSS",    mult: 1.0, crit: 0.15 },
  left:     { name: "BACKFIST", mult: 0.7, crit: 0.08 },
  uppercut: { name: "UPPERCUT", mult: 1.5, crit: 0.25, breaksGuard: true },
  hook:     { name: "HOOK",     mult: 1.2, crit: 0.20 },
  backfist: { name: "SPIN",     mult: 0.7, crit: 0.08 }
};

// Shop upgrades
const UPGRADES = [
  { id: "gloves", name: "Heavy Gloves", effect: "+25% damage",     baseCost: 30, max: 5 },
  { id: "luck",   name: "Lucky Charm",  effect: "+5% crit chance", baseCost: 40, max: 4 },
  { id: "magnet", name: "Coin Magnet",  effect: "+50% coins",      baseCost: 50, max: 3 }
];

// Unlockable skins, hats, and arenas
const UNLOCKS = [
  { id: "skin-classic",    type: "skin",  value: "🥊", icon: "🥊", name: "Classic Gloves",  cost: 0,   level: 1 },
  { id: "hat-none",        type: "hat",   value: "",   icon: "🚫", name: "No Hat",          cost: 0,   level: 1 },
  { id: "arena-classroom", type: "arena", value: "arena-classroom", icon: "🏫", name: "Classroom", cost: 0, level: 1 },
  { id: "hat-grad",        type: "hat",   value: "🎓", icon: "🎓", name: "Grad Cap",        cost: 40,  level: 1 },
  { id: "skin-robo",       type: "skin",  value: "🦾", icon: "🦾", name: "Robo Fist",       cost: 60,  level: 2 },
  { id: "arena-gym",       type: "arena", value: "arena-gym",       icon: "🏋️", name: "Boxing Gym", cost: 80, level: 2 },
  { id: "hat-party",       type: "hat",   value: "🥳", icon: "🥳", name: "Party Hat",       cost: 90,  level: 3 },
  { id: "arena-lab",       type: "arena", value: "arena-lab",       icon: "💻", name: "Computer Lab", cost: 120, level: 3 },
  { id: "skin-fire",       type: "skin",  value: "🔥", icon: "🔥", name: "Fire Fist",       cost: 140, level: 4 },
  { id: "hat-crown",       type: "hat",   value: "👑", icon: "👑", name: "Crown",           cost: 160, level: 5 },
  { id: "arena-space",     type: "arena", value: "arena-space",     icon: "🚀", name: "Outer Space", cost: 200, level: 6 },
  { id: "skin-lightning",  type: "skin",  value: "⚡", icon: "⚡", name: "Lightning Fist",  cost: 250, level: 7 }
];

// Hit lines
const HIT_LINES = [
  "Is this going to be on the midterm?",
  "Did you link your script at the bottom?",
  "Use addEventListener!",
  "Check the console for errors!",
  "Don't forget the closing tag!",
  "That's a 404 on my face!",
  "Have you tried Live Server?",
  "Nice selector!",
  "OK, OK, office hours are open!"
];
// KO lines
const KO_LINES = [
  "Fine... extra credit for everyone!",
  "I'll be back next level!",
  "Class dismissed!",
  "You passed the lab!"
];

// Time to land the next combo hit (ms)
const COMBO_WINDOW = 1500;

// Game state
let level, coins, thiagoMaxHP, thiagoHP;
let combo, lastHand, comboTimer;
let guarding, lastHitTime, koPause;
let stats, upgrades, owned, equipped;
// Hand used when clicking Thiago
let clickHand = "right";
let greatJobShown = false;
let koTimer;

// Reset game
function resetGame() {
  clearTimeout(koTimer);
  level = 1;
  coins = 0;
  thiagoMaxHP = hpForLevel(level);
  thiagoHP = thiagoMaxHP;

  combo = 0;
  lastHand = "";
  clearTimeout(comboTimer);

  guarding = false;
  lastHitTime = 0;
  koPause = false;

  stats = { punches: 0, left: 0, right: 0, damage: 0, hardest: 0, kos: 0, bestCombo: 0 };
  upgrades = { gloves: 0, luck: 0, magnet: 0 };
  owned = { "skin-classic": true, "hat-none": true, "arena-classroom": true };
  equipped = { skin: "skin-classic", hat: "hat-none", arena: "arena-classroom" };
  greatJobShown = false;

  thiagoWrap.classList.remove("ko", "guarding");
  koBanner.classList.remove("show");
  statusEl.textContent = "Throw a punch to start!";
  detailEl.textContent = "";

  applyEquipped();
  renderAll();
}

// Thiago's HP per level
function hpForLevel(lvl) {
  return 60 + lvl * 40;
}

// Page elements
const levelEl      = document.getElementById("level");
const coinsEl      = document.getElementById("coins");
const comboEl      = document.getElementById("combo");
const hpFill       = document.getElementById("hp-fill");
const hpText       = document.getElementById("hp-text");
const arena        = document.getElementById("arena");
const thiagoWrap   = document.getElementById("thiago-wrap");
const thiagoImg    = document.getElementById("thiago");
const hatEl        = document.getElementById("hat");
const speechEl     = document.getElementById("speech");
const comboBanner  = document.getElementById("combo-banner");
const koBanner     = document.getElementById("ko-banner");
const critFlash    = document.getElementById("crit-flash");
const statusEl     = document.getElementById("status");
const detailEl     = document.getElementById("detail");
const handLeftEl   = document.getElementById("hand-left");
const handRightEl  = document.getElementById("hand-right");
const upgradeBody  = document.getElementById("upgrade-body");
const unlockBody   = document.getElementById("unlock-body");

// Handle a punch from any input
function handlePunch(hand, punch) {
  if (koPause || !progressReady) return;
  startAudio();

  const move = MOVES[punch.dir] || MOVES.right;
  const strength = Math.min(10, Math.max(1, Number(punch.strength) || 1));

  updateCombo(hand);

  // Damage
  let dmg = strength * move.mult * (1 + 0.25 * upgrades.gloves) * comboMultiplier();

  // Crit
  const isCrit = Math.random() < move.crit + 0.05 * upgrades.luck;
  if (isCrit) dmg = dmg * 2;

  // Guard
  let blocked = false;
  if (guarding) {
    if (move.breaksGuard) {
      setGuard(false);
      dmg = dmg * 1.5;
      showBanner(comboBanner, "GUARD BROKEN!");
    } else {
      dmg = dmg * 0.25;
      blocked = true;
    }
  }

  dmg = Math.max(1, Math.round(dmg));
  thiagoHP = Math.max(0, thiagoHP - dmg);
  lastHitTime = Date.now();

  // Stats
  stats.punches++;
  stats[hand]++;
  stats.damage += dmg;
  if (dmg > stats.hardest) stats.hardest = dmg;

  // Coins
  const earned = Math.round(Math.max(1, Math.floor(dmg / 4)) * coinMultiplier());
  addCoins(earned);

  // Effects
  flashHand(hand);
  reactToHit(hand);
  spawnPunchFX(hand);
  spawnPopup(blocked ? "BLOCK " + dmg : "-" + dmg, blocked ? "blocked" : (isCrit ? "crit" : ""));
  spawnPopup("+" + earned + "🪙", "coin-pop");
  soundPunch(strength);
  if (isCrit) { soundCrit(); flashCrit(); }
  if (blocked) soundBlock();
  if (isCrit || Math.random() < 0.2) say(randomItem(HIT_LINES));

  let msg = move.name + "! " + dmg + " DMG";
  if (isCrit)  msg += " CRITICAL!";
  if (blocked) msg += " (blocked)";
  statusEl.textContent = msg;
  detailEl.textContent = hand + " hand | dir: " + punch.dir +
                         " | strength: " + strength + "/10";

  if (thiagoHP === 0) knockOut();
  renderAll();
}

// Combo (alternate hands)
function updateCombo(hand) {
  if (hand !== lastHand) combo++;
  else combo = 1;
  lastHand = hand;

  if (combo > stats.bestCombo) stats.bestCombo = combo;

  clearTimeout(comboTimer);
  comboTimer = setTimeout(function () {
    combo = 0;
    lastHand = "";
    renderHUD();
  }, COMBO_WINDOW);

  if (combo >= 3) {
    soundCombo(combo);
    const word = combo >= 10 ? "UNSTOPPABLE!!!" : combo >= 6 ? "SAVAGE!!" : "COMBO!";
    showBanner(comboBanner, combo + "x " + word);
  }
}

// Combo damage bonus (max x2.0)
function comboMultiplier() {
  return 1 + 0.1 * Math.min(Math.max(combo - 1, 0), 10);
}

// Coin Magnet bonus
function coinMultiplier() {
  return 1 + 0.5 * upgrades.magnet;
}

function addCoins(amount) {
  coins += amount;
  bump(coinsEl);
}

// Knockout
function knockOut() {
  koPause = true;
  setGuard(false);
  stats.kos++;

  const bonus = Math.round(25 * level * coinMultiplier());
  addCoins(bonus);

  const oldLevel = level;
  level++;

  thiagoWrap.classList.add("ko");
  koBanner.innerHTML = "KO!<br><small>+" + bonus + " coins &middot; LEVEL " + level + "</small>";
  koBanner.classList.add("show");
  statusEl.textContent = "You beat Thiago! Level up!";
  say(randomItem(KO_LINES));
  soundKO();

  const newItems = UNLOCKS.filter(function (item) {
    return item.level > oldLevel && item.level <= level;
  });
  if (newItems.length > 0) {
    detailEl.textContent = "New in the shop: " +
      newItems.map(function (i) { return i.icon + " " + i.name; }).join(", ");
  }

  // Respawn Thiago
  koTimer = setTimeout(function () {
    thiagoMaxHP = hpForLevel(level);
    thiagoHP = thiagoMaxHP;
    thiagoWrap.classList.remove("ko");
    koBanner.classList.remove("show");
    koPause = false;
    statusEl.textContent = "Level " + level + " — Thiago is back with " + thiagoMaxHP + " HP!";
    soundLevelUp();
    renderAll();

    if (level === 5 && !greatJobShown) {
      greatJobShown = true;
      alert("Great Job! You beat Thiago 4 times!");
    }
  }, 2200);

  renderAll();
}

// Healing (level 2+)
setInterval(function () {
  if (koPause || level < 2) return;
  if (Date.now() - lastHitTime < 2000) return;
  if (thiagoHP >= thiagoMaxHP) return;

  thiagoHP = Math.min(thiagoMaxHP, thiagoHP + (level - 1));
  hpFill.classList.add("healing");
  setTimeout(function () { hpFill.classList.remove("healing"); }, 300);
  renderHUD();
}, 1000);

// Guard (level 3+)
setInterval(function () {
  if (koPause || level < 3 || guarding) return;
  if (Math.random() < 0.12 + 0.02 * level) {
    setGuard(true);
    say("Try to get past THIS!");
    statusEl.textContent = "Thiago is guarding — UPPERCUT to break it!";
    setTimeout(function () { setGuard(false); }, 2000);
  }
}, 1000);

function setGuard(on) {
  guarding = on;
  thiagoWrap.classList.toggle("guarding", on);
}

function upgradeCost(up) {
  return up.baseCost * (upgrades[up.id] + 1);
}

// Shop
function renderShop() {
  document.getElementById("shop-coins").textContent = coins;

  let rows = "";
  // Upgrades
  UPGRADES.forEach(function (up) {
    const lvl = upgrades[up.id];
    const maxed = lvl >= up.max;
    const cost = upgradeCost(up);
    rows +=
      "<tr>" +
        "<td>" + up.name + "</td>" +
        "<td>" + up.effect + "</td>" +
        "<td>" + lvl + "/" + up.max + "</td>" +
        "<td>" + (maxed ? "-" : cost) + "</td>" +
        "<td><button data-upgrade='" + up.id + "'" +
          (maxed || coins < cost ? " disabled" : "") + ">" +
          (maxed ? "MAX" : "Buy") + "</button></td>" +
      "</tr>";
  });
  upgradeBody.innerHTML = rows;

  rows = "";
  // Unlocks
  UNLOCKS.forEach(function (item) {
    const isOwned = owned[item.id];
    const isEquipped = equipped[item.type] === item.id;
    let needs, button;

    if (isOwned) {
      needs = "<span class='owned'>Owned</span>";
      button = "<button data-equip='" + item.id + "'" + (isEquipped ? " disabled" : "") + ">" +
               (isEquipped ? "On" : "Use") + "</button>";
    } else if (level < item.level) {
      needs = "<span class='locked'>🔒 Level " + item.level + "</span>";
      button = "<button disabled>Locked</button>";
    } else {
      needs = item.cost + " 🪙";
      button = "<button data-unlock='" + item.id + "'" + (coins < item.cost ? " disabled" : "") + ">Buy</button>";
    }

    rows +=
      "<tr" + (isEquipped ? " class='equipped'" : "") + ">" +
        "<td class='item-icon'>" + item.icon + "</td>" +
        "<td>" + item.name + "</td>" +
        "<td>" + needs + "</td>" +
        "<td>" + button + "</td>" +
      "</tr>";
  });
  unlockBody.innerHTML = rows;
}

// Buy upgrade
upgradeBody.addEventListener("click", function (event) {
  if (!progressReady) return;
  const id = event.target.dataset.upgrade;
  if (!id) return;
  const up = UPGRADES.find(function (u) { return u.id === id; });
  const cost = upgradeCost(up);
  if (coins < cost || upgrades[id] >= up.max) return;

  coins -= cost;
  upgrades[id]++;
  soundBuy();
  statusEl.textContent = "Bought " + up.name + " (level " + upgrades[id] + ")!";
  renderAll();
});

// Buy / equip unlock
unlockBody.addEventListener("click", function (event) {
  if (!progressReady) return;
  const buyId = event.target.dataset.unlock;
  const equipId = event.target.dataset.equip;

  if (buyId) {
    const item = findUnlock(buyId);
    if (coins < item.cost || level < item.level) return;
    coins -= item.cost;
    owned[buyId] = true;
    equipped[item.type] = buyId;
    soundBuy();
    statusEl.textContent = "Unlocked " + item.icon + " " + item.name + "!";
  } else if (equipId) {
    equipped[findUnlock(equipId).type] = equipId;
  } else {
    return;
  }
  applyEquipped();
  renderAll();
});

function findUnlock(id) {
  return UNLOCKS.find(function (u) { return u.id === id; });
}

function applyEquipped() {
  hatEl.textContent = findUnlock(equipped.hat).value;
  arena.className = findUnlock(equipped.arena).value;
}

// Rendering
function renderAll() {
  renderHUD();
  renderStats();
  renderShop();
  if (progressReady) saveProgress();
}

function renderHUD() {
  levelEl.textContent = level;
  coinsEl.textContent = coins;
  comboEl.textContent = "x" + comboMultiplier().toFixed(1);

  hpFill.style.width = (thiagoHP / thiagoMaxHP * 100) + "%";
  hpText.textContent = thiagoHP + " / " + thiagoMaxHP;
}

function renderStats() {
  document.getElementById("stat-punches").textContent =
    stats.punches + " (L " + stats.left + " / R " + stats.right + ")";
  document.getElementById("stat-damage").textContent = stats.damage;
  document.getElementById("stat-hardest").textContent = stats.hardest;
  document.getElementById("stat-kos").textContent = stats.kos;
  document.getElementById("stat-best-combo").textContent = stats.bestCombo;
  document.getElementById("left-count").textContent = stats.left;
  document.getElementById("right-count").textContent = stats.right;
}

// Animations
function restartAnimation(el, className) {
  el.classList.remove(className);
  void el.offsetWidth;
  el.classList.add(className);
}

function bump(el) {
  restartAnimation(el, "bump");
}

function reactToHit(hand) {
  thiagoWrap.classList.remove("hit-left", "hit-right");
  restartAnimation(thiagoWrap, hand === "left" ? "hit-left" : "hit-right");
  restartAnimation(arena, "shake");
}

function flashHand(hand) {
  const el = hand === "left" ? handLeftEl : handRightEl;
  el.classList.add("lit");
  setTimeout(function () { el.classList.remove("lit"); }, 150);
}

function spawnPunchFX(hand) {
  const fx = document.createElement("div");
  fx.className = "punch-fx " + (hand === "left" ? "from-left" : "from-right");
  fx.textContent = findUnlock(equipped.skin).value;
  arena.appendChild(fx);
  setTimeout(function () { fx.remove(); }, 350);
}

function spawnPopup(text, extraClass) {
  const pop = document.createElement("div");
  pop.className = "dmg-pop " + extraClass;
  pop.textContent = text;
  pop.style.left = (35 + Math.random() * 30) + "%";
  arena.appendChild(pop);
  setTimeout(function () { pop.remove(); }, 850);
}

function flashCrit() {
  critFlash.style.opacity = "1";
  setTimeout(function () { critFlash.style.opacity = "0"; }, 120);
}

let bannerTimer = null;
function showBanner(el, text) {
  el.textContent = text;
  el.classList.add("show");
  clearTimeout(bannerTimer);
  bannerTimer = setTimeout(function () { el.classList.remove("show"); }, 900);
}

let speechTimer = null;
function say(text) {
  speechEl.textContent = text;
  speechEl.classList.add("show");
  clearTimeout(speechTimer);
  speechTimer = setTimeout(function () { speechEl.classList.remove("show"); }, 1600);
}

function randomItem(list) {
  return list[Math.floor(Math.random() * list.length)];
}

// Sound
let audio = null;
function startAudio() {
  if (!audio) audio = new (window.AudioContext || window.webkitAudioContext)();
  if (audio.state === "suspended") audio.resume();
}

function beep(freq, dur, type, vol) {
  if (!audio) return;
  const osc = audio.createOscillator();
  const gain = audio.createGain();
  osc.connect(gain);
  gain.connect(audio.destination);
  osc.type = type || "square";
  osc.frequency.setValueAtTime(freq, audio.currentTime);
  gain.gain.setValueAtTime(vol || 0.15, audio.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + dur);
  osc.start();
  osc.stop(audio.currentTime + dur);
}

function soundPunch(s) { beep(80 + s * 20, 0.12, "sawtooth", 0.2); setTimeout(function () { beep(120 + s * 30, 0.08, "square", 0.1); }, 40); }
function soundCrit()   { beep(440, 0.05, "square", 0.2); setTimeout(function () { beep(660, 0.1, "square", 0.15); }, 60); }
function soundBlock()  { beep(900, 0.06, "triangle", 0.15); }
function soundCombo(n) { beep(300 + Math.min(n, 12) * 50, 0.08, "square", 0.12); }
function soundBuy()    { startAudio(); [660, 880].forEach(function (f, i) { setTimeout(function () { beep(f, 0.1, "sine", 0.2); }, i * 80); }); }
function soundKO()     { [200, 180, 160, 120, 80].forEach(function (f, i) { setTimeout(function () { beep(f, 0.15, "sawtooth", 0.3); }, i * 80); }); }
function soundLevelUp(){ [523, 659, 784, 1047].forEach(function (f, i) { setTimeout(function () { beep(f, 0.2, "sine", 0.2); }, i * 100); }); }

// Random test punch
function testPunch(hand) {
  const dirs = Object.keys(MOVES);
  handlePunch(hand, {
    dir: randomItem(dirs),
    strength: 3 + Math.floor(Math.random() * 7)
  });
}

// Controls
document.getElementById("test-left").addEventListener("click", function () { testPunch("left"); });
document.getElementById("test-right").addEventListener("click", function () { testPunch("right"); });

document.getElementById("reset-button").addEventListener("click", function () {
  if (progressReady && confirm("Reset level, coins, and unlocks?")) resetGame();
});

thiagoImg.addEventListener("click", function () {
  clickHand = clickHand === "left" ? "right" : "left";
  testPunch(clickHand);
});

// Keyboard: A = left, L = right
document.addEventListener("keydown", function (event) {
  if (event.repeat) return;
  const key = event.key.toLowerCase();
  if (key === "a") testPunch("left");
  if (key === "l") testPunch("right");
});

// Gloves (live punches from server.js)
function connectGloves() {
  // No server running
  if (!window.EventSource || location.protocol === "file:") return;

  const stream = new EventSource("/api/punches/stream");

  stream.addEventListener("punch", function (event) {
    const punch = JSON.parse(event.data);
    handlePunch(punch.hand, { dir: punch.dir, strength: punch.strength });
  });

  stream.addEventListener("status", function (event) {
    showGloveStatus(JSON.parse(event.data));
  });

  stream.addEventListener("error", function () {
    showGloveStatus(null);
  });
}

// Glove connection dot
function showGloveStatus(status) {
  ["left", "right"].forEach(function (hand) {
    const el = hand === "left" ? handLeftEl : handRightEl;
    const online = !!(status && status.broker && status.gloves[hand].online);
    el.classList.toggle("online", online);
    el.title = online ? "Glove connected" : "Glove not connected";
  });
}

// Unlock sound on first click or key press
document.addEventListener("pointerdown", startAudio, { once: true });
document.addEventListener("keydown", startAudio, { once: true });

// Start after restoring persistent progression.
let progressReady = false;
let playerId, pending, revision = 0, syncing = false;
const progressKey = "thiago.progress.v1";
function snapshotProgress() {
  return {level, coins, hp: koPause ? hpForLevel(level) : Math.max(1,thiagoHP),
    stats, upgrades, owned, equipped, greatJobShown};
}
function restoreProgress(s) {
  level = s.level; coins = s.coins; thiagoMaxHP = hpForLevel(level); thiagoHP = s.hp;
  stats = s.stats; upgrades = s.upgrades; owned = s.owned; equipped = s.equipped;
  greatJobShown = s.greatJobShown; applyEquipped(); renderAll();
}
function cacheProgress(record) {
  try { localStorage.setItem(progressKey, JSON.stringify(record)); }
  catch(e) { console.warn("Local progress storage unavailable", e); }
}
function saveProgress() {
  if (!playerId) return;
  revision = Math.max(Date.now(), revision + 1);
  pending = {revision, state: JSON.parse(JSON.stringify(snapshotProgress()))};
  cacheProgress(pending);
  syncProgress();
}
async function syncProgress() {
  if (syncing || !pending || !playerId || location.protocol === "file:") return;
  syncing = true;
  const record = pending;
  let success = false;
  try {
    const res = await fetch('/api/progression/' + playerId, {method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(record),keepalive:true,signal:AbortSignal.timeout(8000)});
    if (!res.ok) throw new Error('HTTP ' + res.status);
    if (pending === record) pending = null;
    success = true;
  } catch(e) { console.warn('Cloud save pending; local copy retained:', e.message); }
  finally { syncing = false; if (success && pending) syncProgress(); }
}
async function startProgress() {
  resetGame();
  let local;
  try {
    playerId = localStorage.getItem('thiago.player.v1');
    if (!/^[a-f0-9-]{36}$/i.test(playerId || '')) {
      playerId = crypto.randomUUID(); localStorage.setItem('thiago.player.v1',playerId);
    }
    local = JSON.parse(localStorage.getItem(progressKey) || 'null');
  } catch(e) { console.warn('Browser persistence unavailable:',e); }
  let remote;
  if (playerId && location.protocol !== 'file:') {
    try { const res = await fetch('/api/progression/' + playerId,{cache:'no-store',signal:AbortSignal.timeout(5000)});
      if (res.ok) remote = await res.json();
    } catch(e) { console.warn('Cloud load unavailable:',e.message); }
  }
  const chosen = remote && Number(remote.revision) > Number(local?.revision || 0) ? remote : local;
  if (chosen?.state) {
    try { restoreProgress(chosen.state); revision = Number(chosen.revision); cacheProgress(chosen); }
    catch(e) { console.warn('Invalid saved progress:',e); resetGame(); }
  }
  progressReady = true;
  if (chosen === local && local?.state) { pending = local; syncProgress(); }
  connectGloves();
}
setInterval(syncProgress, 5000);
startProgress();

