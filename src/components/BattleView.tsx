import React, { useEffect, useRef, useState } from 'react';
import { FastForward, LogOut, Sparkles, Swords, Trophy, Skull } from 'lucide-react';
import { BattleEngine, HeroHudInfo } from '../engine/BattleEngine';
import { BattleResult, PlayerState, Quest } from '../types/game';

interface BattleViewProps {
  player: PlayerState;
  quest: Quest;
  onComplete: (result: BattleResult) => void;
  onRetreat: () => void;
}

export const BattleView: React.FC<BattleViewProps> = ({
  player,
  quest,
  onComplete,
  onRetreat,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<BattleEngine | null>(null);

  const [heroHud, setHeroHud] = useState<HeroHudInfo[]>([]);
  const [autoSkill, setAutoSkill] = useState(true);
  const [speed, setSpeed] = useState<1 | 2>(1);
  const [result, setResult] = useState<BattleResult | null>(null);
  const [counts, setCounts] = useState({ allies: 0, enemies: 0 });

  useEffect(() => {
    const engine = new BattleEngine(player, quest);
    engineRef.current = engine;
    setHeroHud(engine.getHeroHudList());
    setResult(null);

    let animId = 0;
    let lastTime = performance.now();
    let hudTimer = 0;

    const loop = (now: number) => {
      const dt = (now - lastTime) / 1000;
      lastTime = now;

      engine.update(dt);
      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          engine.render(ctx);
        }
      }

      hudTimer += dt;
      if (hudTimer >= 0.08 || engine.finished) {
        hudTimer = 0;
        setHeroHud(engine.getHeroHudList());
        const allies = engine.units.filter((u) => u.team === 'ally' && u.hp > 0).length;
        const enemies = engine.units.filter((u) => u.team === 'enemy' && u.hp > 0).length;
        setCounts({ allies, enemies });
      }

      if (engine.finished && engine.result) {
        setResult(engine.result);
        return;
      }

      animId = requestAnimationFrame(loop);
    };

    animId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(animId);
  }, [player, quest]);

  const toggleAutoSkill = () => {
    const next = !autoSkill;
    setAutoSkill(next);
    if (engineRef.current) {
      engineRef.current.autoSkill = next;
    }
  };

  const toggleSpeed = () => {
    const next: 1 | 2 = speed === 1 ? 2 : 1;
    setSpeed(next);
    if (engineRef.current) {
      engineRef.current.speedMultiplier = next;
    }
  };

  const handleCastSkill = (heroId: string) => {
    engineRef.current?.triggerHeroSkill(heroId);
  };

  const handleCastAllSkills = () => {
    engineRef.current?.triggerAllReadySkills();
  };

  const readyCount = heroHud.filter((h) => h.skillReady).length;

  return (
    <div className="battle-container">
      <div className="battle-header">
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Swords size={20} color="#fbbf24" />
            <h2 style={{ fontSize: 18, fontWeight: 800 }}>{quest.title}</h2>
            <span
              style={{
                fontSize: 12,
                padding: '2px 10px',
                borderRadius: 999,
                background: 'rgba(251, 191, 36, 0.16)',
                color: '#fde68a',
              }}
            >
              我方 {counts.allies} vs 敵軍 {counts.enemies}
            </span>
          </div>
          <p style={{ fontSize: 12, color: '#94a3b8', marginTop: 3 }}>{quest.description}</p>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {readyCount > 0 && (
            <button
              className="btn btn-rose"
              onClick={handleCastAllSkills}
              style={{ padding: '8px 12px', fontSize: 13 }}
            >
              <Sparkles size={15} />
              全軍奧義 ({readyCount})
            </button>
          )}
          <button
            className={`btn ${autoSkill ? 'btn-emerald' : 'btn-ghost'}`}
            onClick={toggleAutoSkill}
            style={{ padding: '8px 12px', fontSize: 13 }}
          >
            <Sparkles size={15} />
            自動奧義：{autoSkill ? '開' : '關'}
          </button>
          <button
            className={`btn ${speed === 2 ? 'btn-primary' : 'btn-ghost'}`}
            onClick={toggleSpeed}
            style={{ padding: '8px 12px', fontSize: 13 }}
          >
            <FastForward size={15} />
            {speed}x 速度
          </button>
          <button
            className="btn btn-ghost"
            onClick={onRetreat}
            style={{ padding: '8px 12px', fontSize: 13 }}
          >
            <LogOut size={15} />
            撤退
          </button>
        </div>
      </div>

      <div className="battle-canvas-wrap">
        <canvas
          ref={canvasRef}
          width={1040}
          height={500}
          className="battle-canvas"
        />

        {result && (
          <div className="battle-result-overlay">
            <div className="result-modal">
              <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 10 }}>
                {result.victory ? (
                  <Trophy size={48} color="#fbbf24" />
                ) : (
                  <Skull size={48} color="#f43f5e" />
                )}
              </div>
              <h3
                style={{
                  fontSize: 25,
                  fontWeight: 800,
                  color: result.victory ? '#fde68a' : '#fda4af',
                  marginBottom: 6,
                }}
              >
                {result.victory ? '出征大勝・戰利品滿載！' : '軍團撤退・整軍再戰'}
              </h3>
              <p style={{ fontSize: 13, color: '#94a3b8', marginBottom: 12 }}>
                戰鬥耗時 {result.durationSec} 秒・總輸出傷害 {result.damageDealt.toLocaleString()}
              </p>

              {result.critTriggered && (
                <div
                  style={{
                    marginBottom: 10,
                    padding: '6px 12px',
                    borderRadius: 10,
                    background: 'rgba(245, 158, 11, 0.22)',
                    border: '1px solid #fbbf24',
                    color: '#fde047',
                    fontSize: 13,
                    fontWeight: 800,
                  }}
                >
                  ★ 叮！觸發【神級掠奪暴擊】戰利品資源 2.5 倍！
                </div>
              )}

              {result.territoryCaptured && (
                <div
                  style={{
                    marginBottom: 10,
                    padding: '6px 12px',
                    borderRadius: 10,
                    background: 'rgba(16, 185, 129, 0.2)',
                    border: '1px solid #34d399',
                    color: '#6ee7b7',
                    fontSize: 13,
                    fontWeight: 800,
                  }}
                >
                  🚩 成功插旗佔領【{result.quest.regionName}】！領地稅收永久提升！
                </div>
              )}

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(4, 1fr)',
                  gap: 8,
                  marginBottom: 10,
                  padding: 12,
                  borderRadius: 12,
                  background: 'rgba(30, 41, 59, 0.75)',
                }}
              >
                <div>
                  <div style={{ fontSize: 11, color: '#94a3b8' }}>戰利金幣</div>
                  <div style={{ fontSize: 17, fontWeight: 800, color: '#fbbf24' }}>
                    +{result.goldEarned}
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: 11, color: '#94a3b8' }}>領地建材</div>
                  <div style={{ fontSize: 17, fontWeight: 800, color: '#fdba74' }}>
                    +{result.woodEarned}
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: 11, color: '#94a3b8' }}>魔晶</div>
                  <div style={{ fontSize: 17, fontWeight: 800, color: '#c084fc' }}>
                    +{result.crystalEarned}
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: 11, color: '#94a3b8' }}>英雄經驗</div>
                  <div style={{ fontSize: 17, fontWeight: 800, color: '#34d399' }}>
                    +{result.expEarned}
                  </div>
                </div>
              </div>

              <div
                style={{
                  marginBottom: 18,
                  padding: '8px 12px',
                  borderRadius: 10,
                  background: 'rgba(15, 23, 42, 0.85)',
                  border: '1px solid rgba(148, 163, 184, 0.2)',
                  fontSize: 12,
                  color: '#cbd5e1',
                }}
              >
                🏰 領地每戰自動收菜：
                <span style={{ color: '#fbbf24', fontWeight: 700 }}> +{result.passiveGold}G</span> /
                <span style={{ color: '#fdba74', fontWeight: 700 }}> +{result.passiveWood} 建材</span> /
                <span style={{ color: '#c084fc', fontWeight: 700 }}> +{result.passiveCrystal} 魔晶</span>
              </div>

              <button
                className="btn btn-primary"
                style={{ width: '100%' }}
                onClick={() => onComplete(result)}
              >
                領取戰利品並返回領地
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Hero Skill Bar */}
      <div className="battle-skill-bar">
        {heroHud.map((h) => (
          <button
            key={h.heroId}
            className={`skill-card-btn ${h.skillReady ? 'ready' : ''}`}
            disabled={!h.alive || !h.skillReady}
            onClick={() => handleCastSkill(h.heroId)}
          >
            <img src={h.portrait} alt={h.name} className="skill-avatar" />
            <div style={{ flex: 1 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                <span style={{ fontWeight: 800, fontSize: 14 }}>{h.name}</span>
                <span style={{ fontSize: 12, color: h.skillReady ? '#fbbf24' : '#94a3b8' }}>
                  {!h.alive ? '已陣亡' : h.skillReady ? '點擊發動奧義！' : h.skillName}
                </span>
              </div>
              <div className="progress-track" style={{ marginBottom: 5 }}>
                <div
                  className="progress-fill"
                  style={{
                    width: `${Math.max(0, (h.hp / h.maxHp) * 100)}%`,
                    background: '#22c55e',
                  }}
                />
              </div>
              <div className="progress-track" style={{ height: 5 }}>
                <div
                  className="progress-fill"
                  style={{
                    width: `${Math.min(100, h.skillProgress * 100)}%`,
                    background: '#fbbf24',
                  }}
                />
              </div>
            </div>
          </button>
        ))}
      </div>
    </div>
  );
};
