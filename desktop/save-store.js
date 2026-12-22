'use strict';

const fs = require('fs');
const path = require('path');

const CURRENT_SCHEMA_VERSION = 1;
const DEFAULT_DATA = () => ({ run: null, profile: null, settings: null });
const VALID_SLOTS = new Set(['run', 'profile', 'settings']);

function isPlainObject(v) {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

function cloneJson(v) {
  return v == null ? null : JSON.parse(JSON.stringify(v));
}

function normalizeSlots(raw) {
  const src = isPlainObject(raw) ? raw : {};
  return {
    run: src.run === undefined ? null : cloneJson(src.run),
    profile: src.profile === undefined ? null : cloneJson(src.profile),
    settings: src.settings === undefined ? null : cloneJson(src.settings),
  };
}

/**
 * Migrate legacy save envelopes (e.g., schemaVersion 0 or raw v0 slot object)
 * to CURRENT_SCHEMA_VERSION without mutating input.
 */
function migrateEnvelope(parsed) {
  if (!isPlainObject(parsed)) {
    return { ok: false, reason: 'invalid_root' };
  }

  // Legacy unversioned or v0 payload: either { schemaVersion: 0, ... } or raw { run, profile, settings }
  const version = typeof parsed.schemaVersion === 'number' ? parsed.schemaVersion : 0;

  if (version > CURRENT_SCHEMA_VERSION) {
    return { ok: false, reason: 'future', version };
  }

  if (version === CURRENT_SCHEMA_VERSION) {
    if (!isPlainObject(parsed.data)) {
      return { ok: false, reason: 'invalid_data' };
    }
    return {
      ok: true,
      migrated: false,
      fromVersion: CURRENT_SCHEMA_VERSION,
      envelope: {
        schemaVersion: CURRENT_SCHEMA_VERSION,
        updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
        data: normalizeSlots(parsed.data),
      },
    };
  }

  // v0 -> v1 migration
  if (version === 0) {
    const legacyData = isPlainObject(parsed.data) ? parsed.data : parsed;
    const hasKnownKey =
      'run' in legacyData || 'profile' in legacyData || 'settings' in legacyData;
    if (!hasKnownKey) {
      return { ok: false, reason: 'invalid_legacy' };
    }
    const normalized = normalizeSlots(legacyData);
    if (normalized.run && typeof normalized.run.schemaVersion !== 'number') {
      normalized.run.schemaVersion = 1;
    }
    return {
      ok: true,
      migrated: true,
      fromVersion: 0,
      envelope: {
        schemaVersion: CURRENT_SCHEMA_VERSION,
        migratedFrom: 0,
        updatedAt: new Date().toISOString(),
        data: normalized,
      },
    };
  }

  return { ok: false, reason: 'unsupported_version', version };
}

function readAndParse(filePath) {
  if (!fs.existsSync(filePath)) {
    return { exists: false };
  }
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(raw);
    const result = migrateEnvelope(parsed);
    return { exists: true, ...result };
  } catch (err) {
    return { exists: true, ok: false, reason: 'parse_error', error: err.message };
  }
}

function writeAtomicVerified(filePath, backupPath, envelope) {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });

  const serialized = JSON.stringify(envelope, null, 2) + '\n';
  const tmpPath = `${filePath}.tmp.${process.pid}.${Date.now()}`;

  const fd = fs.openSync(tmpPath, 'w');
  try {
    fs.writeSync(fd, serialized, 0, 'utf8');
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }

  // Read back and verify written temp file before replacing live save
  const verifyRaw = fs.readFileSync(tmpPath, 'utf8');
  const verifyParsed = JSON.parse(verifyRaw);
  if (verifyParsed.schemaVersion !== CURRENT_SCHEMA_VERSION || !isPlainObject(verifyParsed.data)) {
    fs.unlinkSync(tmpPath);
    throw new Error('Save verification failed after writing temp file');
  }

  // Rotate previous valid main save into .bak before atomic rename
  if (fs.existsSync(filePath)) {
    const prevCheck = readAndParse(filePath);
    if (prevCheck.ok) {
      fs.copyFileSync(filePath, backupPath);
    }
  }

  fs.renameSync(tmpPath, filePath);
}

class SaveStore {
  constructor(saveDir, filename = 'save.json') {
    this.saveDir = saveDir;
    this.filePath = path.join(saveDir, filename);
    this.backupPath = path.join(saveDir, `${filename}.bak`);
    this.auditLog = [];
    this.status = 'ok';
    this.data = DEFAULT_DATA();
    this.reload();
  }

  _log(event, detail = {}) {
    this.auditLog.push({ at: new Date().toISOString(), event, ...detail });
  }

  reload() {
    const main = readAndParse(this.filePath);

    // Fresh install: no main file, check if a backup somehow exists
    if (!main.exists) {
      const bak = readAndParse(this.backupPath);
      if (bak.exists && bak.ok) {
        this.status = 'recovered';
        this.data = bak.envelope.data;
        this._log('recovered_from_backup', { reason: 'main_missing' });
        return this.read();
      }
      this.status = 'ok';
      this.data = DEFAULT_DATA();
      this._log('initialized_empty');
      return this.read();
    }

    // Main file is valid (or cleanly migrated from older schema)
    if (main.ok) {
      this.status = 'ok';
      this.data = main.envelope.data;
      if (main.migrated) {
        this._log('migrated', { fromVersion: main.fromVersion, toVersion: CURRENT_SCHEMA_VERSION });
        try {
          writeAtomicVerified(this.filePath, this.backupPath, main.envelope);
        } catch (err) {
          this._log('migration_persist_failed', { error: err.message });
        }
      }
      return this.read();
    }

    // Future schema version: refuse to overwrite and block writes
    if (main.reason === 'future') {
      this.status = 'future';
      this.data = DEFAULT_DATA();
      this._log('future_version_blocked', { version: main.version, supported: CURRENT_SCHEMA_VERSION });
      return this.read();
    }

    // Main file corrupt: try backup
    const bak = readAndParse(this.backupPath);
    if (bak.exists && bak.ok) {
      this.status = 'recovered';
      this.data = bak.envelope.data;
      this._log('recovered_from_backup', { reason: main.reason });
      return this.read();
    }

    if (bak.exists && bak.reason === 'future') {
      this.status = 'future';
      this.data = DEFAULT_DATA();
      this._log('future_backup_blocked', { version: bak.version });
      return this.read();
    }

    // Both main and backup unreadable: block writes to protect user files
    this.status = 'unreadable';
    this.data = DEFAULT_DATA();
    this._log('unreadable_blocked', { mainReason: main.reason, backupExists: bak.exists });
    return this.read();
  }

  read() {
    return {
      status: this.status,
      data: cloneJson(this.data),
    };
  }

  /**
   * Commit a slot atomically.
   * Per CorporateDungeon_Prototype.html SaveService.finish(prof), committing 'profile'
   * atomically updates profile AND clears active 'run' in a single file replacement.
   */
  commit(key, value) {
    if (this.status === 'future' || this.status === 'unreadable') {
      this._log('write_refused', { status: this.status, key });
      return this.status;
    }
    if (!VALID_SLOTS.has(key)) {
      this._log('invalid_slot', { key });
      return 'failed';
    }

    const nextData = cloneJson(this.data);
    nextData[key] = value === undefined ? null : cloneJson(value);
    if (key === 'profile') {
      nextData.run = null;
    }

    const envelope = {
      schemaVersion: CURRENT_SCHEMA_VERSION,
      updatedAt: new Date().toISOString(),
      data: nextData,
    };

    try {
      writeAtomicVerified(this.filePath, this.backupPath, envelope);
      this.data = nextData;
      this.status = 'ok';
      this._log('committed', { key, clearedRun: key === 'profile' });
      return 'ok';
    } catch (err) {
      this._log('commit_failed', { key, error: err.message });
      return 'failed';
    }
  }
}

module.exports = {
  CURRENT_SCHEMA_VERSION,
  SaveStore,
  migrateEnvelope,
};
