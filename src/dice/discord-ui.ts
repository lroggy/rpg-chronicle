import { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, LabelBuilder, ModalBuilder,
  SlashCommandBuilder, TextInputBuilder, TextInputStyle } from 'discord.js';
import { maxDice, maxModifier, rollTypes, type RollResult, type RollType } from './engine.js';

export const prefix = 'rpg-knight:v1:';
const blue = 0x5865f2;
const titles: Record<RollType, string> = {
  test: 'Test de caractéristiques', damage: 'Dégâts', violence: 'Violence', free: 'Dés libres',
};
const icons = { test: '🎲', damage: '⚔️', violence: '💥', free: '🎲' };
const names = { test: 'jet', damage: 'degats', violence: 'violence', free: 'des' };
export const slashRolls = new Map(rollTypes.map(type => [names[type], type]));
const oppositionHint = 'Facultatif. Le nombre de réussites doit dépasser cette valeur.';

export const commands = [
  ...rollTypes.map(type => {
    const command = new SlashCommandBuilder().setName(names[type]).setDescription(titles[type] + ' ou ouvrir le formulaire.');
    if (type === 'free') command.addStringOption(option => option.setName('formule')
      .setDescription('Formule comme 2d6+3 ou 1d20.').setMaxLength(48));
    else {
      command.addIntegerOption(option => option.setName('des').setDescription('Nombre de dés à six faces.').setMinValue(1).setMaxValue(maxDice));
      if (type === 'test') {
        command.addIntegerOption(option => option.setName('od').setDescription('Réussites automatiques, 0 par défaut.').setMinValue(0).setMaxValue(maxModifier));
        command.addIntegerOption(option => option.setName('opposition').setDescription(oppositionHint).setMinValue(0).setMaxValue(maxModifier));
      } else command.addIntegerOption(option => option.setName('bonus').setDescription('Bonus fixe signé, 0 par défaut.')
        .setMinValue(-maxModifier).setMaxValue(maxModifier));
    }
    return command.toJSON();
  }),
  new SlashCommandBuilder().setName('aide').setDescription('Règles des jets de Knight et lien vers le panneau.').toJSON(),
];

export function panelPayload() {
  const buttons = rollTypes.map(type => new ButtonBuilder().setCustomId(prefix + type).setLabel(titles[type])
    .setEmoji(icons[type]).setStyle(type === 'test' ? ButtonStyle.Primary : ButtonStyle.Secondary));
  buttons.push(new ButtonBuilder().setCustomId(prefix + 'help').setLabel('Aide').setEmoji('📖').setStyle(ButtonStyle.Secondary));
  return {
    embeds: [new EmbedBuilder().setTitle('Interface tactique du Knight').setColor(blue)
      .setDescription('Teste ta réserve de D6, calcule des dégâts ou de la violence, ou lance des dés libres. Le résultat apparaît dans ce salon.')],
    components: [new ActionRowBuilder<ButtonBuilder>().addComponents(buttons)],
  };
}

export function help(panelUrl?: string) {
  return new EmbedBuilder().setTitle('Aide aux jets Knight').setColor(blue).setDescription([
    '**Test** · Chaque D6 pair donne une réussite. Les OD s’ajoutent aux réussites, et la difficulté doit être strictement dépassée.',
    '**Exploit** · Tous les dés sont pairs. Un second lancer de la même réserve ajoute ses réussites.',
    '**Échec critique** · Tous les dés du premier lancer sont impairs, quels que soient les OD.',
    '**Dégâts et violence** · Somme des D6 et du bonus fixe. **Dés libres** · Saisis une formule comme `2d6+3`.',
    panelUrl ? '[Ouvrir le panneau](' + panelUrl + ')' : 'Le panneau est accessible dans le salon des jets.',
  ].join('\n\n'));
}

function field(id: string, label: string, required: boolean, value?: string, description?: string) {
  const entry = new TextInputBuilder().setCustomId(id).setStyle(TextInputStyle.Short)
    .setRequired(required).setMaxLength(id === 'formule' ? 48 : 24);
  if (value !== undefined) entry.setValue(value);
  if (id === 'formule') entry.setPlaceholder('2d6+3');
  const wrapper = new LabelBuilder().setLabel(label).setTextInputComponent(entry);
  if (description) wrapper.setDescription(description);
  return wrapper;
}

export function modal(type: RollType) {
  const result = new ModalBuilder().setCustomId(prefix + 'modal:' + type).setTitle(titles[type]);
  if (type === 'free') return result.addLabelComponents(field('formule', 'Formule', true));
  result.addLabelComponents(field('des', 'Nombre de dés', true, undefined, 'De 1 à ' + maxDice + ' D6.'));
  return type === 'test'
    ? result.addLabelComponents(field('od', 'Overdrives (OD)', false, '0'),
      field('opposition', 'Opposition / Difficulté', false, undefined, oppositionHint))
    : result.addLabelComponents(field('bonus', 'Bonus fixe', false, '0'));
}

export type DiceEmojis = ReadonlyMap<number, string>;
const signed = (number: number) => (number >= 0 ? '+' : '') + number;
const successes = (number: number) => number + ' réussite' + (number > 1 ? 's' : '');

export function rollEmbeds(result: RollResult, userId: string, emojis: DiceEmojis = new Map()) {
  const values = (dice: number[]) => {
    const numeric = (die: number) => '**' + die + '**';
    const faces = dice.map(die => result.sides === 6 ? emojis.get(die) ?? numeric(die) : numeric(die));
    // Two batches and their summaries must fit in the shared Discord embed limit.
    return faces.join(' ').length <= 2750 ? faces.join(' ') : dice.map(numeric).join(' ');
  };
  const base = new EmbedBuilder().setTitle(icons[result.type] + ' ' + titles[result.type]);
  const first = '<@' + userId + '> · ' + result.diceCount + 'D' + result.sides + '\n' + values(result.dice);
  if (result.type !== 'test') {
    const points = Math.abs(result.total) === 1 ? ' point' : ' points';
    const unit = result.type === 'damage' ? points + ' de dégâts' : result.type === 'violence' ? points + ' de violence' : '';
    return [base.setColor(result.type === 'free' ? blue : 0xe38a35).setDescription([
      first, 'Somme des dés · ' + result.sum + '\nBonus fixe · ' + signed(result.bonus),
      '**' + result.total + unit + '**',
    ].join('\n\n'))];
  }
  const color = result.criticalFailure ? 0x8b1e36 : result.exploit ? 0xd4aa50 :
    result.success === null ? blue : result.success ? 0x23a55a : 0xda373c;
  const breakdown = 'Réussites naturelles · ' + result.naturalSuccesses + '\nOverdrives · ' + signed(result.overdrives);
  const opposition = result.opposition === null ? [] :
    ['Opposition · ' + result.opposition + ' (' + successes(result.opposition + 1) + ' au minimum)'];
  const verdict = result.criticalFailure ? 'Échec critique · les OD sont sans effet' :
    (result.success === null ? '' : result.success ? 'Succès — ' : 'Échec — ') + successes(result.totalSuccesses);
  const summary = [...opposition, '**' + verdict + '**'];
  if (!result.exploit) return [base.setColor(color).setDescription([first, breakdown, ...summary].join('\n\n'))];
  const second = 'Second lancer · ' + successes(result.exploitSuccesses) + '\n' + values(result.exploitDice);
  return [base.setColor(color).setDescription([first, breakdown].join('\n\n')),
    new EmbedBuilder().setColor(color).setTitle('Exploit').setDescription([second, ...summary].join('\n\n'))];
}
