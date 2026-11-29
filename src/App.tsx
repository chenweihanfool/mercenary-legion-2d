import { useEffect, useState } from 'react';
import {
  Coins,
  Crown,
  ScrollText,
  Shield,
  Sparkles,
  Swords,
  Users,
  CheckCircle2,
  Plus,
  Minus,
  RotateCcw,
  ArrowUpCircle,
} from 'lucide-react';
import {
  HERO_TEMPLATES,
  INITIAL_PLAYER_STATE,
  QUESTS,
  SOLDIER_TEMPLATES,
  calculateSquadPower,
  expToNextLevel,
  getHeroStats,
} from './data/gameData';
import { BattleResult, PlayerState, Quest, SoldierType } from './types/game';
import { BattleView } from './components/BattleView';

const STORAGE_KEY = 'mercenary_legion_save_v1';

type Tab = 'quests' | 'heroes' | 'barracks';

export function App() {
  const [player, setPlayer] = useState<PlayerState>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        return JSON.parse(saved) as PlayerState;
      }
    } catch {
      // ignore storage errors
    }
    return INITIAL_PLAYER_STATE;
  });

  const [tab, setTab] = useState<Tab>('quests');
  const [activeQuest, setActiveQuest] = useState<Quest | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(player));
    } catch {
      // ignore
    }
  }, [player]);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2600);
  };

  const totalSoldiers =
    player.soldiers.shield + player.soldiers.spear + player.soldiers.archer;
  const squadPower = calculateSquadPower(player);

  const handleRecruitHero = (heroId: string) => {
    const t = HERO_TEMPLATES[heroId];
    if (player.gold < t.recruitCost) {
      showToast('金幣不足，先去接委託賺取賞金吧！');
      return;
    }
    setPlayer((prev) => ({
      ...prev,
      gold: prev.gold - t.recruitCost,
      heroes: [...prev.heroes, { id: heroId, level: 1, exp: 0, deployed: true }],
    }));
    showToast(`成功招募「${t.name}」加入女神戰隊！`);
  };

  const handleToggleDeploy = (heroId: string) => {
    const deployedCount = player.heroes.filter((h) => h.deployed).length;
    const target = player.heroes.find((h) => h.id === heroId);
    if (!target) return;
    if (target.deployed && deployedCount <= 1) {
      showToast('至少必須保留一名英雄出戰！');
      return;
    }
    setPlayer((prev) => ({
      ...prev,
      heroes: prev.heroes.map((h) =>
        h.id === heroId ? { ...h, deployed: !h.deployed } : h
      ),
    }));
  };

  const handleTrainHero = (heroId: string) => {
    const owned = player.heroes.find((h) => h.id === heroId);
    if (!owned) return;
    const cost = 70 + owned.level * 45;
    if (player.gold < cost) {
      showToast(`強化訓練需要 ${cost} 金幣！`);
      return;
    }
    setPlayer((prev) => ({
      ...prev,
      gold: prev.gold - cost,
      heroes: prev.heroes.map((h) =>
        h.id === heroId ? { ...h, level: h.level + 1 } : h
      ),
    }));
    showToast(`${HERO_TEMPLATES[heroId].name} 升級至 Lv.${owned.level + 1}！`);
  };

  const handleHireSoldier = (type: SoldierType, delta: 1 | -1) => {
    const t = SOLDIER_TEMPLATES[type];
    if (delta === 1) {
      if (totalSoldiers >= player.maxSquadSoldiers) {
        showToast('已達軍團兵力上限，請先擴編軍團！');
        return;
      }
      if (player.gold < t.hireCost) {
        showToast('金幣不足！');
        return;
      }
      setPlayer((prev) => ({
        ...prev,
        gold: prev.gold - t.hireCost,
        soldiers: { ...prev.soldiers, [type]: prev.soldiers[type] + 1 },
      }));
    } else {
      if (player.soldiers[type] <= 0) return;
      setPlayer((prev) => ({
        ...prev,
        gold: prev.gold + Math.floor(t.hireCost * 0.5),
        soldiers: { ...prev.soldiers, [type]: prev.soldiers[type] - 1 },
      }));
    }
  };

  const expandCost = 140 + (player.maxSquadSoldiers - 8) * 55;
  const handleExpandArmy = () => {
    if (player.gold < expandCost) {
      showToast(`擴編需要 ${expandCost} 金幣！`);
      return;
    }
    setPlayer((prev) => ({
      ...prev,
      gold: prev.gold - expandCost,
      maxSquadSoldiers: prev.maxSquadSoldiers + 2,
    }));
    showToast('軍團編制上限 +2！');
  };

  const handleBattleComplete = (result: BattleResult) => {
    setPlayer((prev) => {
      const updatedHeroes = prev.heroes.map((h) => {
        if (!h.deployed) return h;
        let exp = h.exp + result.expEarned;
        let level = h.level;
        while (exp >= expToNextLevel(level)) {
          exp -= expToNextLevel(level);
          level += 1;
        }
        return { ...h, level, exp };
      });

      const cleared =
        result.victory && !prev.clearedQuests.includes(result.quest.id)
          ? [...prev.clearedQuests, result.quest.id]
          : prev.clearedQuests;

      return {
        ...prev,
        gold: prev.gold + result.goldEarned,
        reputation: prev.reputation + (result.victory ? 25 : 5),
        clearedQuests: cleared,
        heroes: updatedHeroes,
      };
    });
    setActiveQuest(null);
    showToast(
      result.victory
        ? `委託勝利！獲得 ${result.goldEarned} 金幣與 ${result.expEarned} 經驗`
        : `雖敗猶榮，獲得 ${result.goldEarned} 金幣補償`
    );
  };

  const handleReset = () => {
    if (window.confirm('確定要重置傭兵團存檔，重新開始嗎？')) {
      setPlayer(INITIAL_PLAYER_STATE);
      setActiveQuest(null);
      showToast('存檔已重置');
    }
  };

  return (
    <div className="app-shell">
      {/* Top Bar */}
      <header className="top-bar">
        <div className="brand">
          <div className="brand-badge">女</div>
          <div>
            <h1>女神傭兵團・2D 即時軍團戰記</h1>
            <p>接受委託 → 招募美女英雄與士兵 → 即時軍團對決 → 成長壯大</p>
          </div>
        </div>

        <div className="resource-row">
          <div className="stat-pill">
            <Coins size={16} color="#fbbf24" />
            <span style={{ color: '#fde68a' }}>{player.gold.toLocaleString()} 金幣</span>
          </div>
          <div className="stat-pill">
            <Swords size={16} color="#fb7185" />
            <span>戰力 {squadPower.toLocaleString()}</span>
          </div>
          <div className="stat-pill">
            <Users size={16} color="#38bdf8" />
            <span>
              兵力 {totalSoldiers}/{player.maxSquadSoldiers}
            </span>
          </div>
          <div className="stat-pill">
            <Crown size={16} color="#34d399" />
            <span>聲望 {player.reputation}</span>
          </div>
          <button
            className="btn btn-ghost"
            onClick={handleReset}
            title="重置存檔"
            style={{ padding: '7px 10px' }}
          >
            <RotateCcw size={15} />
          </button>
        </div>
      </header>

      {toast && (
        <div
          style={{
            marginBottom: 14,
            padding: '10px 16px',
            borderRadius: 10,
            background: 'rgba(245, 158, 11, 0.2)',
            border: '1px solid rgba(251, 191, 36, 0.5)',
            color: '#fde68a',
            fontWeight: 700,
            fontSize: 14,
          }}
        >
          {toast}
        </div>
      )}

      {activeQuest ? (
        <BattleView
          player={player}
          quest={activeQuest}
          onComplete={handleBattleComplete}
          onRetreat={() => setActiveQuest(null)}
        />
      ) : (
        <>
          {/* Navigation Tabs */}
          <nav className="nav-tabs">
            <button
              className={`nav-tab ${tab === 'quests' ? 'active' : ''}`}
              onClick={() => setTab('quests')}
            >
              <ScrollText size={17} />
              委託任務板 ({player.clearedQuests.length}/{QUESTS.length})
            </button>
            <button
              className={`nav-tab ${tab === 'heroes' ? 'active' : ''}`}
              onClick={() => setTab('heroes')}
            >
              <Sparkles size={17} />
              女神戰隊 & 酒館 ({player.heroes.length}/3)
            </button>
            <button
              className={`nav-tab ${tab === 'barracks' ? 'active' : ''}`}
              onClick={() => setTab('barracks')}
            >
              <Shield size={17} />
              軍團兵營 ({totalSoldiers}/{player.maxSquadSoldiers})
            </button>
          </nav>

          {/* Tab 1: Quests */}
          {tab === 'quests' && (
            <div className="grid-2">
              {QUESTS.map((q) => {
                const isCleared = player.clearedQuests.includes(q.id);
                const powerOk = squadPower >= q.recommendedPower;
                return (
                  <div
                    key={q.id}
                    className={`card ${isCleared ? '' : 'card-gold'}`}
                  >
                    <div className="card-body">
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: 8,
                        }}
                      >
                        <span
                          style={{
                            fontSize: 12,
                            fontWeight: 800,
                            padding: '3px 10px',
                            borderRadius: 999,
                            background: 'rgba(244, 63, 94, 0.18)',
                            color: '#fda4af',
                          }}
                        >
                          {q.difficulty}・推薦戰力 {q.recommendedPower}
                        </span>
                        {isCleared && (
                          <span
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 4,
                              fontSize: 12,
                              fontWeight: 700,
                              color: '#34d399',
                            }}
                          >
                            <CheckCircle2 size={14} /> 已完成
                          </span>
                        )}
                      </div>

                      <h3 style={{ fontSize: 19, fontWeight: 800 }}>{q.title}</h3>
                      <p style={{ fontSize: 13, color: '#94a3b8', lineHeight: 1.55 }}>
                        委託人：{q.client} — {q.description}
                      </p>

                      <div
                        style={{
                          display: 'flex',
                          flexWrap: 'wrap',
                          gap: 6,
                          marginTop: 2,
                        }}
                      >
                        {q.waves.map((w, idx) => (
                          <span
                            key={idx}
                            style={{
                              fontSize: 12,
                              padding: '3px 8px',
                              borderRadius: 6,
                              background: 'rgba(30, 41, 59, 0.85)',
                              color: w.isBoss ? '#fca5a5' : '#cbd5e1',
                              border: w.isBoss
                                ? '1px solid rgba(239, 68, 68, 0.45)'
                                : '1px solid transparent',
                            }}
                          >
                            {w.unitName} ×{w.count}
                          </span>
                        ))}
                      </div>

                      <div
                        style={{
                          marginTop: 'auto',
                          paddingTop: 10,
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          borderTop: '1px solid rgba(148, 163, 184, 0.14)',
                        }}
                      >
                        <div style={{ fontSize: 13, fontWeight: 700 }}>
                          報酬：
                          <span style={{ color: '#fbbf24' }}>{q.rewardGold} 金幣</span>
                          {' ・ '}
                          <span style={{ color: '#34d399' }}>{q.rewardExp} 經驗</span>
                        </div>
                        <button
                          className={`btn ${powerOk ? 'btn-primary' : 'btn-rose'}`}
                          onClick={() => setActiveQuest(q)}
                        >
                          <Swords size={16} />
                          {powerOk ? '接受委託出擊' : '強行出擊'}
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Tab 2: Heroes & Tavern */}
          {tab === 'heroes' && (
            <div className="grid-3">
              {Object.values(HERO_TEMPLATES).map((t) => {
                const owned = player.heroes.find((h) => h.id === t.id);
                const level = owned ? owned.level : 1;
                const stats = getHeroStats(t.id, level);
                const nextExp = expToNextLevel(level);
                const trainCost = 70 + level * 45;

                return (
                  <div
                    key={t.id}
                    className={`card ${owned?.deployed ? 'card-gold' : ''}`}
                  >
                    <div className="hero-portrait-wrap">
                      <img src={t.portrait} alt={t.name} />
                      <span className="hero-overlay-badge">
                        {owned ? `Lv.${level}` : '酒館待招募'}
                      </span>
                      {owned?.deployed && (
                        <span className="hero-deployed-badge">出戰中</span>
                      )}
                    </div>

                    <div className="card-body">
                      <div>
                        <div style={{ fontSize: 12, color: t.accentColor, fontWeight: 700 }}>
                          {t.title}
                        </div>
                        <h3 style={{ fontSize: 20, fontWeight: 800 }}>{t.name}</h3>
                      </div>

                      <div
                        style={{
                          display: 'grid',
                          gridTemplateColumns: 'repeat(3, 1fr)',
                          gap: 6,
                          padding: 9,
                          borderRadius: 10,
                          background: 'rgba(15, 23, 42, 0.75)',
                          fontSize: 12,
                          textAlign: 'center',
                        }}
                      >
                        <div>
                          <div style={{ color: '#94a3b8' }}>生命</div>
                          <div style={{ fontWeight: 800, color: '#4ade80' }}>{stats.hp}</div>
                        </div>
                        <div>
                          <div style={{ color: '#94a3b8' }}>攻擊</div>
                          <div style={{ fontWeight: 800, color: '#fb7185' }}>{stats.atk}</div>
                        </div>
                        <div>
                          <div style={{ color: '#94a3b8' }}>防禦</div>
                          <div style={{ fontWeight: 800, color: '#38bdf8' }}>{stats.def}</div>
                        </div>
                      </div>

                      <div
                        style={{
                          padding: 10,
                          borderRadius: 10,
                          background: 'rgba(30, 41, 59, 0.55)',
                          fontSize: 12,
                          lineHeight: 1.5,
                        }}
                      >
                        <div style={{ fontWeight: 800, color: '#fde68a', marginBottom: 2 }}>
                          奧義・{t.skillName}
                        </div>
                        <div style={{ color: '#cbd5e1' }}>{t.skillDesc}</div>
                      </div>

                      {owned ? (
                        <>
                          <div>
                            <div
                              style={{
                                display: 'flex',
                                justifyContent: 'space-between',
                                fontSize: 11,
                                color: '#94a3b8',
                                marginBottom: 4,
                              }}
                            >
                              <span>經驗值</span>
                              <span>
                                {owned.exp} / {nextExp}
                              </span>
                            </div>
                            <div className="progress-track">
                              <div
                                className="progress-fill"
                                style={{
                                  width: `${Math.min(100, (owned.exp / nextExp) * 100)}%`,
                                  background: '#34d399',
                                }}
                              />
                            </div>
                          </div>

                          <div style={{ display: 'flex', gap: 8, marginTop: 'auto' }}>
                            <button
                              className="btn btn-primary"
                              style={{ flex: 1 }}
                              onClick={() => handleTrainHero(t.id)}
                            >
                              <ArrowUpCircle size={15} />
                              訓練 ({trainCost}G)
                            </button>
                            <button
                              className={`btn ${owned.deployed ? 'btn-ghost' : 'btn-emerald'}`}
                              onClick={() => handleToggleDeploy(t.id)}
                            >
                              {owned.deployed ? '撤下' : '出戰'}
                            </button>
                          </div>
                        </>
                      ) : (
                        <button
                          className="btn btn-rose"
                          style={{ marginTop: 'auto' }}
                          onClick={() => handleRecruitHero(t.id)}
                        >
                          <Sparkles size={16} />
                          招募加入戰隊 ({t.recruitCost} 金幣)
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Tab 3: Barracks */}
          {tab === 'barracks' && (
            <div>
              <div
                className="card card-gold"
                style={{ marginBottom: 16, padding: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}
              >
                <div>
                  <h3 style={{ fontSize: 17, fontWeight: 800 }}>
                    軍團兵力編制：{totalSoldiers} / {player.maxSquadSoldiers} 人
                  </h3>
                  <p style={{ fontSize: 13, color: '#94a3b8', marginTop: 2 }}>
                    擴編軍團上限能讓你帶領更多士兵衝鋒陷陣，輕鬆壓制高難度委託。
                  </p>
                </div>
                <button className="btn btn-primary" onClick={handleExpandArmy}>
                  <Plus size={16} />
                  擴編軍團上限 +2 ({expandCost} 金幣)
                </button>
              </div>

              <div className="grid-3">
                {(['shield', 'spear', 'archer'] as SoldierType[]).map((type) => {
                  const t = SOLDIER_TEMPLATES[type];
                  const count = player.soldiers[type];
                  return (
                    <div key={type} className="card">
                      <div className="card-body">
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <div>
                            <span
                              style={{
                                fontSize: 12,
                                fontWeight: 700,
                                color: t.color,
                              }}
                            >
                              {t.role}
                            </span>
                            <h3 style={{ fontSize: 19, fontWeight: 800 }}>{t.name}</h3>
                          </div>
                          <div
                            style={{
                              fontSize: 22,
                              fontWeight: 800,
                              color: '#fde68a',
                            }}
                          >
                            ×{count}
                          </div>
                        </div>

                        <div
                          style={{
                            display: 'grid',
                            gridTemplateColumns: 'repeat(3, 1fr)',
                            gap: 6,
                            padding: 9,
                            borderRadius: 10,
                            background: 'rgba(15, 23, 42, 0.75)',
                            fontSize: 12,
                            textAlign: 'center',
                          }}
                        >
                          <div>
                            <div style={{ color: '#94a3b8' }}>生命</div>
                            <div style={{ fontWeight: 800 }}>{t.hp}</div>
                          </div>
                          <div>
                            <div style={{ color: '#94a3b8' }}>攻擊</div>
                            <div style={{ fontWeight: 800 }}>{t.atk}</div>
                          </div>
                          <div>
                            <div style={{ color: '#94a3b8' }}>射程</div>
                            <div style={{ fontWeight: 800 }}>{t.attackRange}</div>
                          </div>
                        </div>

                        <div style={{ display: 'flex', gap: 8, marginTop: 'auto' }}>
                          <button
                            className="btn btn-ghost"
                            disabled={count <= 0}
                            onClick={() => handleHireSoldier(type, -1)}
                          >
                            <Minus size={15} />
                            遣散 (+{Math.floor(t.hireCost * 0.5)}G)
                          </button>
                          <button
                            className="btn btn-emerald"
                            style={{ flex: 1 }}
                            disabled={totalSoldiers >= player.maxSquadSoldiers}
                            onClick={() => handleHireSoldier(type, 1)}
                          >
                            <Plus size={15} />
                            招募 ({t.hireCost}G)
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

export default App;
