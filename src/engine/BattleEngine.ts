import {
  HERO_TEMPLATES,
  SOLDIER_TEMPLATES,
  getActiveSquads,
  getHeroStats,
  getSoldierStats,
  getTerritoryPerBattleIncome,
} from '../data/gameData';
import { BattleResult, HeroClass, PlayerState, Quest, SoldierType, SquadLane } from '../types/game';

export interface BattleUnit {
  uid: string;
  team: 'ally' | 'enemy';
  name: string;
  isHero: boolean;
  isBoss?: boolean;
  heroId?: string;
  heroClass?: HeroClass;
  soldierType?: SoldierType;
  squadId?: number;
  sprite: string;
  sheet: string;
  animState: 'idle' | 'walk' | 'attack';
  animTime: number;
  dustTimer: number;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  atk: number;
  def: number;
  attackRange: number;
  moveSpeed: number;
  attackCooldown: number;
  attackTimer: number;
  skillCooldown: number;
  skillTimer: number;
  color: string;
  walkPhase: number;
  hitFlash: number;
  attackAnim: number;
  deathTimer: number; // > 0 when dying
  dead: boolean;
  facing: 1 | -1;
}

interface Projectile {
  x: number;
  y: number;
  tx: number;
  ty: number;
  speed: number;
  team: 'ally' | 'enemy';
  damage: number;
  kind: 'arrow' | 'fireball' | 'wind_arrow' | 'shadow_bolt';
  color: string;
  aoeRadius?: number;
  alive: boolean;
}

interface FloatingText {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
  big?: boolean;
}

interface Shockwave {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  color: string;
  life: number;
  maxLife: number;
}

interface SlashVfx {
  x: number;
  y: number;
  facing: 1 | -1;
  color: string;
  radius: number;
  life: number;
  maxLife: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  life: number;
  maxLife: number;
  kind: 'dust' | 'spark';
}

function spriteToRig(spritePath: string): string {
  const filename = spritePath.split('/').pop() || '';
  return `/assets/rigs/rig_${filename}?v=40`;
}

export interface HeroHudInfo {
  heroId: string;
  name: string;
  portrait: string;
  hp: number;
  maxHp: number;
  skillProgress: number; // 0..1
  skillReady: boolean;
  skillName: string;
  alive: boolean;
}

export interface SkillCutIn {
  heroName: string;
  skillName: string;
  portrait: string;
  color: string;
  timer: number;
}

const LANE_CENTER_Y: Record<SquadLane, number> = {
  top: 255,
  mid: 335,
  bot: 415,
};

export class BattleEngine {
  readonly viewWidth = 1040;
  readonly viewHeight = 500;
  readonly worldWidth = 1800;
  readonly groundTop = 195;
  readonly groundBottom = 468;

  cameraX = 380;

  units: BattleUnit[] = [];
  projectiles: Projectile[] = [];
  texts: FloatingText[] = [];
  shockwaves: Shockwave[] = [];
  slashes: SlashVfx[] = [];
  particles: Particle[] = [];
  cutIn: SkillCutIn | null = null;

  quest: Quest;
  autoSkill = true;
  speedMultiplier = 1;
  elapsedSec = 0;
  totalDamageDealt = 0;
  finished = false;
  result: BattleResult | null = null;

  private playerState: PlayerState;
  private imageCache: Record<string, HTMLImageElement> = {};
  private uidCounter = 0;

  constructor(player: PlayerState, quest: Quest) {
    this.playerState = player;
    this.quest = quest;
    this.spawnAllies(player);
    this.spawnEnemies(quest);
    this.cameraX = this.computeTargetCameraX();
  }

  private nextId(prefix: string): string {
    this.uidCounter += 1;
    return `${prefix}_${this.uidCounter}`;
  }

  private loadImage(src: string): HTMLImageElement {
    if (!this.imageCache[src]) {
      const img = new Image();
      img.src = src;
      this.imageCache[src] = img;
    }
    return this.imageCache[src];
  }

  private clampY(y: number): number {
    return Math.min(this.groundBottom - 14, Math.max(this.groundTop + 18, y));
  }

  private spawnAllies(player: PlayerState) {
    const activeSquads = getActiveSquads(player);

    activeSquads.forEach((squad) => {
      const laneY = LANE_CENTER_Y[squad.lane];

      // Spawn up to 4 heroes in this squad
      squad.heroIds.forEach((heroId, hIdx) => {
        const owned = player.heroes.find((h) => h.id === heroId);
        const t = HERO_TEMPLATES[heroId];
        if (!t) return;
        const level = owned ? owned.level : 1;
        const stats = getHeroStats(heroId, level, player);
        const sheet = spriteToRig(t.sprite);
        this.loadImage(t.portrait);
        this.loadImage(t.sprite);
        this.loadImage(sheet);

        const isFront = t.heroClass === 'vanguard';
        const baseX = isFront ? 380 : 240;
        const offsetY = (hIdx - (squad.heroIds.length - 1) / 2) * 28;

        this.units.push({
          uid: this.nextId('ally_hero'),
          team: 'ally',
          name: t.name,
          isHero: true,
          heroId,
          heroClass: t.heroClass,
          squadId: squad.id,
          sprite: t.sprite,
          sheet,
          animState: 'idle',
          animTime: hIdx * 0.27,
          dustTimer: 0,
          x: baseX - (hIdx % 2) * 28,
          y: this.clampY(laneY + offsetY),
          hp: stats.hp,
          maxHp: stats.hp,
          atk: stats.atk,
          def: stats.def,
          attackRange: t.attackRange,
          moveSpeed: t.moveSpeed,
          attackCooldown: t.attackCooldown,
          attackTimer: 0.15 * hIdx,
          skillCooldown: t.skillCooldown,
          skillTimer: t.skillCooldown * 0.45,
          color: t.accentColor,
          walkPhase: hIdx * 1.1,
          hitFlash: 0,
          attackAnim: 0,
          deathTimer: 0,
          dead: false,
          facing: 1,
        });
      });

      // Spawn soldiers assigned to this squad (grid formation)
      const st = SOLDIER_TEMPLATES[squad.soldierType];
      const stStats = getSoldierStats(squad.soldierType, player);
      const stSheet = spriteToRig(st.sprite);
      this.loadImage(st.sprite);
      this.loadImage(stSheet);
      const isFrontSoldier = squad.soldierType !== 'archer';
      const cols = 4;
      for (let i = 0; i < squad.soldierCount; i++) {
        const col = i % cols;
        const row = Math.floor(i / cols);
        const baseX = isFrontSoldier ? 355 : 195;
        const x = baseX - row * 34 + (col % 2) * 10;
        const y = this.clampY(laneY - 36 + col * 24 + (row % 2) * 6);

        this.units.push({
          uid: this.nextId('ally_sol'),
          team: 'ally',
          name: st.name,
          isHero: false,
          soldierType: squad.soldierType,
          squadId: squad.id,
          sprite: st.sprite,
          sheet: stSheet,
          animState: 'idle',
          animTime: Math.random() * 1.2,
          dustTimer: Math.random() * 0.25,
          x,
          y,
          hp: stStats.hp,
          maxHp: stStats.hp,
          atk: stStats.atk,
          def: stStats.def,
          attackRange: st.attackRange,
          moveSpeed: st.moveSpeed,
          attackCooldown: st.attackCooldown,
          attackTimer: Math.random() * 0.45,
          skillCooldown: 0,
          skillTimer: 0,
          color: st.color,
          walkPhase: Math.random() * Math.PI * 2,
          hitFlash: 0,
          attackAnim: 0,
          deathTimer: 0,
          dead: false,
          facing: 1,
        });
      }
    });
  }

  private spawnEnemies(quest: Quest) {
    const lanes: SquadLane[] = ['mid', 'top', 'bot'];
    let idx = 0;

    for (const wave of quest.waves) {
      const sprite =
        wave.sprite ||
        (wave.isBoss
          ? '/assets/sprites/chibi_enemy_boss.png'
          : wave.attackRange > 100
          ? '/assets/sprites/chibi_enemy_ranged.png'
          : '/assets/sprites/chibi_enemy_melee.png');
      const sheet = spriteToRig(sprite);
      this.loadImage(sprite);
      this.loadImage(sheet);

      const isRanged = wave.attackRange > 100;
      for (let i = 0; i < wave.count; i++) {
        const lane = lanes[idx % lanes.length];
        const laneY = LANE_CENTER_Y[lane];
        const row = Math.floor(i / 4);
        const col = i % 4;
        const baseX = wave.isBoss ? 1480 : isRanged ? 1520 : 1380;
        const x = Math.min(this.worldWidth - 60, baseX + row * 34 + (col % 2) * 10);
        const y = this.clampY(laneY - 36 + col * 24 + (row % 2) * 6);

        this.units.push({
          uid: this.nextId('enemy'),
          team: 'enemy',
          name: wave.unitName,
          isHero: Boolean(wave.isBoss),
          isBoss: wave.isBoss,
          heroClass: wave.heroClass,
          soldierType: wave.soldierType,
          sprite,
          sheet,
          animState: 'idle',
          animTime: Math.random() * 1.2,
          dustTimer: Math.random() * 0.25,
          x,
          y,
          hp: wave.hp,
          maxHp: wave.hp,
          atk: wave.atk,
          def: wave.def,
          attackRange: wave.attackRange,
          moveSpeed: wave.moveSpeed,
          attackCooldown: isRanged ? 1.25 : 1.05,
          attackTimer: Math.random() * 0.5,
          skillCooldown: wave.isBoss ? 8 : 0,
          skillTimer: wave.isBoss ? 4 : 0,
          color: wave.color,
          walkPhase: Math.random() * Math.PI * 2,
          hitFlash: 0,
          attackAnim: 0,
          deathTimer: 0,
          dead: false,
          facing: -1,
        });
        idx += 1;
      }
    }
  }

  triggerHeroSkill(heroId: string): boolean {
    const hero = this.units.find(
      (u) => u.team === 'ally' && u.isHero && u.heroId === heroId && u.hp > 0
    );
    if (!hero || hero.skillTimer < hero.skillCooldown) return false;
    this.castHeroSkill(hero);
    return true;
  }

  triggerAllReadySkills(): number {
    let count = 0;
    for (const u of this.units) {
      if (u.team === 'ally' && u.isHero && u.hp > 0 && u.skillTimer >= u.skillCooldown) {
        this.castHeroSkill(u);
        count += 1;
      }
    }
    return count;
  }

  private castHeroSkill(hero: BattleUnit) {
    if (!hero.heroId) return;
    const t = HERO_TEMPLATES[hero.heroId];
    hero.skillTimer = 0;
    hero.attackAnim = 0.45;

    this.cutIn = {
      heroName: t.name,
      skillName: t.skillName,
      portrait: t.portrait,
      color: t.accentColor,
      timer: 1.45,
    };

    const enemies = this.units.filter((u) => u.team === 'enemy' && u.hp > 0);

    if (hero.heroId === 'valkyrie') {
      const heal = Math.round(hero.maxHp * 0.2);
      hero.hp = Math.min(hero.maxHp, hero.hp + heal);
      this.texts.push({
        x: hero.x,
        y: hero.y - 64,
        text: `+${heal}`,
        color: '#4ade80',
        life: 0.9,
        maxLife: 0.9,
        big: true,
      });
      this.shockwaves.push({
        x: hero.x + 40,
        y: hero.y,
        radius: 14,
        maxRadius: 170,
        color: '#fb7185',
        life: 0.45,
        maxLife: 0.45,
      });

      for (const e of enemies) {
        const dist = Math.hypot(e.x - hero.x, e.y - hero.y);
        if (dist <= 180) {
          this.applyDamage(hero, e, hero.atk * 2.4, true);
          e.x = Math.min(this.worldWidth - 36, e.x + 46);
        }
      }
    } else if (hero.heroId === 'mage') {
      const target = this.findNearestEnemy(hero) || enemies[0];
      const cx = target ? target.x : hero.x + 220;
      const cy = target ? target.y : hero.y;
      this.shockwaves.push({
        x: cx,
        y: cy,
        radius: 16,
        maxRadius: 190,
        color: '#f97316',
        life: 0.55,
        maxLife: 0.55,
      });
      for (const e of enemies) {
        if (Math.hypot(e.x - cx, e.y - cy) <= 195) {
          this.applyDamage(hero, e, hero.atk * 2.9, true);
        }
      }
    } else if (hero.heroId === 'archer') {
      const sorted = [...enemies].sort(
        (a, b) => Math.hypot(a.x - hero.x, a.y - hero.y) - Math.hypot(b.x - hero.x, b.y - hero.y)
      );
      for (let i = 0; i < 5; i++) {
        const target = sorted[i % Math.max(1, sorted.length)];
        if (!target) break;
        this.projectiles.push({
          x: hero.x + 22,
          y: hero.y - 32 + (i - 2) * 8,
          tx: target.x,
          ty: target.y - 24,
          speed: 580,
          team: 'ally',
          damage: hero.atk * 0.72,
          kind: 'wind_arrow',
          color: '#34d399',
          alive: true,
        });
      }
    }
  }

  private findNearestEnemy(unit: BattleUnit): BattleUnit | null {
    let best: BattleUnit | null = null;
    let bestDist = Infinity;
    for (const other of this.units) {
      if (other.team === unit.team || other.hp <= 0) continue;
      const dx = other.x - unit.x;
      const dy = (other.y - unit.y) * 1.35; // slight lane affinity
      const d = Math.hypot(dx, dy);
      if (d < bestDist) {
        bestDist = d;
        best = other;
      }
    }
    return best;
  }

  private applyDamage(attacker: BattleUnit, target: BattleUnit, rawDmg: number, isSkill = false) {
    if (target.hp <= 0) return;
    const dmg = Math.max(4, Math.round(rawDmg - target.def * 0.45));
    target.hp = Math.max(0, target.hp - dmg);
    target.hitFlash = 0.16;
    if (target.hp <= 0) {
      target.deathTimer = 0.55;
    }
    if (attacker.team === 'ally') {
      this.totalDamageDealt += dmg;
    }
    // Hit spark burst
    const sparkCount = isSkill ? 7 : 3;
    for (let s = 0; s < sparkCount; s++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 45 + Math.random() * 95;
      this.particles.push({
        x: target.x + (Math.random() - 0.5) * 14,
        y: target.y - 26 + (Math.random() - 0.5) * 14,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 20,
        size: isSkill ? 3.5 : 2.2,
        color: isSkill ? '#fde047' : attacker.team === 'ally' ? '#f8fafc' : '#f87171',
        life: 0.24 + Math.random() * 0.14,
        maxLife: 0.38,
        kind: 'spark',
      });
    }
    this.texts.push({
      x: target.x + (Math.random() - 0.5) * 18,
      y: target.y - (target.isHero ? 64 : 46),
      text: isSkill ? `-${dmg}!` : `-${dmg}`,
      color: isSkill ? '#fde047' : attacker.team === 'ally' ? '#ffffff' : '#f87171',
      life: 0.75,
      maxLife: 0.75,
      big: isSkill,
    });
  }

  private computeTargetCameraX(): number {
    let allyFront = 0;
    let allyCount = 0;
    let enemyFront = this.worldWidth;
    let enemyCount = 0;

    for (const u of this.units) {
      if (u.hp <= 0) continue;
      if (u.team === 'ally') {
        allyCount += 1;
        if (u.x > allyFront) allyFront = u.x;
      } else {
        enemyCount += 1;
        if (u.x < enemyFront) enemyFront = u.x;
      }
    }

    let focusX = this.worldWidth * 0.5;
    if (allyCount > 0 && enemyCount > 0) {
      focusX = (allyFront + enemyFront) * 0.5;
    } else if (allyCount > 0) {
      focusX = allyFront;
    } else if (enemyCount > 0) {
      focusX = enemyFront;
    }

    return Math.max(0, Math.min(this.worldWidth - this.viewWidth, focusX - this.viewWidth * 0.5));
  }

  update(rawDt: number) {
    if (this.finished) return;
    const dt = Math.min(0.05, rawDt) * this.speedMultiplier;
    this.elapsedSec += dt;

    if (this.cutIn) {
      this.cutIn.timer -= dt;
      if (this.cutIn.timer <= 0) this.cutIn = null;
    }

    const aliveUnits: BattleUnit[] = [];

    // Update units
    for (const u of this.units) {
      if (u.hp <= 0) {
        if (u.deathTimer > 0) {
          u.deathTimer = Math.max(0, u.deathTimer - dt);
          if (u.deathTimer === 0) u.dead = true;
        }
        continue;
      }
      aliveUnits.push(u);

      u.hitFlash = Math.max(0, u.hitFlash - dt);
      u.attackAnim = Math.max(0, u.attackAnim - dt);
      u.attackTimer += dt;
      u.animTime += dt;
      u.dustTimer -= dt;

      if (u.isHero && u.skillCooldown > 0) {
        u.skillTimer = Math.min(u.skillCooldown, u.skillTimer + dt);
        if (u.team === 'ally' && this.autoSkill && u.skillTimer >= u.skillCooldown) {
          this.castHeroSkill(u);
        } else if (u.team === 'enemy' && u.isBoss && u.skillTimer >= u.skillCooldown) {
          u.skillTimer = 0;
          u.attackAnim = 0.42;
          this.shockwaves.push({
            x: u.x,
            y: u.y,
            radius: 12,
            maxRadius: 140,
            color: '#ef4444',
            life: 0.42,
            maxLife: 0.42,
          });
          for (const ally of this.units) {
            if (ally.team === 'ally' && ally.hp > 0 && Math.hypot(ally.x - u.x, ally.y - u.y) <= 145) {
              this.applyDamage(u, ally, u.atk * 1.7, true);
            }
          }
        }
      }

      const target = this.findNearestEnemy(u);
      if (!target) continue;

      const dx = target.x - u.x;
      const dy = target.y - u.y;
      const dist = Math.hypot(dx, dy);
      u.facing = dx >= 0 ? 1 : -1;

      if (dist > u.attackRange) {
        const nx = dx / dist;
        const ny = dy / dist;
        u.x += nx * u.moveSpeed * dt;
        u.y = this.clampY(u.y + ny * u.moveSpeed * 0.62 * dt);
        u.walkPhase += dt * (u.moveSpeed * 0.19);
        u.animState = u.attackAnim > 0 ? 'attack' : 'walk';
        if (u.dustTimer <= 0 && this.particles.length < 180) {
          u.dustTimer = u.isHero ? 0.14 : 0.24;
          this.particles.push({
            x: u.x - u.facing * 12 + (Math.random() - 0.5) * 6,
            y: u.y + 1,
            vx: -u.facing * (18 + Math.random() * 18),
            vy: -10 - Math.random() * 14,
            size: u.isHero ? 5.5 : 3.8,
            color: 'rgba(226, 232, 240, 0.45)',
            life: 0.34,
            maxLife: 0.34,
            kind: 'dust',
          });
        }
      } else if (u.attackTimer >= u.attackCooldown) {
        u.attackTimer = 0;
        u.attackAnim = 0.36;
        u.animState = 'attack';
        const isRanged = u.attackRange > 100;
        if (isRanged) {
          const isFire = u.heroClass === 'mage';
          const isEnemyDark = u.team === 'enemy';
          this.projectiles.push({
            x: u.x + u.facing * 20,
            y: u.y - (u.isHero ? 36 : 26),
            tx: target.x,
            ty: target.y - 24,
            speed: isFire ? 420 : 500,
            team: u.team,
            damage: u.atk,
            kind: isFire ? 'fireball' : isEnemyDark ? 'shadow_bolt' : 'arrow',
            color: isFire ? '#fb923c' : isEnemyDark ? '#c084fc' : '#86efac',
            aoeRadius: isFire && u.isHero ? 64 : undefined,
            alive: true,
          });
        } else {
          this.slashes.push({
            x: u.x + u.facing * (u.isHero ? 32 : 24),
            y: u.y - (u.isHero ? 30 : 22),
            facing: u.facing,
            color: u.team === 'ally' ? (u.isHero ? u.color : '#e2e8f0') : '#f87171',
            radius: u.isHero ? 26 : 18,
            life: 0.16,
            maxLife: 0.16,
          });
          this.applyDamage(u, target, u.atk);
        }
      } else {
        u.animState = u.attackAnim > 0 ? 'attack' : 'idle';
      }
    }

    // Soft separation physics (keeps 60 vs 60 readable and non-overlapping)
    const count = aliveUnits.length;
    for (let i = 0; i < count; i++) {
      const a = aliveUnits[i];
      for (let j = i + 1; j < count; j++) {
        const b = aliveUnits[j];
        const minDist = a.isHero || b.isHero ? 28 : 22;
        const dx = b.x - a.x;
        const dy = (b.y - a.y) * 1.45;
        const distSq = dx * dx + dy * dy;
        if (distSq > 0.01 && distSq < minDist * minDist) {
          const dist = Math.sqrt(distSq);
          const overlap = (minDist - dist) * 0.42;
          const pushX = (dx / dist) * overlap;
          const pushY = (dy / dist) * overlap * 0.65;
          a.x = Math.max(36, Math.min(this.worldWidth - 36, a.x - pushX));
          b.x = Math.max(36, Math.min(this.worldWidth - 36, b.x + pushX));
          a.y = this.clampY(a.y - pushY);
          b.y = this.clampY(b.y + pushY);
        }
      }
    }

    // Smooth camera tracking
    const targetCam = this.computeTargetCameraX();
    this.cameraX += (targetCam - this.cameraX) * Math.min(1, dt * 4.5);

    // Update projectiles
    for (const p of this.projectiles) {
      if (!p.alive) continue;
      const dx = p.tx - p.x;
      const dy = p.ty - p.y;
      const dist = Math.hypot(dx, dy);
      const step = p.speed * dt;
      if (dist <= step + 8) {
        p.alive = false;
        const targets = aliveUnits.filter((u) => u.team !== p.team && u.hp > 0);
        if (p.aoeRadius) {
          this.shockwaves.push({
            x: p.tx,
            y: p.ty + 18,
            radius: 6,
            maxRadius: p.aoeRadius,
            color: p.color,
            life: 0.28,
            maxLife: 0.28,
          });
          for (const t of targets) {
            if (Math.hypot(t.x - p.tx, t.y - p.ty) <= p.aoeRadius) {
              const dmg = Math.max(4, Math.round(p.damage - t.def * 0.35));
              t.hp = Math.max(0, t.hp - dmg);
              t.hitFlash = 0.14;
              if (t.hp <= 0) t.deathTimer = 0.55;
              if (p.team === 'ally') this.totalDamageDealt += dmg;
              this.texts.push({
                x: t.x,
                y: t.y - 44,
                text: `-${dmg}`,
                color: '#fdba74',
                life: 0.7,
                maxLife: 0.7,
              });
            }
          }
        } else {
          let hit: BattleUnit | null = null;
          let bestD = 58;
          for (const t of targets) {
            const d = Math.hypot(t.x - p.tx, t.y - p.ty);
            if (d < bestD) {
              bestD = d;
              hit = t;
            }
          }
          if (hit) {
            const dmg = Math.max(4, Math.round(p.damage - hit.def * 0.4));
            hit.hp = Math.max(0, hit.hp - dmg);
            hit.hitFlash = 0.14;
            if (hit.hp <= 0) hit.deathTimer = 0.55;
            if (p.team === 'ally') this.totalDamageDealt += dmg;
            this.texts.push({
              x: hit.x,
              y: hit.y - 44,
              text: `-${dmg}`,
              color: p.team === 'ally' ? '#ffffff' : '#f87171',
              life: 0.7,
              maxLife: 0.7,
            });
          }
        }
      } else {
        p.x += (dx / dist) * step;
        p.y += (dy / dist) * step;
      }
    }
    this.projectiles = this.projectiles.filter((p) => p.alive);

    // Update floating texts, shockwaves, slashes
    for (const txt of this.texts) {
      txt.y -= 28 * dt;
      txt.life -= dt;
    }
    this.texts = this.texts.filter((t) => t.life > 0);

    for (const sw of this.shockwaves) {
      sw.life -= dt;
      const progress = 1 - sw.life / sw.maxLife;
      sw.radius = sw.maxRadius * progress;
    }
    this.shockwaves = this.shockwaves.filter((s) => s.life > 0);

    for (const sl of this.slashes) {
      sl.life -= dt;
    }
    this.slashes = this.slashes.filter((s) => s.life > 0);

    for (const pt of this.particles) {
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      if (pt.kind === 'spark') {
        pt.vy += 180 * dt;
      } else {
        pt.size += 5 * dt;
      }
      pt.life -= dt;
    }
    this.particles = this.particles.filter((p) => p.life > 0);

    // Check battle end
    const alliesAlive = this.units.filter((u) => u.team === 'ally' && u.hp > 0).length;
    const enemiesAlive = this.units.filter((u) => u.team === 'enemy' && u.hp > 0).length;

    if (alliesAlive === 0 || enemiesAlive === 0) {
      this.finished = true;
      const victory = enemiesAlive === 0 && alliesAlive > 0;
      const critTriggered =
        victory &&
        this.playerState.systemTalent === 'plunder_x10' &&
        Math.random() < 0.5;
      const critMult = critTriggered ? 2.5 : 1;
      const tavernExpMult = 1 + (this.playerState.buildings.goddess_tavern - 1) * 0.15;
      const passive = getTerritoryPerBattleIncome(this.playerState);
      const territoryCaptured =
        victory && !this.playerState.clearedQuests.includes(this.quest.id);

      this.result = {
        victory,
        quest: this.quest,
        goldEarned: Math.round(
          (victory ? this.quest.rewardGold : this.quest.rewardGold * 0.2) * critMult
        ),
        woodEarned: Math.round(
          (victory ? this.quest.rewardWood : this.quest.rewardWood * 0.25) * critMult
        ),
        crystalEarned: Math.round(
          (victory ? this.quest.rewardCrystal : this.quest.rewardCrystal * 0.2) * critMult
        ),
        expEarned: Math.round(
          (victory ? this.quest.rewardExp : this.quest.rewardExp * 0.25) * tavernExpMult
        ),
        critTriggered,
        territoryCaptured,
        passiveGold: passive.gold,
        passiveWood: passive.wood,
        passiveCrystal: passive.crystal,
        damageDealt: this.totalDamageDealt,
        survivors: alliesAlive,
        durationSec: Math.round(this.elapsedSec),
      };
    }
  }

  getHeroHudList(): HeroHudInfo[] {
    return this.units
      .filter((u) => u.team === 'ally' && u.isHero && u.heroId)
      .map((u) => {
        const t = HERO_TEMPLATES[u.heroId!];
        return {
          heroId: u.heroId!,
          name: t.name,
          portrait: t.portrait,
          hp: u.hp,
          maxHp: u.maxHp,
          skillProgress: u.skillCooldown > 0 ? u.skillTimer / u.skillCooldown : 0,
          skillReady: u.hp > 0 && u.skillTimer >= u.skillCooldown,
          skillName: t.skillName,
          alive: u.hp > 0,
        };
      });
  }

  render(ctx: CanvasRenderingContext2D) {
    ctx.clearRect(0, 0, this.viewWidth, this.viewHeight);
    this.drawBackground(ctx);

    ctx.save();
    ctx.translate(-this.cameraX, 0);

    // Shockwaves on ground
    for (const sw of this.shockwaves) {
      const alpha = Math.max(0, sw.life / sw.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha * 0.78;
      ctx.strokeStyle = sw.color;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.ellipse(sw.x, sw.y, sw.radius, sw.radius * 0.42, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Ground dust puffs (behind units)
    for (const pt of this.particles) {
      if (pt.kind !== 'dust') continue;
      ctx.save();
      ctx.globalAlpha = Math.max(0, (pt.life / pt.maxLife) * 0.55);
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Depth sort visible units (alive + dying) by Y
    const visibleUnits = this.units
      .filter((u) => u.hp > 0 || u.deathTimer > 0)
      .sort((a, b) => a.y - b.y);

    for (const u of visibleUnits) {
      if (u.x < this.cameraX - 110 || u.x > this.cameraX + this.viewWidth + 110) continue;
      this.drawUnit(ctx, u);
    }

    // Melee slash VFX
    for (const sl of this.slashes) {
      const progress = 1 - sl.life / sl.maxLife;
      ctx.save();
      ctx.translate(sl.x, sl.y);
      ctx.scale(sl.facing, 1);
      ctx.globalAlpha = (1 - progress) * 0.85;
      ctx.strokeStyle = sl.color;
      ctx.lineWidth = 4 * (1 - progress * 0.5);
      ctx.beginPath();
      ctx.arc(0, 0, sl.radius, -Math.PI * 0.45, Math.PI * 0.35);
      ctx.stroke();
      ctx.restore();
    }

    // Hit spark particles (in front of units)
    for (const pt of this.particles) {
      if (pt.kind !== 'spark') continue;
      ctx.save();
      ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Projectiles
    for (const p of this.projectiles) {
      ctx.save();
      const angle = Math.atan2(p.ty - p.y, p.tx - p.x);
      ctx.translate(p.x, p.y);
      ctx.rotate(angle);
      if (p.kind === 'fireball' || p.kind === 'shadow_bolt') {
        ctx.fillStyle = p.color;
        ctx.shadowColor = p.color;
        ctx.shadowBlur = 12;
        ctx.beginPath();
        ctx.arc(0, 0, p.kind === 'fireball' ? 7 : 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fef08a';
        ctx.beginPath();
        ctx.arc(2, 0, 3, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = p.kind === 'wind_arrow' ? 3 : 2;
        ctx.beginPath();
        ctx.moveTo(-13, 0);
        ctx.lineTo(10, 0);
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.moveTo(13, 0);
        ctx.lineTo(6, -3);
        ctx.lineTo(6, 3);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    // Floating texts
    for (const t of this.texts) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, t.life / t.maxLife);
      ctx.font = t.big ? 'bold 18px sans-serif' : 'bold 13px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#000000';
      ctx.fillText(t.text, t.x + 1, t.y + 1);
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, t.x, t.y);
      ctx.restore();
    }

    ctx.restore();

    // Battlefield mini-radar at top center
    this.drawMiniRadar(ctx);

    // Skill Cut-in Banner
    if (this.cutIn) {
      this.drawCutIn(ctx, this.cutIn);
    }
  }

  private drawBackground(ctx: CanvasRenderingContext2D) {
    const theme = this.quest.arenaTheme;
    const skyGrad = ctx.createLinearGradient(0, 0, 0, this.groundTop);
    if (theme === 'plains') {
      skyGrad.addColorStop(0, '#0f172a');
      skyGrad.addColorStop(1, '#334155');
    } else if (theme === 'ruins') {
      skyGrad.addColorStop(0, '#1e1b4b');
      skyGrad.addColorStop(1, '#4c1d95');
    } else {
      skyGrad.addColorStop(0, '#2a0a0a');
      skyGrad.addColorStop(1, '#7c2d12');
    }
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, this.viewWidth, this.groundTop);

    // Parallax distant hills
    const parallax = -this.cameraX * 0.35;
    ctx.fillStyle = theme === 'volcano' ? '#450a0a' : theme === 'ruins' ? '#2e1065' : '#1e293b';
    ctx.beginPath();
    ctx.moveTo(0, this.groundTop);
    for (let x = -200; x <= this.viewWidth + 400; x += 180) {
      const h = 128 + Math.sin(x * 0.015) * 32;
      ctx.lineTo(x + (parallax % 180), h);
    }
    ctx.lineTo(this.viewWidth, this.groundTop);
    ctx.closePath();
    ctx.fill();

    // Ground plane
    const groundGrad = ctx.createLinearGradient(0, this.groundTop, 0, this.viewHeight);
    if (theme === 'plains') {
      groundGrad.addColorStop(0, '#365314');
      groundGrad.addColorStop(1, '#1a2e05');
    } else if (theme === 'ruins') {
      groundGrad.addColorStop(0, '#334155');
      groundGrad.addColorStop(1, '#0f172a');
    } else {
      groundGrad.addColorStop(0, '#451a03');
      groundGrad.addColorStop(1, '#1c1917');
    }
    ctx.fillStyle = groundGrad;
    ctx.fillRect(0, this.groundTop, this.viewWidth, this.viewHeight - this.groundTop);

    // Subtle 3-lane markers & vertical distance stakes (scroll with camera)
    ctx.strokeStyle = 'rgba(255,255,255,0.05)';
    ctx.lineWidth = 1;
    for (const laneY of [295, 375]) {
      ctx.beginPath();
      ctx.moveTo(0, laneY);
      ctx.lineTo(this.viewWidth, laneY);
      ctx.stroke();
    }
    for (let wx = 200; wx < this.worldWidth; wx += 200) {
      const sx = wx - this.cameraX;
      if (sx < -20 || sx > this.viewWidth + 20) continue;
      ctx.strokeStyle = 'rgba(255,255,255,0.035)';
      ctx.beginPath();
      ctx.moveTo(sx, this.groundTop);
      ctx.lineTo(sx, this.viewHeight);
      ctx.stroke();
    }
  }

  private drawUnit(ctx: CanvasRenderingContext2D, u: BattleUnit) {
    const drawSize = u.isBoss ? 104 : u.isHero ? 88 : 64;
    const isDying = u.hp <= 0 && u.deathTimer > 0;
    const deathProgress = isDying ? 1 - u.deathTimer / 0.55 : 0;

    const isWalking = !isDying && u.animState === 'walk' && u.attackAnim <= 0;
    const isAttacking = !isDying && u.attackAnim > 0;
    const isWindup = isAttacking && u.attackAnim > 0.23;
    const isStrike = isAttacking && u.attackAnim <= 0.23;

    // Smooth 60fps skeletal leg & torso angles with D-shaped forward stride ellipse
    let backLegAngle = 0;
    let frontLegAngle = 0;
    let backLegLift = 0;
    let frontLegLift = 0;
    let bodyAngle = 0;
    let bodyBob = 0;
    let breatheScaleY = 1;
    let lungeX = 0;

    if (isWalking) {
      // Canvas +angle is clockwise (foot swings back); -angle is counter-clockwise (foot swings forward)
      const s = Math.sin(u.walkPhase);
      const c = Math.cos(u.walkPhase);
      frontLegAngle = -s * 0.52;
      backLegAngle = s * 0.52;
      // Lift foot while swinging forward (c > 0 for front leg, c < 0 for back leg); plant flat while pushing backward!
      const liftAmp = drawSize * 0.085;
      frontLegLift = c > 0 ? c * liftAmp : 0;
      backLegLift = c < 0 ? -c * liftAmp : 0;
      bodyAngle = 0.08 + Math.abs(s) * 0.025; // forward sprint lean
      bodyBob = Math.abs(s) * 2.0;            // subtle natural stride bob
    } else if (isWindup) {
      frontLegAngle = 0.18;
      backLegAngle = -0.18;
      bodyAngle = -0.16;
      lungeX = -u.facing * 4;
    } else if (isStrike) {
      const strikeT = Math.sin((u.attackAnim / 0.23) * Math.PI);
      frontLegAngle = 0.26;
      backLegAngle = -0.26;
      bodyAngle = 0.22 * strikeT;
      lungeX = u.facing * (u.isHero ? 9 : 6) * strikeT;
    } else if (!isDying) {
      // Idle gentle breathing
      breatheScaleY = 1 + Math.sin(u.animTime * 3.2) * 0.018;
    }

    ctx.save();
    ctx.translate(u.x + lungeX, u.y);
    if (isDying) {
      ctx.globalAlpha = Math.max(0, 1 - deathProgress);
    }

    // Ground shadow
    ctx.fillStyle = 'rgba(0,0,0,0.42)';
    ctx.beginPath();
    ctx.ellipse(0, 3, drawSize * 0.26, drawSize * 0.1, 0, 0, Math.PI * 2);
    ctx.fill();

    // Hero / Boss glowing aura ring
    if ((u.isHero || u.isBoss) && !isDying) {
      ctx.strokeStyle = u.isBoss ? '#ef4444' : u.color;
      ctx.lineWidth = isStrike ? 3.2 : 2.2;
      ctx.beginPath();
      ctx.ellipse(
        0,
        3,
        drawSize * (isStrike ? 0.39 : 0.34),
        drawSize * (isStrike ? 0.15 : 0.13),
        0,
        0,
        Math.PI * 2
      );
      ctx.stroke();
    }

    // 3-Part Skeletal Rig transform
    ctx.save();
    if (isDying) {
      ctx.rotate(-u.facing * deathProgress * 1.4);
    }
    ctx.scale(u.facing, 1);

    const rigImg = this.loadImage(u.sheet);
    const partW = 256;
    const baseTop = -drawSize + 8;
    const baseLeft = -drawSize * 0.5;
    const hipY = baseTop + (189 / 256) * drawSize;

    const drawRigPart = (
      partIdx: number,
      px: number,
      py: number,
      angle: number,
      sy = 1,
      liftY = 0
    ) => {
      ctx.save();
      ctx.translate(px, py - bodyBob - liftY);
      ctx.rotate(angle);
      if (sy !== 1) ctx.scale(1, sy);
      ctx.drawImage(
        rigImg,
        partIdx * partW,
        0,
        partW,
        partW,
        baseLeft - px,
        baseTop - py,
        drawSize,
        drawSize
      );
      ctx.restore();
    };

    if (rigImg.complete && rigImg.naturalWidth >= partW * 3) {
      if (u.hitFlash > 0) {
        ctx.filter = 'brightness(2.2) contrast(1.1)';
      }

      // Hero strike motion afterimage ghost
      if (u.isHero && isStrike && !isDying) {
        ctx.save();
        ctx.globalAlpha = 0.25;
        ctx.translate(-8, 0);
        drawRigPart(0, 0, hipY, bodyAngle * 0.6, 1, 0);
        ctx.restore();
      }

      // 1. Back leg (pivots from rear hip, genuinely lifts when swinging forward)
      drawRigPart(1, -drawSize * 0.04, hipY, backLegAngle, 1, backLegLift);
      // 2. Front leg (pivots from front hip, genuinely lifts when swinging forward)
      drawRigPart(2, drawSize * 0.04, hipY, frontLegAngle, 1, frontLegLift);
      // 3. Upper body + head + weapon (pivots smoothly from waist/hip)
      drawRigPart(0, 0, hipY, bodyAngle, breatheScaleY, 0);

      ctx.filter = 'none';
    } else {
      const img = this.loadImage(u.sprite);
      if (img.complete && img.naturalWidth > 0) {
        ctx.drawImage(img, baseLeft, baseTop - bodyBob, drawSize, drawSize);
      } else {
        ctx.fillStyle = u.color;
        ctx.beginPath();
        ctx.arc(0, -24, 16, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();

    // HP bar (show for heroes/bosses always, and for damaged soldiers)
    if (!isDying && (u.isHero || u.isBoss || u.hp < u.maxHp)) {
      const barW = u.isBoss ? 54 : u.isHero ? 46 : 30;
      const barH = u.isHero || u.isBoss ? 5 : 3.5;
      const barY = -drawSize + 2;
      const ratio = Math.max(0, u.hp / u.maxHp);

      ctx.fillStyle = 'rgba(15,23,42,0.88)';
      ctx.fillRect(-barW / 2 - 1, barY - 1, barW + 2, barH + 2);
      ctx.fillStyle =
        u.team === 'ally' ? (u.isHero ? '#fbbf24' : '#22c55e') : '#ef4444';
      ctx.fillRect(-barW / 2, barY, barW * ratio, barH);

      if (u.isHero || u.isBoss) {
        ctx.font = 'bold 11px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#000000';
        ctx.fillText(u.name, 1, barY - 4);
        ctx.fillStyle = u.isBoss ? '#fca5a5' : '#fef08a';
        ctx.fillText(u.name, 0, barY - 5);
      }
    }

    ctx.restore();
  }

  private drawMiniRadar(ctx: CanvasRenderingContext2D) {
    const rw = 260;
    const rh = 18;
    const rx = (this.viewWidth - rw) / 2;
    const ry = 10;

    ctx.save();
    ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(rx, ry, rw, rh, 9);
    ctx.fill();
    ctx.stroke();

    // Viewport box
    const vx = rx + (this.cameraX / this.worldWidth) * rw;
    const vw = (this.viewWidth / this.worldWidth) * rw;
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(vx, ry + 2, vw, rh - 4);

    for (const u of this.units) {
      if (u.hp <= 0) continue;
      const px = rx + (u.x / this.worldWidth) * rw;
      const py = ry + 3 + ((u.y - this.groundTop) / (this.groundBottom - this.groundTop)) * (rh - 6);
      ctx.fillStyle = u.team === 'ally' ? (u.isHero ? '#fbbf24' : '#38bdf8') : u.isBoss ? '#f43f5e' : '#ef4444';
      ctx.beginPath();
      ctx.arc(px, py, u.isHero || u.isBoss ? 2.6 : 1.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawCutIn(ctx: CanvasRenderingContext2D, cutIn: SkillCutIn) {
    const alpha = Math.min(1, cutIn.timer * 2.5);
    ctx.save();
    ctx.globalAlpha = alpha;

    const grad = ctx.createLinearGradient(0, 36, this.viewWidth, 128);
    grad.addColorStop(0, 'rgba(15,23,42,0.94)');
    grad.addColorStop(0.55, 'rgba(15,23,42,0.85)');
    grad.addColorStop(1, 'rgba(15,23,42,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 36, this.viewWidth, 92);

    ctx.strokeStyle = cutIn.color;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(0, 36);
    ctx.lineTo(this.viewWidth * 0.72, 36);
    ctx.moveTo(0, 128);
    ctx.lineTo(this.viewWidth * 0.72, 128);
    ctx.stroke();

    const img = this.loadImage(cutIn.portrait);
    if (img.complete && img.naturalWidth > 0) {
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(22, 42, 78, 80, 10);
      ctx.clip();
      ctx.drawImage(img, 22, 38, 78, 104);
      ctx.restore();
    }

    ctx.fillStyle = cutIn.color;
    ctx.font = 'bold 14px sans-serif';
    ctx.fillText(`★ ${cutIn.heroName} 奧義發動 ★`, 116, 68);

    ctx.fillStyle = '#ffffff';
    ctx.font = '900 28px sans-serif';
    ctx.fillText(cutIn.skillName, 116, 106);

    ctx.restore();
  }
}
