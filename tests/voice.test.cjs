const { Buffer } = require('node:buffer');
const { spawnSync } = require('node:child_process');
const { mkdtempSync, readFileSync, readdirSync, rmSync, appendFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { test, expect, afterEach } = require('@jest/globals');

const dirs = [];
function directory() {
  const dir = mkdtempSync(join(tmpdir(), 'rpg-voice-'));
  dirs.push(dir);
  return dir;
}
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const setup = `
  import { Session } from './dist/voice/session.js';
  import Opus from 'opusscript';
  import assert from 'node:assert/strict';
  const session = new Session(process.argv[1]);
  const a = '10000000000000001', b = '10000000000000002';
  const encoder = new Opus(48000, 1, Opus.Application.VOIP);
  const tone = frequency => {
    const pcm = Buffer.alloc(1920);
    for (let i = 0; i < 960; i++) pcm.writeInt16LE(Math.round(10000 * Math.sin(i * 2 * Math.PI * frequency / 48000)), i * 2);
    return encoder.encode(pcm, 960);
  };
`;
function run(args) {
  const result = spawnSync(process.execPath, args, { cwd: join(__dirname, '..'), encoding: 'utf8' });
  if (result.status !== 0) throw new Error(result.stderr || String(result.error));
}
function capture(dir, code) {
  run(['--input-type=module', '-e', setup + code, dir]);
}

test('accord unanime, retrait, pause et nouveau consentement après retour', () => {
  const dir = directory();
  capture(dir, `
    session.roster([a,b]);
    session.consent(a,true);
    assert.throws(() => session.start());
    session.packet(a,tone(440));
    session.consent(b,true);
    session.start();
    session.packet(a,tone(440));
    session.consent(a,false);
    session.packet(b,tone(880));
    session.roster([b]);
    session.roster([a,b]);
    assert.throws(() => session.start());
    session.consent(a,true);
    session.start();
    session.pause('manuelle');
    session.packet(b,tone(880));
    encoder.delete();
  `);
  const data = readFileSync(join(dir, '10000000000000001.packets'));
  expect(data.length).toBe(6 + data.readUInt16LE(4));
  expect(readdirSync(dir).filter(p => p.endsWith('.packets'))).toHaveLength(1);
});

test('export de deux voix superposées après arrêt sans fermeture et paquet final tronqué', () => {
  const dir = directory();
  capture(dir, `
    session.roster([a,b]);
    session.consent(a,true);
    session.consent(b,true);
    session.start();
    for (let i = 0; i < 5; i++) {
      session.packet(a,tone(440));
      session.packet(b,tone(1100));
      await new Promise(resolve => setTimeout(resolve,20));
    }
    process.exit(0);
  `);
  appendFileSync(join(dir, '10000000000000001.packets'), Buffer.from([1, 2]));
  const args = ['dist/voice/cli.js', 'export', dir];
  run(args);
  const waves = readdirSync(dir).filter(file => file.endsWith('.wav')).map(file => readFileSync(join(dir, file)));
  expect(waves).toHaveLength(2);
  for (const wave of waves) {
    expect(wave.toString('ascii', 8, 12)).toBe('WAVE');
    expect(wave.readUInt32LE(40)).toBe(wave.length - 44);
    expect(wave.length).toBeGreaterThanOrEqual(44 + 9600);
    expect(wave.subarray(44).some(value => value !== 0)).toBe(true);
  }
  expect(waves[0].equals(waves[1])).toBe(false);
  run(args);
  expect(readFileSync(join(dir, '10000000000000001.wav'))).toEqual(waves[0]);
});

test('les pistes gardent une origine commune et le silence entre deux prises', () => {
  const dir = directory();
  capture(dir, `
    session.roster([a,b]);
    session.consent(a,true);
    session.consent(b,true);
    session.start();
    session.packet(a,tone(440));
    session.pause('pause');
    await new Promise(resolve => setTimeout(resolve,150));
    session.start();
    session.packet(a,tone(440));
    session.packet(b,tone(880));
    session.pause('fin');
    encoder.delete();
  `);
  run(['dist/voice/cli.js', 'export', dir]);
  const first = readFileSync(join(dir, '10000000000000001.packets'));
  const secondMs = first.readUInt32LE(6 + first.readUInt16LE(4));
  const later = readFileSync(join(dir, '10000000000000002.packets')).readUInt32LE(0);
  expect(secondMs - first.readUInt32LE(0)).toBeGreaterThan(100);
  const a = readFileSync(join(dir, '10000000000000001.wav'));
  const b = readFileSync(join(dir, '10000000000000002.wav'));
  expect(a.subarray(44 + first.readUInt32LE(0) * 96 + 1920, 44 + secondMs * 96).every(v => v === 0)).toBe(true);
  expect(b.subarray(44, 44 + later * 96).every(v => v === 0)).toBe(true);
  expect(b.readUInt32LE(40)).toBe(later * 96 + 1920);
});

test('autorisation du bot de lecture par le responsable présent', () => {
  capture(directory(), `
    session.roster([a,b]);
    assert.equal(session.authorizePlayback(b,a,{id:b,bot:true}),false);
    assert.equal(session.authorizePlayback(a,a,{id:b,bot:false}),false);
    assert.equal(session.authorizePlayback(a,a,{id:'absent',bot:true}),false);
    assert.equal(session.authorizePlayback(a,a,{id:b,bot:true}),true);
    assert.throws(() => session.start());
    session.consent(a,true);
    session.start();
    assert.equal(session.authorizePlayback(a,a,{id:b,bot:true}),false);
    session.roster([a]);
    session.roster([a,b]);
    assert.throws(() => session.start());
    encoder.delete();
  `);
});

test('accord oral préalable, arrivée et retrait individuel', () => {
  capture(directory(), `
    session.roster([a]);
    assert.throws(() => session.start());
    assert.throws(() => session.start(b));
    session.start(a);
    session.roster([a,b]);
    assert.equal(session.recording,false);
    session.start(a);
    assert.equal(session.consents.has(b),true);
    session.consent(b,false);
    assert.throws(() => session.start(a));
    session.roster([a]);
    session.roster([a,b]);
    assert.throws(() => session.start(a));
    session.consent(b,true);
    session.start(a);
    session.pause('fin');
    encoder.delete();
  `);
});
