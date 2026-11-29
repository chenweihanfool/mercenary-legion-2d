import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpCircle,
  ChevronLeft,
  ChevronRight,
  Crosshair,
  Footprints,
  Heart,
  Shield,
  Sparkles,
  Star,
  Swords,
  Timer,
  X,
  Zap,
} from 'lucide-react';
import {
  HERO_TEMPLATES,
  expToNextLevel,
  getEffectiveHeroRecruitCost,
  getEffectiveHeroTrainCost,
  getHeroStats,
} from '../data/gameData';
import { HERO_CLASS_INFO, getHeroLore } from '../data/heroLore';
import { HeroTemplate, PlayerState } from '../types/game';
import { LivePortrait } from './LivePortrait';

interface HeroDetailModalProps {
  heroId: string;
  heroOrder: string[];
  player: PlayerState;
  assignedSquadId: number | null;
  onClose: () => void;
  onNavigate: (heroId: string) => void;
  onTrain: (heroId: string) => void;
  onRecruit: (heroId: string) => void;
  onAssign: (heroId: string, squadId: number | null) => void;
}

type DetailTab = 'stats' | 'skills' | 'profile';

/** Combat power formula mirrored from calculateSquadPower. */
const heroPower = (s: { hp: number; atk: number; def: number }) =>
  Math.round(s.hp * 0.25 + s.atk * 2.5 + s.def * 2);

/* ---------------- Aptitude radar ---------------- */

interface AptitudeAxis {
  key: string;
  label: string;
  value: (t: HeroTemplate) => number;
}

const APTITUDE_AXES: AptitudeAxis[] = [
  { key: 'hp', label: '生命', value: (t) => t.baseHp },
  { key: 'atk', label: '攻擊', value: (t) => t.baseAtk },
  { key: 'def', label: '防禦', value: (t) => t.baseDef },
  { key: 'aspd', label: '攻速', value: (t) => 1 / t.attackCooldown },
  { key: 'range', label: '射程', value: (t) => t.attackRange },
  { key: 'spd', label: '機動', value: (t) => t.moveSpeed },
];

const gradeOf = (ratio: number) =>
  ratio >= 0.92 ? 'S' : ratio >= 0.75 ? 'A' : ratio >= 0.55 ? 'B' : ratio >= 0.35 ? 'C' : 'D';

const GRADE_COLORS: Record<string, string> = {
  S: '#fbbf24',
  A: '#fb7185',
  B: '#38bdf8',
  C: '#a3e635',
  D: '#94a3b8',
};

function useAptitude(heroId: string) {
  return useMemo(() => {
    const all = Object.values(HERO_TEMPLATES);
    const t = HERO_TEMPLATES[heroId];
    return APTITUDE_AXES.map((axis) => {
      const max = Math.max(...all.map(axis.value));
      const ratio = Math.max(0.12, axis.value(t) / max);
      return { ...axis, ratio, grade: gradeOf(ratio) };
    });
  }, [heroId]);
}

const RadarChart: React.FC<{
  axes: { label: string; ratio: number; grade: string }[];
  color: string;
}> = ({ axes, color }) => {
  const size = 240;
  const c = size / 2;
  const r = 84;
  const n = axes.length;
  const point = (i: number, k: number) => {
    const a = -Math.PI / 2 + (i * Math.PI * 2) / n;
    return [c + Math.cos(a) * r * k, c + Math.sin(a) * r * k] as const;
  };
  const ring = (k: number) =>
    axes.map((_, i) => point(i, k).join(',')).join(' ');
  const shape = axes.map((ax, i) => point(i, ax.ratio).join(',')).join(' ');

  return (
    <svg viewBox={`0 0 ${size} ${size}`} className="hd-radar" role="img" aria-label="資質雷達圖">
      <defs>
        <radialGradient id="hdRadarFill" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor={color} stopOpacity="0.15" />
          <stop offset="100%" stopColor={color} stopOpacity="0.55" />
        </radialGradient>
      </defs>
      {[0.25, 0.5, 0.75, 1].map((k) => (
        <polygon
          key={k}
          points={ring(k)}
          fill={k === 1 ? 'rgba(15,23,42,0.6)' : 'none'}
          stroke="rgba(148,163,184,0.22)"
          strokeWidth={1}
        />
      ))}
      {axes.map((_, i) => {
        const [x, y] = point(i, 1);
        return (
          <line key={i} x1={c} y1={c} x2={x} y2={y} stroke="rgba(148,163,184,0.18)" />
        );
      })}
      <polygon
        className="hd-radar-shape"
        points={shape}
        fill="url(#hdRadarFill)"
        stroke={color}
        strokeWidth={2}
        strokeLinejoin="round"
        style={{ filter: `drop-shadow(0 0 6px ${color})` }}
      />
      {axes.map((ax, i) => {
        const [x, y] = point(i, ax.ratio);
        return <circle key={`d${i}`} cx={x} cy={y} r={3.2} fill="#fff" stroke={color} strokeWidth={1.5} />;
      })}
      {axes.map((ax, i) => {
        const [x, y] = point(i, 1.28);
        return (
          <g key={`l${i}`}>
            <text x={x} y={y - 3} textAnchor="middle" className="hd-radar-label">
              {ax.label}
            </text>
            <text
              x={x}
              y={y + 12}
              textAnchor="middle"
              className="hd-radar-grade"
              fill={GRADE_COLORS[ax.grade]}
            >
              {ax.grade}
            </text>
          </g>
        );
      })}
    </svg>
  );
};

/* ---------------- Stat row ---------------- */

const StatRow: React.FC<{
  icon: React.ReactNode;
  label: string;
  value: number | string;
  next?: number;
  current?: number;
  barRatio: number;
  color: string;
  hint?: string;
}> = ({ icon, label, value, next, current, barRatio, color, hint }) => {
  const delta = next !== undefined && current !== undefined ? next - current : 0;
  return (
    <div className="hd-stat-row" title={hint}>
      <div className="hd-stat-label">
        <span className="hd-stat-icon" style={{ color }}>
          {icon}
        </span>
        {label}
      </div>
      <div className="hd-stat-bar">
        <div
          className="hd-stat-fill"
          style={{
            width: `${Math.min(100, Math.max(4, barRatio * 100))}%`,
            background: `linear-gradient(90deg, ${color}55, ${color})`,
          }}
        />
      </div>
      <div className="hd-stat-value">
        {value}
        {delta > 0 && <span className="hd-stat-delta">+{delta}</span>}
      </div>
    </div>
  );
};

/* ---------------- Main modal ---------------- */

export const HeroDetailModal: React.FC<HeroDetailModalProps> = ({
  heroId,
  heroOrder,
  player,
  assignedSquadId,
  onClose,
  onNavigate,
  onTrain,
  onRecruit,
  onAssign,
}) => {
  const [tab, setTab] = useState<DetailTab>('stats');
  const [quoteIdx, setQuoteIdx] = useState(0);

  const t = HERO_TEMPLATES[heroId];
  const lore = getHeroLore(heroId);
  const classInfo = HERO_CLASS_INFO[t.heroClass];
  const owned = player.heroes.find((h) => h.id === heroId);
  const level = owned?.level ?? 1;
  const stats = getHeroStats(heroId, level, player);
  const nextStats = getHeroStats(heroId, level + 1, player);
  const power = heroPower(stats);
  const nextExp = expToNextLevel(level);
  const trainCost = getEffectiveHeroTrainCost(level, player);
  const recruitCost = getEffectiveHeroRecruitCost(heroId, player);
  const aptitude = useAptitude(heroId);

  // Compare against the strongest hero at the same level for bar lengths.
  const peers = useMemo(() => {
    const list = Object.keys(HERO_TEMPLATES).map((id) => getHeroStats(id, level, player));
    return {
      hp: Math.max(...list.map((s) => s.hp)),
      atk: Math.max(...list.map((s) => s.atk)),
      def: Math.max(...list.map((s) => s.def)),
    };
  }, [level, player]);

  const dps = (stats.atk * 0.76) / t.attackCooldown;
  const nextDps = (nextStats.atk * 0.76) / t.attackCooldown;
  const maxDps = Math.max(
    ...Object.values(HERO_TEMPLATES).map(
      (h) => (getHeroStats(h.id, level, player).atk * 0.76) / h.attackCooldown
    )
  );

  // Bonus sources breakdown.
  const charm = player.systemTalent === 'goddess_charm';
  const tavernLv = player.buildings.goddess_tavern;
  const bonusSources = [
    { label: `等級成長（Lv.${level}）`, value: `生命／攻擊 +${Math.round((level - 1) * 22)}%・防禦 +${Math.round((level - 1) * 16)}%`, active: level > 1 },
    { label: `女神酒館 Lv.${tavernLv}`, value: `攻擊 +${(tavernLv - 1) * 10}%`, active: tavernLv > 1 },
    { label: '系統天賦・女神親和', value: '全屬性 +20%・招募 -35%・訓練 -25%', active: charm },
  ];

  const idx = heroOrder.indexOf(heroId);
  const prevId = heroOrder[(idx - 1 + heroOrder.length) % heroOrder.length];
  const nextId = heroOrder[(idx + 1) % heroOrder.length];

  useEffect(() => {
    setQuoteIdx(0);
  }, [heroId]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowLeft') onNavigate(prevId);
      else if (e.key === 'ArrowRight') onNavigate(nextId);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, onNavigate, prevId, nextId]);

  const accent = t.accentColor;

  return (
    <div className="hd-overlay" onClick={onClose}>
      <div
        key={heroId}
        className="hd-modal"
        onClick={(e) => e.stopPropagation()}
        style={{ '--hd-accent': accent } as React.CSSProperties}
      >
        <button className="hd-close" onClick={onClose} aria-label="關閉角色詳情">
          <X size={18} />
        </button>

        {/* ---------- Left: portrait ---------- */}
        <div className="hd-left">
          <div className="hd-portrait">
            <LivePortrait heroId={t.id} src={t.portrait} alt={t.name} accentColor={accent} />
            <div className="hd-portrait-fade" />
            <div className="hd-class-chip" style={{ borderColor: classInfo.color, color: classInfo.color }}>
              {classInfo.label}・{lore.element}
            </div>
            <div className="hd-stars">
              {Array.from({ length: 5 }).map((_, i) => (
                <Star
                  key={i}
                  size={16}
                  fill={i < lore.rarity ? '#fbbf24' : 'transparent'}
                  color={i < lore.rarity ? '#fbbf24' : '#475569'}
                />
              ))}
            </div>
            <div className="hd-nameplate">
              <div className="hd-title" style={{ color: accent }}>
                {t.title}
              </div>
              <div className="hd-name">{t.name}</div>
            </div>
            <div className="hd-sprite" title="戰場 Q 版造型">
              <img src={t.sprite} alt={`${t.name} Q版`} />
            </div>
          </div>

          <div className="hd-nav">
            <button className="btn btn-ghost" onClick={() => onNavigate(prevId)} aria-label="上一位">
              <ChevronLeft size={16} />
              {HERO_TEMPLATES[prevId].name}
            </button>
            <span className="hd-nav-count">
              {idx + 1} / {heroOrder.length}
            </span>
            <button className="btn btn-ghost" onClick={() => onNavigate(nextId)} aria-label="下一位">
              {HERO_TEMPLATES[nextId].name}
              <ChevronRight size={16} />
            </button>
          </div>
        </div>

        {/* ---------- Right: info ---------- */}
        <div className="hd-right">
          <div className="hd-header">
            <div className="hd-level-block">
              <div className="hd-level">
                <span>Lv.</span>
                {level}
              </div>
              <div className="hd-status">
                {owned
                  ? assignedSquadId !== null
                    ? `第 ${assignedSquadId + 1} 小隊・出戰中`
                    : '待命中'
                  : '尚未招募'}
              </div>
            </div>
            <div className="hd-power">
              <div className="hd-power-label">戰力</div>
              <div className="hd-power-value">{power.toLocaleString()}</div>
              {owned && (
                <div className="hd-power-next">升級後 {heroPower(nextStats).toLocaleString()}</div>
              )}
            </div>
          </div>

          {owned && (
            <div className="hd-exp">
              <div className="hd-exp-text">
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
                    background: `linear-gradient(90deg, #34d399, ${accent})`,
                  }}
                />
              </div>
            </div>
          )}

          <div className="hd-tabs">
            {(
              [
                ['stats', '屬性'],
                ['skills', '技能'],
                ['profile', '檔案'],
              ] as [DetailTab, string][]
            ).map(([k, label]) => (
              <button
                key={k}
                className={`hd-tab ${tab === k ? 'active' : ''}`}
                onClick={() => setTab(k)}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="hd-tab-body">
            {tab === 'stats' && (
              <div className="hd-stats-grid">
                <div className="hd-panel">
                  <div className="hd-panel-title">
                    戰鬥屬性
                    {owned && <span className="hd-panel-sub">綠字為升級後增加值</span>}
                  </div>
                  <StatRow
                    icon={<Heart size={14} />}
                    label="生命"
                    value={stats.hp}
                    current={stats.hp}
                    next={owned ? nextStats.hp : undefined}
                    barRatio={stats.hp / peers.hp}
                    color="#4ade80"
                  />
                  <StatRow
                    icon={<Swords size={14} />}
                    label="攻擊"
                    value={stats.atk}
                    current={stats.atk}
                    next={owned ? nextStats.atk : undefined}
                    barRatio={stats.atk / peers.atk}
                    color="#fb7185"
                  />
                  <StatRow
                    icon={<Shield size={14} />}
                    label="防禦"
                    value={stats.def}
                    current={stats.def}
                    next={owned ? nextStats.def : undefined}
                    barRatio={stats.def / peers.def}
                    color="#38bdf8"
                    hint={`每次受擊減免約 ${Math.round(stats.def * 0.42)} 點傷害`}
                  />
                  <StatRow
                    icon={<Zap size={14} />}
                    label="秒傷"
                    value={Math.round(dps)}
                    current={Math.round(dps)}
                    next={owned ? Math.round(nextDps) : undefined}
                    barRatio={dps / maxDps}
                    color="#facc15"
                    hint="攻擊 × 0.76 ÷ 攻擊間隔（未計敵方防禦）"
                  />

                  <div className="hd-mini-grid">
                    <div>
                      <Timer size={13} /> 攻擊間隔
                      <b>{t.attackCooldown.toFixed(2)}s</b>
                    </div>
                    <div>
                      <Crosshair size={13} /> 射程
                      <b>{t.attackRange}</b>
                    </div>
                    <div>
                      <Footprints size={13} /> 移速
                      <b>{t.moveSpeed}</b>
                    </div>
                    <div>
                      <Shield size={13} /> 每擊減傷
                      <b>{Math.round(stats.def * 0.42)}</b>
                    </div>
                  </div>
                </div>

                <div className="hd-panel hd-panel-radar">
                  <div className="hd-panel-title">
                    天生資質
                    <span className="hd-panel-sub">{classInfo.role}</span>
                  </div>
                  <RadarChart axes={aptitude} color={accent} />
                </div>

                <div className="hd-panel hd-panel-wide">
                  <div className="hd-panel-title">屬性加成來源</div>
                  <div className="hd-bonus-list">
                    {bonusSources.map((b) => (
                      <div key={b.label} className={`hd-bonus ${b.active ? 'on' : ''}`}>
                        <span className="hd-bonus-dot" />
                        <span className="hd-bonus-label">{b.label}</span>
                        <span className="hd-bonus-value">{b.active ? b.value : '未生效'}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {tab === 'skills' && (
              <div className="hd-skills">
                <div className="hd-skill-card hd-skill-ult">
                  <div className="hd-skill-icon">
                    <Sparkles size={26} />
                    <svg viewBox="0 0 44 44" className="hd-cd-ring">
                      <circle cx="22" cy="22" r="20" />
                    </svg>
                  </div>
                  <div className="hd-skill-text">
                    <div className="hd-skill-type">奧義・主動</div>
                    <div className="hd-skill-name">{t.skillName}</div>
                    <div className="hd-skill-desc">{t.skillDesc}</div>
                    <div className="hd-skill-tags">
                      <span>
                        <Timer size={12} /> 冷卻 {t.skillCooldown}s
                      </span>
                      <span>
                        <Swords size={12} /> 基準傷害 ≈ {Math.round(stats.atk * (parseInt(t.skillDesc.match(/(\d+)%/)?.[1] ?? '100', 10) / 100))}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="hd-skill-card">
                  <div className="hd-skill-icon passive">
                    <Shield size={24} />
                  </div>
                  <div className="hd-skill-text">
                    <div className="hd-skill-type">天賦・被動</div>
                    <div className="hd-skill-name">{lore.traitName}</div>
                    <div className="hd-skill-desc">{lore.traitDesc}</div>
                  </div>
                </div>

                <div className="hd-skill-card">
                  <div className="hd-skill-icon basic">
                    <Swords size={22} />
                  </div>
                  <div className="hd-skill-text">
                    <div className="hd-skill-type">普通攻擊</div>
                    <div className="hd-skill-name">
                      {t.attackRange > 150 ? '遠程射擊' : '近戰斬擊'}
                    </div>
                    <div className="hd-skill-desc">
                      每 {t.attackCooldown.toFixed(2)} 秒對射程 {t.attackRange} 內的敵人造成 100% 攻擊傷害（目前 {stats.atk}）。
                    </div>
                  </div>
                </div>
              </div>
            )}

            {tab === 'profile' && (
              <div className="hd-profile">
                <div className="hd-profile-facts">
                  <div><span>年齡</span>{lore.age}</div>
                  <div><span>身高</span>{lore.height}</div>
                  <div><span>生日</span>{lore.birthday}</div>
                  <div><span>屬性</span>{lore.element}</div>
                  <div className="wide"><span>喜好</span>{lore.likes}</div>
                </div>
                <p className="hd-bio">{lore.bio}</p>
                <button
                  className="hd-quote"
                  onClick={() => setQuoteIdx((i) => (i + 1) % lore.quotes.length)}
                  title="點擊切換台詞"
                >
                  <span key={quoteIdx} className="hd-quote-text">
                    {lore.quotes[quoteIdx]}
                  </span>
                  <span className="hd-quote-hint">
                    語錄 {quoteIdx + 1}/{lore.quotes.length}・點擊切換
                  </span>
                </button>
              </div>
            )}
          </div>

          {/* ---------- Actions ---------- */}
          <div className="hd-actions">
            {owned ? (
              <>
                <button className="btn btn-primary" style={{ flex: 1 }} onClick={() => onTrain(heroId)}>
                  <ArrowUpCircle size={16} />
                  訓練升級（{trainCost} 金幣）
                </button>
                <select
                  className="hd-select"
                  value={assignedSquadId === null ? '' : String(assignedSquadId)}
                  onChange={(e) =>
                    onAssign(heroId, e.target.value === '' ? null : Number(e.target.value))
                  }
                >
                  <option value="">待命中</option>
                  {player.squads.slice(0, player.unlockedSquads).map((sq) => (
                    <option key={sq.id} value={sq.id}>
                      派往第 {sq.id + 1} 隊
                    </option>
                  ))}
                </select>
              </>
            ) : (
              <button className="btn btn-rose" style={{ flex: 1 }} onClick={() => onRecruit(heroId)}>
                <Sparkles size={16} />
                招募加入戰隊（{recruitCost} 金幣）
              </button>
            )}
          </div>
          <div className="hd-keys">← → 切換角色・Esc 關閉</div>
        </div>
      </div>
    </div>
  );
};
