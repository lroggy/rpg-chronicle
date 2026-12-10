const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');
const { tmpdir } = require('node:os');
const { test, mock } = require('node:test');
const { ChannelType, Client, Collection, Events, MessageFlags } = require('discord.js');
const { maxDice, parseRoll, roll } = require('../../dist/dice/engine.js');
const { commands, modal, panelPayload, prefix, rollEmbeds } = require('../../dist/dice/discord-ui.js');
const { listenToDice, publishPanel, readDiceConfig, startDiceBots } = require('../../dist/dice/discord.js');
const { rememberRoll } = require('../../dist/dice/history.js');

const user = '100000000000000001';
const app = '100000000000000002';
const guild = '100000000000000003';
const channel = '100000000000000004';
const otherChannel = '100000000000000005';
const firstId = '100000000000000006';
const secondId = '100000000000000007';
const sessionId = '00000000-0000-0000-0000-000000000001';
const config = { campaignId: 'exemple', applicationId: app, guildId: guild, channelId: channel, emojiIds: new Map() };

function testRoll(dice, fields = {}) {
  const reserve = fields.des ?? dice.length;
  const remaining = dice.slice();
  const result = roll(parseRoll('test', { des: reserve, ...fields }), () => {
    assert.ok(remaining.length, 'Pas de troisième lancer');
    return remaining.shift();
  });
  assert.equal(remaining.length, 0);
  assert.deepEqual(result.dice, dice.slice(0, reserve));
  assert.deepEqual(result.exploitDice, dice.slice(reserve));
  return result;
}

for (const [label, dice, fields, successes, verdict, exploit, critical] of [
  ['sans opposition', [2, 3, 4], { od: 1 }, 3, null, false, false],
  ['égalité', [2, 3, 4], { od: 1, opposition: 3 }, 3, false, false, false],
  ['opposition dépassée', [2, 3, 4], { od: 1, opposition: 2 }, 3, true, false, false],
  ['opposition à zéro', [2, 3], { opposition: 0 }, 1, true, false, false],
  ['critique malgré les OD', [1, 3, 5], { od: 10, opposition: 2 }, 0, false, false, true],
  ['critique sans opposition', [1, 3], { od: 2 }, 0, false, false, true],
  ['exploit et réussite', [2, 4, 1, 6], { des: 2, od: 1, opposition: 3 }, 4, true, true, false],
  ['exploit puis dés impairs', [2, 4, 1, 3], { des: 2, od: 1 }, 3, null, true, false],
  ['exploit non récursif', [2, 4, 4, 6], { des: 2, od: 1 }, 5, null, true, false],
  ['exploit insuffisant', [2, 4, 1, 3], { des: 2, opposition: 5 }, 2, false, true, false],
  ['OD cumulés', [2, 3], { od: 7 }, 8, null, false, false],
]) {
  test(label, () => {
    const result = testRoll(dice, fields);
    assert.deepEqual([result.totalSuccesses, result.success, result.exploit, result.criticalFailure],
      [successes, verdict, exploit, critical]);
  });
}

test('champs facultatifs, bornes et formules', () => {
  for (const des of ['', '0', '-1', '1.2', '1e1', '2abc', String(maxDice + 1)]) {
    assert.throws(() => parseRoll('test', { des }), /nombre de dés/);
  }
  assert.throws(() => parseRoll('test', { des: 2, od: -1 }), /Overdrives/);
  assert.throws(() => parseRoll('test', { des: 2, opposition: 0.1 }), /opposition/);
  assert.deepEqual(parseRoll('test', { des: 2, od: ' ', opposition: '' }), {
    type: 'test', diceCount: 2, overdrives: 0, opposition: null,
  });
  assert.equal(parseRoll('test', { des: 2, opposition: '0' }).opposition, 0);
  for (const sides of [3, 4, 6, 8, 10, 12, 20, 100]) {
    assert.deepEqual(parseRoll('free', { formule: '1D' + sides + ' - 2' }), { type: 'free', diceCount: 1, sides, bonus: -2 });
  }
  for (const formule of ['', 'd6', '1d6*2', '1d6+2d6', '1d101', '1d6.5', 'alert(1)', '1d6+-1']) {
    assert.throws(() => parseRoll('free', { formule }));
  }
});

test('dégâts et violence par somme brute', () => {
  const dice = [2, 6, 1, 4, 3];
  assert.equal(roll(parseRoll('damage', { des: 5, bonus: '+10' }), () => dice.shift()).total, 26);
  assert.deepEqual(roll(parseRoll('violence', { des: 3, bonus: '-1' }), () => 3), {
    type: 'violence', bonus: -1, diceCount: 3, dice: [3, 3, 3], sides: 6, sum: 9, total: 8,
  });
});

test('Discord : formulaires, commandes et tailles des résultats', () => {
  const fields = type => modal(type).toJSON().components;
  const keys = type => fields(type).map(field => field.component.custom_id);
  assert.deepEqual(keys('test'), ['des', 'od', 'opposition']);
  assert.match(fields('test')[2].description, /doit dépasser/);
  assert.equal(fields('test')[1].component.value, '0');
  for (const type of ['damage', 'violence']) assert.deepEqual(keys(type), ['des', 'bonus']);
  assert.deepEqual(keys('free'), ['formule']);
  assert.ok(commands.every(command => (command.options ?? []).every(option => !option.required)));
  assert.equal(panelPayload().components[0].toJSON().components.length, 5);
  const maximum = roll(parseRoll('test', { des: maxDice, opposition: maxDice * 3 }), () => 2);
  const rendered = rollEmbeds(maximum, user, new Map([[2, '<:knight_d6_2:10000000000000000000>']])).map(embed => embed.toJSON());
  assert.equal(rendered[1].color, 0xd4aa50);
  assert.match(rendered[1].description, /Échec — 120 réussites/);
  assert.ok(rendered.reduce((sum, embed) => sum + embed.title.length + embed.description.length, 0) < 6000);
  assert.match(rollEmbeds(testRoll([2, 3]), user)[0].toJSON().description, /\*\*2\*\* \*\*3\*\*/);
  assert.match(rollEmbeds(testRoll([1, 3], { od: 9 }), user)[0].toJSON().description, /Échec critique/);
});

function inTemporaryDirectory(t) {
  const cwd = process.cwd();
  const temporary = mkdtempSync(join(tmpdir(), 'rpg-knight-test-'));
  process.chdir(temporary);
  t.after(() => { process.chdir(cwd); rmSync(temporary, { recursive: true, force: true }); });
}

test('configuration privée et historique unique, même après la fin de la session', t => {
  inTemporaryDirectory(t);
  const profile = { campaign: 'exemple', guildId: guild, channelId: channel, operatorId: user,
    applicationId: app, tokenEnv: 'RPG_DISCORD_TOKEN_EXEMPLE' };
  writeFileSync('voice.json', JSON.stringify(profile));
  assert.equal(readDiceConfig('voice.json'), undefined);
  writeFileSync('voice.json', JSON.stringify({ ...profile, dice: { system: 'knight', channelId: otherChannel } }));
  assert.equal(readDiceConfig('voice.json').channelId, otherChannel);
  mkdirSync(join('data', 'exemple', sessionId), { recursive: true });
  const context = { campaignId: 'exemple', sessionId, discordUserId: user,
    interactionId: firstId, timestamp: '2026-01-01T12:00:00.000Z' };
  const generate = mock.fn(() => testRoll([2, 3]));
  const first = rememberRoll(context, generate);
  const replay = rememberRoll({ ...context, sessionId: null }, generate);
  assert.deepEqual(replay, { event: first.event, created: false });
  assert.equal(generate.mock.callCount(), 1);
  assert.deepEqual(readdirSync(join('data', 'exemple', sessionId, 'dice')), [firstId + '.json']);
  assert.equal(rememberRoll({ ...context, campaignId: 'autre', sessionId: null }, generate).created, true);
  assert.match(readFileSync(join('data', 'autre', '.dice', 'rolls', firstId + '.json'), 'utf8'), /"sessionId":null/);
});

test('panneau restauré au redémarrage, recréé uniquement après suppression', async t => {
  inTemporaryDirectory(t);
  const messages = new Collection();
  const send = mock.fn(async payload => {
    const id = send.mock.callCount() > 0 ? secondId : firstId;
    const message = { id, author: { id: app }, components: payload.components.map(row => ({
      components: row.toJSON().components.map(button => ({ customId: button.custom_id })),
    })),
      url: 'https://discord.com/channels/' + guild + '/' + channel + '/' + id, edit: async () => message };
    messages.set(id, message);
    return message;
  });
  const discord = { guild: { members: { me: null } }, send, messages: {
    fetch: async query => {
      if (!query.message) return messages;
      if (messages.has(query.message)) return messages.get(query.message);
      throw Object.assign(new Error(), { code: 10008 });
    },
    fetchPins: async () => ({ items: [], hasMore: false }),
  } };
  const first = await publishPanel(discord, config);
  assert.equal(await publishPanel(discord, config), first);
  assert.equal(send.mock.callCount(), 1);
  messages.delete(firstId);
  assert.notEqual(await publishPanel(discord, config), first);
  assert.equal(send.mock.callCount(), 2);
});

test('choix privé du salon, changement de route et déplacement du panneau en bas du salon', async t => {
  inTemporaryDirectory(t);
  const tokenEnv = 'RPG_DISCORD_TOKEN_FIXTURE_DICE';
  const before = process.env[tokenEnv];
  process.env[tokenEnv] = 'fixture';
  t.after(() => { if (before === undefined) delete process.env[tokenEnv]; else process.env[tokenEnv] = before; });
  const path = join('local', 'campaigns', 'exemple', 'voice.json');
  mkdirSync(join('local', 'campaigns', 'exemple'), { recursive: true });
  const profile = { campaign:'exemple', guildId:guild, channelId:firstId, operatorId:user,
    applicationId:app, tokenEnv, dice:{ system:'knight', installEmojis:true }, transcription:{ model:'fixture' } };
  writeFileSync(path, JSON.stringify(profile));
  const allowed = { has: () => true };
  const textGuild = { members:{ me:{ permissionsIn: () => allowed } } };
  const messages = new Collection();
  const send = mock.fn(async payload => {
    const id = send.mock.callCount() > 0 ? secondId : firstId;
    const message = { id, pinned:false, author:{ id:app },
      components:payload.components.map(row => ({ components:row.toJSON().components.map(button => ({ customId:button.custom_id })) })),
      url:'https://discord.com/channels/' + guild + '/' + otherChannel + '/' + id,
      edit: async change => { if (!change.components?.length) message.components = []; message.content = change.content; return message; },
      pin: async () => { message.pinned = true; }, unpin: async () => { message.pinned = false; } };
    messages.set(message.id, message);
    return message;
  });
  const firstChannel = { id:channel, type:ChannelType.GuildText, guildId:guild, guild:textGuild, name:'jets', parent:null };
  const destination = { ...firstChannel, id:otherChannel, name:'nouveaux-jets', send, messages:{
    fetch: async query => query.message ? messages.get(query.message) : messages,
    fetchPins: async () => ({ items:[], hasMore:false }),
  } };
  const voice = { ...firstChannel, id:firstId, type:ChannelType.GuildVoice };
  const channels = new Collection([firstChannel,destination,voice].map(item => [item.id,item]));
  textGuild.channels = { fetch: async () => channels };
  let gateway;
  t.mock.method(Client.prototype, 'isReady', () => true);
  t.mock.method(Client.prototype, 'destroy', async () => {});
  t.mock.method(Client.prototype, 'login', async function () {
    gateway = this;
    this.user = { id:app };
    this.guilds.fetch = async () => textGuild;
    this.channels.fetch = async id => channels.get(id) ?? null;
  });
  const service = startDiceBots([path], () => null);
  t.after(service.stop);
  assert.equal(service.view('exemple').channelId, null);
  assert.deepEqual((await service.channels('exemple')).map(item => item.id), [channel,otherChannel]);
  await assert.rejects(service.changeChannel('exemple', firstId, null), /salon textuel/);
  await service.changeChannel('exemple', channel, null);
  await assert.rejects(service.changeChannel('exemple', otherChannel, null), /a changé/);
  await service.changeChannel('exemple', otherChannel, channel);
  const { channelId:voiceId, ...expected } = profile;
  assert.deepEqual(JSON.parse(readFileSync(join('local', 'campaigns', 'exemple', 'campaign.json'), 'utf8')),
    { ...expected, channels:{ voice:[voiceId], text:{ dice:otherChannel } } });
  assert.equal(send.mock.callCount(), 0);
  await assert.rejects(service.republish('exemple', channel), /a changé/);
  const urls = await Promise.all([service.republish('exemple', otherChannel), service.republish('exemple', otherChannel)]);
  assert.equal(urls[0], urls[1]);
  assert.equal(send.mock.callCount(), 1);
  const recent = await service.republish('exemple', otherChannel);
  assert.notEqual(recent, urls[0]);
  assert.equal(await service.republish('exemple'), recent);
  assert.equal(send.mock.callCount(), 2);
  assert.deepEqual(messages.get(firstId).components, []);
  assert.ok(messages.get(firstId).content.includes(recent));
  assert.equal(messages.get(firstId).pinned, false);
  assert.equal(messages.get(secondId).pinned, true);
  const button = (channelId,url) => ({ guildId:guild, channelId, customId:prefix + 'test', message:{url},
    isButton:() => true, isChatInputCommand:() => false, isModalSubmit:() => false,
    reply:mock.fn(async () => {}), showModal:mock.fn(async () => {}) });
  const old = button(channel,urls[0]), retired = button(otherChannel,urls[0]), current = button(otherChannel,recent);
  const dispatch = gateway.listeners(Events.InteractionCreate)[0];
  await Promise.all([dispatch(old), dispatch(retired), dispatch(current)]);
  assert.equal(old.reply.mock.calls[0].arguments[0].flags, MessageFlags.Ephemeral);
  assert.ok(retired.reply.mock.calls[0].arguments[0].content.includes(recent));
  assert.equal(current.showModal.mock.callCount(), 1);
});

test('moteur commun à la modale et au slash, deux joueurs, salon isolé', async t => {
  inTemporaryDirectory(t);
  const client = new EventEmitter();
  client.user = { id: app };
  listenToDice(client, [config], () => null, new Map(), new Map());
  const dispatch = client.listeners(Events.InteractionCreate)[0];
  const interaction = (slash, id, fields, channelId = channel, actor = user) => ({
    id, user: { id: actor }, guildId: guild, channelId, commandGuildId: guild, commandName: slash ? 'jet' : undefined,
    customId: slash ? undefined : prefix + 'modal:test', createdAt: new Date('2026-01-01T12:00:00Z'),
    isChatInputCommand: () => slash, isModalSubmit: () => !slash, isButton: () => false,
    options: { getInteger: key => fields[key] ?? null, getString: () => null },
    fields: { fields: new Map(Object.entries(fields)), getTextInputValue: key => String(fields[key]) },
    reply: mock.fn(async () => {}), showModal: mock.fn(async () => {}),
  });
  const slash = interaction(true, firstId, { des: 2, od: 3, opposition: 0 });
  const form = interaction(false, firstId, { des: '2', od: '3', opposition: '0' });
  const second = interaction(false, secondId, { des: '2' }, channel, otherChannel);
  await Promise.all([dispatch(slash), dispatch(form), dispatch(second)]);
  const reply = source => source.reply.mock.calls[0].arguments[0];
  assert.deepEqual(reply(slash), reply(form));
  assert.ok(reply(second).embeds[0].toJSON().description.includes('<@' + otherChannel + '>'));
  assert.deepEqual(readdirSync(join('data', 'exemple', '.dice', 'rolls')).sort(), [firstId + '.json', secondId + '.json']);
  const invalid = interaction(false, firstId, { des: '1.2' });
  const outside = interaction(true, firstId, { des: 2 }, otherChannel);
  const noDice = interaction(true, firstId, {});
  const button = { ...interaction(false, firstId, {}), customId: prefix + 'test',
    isButton: () => true, isModalSubmit: () => false };
  await Promise.all([dispatch(invalid), dispatch(outside), dispatch(noDice), dispatch(button)]);
  assert.equal(reply(invalid).flags, MessageFlags.Ephemeral);
  assert.equal(reply(outside).flags, MessageFlags.Ephemeral);
  assert.equal(noDice.showModal.mock.calls[0].arguments[0].toJSON().components.length, 3);
  assert.deepEqual(button.showModal.mock.calls[0].arguments[0].toJSON(), noDice.showModal.mock.calls[0].arguments[0].toJSON());
});

test('six PNG 128 × 128 avec canal alpha', () => {
  for (let face = 1; face <= 6; face++) {
    const png = readFileSync(join(__dirname, '..', '..', 'assets', 'knight-dice', 'knight_d6_' + face + '.png'));
    assert.equal(png.toString('hex', 0, 8), '89504e470d0a1a0a');
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20), png[25]], [128, 128, 6]);
    assert.ok(png.length < 256 * 1024);
  }
});
