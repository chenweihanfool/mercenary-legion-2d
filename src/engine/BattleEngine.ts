import { HERO_TEMPLATES, SOLDIER_TEMPLATES, getHeroStats } from '../data/gameData';
import { BattleResult, HeroClass, PlayerState, Quest, SoldierType } from '../types/game';

export interface BattleUnit {
  uid: string;
  team: 'ally' | 'enemy';
  name: string;
  isHero: boolean;
  isBoss?: boolean;
  heroId?: string;
  heroClass?: HeroClass;
  soldierType?: SoldierType;
  x: number;
  y: number;
  vx: number;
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
  kind: 'arrow' | 'fireball' | 'wind_arrow';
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

export class BattleEngine {
  readonly width = 1040;
  readonly height = 500;
  readonly groundTop = 215;
  readonly groundBottom = 455;

  units: BattleUnit[] = [];
  projectiles: Projectile[] = [];
  texts: FloatingText[] = [];
  shockwaves: Shockwave[] = [];
  cutIn: SkillCutIn | null = null;

  quest: Quest;
  autoSkill = true;
  speedMultiplier = 1;
  elapsedSec = 0;
  totalDamageDealt = 0;
  finished = false;
  result: BattleResult | null = null;

  private portraitImages: Record<string, HTMLImageElement> = {};
  private uidCounter = 0;

  constructor(player: PlayerState, quest: Quest) {
    this.quest = quest;
    this.spawnAllies(player);
    this.spawnEnemies(quest);
  }

  private nextId(prefix: string): string {
    this.uidCounter += 1;
    return `${prefix}_${this.uidCounter}`;
  }

  private loadPortrait(src: string): HTMLImageElement {
    if (!this.portraitImages[src]) {
      const img = new Image();
      img.src = src;
      this.portraitImages[src] = img;
    }
    return this.portraitImages[src];
  }

  private spawnAllies(player: PlayerState) {
    const deployedHeroes = player.heroes.filter((h) => h.deployed);
    deployedHeroes.forEach((h, idx) => {
      const t = HERO_TEMPLATES[h.id];
      const stats = getHeroStats(h.id, h.level);
      this.loadPortrait(t.portrait);
      const isFront = t.heroClass === 'vanguard';
      const x = isFront ? 195 : 95;
      const y = 265 + idx * 62 + (idx % 2) * 10;

      this.units.push({
        uid: this.nextId('ally_hero'),
        team: 'ally',
        name: t.name,
        isHero: true,
        heroId: h.id,
        heroClass: t.heroClass,
        x,
        y: Math.min(this.groundBottom - 20, Math.max(this.groundTop + 20, y)),
        vx: 0,
        hp: stats.hp,
        maxHp: stats.hp,
        atk: stats.atk,
        def: stats.def,
        attackRange: t.attackRange,
        moveSpeed: t.moveSpeed,
        attackCooldown: t.attackCooldown,
        attackTimer: 0.2 * idx,
        skillCooldown: t.skillCooldown,
        skillTimer: t.skillCooldown * 0.45,
        color: t.accentColor,
        walkPhase: idx * 1.1,
        hitFlash: 0,
        attackAnim: 0,
        facing: 1,
      });
    });

    const soldierTypes: SoldierType[] = ['shield', 'spear', 'archer'];
    let spawnIndex = 0;
    for (const type of soldierTypes) {
      const count = player.soldiers[type];
      const t = SOLDIER_TEMPLATES[type];
      for (let i = 0; i < count; i++) {
        const baseX = type === 'shield' ? 165 : type === 'spear' ? 130 : 75;
        const laneY = this.groundTop + 28 + ((spawnIndex * 43) % (this.groundBottom - this.groundTop - 50));
        this.units.push({
          uid: this.nextId('ally_sol'),
          team: 'ally',
          name: t.name,
          isHero: false,
          soldierType: type,
          x: baseX - (i % 3) * 22,
          y: laneY,
          vx: 0,
          hp: t.hp,
          maxHp: t.hp,
          atk: t.atk,
          def: t.def,
          attackRange: t.attackRange,
          moveSpeed: t.moveSpeed,
          attackCooldown: t.attackCooldown,
          attackTimer: Math.random() * 0.4,
          skillCooldown: 0,
          skillTimer: 0,
          color: t.color,
          walkPhase: Math.random() * Math.PI * 2,
          hitFlash: 0,
          attackAnim: 0,
          facing: 1,
        });
        spawnIndex += 1;
      }
    }
  }

  private spawnEnemies(quest: Quest) {
    let idx = 0;
    for (const wave of quest.waves) {
      for (let i = 0; i < wave.count; i++) {
        const isRanged = wave.attackRange > 100;
        const baseX = wave.isBoss ? 920 : isRanged ? 945 : 855;
        const laneY =
          this.groundTop + 30 + ((idx * 47) % (this.groundBottom - this.groundTop - 54));

        this.units.push({
          uid: this.nextId('enemy'),
          team: 'enemy',
          name: wave.unitName,
          isHero: Boolean(wave.isBoss),
          isBoss: wave.isBoss,
          heroClass: wave.heroClass,
          soldierType: wave.soldierType,
          x: baseX + (i % 3) * 24,
          y: laneY,
          vx: 0,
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
      timer: 1.5,
    };

    const enemies = this.units.filter((u) => u.team === 'enemy' && u.hp > 0);

    if (hero.heroId === 'valkyrie') {
      // AoE stun/knockback in front + self heal
      const heal = Math.round(hero.maxHp * 0.2);
      hero.hp = Math.min(hero.maxHp, hero.hp + heal);
      this.texts.push({
        x: hero.x,
        y: hero.y - 46,
        text: `+${heal}`,
        color: '#4ade80',
        life: 0.9,
        maxLife: 0.9,
        big: true,
      });
      this.shockwaves.push({
        x: hero.x + 35,
        y: hero.y,
        radius: 12,
        maxRadius: 155,
        color: '#fb7185',
        life: 0.45,
        maxLife: 0.45,
      });

      for (const e of enemies) {
        const dist = Math.hypot(e.x - hero.x, e.y - hero.y);
        if (dist <= 165) {
          this.applyDamage(hero, e, hero.atk * 2.4, true);
          e.x = Math.min(this.width - 30, e.x + 42);
        }
      }
    } else if (hero.heroId === 'mage') {
      // Meteor shower on enemy cluster
      const target = this.findNearestEnemy(hero) || enemies[0];
      const cx = target ? target.x : hero.x + 220;
      const cy = target ? target.y : hero.y;
      this.shockwaves.push({
        x: cx,
        y: cy,
        radius: 15,
        maxRadius: 175,
        color: '#f97316',
        life: 0.55,
        maxLife: 0.55,
      });
      for (const e of enemies) {
        if (Math.hypot(e.x - cx, e.y - cy) <= 180) {
          this.applyDamage(hero, e, hero.atk * 2.9, true);
        }
      }
    } else if (hero.heroId === 'archer') {
      // 5 rapid wind arrows at up to 5 enemies
      const sorted = [...enemies].sort(
        (a, b) => Math.hypot(a.x - hero.x, a.y - hero.y) - Math.hypot(b.x - hero.x, b.y - hero.y)
      );
      for (let i = 0; i < 5; i++) {
        const target = sorted[i % Math.max(1, sorted.length)];
        if (!target) break;
        this.projectiles.push({
          x: hero.x + 18,
          y: hero.y - 16 + (i - 2) * 8,
          tx: target.x,
          ty: target.y - 12,
          speed: 540,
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
      const d = Math.hypot(other.x - unit.x, other.y - unit.y);
      if (d < bestDist) {
        bestDist = d;
        best = other;
      }
    }
    return best;
  }

  private applyDamage(attacker: BattleUnit, target: BattleUnit, rawDmg: number, isSkill = false) {
    const dmg = Math.max(4, Math.round(rawDmg - target.def * 0.45));
    target.hp = Math.max(0, target.hp - dmg);
    target.hitFlash = 0.16;
    if (attacker.team === 'ally') {
      this.totalDamageDealt += dmg;
    }
    this.texts.push({
      x: target.x + (Math.random() - 0.5) * 16,
      y: target.y - 38,
      text: isSkill ? `-${dmg}!` : `-${dmg}`,
      color: isSkill ? '#fde047' : attacker.team === 'ally' ? '#ffffff' : '#f87171',
      life: 0.75,
      maxLife: 0.75,
      big: isSkill,
    });
  }

  update(rawDt: number) {
    if (this.finished) return;
    const dt = Math.min(0.05, rawDt) * this.speedMultiplier;
    this.elapsedSec += dt;

    if (this.cutIn) {
      this.cutIn.timer -= dt;
      if (this.cutIn.timer <= 0) this.cutIn = null;
    }

    // Update units
    for (const u of this.units) {
      if (u.hp <= 0) continue;
      u.hitFlash = Math.max(0, u.hitFlash - dt);
      u.attackAnim = Math.max(0, u.attackAnim - dt);
      u.attackTimer += dt;

      if (u.isHero && u.skillCooldown > 0) {
        u.skillTimer = Math.min(u.skillCooldown, u.skillTimer + dt);
        if (u.team === 'ally' && this.autoSkill && u.skillTimer >= u.skillCooldown) {
          this.castHeroSkill(u);
        } else if (u.team === 'enemy' && u.isBoss && u.skillTimer >= u.skillCooldown) {
          // Boss AoE cleave
          u.skillTimer = 0;
          u.attackAnim = 0.4;
          this.shockwaves.push({
            x: u.x,
            y: u.y,
            radius: 10,
            maxRadius: 120,
            color: '#ef4444',
            life: 0.4,
            maxLife: 0.4,
          });
          for (const ally of this.units) {
            if (ally.team === 'ally' && ally.hp > 0 && Math.hypot(ally.x - u.x, ally.y - u.y) <= 130) {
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
        u.y += ny * u.moveSpeed * 0.55 * dt;
        u.y = Math.max(this.groundTop + 16, Math.min(this.groundBottom - 16, u.y));
        u.walkPhase += dt * 9;
      } else if (u.attackTimer >= u.attackCooldown) {
        u.attackTimer = 0;
        u.attackAnim = 0.25;
        const isRanged = u.attackRange > 100;
        if (isRanged) {
          const isFire = u.heroClass === 'mage' || u.color === '#f43f5e';
          this.projectiles.push({
            x: u.x + u.facing * 16,
            y: u.y - 16,
            tx: target.x,
            ty: target.y - 14,
            speed: isFire ? 380 : 460,
            team: u.team,
            damage: u.atk,
            kind: isFire ? 'fireball' : 'arrow',
            color: isFire ? '#fb923c' : '#86efac',
            aoeRadius: isFire && u.isHero ? 58 : undefined,
            alive: true,
          });
        } else {
          this.applyDamage(u, target, u.atk);
        }
      }
    }

    // Update projectiles
    for (const p of this.projectiles) {
      if (!p.alive) continue;
      const dx = p.tx - p.x;
      const dy = p.ty - p.y;
      const dist = Math.hypot(dx, dy);
      const step = p.speed * dt;
      if (dist <= step + 8) {
        p.alive = false;
        const targets = this.units.filter((u) => u.team !== p.team && u.hp > 0);
        if (p.aoeRadius) {
          this.shockwaves.push({
            x: p.tx,
            y: p.ty,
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
              if (p.team === 'ally') this.totalDamageDealt += dmg;
              this.texts.push({
                x: t.x,
                y: t.y - 34,
                text: `-${dmg}`,
                color: '#fdba74',
                life: 0.7,
                maxLife: 0.7,
              });
            }
          }
        } else {
          let hit: BattleUnit | null = null;
          let bestD = 55;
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
            if (p.team === 'ally') this.totalDamageDealt += dmg;
            this.texts.push({
              x: hit.x,
              y: hit.y - 34,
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

    // Update floating texts & shockwaves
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

    // Check battle end
    const alliesAlive = this.units.filter((u) => u.team === 'ally' && u.hp > 0).length;
    const enemiesAlive = this.units.filter((u) => u.team === 'enemy' && u.hp > 0).length;

    if (alliesAlive === 0 || enemiesAlive === 0) {
      this.finished = true;
      const victory = enemiesAlive === 0 && alliesAlive > 0;
      this.result = {
        victory,
        quest: this.quest,
        goldEarned: victory ? this.quest.rewardGold : Math.round(this.quest.rewardGold * 0.2),
        expEarned: victory ? this.quest.rewardExp : Math.round(this.quest.rewardExp * 0.25),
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
    ctx.clearRect(0, 0, this.width, this.height);
    this.drawBackground(ctx);

    // Shockwaves on ground
    for (const sw of this.shockwaves) {
      const alpha = Math.max(0, sw.life / sw.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha * 0.75;
      ctx.strokeStyle = sw.color;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.ellipse(sw.x, sw.y, sw.radius, sw.radius * 0.45, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Depth sort alive units by Y
    const sortedUnits = this.units
      .filter((u) => u.hp > 0)
      .sort((a, b) => a.y - b.y);

    for (const u of sortedUnits) {
      this.drawUnit(ctx, u);
    }

    // Projectiles
    for (const p of this.projectiles) {
      ctx.save();
      const angle = Math.atan2(p.ty - p.y, p.tx - p.x);
      ctx.translate(p.x, p.y);
      ctx.rotate(angle);
      if (p.kind === 'fireball') {
        ctx.fillStyle = '#f97316';
        ctx.shadowColor = '#fb923c';
        ctx.shadowBlur = 12;
        ctx.beginPath();
        ctx.arc(0, 0, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fef08a';
        ctx.beginPath();
        ctx.arc(2, 0, 3.5, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = p.kind === 'wind_arrow' ? 3 : 2;
        ctx.beginPath();
        ctx.moveTo(-12, 0);
        ctx.lineTo(10, 0);
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.moveTo(12, 0);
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

    // Skill Cut-in Banner
    if (this.cutIn) {
      this.drawCutIn(ctx, this.cutIn);
    }
  }

  private drawBackground(ctx: CanvasRenderingContext2D) {
    const theme = this.quest.arenaTheme;
    const skyGrad = ctx.createLinearGradient(0, 0, 0, this.groundTop);
    if (theme === 'plains') {
      skyGrad.addColorStop(0, '#1e293b');
      skyGrad.addColorStop(1, '#475569');
    } else if (theme === 'ruins') {
      skyGrad.addColorStop(0, '#1e1b4b');
      skyGrad.addColorStop(1, '#4c1d95');
    } else {
      skyGrad.addColorStop(0, '#2a0a0a');
      skyGrad.addColorStop(1, '#7c2d12');
    }
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, this.width, this.groundTop);

    // Distant silhouette hills
    ctx.fillStyle = theme === 'volcano' ? '#450a0a' : theme === 'ruins' ? '#2e1065' : '#334155';
    ctx.beginPath();
    ctx.moveTo(0, this.groundTop);
    ctx.lineTo(140, 145);
    ctx.lineTo(310, 180);
    ctx.lineTo(520, 130);
    ctx.lineTo(740, 175);
    ctx.lineTo(910, 140);
    ctx.lineTo(this.width, 175);
    ctx.lineTo(this.width, this.groundTop);
    ctx.closePath();
    ctx.fill();

    // Ground plane
    const groundGrad = ctx.createLinearGradient(0, this.groundTop, 0, this.height);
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
    ctx.fillRect(0, this.groundTop, this.width, this.height - this.groundTop);

    // Subtle battlefield grid lines
    ctx.strokeStyle = 'rgba(255,255,255,0.04)';
    ctx.lineWidth = 1;
    for (let y = this.groundTop + 40; y < this.height; y += 45) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(this.width, y);
      ctx.stroke();
    }
  }

  private drawUnit(ctx: CanvasRenderingContext2D, u: BattleUnit) {
    const scale = u.isHero ? 1.32 : u.isBoss ? 1.45 : 0.96;
    const bob = Math.sin(u.walkPhase) * 2.5;
    const swing = u.attackAnim > 0 ? Math.sin(u.attackAnim * 18) * 0.55 : 0;

    ctx.save();
    ctx.translate(u.x, u.y);

    // Shadow
    ctx.fillStyle = 'rgba(0,0,0,0.42)';
    ctx.beginPath();
    ctx.ellipse(0, 4, 15 * scale, 6 * scale, 0, 0, Math.PI * 2);
    ctx.fill();

    // Hero aura ring
    if (u.isHero) {
      ctx.strokeStyle = u.color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(0, 4, 19 * scale, 8 * scale, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.save();
    ctx.translate(0, bob);
    ctx.scale(u.facing * scale, scale);

    // Body / Cloak
    ctx.fillStyle = u.hitFlash > 0 ? '#ffffff' : u.color;
    ctx.beginPath();
    ctx.roundRect(-9, -24, 18, 22, 6);
    ctx.fill();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Head
    ctx.fillStyle = u.hitFlash > 0 ? '#ffffff' : '#fde68a';
    ctx.beginPath();
    ctx.arc(0, -31, 8.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Hair / Helmet accent
    ctx.fillStyle = u.team === 'ally' ? (u.isHero ? '#451a03' : '#94a3b8') : '#1e293b';
    ctx.beginPath();
    ctx.arc(0, -33, 8.8, Math.PI, Math.PI * 2);
    ctx.fill();

    // Weapon
    ctx.save();
    ctx.translate(7, -14);
    ctx.rotate(swing);
    if (u.attackRange > 100) {
      // Staff or Bow
      ctx.strokeStyle = u.heroClass === 'mage' ? '#fbbf24' : '#a7f3d0';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(0, 10);
      ctx.lineTo(0, -18);
      ctx.stroke();
      if (u.heroClass === 'mage') {
        ctx.fillStyle = '#ef4444';
        ctx.beginPath();
        ctx.arc(0, -20, 4, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      // Spear or Sword
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(-2, 6);
      ctx.lineTo(14, -18);
      ctx.stroke();
      // Shield if vanguard or shield soldier
      if (u.heroClass === 'vanguard' || u.soldierType === 'shield') {
        ctx.fillStyle = u.isHero ? '#fb7185' : '#38bdf8';
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.roundRect(2, -8, 9, 14, 3);
        ctx.fill();
        ctx.stroke();
      }
    }
    ctx.restore();

    ctx.restore();

    // HP Bar
    const barW = u.isHero ? 42 : 28;
    const barH = u.isHero ? 5 : 4;
    const barY = -46 * scale;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
    ctx.fillRect(-barW / 2, barY, barW, barH);
    const hpRatio = Math.max(0, u.hp / u.maxHp);
    ctx.fillStyle = u.team === 'ally' ? '#22c55e' : '#ef4444';
    ctx.fillRect(-barW / 2, barY, barW * hpRatio, barH);

    // Hero Name Tag
    if (u.isHero) {
      ctx.font = 'bold 11px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fef08a';
      ctx.fillText(u.name, 0, barY - 4);
    }

    ctx.restore();
  }

  private drawCutIn(ctx: CanvasRenderingContext2D, cutIn: SkillCutIn) {
    const alpha = Math.min(1, cutIn.timer * 1.4);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
    ctx.fillRect(0, 28, 340, 86);
    ctx.fillStyle = cutIn.color;
    ctx.fillRect(0, 28, 6, 86);

    const img = this.portraitImages[cutIn.portrait];
    if (img && img.complete) {
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(14, 34, 68, 74, 8);
      ctx.clip();
      ctx.drawImage(img, 14, 30, 68, 96);
      ctx.restore();
    }

    ctx.font = 'bold 13px sans-serif';
    ctx.fillStyle = '#cbd5e1';
    ctx.fillText(`${cutIn.heroName} 發動奧義`, 96, 56);

    ctx.font = 'bold 22px sans-serif';
    ctx.fillStyle = '#fde047';
    ctx.fillText(cutIn.skillName, 96, 88);
    ctx.restore();
  }
}
