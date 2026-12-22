import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { SaveStore, CURRENT_SCHEMA_VERSION } = require('../save-store.js');

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..', '..');

/**
 * Extract and evaluate the pure rules engine directly from CorporateDungeon_Prototype.html
 * so tests always verify the real game logic instead of a mock copy.
 */
function loadPrototypeEngine() {
  const html = fs.readFileSync(path.join(repoRoot, 'CorporateDungeon_Prototype.html'), 'utf8');
  const startMarker = "    'use strict';";
  const endMarker = 'window.__CD_ENGINE__ = { CARDS, EVENTS, FLOORS, ROLES, ENDINGS, Rules, hashSeed, nextRand, shuffleWith };';
  const startIdx = html.indexOf(startMarker);
  const endIdx = html.indexOf(endMarker);
  assert.ok(startIdx !== -1 && endIdx !== -1, 'Could not locate pure engine block in CorporateDungeon_Prototype.html');

  const snippet = html.slice(startIdx, endIdx + endMarker.length);
  const sandbox = {
    window: {},
    Math,
    JSON,
    Object,
    Array,
    Number,
    String,
    Boolean,
    signStr: (n) => (n > 0 ? `+${n}` : String(n)),
  };
  vm.runInNewContext(`(() => {\n${snippet}\n})();`, sandbox);
  return sandbox.window.__CD_ENGINE__;
}

const engine = loadPrototypeEngine();
const { Rules, FLOORS, ROLES } = engine;

function makePlayState(overrides = {}) {
  return {
    schemaVersion: 1,
    runId: 'test_run_1',
    seedDisplay: '123456',
    role: 'admin',
    mode: 'full',
    totalDays: 15,
    week: null,
    useFixedDay1: false,
    onboardingPending: false,
    tutorialActive: false,
    tutorialStep: 0,
    drawRng: { s: 123456 },
    eventRng: { s: 654321 },
    floorEventQueues: [['e1', 'e2', 'e3'], ['e4', 'e5', 'e6'], ['e7', 'e8', 'e9']],
    dayIndex: 0,
    morale: 12,
    deck: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
    perfectDays: 0,
    overtimeCount: 0,
    maxDayProgress: 0,
    nextDayFatigue: false,
    nextDayGoalDelta: 0,
    phase: 'play',
    goal: 10,
    progress: 0,
    plays: 0,
    lastProgress: 0,
    zeroProgressCount: 0,
    workBuff: 0,
    nextCardBonus: 0,
    penaltyReduce: 0,
    card10Penalty: 0,
    roleExactUsed: false,
    engineerBoostUsed: false,
    overtimeToday: false,
    boss1Triggered: false,
    boss3HighCount: 0,
    pendingEventId: null,
    eventBasicWorkBonus: false,
    eventCoverReward: false,
    eventSlot1Mod: 0,
    eventSlot2Mod: 0,
    eventSlot3Mod: 0,
    eventSurviveHeal: 0,
    eventSlot1Hit4Heal: false,
    eventZeroBonus: false,
    eventZeroBonusUsed: false,
    forceDrawCardId: null,
    activeEventNotes: [],
    hand: [5, 1, 6, 3, 2],
    playedTrail: [],
    dayLogs: [],
    lastMessage: '',
    eveningOptions: null,
    finalized: false,
    lastLossReason: '',
    ...overrides,
  };
}

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

test('T01 複製：行政先打 05、01、06，目標 10 → 進度 1+4+4=9，精神 10（複製不吃加成）', () => {
  let state = makePlayState({ role: 'admin', goal: 10, morale: 12, hand: [5, 1, 6, 3, 2] });

  const p1 = Rules.resolvePlay(state, 0); // 05 工作範本 (+1 prog, 0 morale, +1 workBuff)
  assert.equal(p1.summary.actualProg, 1);
  state = p1.nextState;

  const p2 = Rules.resolvePlay(state, 1); // 01 埋頭苦幹 (3 + 1 buff = 4 prog, -1 morale)
  assert.equal(p2.summary.actualProg, 4);
  state = p2.nextState;

  const p3 = Rules.resolvePlay(state, 2); // 06 複製貼上 (copies 4, does NOT reapply +1 buff, -1 morale)
  assert.equal(p3.summary.actualProg, 4);
  assert.equal(p3.summary.usesBuff, false);
  state = p3.nextState;

  assert.equal(state.progress, 9);
  assert.equal(state.morale, 10);
});

test('T02 臨界：進度 6/8、精神 4，正常手打 09 → 行政達標回 3+1，精神 8', () => {
  const state = makePlayState({
    role: 'admin',
    goal: 8,
    progress: 6,
    morale: 4,
    plays: 1,
    hand: [null, 9, 1, 2, 3],
  });

  const res = Rules.resolvePlay(state, 1); // 09 交叉檢查 (+2 prog -> exact 8/8 -> +3 card + 1 admin passive)
  assert.equal(res.summary.exactHit, true);
  assert.equal(res.nextState.progress, 8);
  assert.equal(res.nextState.morale, 8);
  assert.equal(res.nextState.roleExactUsed, true);
});

test('T03 打卡：進度 9/10、精神 2，無減免 → 扣 2 立即出局，不發晚間獎勵', () => {
  const state = makePlayState({
    goal: 10,
    progress: 9,
    morale: 2,
    penaltyReduce: 0,
    card10Penalty: 0,
  });

  const co = Rules.resolveClockOut(state);
  assert.equal(co.deficit, 1);
  assert.equal(co.penalty, 2);
  assert.equal(co.survived, false);
  assert.equal(co.afterMorale, 0);
  assert.equal(co.nextState.phase, 'ended'); // Never transitions to 'evening' reward phase
  assert.equal(co.nextState.eveningOptions, null);
});

test('T04 加班：精神 3，第 4 手打 03 → 回 3 再扣 3 淨值 0 仍有 3；隔日疲勞只扣一次', () => {
  const state = makePlayState({
    dayIndex: 1,
    totalDays: 15,
    morale: 3,
    plays: 3, // 4th play = overtime
    hand: [null, null, null, 3, 2],
  });

  const res = Rules.resolvePlay(state, 3); // 03 帶薪放空 (+3 morale, -3 overtime)
  assert.equal(res.summary.netMorale, 0);
  assert.equal(res.nextState.morale, 3);
  assert.equal(res.nextState.overtimeToday, true);
  assert.equal(res.nextState.overtimeCount, 1);
  assert.equal(res.nextState.nextDayFatigue, true);

  // Simulate next morning fatigue deduction (mirrors beginDay lines 2138-2147)
  const nextMorning = Rules.clone(res.nextState);
  let fatigueAppliedCount = 0;
  for (let pass = 0; pass < 2; pass++) {
    if (nextMorning.nextDayFatigue) {
      nextMorning.nextDayFatigue = false;
      if (nextMorning.morale > 1) {
        nextMorning.morale -= 1;
        fatigueAppliedCount += 1;
      }
    }
  }
  assert.equal(fatigueAppliedCount, 1);
  assert.equal(nextMorning.morale, 2);
  assert.equal(nextMorning.nextDayFatigue, false);
});

test('T05 強制離開：精神 4、進度 4/8，行政首手以外正常打 13（無加成）→ 精神 8 進度 5 後自動打卡扣 6 剩 2，不能繼續出牌', () => {
  const state = makePlayState({
    role: 'admin',
    goal: 8,
    progress: 4,
    morale: 4,
    plays: 1, // Not first play, normal hand
    workBuff: 0,
    hand: [null, 13, 1, 2, 3],
  });

  const res = Rules.resolvePlay(state, 1); // 13 提早開溜 (+1 prog -> 5/8, +4 morale -> 8, forced clock-out deficit 3 -> -6 -> 2)
  assert.ok(res.summary.forcedClockOut, 'Card 13 must trigger forcedClockOut');
  assert.equal(res.summary.finalProgress, 5);
  assert.equal(res.summary.forcedClockOut.deficit, 3);
  assert.equal(res.summary.forcedClockOut.penalty, 6);
  assert.equal(res.summary.finalMorale, 2);
  assert.equal(res.nextState.morale, 2);
  assert.equal(res.nextState.phase, 'evening');

  // Cannot continue playing another card after forced clock-out
  const afterForced = Rules.resolvePlay(res.nextState, 2);
  assert.equal(afterForced, null);
});

test('T06 讀檔：1F 週五考核第 2 手觸發加單後存檔重載 → 目標只加 1，不重抽手牌與事件，也不重複加單', () => {
  const dir = makeTempDir('cd-t06-');
  try {
    const store1 = new SaveStore(dir);
    let state = makePlayState({
      dayIndex: 4, // 1F Friday
      goal: FLOORS[0].goals[4], // 12
      progress: 0,
      plays: 0,
      hand: [3, 4, 1, 2, 5],
      floorEventQueues: [['e1', 'e2', 'e3'], ['e4', 'e5', 'e6'], ['e7', 'e8', 'e9']],
    });

    // Play 1 (0 prog), Play 2 (2 prog -> total 2 < 5 triggers Boss 1F +1 goal -> 13)
    state = Rules.resolvePlay(state, 0).nextState;
    const p2 = Rules.resolvePlay(state, 1);
    assert.equal(p2.summary.boss1TriggeredNow, true);
    state = p2.nextState;
    assert.equal(state.goal, 13);
    assert.equal(state.boss1Triggered, true);

    assert.equal(store1.commit('run', state), 'ok');

    // Simulate closing app and reloading SaveStore from disk
    const store2 = new SaveStore(dir);
    const loaded = store2.read();
    assert.equal(loaded.status, 'ok');
    const restored = loaded.data.run;
    assert.equal(restored.goal, 13);
    assert.equal(restored.boss1Triggered, true);
    assert.deepEqual(restored.hand, state.hand);
    assert.deepEqual(restored.floorEventQueues, state.floorEventQueues);

    // Playing 3rd card after reload must not re-trigger Boss 1F
    const p3 = Rules.resolvePlay(restored, 2);
    assert.equal(p3.summary.boss1TriggeredNow, false);
    assert.equal(p3.nextState.goal, 13);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('T07 版本：舊檔可遷移、壞檔可從備份回復、未來版拒絕覆寫且三條皆留紀錄', () => {
  // 1) Legacy v0 save migration
  const dirLegacy = makeTempDir('cd-t07-legacy-');
  try {
    const legacyPayload = {
      schemaVersion: 0,
      run: { dayIndex: 2, morale: 9, progress: 3 },
      profile: { unlockedEndings: ['survivor'], history: [] },
      settings: { lang: 'en' },
    };
    fs.writeFileSync(path.join(dirLegacy, 'save.json'), JSON.stringify(legacyPayload), 'utf8');

    const store = new SaveStore(dirLegacy);
    const loaded = store.read();
    assert.equal(loaded.status, 'ok');
    assert.equal(loaded.data.run.dayIndex, 2);
    assert.equal(loaded.data.run.schemaVersion, 1);
    assert.equal(loaded.data.settings.lang, 'en');
    assert.ok(store.auditLog.some((e) => e.event === 'migrated' && e.fromVersion === 0));

    const persisted = JSON.parse(fs.readFileSync(path.join(dirLegacy, 'save.json'), 'utf8'));
    assert.equal(persisted.schemaVersion, CURRENT_SCHEMA_VERSION);
  } finally {
    fs.rmSync(dirLegacy, { recursive: true, force: true });
  }

  // 2) Corrupt main file recovers from .bak
  const dirCorrupt = makeTempDir('cd-t07-corrupt-');
  try {
    const store1 = new SaveStore(dirCorrupt);
    assert.equal(store1.commit('run', makePlayState({ dayIndex: 1, morale: 10 })), 'ok');
    assert.equal(store1.commit('run', makePlayState({ dayIndex: 2, morale: 8 })), 'ok');
    // Corrupt live save.json while save.json.bak still holds dayIndex: 1
    fs.writeFileSync(path.join(dirCorrupt, 'save.json'), '{broken json!!!', 'utf8');

    const store2 = new SaveStore(dirCorrupt);
    const loaded = store2.read();
    assert.equal(loaded.status, 'recovered');
    assert.equal(loaded.data.run.dayIndex, 1);
    assert.equal(loaded.data.run.morale, 10);
    assert.ok(store2.auditLog.some((e) => e.event === 'recovered_from_backup'));
  } finally {
    fs.rmSync(dirCorrupt, { recursive: true, force: true });
  }

  // 3) Future schema version refuses overwrite and preserves disk file
  const dirFuture = makeTempDir('cd-t07-future-');
  try {
    const futureRaw = JSON.stringify({ schemaVersion: 99, data: { run: { futureField: true }, profile: null, settings: null } });
    const futureFile = path.join(dirFuture, 'save.json');
    fs.writeFileSync(futureFile, futureRaw, 'utf8');

    const store = new SaveStore(dirFuture);
    const loaded = store.read();
    assert.equal(loaded.status, 'future');
    assert.equal(store.commit('run', makePlayState({ dayIndex: 0 })), 'future');
    assert.equal(fs.readFileSync(futureFile, 'utf8'), futureRaw);
    assert.ok(store.auditLog.some((e) => e.event === 'future_version_blocked'));
    assert.ok(store.auditLog.some((e) => e.event === 'write_refused' && e.status === 'future'));
  } finally {
    fs.rmSync(dirFuture, { recursive: true, force: true });
  }
});

test('T08 終局：第 15 天結算時連按兩次打卡 → 只記一筆歷史、解鎖一次、單次原子提交清除殘留 run', () => {
  const dir = makeTempDir('cd-t08-');
  try {
    const store = new SaveStore(dir);
    let state = makePlayState({
      dayIndex: 14, // Day 15 (3F Friday)
      totalDays: 15,
      mode: 'full',
      role: 'admin',
      goal: 14,
      progress: 14,
      morale: 9,
      perfectDays: 14,
      overtimeCount: 0,
      phase: 'play',
      finalized: false,
    });
    assert.equal(store.commit('run', state), 'ok');

    const profile = {
      unlockedEndings: [],
      history: [],
      bestByRole: {
        admin: { bestDays: 0, bestPerfect: 0, bestOnTime: 0, runs: 0, wins: 0 },
        engineer: { bestDays: 0, bestPerfect: 0, bestOnTime: 0, runs: 0, wins: 0 },
      },
    };

    // Mirrors handleClockOut -> commitClockOut -> finishWorkday -> openEndingModal
    function clickClockOutOnce() {
      if (!state || state.phase !== 'play') return false;
      const sim = Rules.resolveClockOut(state);
      state = sim.nextState;
      if (state.dayIndex >= state.totalDays - 1) state.phase = 'ended';
      if (!state.finalized) {
        state.finalized = true;
        const ending = Rules.determineEnding(state);
        if (!profile.unlockedEndings.includes(ending.id)) {
          profile.unlockedEndings.push(ending.id);
        }
        profile.bestByRole[state.role].runs += 1;
        if (state.morale > 0) profile.bestByRole[state.role].wins += 1;
        profile.history.unshift({
          endingId: ending.id,
          roleId: state.role,
          role: ROLES[state.role].name,
          dayReached: state.dayIndex + 1,
        });
        assert.equal(store.commit('profile', profile), 'ok');
      }
      return true;
    }

    // Double-click clock out on Day 15
    assert.equal(clickClockOutOnce(), true);
    assert.equal(clickClockOutOnce(), false);

    assert.equal(profile.history.length, 1);
    assert.equal(profile.unlockedEndings.length, 1);
    assert.equal(profile.unlockedEndings[0], 'freedom'); // 15/15 perfect, 0 overtime
    assert.equal(profile.bestByRole.admin.runs, 1);
    assert.equal(profile.bestByRole.admin.wins, 1);

    // Reload from disk: profile persisted and active run atomically cleared
    const reloaded = new SaveStore(dir).read();
    assert.equal(reloaded.status, 'ok');
    assert.equal(reloaded.data.run, null);
    assert.equal(reloaded.data.profile.history.length, 1);
    assert.deepEqual(reloaded.data.profile.unlockedEndings, ['freedom']);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
