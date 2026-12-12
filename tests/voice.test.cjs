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
  const tone = (frequency, amplitude=10000) => {
    const pcm = Buffer.alloc(1920);
    for (let i = 0; i < 960; i++) pcm.writeInt16LE(Math.round(amplitude * Math.sin(i * 2 * Math.PI * frequency / 48000)), i * 2);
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

test('le temps au-dessus du seuil ignore les paquets silencieux et les sons faibles', () => {
  capture(directory(), `
    import { startLevelMeter } from './dist/voice/levels.js';
    import { setTimeout as delay } from 'node:timers/promises';
    const meter=startLevelMeter(-45);
    const record=(id,packet)=>{
      const at=session.packet(id,packet);
      if(at!==undefined)meter.observe(id,packet,at,session.revision);
      return at;
    };
    const silence=Buffer.from([0xf8,0xff,0xfe]);
    session.roster([a,b]);
    session.start(a);
    try {
      for(let i=0;i<8;i++)record(b,tone(330,40));
      record(b,silence);
      assert.equal(session.activeRecently(b),true);
      const weakTrack=session.received.get(b).bytes;
      assert.ok(weakTrack>silence.length);
      for(let i=0;i<8;i++)record(a,tone(440));
      record(a,silence);
      const last=record(a,tone(440));
      const deadline=performance.now()+4000;
      while(meter.get(a)?.at!==last&&meter.available&&performance.now()<deadline)await delay(15);
      assert.equal(meter.get(a)?.at,last);
      assert.ok(meter.get(a).activityMs>=160 && meter.get(a).activityMs<=180);
      assert.equal(meter.get(b),undefined);
      session.selectTrack(b,false);
      assert.equal(record(b,tone(440)),undefined);
      assert.equal(session.received.get(b).bytes,weakTrack);
      session.pause('arrêt');
      assert.equal(record(a,tone(440)),undefined);
      assert.equal(session.activeRecently(a),false);
    } finally {session.pause('arrêt');encoder.delete();await meter.close()}
  `);
});

test('la relecture garde les tours entiers et sélectionne les répliques visibles dans les deux sens', () => {
  const { runInNewContext } = require('node:vm');
  const { URLSearchParams } = require('node:url');
  const fragment = readFileSync(join(__dirname, '../ui/review.html'), 'utf8')
    .split('<script>')[1].split('function visibleTurns')[0];
  const { turnsFor, selectionRange } = runInNewContext(fragment + '\n({ turnsFor, selectionRange })', {
    URLSearchParams, location: { search: '' }, document: { getElementById: () => ({}) },
  });
  const segments = Array.from({ length: 41 }, (_, index) => ({
    index, speakerId: 'a', speaker: 'Aurore', startMs: index * 2200,
    endMs: index * 2200 + 700, text: 'Une phrase.', disposition: 'included',
  }));
  segments.push(
    { ...segments[0], index: 41, speakerId: 'b', disposition: 'deleted' },
    { ...segments[0], index: 42, disposition: 'excluded' },
    { ...segments[0], index: 43, speaker: 'Gardienne' },
    { ...segments[0], index: 44, speakerId: 'b', speaker: 'Gardienne' },
  );
  expect(turnsFor(segments, false).map(turn => [turn.id, turn.items.length]))
    .toEqual([[0, 41], [42, 1], [43, 1], [44, 1]]);
  expect(turnsFor(segments, true).map(turn => turn.id)).toEqual([0, 41, 42, 43, 44]);
  expect(selectionRange(segments, 39, 43, false)).toEqual([39, 40, 42, 43]);
  expect(selectionRange(segments, 43, 39, false)).toEqual([39, 40, 42, 43]);
  expect(selectionRange(segments, 39, 43, true)).toEqual([39, 40, 41, 42, 43]);
});

test('le camembert de la régie affiche les parts cumulées et se réinitialise entre les sessions', () => {
  const { runInNewContext } = require('node:vm');
  const fragment = readFileSync(join(__dirname, '../ui/voice.html'), 'utf8')
    .split('<script>')[1].split("el('history').onchange=loadReport;")[0];
  const elements = new Map();
  const element = () => ({
    style: {}, children: [], setAttribute() {},
    append(...children) { this.children.push(...children); },
    replaceChildren(...children) { this.children = children; },
  });
  const document = {
    createElement: element,
    getElementById(id) {
      if (!elements.has(id)) elements.set(id, element());
      return elements.get(id);
    },
  };
  const draw = runInNewContext(fragment + '\nrenderParticipation', { document });
  const players = [
    { id: 'a', name: 'Aurore', activityMs: 0 },
    { id: 'b', name: 'Basile', activityMs: 0 },
  ];
  const session = { id: 'first', participation: players, levelThresholdDb: -45 };
  draw(session, true);
  expect(elements.get('participationEmpty').hidden).toBe(false);
  expect(elements.get('participation').hidden).toBe(false);
  expect(elements.get('participationPie').style.background).toBe('');
  expect(elements.get('participationThreshold').textContent).toContain('-45 dBFS');
  players[0].activityMs = 9000;
  players[1].activityMs = 3000;
  draw(session, true);
  expect(elements.get('participationPie').style.background).toMatch(/0% 75%.*75% 100%/);
  const legend = () => elements.get('participationLegend').children;
  expect(legend()[0].children[1].textContent).toMatch(/^00:00:09 · 75/);
  expect(legend()[1].children[1].textContent).toMatch(/^00:00:03 · 25/);
  players[1].activityMs = 9000;
  draw(session, false);
  expect(legend()[1].children[1].textContent).toMatch(/^00:00:09 · 50/);
  const solo = { id: 'second', levelThresholdDb: -45,
    participation: [{ id: 'mj', name: 'MJ', activityMs: 2000, gameMaster: true }] };
  draw(solo, true);
  expect(elements.get('participation').hidden).toBe(false);
  expect(elements.get('participationOptions').hidden).toBe(false);
  expect(elements.get('participationEmpty').textContent).toContain('Aucun joueur');
  expect(elements.get('participationPie').style.background).toBe('');
  elements.get('includeGameMaster').checked = true;
  draw(solo, true);
  expect(legend()[0].children[1].textContent).toMatch(/^00:00:02 · 100/);
  draw({ id: 'third', participation: [] }, true);
  expect(elements.get('participation').hidden).toBe(false);
  expect(elements.get('participationEmpty').textContent).toMatch(/Relance la régie après la prise/);
  draw(undefined, false);
  expect(elements.get('participation').hidden).toBe(true);
});

test('traitement hors Discord : capture ouverte, session vide et ancienne session arrêtée', () => {
  const dir = directory();
  run(['--input-type=module', '-e', `
    import { processSession } from './dist/voice/process.js';
    import { writeFileSync, mkdirSync } from 'node:fs';
    import assert from 'node:assert/strict';
    process.chdir(process.argv[1]);
    const id = '10000000-0000-4000-8000-000000000001';
    const folder = 'data/essai/' + id;
    mkdirSync(folder, {recursive:true});
    writeFileSync('config.json', '{"campaign":"essai"}');
    const journal = folder + '/events.jsonl';
    writeFileSync(journal, '{"type":"pause","reason":"pause manuelle"}');
    await assert.rejects(processSession('config.json',id), /Clôturer/);
    for (const reason of ['fin demandée','arrêt']) {
      writeFileSync(journal, JSON.stringify({type:'pause',reason}));
      assert.equal(await processSession('config.json',id),false);
    }
    await assert.rejects(processSession('config.json','../ailleurs'), /invalide/);
  `, dir]);
});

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
    assert.equal(session.recording,true);
    session.packet(b,tone(880));
    assert.ok(session.received.get(b).bytes > 0);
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

test('Terminer ferme la capture, évite un doublon et permet au responsable de relancer après son départ', () => {
  const dir = directory();
  run(['--experimental-test-module-mocks', '--input-type=module', '-e', `
    import { EventEmitter } from 'node:events';
    import { mock } from 'node:test';
    import assert from 'node:assert/strict';
    import fs from 'node:fs';
    import path from 'node:path';
    import * as discord from 'discord.js';
    import * as voice from '@discordjs/voice';
    const id = '10000000000000001', bot = '10000000000000002';
    const newcomer='10000000000000003';
    const messages = [];
    const guild = {id, available:true, members:{me:{voice:{channelId:null},
      permissionsIn:()=>({has: permission => permission === discord.PermissionFlagsBits.Speak})}},
      voiceStates:{cache:new discord.Collection([[id,{id,channelId:id}]])}};
    const channel = {id,guildId:id,guild,type:discord.ChannelType.GuildVoice,
      send: async m => {messages.push(m);return {edit:async update=>messages.push(update)}}};
    let client;
    class Client extends EventEmitter {
      constructor(){super();client=this}
      user={id:bot,setPresence(){}}; isReady(){return true}
      channels={fetch:async()=>channel};
      login(){this.emit(discord.Events.ClientReady);return Promise.resolve()}
      destroy(){this.closed=true}
    }
    const ears=[];
    const mutes=[];
    const flags=options=>{ears.push(options.selfDeaf);mutes.push(options.selfMute)};
    const conn = Object.assign(new EventEmitter(), {state:{status:'ready'},voicePrivacyCode:'fixture',receiver:{subscriptions:new Map(),subscribe(user){
      const stream=Object.assign(new EventEmitter(),{destroy:()=>this.subscriptions.delete(user)});
      this.subscriptions.set(user,stream);return stream;
    }},
      subscribe(){return {unsubscribe(){}}},
      rejoin(options){flags(options);return true},
      destroy(){this.state.status='destroyed'}});
    mock.module('discord.js',{namedExports:{Client,ActivityType:discord.ActivityType,ActionRowBuilder:discord.ActionRowBuilder,ButtonBuilder:discord.ButtonBuilder,ButtonStyle:discord.ButtonStyle,ChannelType:discord.ChannelType,Events:discord.Events,GatewayIntentBits:discord.GatewayIntentBits,PermissionFlagsBits:discord.PermissionFlagsBits,UserSelectMenuBuilder:discord.UserSelectMenuBuilder}});
    mock.module('@discordjs/voice',{namedExports:{...voice,joinVoiceChannel:options=>{flags(options);return conn}}});
    let jobs=0, rejectJob;
    mock.module('./dist/voice/process.js',{namedExports:{processInBackground:async()=>{
      jobs++;assert.equal(conn.state.status,'destroyed');
      if(jobs===1)await new Promise((_,reject)=>{rejectJob=reject});
    }}});
    const {record}=await import('./dist/voice/bot.js');
    process.chdir(process.argv[1]);
    process.env.RPG_DISCORD_TOKEN_TEST='fiction';
    fs.writeFileSync('config.json',JSON.stringify({campaign:'essai',applicationId:bot,guildId:id,channelId:id,operatorId:id,consentMode:'oral',excludedParticipantIds:[newcomer],tokenEnv:'RPG_DISCORD_TOKEN_TEST'}));
    const controls=await record('config.json');
    guild.members.me.voice.channelId=id;
    const operatorIn={id,guild,channelId:id}, operatorOut={...operatorIn,channelId:null};
    conn.voicePrivacyCode='';
    guild.voiceStates.cache.delete(id);
    client.emit(discord.Events.VoiceStateUpdate,operatorIn,operatorOut);
    assert.match(controls.ambiance.status().reason,/Le bot est seul/);
    assert.throws(()=>controls.ambiance.start(),/Rejoins-le/);
    guild.voiceStates.cache.set(id,operatorIn);
    client.emit(discord.Events.VoiceStateUpdate,operatorOut,operatorIn);
    assert.match(controls.ambiance.status().reason,/chiffrement/);
    conn.voicePrivacyCode='fixture';
    assert.equal(controls.ambiance.status().ready,true);
    const broadcast=controls.ambiance.start();
    assert.equal(controls.snapshot().phase,'En pause');
    assert.deepEqual(ears,[true,true]);
    assert.deepEqual(mutes,[true,false]);
    const session=fs.readdirSync('data/essai')[0];
    fs.writeFileSync(path.join('data/essai',session,id+'.packets'),'fixture');
    const handler=client.listeners(discord.Events.InteractionCreate)[0];
    const click=(action,user=id)=>handler({isButton:()=>true,isUserSelectMenu:()=>false,channelId:id,guildId:id,
      customId:session+':'+action,user:{id:user},reply:async()=>{},deferReply:async()=>{},editReply:async()=>{}});
    await controls.action('start');
    assert.equal(controls.snapshot().phase,'Enregistrement');
    assert.equal(mutes.at(-1),false);
    assert.ok(messages.some(m=>m.content?.includes('ENREGISTREMENT EN COURS')));
    const outside={id:newcomer,guild,channelId:null}, inside={...outside,channelId:id};
    guild.voiceStates.cache.set(newcomer,inside);
    client.emit(discord.Events.VoiceStateUpdate,outside,inside);
    assert.equal(conn.receiver.subscriptions.has(newcomer),false);
    assert.equal(controls.snapshot().participants.find(p=>p.id===newcomer).included,false);
    await controls.action('include',newcomer);
    conn.receiver.subscriptions.get(newcomer).emit('data',Buffer.from([1,2]));
    assert.equal(controls.snapshot().participants[1].bytes,2);
    await controls.action('exclude',newcomer);
    assert.equal(conn.receiver.subscriptions.has(newcomer),false);
    assert.equal(controls.snapshot().phase,'Enregistrement');
    guild.voiceStates.cache.delete(newcomer);
    client.emit(discord.Events.VoiceStateUpdate,inside,outside);
    assert.equal(controls.snapshot().phase,'Enregistrement');
    assert.equal(conn.receiver.subscriptions.has(newcomer),false);
    await click('pause');
    assert.equal(controls.snapshot().phase,'En pause');
    await controls.action('start');
    await click('no');
    assert.equal(controls.snapshot().phase,'En pause');
    assert.deepEqual(ears,[true,true,false,true,false,true]);
    controls.ambiance.stop(broadcast);
    assert.equal(mutes.at(-1),true);
    assert.equal(ears.at(-1),true);
    const first=click('stop');
    await new Promise(resolve=>setImmediate(resolve));
    await click('stop');
    assert.equal(jobs,1);
    rejectJob(Error('modèle indisponible'));
    await first;
    await new Promise(resolve=>setImmediate(resolve));
    assert.ok(messages.some(m=>m.components?.[0]?.components?.[0]?.data?.custom_id===session+':retry'));
    guild.voiceStates.cache.clear();
    await click('retry',bot);
    assert.equal(jobs,1);
    await click('retry');
    assert.equal(jobs,2);
    assert.ok(messages.some(m=>typeof m==='string' && m.includes('transcript.txt')));
    assert.ok(client.closed);
  `, dir]);
});

test('un fait doit être qualifié et citer uniquement des segments de son lot', () => {
  run(['--input-type=module','-e', `
    import assert from 'node:assert/strict';
    import { evidenceRows } from './dist/voice/chronicle.js';
    const ids = new Set([2,4]);
    const row = {kind:'intention',fact:'Alve propose de partir.',sources:[2]};
    assert.deepEqual(evidenceRows([row],ids),[row]);
    for (const invalid of [{...row,sources:[1]}, {...row,sources:[]}, {...row,kind:'vérité'}]) {
      assert.throws(() => evidenceRows([invalid],ids));
    }
  `]);
});

test('régie locale : accueil hors vocal, origine des commandes et périmètre de campagne', () => {
  run(['--input-type=module', '-e', `
    import { dashboard } from './dist/voice/dashboard.js';
    import assert from 'node:assert/strict';
    const { mkdirSync, writeFileSync }=await import('node:fs');
    process.chdir(process.argv[1]);
    mkdirSync('local/campaigns/essai',{recursive:true});
    writeFileSync('local/campaigns/essai/voice.json',JSON.stringify({
      campaign:'essai',applicationId:'00000000000000001',guildId:'00000000000000002',
      channelId:'00000000000000003',operatorId:'00000000000000004',tokenEnv:'RPG_DISCORD_TOKEN_EXAMPLE'
    }));
    const { origin, server } = await dashboard(false);
    try {
      assert.match(await (await fetch(origin)).text(), /Régie vocale/);
      await fetch(origin+'/action?command=select&campaign=essai',{method:'POST',headers:{origin}});
      const state = await (await fetch(origin + '/state')).json();
      assert.equal(state.message, 'Hors du vocal');
      assert.equal(state.session, undefined);
      const post = headers => fetch(origin + '/action?command=join&campaign=essai&channel=non-autorise', { method:'POST', headers });
      assert.equal((await post({origin:'http://example.test'})).status, 404);
      assert.match((await (await post({origin})).json()).error, /Salon indisponible/);
      assert.equal((await (await fetch(origin + '/state')).json()).busy, false);
    } finally { server.close(); server.closeAllConnections(); }
  `,directory()]);
});

test('Ambiance demande une capture sans écoute locale et libère l’onglet à l’arrêt', async () => {
  const { runInNewContext } = require('node:vm');
  const { AbortController, AbortSignal } = globalThis;
  const script = readFileSync(join(__dirname, '../ui/ambiance-broadcast.js'), 'utf8');
  const elements = new Map();
  const el = (id) => {
    if (!elements.has(id)) elements.set(id, {});
    return elements.get(id);
  };
  const requests = [];
  const transitionMessages = [];
  let workletPort;
  let hasAudio = false;
  let released = 0;
  const video = { stop() { released++; } };
  const audio = { stop() { released++; } };
  const globals = {
    AbortController, AbortSignal,
    document: { getElementById: el },
    window: { addEventListener() {}, AudioWorkletNode: true, ambianceDesktop: {} },
    setInterval() {},
    navigator: { mediaDevices: { async getDisplayMedia(options) {
      expect(options.audio).toEqual({
        suppressLocalAudioPlayback: true, echoCancellation: false, noiseSuppression: false, autoGainControl: false,
      });
      return { getVideoTracks: () => [video], getAudioTracks: () => hasAudio ? [audio] : [],
        getTracks: () => hasAudio ? [video, audio] : [video] };
    } } },
    AudioContext: class {
      audioWorklet = { addModule() {} };
      createMediaStreamSource() { return { connect: node => node }; }
      async resume() {}
      async close() {}
    },
    AudioWorkletNode: class {
      port = { postMessage: value => transitionMessages.push(value) };
      constructor() { workletPort = this.port; }
      connect() {}
    },
    MediaStream: class {},
    async fetch(path) {
      requests.push(path);
      return { ok: true, json: async () => path === '/ambiance/status'
        ? { ready: true, session: 'session', channel: 'Général' } : { id: 'flux' } };
    },
  };
  await runInNewContext(script + '\nupdateTarget()', globals);
  await el('broadcastStart').onclick();
  expect(el('broadcastError').textContent).toMatch(/piste audio/);
  expect(requests).not.toContain('/ambiance/start?session=session');
  expect(released).toBe(1);
  hasAudio = true;
  await el('broadcastStart').onclick();
  expect(requests).toContain('/ambiance/start?session=session');
  expect(el('broadcastStatus').textContent).toMatch(/son local coupé/);
  let muted = false;
  const ready = globals.window.ambianceTransition('hold', 1, 100).then(result => { muted = result; });
  await Promise.resolve();
  expect(muted).toBe(false);
  expect(transitionMessages).toEqual([{ action: 'hold', id: 1, duration: 100 }]);
  workletPort.onmessage({ data: { held: 1 } });
  await ready;
  expect(muted).toBe(true);
  globals.window.ambianceTransition('release', 1, 100);
  expect(transitionMessages.at(-1)).toEqual({ action: 'release', id: 1, duration: 100 });
  el('broadcastStop').onclick();
  expect(requests).toContain('/ambiance/stop?id=flux');
  expect(released).toBe(3);
});

test('le PCM Discord reste muet après le fondu de sortie et attend le nouveau son', () => {
  const { runInNewContext } = require('node:vm');
  const script = readFileSync(join(__dirname, '../ui/ambiance-worklet.js'), 'utf8');
  let Capture;
  const messages = [];
  runInNewContext(script, {
    AudioWorkletProcessor: class { port = { postMessage: value => messages.push(value) }; },
    registerProcessor(_name, type) { Capture = type; },
  });
  const worklet = new Capture({});
  const send = data => worklet.port.onmessage({ data });
  const process = value => {
    worklet.process([[new Float32Array(4800).fill(value)]], [[new Float32Array(4800)]]);
    const block = Buffer.from(messages.pop());
    return [block.readInt16LE(0), block.readInt16LE(block.length - 2)];
  };
  expect(process(.5)).toEqual([16383, 16383]);
  send({ action: 'hold', id: 3, duration: 20 });
  expect(messages).toHaveLength(0);
  expect(process(.5)).toEqual([16383, 0]);
  expect(messages.pop()).toEqual({ held: 3 });
  expect(process(1)).toEqual([0, 0]);
  send({ action: 'release', id: 2, duration: 200 });
  expect(process(1)).toEqual([0, 0]);
  send({ action: 'release', id: 3, duration: 200 });
  expect(process(0)).toEqual([0, 0]);
  expect(process(0)).toEqual([0, 0]);
  const first = process(.5);
  const second = process(.5);
  expect(first[0]).toBe(0);
  expect(first[1]).toBeGreaterThan(8000);
  expect(second[0]).toBeGreaterThanOrEqual(first[1]);
  expect(process(.5)).toEqual([16383, 16383]);
});

test('Ambiance mesure les crêtes PCM récentes et le maximum avant encodage', () => {
  run(['--input-type=module', '-e', `
    import assert from 'node:assert/strict';
    import {AmbiancePeaks} from './dist/voice/ambiance-buffer.js';
    const meter = new AmbiancePeaks();
    assert.equal(meter.status.maximumDbfs,null);
    const frame=Buffer.alloc(8);
    frame.writeInt16LE(-16384);
    meter.observe(frame);
    assert.equal(meter.status.recentDbfs,-6);
    assert.equal(meter.status.nearFullScaleFrames,0);
    frame.writeInt16LE(-32768);
    frame.writeInt16LE(32767,2);
    meter.observe(frame);
    assert.equal(meter.status.recentDbfs,0);
    assert.equal(meter.status.maximumDbfs,0);
    assert.equal(meter.status.nearFullScaleFrames,1);
    assert.equal(meter.status.fullScaleSamples,2);
    assert.match(meter.status.lastNearFullScaleAt,/Z$/);
    for(let i=0;i<150;i++)meter.observe();
    assert.equal(meter.status.recentDbfs,null);
    assert.equal(meter.status.maximumDbfs,0);
  `]);
});

test('Ambiance réordonne les pistes et dossiers, y compris vers la racine, sans créer de cycle', () => {
  const assert = require('node:assert/strict');
  const { runInNewContext } = require('node:vm');
  const script = readFileSync(join(__dirname, '../ui/ambiance-desktop.js'), 'utf8');
  const planMove = runInNewContext(script.slice(script.indexOf('function musicChildren'), script.indexOf('function installMusicLibrary')) + 'musicMovePlan');
  const lead = { label: 'Vent', durationSeconds: 3780 };
  const sub = { label: 'Pont', children: [lead] };
  const town = { label: 'Ville', children: [sub, { label: 'Pluie' }] };
  const dunes = { label: 'Dunes', children: [] };
  const forest = { label: 'Forêt', children: [] };
  const nodes = [town, dunes, forest];
  assert.equal(planMove(nodes, [0], [0, 0], 'inside'), null);
  assert.equal(planMove(nodes, [1], [0], 'after'), null);
  planMove(nodes, [0, 0, 0], [2], 'inside')();
  assert.deepEqual(forest.children, [lead]);
  assert.deepEqual(sub.children, []);
  planMove(nodes, [0], [2], 'after')();
  assert.deepEqual(nodes, [dunes, forest, town]);
  planMove(nodes, [2, 0], null, 'inside')();
  assert.deepEqual(nodes, [dunes, forest, town, sub]);
  assert.deepEqual(town.children.map(node => node.label), ['Pluie']);
  planMove(nodes, [1, 0], [2], 'after')();
  assert.equal(nodes[3], lead);
});

test('le navigateur suit les dimensions du bloc Ambiance et se masque au repli', () => {
  const { runInNewContext } = require('node:vm');
  const script = readFileSync(join(__dirname, '../ui/ambiance-desktop.js'), 'utf8');
  const elements = new Map(), frames = [], positions = [];
  const el = (id) => {
    if (!elements.has(id)) elements.set(id, { value: '', dataset: {}, elements: [], append() {}, replaceChildren() {}, querySelectorAll: () => [] });
    return elements.get(id);
  };
  const panel = el('ambiance');
  panel.addEventListener = (_name, listener) => { panel.toggle = listener; };
  el('ambianceViewport').getBoundingClientRect = () => ({ x: 30, y: -25.2, width: 900, height: 565 });
  runInNewContext(script, {
    document: { getElementById: el, querySelectorAll: () => [] },
    MutationObserver: class { observe() {} },
    ResizeObserver: class { observe() {} },
    window: {
      ambianceDesktop: { onAddress() {}, position: (bounds) => positions.push(bounds) },
      localStorage: { getItem: () => null },
      requestAnimationFrame: (cb) => frames.push(cb), addEventListener() {}, clearTimeout() {},
    },
  });
  frames.shift()();
  panel.open = true;
  panel.toggle();
  frames.shift()();
  panel.open = false;
  panel.toggle();
  frames.shift()();
  expect(positions).toEqual([null, { x: 30, y: -25, width: 900, height: 565 }, null]);
});

test('la régie réserve une place pleine largeur au navigateur et protège son lancement', () => {
  run(['--input-type=module', '-e', `
    import { dashboard } from './dist/voice/dashboard.js';
    import assert from 'node:assert/strict';
    process.chdir(process.argv[1]);
    const { origin, server } = await dashboard(false);
    try {
      const get = path => fetch(origin + path);
      const post = (path, requestOrigin) => fetch(origin + path, { method: 'POST', headers: { origin: requestOrigin } });
      const html = await (await get('/')).text();
      assert.match(html, /<details id="ambiance"/);
      assert.ok(html.includes('#ambiance{grid-column:1/-1}'));
      assert.match(html, /id="ambianceViewport"/);
      assert.doesNotMatch(html, /<iframe/);
      assert.match(await (await get('/ambiance-broadcast.js')).text(), /getDisplayMedia/);
      assert.equal((await get('/ambiance/desktop')).status, 404);
      assert.equal(await (await get('/ambiance/status')).json(), null);
      assert.equal((await post('/desktop/open', 'http://example.test')).status, 404);
      assert.equal((await post('/ambiance/start', 'http://example.test')).status, 404);
      assert.equal((await post('/ambiance/start', origin)).status, 409);
    } finally { server.close(); server.closeAllConnections(); }
  `, directory()]);
});

test('Ambiance enregistre l’arborescence de la campagne active et protège les modifications concurrentes', () => {
  run(['--input-type=module', '-e', `
    import { dashboard } from './dist/voice/dashboard.js';
    import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
    import assert from 'node:assert/strict';
    process.chdir(process.argv[1]);
    for (const campaign of ['crepuscule', 'aube']) {
      mkdirSync('local/campaigns/' + campaign, { recursive: true });
      writeFileSync('local/campaigns/' + campaign + '/voice.json', JSON.stringify({
        campaign,applicationId:'00000000000000001',guildId:'00000000000000002',
        channelId:'00000000000000003',operatorId:'00000000000000004',tokenEnv:'RPG_DISCORD_TOKEN_EXAMPLE'
      }));
    }
    const url = 'https://youtu.be/aaaaaaaaaaa';
    const root = {label:'Ambiances',children:[{label:'Ville',children:[{label:'Pluie',url}]}]};
    writeFileSync('local/campaigns/crepuscule/musiques.json', '\uFEFF' + JSON.stringify(root));
    const {origin, server} = await dashboard(false);
    try {
      const read = campaign => fetch(origin + '/ambiance/library?campaign=' + encodeURIComponent(campaign));
      const select = campaign => fetch(origin + '/action?command=select&campaign=' + campaign,{method:'POST',headers:{origin}});
      const save = (campaign, data, requestOrigin = origin, method = 'PUT') =>
        fetch(origin + '/ambiance/library?campaign=' + campaign,
          {method,headers:{origin:requestOrigin,'Content-Type':'application/json'},body:JSON.stringify(data)});
      assert.equal((await read('crepuscule')).status,409);
      assert.equal((await select('crepuscule')).status,200);
      const library = await (await read('crepuscule')).json();
      assert.deepEqual(library.nodes,[root]);
      assert.equal(typeof library.revision,'string');
      const changed = {revision:library.revision,nodes:[{label:'Ambiances',children:[{label:'Quai',children:[{
        label:'Vagues',url:'https://www.youtube.com/watch?v=aaaaaaaaaaa'
      }]}]}]};
      assert.equal((await save('crepuscule',changed,'http://example.test')).status,404);
      assert.equal((await save('aube',changed)).status,409);
      const saved = await save('crepuscule',changed);
      assert.equal(saved.status,200);
      const result = await saved.json();
      assert.notEqual(result.revision,library.revision);
      assert.deepEqual(JSON.parse(readFileSync('local/campaigns/crepuscule/musiques.json','utf8')),changed.nodes[0]);
      assert.equal((await save('crepuscule',changed)).status,409);
      assert.deepEqual(await (await read('crepuscule')).json(),{nodes:changed.nodes,revision:result.revision});
      const track = changed.nodes[0].children[0].children[0];
      const remember = (durationSeconds, revision = result.revision, campaign = 'crepuscule', header = origin) =>
        save(campaign,{url:track.url,durationSeconds,revision},header,'PATCH');
      assert.equal((await remember(3630,result.revision,'aube')).status,409);
      assert.equal((await remember(3630,result.revision,'crepuscule','http://example.test')).status,404);
      assert.equal((await remember(-1)).status,409);
      const learned = await remember(3630);
      assert.equal(learned.status,200);
      const learnedRevision = (await learned.json()).revision;
      assert.equal((await remember(12)).status,409);
      assert.deepEqual(await (await remember(12,learnedRevision)).json(),{revision:learnedRevision});
      track.durationSeconds = 3630;
      assert.deepEqual(await (await read('crepuscule')).json(),{nodes:changed.nodes,revision:learnedRevision});
      assert.equal((await read('aube')).status,409);
      assert.equal((await select('aube')).status,200);
      assert.deepEqual(await (await read('aube')).json(),{nodes:null,revision:null});
      const path = 'local/campaigns/aube/musique.json';
      assert.equal((await save('aube',{revision:null,nodes:[{label:'Forêt',url}]})).status,200);
      const pluralPath = 'local/campaigns/aube/musiques.json';
      assert.deepEqual(JSON.parse(readFileSync(pluralPath,'utf8')),{label:'Forêt',url});
      const { renameSync } = await import('node:fs');
      renameSync(pluralPath,path);
      const aube = await (await read('aube')).json();
      assert.deepEqual(aube.nodes,[{label:'Forêt',url}]);
      const invalid = await save('aube',{revision:aube.revision,nodes:[{label:'Forêt',url:'https://127.0.0.1/fichier.mp3'}]});
      assert.equal(invalid.status,409);
      assert.deepEqual(await (await read('aube')).json(),aube);
      const web = [{label:'Exemple',url:'https://suno.com/song/fixture?sh=exemple'}];
      assert.equal((await save('aube',{revision:aube.revision,nodes:web})).status,200);
      const updated = await (await read('aube')).json();
      assert.deepEqual(updated.nodes,web);
      assert.equal((await save('aube',{revision:updated.revision,nodes:[]})).status,200);
      assert.deepEqual(JSON.parse(readFileSync(path,'utf8')),[]);
      assert.equal(existsSync(pluralPath),false);
      writeFileSync(path,'{');
      const broken = await read('aube');
      assert.equal(broken.status,409);
      assert.ok((await broken.json()).error.includes('musique.json'));
    } finally {server.close();server.closeAllConnections();}
  `,directory()]);
});

test('Ambiance amortit une coupure, attend le remplissage et reprend progressivement', () => {
  run(['--input-type=module', '-e', `
    import { AmbianceBuffer, ambianceChunkBytes } from './dist/voice/ambiance-buffer.js';
    import assert from 'node:assert/strict';
    const buffer = new AmbianceBuffer();
    const block = Buffer.alloc(ambianceChunkBytes);
    for (let i = 0; i < block.length; i += 4) {
      block.writeInt16LE(10000, i);
      block.writeInt16LE(-10000, i + 2);
    }
    const fill = count => { for (let i = 0; i < count; i++) buffer.append(block); };
    const read = () => {
      const frame = buffer.read();
      const start = frame.readInt16LE(0);
      const end = frame.readInt16LE(frame.length - 4);
      assert.equal(frame.readInt16LE(2), -start || 0);
      assert.equal(frame.readInt16LE(frame.length - 2), -end || 0);
      return [start, end];
    };
    fill(14);
    assert.equal(buffer.status.bufferedMs, 1400);
    assert.equal(buffer.read(), undefined);
    fill(1);
    for (let step = 0; step < 10; step++) {
      assert.deepEqual(read(), [step * 1000, (step + 1) * 1000]);
    }
    for (let index = 0; index < 55; index++) assert.deepEqual(read(), [10000, 10000]);
    for (let step = 10; step > 0; step--) assert.deepEqual(read(), [step * 1000, (step - 1) * 1000]);
    assert.deepEqual(buffer.status, {phase:'buffering', bufferedMs:0, targetMs:1500, underruns:1});
    assert.equal(buffer.read(), undefined);
    fill(14);
    assert.equal(buffer.read(), undefined);
    fill(1);
    assert.deepEqual(read(), [0, 1000]);
    assert.equal(buffer.status.underruns, 1);
    for (let index = 0; index < 66; index++) read();
    assert.ok(read()[1] < 10000);
    fill(4);
    const [start, end] = read();
    assert.ok(end > start);
    assert.equal(buffer.status.underruns, 1);
  `]);
});

test('Ambiance attend sa réserve, encode en Opus stéréo et isole les anciens partages', () => {
  run(['--input-type=module', '-e', `
    import { ambiance } from './dist/voice/ambiance.js';
    import { once } from 'node:events';
    import { Readable } from 'node:stream';
    import { createAudioResource, StreamType } from '@discordjs/voice';
    import assert from 'node:assert/strict';
    let player;
    let unsubscriptions = 0;
    const active = [], reports = [];
    const output = ambiance({ subscribe(value) {
      player = value;
      return { unsubscribe() { unsubscriptions++; } };
    }}, () => active.push(output.active), report => reports.push(report));
    const old = output.start();
    assert.throws(() => output.start(), /déjà en cours/);
    assert.throws(() => output.append(old, Buffer.from('bloc incomplet')), /Bloc audio invalide/);
    output.stop(old);
    const block = Buffer.alloc(19200);
    for (let sample = 0; sample < 4800; sample++) {
      const phase = sample * 2 * Math.PI / 48000;
      block.writeInt16LE(Math.round(10000 * Math.sin(440 * phase)), sample * 4);
      block.writeInt16LE(Math.round(10000 * Math.sin(660 * phase)), sample * 4 + 2);
    }
    const reference = createAudioResource(Readable.from([block]), { inputType: StreamType.Raw });
    let referenceBytes = 0;
    for await (const packet of reference.playStream) referenceBytes += packet.length;
    const id = output.start();
    output.stop(old);
    assert.throws(() => output.append(old, Buffer.from('ancien flux')), /pris fin/);
    const playing = once(player, 'playing', { signal: AbortSignal.timeout(1000) });
    for (let i = 0; i < 14; i++) output.append(id, block);
    assert.equal(player.state.status, 'idle');
    assert.equal(output.diagnostics.phase, 'buffering');
    output.append(id, block);
    try {
      await playing;
      assert.equal(player.state.status, 'playing');
      for (let i = 0; i < 10; i++) player.state.resource.playStream.read();
      let actualBytes = 0;
      for (let i = 0; i < 5; i++) {
        const packet = player.state.resource.playStream.read();
        assert.ok(packet[0] & 4);
        actualBytes += packet.length;
      }
      assert.ok(actualBytes > referenceBytes);
    } finally { output.stop(id); }
    assert.equal(player.state.status, 'idle');
    assert.equal(unsubscriptions, 2);
    assert.deepEqual(active, [true, false, true, false]);
    assert.equal(reports.length, 2);
    assert.equal(reports[1].underruns, 0);
    assert.equal(typeof reports[1].maxLoopDelayMs, 'number');
  `]);
});

test('la télémétrie compte uniquement les octets audio effectivement écrits', () => {
  capture(directory(), `
    session.roster([a]); session.consent(a,true); session.start();
    session.packet(a,Buffer.from([1,2,3]));
    session.pause('test'); session.packet(a,Buffer.from([1]));
    assert.equal(session.received.get(a).bytes,3);
    session.start(); session.packet(a,Buffer.from([1,2]));
    session.pause('fin'); assert.equal(session.received.get(a).bytes,5);
  `);
});

test('arrivée en mode Discord et retour avec un refus explicite', () => {
  capture(directory(), `
    session.roster([a]); session.consent(a,true); session.start();
    session.roster([a,b]);
    session.packet(b,tone(880)); assert.equal(session.received.has(b),false);
    session.packet(a,tone(440)); assert.ok(session.received.get(a).bytes);
    session.consent(b,true); session.packet(b,tone(880)); assert.ok(session.received.get(b).bytes);
    session.consent(b,false); assert.equal(session.recording,false);
    session.roster([a]); session.start();
    session.roster([a,b]); assert.equal(session.recording,false);
    session.pause('fin'); encoder.delete();
  `);
});

test('la régie commune sélectionne la campagne et refuse une commande issue d’un ancien choix', () => {
  run(['--input-type=module','-e', `
    import { dashboard } from './dist/voice/dashboard.js';
    import { mkdirSync, writeFileSync } from 'node:fs';
    import assert from 'node:assert/strict';
    process.chdir(process.argv[1]);
    for(const campaign of ['aurore','nuit']){
      const folder='local/campaigns/'+campaign;
      mkdirSync(folder,{recursive:true});
      writeFileSync(folder+'/voice.json',JSON.stringify({campaign,applicationId:'123',tokenEnv:'TEST',botName:'Barde'}));
    }
    const {origin,server}=await dashboard(false);
    const state=async()=>await (await fetch(origin+'/state')).json();
    const post=(command,campaign)=>fetch(origin+'/action?'+new URLSearchParams({command,campaign}),{method:'POST',headers:{origin}});
    try{
      assert.equal((await state()).campaign,'');
      assert.deepEqual((await state()).campaigns.map(p=>p.id),['aurore','nuit','generique']);
      assert.equal((await post('select','nuit')).status,200);
      assert.equal((await state()).campaign,'nuit');
      assert.equal((await post('select','inconnue')).status,409);
      assert.equal((await post('join','aurore')).status,409);
    }finally{server.close();server.closeAllConnections()}
  `,directory()]);
});

test('la régie supprime uniquement une session locale confirmée et inactive', () => {
  run(['--input-type=module','-e', `
    import { dashboard } from './dist/voice/dashboard.js';
    import { existsSync, mkdirSync, symlinkSync, writeFileSync } from 'node:fs';
    import { resolve } from 'node:path';
    import assert from 'node:assert/strict';
    process.chdir(process.argv[1]);
    const closed='00000000-0000-4000-8000-000000000001';
    const active='00000000-0000-4000-8000-000000000002';
    const linked='00000000-0000-4000-8000-000000000003';
    const inactiveEvent={type:'pause',reason:'fin demandée',ms:1000};
    for (const campaign of ['aurore','nuit']) {
      const profile='local/campaigns/'+campaign;
      mkdirSync(profile,{recursive:true});
      writeFileSync(profile+'/voice.json',JSON.stringify({campaign,applicationId:'123',tokenEnv:'TEST'}));
      const dir='data/'+campaign+'/'+closed;
      mkdirSync(dir+'/versions-transcription/precedente',{recursive:true});
      writeFileSync(dir+'/events.jsonl',JSON.stringify(inactiveEvent));
      for (const name of ['piste.wav','transcript.json','transcript-corrections.json','chronicle.md','versions-transcription/precedente/transcript.txt']) {
        writeFileSync(dir+'/'+name,'Essai');
      }
    }
    mkdirSync('data/nuit/'+active);
    writeFileSync('data/nuit/'+active+'/events.jsonl',JSON.stringify({type:'session',pid:process.pid,ms:0}));
    symlinkSync(resolve('data/aurore',closed),resolve('data/nuit',linked),process.platform==='win32'?'junction':'dir');
    const target='data/nuit/'+closed;
    const {origin,server}=await dashboard(false);
    const post=(params,source=origin)=>fetch(origin+'/action?'+new URLSearchParams(params),{
      method:'POST',headers:{origin:source}
    });
    const remove=(params={},source)=>post({command:'delete-session',campaign:'nuit',id:closed,confirm:closed,...params},source);
    try {
      assert.equal((await post({command:'select',campaign:'nuit'})).status,200);
      const html=await (await fetch(origin)).text();
      assert.match(html,/id="reviewTranscript" class="[^"]*primary[^"]*"/);
      assert.match(html,/>Texte brut<small>Dialogue horodaté/);
      assert.match(html,/id="reportFooter"[^>]*><button[^>]*>Supprimer la session/);
      assert.equal((await remove({},'http://example.test')).status,404);
      assert.equal((await remove({confirm:''})).status,409);
      assert.equal((await remove({campaign:'aurore'})).status,409);
      assert.equal((await remove({id:'../aurore',confirm:'../aurore'})).status,409);
      assert.equal((await remove({id:active,confirm:active})).status,409);
      assert.equal((await remove({id:linked,confirm:linked})).status,409);
      assert.equal(existsSync(target+'/versions-transcription/precedente/transcript.txt'),true);
      assert.equal((await remove()).status,200);
      assert.equal(existsSync(target),false);
      assert.equal(existsSync('data/aurore/'+closed+'/chronicle.md'),true);
      assert.equal(existsSync('data/nuit/'+active+'/events.jsonl'),true);
      const sessions=await (await fetch(origin+'/sessions?campaign=nuit')).json();
      assert.deepEqual(sessions.map(s=>s.id),[active]);
    } finally {server.close();server.closeAllConnections()}
  `,directory()]);
});

test('une piste exclue avant la prise reste absente du disque après un retour et une reprise', () => {
  capture(directory(), `
    import { existsSync, statSync } from 'node:fs';
    import { join } from 'node:path';
    session.roster([a,b]);
    session.selectTrack(b,false);
    session.consent(a,true); session.start();
    session.packet(b,tone(880)); session.packet(a,tone(440));
    session.roster([a]); session.roster([a,b]);
    session.packet(b,tone(880));
    session.pause('pause'); session.start(); session.packet(b,tone(880));
    const file=join(session.directory,b+'.packets');
    assert.equal(existsSync(file),false);
    session.selectTrack(b,true); session.packet(b,tone(880));
    assert.equal(existsSync(file),false);
    session.consent(b,true); session.packet(b,tone(880));
    session.selectTrack(b,false);
    const size=statSync(file).size;
    session.packet(b,tone(880)); assert.equal(statSync(file).size,size);
    assert.ok(session.received.get(a).bytes>0);
    session.consent(b,false); assert.equal(session.recording,false);
    encoder.delete();
  `);
});

test('bilan local : pauses, temps des paquets, piste exclue, transcript et cloisonnement', () => {
  run(['--input-type=module','-e', `
    import {mkdirSync,writeFileSync} from 'node:fs';
    import {sessionSummary,sessionList,transcript} from './dist/voice/summary.js';
    import assert from 'node:assert/strict';
    process.chdir(process.argv[1]);
    const id='00000000-0000-4000-8000-000000000001', dir='data/essai/'+id;
    const a='10000000000000001', b='10000000000000002';
    mkdirSync(dir,{recursive:true});
    const events=[{type:'session',utc:'2026-01-01T10:00:00Z',ms:0},
      {type:'participants',ids:[a,b],ms:1},{type:'sélection-piste',id:b,incluse:false,ms:2},
      {type:'locuteur',id:a,nom:'Aurore',ms:3},{type:'enregistrement',ms:100},{type:'repère',label:'Début du combat',ms:350},
      {type:'pause',reason:'Connexion vocale interrompue',ms:400},
      {type:'enregistrement',ms:800},{type:'pause',reason:'fin demandée',ms:1200},
      {type:'pause',reason:'arrêt',ms:9000}];
    writeFileSync(dir+'/events.jsonl',events.map(e=>JSON.stringify(e)).join('\\n'));
    const packet=ms=>{const out=Buffer.alloc(7);out.writeUInt32LE(ms);out.writeUInt16LE(1,4);return out};
    writeFileSync(dir+'/'+a+'.packets',Buffer.concat([packet(150),packet(950),Buffer.alloc(2)]));
    writeFileSync(dir+'/transcript.txt','Bonjour');
    const [listed]=await sessionList('essai');
    assert.equal(listed.id,id);
    assert.equal(listed.durationMs,1200);
    assert.equal(listed.durationEstimated,false);
    const s=await sessionSummary('essai',id);
    assert.equal(s.recorded,700);assert.equal(s.end,1200);assert.equal(s.pauses.length,1);
    assert.deepEqual(s.markers,[{ms:350,label:'Début du combat'}]);
    assert.deepEqual(s.tracks[0],{name:'Aurore',excluded:false,first:150,last:950,truncated:true});
    assert.equal(s.tracks[1].excluded,true);assert.equal(s.tracks[1].first,null);
    assert.equal(s.hasTranscript,true); assert.equal(await transcript('essai',id),'Bonjour');
    writeFileSync(dir+'/transcript.json',JSON.stringify({model:'faster-whisper-medium',device:'cuda'}));
    assert.deepEqual((await sessionSummary('essai',id)).transcription,{model:'faster-whisper-medium',device:'cuda'});
    await assert.rejects(transcript('autre',id));await assert.rejects(sessionSummary('essai','../'));
  `,directory()]);
});

test('récupération après disparition du processus de capture avec deux pistes et une fin tronquée', () => {
  run(['--input-type=module','-e', `
    import {spawnSync} from 'node:child_process';
    import {appendFileSync,readFileSync} from 'node:fs';
    import {sessionList,sessionSummary} from './dist/voice/summary.js';
    import {exportSession} from './dist/voice/export.js';
    import assert from 'node:assert/strict';
    const temp=process.argv[1], id='00000000-0000-4000-8000-000000000002';
    const dir='data/essai/'+id;
    const child=spawnSync(process.execPath,['--input-type=module','-e',${JSON.stringify(setup + `
      session.roster([a,b]);session.consent(a,true);session.consent(b,true);session.start();
      session.packet(a,tone(440));session.packet(b,tone(880));
      process.exit(42);
    `)},temp+'/'+dir]);
    assert.equal(child.status,42);
    process.chdir(temp);
    const journal=dir+'/events.jsonl', original=readFileSync(journal,'utf8');
    const active=original.replace(/"pid":\\d+/, '"pid":'+process.pid);
    const {writeFileSync}=await import('node:fs');
    writeFileSync(journal,active);
    await assert.rejects(sessionSummary('essai',id),/processus actif/);
    writeFileSync(journal,original);
    appendFileSync(journal,'{"ms":');
    appendFileSync(dir+'/10000000000000002.packets',Buffer.from([1,2,3]));
    const report=await sessionSummary('essai',id);
    assert.equal(report.status,'interrupted');
    const [listed]=await sessionList('essai');
    assert.equal(listed.durationEstimated,true);
    assert.ok(listed.durationMs>=0 && listed.durationMs<=report.end);
    assert.equal(report.tracks.length,2);
    assert.equal(report.tracks[1].truncated,true);
    assert.ok(report.tracks.every(t=>t.first!==null));
    exportSession(dir);
    for (const speaker of ['10000000000000001','10000000000000002']){
      const wav=readFileSync(dir+'/'+speaker+'.wav');
      assert.ok(wav.readUInt32LE(40)>=1920);
    }
    assert.equal(readFileSync(journal,'utf8'),original+'{"ms":');
  `,directory()]);
});

test('la relecture isole les corrections et la chronique reçoit le texte corrigé', () => {
  run(['--input-type=module','-e', `
    import {mkdirSync,writeFileSync,readFileSync} from 'node:fs';
    import assert from 'node:assert/strict';
    import {review,saveCorrection,audioExcerpt} from './dist/voice/review.js';
    import {chronicle} from './dist/voice/chronicle.js';
    import {dashboard} from './dist/voice/dashboard.js';
    process.chdir(process.argv[1]);
    const id='00000000-0000-4000-8000-000000000003', dir='data/essai/'+id;
    const speakerId='10000000000000001', other='10000000000000002';
    const profile='local/campaigns/essai';
    mkdirSync(dir,{recursive:true});
    mkdirSync(profile,{recursive:true});
    const input={campaign:'essai',sessionId:id,speakers:[speakerId,other],segments:[
      {speakerId,startMs:500,endMs:600,text:'Haut Rore a fermé la porte.'},
      {speakerId:other,startMs:500,endMs:600,text:'La porte est fermée.'},
      {speakerId:other,startMs:650,endMs:700,text:"Sous-titres réalisés par la communauté d'Amara.org."}]};
    const original=JSON.stringify(input);
    writeFileSync(dir+'/transcript.json',original);
    writeFileSync(dir+'/events.jsonl',JSON.stringify({type:'locuteur',id:speakerId,nom:'Joueur A'}));
    writeFileSync(profile+'/voix.md','Un barde');
    const config=profile+'/voice.json';
    writeFileSync(config,JSON.stringify({campaign:'essai',applicationId:'fictif',tokenEnv:'TEST',chronicle:{model:'fictif',voiceFile:'voix.md'}}));
    for(const [person, sample] of [[speakerId,1],[other,2]]){
      const wav=Buffer.alloc(96044,sample);
      wav.write('RIFF');wav.writeUInt32LE(96036,4);wav.write('WAVEfmt ',8);
      wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);
      wav.writeUInt32LE(48000,24);wav.writeUInt32LE(96000,28);
      wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(96000,40);
      wav[44+150*96]=sample+10;
      writeFileSync(dir+'/'+person+'.wav',wav);
    }
    const clip=await audioExcerpt('essai',id,0);
    assert.equal(clip.length,44+800*96);
    assert.equal(clip[44],11);
    assert.equal((await audioExcerpt('essai',id,1))[44],12);
    assert.equal((await audioExcerpt('essai',id,0,true)).length,96044);
    const [first]=review('essai',id);
    assert.equal(first.speaker,'Joueur A');
    const change={index:0,key:first.key,previous:first.text,text:'Aurore a fermé la porte.'};
    const {origin,server}=await dashboard(false);
    const query='?campaign=essai&id='+id;
    try {
      assert.match(await (await fetch(origin+'/review'+query)).text(),/Relire la transcription/);
      assert.equal((await (await fetch(origin+'/review-data'+query)).json())[0].speaker,'Joueur A');
      const audio=await fetch(origin+'/review-audio'+query+'&index=0');
      assert.equal((await audio.arrayBuffer()).byteLength,clip.length);
      const save=(source)=>fetch(origin+'/review-save'+query,{method:'POST',headers:{origin:source},body:JSON.stringify(change)});
      assert.equal((await save('http://example.test')).status,404);
      assert.equal((await save(origin)).status,200);
      const lexicon=(word,alias,source=origin,campaign='essai',scope='campaign')=>fetch(origin+'/review-lexicon?campaign='+campaign+'&id='+id,{
        method:'POST',headers:{origin:source,'Content-Type':'application/json'},body:JSON.stringify({word,alias,scope})
      });
      assert.equal((await lexicon('Aurore','Haut Rore','http://example.test')).status,404);
      assert.equal((await lexicon('Aurore','Haut Rore',origin,'autre')).status,409);
      assert.deepEqual(await (await lexicon('Aurore','Haut Rore')).json(),{word:'Aurore',alias:'Haut Rore'});
      assert.deepEqual(await (await lexicon('AURORE','HAUT RORE')).json(),{word:'Aurore',alias:'Haut Rore'});
      assert.equal((await lexicon('Alve','Haut Rore')).status,409);
      assert.equal((await lexicon('Haut Rore','')).status,409);
      const updated=JSON.parse(readFileSync(config,'utf8'));
      assert.equal(updated.transcription,undefined);
      assert.deepEqual(JSON.parse(readFileSync(profile+'/transcription-lexicon.json','utf8')),
        {lexicon:['Aurore'],aliases:{'Haut Rore':'Aurore'}});
      assert.equal((await lexicon('d’accord','daccor',origin,'essai','general')).status,200);
      assert.deepEqual(JSON.parse(readFileSync('local/transcription-lexicon.json','utf8')).lexicon,['d’accord']);
      assert.equal(updated.chronicle.model,'fictif');
      const items=review('essai',id);
      const mark=(indexes,fields)=>fetch(origin+'/review-annotations'+query,{
        method:'POST',headers:{origin},body:JSON.stringify({items:indexes.map(i=>({index:i,key:items[i].key})),...fields})
      });
      assert.equal((await mark([2],{checked:true})).status,200);
      assert.equal(review('essai',id)[2].checked,true);
      assert.equal((await mark([2],{checked:false})).status,200);
      assert.equal(review('essai',id)[2].checked,false);
      const wrongVersion=await fetch(origin+'/review-retranscribe'+query,{method:'POST',headers:{origin},
        body:JSON.stringify({index:0,key:'obsolète',hint:''})});
      assert.equal(wrongVersion.status,409);
      assert.equal(items[2].disposition,'excluded');
      assert.equal((await mark([1,2],{disposition:'included'})).status,200);
      assert.equal(review('essai',id)[2].disposition,'included');
      assert.equal((await mark([1,2],{disposition:'excluded'})).status,200);
      assert.equal((await mark([0],{tag:'rp'})).status,200);
      assert.equal((await mark([2],{disposition:'deleted'})).status,200);
      assert.equal(review('essai',id)[2].disposition,'deleted');
    } finally {server.close();server.closeAllConnections()}

    assert.throws(()=>saveCorrection('essai',id,change),/déjà été modifiée/);
    assert.throws(()=>saveCorrection('autre',id,change));
    assert.equal(readFileSync(dir+'/transcript.json','utf8'),original);
    assert.equal(review('essai',id)[0].original,first.text);
    globalThis.fetch=async (url, options)=>{
      if(url.endsWith('/show'))return Response.json({});
      const payload=JSON.parse(JSON.parse(options.body).messages[1].content);
      if(payload.segments){
        assert.equal(payload.segments[0].texte,change.text);
        assert.equal(payload.segments[0].étiquette,'rp');
        assert.equal(payload.segments.length,1);
        return Response.json({message:{content:JSON.stringify({faits:[{kind:'événement',fact:change.text,sources:[1]}]})}});
      }
      return Response.json({message:{content:payload.faits[0].fact}});
    };
    await chronicle(config,id);
    assert.match(readFileSync(dir+'/chronicle.md','utf8'),/Aurore a fermé la porte/);
    saveCorrection('essai',id,{...change,previous:change.text,text:first.text});
    assert.equal(review('essai',id)[0].text,first.text);
    input.segments[0].text='Nouvelle transcription';
    writeFileSync(dir+'/transcript.json',JSON.stringify(input));
    assert.throws(()=>saveCorrection('essai',id,change),/transcription a changé/);
  `,directory()]);
});

test('la régie actualise le fichier de dialogue corrigé après édition, attribution et exclusions', () => {
  run(['--input-type=module','-e', `
    import assert from 'node:assert/strict';
    import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
    import {dashboard} from './dist/voice/dashboard.js';
    process.chdir(process.argv[1]);
    const campaign='generique', id='00000000-0000-4000-8000-000000000022';
    const dir='data/'+campaign+'/'+id, a='10000000000000001', b='10000000000000002', c='10000000000000003';
    mkdirSync(dir,{recursive:true});
    mkdirSync('local/campaigns/generique',{recursive:true});
    writeFileSync('local/campaigns/generique/participants.json',JSON.stringify({[a]:{role:'joueur',characters:['Ronce']}}));
    const part=(speakerId,startMs,endMs,text)=>({speakerId,startMs,endMs,text});
    const transcript={campaign,sessionId:id,speakers:[a,b,c],segments:[
      part(a,0,500,'On ouvre'),part(a,700,1100,'la porte.'),
      part(b,1200,1600,'Un commentaire.'),part(b,1900,2300,'Un autre commentaire.'),
      part(c,2400,2800,'Lecture externe.'),part(a,3000,3500,'Nous rentrons.'),
    ]};
    writeFileSync(dir+'/transcript.json',JSON.stringify(transcript));
    writeFileSync(dir+'/transcript.txt','Version brute gardée');
    writeFileSync(dir+'/events.jsonl',JSON.stringify({type:'locuteur',id:b,nom:'AliasDiscord'}));
    writeFileSync(dir+'/chronicle-input.json',JSON.stringify({excludeSpeakers:[c]}));
    const filename=dir+'/transcript-corrige.txt';
    const {origin,server}=await dashboard(false);
    const query='?'+new URLSearchParams({campaign,id});
    const get=route=>fetch(origin+route+query);
    const post=(route,body)=>fetch(origin+route+query,{method:'POST',headers:{origin},body:JSON.stringify(body)});
    try {
      const {segments}=transcript;
      const items=await(await get('/review-data')).json();
      const edit=await post('/review-save',{index:0,key:items[0].key,previous:segments[0].text,text:'Nous ouvrons'});
      assert.equal(edit.status,200);
      let text=readFileSync(filename,'utf8');
      assert.ok(text.includes('Ronce : Nous ouvrons la porte.'));
      assert.ok(text.includes('Voix 2 : Un commentaire.'));
      assert.ok(!text.includes('AliasDiscord')&&!text.includes(b)&&!text.includes('Lecture externe.')&&!text.includes('00:00'));
      const character=await post('/review-character',{index:2,key:items[2].key,previous:'',character:'Gardienne'});
      assert.equal(character.status,200);
      assert.match(readFileSync(filename,'utf8'),/Gardienne : Un commentaire/);
      for (const [index,disposition] of [[2,'excluded'],[3,'deleted']]) {
        const marked=await post('/review-annotations',{items:[{index,key:items[index].key}],disposition});
        assert.equal(marked.status,200);
        assert.ok(!readFileSync(filename,'utf8').includes(segments[index].text));
      }
      const exported=await get('/transcript-corrige');
      assert.equal(exported.status,200);
      assert.equal(exported.headers.get('x-transcript-included'),'3');
      assert.equal(exported.headers.get('x-transcript-excluded'),'3');
      assert.equal(await exported.text(),readFileSync(filename,'utf8'));
      assert.equal(readFileSync(dir+'/transcript.txt','utf8'),'Version brute gardée');
      assert.deepEqual(JSON.parse(readFileSync(dir+'/transcript.json','utf8')),transcript);
      const restored=await post('/review-annotations',{items:[{index:3,key:items[3].key}],disposition:'included'});
      assert.equal(restored.status,200);
      assert.match(readFileSync(filename,'utf8'),/Voix 2 : Un autre commentaire/);
    } finally {server.close();server.closeAllConnections()}
  `,directory()]);
});

test('dialogue lisible : regroupe les fragments contigus et conserve les changements de voix', () => {
  run(['--input-type=module','-e', `
    import assert from 'node:assert/strict';
    import {dialogueBlocks,dialogueGroups} from './dist/voice/dialogue.js';
    const part=(speakerId,startMs,endMs,text)=>({speakerId,startMs,endMs,text});
    const input=[part('a',0,1000,'Au bord'),part('a',3100,3500,'du lac.'),
      part('a',4700,5000,'Un appel'),part('b',4900,5100,'Pardon'),
      part('a',5210,5500,'répondit.'),part('a',7100,7300,'Plus loin')];
    assert.deepEqual(dialogueBlocks(input),[part('a',0,5000,'Au bord du lac. Un appel'),...input.slice(3)]);
    const groups=dialogueGroups(input);
    assert.deepEqual(groups[0].parts,input.slice(0,3));
    assert.equal(groups[0].parts[0],input[0]);
    assert.equal(input[0].text,'Au bord');
    const long='Un long discours '.repeat(60).trim();
    assert.deepEqual(dialogueBlocks([part('a',0,62000,long),part('a',64000,68000,'se poursuit.')]),
      [part('a',0,68000,long+' se poursuit.')]);
    assert.equal(dialogueBlocks([part('a',0,60000,'La phrase est terminée.'),part('a',60500,61000,'Autre phrase.')]).length,2);
    assert.equal(dialogueBlocks([part('a',0,4000,long+'.'),part('a',4500,5000,'Autre phrase.')]).length,2);
    assert.equal(dialogueBlocks([part('a',0,1000,'Au bord'),{...part('b',1400,1500,'Pardon'),hidden:true},
      part('a',1700,2000,'du lac.')]).length,2);
  `]);
});

test('les attributions de personnages restent propres à la campagne et à la réplique', () => {
  run(['--input-type=module','-e', `
    import {mkdirSync,writeFileSync,readFileSync} from 'node:fs';
    import assert from 'node:assert/strict';
    import {review,saveCharacter,transcriptRevision,transcriptSource} from './dist/voice/review.js';
    import {writeDialogue} from './dist/voice/dialogue.js';
    import {transcript} from './dist/voice/summary.js';
    import {dashboard} from './dist/voice/dashboard.js';
    process.chdir(process.argv[1]);
    const id='00000000-0000-4000-8000-000000000003';
    const player='10000000000000001', mj='10000000000000002', multi='10000000000000003';
    const profile='local/campaigns/essai';
    const segments=[
      {speakerId:player,startMs:500,endMs:600,text:'Bonjour.'},
      {speakerId:mj,startMs:800,endMs:1000,text:'Je vous attends'},
      {speakerId:mj,startMs:1100,endMs:1200,text:'Bienvenue.'},
      {speakerId:multi,startMs:1300,endMs:1400,text:'Nous venons de loin.'}
    ];
    for (const campaign of ['essai','autre']) {
      const dir='data/'+campaign+'/'+id;
      mkdirSync(dir,{recursive:true});
      writeFileSync(dir+'/transcript.json',JSON.stringify({campaign,sessionId:id,segments}));
      writeFileSync(dir+'/events.jsonl',JSON.stringify({type:'locuteur',id:player,nom:'Joueur A'}));
    }
    mkdirSync(profile,{recursive:true});
    writeFileSync(profile+'/voice.json',JSON.stringify({campaign:'essai',applicationId:'fictif',tokenEnv:'TEST'}));
    writeFileSync(profile+'/participants.json',JSON.stringify({
      [player]:{role:'joueur',characters:['Aurore']},[mj]:{role:'mj'},
      [multi]:{role:'joueur',characters:['Alve','Céleste'],defaultCharacter:'Alve'}
    }));
    const dir='data/essai/'+id;
    const source=transcriptSource('essai',id);
    const revision=transcriptRevision('essai',source.directory,source.segments).revision;
    writeDialogue(dir);
    assert.match(readFileSync(dir+'/transcript.txt','utf8'),/Aurore : Bonjour/);
    assert.equal(review('autre',id)[0].speaker,'Joueur A');
    const {origin,server}=await dashboard(false);
    const query='?campaign=essai&id='+id;
    try {
      const items=await (await fetch(origin+'/review-data'+query)).json();
      assert.deepEqual(items.map(item=>item.speaker),['Aurore','MJ','MJ','Alve']);
      assert.deepEqual(items[3].charactersForPlayer,['Alve','Céleste']);
      const {index,key,character:previous}=items[1];
      const change={index,key,previous,character:'Gardienne'};
      const save=(body,source=origin)=>fetch(origin+'/review-character'+query,{
        method:'POST',headers:{origin:source,'Content-Type':'application/json'},body:JSON.stringify(body)
      });
      assert.equal((await save(change,'http://example.test')).status,404);
      assert.deepEqual(await (await save(change)).json(),{character:'Gardienne'});
      const attributed=transcriptRevision('essai',source.directory,source.segments);
      assert.deepEqual(attributed.roles.slice(0,3),[
        {role:'joueur',character:'Aurore'},{role:'mj',character:'Gardienne'},{role:'mj',character:''}
      ]);
      assert.notEqual(attributed.revision,revision);
      assert.equal((await save({index:3,key:items[3].key,previous:'',character:'Céleste'})).status,200);
      assert.equal(review('essai',id)[1].speaker,'Gardienne');
      assert.equal(review('essai',id)[1].speakerId,mj);
      const dialogue=await transcript('essai',id);
      assert.match(dialogue,/Gardienne : Je vous attends/);
      assert.match(dialogue,/MJ : Bienvenue/);
      assert.match(dialogue,/Céleste : Nous venons de loin/);
      assert.equal(dialogue.trim().split(String.fromCharCode(10)).length,4);
      assert.equal((await save({index:3,key:items[3].key,previous:'Céleste',character:''})).status,200);
      assert.equal(review('essai',id)[3].speaker,'Alve');
      assert.throws(()=>saveCharacter('essai',id,change),/déjà été modifiée/);
      assert.equal((await save({...change,previous:'Gardienne',character:''})).status,200);
      assert.equal(review('essai',id)[1].speaker,'MJ');
    } finally {server.close();server.closeAllConnections()}
  `,directory()]);
});

test('la régie distingue les modèles Ollama chargés des instances indisponibles', () => {
  run(['--input-type=module','-e', `
    import assert from 'node:assert/strict';
    import {createServer} from 'node:http';
    import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
    import {dashboard} from './dist/voice/dashboard.js';
    import {parseNvidiaStatus} from './dist/voice/runtime-status.js';
    process.chdir(process.argv[1]);
    assert.deepEqual(parseNvidiaStatus('Carte NVIDIA, 68, 4200, 8151, 65'),[
      {name:'Carte NVIDIA',load:68,usedMiB:4200,totalMiB:8151,temperature:65},
    ]);
    assert.equal(parseNvidiaStatus('Carte NVIDIA, N/A, 0, 8151, N/A')[0].load,null);
    const ollama=createServer((req,res)=>{
      assert.equal(req.url,'/api/ps');
      res.end(JSON.stringify({models:[{name:'qwen-local',size_vram:1024},{name:'distant',remote_host:'cloud'}]}));
    });
    const unavailable=createServer((req,res)=>res.writeHead(503).end());
    for (const service of [ollama,unavailable]) await new Promise(resolve=>service.listen(0,'127.0.0.1',resolve));
    for (const [campaign,service] of [['generique',ollama],['aurore',unavailable]]) {
      mkdirSync('local/campaigns/'+campaign,{recursive:true});
      writeFileSync('local/campaigns/'+campaign+'/voice.json',JSON.stringify({campaign,applicationId:'123',tokenEnv:'TEST',
       chronicle:{model:'qwen-local',port:service.address().port},transcription:{language:'fr',device:'cpu'}}));
    }
    for (const model of ['faster-whisper-small','faster-whisper-medium','incomplet']) {
      mkdirSync('models/'+model,{recursive:true});
      writeFileSync('models/'+model+'/tokenizer.json','{}');
      if(model!=='incomplet')writeFileSync('models/'+model+'/model.bin','fixture');
    }
    const {origin,server}=await dashboard(false);
    try {
      const state=await(await fetch(origin+'/runtime-status')).json();
      assert.deepEqual(state.ollama.find(service=>service.port===ollama.address().port).models,[{name:'qwen-local',vramBytes:1024}]);
      assert.equal(state.ollama.find(service=>service.port===unavailable.address().port).available,false);
      assert.equal((await fetch(origin+'/action?command=select&campaign=aurore',{method:'POST',headers:{origin}})).status,200);
      const configured=await(await fetch(origin+'/state')).json();
      assert.deepEqual(configured.models.whisper,{model:'faster-whisper-medium',device:'cpu',
        installed:['faster-whisper-medium','faster-whisper-small']});
      assert.equal(configured.models.ollama.port,unavailable.address().port);
      const choose=(campaign,model,from=origin)=>fetch(origin+'/action?'+new URLSearchParams({
        command:'select-whisper',campaign,model
      }),{method:'POST',headers:{origin:from}});
      assert.equal((await choose('generique','faster-whisper-small')).status,409);
      assert.equal((await choose('aurore','incomplet')).status,409);
      assert.equal((await choose('aurore','faster-whisper-small','http://outside.test')).status,404);
      assert.equal((await choose('aurore','faster-whisper-small')).status,200);
      assert.equal((await(await fetch(origin+'/state')).json()).models.whisper.model,'faster-whisper-small');
      assert.deepEqual(JSON.parse(readFileSync('local/campaigns/aurore/voice.json','utf8')).transcription,
        {language:'fr',device:'cpu',model:'faster-whisper-small'});
      assert.equal((await fetch(origin+'/action?command=select&campaign=generique',{method:'POST',headers:{origin}})).status,200);
      assert.equal((await(await fetch(origin+'/state')).json()).models.whisper.model,'faster-whisper-medium');
    } finally {for(const service of [server,ollama,unavailable]){service.close();service.closeAllConnections()}}
  `,directory()]);
});

test('une installation neuve ouvre la régie avec Nilo sans identifiants Discord', () => {
  run(['--input-type=module','-e', `
    import assert from 'node:assert/strict';
    import {dashboard} from './dist/voice/dashboard.js';
    process.chdir(process.argv[1]);
    delete process.env.RPG_DISCORD_TOKEN_GENERIC;
    const {origin,server}=await dashboard(false);
    try {
      const state=await(await fetch(origin+'/state')).json();
      assert.equal(state.campaign,'generique');
      assert.deepEqual(state.campaigns,[{id:'generique',title:'Session générique',bot:'Nilo',botChoice:'nilo',
        botChoices:[{id:'nilo',label:'Nilo'}],needsSetup:true}]);
      const channels=await fetch(origin+'/channels?campaign=generique');
      assert.match((await channels.json()).error,/Configurer le bot/);
      for (const route of ['/','/review','/reports','/transcript-view','/memory']) {
        assert.ok((await (await fetch(origin+route)).text()).includes('href="/studio.css"'));
      }
      const style=await fetch(origin+'/studio.css');
      assert.ok(style.headers.get('content-type').startsWith('text/css'));
      assert.ok((await style.text()).includes('color-scheme: dark'));
    } finally {server.close();server.closeAllConnections()}
  `,directory()]);
});

test('la mémoire de campagne recherche uniquement les comptes-rendus factuels validés et actuels', () => {
  run(['--input-type=module','-e', `
    import assert from 'node:assert/strict';
    import {mkdirSync,writeFileSync} from 'node:fs';
    import {resolve} from 'node:path';
    import {dashboard} from './dist/voice/dashboard.js';
    import {readReports,saveReport} from './dist/voice/reports.js';
    import {transcriptRevision} from './dist/voice/review.js';
    process.chdir(process.argv[1]);
    for (const campaign of ['aurore','nuit']) {
      const profile='local/campaigns/'+campaign;
      mkdirSync(profile+'/mj',{recursive:true});
      writeFileSync(profile+'/voice.json',JSON.stringify({campaign,applicationId:'123',tokenEnv:'TEST'}));
      writeFileSync(profile+'/mj/secrets-mj.md','Érable secret');
    }
    const makeSession=(campaign,suffix,text,kind)=>{
      const id='00000000-0000-4000-8000-00000000000'+suffix;
      const path=resolve('data',campaign,id);
      mkdirSync(path,{recursive:true});
      writeFileSync(path+'/events.jsonl',JSON.stringify({type:'pause',reason:'fin demandée',ms:1000}));
      const segments=[{speakerId:'10000000000000001',startMs:0,endMs:1000,text:'Brouillon de parole'}];
      const transcript={campaign,sessionId:id,segments};
      writeFileSync(path+'/transcript.json',JSON.stringify(transcript));
      writeFileSync(path+'/chronicle.json',JSON.stringify({transcriptRevision:transcriptRevision(campaign,path,segments).revision,
        chronique:'Chronique confidentielle',faits:[{kind:'événement',fact:'Érable brouillon',sources:[1]}],segments:[{id:1,startMs:0}]}));
      const {report}=readReports(campaign,id);
      if(kind)saveReport(campaign,id,{draftId:report.draftId,version:report.version,kind,text,approve:true});
      return {id,path,transcript};
    };
    const approved=makeSession('aurore',1,'Érable près du pont.','facts');
    makeSession('aurore',2,'Érable fantastique','story');
    makeSession('aurore',3,'Érable brouillon','');
    const outdated=makeSession('aurore',4,'Érable ancien','facts');
    outdated.transcript.segments[0].text='Une nouvelle version';
    writeFileSync(outdated.path+'/transcript.json',JSON.stringify(outdated.transcript));
    makeSession('nuit',5,'Érable dans une autre campagne.','facts');
    const {origin,server}=await dashboard(false);
    const memory=(campaign,q='')=>fetch(origin+'/memory-data?'+new URLSearchParams({campaign,q}));
    try {
      const response=await memory('aurore','ERABLE pont');
      assert.equal(response.status,200);
      const {results}=await response.json();
      assert.deepEqual(results.map(result=>[result.id,result.excerpts]),[[approved.id,['Érable près du pont.']]]);
      assert.ok(results[0].approvedAt&&results[0].date);
      const broad=await (await memory('aurore','érable')).json();
      assert.deepEqual(broad.results.map(result=>result.id),[approved.id]);
      assert.equal((await (await memory('aurore','secret')).json()).results.length,0);
      const other=await (await memory('nuit','érable')).json();
      assert.deepEqual(other.results[0].excerpts,['Érable dans une autre campagne.']);
      assert.equal((await memory('../nuit')).status,409);
      assert.equal((await memory('aurore','x'.repeat(121))).status,409);
    } finally {server.close();server.closeAllConnections()}
  `,directory()]);
});

test('la régie crée des campagnes, fixe Nilo sur le profil générique et protège les secrets', () => {
  run(['--input-type=module','-e', `
    import assert from 'node:assert/strict';
    import {readFileSync} from 'node:fs';
    import {dashboard} from './dist/voice/dashboard.js';
    import {discordToken,readVoiceConfig,genericProfilePath} from './dist/voice/config.js';
    import {setupVoiceChannels} from './dist/voice/setup.js';
    import {campaignParticipants,saveParticipant} from './dist/voice/participants.js';
    process.chdir(process.argv[1]);
    const {origin,server}=await dashboard(false);
    const common={guildId:'10000000000000001',channelId:'10000000000000002',operatorId:'10000000000000003'};
    const setup=(body,source=origin)=>fetch(origin+'/campaign-setup',{
      method:'POST',headers:{origin:source},body:JSON.stringify({...common,...body})
    });
    const select=bot=>fetch(origin+'/action?command=select-bot&campaign=aurore&bot='+bot,{method:'POST',headers:{origin}});
    try {
      delete process.env.RPG_DISCORD_TOKEN_GENERIC;
      const setupPage=await fetch(origin+'/campaign-setup?mode=nilo');
      assert.equal(setupPage.status,200);
      assert.ok((await setupPage.text()).includes('id="campaignSetup"'));
      assert.ok(!(await (await fetch(origin+'/')).text()).includes('id="campaignSetup"'));
      assert.equal((await setup({campaign:'generique',token:'fictif'},'http://exemple.test')).status,404);
      assert.equal((await setup({campaign:'../autre',token:'fictif'})).status,409);
      const niloCampaign={campaign:'crepuscule',displayName:'Crépuscule',discordBot:'nilo'};
      const missingNilo=await setup(niloCampaign);
      assert.equal(missingNilo.status,409);
      const missing=await missingNilo.json();
      assert.match(missing.error,/Configurer Nilo/);
      assert.equal(missing.field,'discordBot');
      assert.equal((await setup({campaign:'generique',discordBot:'campaign',token:'fictif'})).status,200);
      const setupContext=await (await fetch(origin+'/campaign-setup-data')).text();
      assert.doesNotMatch(setupContext,/fictif/);
      assert.equal(JSON.parse(setupContext).nilo.ready,true);
      assert.equal(JSON.parse(setupContext).nilo.channelId,common.channelId);
      const data={campaign:'aurore',displayName:'Aurore',discordBot:'campaign',applicationId:'10000000000000004',botName:'Barde',token:'fictif-dedie'};
      assert.equal((await setup(data)).status,200);
      assert.equal((await setup(data)).status,409);
      const path='local/campaigns/aurore/campaign.json';
      assert.equal(discordToken(readVoiceConfig(path).tokenEnv),'fictif-dedie');
      assert.doesNotMatch(readFileSync(path,'utf8'),/fictif-dedie/);
      assert.equal((await select('nilo')).status,200);
      const state=await(await fetch(origin+'/state')).text();
      assert.doesNotMatch(state,/fictif/);
      assert.equal(JSON.parse(state).campaignSetupRevision,2);
      const campaign=JSON.parse(state).campaigns.find(c=>c.id==='aurore');
      assert.equal(campaign.botChoice,'nilo');
      assert.deepEqual(campaign.botChoices,[{id:'nilo',label:'Nilo'},{id:'campaign',label:'Barde'}]);
      assert.equal(readVoiceConfig(path,'nilo').applicationId,readVoiceConfig(genericProfilePath).applicationId);
      const localNiloId='10000000000000005';
      assert.equal((await setup({campaign:'generique',niloApplicationId:localNiloId})).status,409);
      assert.equal((await setup({campaign:'generique',niloApplicationId:localNiloId,token:'fictif-nilo-local'})).status,200);
      assert.equal(readVoiceConfig(path,'nilo').applicationId,localNiloId);
      assert.equal(readVoiceConfig(path).applicationId,data.applicationId);
      assert.equal(discordToken('RPG_DISCORD_TOKEN_GENERIC'),'fictif-nilo-local');
      const calls=[];
      const rest={
        setToken(token){assert.equal(token,'fictif-dedie')},
        async get(path){
          calls.push(path);
          if(path==='/applications/@me')return {id:data.applicationId};
          return [{id:'2',type:2,name:'Salle B',position:2},{id:'3',type:0,name:'Texte',position:0},
            {id:'1',type:2,name:'Salle A',position:1}];
        },
      };
      assert.deepEqual(await setupVoiceChannels({...common,...data},'local/campaigns/generique/campaign.json',rest),
        [{id:'1',name:'Salle A'},{id:'2',name:'Salle B'}]);
      assert.deepEqual(calls,['/applications/@me','/guilds/'+common.guildId+'/channels']);
      const mismatch=setupVoiceChannels({...common,...data,applicationId:'10000000000000009'},
        'local/campaigns/generique/campaign.json',rest);
      await assert.rejects(mismatch, error=>error.field==='applicationId');
      assert.equal(calls.length,3);
      assert.equal((await setup(niloCampaign)).status,200);
      assert.equal(readVoiceConfig('local/campaigns/crepuscule/campaign.json').selectedBot,'nilo');
      assert.equal(discordToken('RPG_DISCORD_TOKEN_GENERIC'),'fictif-nilo-local');
      assert.equal((await select('inconnu')).status,409);
      saveParticipant('aurore',common.operatorId,{role:'joueur',characters:['Ronce','Aube'],defaultCharacter:'Aube'});
      assert.equal(campaignParticipants('aurore').get(common.operatorId).defaultCharacter,'Aube');
      assert.equal(campaignParticipants('generique').size,0);
    } finally {server.close();server.closeAllConnections()}
  `,directory()]);
});

test('la régie liste les bots nommés du profil et sélectionne uniquement ceux de la campagne', () => {
  run(['--input-type=module','-e', `
    import assert from 'node:assert/strict';
    import {mkdirSync,writeFileSync} from 'node:fs';
    import {dashboard} from './dist/voice/dashboard.js';
    import {readVoiceConfig} from './dist/voice/config.js';
    process.chdir(process.argv[1]);
    const root='local/campaigns';
    const bots={
      ni:{profile:'nilo',name:'Nilo'},
      ronce:{name:'Ronce',applicationId:'10000000000000001',tokenEnv:'RPG_DISCORD_TOKEN_RONCE'},
      vigie:{name:'Vigie',applicationId:'10000000000000002',tokenEnv:'RPG_DISCORD_TOKEN_VIGIE'}
    };
    for (const [campaign,config] of Object.entries({
      bois:{bots,defaultBot:'ni',guildId:'10000000000000004',dice:{system:'knight',bot:'ronce'}}, mer:{bots:{ni:bots.ni}},
    })) {
      mkdirSync(root+'/'+campaign,{recursive:true});
      writeFileSync(root+'/'+campaign+'/voice.json',JSON.stringify({campaign,channelId:'10000000000000003',...config}));
    }
    const {origin,server}=await dashboard(false);
    const action=(command,campaign,bot='')=>fetch(origin+'/action?'+new URLSearchParams({command,campaign,bot}),
      {method:'POST',headers:{origin}});
    try {
      assert.equal((await action('select','bois')).status,200);
      let state=await (await fetch(origin+'/state')).json();
      const bois=state.campaigns.find(c=>c.id==='bois');
      assert.equal(bois.bot,'Nilo');
      assert.deepEqual(state.dice,{system:'knight',botName:'Ronce',channelId:null});
      const publish=origin+'/dice/panel?campaign=bois&channel=10000000000000005';
      assert.equal((await fetch(publish,{method:'POST',headers:{origin:'https://example.test'}})).status,404);
      assert.equal((await fetch(origin+'/dice/channels?campaign=mer')).status,409);
      assert.deepEqual(bois.botChoices,[{id:'ni',label:'Nilo'},{id:'ronce',label:'Ronce'},{id:'vigie',label:'Vigie'}]);
      assert.equal((await action('select-bot','bois','vigie')).status,200);
      state=await (await fetch(origin+'/state')).json();
      assert.equal(state.campaigns.find(c=>c.id==='bois').bot,'Vigie');
      assert.equal(readVoiceConfig(root+'/bois/voice.json','vigie').tokenEnv,'RPG_DISCORD_TOKEN_VIGIE');
      assert.equal(readVoiceConfig(root+'/bois/voice.json','vigie').channelId,'10000000000000003');
      assert.equal((await action('select','mer')).status,200);
      assert.equal((await action('select-bot','mer','vigie')).status,409);
      assert.equal((await fetch(publish,{method:'POST',headers:{origin}})).status,409);
      assert.equal((await (await fetch(origin+'/state')).json()).dice,null);
      assert.deepEqual((await (await fetch(origin+'/state')).json()).campaigns.find(c=>c.id==='mer').botChoices,
        [{id:'ni',label:'Nilo'}]);
    } finally {server.close();server.closeAllConnections()}
  `,directory()]);
});

test('la migration regroupe salons et participants en conservant les anciens accès', () => {
  run(['--input-type=module','-e', `
    import assert from 'node:assert/strict';
    import {mkdirSync,writeFileSync,readFileSync,existsSync} from 'node:fs';
    import {migrateCampaigns} from './dist/campaign/migrate.js';
    import {readVoiceConfig} from './dist/voice/config.js';
    import {campaignParticipants,saveParticipant} from './dist/voice/participants.js';
    import {readDiceConfig} from './dist/dice/discord.js';
    process.chdir(process.argv[1]);
    const root='local/campaigns/aube';
    const [voice,other,text,user,bot]=Array.from({length:5},(_,i)=>'1000000000000000'+(i+1));
    const legacy={campaign:'aube',guildId:voice,operatorId:user,applicationId:bot,tokenEnv:'RPG_DISCORD_TOKEN_FIXTURE',
      channelId:voice,channelIds:[voice,other],dice:{system:'knight',channelId:text,installEmojis:true},
      transcription:{language:'fr'},chronicle:{model:'fixture'}};
    const members={[user]:{role:'joueur',characters:['Ronce','Aube'],defaultCharacter:'Aube'}};
    mkdirSync(root,{recursive:true});
    writeFileSync(root+'/voice.json',JSON.stringify(legacy));
    writeFileSync(root+'/participants.json',JSON.stringify(members));
    const applied=migrateCampaigns();
    assert.deepEqual(applied.migrated,['aube']);
    assert.equal(existsSync(root+'/voice.json'),false);
    assert.equal(existsSync(root+'/participants.json'),false);
    const canonical=JSON.parse(readFileSync(root+'/campaign.json','utf8'));
    assert.deepEqual(canonical.channels,{voice:[voice,other],text:{dice:text}});
    assert.deepEqual(canonical.dice,{system:'knight',installEmojis:true});
    assert.deepEqual(canonical.participants,members);
    assert.deepEqual(canonical.transcription,legacy.transcription);
    assert.equal(readVoiceConfig(root+'/voice.json').channelId,voice);
    assert.equal(readDiceConfig(root+'/campaign.json').channelId,text);
    assert.equal(campaignParticipants('aube').get(user).defaultCharacter,'Aube');
    assert.deepEqual(JSON.parse(readFileSync(applied.archive+'/aube/voice.json','utf8')),legacy);
    saveParticipant('aube',user,null);
    const edited=JSON.parse(readFileSync(root+'/campaign.json','utf8'));
    assert.deepEqual(edited,{...canonical,participants:{}});
    assert.deepEqual(migrateCampaigns().migrated,[]);
  `,directory()]);
});

test('Nilo lit son identifiant et sa référence de jeton dans le profil public', () => {
  run(['--input-type=module','-e', `
    import assert from 'node:assert/strict';
    import { writeFileSync } from 'node:fs';
    import { join } from 'node:path';
    import { genericProfilePath, readVoiceConfig } from './dist/voice/config.js';
    const local=join(process.argv[1],'voice.json');
    writeFileSync(local,JSON.stringify({campaign:'generique',applicationId:'obsolète',tokenEnv:'autre',channelId:'10000000000000001'}));
    const {applicationId,tokenEnv,channelId}=readVoiceConfig(local);
    const shared=readVoiceConfig(genericProfilePath);
    assert.equal(applicationId,shared.applicationId);
    assert.ok(tokenEnv==='RPG_DISCORD_TOKEN_GENERIC','Référence de jeton inattendue');
    assert.equal(channelId,'10000000000000001');
  `,directory()]);
});

test('la régie génère depuis un transcript brut puis valide les documents séparément', () => {
  run(['--input-type=module','-e', `
    import {mkdirSync,writeFileSync,readFileSync} from 'node:fs';
    import assert from 'node:assert/strict';
    import {dashboard} from './dist/voice/dashboard.js';
    import {review,saveCorrection} from './dist/voice/review.js';
    process.chdir(process.argv[1]);
    const id='00000000-0000-4000-8000-000000000004', dir='data/generique/'+id;
    const speakerId='10000000000000001';
    mkdirSync(dir,{recursive:true});
    writeFileSync(dir+'/transcript.json',JSON.stringify({campaign:'generique',sessionId:id,speakers:[speakerId],
      segments:[{speakerId,startMs:1000,endMs:2000,text:'Aurore ferme la porte.'},
        {speakerId,startMs:2300,endMs:3400,text:'Malo pose la lanterne.'}]}));
    writeFileSync(dir+'/events.jsonl',JSON.stringify({type:'locuteur',id:speakerId,nom:'Joueur A'}));
    const {origin,server}=await dashboard(false);
    const originalFetch=globalThis.fetch;
    const query='?campaign=generique&id='+id;
    const data=async()=>await (await originalFetch(origin+'/reports-data'+query)).json();
    const post=(route,input,source=origin)=>originalFetch(origin+route+query,{method:'POST',
      headers:{origin:source,'Content-Type':'application/json'},body:JSON.stringify(input)});
    const sent=[];
    let truncated=0;
    globalThis.fetch=async (url,options)=>{
      if(url.endsWith('/show'))return Response.json({});
      const messages=JSON.parse(options.body).messages;
      const payload=JSON.parse(messages[1].content);
      if(payload.segments){
        if(payload.segments.length>1){
          truncated++;
          return Response.json({done_reason:'length',message:{content:'{'}});
        }
        const [{id,texte}]=payload.segments;
        sent.push(texte);
        return Response.json({message:{content:JSON.stringify({faits:[{kind:'événement',fact:texte,sources:[id]}]})}});
      }
      assert.match(messages[0].content,/Nilo/);
      return Response.json({message:{content:payload.faits[0].fact}});
    };
    try {
      assert.match(await (await originalFetch(origin+'/reports'+query)).text(),/Compte-rendu factuel/);
      assert.equal((await data()).report,null);
      assert.equal((await post('/reports-generate',{},'http://example.test')).status,404);
      assert.equal((await post('/reports-generate',{})).status,200);
      const initial=(await data()).report;
      assert.equal(initial.corrections,0);assert.equal(initial.stale,false);
      assert.deepEqual(sent,['Aurore ferme la porte.','Malo pose la lanterne.']);
      assert.equal(truncated,1);
      const validation={draftId:initial.draftId,version:initial.version,kind:'facts',text:'Fait relu',approve:true};
      const updated=(await (await post('/reports-save',validation)).json()).report;
      assert.ok(updated.docs.facts.approvedAt);
      assert.equal(updated.docs.story.approvedAt,undefined);
      assert.equal((await post('/reports-save',validation)).status,409);
      const [first]=review('generique',id);
      saveCorrection('generique',id,{index:0,key:first.key,previous:first.text,text:'Alve ferme la porte.'});
      assert.equal((await data()).report.stale,true);
      assert.equal((await post('/reports-save',{...validation,version:updated.version,kind:'story'})).status,409);
      assert.equal((await post('/reports-generate',{})).status,200);
      const regenerated=(await data()).report;
      assert.equal(regenerated.corrections,1);assert.equal(regenerated.stale,false);
      assert.deepEqual(sent.slice(-2),['Alve ferme la porte.','Malo pose la lanterne.']);
      assert.equal(truncated,2);
      assert.equal(regenerated.docs.facts.approvedAt,undefined);
      assert.equal(JSON.parse(readFileSync(dir+'/'+updated.name,'utf8')).facts.text,'Fait relu');
    } finally {server.close();server.closeAllConnections()}
  `,directory()]);
});

test('une génération reprend après deux arrêts de processus, pendant les faits puis la chronique', () => {
  run(['--input-type=module','-e', `
    import {mkdirSync,writeFileSync,readFileSync,existsSync} from 'node:fs';
    import {spawnSync} from 'node:child_process';
    import assert from 'node:assert/strict';
    import {readReports} from './dist/voice/reports.js';
    const base=process.argv[1], campaign='generique';
    const id='00000000-0000-4000-8000-000000000005';
    const dir=base+'/data/'+campaign+'/'+id;
    const speakerId='10000000000000001';
    mkdirSync(dir,{recursive:true});
    const config=base+'/voice.json';
    writeFileSync(config,JSON.stringify({campaign,chronicle:{model:'fictif'}}));
    const input={campaign,sessionId:id,speakers:[speakerId],segments:Array.from({length:25},(_,i)=>({
      speakerId,startMs:i*1000,endMs:i*1000+500,text:'Réplique fictive '+(i+1)
    }))};
    const source=dir+'/transcript.json';
    writeFileSync(source,JSON.stringify(input));
    const childScript=${JSON.stringify(`
      import {chronicle} from './dist/voice/chronicle.js';
      const [base,config,id,mode]=process.argv.slice(1);
      process.chdir(base);
      globalThis.fetch=async (url,options)=>{
        if(url.endsWith('/show'))return Response.json({modified_at:'2026-01-01'});
        const request=JSON.parse(JSON.parse(options.body).messages[1].content);
        if(request.segments){
          const index=request.segments[0].id;
          console.log('faits '+index);
          if(mode==='facts'&&index===25)process.exit(41);
          return Response.json({message:{content:JSON.stringify({faits:request.segments.slice(0,8).map(s=>({
            kind:'événement',fact:'Fait '+s.id,sources:[s.id]
          }))})}});
        }
        const index=request.faits[0].sources[0];
        console.log('chronique '+index);
        if(mode==='story'&&index===25)process.exit(42);
        return Response.json({message:{content:'Passage '+index}});
      };
      await chronicle(config,id);
    `)};
    const attempt=mode=>spawnSync(process.execPath,['--input-type=module','-e',childScript,base,config,id,mode],{encoding:'utf8'});
    const first=attempt('facts');
    assert.equal(first.status,41,first.stderr);
    const repo=process.cwd();
    process.chdir(base);
    assert.deepEqual(readReports(campaign,id).progress,{completedBatches:1,batchCount:2,completedPassages:0,stale:false});
    input.segments[0].text='Texte modifié';
    writeFileSync(source,JSON.stringify(input));
    assert.equal(readReports(campaign,id).progress.stale,true);
    input.segments[0].text='Réplique fictive 1';
    writeFileSync(source,JSON.stringify(input));
    process.chdir(repo);
    const second=attempt('story');
    assert.equal(second.status,42,second.stderr);
    assert.doesNotMatch(second.stdout,/faits 1(?:\\s|$)/);
    assert.match(second.stdout,/chronique 1/);
    const checkpoint=JSON.parse(readFileSync(dir+'/chronicle-progress.json','utf8'));
    assert.equal(checkpoint.completedBatches,2);
    assert.equal(checkpoint.completedPassages,1);
    const third=attempt('done');
    assert.equal(third.status,0,third.stderr);
    assert.doesNotMatch(third.stdout,/faits |chronique 1(?:\\s|$)/);
    assert.match(third.stdout,/chronique 25/);
    process.chdir(base);
    assert.equal(existsSync(dir+'/chronicle-progress.json'),false);
    const draft=JSON.parse(readFileSync(dir+'/chronicle.json','utf8'));
    assert.equal(draft.faits.length,9);
    assert.equal(draft.chronique,'Passage 1\\n\\nPassage 25');
    assert.equal(readReports(campaign,id).progress,undefined);
  `,directory()]);
});

test('Notion exige deux validations et retrouve la page après une création à réponse perdue', () => {
  run(['--input-type=module','-e', `
    import {mkdirSync,writeFileSync} from 'node:fs';
    import assert from 'node:assert/strict';
    import {transcriptRevision} from './dist/voice/review.js';
    import {readReports,saveReport} from './dist/voice/reports.js';
    import {notionDestination,publishNotion,publicationStatus} from './dist/voice/notion.js';
    process.chdir(process.argv[1]);
    const campaign='essai',id='00000000-0000-4000-8000-000000000006',dir='data/'+campaign+'/'+id;
    const sourceId='00000000-0000-4000-8000-000000000007',pageId='00000000-0000-4000-8000-000000000008';
    mkdirSync(dir,{recursive:true});
    const segments=[{speakerId:'10000000000000001',startMs:0,endMs:1000,text:'Texte brut privé'}];
    writeFileSync(dir+'/transcript.json',JSON.stringify({campaign,sessionId:id,segments}));
    writeFileSync(dir+'/chronicle.json',JSON.stringify({transcriptRevision:transcriptRevision(campaign,dir,segments).revision,
      faits:[{kind:'événement',fact:'Première version',sources:[1]}],chronique:'Récit',segments:[{id:1,startMs:0}]}));
    process.env.RPG_NOTION_TOKEN_TEST='fiction';
    const target=notionDestination({label:'Base des joueurs',dataSourceId:sourceId,tokenEnv:'RPG_NOTION_TOKEN_TEST'});
    let creates=0, exists=false, updates=[];
    globalThis.fetch=async (url,options)=>{
      assert.ok(url.startsWith('https://api.notion.com/v1/'));
      const body=JSON.parse(options.body);
      if(url.endsWith('/query')){
        assert.equal(body.filter.rich_text.equals,campaign+':'+id);
        return Response.json({results:exists?[{id:pageId}]:[],has_more:false});
      }
      if(url.endsWith('/v1/pages')){
        creates++;exists=true;
        assert.equal(body.parent.data_source_id,sourceId);
        assert.equal(body.properties['RPG Chronicle ID'].rich_text[0].text.content,campaign+':'+id);
        throw Error('réponse perdue');
      }
      assert.ok(url.endsWith('/pages/'+pageId+'/markdown'));
      assert.equal(body.type,'replace_content');
      assert.doesNotMatch(body.replace_content.new_str,/Texte brut privé/);
      updates.push(body.replace_content.new_str);
      return Response.json({object:'page_markdown'});
    };
    const exportApproved=()=>publishNotion(campaign,id,target,readReports(campaign,id).report.version);
    const approve=(kind,text)=>{
      const {draftId,version}=readReports(campaign,id).report;
      saveReport(campaign,id,{draftId,version,kind,text,approve:true});
    };
    approve('facts','Fait approuvé');
    await assert.rejects(exportApproved(),/Valide les deux/);
    assert.equal(creates,0);
    approve('story','Chronique approuvée');
    await assert.rejects(exportApproved(),/ne répond pas/);
    assert.equal(publicationStatus(campaign,id,target).pending,true);
    exists=false;
    await assert.rejects(exportApproved(),/précédente incertaine/);
    exists=true;
    const posted=await exportApproved();
    assert.ok(posted.url);
    assert.equal(creates,1);
    assert.match(updates[0],/Fait approuvé/);
    assert.match(updates[0],/Chronique approuvée/);
    approve('facts','Fait corrigé');
    await exportApproved();
    assert.equal(creates,1);
    assert.match(updates[1],/Fait corrigé/);
  `,directory()]);
});
