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
  Lock,
} from 'lucide-react';
import {
  HERO_TEMPLATES,
  INITIAL_PLAYER_STATE,
  QUESTS,
  SOLDIER_TEMPLATES,
  calculateSquadPower,
  expToNextLevel,
  getHeroStats,
  getTotalDeployedCount,
  normalizePlayerState,
} from './data/gameData';
import {
  BattleResult,
  MAX_HEROES_PER_SQUAD,
  MAX_SQUADS,
  MAX_UNITS_PER_SQUAD,
  PlayerState,
  Quest,
  SoldierType,
} from './types/game';
import { BattleView } from './components/BattleView';

const STORAGE_KEY = 'mercenary_legion_save_v1';

type Tab = 'quests' | 'heroes' | 'barracks';

export function App() {
  const [player, setPlayer] = useState<PlayerState>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        return normalizePlayerState(JSON.parse(saved) as Partial<PlayerState>);
      }
    } catch {
      // ignore storage errors
    }
    return INITIAL_PLAYER_STATE;
  });

  const [tab, setTab] = useState<Tab>('quests');
  const [activeQuest, setActiveQuest] = useState<Quest | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [selectedHeroId, setSelectedHeroId] = useState<string | null>(null);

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

  const deployedInfo = getTotalDeployedCount(player);
  const squadPower = calculateSquadPower(player);

  const findHeroSquadId = (heroId: string): number | null => {
    for (let i = 0; i < player.unlockedSquads; i++) {
      if (player.squads[i]?.heroIds.includes(heroId)) return i;
    }
    return null;
  };

  const handleRecruitHero = (heroId: string) => {
    const t = HERO_TEMPLATES[heroId];
    if (player.gold < t.recruitCost) {
      showToast('金幣不足，先去接委託賺取賞金吧！');
      return;
    }
    setPlayer((prev) => {
      // Auto-assign to first unlocked squad with hero slot & unit room
      const nextSquads = prev.squads.map((sq) => ({ ...sq, heroIds: [...sq.heroIds] }));
      let assigned = false;
      for (let i = 0; i < prev.unlockedSquads; i++) {
        const sq = nextSquads[i];
        if (sq.heroIds.length < MAX_HEROES_PER_SQUAD) {
          sq.heroIds.push(heroId);
          // Trim 1 soldier if squad was full
          if (sq.heroIds.length + sq.soldierCount > prev.maxUnitsPerSquad && sq.soldierCount > 0) {
            sq.soldierCount -= 1;
          }
          assigned = true;
          break;
        }
      }
      return {
        ...prev,
        gold: prev.gold - t.recruitCost,
        heroes: [...prev.heroes, { id: heroId, level: 1, exp: 0, deployed: assigned }],
        squads: nextSquads,
      };
    });
    showToast(`成功招募「${t.name}」加入女神戰隊！`);
  };

  const handleAssignHeroToSquad = (heroId: string, targetSquadId: number | null) => {
    setPlayer((prev) => {
      const totalAssignedHeroes = prev.squads
        .slice(0, prev.unlockedSquads)
        .reduce((acc, s) => acc + s.heroIds.length, 0);
      const currentSquadId = prev.squads
        .slice(0, prev.unlockedSquads)
        .findIndex((s) => s.heroIds.includes(heroId));

      if (targetSquadId === null && currentSquadId !== -1 && totalAssignedHeroes <= 1) {
        showToast('至少必須保留一名女英雄出戰！');
        return prev;
      }

      if (targetSquadId !== null) {
        const target = prev.squads[targetSquadId];
        if (target.heroIds.length >= MAX_HEROES_PER_SQUAD && !target.heroIds.includes(heroId)) {
          showToast(`每支小隊最多編入 ${MAX_HEROES_PER_SQUAD} 位女英雄！`);
          return prev;
        }
      }

      const nextSquads = prev.squads.map((sq, idx) => {
        const filtered = sq.heroIds.filter((id) => id !== heroId);
        if (idx === targetSquadId) {
          const nextHeroIds = [...filtered, heroId];
          const maxSoldiers = Math.max(0, prev.maxUnitsPerSquad - nextHeroIds.length);
          return {
            ...sq,
            heroIds: nextHeroIds,
            soldierCount: Math.min(sq.soldierCount, maxSoldiers),
          };
        }
        return { ...sq, heroIds: filtered };
      });

      return {
        ...prev,
        squads: nextSquads,
        heroes: prev.heroes.map((h) => ({
          ...h,
          deployed: nextSquads
            .slice(0, prev.unlockedSquads)
            .some((sq) => sq.heroIds.includes(h.id)),
        })),
      };
    });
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

  const handleChangeSquadSoldierType = (squadId: number, type: SoldierType) => {
    setPlayer((prev) => ({
      ...prev,
      squads: prev.squads.map((sq) =>
        sq.id === squadId ? { ...sq, soldierType: type } : sq
      ),
    }));
  };

  const handleAdjustSquadSoldiers = (squadId: number, delta: number) => {
    const sq = player.squads[squadId];
    if (!sq) return;
    const st = SOLDIER_TEMPLATES[sq.soldierType];
    const maxSoldiers = Math.max(0, player.maxUnitsPerSquad - sq.heroIds.length);

    if (delta > 0) {
      const canAdd = Math.min(delta, maxSoldiers - sq.soldierCount);
      if (canAdd <= 0) {
        showToast('此小隊已滿編，請先擴編單隊上限！');
        return;
      }
      const totalCost = st.hireCost * canAdd;
      if (player.gold < totalCost) {
        showToast(`招募 ${canAdd} 名${st.name}需要 ${totalCost} 金幣！`);
        return;
      }
      setPlayer((prev) => ({
        ...prev,
        gold: prev.gold - totalCost,
        squads: prev.squads.map((s) =>
          s.id === squadId ? { ...s, soldierCount: s.soldierCount + canAdd } : s
        ),
      }));
    } else {
      const canRemove = Math.min(-delta, sq.soldierCount);
      if (canRemove <= 0) return;
      const refund = Math.floor(st.hireCost * 0.5) * canRemove;
      setPlayer((prev) => ({
        ...prev,
        gold: prev.gold + refund,
        squads: prev.squads.map((s) =>
          s.id === squadId ? { ...s, soldierCount: s.soldierCount - canRemove } : s
        ),
      }));
    }
  };

  const expandSquadCapCost = 160 + (player.maxUnitsPerSquad - 10) * 60;
  const handleExpandSquadCap = () => {
    if (player.maxUnitsPerSquad >= MAX_UNITS_PER_SQUAD) {
      showToast(`單隊編制已達上限（${MAX_UNITS_PER_SQUAD} 人）！`);
      return;
    }
    if (player.gold < expandSquadCapCost) {
      showToast(`擴編單隊上限需要 ${expandSquadCapCost} 金幣！`);
      return;
    }
    setPlayer((prev) => ({
      ...prev,
      gold: prev.gold - expandSquadCapCost,
      maxUnitsPerSquad: Math.min(MAX_UNITS_PER_SQUAD, prev.maxUnitsPerSquad + 2),
    }));
    showToast('所有小隊編制上限 +2！');
  };

  const unlockSquadCost = player.unlockedSquads === 1 ? 320 : 680;
  const handleUnlockSquad = () => {
    if (player.unlockedSquads >= MAX_SQUADS) return;
    if (player.gold < unlockSquadCost) {
      showToast(`解鎖新小隊需要 ${unlockSquadCost} 金幣！`);
      return;
    }
    setPlayer((prev) => ({
      ...prev,
      gold: prev.gold - unlockSquadCost,
      unlockedSquads: Math.min(MAX_SQUADS, prev.unlockedSquads + 1),
    }));
    showToast(`成功解鎖第 ${player.unlockedSquads + 1} 支軍團小隊！`);
  };

  const handleBattleComplete = (result: BattleResult) => {
    setPlayer((prev) => {
      const deployedSet = new Set(
        prev.squads.slice(0, prev.unlockedSquads).flatMap((s) => s.heroIds)
      );
      const updatedHeroes = prev.heroes.map((h) => {
        if (!deployedSet.has(h.id)) return h;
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
            <p>3 小隊 × 20 人（最高 12 女英雄 + 48 士兵 = 60 vs 60 即時軍團對決）</p>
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
              出戰 {deployedInfo.total}/{deployedInfo.maxTotal}（英雄 {deployedInfo.heroes}/{deployedInfo.maxHeroes}）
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
              女神戰隊 & 酒館 ({player.heroes.length}/{Object.keys(HERO_TEMPLATES).length})
            </button>
            <button
              className={`nav-tab ${tab === 'barracks' ? 'active' : ''}`}
              onClick={() => setTab('barracks')}
            >
              <Shield size={17} />
              小隊編制 & 兵營 ({player.unlockedSquads}/{MAX_SQUADS} 隊・{deployedInfo.total}/{deployedInfo.maxTotal} 人)
            </button>
          </nav>

          {/* Tab 1: Quests */}
          {tab === 'quests' && (
            <div className="grid-2">
              {QUESTS.map((q) => {
                const isCleared = player.clearedQuests.includes(q.id);
                const powerOk = squadPower >= q.recommendedPower;
                const totalEnemies = q.waves.reduce((acc, w) => acc + w.count, 0);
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
                          {q.difficulty}・敵軍 {totalEnemies} 人・推薦戰力 {q.recommendedPower}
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
                const assignedSquadId = owned ? findHeroSquadId(t.id) : null;

                return (
                  <div
                    key={t.id}
                    className={`card ${assignedSquadId !== null ? 'card-gold' : ''}`}
                  >
                    <div className="hero-portrait-wrap">
                      <img src={t.portrait} alt={t.name} />
                      <span className="hero-overlay-badge">
                        {owned ? `Lv.${level}` : '酒館待招募'}
                      </span>
                      {assignedSquadId !== null && (
                        <span className="hero-deployed-badge">
                          第 {assignedSquadId + 1} 小隊
                        </span>
                      )}
                      {/* Chibi battle sprite preview badge */}
                      <div
                        title="戰場 Q 版小人預覽"
                        style={{
                          position: 'absolute',
                          bottom: 10,
                          right: 10,
                          width: 68,
                          height: 68,
                          borderRadius: 12,
                          background: 'rgba(15, 23, 42, 0.78)',
                          border: `1px solid ${t.accentColor}`,
                          display: 'grid',
                          placeItems: 'center',
                          padding: 4,
                          backdropFilter: 'blur(4px)',
                        }}
                      >
                        <img
                          src={t.sprite}
                          alt={`${t.name} Q版`}
                          style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                        />
                      </div>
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
                            <select
                              value={assignedSquadId === null ? '' : String(assignedSquadId)}
                              onChange={(e) =>
                                handleAssignHeroToSquad(
                                  t.id,
                                  e.target.value === '' ? null : Number(e.target.value)
                                )
                              }
                              style={{
                                background: '#1e293b',
                                color: '#f1f5f9',
                                border: '1px solid rgba(251, 191, 36, 0.45)',
                                borderRadius: 10,
                                padding: '0 10px',
                                fontWeight: 700,
                                fontSize: 13,
                              }}
                            >
                              <option value="">待命中</option>
                              {player.squads.slice(0, player.unlockedSquads).map((sq) => (
                                <option key={sq.id} value={sq.id}>
                                  第 {sq.id + 1} 隊
                                </option>
                              ))}
                            </select>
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

          {/* Tab 3: 3-Squad Formation & Barracks (Up to 12 Heroes + 48 Soldiers = 60 vs 60) */}
          {tab === 'barracks' && (
            <div>
              <div
                className="card card-gold"
                style={{
                  marginBottom: 16,
                  padding: 16,
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: 12,
                }}
              >
                <div>
                  <h3 style={{ fontSize: 17, fontWeight: 800 }}>
                    軍團總編制：{player.unlockedSquads} / {MAX_SQUADS} 支小隊・單隊上限 {player.maxUnitsPerSquad} / {MAX_UNITS_PER_SQUAD} 人（最高 60 vs 60）
                  </h3>
                  <p style={{ fontSize: 13, color: '#94a3b8', marginTop: 2 }}>
                    每支小隊最多可編入 <strong>{MAX_HEROES_PER_SQUAD} 位女英雄</strong>（全軍最高 12 英雄），其餘席位配置精銳士兵。
                  </p>
                </div>
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                  {player.unlockedSquads < MAX_SQUADS && (
                    <button className="btn btn-rose" onClick={handleUnlockSquad}>
                      <Plus size={16} />
                      解鎖第 {player.unlockedSquads + 1} 小隊 ({unlockSquadCost}G)
                    </button>
                  )}
                  <button
                    className="btn btn-primary"
                    disabled={player.maxUnitsPerSquad >= MAX_UNITS_PER_SQUAD}
                    onClick={handleExpandSquadCap}
                  >
                    <Plus size={16} />
                    {player.maxUnitsPerSquad >= MAX_UNITS_PER_SQUAD
                      ? '單隊已達 20 人滿編'
                      : `單隊上限 +2 (${expandSquadCapCost}G)`}
                  </button>
                </div>
              </div>

              {/* Owned Heroes Quick-Assign Roster */}
              <div
                className="card"
                style={{ marginBottom: 16, padding: 14 }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: 8,
                    marginBottom: 10,
                  }}
                >
                  <div style={{ fontSize: 14, fontWeight: 800, color: '#fde68a' }}>
                    已招募女英雄編隊（{player.heroes.length} 位）— 點選英雄後點「空位」，或直接點按鈕指派小隊
                  </div>
                  {selectedHeroId && HERO_TEMPLATES[selectedHeroId] && (
                    <span style={{ fontSize: 12, color: '#34d399', fontWeight: 700 }}>
                      已選取：{HERO_TEMPLATES[selectedHeroId].name}（請點擊下方任一解鎖小隊的「空位」上場）
                    </span>
                  )}
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                  {player.heroes.map((owned) => {
                    const ht = HERO_TEMPLATES[owned.id];
                    if (!ht) return null;
                    const assignedId = findHeroSquadId(owned.id);
                    const isSelected = selectedHeroId === owned.id;
                    return (
                      <div
                        key={owned.id}
                        onClick={() => setSelectedHeroId(isSelected ? null : owned.id)}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 10,
                          padding: '8px 10px',
                          borderRadius: 12,
                          background: isSelected
                            ? 'rgba(251, 191, 36, 0.16)'
                            : 'rgba(15, 23, 42, 0.85)',
                          border: isSelected
                            ? '1.5px solid #fbbf24'
                            : assignedId !== null
                            ? `1px solid ${ht.accentColor}`
                            : '1px solid rgba(148, 163, 184, 0.25)',
                          cursor: 'pointer',
                        }}
                      >
                        <img
                          src={ht.sprite}
                          alt={ht.name}
                          style={{ width: 46, height: 46, objectFit: 'contain' }}
                        />
                        <div>
                          <div style={{ fontSize: 13, fontWeight: 800 }}>
                            {ht.name}{' '}
                            <span style={{ fontSize: 11, color: '#94a3b8' }}>Lv.{owned.level}</span>
                          </div>
                          <div style={{ display: 'flex', gap: 4, marginTop: 5 }}>
                            {player.squads.slice(0, player.unlockedSquads).map((sq) => {
                              const active = assignedId === sq.id;
                              return (
                                <button
                                  key={sq.id}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleAssignHeroToSquad(owned.id, sq.id);
                                    setSelectedHeroId(null);
                                  }}
                                  style={{
                                    padding: '3px 8px',
                                    borderRadius: 6,
                                    fontSize: 11,
                                    fontWeight: 800,
                                    background: active ? '#fbbf24' : 'rgba(30, 41, 59, 0.95)',
                                    color: active ? '#0f172a' : '#cbd5e1',
                                    border: active ? 'none' : '1px solid rgba(148, 163, 184, 0.25)',
                                  }}
                                >
                                  {sq.id + 1}隊
                                </button>
                              );
                            })}
                            {assignedId !== null && (
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleAssignHeroToSquad(owned.id, null);
                                  setSelectedHeroId(owned.id);
                                }}
                                style={{
                                  padding: '3px 7px',
                                  borderRadius: 6,
                                  fontSize: 11,
                                  fontWeight: 700,
                                  background: 'rgba(244, 63, 94, 0.18)',
                                  color: '#fda4af',
                                }}
                              >
                                下場
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="grid-3">
                {player.squads.map((sq) => {
                  const unlocked = sq.id < player.unlockedSquads;
                  const st = SOLDIER_TEMPLATES[sq.soldierType];
                  const usedUnits = sq.heroIds.length + sq.soldierCount;
                  const maxSoldiers = Math.max(0, player.maxUnitsPerSquad - sq.heroIds.length);

                  return (
                    <div
                      key={sq.id}
                      className={`card ${unlocked ? 'card-gold' : ''}`}
                      style={{ opacity: unlocked ? 1 : 0.6 }}
                    >
                      <div className="card-body">
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <div>
                            <span style={{ fontSize: 12, fontWeight: 700, color: '#fbbf24' }}>
                              {sq.lane === 'top' ? '上路戰線' : sq.lane === 'mid' ? '中路主線' : '下路側翼'}
                            </span>
                            <h3 style={{ fontSize: 18, fontWeight: 800 }}>{sq.name}</h3>
                          </div>
                          {unlocked ? (
                            <span
                              style={{
                                fontSize: 14,
                                fontWeight: 800,
                                color: '#fde68a',
                                padding: '3px 10px',
                                borderRadius: 999,
                                background: 'rgba(245, 158, 11, 0.16)',
                              }}
                            >
                              {usedUnits}/{player.maxUnitsPerSquad} 人
                            </span>
                          ) : (
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12, color: '#94a3b8' }}>
                              <Lock size={14} /> 未解鎖
                            </span>
                          )}
                        </div>

                        {/* Hero Slots (4 slots per squad) */}
                        <div>
                          <div style={{ fontSize: 12, color: '#94a3b8', marginBottom: 6 }}>
                            小隊女英雄席位 ({sq.heroIds.length}/{MAX_HEROES_PER_SQUAD})
                          </div>
                          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6 }}>
                            {Array.from({ length: MAX_HEROES_PER_SQUAD }).map((_, slotIdx) => {
                              const hid = sq.heroIds[slotIdx];
                              const ht = hid ? HERO_TEMPLATES[hid] : null;
                              return (
                                <div
                                  key={slotIdx}
                                  style={{
                                    aspectRatio: '1 / 1',
                                    borderRadius: 10,
                                    background: !ht && unlocked && selectedHeroId
                                      ? 'rgba(52, 211, 153, 0.14)'
                                      : 'rgba(15, 23, 42, 0.85)',
                                    border: ht
                                      ? `1px solid ${ht.accentColor}`
                                      : unlocked && selectedHeroId
                                      ? '1.5px dashed #34d399'
                                      : '1px dashed rgba(148, 163, 184, 0.3)',
                                    display: 'grid',
                                    placeItems: 'center',
                                    padding: 4,
                                    position: 'relative',
                                    cursor: unlocked ? 'pointer' : 'default',
                                  }}
                                  title={
                                    ht
                                      ? `${ht.name}（點擊下場待命）`
                                      : unlocked
                                      ? '點擊安排女英雄上場到此小隊'
                                      : '未解鎖'
                                  }
                                  onClick={() => {
                                    if (!unlocked) return;
                                    if (hid) {
                                      handleAssignHeroToSquad(hid, null);
                                      setSelectedHeroId(hid);
                                    } else if (selectedHeroId) {
                                      handleAssignHeroToSquad(selectedHeroId, sq.id);
                                      setSelectedHeroId(null);
                                    } else {
                                      const reserve = player.heroes.find(
                                        (h) => findHeroSquadId(h.id) === null
                                      );
                                      if (reserve) {
                                        handleAssignHeroToSquad(reserve.id, sq.id);
                                      } else {
                                        showToast('請先點選上方女英雄，再點空位指派至此小隊！');
                                      }
                                    }
                                  }}
                                >
                                  {ht ? (
                                    <img
                                      src={ht.sprite}
                                      alt={ht.name}
                                      style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                                    />
                                  ) : (
                                    <span style={{ fontSize: 11, color: unlocked && selectedHeroId ? '#34d399' : '#64748b' }}>
                                      {unlocked && selectedHeroId ? '點此上場' : '空位'}
                                    </span>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        </div>

                        {/* Soldier Type Selector + Chibi Preview */}
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 10,
                            padding: 10,
                            borderRadius: 12,
                            background: 'rgba(15, 23, 42, 0.78)',
                          }}
                        >
                          <img
                            src={st.sprite}
                            alt={st.name}
                            style={{ width: 58, height: 58, objectFit: 'contain' }}
                          />
                          <div style={{ flex: 1 }}>
                            <div style={{ fontSize: 12, color: st.color, fontWeight: 700 }}>
                              配屬兵種（{st.role}）
                            </div>
                            <div style={{ display: 'flex', gap: 4, marginTop: 4 }}>
                              {(['shield', 'spear', 'archer'] as SoldierType[]).map((type) => (
                                <button
                                  key={type}
                                  disabled={!unlocked}
                                  onClick={() => handleChangeSquadSoldierType(sq.id, type)}
                                  style={{
                                    flex: 1,
                                    padding: '4px 6px',
                                    borderRadius: 6,
                                    fontSize: 12,
                                    fontWeight: 700,
                                    background:
                                      sq.soldierType === type
                                        ? SOLDIER_TEMPLATES[type].color
                                        : 'rgba(30, 41, 59, 0.9)',
                                    color: sq.soldierType === type ? '#0f172a' : '#cbd5e1',
                                  }}
                                >
                                  {type === 'shield' ? '盾兵' : type === 'spear' ? '槍兵' : '弓兵'}
                                </button>
                              ))}
                            </div>
                          </div>
                        </div>

                        {/* Soldier Hire Controls */}
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 13 }}>
                          <span style={{ color: '#94a3b8' }}>
                            {st.name}（單價 {st.hireCost}G）
                          </span>
                          <span style={{ fontWeight: 800, color: '#fde68a' }}>
                            {sq.soldierCount} / {maxSoldiers} 名
                          </span>
                        </div>

                        <div style={{ display: 'flex', gap: 6, marginTop: 'auto' }}>
                          <button
                            className="btn btn-ghost"
                            disabled={!unlocked || sq.soldierCount <= 0}
                            onClick={() => handleAdjustSquadSoldiers(sq.id, -1)}
                            style={{ padding: '8px 10px', fontSize: 13 }}
                          >
                            <Minus size={14} /> 1
                          </button>
                          <button
                            className="btn btn-emerald"
                            style={{ flex: 1, padding: '8px 10px', fontSize: 13 }}
                            disabled={!unlocked || sq.soldierCount >= maxSoldiers}
                            onClick={() => handleAdjustSquadSoldiers(sq.id, 1)}
                          >
                            <Plus size={14} /> 招 1 名
                          </button>
                          <button
                            className="btn btn-primary"
                            style={{ padding: '8px 10px', fontSize: 13 }}
                            disabled={!unlocked || sq.soldierCount >= maxSoldiers}
                            onClick={() => handleAdjustSquadSoldiers(sq.id, 5)}
                          >
                            +5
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
