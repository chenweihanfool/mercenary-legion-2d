import { useEffect, useState } from 'react';
import {
  Coins,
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
  Castle,
  Hammer,
  Gem,
  Zap,
  Flag,
  History,
  X,
} from 'lucide-react';
import { APP_VERSION, CHANGELOG } from './data/changelog';
import {
  BUILDING_TEMPLATES,
  HERO_TEMPLATES,
  INITIAL_PLAYER_STATE,
  QUESTS,
  SOLDIER_TEMPLATES,
  SYSTEM_TALENTS,
  calculateSquadPower,
  expToNextLevel,
  getBuildingUpgradeCost,
  getEffectiveHeroRecruitCost,
  getEffectiveHeroTrainCost,
  getEffectiveSoldierHireCost,
  getHeroStats,
  getTerritoryPerBattleIncome,
  getTerritoryTitle,
  getTotalDeployedCount,
  normalizePlayerState,
} from './data/gameData';
import {
  BattleResult,
  BuildingId,
  MAX_HEROES_PER_SQUAD,
  MAX_SQUADS,
  MAX_UNITS_PER_SQUAD,
  PlayerState,
  Quest,
  SoldierType,
  SystemTalentId,
} from './types/game';
import { BattleView } from './components/BattleView';
import { LivePortrait } from './components/LivePortrait';
import { HeroDetailModal } from './components/HeroDetailModal';

const STORAGE_KEY = 'mercenary_legion_save_v1';

type Tab = 'quests' | 'territory' | 'heroes' | 'barracks';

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
  const [showChangelog, setShowChangelog] = useState(false);
  const [detailHeroId, setDetailHeroId] = useState<string | null>(null);
  const [capturedHeroId, setCapturedHeroId] = useState<string | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(player));
    } catch {
      // ignore
    }
  }, [player]);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2800);
  };

  const deployedInfo = getTotalDeployedCount(player);
  const squadPower = calculateSquadPower(player);
  const territoryTitle = getTerritoryTitle(player);
  const perBattleIncome = getTerritoryPerBattleIncome(player);
  const activeTalent = player.systemTalent ? SYSTEM_TALENTS[player.systemTalent] : null;

  const findHeroSquadId = (heroId: string): number | null => {
    for (let i = 0; i < player.unlockedSquads; i++) {
      if (player.squads[i]?.heroIds.includes(heroId)) return i;
    }
    return null;
  };

  const handleSelectTalent = (talentId: SystemTalentId) => {
    const t = SYSTEM_TALENTS[talentId];
    setPlayer((prev) => ({
      ...prev,
      systemTalent: talentId,
      systemLogs: [
        `叮！宿主成功覺醒【${t.name}】！${t.tagline}，立刻開始征服領地吧！`,
        ...prev.systemLogs,
      ].slice(0, 5),
    }));
    showToast(`系統天賦已覺醒：【${t.name}】！`);
  };

  const handleUpgradeBuilding = (buildingId: BuildingId) => {
    const tpl = BUILDING_TEMPLATES[buildingId];
    const currentLv = player.buildings[buildingId];
    if (currentLv >= tpl.maxLevel) {
      showToast(`${tpl.name}已達最高等級！`);
      return;
    }
    const cost = getBuildingUpgradeCost(buildingId, currentLv);
    if (player.gold < cost.gold || player.wood < cost.wood || player.crystal < cost.crystal) {
      showToast(`資源不足！升級需要 ${cost.gold}G、${cost.wood} 建材、${cost.crystal} 魔晶`);
      return;
    }

    const nextLv = currentLv + 1;
    setPlayer((prev) => {
      const nextBuildings = { ...prev.buildings, [buildingId]: nextLv };
      const nextUnlockedSquads =
        buildingId === 'lord_hall'
          ? Math.min(MAX_SQUADS, Math.max(prev.unlockedSquads, nextLv))
          : prev.unlockedSquads;
      const nextMaxUnitsPerSquad =
        buildingId === 'lord_hall'
          ? Math.min(MAX_UNITS_PER_SQUAD, Math.max(prev.maxUnitsPerSquad, 10 + (nextLv - 1) * 2))
          : prev.maxUnitsPerSquad;

      const logMsg =
        buildingId === 'lord_hall'
          ? `叮！領主大廳升至 Lv.${nextLv}！領地規模擴張，小隊數 ${nextUnlockedSquads} 隊・單隊上限 ${nextMaxUnitsPerSquad} 人！`
          : `叮！【${tpl.name}】升至 Lv.${nextLv}！${tpl.effectSummary(nextLv)}`;

      return {
        ...prev,
        gold: prev.gold - cost.gold,
        wood: prev.wood - cost.wood,
        crystal: prev.crystal - cost.crystal,
        buildings: nextBuildings,
        unlockedSquads: nextUnlockedSquads,
        maxUnitsPerSquad: nextMaxUnitsPerSquad,
        systemLogs: [logMsg, ...prev.systemLogs].slice(0, 5),
      };
    });
    showToast(`${tpl.name} 升級至 Lv.${nextLv}！`);
  };

  const handleRecruitHero = (heroId: string) => {
    const t = HERO_TEMPLATES[heroId];
    const cost = getEffectiveHeroRecruitCost(heroId, player);
    if (player.gold < cost) {
      showToast(`金幣不足（需要 ${cost}G），先出征掠奪或領地收菜吧！`);
      return;
    }
    setPlayer((prev) => {
      const nextSquads = prev.squads.map((sq) => ({ ...sq, heroIds: [...sq.heroIds] }));
      let assigned = false;
      for (let i = 0; i < prev.unlockedSquads; i++) {
        const sq = nextSquads[i];
        if (sq.heroIds.length < MAX_HEROES_PER_SQUAD) {
          sq.heroIds.push(heroId);
          if (sq.heroIds.length + sq.soldierCount > prev.maxUnitsPerSquad && sq.soldierCount > 0) {
            sq.soldierCount -= 1;
          }
          assigned = true;
          break;
        }
      }
      return {
        ...prev,
        gold: prev.gold - cost,
        heroes: [...prev.heroes, { id: heroId, level: 1, exp: 0, deployed: assigned }],
        squads: nextSquads,
        systemLogs: [
          `叮！絕美女神【${t.name}・${t.title}】宣誓效忠，加入宿主領地戰隊！`,
          ...prev.systemLogs,
        ].slice(0, 5),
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
    const cost = getEffectiveHeroTrainCost(owned.level, player);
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
    const unitCost = getEffectiveSoldierHireCost(sq.soldierType, player);
    const maxSoldiers = Math.max(0, player.maxUnitsPerSquad - sq.heroIds.length);

    if (delta > 0) {
      const canAdd = Math.min(delta, maxSoldiers - sq.soldierCount);
      if (canAdd <= 0) {
        showToast('此小隊已滿編，請至「領地建設」升級領主大廳！');
        return;
      }
      const totalCost = unitCost * canAdd;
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
      const refund = Math.floor(unitCost * 0.5) * canRemove;
      setPlayer((prev) => ({
        ...prev,
        gold: prev.gold + refund,
        squads: prev.squads.map((s) =>
          s.id === squadId ? { ...s, soldierCount: s.soldierCount - canRemove } : s
        ),
      }));
    }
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

      const capturableId = result.quest.capturableHeroId;
      const newlyCaptured =
        result.victory &&
        capturableId &&
        HERO_TEMPLATES[capturableId] &&
        !prev.heroes.some((h) => h.id === capturableId)
          ? capturableId
          : null;

      const finalHeroes = newlyCaptured
        ? [...updatedHeroes, { id: newlyCaptured, level: 3, exp: 0, deployed: false }]
        : updatedHeroes;

      if (newlyCaptured) {
        setCapturedHeroId(newlyCaptured);
      }

      const totalGold = result.goldEarned + result.passiveGold;
      const totalWood = result.woodEarned + result.passiveWood;
      const totalCrystal = result.crystalEarned + result.passiveCrystal;

      let sysLog = result.victory
        ? `叮！出征【${result.quest.regionName}】大捷！收穫 ${totalGold}G、${totalWood} 建材、${totalCrystal} 魔晶！`
        : `叮！領地自動稅收已入帳（+${result.passiveGold}G / +${result.passiveWood} 建材），整軍再戰！`;

      if (newlyCaptured) {
        sysLog = `叮！觸發【系統魅力收服】！敵方女將「${HERO_TEMPLATES[newlyCaptured].name}」折服於領主大人威勢，以 Lv.3 免費加入戰隊！`;
      } else if (result.territoryCaptured && result.critTriggered) {
        sysLog = `叮！觸發【神級暴擊 2.5x】並成功插旗征服【${result.quest.regionName}】！領地稅收永久暴漲！`;
      } else if (result.territoryCaptured) {
        sysLog = `叮！成功插旗征服新領地【${result.quest.regionName}】！每戰自動稅收永久提升！`;
      } else if (result.critTriggered) {
        sysLog = `叮！觸發【神級掠奪暴擊 2.5x】！本戰狂賺 ${totalGold}G、${totalWood} 建材、${totalCrystal} 魔晶！`;
      }

      return {
        ...prev,
        gold: prev.gold + totalGold,
        wood: prev.wood + totalWood,
        crystal: prev.crystal + totalCrystal,
        reputation: prev.reputation + (result.victory ? 25 : 5),
        clearedQuests: cleared,
        heroes: finalHeroes,
        systemLogs: [sysLog, ...prev.systemLogs].slice(0, 5),
      };
    });
    setActiveQuest(null);
  };

  const handleReset = () => {
    if (window.confirm('確定要重置領地與傭兵團存檔，重新覺醒系統天賦嗎？')) {
      setPlayer(INITIAL_PLAYER_STATE);
      setActiveQuest(null);
      showToast('存檔已重置，請重新覺醒系統天賦');
    }
  };

  return (
    <div className={`app-shell ${activeQuest ? 'app-shell-battle' : ''}`}>
      {/* System Charm Capture Event Modal */}
      {capturedHeroId && HERO_TEMPLATES[capturedHeroId] && (() => {
        const ch = HERO_TEMPLATES[capturedHeroId];
        return (
          <div
            onClick={() => setCapturedHeroId(null)}
            style={{
              position: 'fixed',
              inset: 0,
              zIndex: 80,
              background: 'rgba(2, 6, 23, 0.88)',
              backdropFilter: 'blur(8px)',
              display: 'grid',
              placeItems: 'center',
              padding: 20,
            }}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                width: '100%',
                maxWidth: 520,
                background:
                  'radial-gradient(circle at top, rgba(103, 232, 249, 0.22), transparent 55%), #0f172a',
                border: `2px solid ${ch.accentColor}`,
                borderRadius: 20,
                overflow: 'hidden',
                boxShadow: `0 24px 64px rgba(0,0,0,0.85), 0 0 40px ${ch.accentColor}44`,
                textAlign: 'center',
              }}
            >
              <div style={{ padding: '16px 20px 10px' }}>
                <div
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '4px 12px',
                    borderRadius: 999,
                    background: 'rgba(251, 191, 36, 0.16)',
                    border: '1px solid rgba(251, 191, 36, 0.5)',
                    color: '#fde68a',
                    fontSize: 12,
                    fontWeight: 900,
                    marginBottom: 6,
                  }}
                >
                  <Sparkles size={14} /> 叮！系統觸發【魅力收服】事件！
                </div>
                <h2 style={{ fontSize: 24, fontWeight: 900, color: '#fff' }}>
                  敵方女將「{ch.name}」誓約歸順！
                </h2>
                <p style={{ fontSize: 13, color: ch.accentColor, fontWeight: 700, marginTop: 2 }}>
                  {ch.title}・Lv.3 免費加入女神戰隊
                </p>
              </div>
              <div style={{ width: 250, height: 320, margin: '6px auto 12px', borderRadius: 16, overflow: 'hidden', border: `1.5px solid ${ch.accentColor}` }}>
                <LivePortrait
                  heroId={ch.id}
                  src={ch.portrait}
                  alt={ch.name}
                  accentColor={ch.accentColor}
                />
              </div>
              <p style={{ padding: '0 24px', fontSize: 13, color: '#cbd5e1', lineHeight: 1.65 }}>
                「……居然能正面擊潰我的軍團。好吧，領主大人，依極北騎士之誓，從今日起我的劍只為你而揮！」
              </p>
              <div style={{ display: 'flex', gap: 10, padding: '16px 20px 20px' }}>
                <button
                  className="btn btn-ghost"
                  style={{ flex: 1 }}
                  onClick={() => {
                    const id = capturedHeroId;
                    setCapturedHeroId(null);
                    setTab('heroes');
                    setDetailHeroId(id);
                  }}
                >
                  查看角色詳情
                </button>
                <button
                  className="btn btn-primary"
                  style={{ flex: 1 }}
                  onClick={() => setCapturedHeroId(null)}
                >
                  <Sparkles size={15} /> 收入後宮戰隊
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Hero Detail Modal */}
      {detailHeroId && HERO_TEMPLATES[detailHeroId] && (
        <HeroDetailModal
          heroId={detailHeroId}
          heroOrder={Object.keys(HERO_TEMPLATES)}
          player={player}
          assignedSquadId={
            player.heroes.some((h) => h.id === detailHeroId) ? findHeroSquadId(detailHeroId) : null
          }
          onClose={() => setDetailHeroId(null)}
          onNavigate={setDetailHeroId}
          onTrain={handleTrainHero}
          onRecruit={handleRecruitHero}
          onAssign={handleAssignHeroToSquad}
        />
      )}

      {/* Changelog Modal */}
      {showChangelog && (
        <div
          onClick={() => setShowChangelog(false)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 60,
            background: 'rgba(2, 6, 23, 0.85)',
            backdropFilter: 'blur(6px)',
            display: 'grid',
            placeItems: 'center',
            padding: 20,
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: 660,
              maxHeight: '82vh',
              display: 'flex',
              flexDirection: 'column',
              background: '#111827',
              border: '1.5px solid rgba(251, 191, 36, 0.5)',
              borderRadius: 18,
              boxShadow: '0 24px 60px rgba(0, 0, 0, 0.8)',
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                padding: '16px 20px',
                borderBottom: '1px solid rgba(148, 163, 184, 0.18)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                background: 'rgba(15, 23, 42, 0.9)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <History size={20} color="#fbbf24" />
                <div>
                  <h2 style={{ fontSize: 18, fontWeight: 900, color: '#fef08a' }}>
                    版本更新歷程（目前：{APP_VERSION}）
                  </h2>
                  <p style={{ fontSize: 12, color: '#94a3b8' }}>
                    持續圍繞「系統天賦 → 美女戰隊 → 60v60軍團戰 → 領地建設擴張」疊代更新
                  </p>
                </div>
              </div>
              <button
                className="btn btn-ghost"
                onClick={() => setShowChangelog(false)}
                style={{ padding: '6px 8px' }}
                aria-label="關閉版本歷程"
              >
                <X size={16} />
              </button>
            </div>

            <div
              style={{
                padding: '16px 20px',
                overflowY: 'auto',
                display: 'flex',
                flexDirection: 'column',
                gap: 12,
              }}
            >
              {CHANGELOG.map((entry, idx) => (
                <div
                  key={entry.version}
                  style={{
                    padding: 14,
                    borderRadius: 12,
                    background:
                      idx === 0 ? 'rgba(245, 158, 11, 0.1)' : 'rgba(15, 23, 42, 0.78)',
                    border:
                      idx === 0
                        ? '1px solid rgba(251, 191, 36, 0.5)'
                        : '1px solid rgba(148, 163, 184, 0.18)',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 8,
                      marginBottom: 6,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span
                        style={{
                          padding: '2px 9px',
                          borderRadius: 999,
                          fontSize: 12,
                          fontWeight: 900,
                          background: idx === 0 ? '#fbbf24' : 'rgba(56, 189, 248, 0.2)',
                          color: idx === 0 ? '#0f172a' : '#7dd3fc',
                        }}
                      >
                        {entry.version}
                      </span>
                      <span style={{ fontSize: 15, fontWeight: 800, color: '#f8fafc' }}>
                        {entry.title}
                      </span>
                    </div>
                    <span style={{ fontSize: 11, color: '#94a3b8' }}>{entry.date}</span>
                  </div>
                  <ul
                    style={{
                      paddingLeft: 18,
                      fontSize: 13,
                      color: '#cbd5e1',
                      lineHeight: 1.65,
                    }}
                  >
                    {entry.highlights.map((item, hIdx) => (
                      <li key={hIdx}>{item}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>

            <div
              style={{
                padding: '12px 20px',
                borderTop: '1px solid rgba(148, 163, 184, 0.18)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                background: 'rgba(15, 23, 42, 0.9)',
                fontSize: 12,
              }}
            >
              <a
                href="https://github.com/chenweihanfool/mercenary-legion-2d/releases"
                target="_blank"
                rel="noreferrer"
                style={{ color: '#38bdf8', textDecoration: 'underline', fontWeight: 700 }}
              >
                前往 GitHub Releases 查看完整發行紀錄
              </a>
              <button
                className="btn btn-primary"
                onClick={() => setShowChangelog(false)}
                style={{ padding: '7px 16px', fontSize: 13 }}
              >
                關閉
              </button>
            </div>
          </div>
        </div>
      )}

      {/* System Awakening Modal (Opening Golden Finger 3-choose-1) */}
      {!player.systemTalent && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 50,
            background: 'rgba(2, 6, 23, 0.88)',
            backdropFilter: 'blur(8px)',
            display: 'grid',
            placeItems: 'center',
            padding: 20,
          }}
        >
          <div
            style={{
              width: '100%',
              maxWidth: 880,
              background: 'linear-gradient(180deg, #111827, #0b0f19)',
              border: '1.5px solid rgba(251, 191, 36, 0.6)',
              borderRadius: 20,
              padding: 26,
              boxShadow: '0 24px 70px rgba(0,0,0,0.85)',
            }}
          >
            <div style={{ textAlign: 'center', marginBottom: 22 }}>
              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '4px 14px',
                  borderRadius: 999,
                  background: 'rgba(245, 158, 11, 0.2)',
                  border: '1px solid #fbbf24',
                  color: '#fde047',
                  fontSize: 12,
                  fontWeight: 800,
                  marginBottom: 10,
                }}
              >
                <Zap size={14} /> 系統覺醒・開局金手指
              </div>
              <h2 style={{ fontSize: 26, fontWeight: 900, color: '#fef08a' }}>
                叮！恭喜宿主綁定【女神領主系統】
              </h2>
              <p style={{ fontSize: 14, color: '#94a3b8', marginTop: 6 }}>
                請選擇你的初始系統特性：招募絕美英雄 → 60 vs 60 軍團出征 → 掠奪資源打造帝國領地！
              </p>
            </div>

            <div className="grid-3">
              {(Object.keys(SYSTEM_TALENTS) as SystemTalentId[]).map((tid) => {
                const t = SYSTEM_TALENTS[tid];
                return (
                  <div
                    key={tid}
                    className="card"
                    style={{
                      borderColor: t.color,
                      background: 'rgba(15, 23, 42, 0.92)',
                    }}
                  >
                    <div className="card-body">
                      <span
                        style={{
                          fontSize: 12,
                          fontWeight: 800,
                          color: t.color,
                        }}
                      >
                        {t.tagline}
                      </span>
                      <h3 style={{ fontSize: 19, fontWeight: 900 }}>{t.name}</h3>
                      <p style={{ fontSize: 13, color: '#cbd5e1', lineHeight: 1.6 }}>
                        {t.description}
                      </p>
                      <button
                        className="btn btn-primary"
                        style={{ marginTop: 'auto' }}
                        onClick={() => handleSelectTalent(tid)}
                      >
                        <Zap size={15} />
                        覺醒此系統天賦
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Top Bar & Ticker (hidden during battle so battlefield + controls fit on one screen) */}
      {!activeQuest && (
        <>
          <header className="top-bar">
        <div className="brand">
          <div className="brand-badge">女</div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <h1>女神領主・60v60 軍團征戰錄</h1>
              <button
                type="button"
                onClick={() => setShowChangelog(true)}
                title="點擊查看版本更新歷程"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                  padding: '3px 10px',
                  borderRadius: 999,
                  background: 'rgba(251, 191, 36, 0.16)',
                  border: '1px solid rgba(251, 191, 36, 0.5)',
                  color: '#fde68a',
                  fontSize: 12,
                  fontWeight: 800,
                }}
              >
                <History size={13} />
                {APP_VERSION} ・ 版本歷程
              </button>
            </div>
            <p>
              🏰 {territoryTitle}
              {activeTalent ? ` ・ ⚡ ${activeTalent.name}` : ''}
            </p>
          </div>
        </div>

        <div className="resource-row">
          <div className="stat-pill">
            <Coins size={15} color="#fbbf24" />
            <span style={{ color: '#fde68a' }}>{player.gold.toLocaleString()}</span>
          </div>
          <div className="stat-pill">
            <Hammer size={15} color="#fdba74" />
            <span style={{ color: '#fed7aa' }}>{player.wood.toLocaleString()} 建材</span>
          </div>
          <div className="stat-pill">
            <Gem size={15} color="#c084fc" />
            <span style={{ color: '#e9d5ff' }}>{player.crystal.toLocaleString()} 魔晶</span>
          </div>
          <div className="stat-pill">
            <Swords size={15} color="#fb7185" />
            <span>戰力 {squadPower.toLocaleString()}</span>
          </div>
          <div className="stat-pill">
            <Users size={15} color="#38bdf8" />
            <span>
              {deployedInfo.total}/{deployedInfo.maxTotal}（英雄 {deployedInfo.heroes}/{deployedInfo.maxHeroes}）
            </span>
          </div>
          <button
            className="btn btn-ghost"
            onClick={handleReset}
            title="重置存檔（可重選系統天賦）"
            style={{ padding: '7px 10px' }}
          >
            <RotateCcw size={15} />
          </button>
        </div>
      </header>

      {/* System Broadcast Ticker */}
      <div
        style={{
          marginBottom: 14,
          padding: '9px 14px',
          borderRadius: 12,
          background: 'linear-gradient(90deg, rgba(245, 158, 11, 0.16), rgba(30, 41, 59, 0.72))',
          border: '1px solid rgba(251, 191, 36, 0.35)',
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          fontSize: 13,
          fontWeight: 700,
          color: '#fef08a',
        }}
      >
        <Zap size={16} color="#fbbf24" />
        <span>{player.systemLogs[0]}</span>
      </div>
        </>
      )}

      {toast && (
        <div
          style={{
            marginBottom: 14,
            padding: '10px 16px',
            borderRadius: 10,
            background: 'rgba(16, 185, 129, 0.2)',
            border: '1px solid rgba(52, 211, 153, 0.5)',
            color: '#6ee7b7',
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
              領地擴張出征 ({player.clearedQuests.length}/{QUESTS.length})
            </button>
            <button
              className={`nav-tab ${tab === 'territory' ? 'active' : ''}`}
              onClick={() => setTab('territory')}
            >
              <Castle size={17} />
              領地建設 (大廳 Lv.{player.buildings.lord_hall})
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

          {/* Tab 1: Territory Expansion Quests */}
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
                        {isCleared ? (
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
                            <Flag size={14} /> 已佔領（每戰 +{q.territoryIncomeGold}G / +{q.territoryIncomeWood}建材）
                          </span>
                        ) : (
                          <span style={{ fontSize: 12, color: '#fbbf24', fontWeight: 700 }}>
                            未征服據點
                          </span>
                        )}
                      </div>

                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                          <span style={{ fontSize: 12, color: '#38bdf8', fontWeight: 700 }}>
                            📍 {q.regionName}
                          </span>
                          {q.largeScale && (
                            <span
                              style={{
                                fontSize: 11,
                                fontWeight: 800,
                                padding: '2px 8px',
                                borderRadius: 999,
                                background: 'rgba(16, 185, 129, 0.18)',
                                border: '1px solid rgba(52, 211, 153, 0.5)',
                                color: '#6ee7b7',
                              }}
                            >
                              ⚡ PixiJS WebGPU 500 vs 500 壓測戰役（免費體驗千人同屏）
                            </span>
                          )}
                          {q.capturableHeroId &&
                            HERO_TEMPLATES[q.capturableHeroId] &&
                            !player.heroes.some((h) => h.id === q.capturableHeroId) && (
                              <span
                                style={{
                                  fontSize: 11,
                                  fontWeight: 800,
                                  padding: '2px 8px',
                                  borderRadius: 999,
                                  background: 'rgba(103, 232, 249, 0.16)',
                                  border: '1px solid rgba(103, 232, 249, 0.5)',
                                  color: '#67e8f9',
                                }}
                              >
                                ✨ 首勝免費收服：{HERO_TEMPLATES[q.capturableHeroId].name}
                              </span>
                            )}
                        </div>
                        <h3 style={{ fontSize: 19, fontWeight: 800 }}>{q.title}</h3>
                      </div>

                      <p style={{ fontSize: 13, color: '#94a3b8', lineHeight: 1.55 }}>
                        {q.description}
                      </p>

                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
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
                          flexWrap: 'wrap',
                          gap: 8,
                          borderTop: '1px solid rgba(148, 163, 184, 0.14)',
                        }}
                      >
                        <div style={{ fontSize: 12, fontWeight: 700 }}>
                          <span style={{ color: '#fbbf24' }}>{q.rewardGold}G</span> ・{' '}
                          <span style={{ color: '#fdba74' }}>{q.rewardWood}建材</span> ・{' '}
                          <span style={{ color: '#c084fc' }}>{q.rewardCrystal}魔晶</span> ・{' '}
                          <span style={{ color: '#34d399' }}>{q.rewardExp}EXP</span>
                        </div>
                        <button
                          className={`btn ${powerOk ? 'btn-primary' : 'btn-rose'}`}
                          onClick={() => setActiveQuest(q)}
                        >
                          <Swords size={16} />
                          {q.largeScale
                            ? '出動千人會戰 (500v500)'
                            : isCleared
                            ? '再次掃蕩資源'
                            : powerOk
                            ? '出征佔領據點'
                            : '強行出征'}
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Tab 2: Territory Construction & Expansion */}
          {tab === 'territory' && (
            <div>
              {/* Territory Overview Banner */}
              <div
                className="card card-gold"
                style={{ marginBottom: 16, padding: 18 }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: 14,
                  }}
                >
                  <div>
                    <div style={{ fontSize: 12, color: '#fbbf24', fontWeight: 800 }}>
                      🏰 我的專屬領地・版圖已佔領 {player.clearedQuests.length} / {QUESTS.length} 處據點
                    </div>
                    <h2 style={{ fontSize: 22, fontWeight: 900, marginTop: 2 }}>
                      {territoryTitle}
                    </h2>
                    <p style={{ fontSize: 13, color: '#94a3b8', marginTop: 4 }}>
                      升級【領主大廳】可直接解鎖新小隊與單隊上限；佔領愈多據點，每場戰鬥後自動收菜愈豐厚！
                    </p>
                  </div>

                  <div
                    style={{
                      padding: '12px 16px',
                      borderRadius: 12,
                      background: 'rgba(15, 23, 42, 0.88)',
                      border: '1px solid rgba(52, 211, 153, 0.35)',
                    }}
                  >
                    <div style={{ fontSize: 11, color: '#94a3b8', marginBottom: 4 }}>
                      每戰自動領地稅收（收菜收益）
                    </div>
                    <div style={{ fontSize: 15, fontWeight: 800 }}>
                      <span style={{ color: '#fbbf24' }}>+{perBattleIncome.gold}G</span> ・{' '}
                      <span style={{ color: '#fdba74' }}>+{perBattleIncome.wood} 建材</span> ・{' '}
                      <span style={{ color: '#c084fc' }}>+{perBattleIncome.crystal} 魔晶</span>
                    </div>
                  </div>
                </div>

                {/* Conquered Regions Progress Strip */}
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 14 }}>
                  {QUESTS.map((q) => {
                    const owned = player.clearedQuests.includes(q.id);
                    return (
                      <div
                        key={q.id}
                        style={{
                          padding: '6px 12px',
                          borderRadius: 999,
                          fontSize: 12,
                          fontWeight: 700,
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 6,
                          background: owned
                            ? 'rgba(16, 185, 129, 0.18)'
                            : 'rgba(30, 41, 59, 0.75)',
                          border: owned
                            ? '1px solid rgba(52, 211, 153, 0.5)'
                            : '1px solid rgba(148, 163, 184, 0.2)',
                          color: owned ? '#6ee7b7' : '#94a3b8',
                        }}
                      >
                        {owned ? <CheckCircle2 size={14} /> : <Lock size={13} />}
                        {q.regionName}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* 4 Core Buildings */}
              <div className="grid-2">
                {(Object.keys(BUILDING_TEMPLATES) as BuildingId[]).map((bid) => {
                  const b = BUILDING_TEMPLATES[bid];
                  const lv = player.buildings[bid];
                  const isMax = lv >= b.maxLevel;
                  const cost = getBuildingUpgradeCost(bid, lv);
                  const canAfford =
                    player.gold >= cost.gold &&
                    player.wood >= cost.wood &&
                    player.crystal >= cost.crystal;

                  return (
                    <div key={bid} className="card">
                      <div className="card-body">
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <div>
                            <div style={{ fontSize: 12, color: '#38bdf8', fontWeight: 700 }}>
                              {b.role}
                            </div>
                            <h3 style={{ fontSize: 19, fontWeight: 800 }}>{b.name}</h3>
                          </div>
                          <span
                            style={{
                              fontSize: 14,
                              fontWeight: 900,
                              padding: '4px 12px',
                              borderRadius: 999,
                              background: 'rgba(245, 158, 11, 0.18)',
                              color: '#fde68a',
                            }}
                          >
                            Lv.{lv} / {b.maxLevel}
                          </span>
                        </div>

                        <div
                          style={{
                            padding: 10,
                            borderRadius: 10,
                            background: 'rgba(15, 23, 42, 0.8)',
                            fontSize: 13,
                            color: '#6ee7b7',
                            fontWeight: 700,
                          }}
                        >
                          目前效果：{b.effectSummary(lv)}
                        </div>

                        {!isMax && (
                          <div style={{ fontSize: 12, color: '#cbd5e1' }}>
                            下一級：{b.nextEffect(lv)}
                          </div>
                        )}

                        <div
                          style={{
                            marginTop: 'auto',
                            paddingTop: 10,
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            gap: 8,
                            borderTop: '1px solid rgba(148, 163, 184, 0.14)',
                          }}
                        >
                          {isMax ? (
                            <span style={{ fontSize: 13, color: '#fbbf24', fontWeight: 800 }}>
                              ★ 已達領地最高建築等級
                            </span>
                          ) : (
                            <>
                              <div style={{ fontSize: 12, fontWeight: 700 }}>
                                消耗：
                                <span style={{ color: player.gold >= cost.gold ? '#fbbf24' : '#f87171' }}>
                                  {cost.gold}G
                                </span>{' '}
                                /{' '}
                                <span style={{ color: player.wood >= cost.wood ? '#fdba74' : '#f87171' }}>
                                  {cost.wood}建材
                                </span>{' '}
                                /{' '}
                                <span style={{ color: player.crystal >= cost.crystal ? '#c084fc' : '#f87171' }}>
                                  {cost.crystal}魔晶
                                </span>
                              </div>
                              <button
                                className={`btn ${canAfford ? 'btn-primary' : 'btn-ghost'}`}
                                disabled={!canAfford}
                                onClick={() => handleUpgradeBuilding(bid)}
                              >
                                <ArrowUpCircle size={15} />
                                升級建築
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Tab 3: Heroes & Tavern */}
          {tab === 'heroes' && (
            <div className="grid-heroes">
              {Object.values(HERO_TEMPLATES).map((t) => {
                const owned = player.heroes.find((h) => h.id === t.id);
                const level = owned ? owned.level : 1;
                const stats = getHeroStats(t.id, level, player);
                const nextExp = expToNextLevel(level);
                const trainCost = getEffectiveHeroTrainCost(level, player);
                const recruitCost = getEffectiveHeroRecruitCost(t.id, player);
                const assignedSquadId = owned ? findHeroSquadId(t.id) : null;

                return (
                  <div
                    key={t.id}
                    className={`card ${assignedSquadId !== null ? 'card-gold' : ''}`}
                  >
                    <div className="hero-portrait-wrap">
                      <LivePortrait
                        heroId={t.id}
                        src={t.portrait}
                        alt={t.name}
                        accentColor={t.accentColor}
                      />
                      <span className="hero-overlay-badge">
                        {owned ? `Lv.${level}` : '酒館待招募'}
                      </span>
                      {assignedSquadId !== null && (
                        <span className="hero-deployed-badge">
                          第 {assignedSquadId + 1} 小隊
                        </span>
                      )}
                      <button
                        className="hd-open-btn"
                        onClick={() => setDetailHeroId(t.id)}
                        aria-label={`查看${t.name}詳細屬性`}
                      >
                        <ScrollText size={13} />
                        角色詳情
                      </button>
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
                        <h3
                          style={{ fontSize: 20, fontWeight: 800, cursor: 'pointer' }}
                          onClick={() => setDetailHeroId(t.id)}
                          title="查看角色詳情"
                        >
                          {t.name}
                        </h3>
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
                          招募加入戰隊 ({recruitCost} 金幣)
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Tab 4: 3-Squad Formation & Barracks (Up to 12 Heroes + 48 Soldiers = 60 vs 60) */}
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
                    升級「領地建設 → 領主大廳」即可解鎖更多小隊與 20 人滿編上限！
                  </p>
                </div>
                <button className="btn btn-primary" onClick={() => setTab('territory')}>
                  <Castle size={16} />
                  前往領主大廳擴編
                </button>
              </div>

              {/* Owned Heroes Quick-Assign Roster */}
              <div className="card" style={{ marginBottom: 16, padding: 14 }}>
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
                    已招募女英雄編隊（{player.heroes.length} 位）— 點按鈕直接調派至第 1～3 隊，或點選後點下方「空位」
                  </div>
                  {selectedHeroId && HERO_TEMPLATES[selectedHeroId] && (
                    <span style={{ fontSize: 12, color: '#34d399', fontWeight: 700 }}>
                      已選取：{HERO_TEMPLATES[selectedHeroId].name}（請點下方「點此上場」空位）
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
                  const unitCost = getEffectiveSoldierHireCost(sq.soldierType, player);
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
                              <Lock size={14} /> 升級領主大廳解鎖
                            </span>
                          )}
                        </div>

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
                                    background:
                                      !ht && unlocked && selectedHeroId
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
                            <div style={{ display: 'flex', gap: 4, marginTop: 4, flexWrap: 'wrap' }}>
                              {(['shield', 'spear', 'sword', 'cavalry', 'archer'] as SoldierType[]).map((type) => (
                                <button
                                  key={type}
                                  disabled={!unlocked}
                                  onClick={() => handleChangeSquadSoldierType(sq.id, type)}
                                  style={{
                                    flex: '1 1 18%',
                                    minWidth: 46,
                                    padding: '4px 5px',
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
                                  {type === 'shield'
                                    ? '盾兵'
                                    : type === 'spear'
                                    ? '槍兵'
                                    : type === 'sword'
                                    ? '劍兵'
                                    : type === 'cavalry'
                                    ? '騎兵'
                                    : '弓兵'}
                                </button>
                              ))}
                            </div>
                          </div>
                        </div>

                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 13 }}>
                          <span style={{ color: '#94a3b8' }}>
                            {st.name}（單價 {unitCost}G）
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
