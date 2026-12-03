const { test } = require('node:test');
const assert = require('node:assert/strict');
const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const load = (file, dependencies = {}) => {
  const exports = {};
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText, { exports, require(name) {
    if (name in dependencies) return dependencies[name];
    throw new Error(name);
  } });
  return exports;
};
const names = load('src/utils/workoutName.ts', { './date': load('src/utils/date.ts') });
const setup = async (legacy = false) => {
  const sql = new DatabaseSync(':memory:');
  if (legacy) sql.exec(`CREATE TABLE workouts (id TEXT PRIMARY KEY,date TEXT NOT NULL,duration INTEGER,notes TEXT,tags TEXT,createdAt TEXT NOT NULL,updatedAt TEXT NOT NULL);
    INSERT INTO workouts VALUES ('legacy','2026-10-14',45,'Keep this note','back','created','updated');`);
  const adapter = { transaction(callback, failure, success) {
    try {
      callback({ executeSql(query, args = [], done, fail) {
        try {
          const statement = sql.prepare(query);
          const read = /^\s*(SELECT|PRAGMA)\b/i.test(query);
          const rows = read ? statement.all(...args) : [];
          const result = read ? { changes: 0 } : statement.run(...args);
          done?.(null, { rows: { length: rows.length, item: i => rows[i] }, rowsAffected: Number(result.changes) });
        } catch (error) { fail?.(null, error); throw error; }
      } });
      success?.();
    } catch (error) { failure?.(error); }
  } };
  const database = load('src/database/database.ts', {
    'expo-sqlite': { openDatabase: () => adapter }, '../data/exerciseLibrary': { exerciseLibrary: [] },
    '../data/badges': { badges: [] },
  });
  await database.initDatabase();
  let id = 0;
  const service = load('src/services/workoutService.ts', {
    uuid: { v4: () => `id-${++id}` }, '../database/database': database, '../utils/workoutName': names,
  });
  return { sql, database, service };
};
const exercises = () => [{ exerciseLibraryId: 'bench', exerciseName: 'Bench Press', muscleGroups: ['chest'], orderIndex: 0,
  sets: [{ setNumber: 1, weight: 135, reps: 8, isWarmup: false, timestamp: '2026-10-17T12:00:00Z' }] }];

test('existing databases gain workout names safely and the migration is repeatable', async () => {
  const { sql, database, service } = await setup(true);
  assert.equal((await service.getWorkoutById('legacy')).notes, 'Keep this note');
  assert.equal((await service.getWorkoutById('legacy')).name, null);
  assert.equal(names.getWorkoutTitle(await service.getWorkoutById('legacy')), 'Wednesday Lift');
  await database.initDatabase();
  assert.equal(sql.prepare('SELECT count(*) AS n FROM workouts').get().n, 1);
  await service.renameWorkout('legacy', 'Back & Biceps');
  assert.equal((await service.getWorkoutById('legacy')).name, 'Back & Biceps');
  sql.close();
});

test('named workouts survive a reload and renaming does not change sets, volume, dates, or PRs', async () => {
  const { sql, service } = await setup();
  const original = await service.createWorkout(exercises(), 'Strong today', ['push'], '  Push Day  ');
  const records = sql.prepare('SELECT * FROM personal_records').all();
  const volume = service.calculateWorkoutVolume(original);
  assert.equal(original.name, 'Push Day');
  assert.equal(await service.renameWorkout(original.id, '  Chest\n &   Triceps  '), 'Chest & Triceps');
  const renamed = await service.getWorkoutById(original.id);
  assert.equal(renamed.name, 'Chest & Triceps');
  assert.equal(renamed.date, original.date);
  assert.equal(renamed.notes, original.notes);
  assert.equal(service.calculateWorkoutVolume(renamed), volume);
  assert.deepEqual(JSON.parse(JSON.stringify(renamed.exercises)), JSON.parse(JSON.stringify(original.exercises)));
  assert.deepEqual(sql.prepare('SELECT * FROM personal_records').all(), records);
  assert.equal((await service.getRecentWorkouts())[0].name, 'Chest & Triceps');
  sql.close();
});

test('blank and overlong names are rejected without overwriting the saved name', async () => {
  const { sql, service } = await setup();
  const original = await service.createWorkout(exercises(), undefined, undefined, 'Leg Day');
  await assert.rejects(service.renameWorkout(original.id, ' \n '), /Enter a workout name/);
  await assert.rejects(service.renameWorkout(original.id, 'x'.repeat(81)), /under 81/);
  await assert.rejects(service.renameWorkout('missing', 'Pull Day'), /could not be found/);
  assert.equal((await service.getWorkoutById(original.id)).name, 'Leg Day');
  // Names are bound parameters, including punctuation/SQL-looking text.
  await service.renameWorkout(original.id, "Sam's Lift; DROP TABLE workouts;");
  assert.equal((await service.getWorkoutById(original.id)).name, "Sam's Lift; DROP TABLE workouts;");
  sql.close();
});

test('unnamed new workouts keep the weekday fallback, and an 80-character name is supported', async () => {
  const { sql, service } = await setup();
  const unnamed = await service.createWorkout([], undefined);
  assert.equal(unnamed.name, null);
  assert.ok(names.getWorkoutTitle(unnamed).endsWith(' Lift'));
  await service.renameWorkout(unnamed.id, 'x'.repeat(80));
  assert.equal((await service.getWorkoutById(unnamed.id)).name.length, 80);
  sql.close();
});

test('a failed rename keeps the saved name and can be retried', async () => {
  const { sql, service } = await setup();
  const original = await service.createWorkout(exercises(), undefined, undefined, 'Push Day');
  sql.exec('PRAGMA query_only = ON');
  await assert.rejects(service.renameWorkout(original.id, 'Upper Body'), /readonly/i);
  assert.equal((await service.getWorkoutById(original.id)).name, 'Push Day');
  sql.exec('PRAGMA query_only = OFF');
  await service.renameWorkout(original.id, 'Upper Body');
  assert.equal((await service.getWorkoutById(original.id)).name, 'Upper Body');
  sql.close();
});
