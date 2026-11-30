import { HeroClass, SoldierType } from '../types/game';

export const COMBAT_BALANCE = {
  allyAtkScale: 0.64,
  enemyAtkScale: 0.84,
  globalDamageScale: 0.68,
  defSoftCapK: 48,
  critMultiplier: 1.65,
  rearFlankMultiplier: 1.24,
  encircled: {
    defMult: 0.70,
    atkMult: 0.80,
    dmgTakenMult: 1.25,
    moveMult: 0.78,
    moraleDrainPerSec: 1.4,
  },
  classCounterEnabled: true,
  classCounters: {
    spearVsShield: 1.28,
    swordVsSpearOrArcher: 1.25,
    cavalryVsRanged: 1.35,
  },
} as const;

export interface CombatDamageInput {
  attackerTeam: 'ally' | 'enemy';
  rawAtk: number;
  attackerEncircled: boolean;
  targetDef: number;
  targetDefMult: number;
  targetEncircled: boolean;
  armorPierce?: number;
  isCrit?: boolean;
  isRearFlank?: boolean;
  attackerSoldierType?: SoldierType;
  targetSoldierType?: SoldierType;
  targetHeroClass?: HeroClass;
}

export interface CombatDamageResult {
  damage: number;
  isCounter: boolean;
  dmgMultiplier: number;
}

export function calculateCombatDamage(input: CombatDamageInput): CombatDamageResult {
  const teamAtkScale =
    input.attackerTeam === 'ally' ? COMBAT_BALANCE.allyAtkScale : COMBAT_BALANCE.enemyAtkScale;
  const attackerStateMult = input.attackerEncircled ? COMBAT_BALANCE.encircled.atkMult : 1.0;

  let mult = 1.0;
  if (input.isCrit) {
    mult *= COMBAT_BALANCE.critMultiplier;
  }
  if (input.isRearFlank) {
    mult *= COMBAT_BALANCE.rearFlankMultiplier;
  }

  let isCounter = false;
  if (COMBAT_BALANCE.classCounterEnabled) {
    const aType = input.attackerSoldierType;
    const tType = input.targetSoldierType;
    if (aType === 'spear' && tType === 'shield') {
      mult *= COMBAT_BALANCE.classCounters.spearVsShield;
      isCounter = true;
    } else if (aType === 'sword' && (tType === 'spear' || tType === 'archer')) {
      mult *= COMBAT_BALANCE.classCounters.swordVsSpearOrArcher;
      isCounter = true;
    } else if (
      aType === 'cavalry' &&
      (tType === 'archer' || input.targetHeroClass === 'mage' || input.targetHeroClass === 'gunner')
    ) {
      mult *= COMBAT_BALANCE.classCounters.cavalryVsRanged;
      isCounter = true;
    }
  }

  if (input.targetEncircled) {
    mult *= COMBAT_BALANCE.encircled.dmgTakenMult;
  }

  const targetEncircledDef = input.targetEncircled ? COMBAT_BALANCE.encircled.defMult : 1.0;
  const effDef = Math.max(
    0,
    input.targetDef * input.targetDefMult * targetEncircledDef * (1 - (input.armorPierce ?? 0))
  );
  const defMitigation = 1 - effDef / (effDef + COMBAT_BALANCE.defSoftCapK);

  const effectiveAtk = input.rawAtk * teamAtkScale * attackerStateMult;
  const finalDmg = Math.max(
    3,
    Math.round(effectiveAtk * mult * COMBAT_BALANCE.globalDamageScale * defMitigation)
  );

  return {
    damage: finalDmg,
    isCounter,
    dmgMultiplier: mult,
  };
}
