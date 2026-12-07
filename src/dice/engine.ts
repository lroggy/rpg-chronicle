import { randomInt } from 'node:crypto';

export const maxDice = 60;
export const maxModifier = Number.MAX_SAFE_INTEGER - maxDice * 100;
export const rollTypes = ['test', 'damage', 'violence', 'free'] as const;
export type RollType = typeof rollTypes[number];
export type RollFields = { des?: string | number | null; od?: string | number | null;
  opposition?: string | number | null; bonus?: string | number | null; formule?: string | null };
export type RollRequest =
  | { type: 'test'; diceCount: number; overdrives: number; opposition: number | null }
  | { type: 'damage' | 'violence' | 'free'; diceCount: number; sides: number; bonus: number };
type DiceGenerator = (sides: number) => number;

export class RollInputError extends Error {}

function integer(value: string | number | null | undefined, label: string, min: number, max: number, optional: true): number | null;
function integer(value: string | number | null | undefined, label: string, min: number, max: number, optional?: false): number;
function integer(value: string | number | null | undefined, label: string, min: number, max: number, optional = false) {
  const text = value?.toString().trim() ?? '';
  if (!text && optional) return null;
  const number = Number(text);
  if (!/^[+-]?\d+$/.test(text) || !Number.isSafeInteger(number) || number < min || number > max) {
    throw new RollInputError(label + ' doit être un entier de ' + min + ' à ' + max + '.');
  }
  return number === 0 ? 0 : number;
}

export function parseRoll(type: RollType, fields: RollFields): RollRequest {
  if (type === 'free') {
    const formula = fields.formule?.trim().match(/^(\d+)[dD](\d+)(?:\s*([+-])\s*(\d+))?$/);
    if (!formula) throw new RollInputError('Saisis une formule comme 2d6+3, 1d20 ou 3d6-2.');
    return { type, diceCount: integer(formula[1], 'Le nombre de dés', 1, maxDice),
      sides: integer(formula[2], 'Le nombre de faces', 2, 100),
      bonus: integer((formula[3] ?? '+') + (formula[4] ?? '0'), 'Le bonus', -maxModifier, maxModifier) };
  }
  const diceCount = integer(fields.des, 'Le nombre de dés', 1, maxDice);
  if (type === 'test') {
    return { type, diceCount, overdrives: integer(fields.od, 'Les Overdrives', 0, maxModifier, true) ?? 0,
      opposition: integer(fields.opposition, 'L’opposition', 0, maxModifier, true) };
  }
  return { type, diceCount, sides: 6, bonus: integer(fields.bonus, 'Le bonus', -maxModifier, maxModifier, true) ?? 0 };
}

export function roll(request: RollRequest, next: DiceGenerator = sides => randomInt(1, sides + 1)) {
  const sides = request.type === 'test' ? 6 : request.sides;
  const batch = () => Array.from({ length: request.diceCount }, () => next(sides));
  const dice = batch();
  if (request.type !== 'test') {
    const sum = dice.reduce((total, die) => total + die, 0);
    return { ...request, dice, sum, total: sum + request.bonus };
  }
  const successes = (values: number[]) => values.filter(die => die % 2 === 0).length;
  const naturalSuccesses = successes(dice);
  const criticalFailure = naturalSuccesses === 0;
  const exploit = naturalSuccesses === request.diceCount;
  const exploitDice = exploit ? batch() : [];
  const exploitSuccesses = successes(exploitDice);
  const totalSuccesses = criticalFailure ? 0 : naturalSuccesses + exploitSuccesses + request.overdrives;
  const success = criticalFailure ? false : request.opposition === null ? null : totalSuccesses > request.opposition;
  return { ...request, sides, dice, naturalSuccesses, criticalFailure, exploit, exploitDice, exploitSuccesses, totalSuccesses, success };
}

export type RollResult = ReturnType<typeof roll>;
