'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { Tailer } = require('../server/tailer');
const { tmpdir } = require('./helpers');

const file = () => path.join(tmpdir('tail'), 'log.jsonl');

test('reads complete lines and waits for a partial line to finish', () => {
  const f = file();
  fs.writeFileSync(f, '{"a":1}\n{"b":');
  const t = new Tailer(f);
  assert.deepEqual(t.read().objects, [{ a: 1 }]);
  fs.appendFileSync(f, '2}\n');
  assert.deepEqual(t.read().objects, [{ b: 2 }]);
});

test('skips corrupted lines, arrays and blank lines without stopping', () => {
  const f = file();
  fs.writeFileSync(f, '{"ok":1}\nnot json\n[1,2]\n\n{"ok":2}\n');
  const t = new Tailer(f);
  assert.deepEqual(t.read().objects, [{ ok: 1 }, { ok: 2 }]);
  assert.equal(t.badLines, 2);
});

test('a multi-byte character split across reads is decoded correctly', () => {
  const f = file();
  const line = Buffer.from('{"t":"blåbærsyltetøy ✓"}\n');
  fs.writeFileSync(f, line.subarray(0, 12));
  const t = new Tailer(f);
  assert.deepEqual(t.read().objects, []);
  fs.appendFileSync(f, line.subarray(12));
  assert.deepEqual(t.read().objects, [{ t: 'blåbærsyltetøy ✓' }]);
});

test('drops oversized lines, including ones still being written, then carries on', () => {
  const f = file();
  const t = new Tailer(f, { maxLine: 50 });
  fs.writeFileSync(f, '{"big":"' + 'x'.repeat(200));
  assert.deepEqual(t.read().objects, []);
  fs.appendFileSync(f, 'y'.repeat(100) + '"}\n{"after":1}\n');
  assert.deepEqual(t.read().objects, [{ after: 1 }]);
  assert.equal(t.droppedLines, 1);
});

test('starts again from the top when a file is truncated or replaced', () => {
  const f = file();
  fs.writeFileSync(f, '{"n":1}\n{"n":2}\n');
  const t = new Tailer(f);
  t.read();
  fs.writeFileSync(f, '{"n":3}\n');
  assert.deepEqual(t.read().objects, [{ n: 3 }]);
  assert.equal(t.resets, 1);
});

test('starting from the tail skips the partial first line', () => {
  const f = file();
  fs.writeFileSync(f, '{"first":"' + 'a'.repeat(40) + '"}\n{"last":1}\n');
  const t = new Tailer(f);
  t.startFromTail(fs.statSync(f).size, 20);
  assert.deepEqual(t.read().objects, [{ last: 1 }]);
});

test('respects the per-read byte budget', () => {
  const f = file();
  fs.writeFileSync(f, Array.from({ length: 100 }, (_, i) => JSON.stringify({ i })).join('\n') + '\n');
  const t = new Tailer(f, { budget: 64 });
  const first = t.read();
  assert.ok(first.more);
  let all = first.objects;
  for (let k = 0; k < 200; k++) { const r = t.read(); all = all.concat(r.objects); if (!r.more) break; }
  assert.equal(all.length, 100);
});

test('a missing file is reported as gone', () => {
  const t = new Tailer(path.join(tmpdir('tail'), 'nope.jsonl'));
  assert.equal(t.read().gone, true);
});
