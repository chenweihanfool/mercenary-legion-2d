import React, { useEffect, useRef, useState } from 'react';
import {
  Compass,
  Crosshair,
  Crown,
  Dices,
  FastForward,
  Flag,
  LogOut,
  Pause,
  Play,
  RotateCcw,
  Shield,
  Skull,
  Sparkles,
  Swords,
  Trophy,
  Video,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { BattleEngine } from '../engine/BattleEngine';
import { BattleOrderId, EngineSnapshot } from '../engine/BattleTypes';
import { CameraAngleMode, RenderBackendType, ThreeBattleRenderer } from '../engine/ThreeBattleRenderer';
import { BattleResult, PlayerState, Quest, SquadOrderStance, WaypointAction } from '../types/game';
import { HERO_TEMPLATES } from '../data/gameData';
import { resolveHeroIdFromPortrait } from '../data/portraitConfig';
import { LiveAvatar } from './LiveAvatar';

interface BattleViewProps {
  player: PlayerState;
  quest: Quest;
  onComplete: (result: BattleResult) => void;
  onRetreat: () => void;
}

const STANCE_OPTIONS: { id: SquadOrderStance; label: string; hint: string }[] = [
  { id: 'assault', label: '突擊', hint: '直插目標並積極接戰' },
  { id: 'hold', label: '固守', hint: '奪點後結陣死守防線' },
  { id: 'flank', label: '包抄', hint: '繞過側翼突襲敵後排' },
  { id: 'volley', label: '齊射', hint: '遠程維持射程齊射壓制' },
];

const WAYPOINT_ACTION_OPTIONS: {
  id: WaypointAction;
  label: string;
  short: string;
  color: string;
  hint: string;
}[] = [
  { id: 'assault', label: '⚔️ 主攻', short: '主攻', color: '#facc15', hint: '設定據點為主攻終點，或在空地設強攻節點' },
  { id: 'feint', label: '🎭 佯攻誘敵', short: '佯攻', color: '#f97316', hint: '在目標點交火誘敵 4.5 秒後自動轉往下個節點' },
  { id: 'flank', label: '🔄 側翼包圍', short: '包圍', color: '#c084fc', hint: '低接戰門檻繞翼穿插，從側後方合圍敵軍' },
  { id: 'hold', label: '🛡️ 固守', short: '固守', color: '#38bdf8', hint: '移動並駐守該戰術區域' },
];

export const BattleView: React.FC<BattleViewProps> = ({
  player,
  quest,
  onComplete,
  onRetreat,
}) => {
  const stageHostRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<BattleEngine | null>(null);
  const rendererRef = useRef<ThreeBattleRenderer | null>(null);
  const isPanningRef = useRef(false);
  const panButtonRef = useRef<number>(0);
  const panStartPosRef = useRef({ x: 0, y: 0 });
  const lastPanPosRef = useRef({ x: 0, y: 0 });
  const keysPressedRef = useRef<Set<string>>(new Set());

  const [snapshot, setSnapshot] = useState<EngineSnapshot | null>(null);
  const [speed, setSpeed] = useState<0.25 | 0.5 | 1 | 2>(0.5);
  const [muted, setMuted] = useState(false);
  const [result, setResult] = useState<BattleResult | null>(null);
  const [renderBackend, setRenderBackend] = useState<RenderBackendType | 'Init'>('Init');
  const [cameraAngle, setCameraAngle] = useState<CameraAngleMode>('tactical');
  const [fps, setFps] = useState<number>(60);

  useEffect(() => {
    const hostEl = stageHostRef.current;
    if (!hostEl) return;

    const engine = new BattleEngine(player, quest);
    engine.audio.setMuted(muted);
    engine.speedMultiplier = speed;
    engineRef.current = engine;
    setSnapshot(engine.getSnapshot());
    setResult(null);

    const threeRenderer = new ThreeBattleRenderer();
    threeRenderer.setCameraAngleMode(cameraAngle);
    rendererRef.current = threeRenderer;
    engine.customScreenToWorld = (sx, sy) => threeRenderer.screenToWorld(sx, sy);
    let disposed = false;

    threeRenderer.init(hostEl, engine.viewWidth, engine.viewHeight).then((backend) => {
      if (!disposed) {
        setRenderBackend(backend);
      }
    });

    let animId = 0;
    let lastTime = performance.now();
    let hudTimer = 0;
    let fpsTimer = 0;
    let frameCount = 0;

    const loop = (now: number) => {
      if (disposed) return;
      const dt = (now - lastTime) / 1000;
      lastTime = now;

      const keys = keysPressedRef.current;
      if (keys.size > 0) {
        let kx = 0;
        let ky = 0;
        if (keys.has('KeyA') || keys.has('ArrowLeft')) kx += 1;
        if (keys.has('KeyD') || keys.has('ArrowRight')) kx -= 1;
        if (keys.has('KeyW') || keys.has('ArrowUp')) ky += 1;
        if (keys.has('KeyS') || keys.has('ArrowDown')) ky -= 1;
        if (kx !== 0 || ky !== 0) {
          const panSpeed = 520 * Math.min(0.05, dt);
          engine.panBy(kx * panSpeed, ky * panSpeed);
        }
      }

      engine.update(dt);
      threeRenderer.render(engine.getRenderState());

      frameCount += 1;
      fpsTimer += dt;
      if (fpsTimer >= 0.45) {
        setFps(Math.round(frameCount / fpsTimer));
        frameCount = 0;
        fpsTimer = 0;
      }

      hudTimer += dt;
      if (hudTimer >= 0.08 || engine.finished) {
        hudTimer = 0;
        setSnapshot(engine.getSnapshot());
      }

      if (engine.finished && engine.result) {
        setResult(engine.result);
        return;
      }

      animId = requestAnimationFrame(loop);
    };

    animId = requestAnimationFrame(loop);

    const getCanvasRect = () => {
      const canvas = hostEl.querySelector('canvas');
      return (canvas ?? hostEl).getBoundingClientRect();
    };

    const onNativeWheel = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (!engineRef.current) return;
      const rect = getCanvasRect();
      const sx = ((e.clientX - rect.left) / rect.width) * engineRef.current.viewWidth;
      const sy = ((e.clientY - rect.top) / rect.height) * engineRef.current.viewHeight;
      engineRef.current.zoomAt(e.deltaY < 0 ? 0.08 : -0.08, sx, sy);
      setSnapshot(engineRef.current.getSnapshot());
    };
    hostEl.addEventListener('wheel', onNativeWheel, { passive: false });

    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (
        e.code === 'KeyW' ||
        e.code === 'KeyA' ||
        e.code === 'KeyS' ||
        e.code === 'KeyD' ||
        e.code === 'ArrowUp' ||
        e.code === 'ArrowDown' ||
        e.code === 'ArrowLeft' ||
        e.code === 'ArrowRight'
      ) {
        keysPressedRef.current.add(e.code);
        return;
      }

      const eng = engineRef.current;
      if (!eng) return;

      if (e.code === 'KeyC') {
        setCameraAngle((prev) => {
          const next: CameraAngleMode = prev === 'tactical' ? 'cinematic' : 'tactical';
          rendererRef.current?.setCameraAngleMode(next);
          return next;
        });
        return;
      }
      if (e.code === 'KeyF') {
        eng.setAutoCamera(!eng.autoCamera);
        setSnapshot(eng.getSnapshot());
        return;
      }

      if (eng.phase !== 'fighting') return;

      if (e.code === 'Space' && tag !== 'BUTTON') {
        e.preventDefault();
        eng.togglePause();
        setSnapshot(eng.getSnapshot());
      } else if (e.code === 'KeyQ') {
        if (eng.issueBattleOrder('charge')) setSnapshot(eng.getSnapshot());
      } else if (e.code === 'KeyE') {
        if (eng.issueBattleOrder('hold_line')) setSnapshot(eng.getSnapshot());
      } else if (e.code === 'KeyR') {
        if (eng.issueBattleOrder('volley_focus')) setSnapshot(eng.getSnapshot());
      } else if (e.code >= 'Digit1' && e.code <= 'Digit5') {
        const idx = Number(e.code.replace('Digit', '')) - 1;
        const heroes = eng.getHeroHudList();
        const target = heroes[idx];
        if (target) {
          if (target.skillReady && eng.manualCastHeroSkill(target.heroId)) {
            setSnapshot(eng.getSnapshot());
          } else {
            eng.focusHero(eng.focusedHeroId === target.heroId ? null : target.heroId);
            setSnapshot(eng.getSnapshot());
          }
        }
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keysPressedRef.current.delete(e.code);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    return () => {
      disposed = true;
      cancelAnimationFrame(animId);
      hostEl.removeEventListener('wheel', onNativeWheel);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      threeRenderer.destroy();
      rendererRef.current = null;
    };
  }, [player, quest]);

  const getActiveCanvasRect = () => {
    const host = stageHostRef.current;
    if (!host) return null;
    const canvas = host.querySelector('canvas');
    return (canvas ?? host).getBoundingClientRect();
  };

  const toCanvasCoords = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = getActiveCanvasRect();
    const engine = engineRef.current;
    if (!rect || !engine) return { sx: 0, sy: 0 };
    return {
      sx: ((e.clientX - rect.left) / rect.width) * engine.viewWidth,
      sy: ((e.clientY - rect.top) / rect.height) * engine.viewHeight,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const engine = engineRef.current;
    if (!engine) return;
    if ((e.target as HTMLElement).closest('button')) return;
    const { sx, sy } = toCanvasCoords(e);

    if (e.button === 1 || e.button === 2) {
      isPanningRef.current = true;
      panButtonRef.current = e.button;
      panStartPosRef.current = { x: e.clientX, y: e.clientY };
      lastPanPosRef.current = { x: e.clientX, y: e.clientY };
      return;
    }

    const handled = engine.handleCanvasPointerDown(sx, sy);
    if (handled) {
      setSnapshot(engine.getSnapshot());
    } else if (engine.phase === 'fighting') {
      isPanningRef.current = true;
      panButtonRef.current = e.button;
      panStartPosRef.current = { x: e.clientX, y: e.clientY };
      lastPanPosRef.current = { x: e.clientX, y: e.clientY };
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const engine = engineRef.current;
    if (!engine) return;
    if (isPanningRef.current) {
      const rect = getActiveCanvasRect();
      const scale = rect ? engine.viewWidth / rect.width : 1;
      const dx = (e.clientX - lastPanPosRef.current.x) * scale;
      const dy = (e.clientY - lastPanPosRef.current.y) * scale;
      lastPanPosRef.current = { x: e.clientX, y: e.clientY };
      engine.panBy(dx, dy);
      setSnapshot(engine.getSnapshot());
      return;
    }
    if (engine.phase === 'planning') {
      const { sx, sy } = toCanvasCoords(e);
      engine.handleCanvasPointerMove(sx, sy);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const engine = engineRef.current;
    if (
      isPanningRef.current &&
      panButtonRef.current === 2 &&
      engine &&
      engine.phase === 'fighting'
    ) {
      const moved = Math.hypot(
        e.clientX - panStartPosRef.current.x,
        e.clientY - panStartPosRef.current.y
      );
      if (moved < 6) {
        const { sx, sy } = toCanvasCoords(e);
        if (engine.handleCanvasRightClick(sx, sy)) {
          setSnapshot(engine.getSnapshot());
        }
      }
    }
    isPanningRef.current = false;
    engine?.handleCanvasPointerUp();
  };

  const handlePointerLeave = () => {
    isPanningRef.current = false;
    engineRef.current?.handleCanvasPointerUp();
  };

  const toggleSpeed = () => {
    const next: 0.25 | 0.5 | 1 | 2 =
      speed === 0.25 ? 0.5 : speed === 0.5 ? 1 : speed === 1 ? 2 : 0.25;
    setSpeed(next);
    if (engineRef.current) {
      engineRef.current.speedMultiplier = next;
    }
  };

  const togglePause = () => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.togglePause();
    setSnapshot(engine.getSnapshot());
  };

  const toggleAutoSkill = () => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.setAutoSkill(!engine.autoSkill);
    setSnapshot(engine.getSnapshot());
  };

  const handleIssueOrder = (order: BattleOrderId) => {
    const engine = engineRef.current;
    if (!engine) return;
    if (engine.issueBattleOrder(order)) {
      setSnapshot(engine.getSnapshot());
    }
  };

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    engineRef.current?.audio.setMuted(next);
  };

  const toggleAutoCamera = () => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.setAutoCamera(!engine.autoCamera);
    setSnapshot(engine.getSnapshot());
  };

  const toggleCameraAngle = () => {
    const next: CameraAngleMode = cameraAngle === 'tactical' ? 'cinematic' : 'tactical';
    setCameraAngle(next);
    rendererRef.current?.setCameraAngleMode(next);
  };

  const handleStartBattle = () => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.startBattle();
    setSnapshot(engine.getSnapshot());
  };

  const phase = snapshot?.phase ?? 'planning';
  const maxUnitStatDamage = Math.max(
    1,
    ...(result?.unitStats?.map((u) => Math.max(u.damageDealt, u.damageBlocked)) ?? [1])
  );

  return (
    <div className="battle-container">
      {/* Header & Morale Bar */}
      <div className="battle-header">
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <Swords size={20} color="#fbbf24" />
            <h2 style={{ fontSize: 18, fontWeight: 800 }}>{quest.title}</h2>
            <span
              style={{
                fontSize: 12,
                padding: '2px 10px',
                borderRadius: 999,
                background: phase === 'planning' ? 'rgba(56, 189, 248, 0.18)' : 'rgba(251, 191, 36, 0.18)',
                color: phase === 'planning' ? '#7dd3fc' : '#fde68a',
                fontWeight: 700,
              }}
            >
              {phase === 'planning'
                ? '戰前沙盤佈陣'
                : phase === 'outro'
                ? snapshot?.outroVictory
                  ? '凱旋慶祝中'
                  : '戰局落幕'
                : snapshot?.paused
                ? '戰術暫停中（Space 繼續）'
                : `第 ${snapshot?.elapsedSec ?? 0} 秒・實戰演示`}
            </span>
            <span
              style={{
                fontSize: 12,
                padding: '2px 10px',
                borderRadius: 999,
                background: 'rgba(30, 41, 59, 0.9)',
                color: '#e2e8f0',
              }}
            >
              我方 {snapshot?.alliesAlive ?? 0} vs 敵軍 {snapshot?.enemiesAlive ?? 0}
            </span>
            <span
              style={{
                fontSize: 11,
                fontWeight: 800,
                padding: '2px 10px',
                borderRadius: 999,
                background: 'rgba(16, 185, 129, 0.2)',
                border: '1px solid rgba(52, 211, 153, 0.5)',
                color: '#6ee7b7',
              }}
              title="HD-2D 3D PBR 渲染與即時幀率"
            >
              ⚡ {renderBackend} • {fps} FPS
            </span>
          </div>

          {/* Control Points + Morale Strip */}
          {snapshot && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 6, flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
                <span style={{ color: '#38bdf8', fontWeight: 700 }}>
                  我方士氣 {snapshot.allyMorale}
                </span>
                <div className="morale-track">
                  <div
                    className="morale-fill-ally"
                    style={{
                      width: `${(snapshot.allyMorale / Math.max(1, snapshot.allyMorale + snapshot.enemyMorale)) * 100}%`,
                    }}
                  />
                </div>
                <span style={{ color: '#fb7185', fontWeight: 700 }}>
                  {snapshot.enemyMorale} 敵軍士氣
                </span>
              </div>

              <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                {snapshot.controlPoints.map((cp) => (
                  <span
                    key={cp.id}
                    style={{
                      fontSize: 11,
                      padding: '2px 8px',
                      borderRadius: 6,
                      border: `1px solid ${
                        cp.owner === 'ally' ? '#38bdf8' : cp.owner === 'enemy' ? '#f43f5e' : '#64748b'
                      }`,
                      background:
                        cp.owner === 'ally'
                          ? 'rgba(56, 189, 248, 0.16)'
                          : cp.owner === 'enemy'
                          ? 'rgba(244, 63, 94, 0.16)'
                          : 'rgba(15, 23, 42, 0.7)',
                      color:
                        cp.owner === 'ally' ? '#7dd3fc' : cp.owner === 'enemy' ? '#fda4af' : '#cbd5e1',
                    }}
                  >
                    <Flag size={10} style={{ display: 'inline', marginRight: 3 }} />
                    {cp.name}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>

        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {phase === 'fighting' && (
            <>
              <button
                className={`btn ${snapshot?.paused ? 'btn-primary' : 'btn-ghost'}`}
                onClick={togglePause}
                style={{ padding: '7px 11px', fontSize: 12 }}
                title="暫停／繼續戰鬥（空白鍵 Space）"
              >
                {snapshot?.paused ? <Play size={14} /> : <Pause size={14} />}
                {snapshot?.paused ? '繼續' : '暫停'}
              </button>
              <button
                className={`btn ${snapshot?.autoSkill ? 'btn-emerald' : 'btn-ghost'}`}
                onClick={toggleAutoSkill}
                style={{ padding: '7px 11px', fontSize: 12 }}
                title="切換英雄奧義為自動或手動點放"
              >
                <Sparkles size={14} />
                {snapshot?.autoSkill ? '自動奧義' : '手動奧義'}
              </button>
            </>
          )}
          <button
            className={`btn ${cameraAngle === 'cinematic' ? 'btn-primary' : 'btn-ghost'}`}
            onClick={toggleCameraAngle}
            style={{ padding: '7px 11px', fontSize: 12 }}
            title="切換 3D 鏡頭俯角（俯視沙盤 / 貼地寫實）"
          >
            <Video size={14} />
            {cameraAngle === 'cinematic' ? '貼地寫實' : '俯視沙盤'}
          </button>
          <button
            className={`btn ${snapshot?.autoCamera ? 'btn-emerald' : 'btn-ghost'}`}
            onClick={toggleAutoCamera}
            style={{ padding: '7px 11px', fontSize: 12 }}
          >
            <Crosshair size={14} />
            {snapshot?.autoCamera ? '自動鏡頭' : '自由視角（點此重置）'}
          </button>
          <button
            className={`btn ${speed !== 0.5 ? 'btn-primary' : 'btn-ghost'}`}
            onClick={toggleSpeed}
            style={{ padding: '7px 11px', fontSize: 12 }}
            title="切換播放速度（0.25x 子彈時間 / 0.5x 寫實 / 1x 標準 / 2x 加速）"
          >
            <FastForward size={14} />
            {speed}x 速度
          </button>
          <button
            className="btn btn-ghost"
            onClick={toggleMute}
            style={{ padding: '7px 11px', fontSize: 12 }}
            title={muted ? '開啟音效' : '靜音'}
          >
            {muted ? <VolumeX size={14} /> : <Volume2 size={14} />}
          </button>
          <button
            className="btn btn-ghost"
            onClick={onRetreat}
            style={{ padding: '7px 11px', fontSize: 12 }}
          >
            <LogOut size={14} />
            撤退
          </button>
        </div>
      </div>

      {/* Single-Screen Workspace: Left Battlefield + Right Side Controls */}
      <div className="battle-workspace">
        {/* Tactical 2.5D Battlefield (PixiJS v8 WebGPU / WebGL2) */}
        <div
          ref={stageHostRef}
          className="battle-canvas-wrap"
          style={{ cursor: phase === 'planning' ? 'crosshair' : 'grab' }}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerLeave={handlePointerLeave}
          onContextMenu={(e) => e.preventDefault()}
        >

        {/* Skip Outro Button */}
        {phase === 'outro' && (
          <button
            className="btn btn-ghost"
            onClick={() => engineRef.current?.skipOutro()}
            style={{
              position: 'absolute',
              bottom: 14,
              right: 14,
              padding: '6px 14px',
              fontSize: 12,
              background: 'rgba(15, 23, 42, 0.85)',
              borderColor: 'rgba(251, 191, 36, 0.45)',
              color: '#fde68a',
            }}
          >
            查看結算 →
          </button>
        )}

        {/* Planning Guide Overlay */}
        {phase === 'planning' && (
          <div className="battle-overlay-pill" style={{ gap: 8 }}>
            <Compass size={13} color="#7dd3fc" />
            <span>拖曳調位・點據點/空地排程路線・滾輪縮放</span>
            <button
              onClick={() => {
                engineRef.current?.rerollControlPoints();
                if (engineRef.current) setSnapshot(engineRef.current.getSnapshot());
              }}
              style={{
                pointerEvents: 'auto',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                padding: '3px 9px',
                borderRadius: 999,
                background: 'rgba(251, 191, 36, 0.2)',
                border: '1px solid rgba(251, 191, 36, 0.5)',
                color: '#fde68a',
                fontSize: 11,
                fontWeight: 800,
              }}
              title="重新隨機分布本戰略據點位置與組合"
            >
              <Dices size={12} />
              重骰據點
            </button>
          </div>
        )}

        {/* Dynamic Event Banner */}
        {phase === 'fighting' && snapshot?.bannerMessage && (
          <div className="battle-event-banner">{snapshot.bannerMessage}</div>
        )}

        {/* Live Combat Feed */}
        {phase === 'fighting' && snapshot && snapshot.combatLogs.length > 0 && (
          <div className="battle-combat-feed">
            {snapshot.combatLogs.slice(-4).map((log) => (
              <div
                key={log.id}
                className="combat-feed-item"
                style={{ color: log.color, borderLeftColor: log.color }}
              >
                <span style={{ color: '#94a3b8', marginRight: 5 }}>[{log.timeSec}s]</span>
                {log.text}
              </div>
            ))}
          </div>
        )}

        {/* Boss HP Bar */}
        {phase === 'fighting' && snapshot?.bossHud && (
          <div className="boss-hud-bar">
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, fontWeight: 800 }}>
              <span style={{ color: '#fca5a5' }}>
                ☠️ {snapshot.bossHud.name}
              </span>
              {snapshot.bossHud.casting && (
                <span style={{ color: '#fde047' }}>⚠️ 必殺技蓄力中！</span>
              )}
            </div>
            <div className="progress-track" style={{ height: 7, marginTop: 4 }}>
              <div
                className="progress-fill"
                style={{
                  width: `${Math.max(0, (snapshot.bossHud.hp / snapshot.bossHud.maxHp) * 100)}%`,
                  background: 'linear-gradient(90deg, #dc2626, #f97316)',
                }}
              />
            </div>
          </div>
        )}

        {/* Result Modal with MVP & Unit Breakdown */}
        {result && (
          <div className="battle-result-overlay">
            <div className="result-modal" style={{ maxWidth: 560 }}>
              <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 8 }}>
                {result.victory ? (
                  <Trophy size={44} color="#fbbf24" />
                ) : (
                  <Skull size={44} color="#f43f5e" />
                )}
              </div>
              <h3
                style={{
                  fontSize: 23,
                  fontWeight: 800,
                  color: result.victory ? '#fde68a' : '#fda4af',
                  marginBottom: 4,
                }}
              >
                {result.victory ? '出征大捷・戰利品滿載！' : '軍團撤退・整軍再戰'}
              </h3>
              <p style={{ fontSize: 12, color: '#94a3b8', marginBottom: 10 }}>
                耗時 {result.durationSec} 秒 ・ 總傷害 {result.damageDealt.toLocaleString()} ・ 佔領據點{' '}
                {result.pointsCaptured ?? 0}/{result.totalPoints ?? 0} ・ 士氣 {result.finalAllyMorale ?? 50} vs{' '}
                {result.finalEnemyMorale ?? 50}
              </p>

              {/* MVP Spotlight */}
              {result.mvpName && (
                <div className="mvp-card">
                  {result.mvpPortrait && (
                    <LiveAvatar
                      heroId={resolveHeroIdFromPortrait(result.mvpPortrait)}
                      src={result.mvpPortrait}
                      alt={result.mvpName}
                      size={48}
                      readyGlow
                      className="mvp-avatar"
                    />
                  )}
                  <div style={{ flex: 1, textAlign: 'left' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: '#fbbf24', fontSize: 12, fontWeight: 800 }}>
                      <Crown size={14} /> 本場戰神 MVP
                    </div>
                    <div style={{ fontSize: 16, fontWeight: 800, color: '#f8fafc' }}>
                      {result.mvpName}
                    </div>
                  </div>
                  <div style={{ textAlign: 'right', fontSize: 12 }}>
                    <div style={{ color: '#fde68a', fontWeight: 800 }}>
                      輸出 {(result.mvpDamage ?? 0).toLocaleString()}
                    </div>
                    <div style={{ color: '#94a3b8' }}>擊殺 {result.mvpKills ?? 0} 敵軍</div>
                  </div>
                </div>
              )}

              {/* Unit Breakdown */}
              {result.unitStats && result.unitStats.length > 0 && (
                <div className="stat-breakdown-box">
                  {result.unitStats.slice(0, 5).map((u) => {
                    const primaryVal = u.damageDealt > 0 ? u.damageDealt : u.damageBlocked;
                    const barPct = Math.min(100, Math.round((primaryVal / maxUnitStatDamage) * 100));
                    return (
                      <div key={u.id} style={{ marginBottom: 6 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, marginBottom: 2 }}>
                          <span style={{ color: u.color, fontWeight: 700 }}>{u.name}</span>
                          <span style={{ color: '#cbd5e1' }}>
                            傷害 {u.damageDealt.toLocaleString()}
                            {u.damageBlocked > 0 ? ` ・ 格擋 ${u.damageBlocked}` : ''}
                            {u.chargesLanded > 0 ? ` ・ 破陣 ${u.chargesLanded}` : ''} ・ 擊殺 {u.kills}
                          </span>
                        </div>
                        <div className="progress-track" style={{ height: 5 }}>
                          <div
                            className="progress-fill"
                            style={{ width: `${barPct}%`, background: u.color }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {result.critTriggered && (
                <div
                  style={{
                    marginBottom: 8,
                    padding: '5px 10px',
                    borderRadius: 8,
                    background: 'rgba(245, 158, 11, 0.22)',
                    border: '1px solid #fbbf24',
                    color: '#fde047',
                    fontSize: 12,
                    fontWeight: 800,
                  }}
                >
                  ★ 觸發【神級掠奪暴擊】戰利品資源 2.5 倍！
                </div>
              )}

              {result.territoryCaptured && (
                <div
                  style={{
                    marginBottom: 8,
                    padding: '5px 10px',
                    borderRadius: 8,
                    background: 'rgba(16, 185, 129, 0.2)',
                    border: '1px solid #34d399',
                    color: '#6ee7b7',
                    fontSize: 12,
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
                  padding: 10,
                  borderRadius: 10,
                  background: 'rgba(30, 41, 59, 0.75)',
                }}
              >
                <div>
                  <div style={{ fontSize: 11, color: '#94a3b8' }}>戰利金幣</div>
                  <div style={{ fontSize: 15, fontWeight: 800, color: '#fbbf24' }}>+{result.goldEarned}</div>
                </div>
                <div>
                  <div style={{ fontSize: 11, color: '#94a3b8' }}>領地建材</div>
                  <div style={{ fontSize: 15, fontWeight: 800, color: '#fdba74' }}>+{result.woodEarned}</div>
                </div>
                <div>
                  <div style={{ fontSize: 11, color: '#94a3b8' }}>魔晶</div>
                  <div style={{ fontSize: 15, fontWeight: 800, color: '#c084fc' }}>+{result.crystalEarned}</div>
                </div>
                <div>
                  <div style={{ fontSize: 11, color: '#94a3b8' }}>英雄經驗</div>
                  <div style={{ fontSize: 15, fontWeight: 800, color: '#34d399' }}>+{result.expEarned}</div>
                </div>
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

        {/* Right Side Panel: Planning Orders OR Live Spectate Status */}
        <aside className="battle-side-panel">
          {phase === 'planning' && snapshot && (
            <div className="planning-dock">
              <button className="btn btn-primary start-battle-btn" onClick={handleStartBattle}>
                <Play size={16} />
                全軍出擊・系統演算開戰
              </button>

              {/* Waypoint Action Brush Selector */}
              <div
                style={{
                  padding: '8px 10px',
                  borderRadius: 10,
                  background: 'rgba(15, 23, 42, 0.85)',
                  border: '1px solid rgba(148, 163, 184, 0.2)',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    marginBottom: 6,
                  }}
                >
                  <span style={{ fontSize: 11, fontWeight: 800, color: '#cbd5e1' }}>
                    路線節點筆刷（點擊場上據點／空地）
                  </span>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 5 }}>
                  {WAYPOINT_ACTION_OPTIONS.map((opt) => {
                    const active = snapshot.activeWaypointAction === opt.id;
                    return (
                      <button
                        key={opt.id}
                        title={opt.hint}
                        onClick={() => {
                          engineRef.current?.setActiveWaypointAction(opt.id);
                          if (engineRef.current) setSnapshot(engineRef.current.getSnapshot());
                        }}
                        style={{
                          padding: '5px 8px',
                          borderRadius: 8,
                          fontSize: 11,
                          fontWeight: 800,
                          background: active ? opt.color : 'rgba(30, 41, 59, 0.9)',
                          color: active ? '#0f172a' : '#cbd5e1',
                          border: `1px solid ${active ? opt.color : 'rgba(148, 163, 184, 0.25)'}`,
                        }}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="planning-squads-grid">
                {snapshot.squadHud.map((sq) => {
                  const isSelected = snapshot.selectedSquadId === sq.squadId;
                  return (
                    <div
                      key={sq.squadId}
                      className={`squad-plan-card ${isSelected ? 'selected' : ''}`}
                      onClick={() => {
                        engineRef.current?.selectSquad(sq.squadId);
                        if (engineRef.current) setSnapshot(engineRef.current.getSnapshot());
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 5 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                          <span
                            style={{
                              width: 9,
                              height: 9,
                              borderRadius: 999,
                              background: sq.color,
                              display: 'inline-block',
                            }}
                          />
                          <span style={{ fontWeight: 800, fontSize: 12 }}>{sq.name}</span>
                        </div>
                        <span style={{ fontSize: 11, color: sq.color, fontWeight: 700 }}>
                          {sq.soldierName} ({sq.totalCount})
                        </span>
                      </div>

                      {/* Target point & Waypoint undo/clear */}
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 4, marginBottom: 5 }}>
                        <div style={{ display: 'flex', gap: 3, flexWrap: 'wrap', flex: 1 }}>
                          {snapshot.controlPoints.map((cp) => (
                            <button
                              key={cp.id}
                              onClick={(e) => {
                                e.stopPropagation();
                                engineRef.current?.selectSquad(sq.squadId);
                                engineRef.current?.assignSquadTargetPoint(sq.squadId, cp.id);
                                if (engineRef.current) setSnapshot(engineRef.current.getSnapshot());
                              }}
                              style={{
                                fontSize: 10,
                                padding: '2px 5px',
                                borderRadius: 5,
                                whiteSpace: 'nowrap',
                                background:
                                  sq.targetPointId === cp.id
                                    ? 'rgba(251, 191, 36, 0.25)'
                                    : 'rgba(30, 41, 59, 0.9)',
                                border: `1px solid ${
                                  sq.targetPointId === cp.id ? '#fbbf24' : 'rgba(148,163,184,0.2)'
                                }`,
                                color: sq.targetPointId === cp.id ? '#fde68a' : '#94a3b8',
                              }}
                            >
                              {cp.name}
                            </button>
                          ))}
                        </div>

                        {sq.waypointCount > 0 && (
                          <div style={{ display: 'flex', gap: 3, flex: 'none' }}>
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                engineRef.current?.removeLastWaypoint(sq.squadId);
                                if (engineRef.current) setSnapshot(engineRef.current.getSnapshot());
                              }}
                              style={{
                                fontSize: 10,
                                padding: '2px 5px',
                                borderRadius: 5,
                                whiteSpace: 'nowrap',
                                background: 'rgba(56, 189, 248, 0.16)',
                                color: '#7dd3fc',
                              }}
                              title="退回最後一個路徑節點"
                            >
                              ↩ 退
                            </button>
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                engineRef.current?.clearSquadWaypoints(sq.squadId);
                                if (engineRef.current) setSnapshot(engineRef.current.getSnapshot());
                              }}
                              style={{
                                fontSize: 10,
                                padding: '2px 5px',
                                borderRadius: 5,
                                whiteSpace: 'nowrap',
                                background: 'rgba(244, 63, 94, 0.16)',
                                color: '#fda4af',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 2,
                              }}
                            >
                              <RotateCcw size={9} /> 重設
                            </button>
                          </div>
                        )}
                      </div>

                      {/* Scheduled multi-stage route chain */}
                      {sq.waypoints.length > 0 && (
                        <div
                          style={{
                            display: 'flex',
                            flexWrap: 'wrap',
                            alignItems: 'center',
                            gap: 3,
                            marginBottom: 5,
                            fontSize: 10,
                            color: '#cbd5e1',
                          }}
                        >
                          {sq.waypoints.map((wp, idx) => {
                            const meta = WAYPOINT_ACTION_OPTIONS.find((o) => o.id === wp.action);
                            return (
                              <span
                                key={idx}
                                style={{
                                  padding: '1px 5px',
                                  borderRadius: 4,
                                  background: 'rgba(15, 23, 42, 0.9)',
                                  border: `1px solid ${meta?.color ?? '#94a3b8'}`,
                                  color: meta?.color ?? '#e2e8f0',
                                  fontWeight: 700,
                                }}
                              >
                                {idx + 1}.{meta?.short ?? wp.action}
                                {wp.label ? `[${wp.label}]` : ''}
                              </span>
                            );
                          })}
                          <span style={{ color: '#94a3b8' }}>→ {sq.targetPointName}</span>
                        </div>
                      )}

                      {/* Stance buttons */}
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 4 }}>
                        {STANCE_OPTIONS.map((opt) => (
                          <button
                            key={opt.id}
                            title={opt.hint}
                            onClick={(e) => {
                              e.stopPropagation();
                              engineRef.current?.selectSquad(sq.squadId);
                              engineRef.current?.setSquadStance(sq.squadId, opt.id);
                              if (engineRef.current) setSnapshot(engineRef.current.getSnapshot());
                            }}
                            style={{
                              padding: '3px 4px',
                              borderRadius: 5,
                              fontSize: 11,
                              fontWeight: 700,
                              background: sq.stance === opt.id ? sq.color : 'rgba(15, 23, 42, 0.9)',
                              color: sq.stance === opt.id ? '#0f172a' : '#cbd5e1',
                              border: '1px solid rgba(148, 163, 184, 0.2)',
                            }}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {phase !== 'planning' && snapshot && (
            <div className="spectate-hud-grid">
              {/* Live Tactical Horn Orders */}
              {phase === 'fighting' && (
                <div className="battle-orders-bar">
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      fontSize: 11,
                      fontWeight: 800,
                      marginBottom: 5,
                    }}
                  >
                    <span style={{ color: '#fde68a' }}>戰場臨場號令</span>
                    <span style={{ color: snapshot.activeOrder ? '#34d399' : '#94a3b8', fontSize: 10 }}>
                      {snapshot.activeOrder
                        ? `${snapshot.activeOrder.label} (${snapshot.activeOrder.remainingSec}s)`
                        : snapshot.orderCooldownSec > 0
                        ? `號令冷卻 ${snapshot.orderCooldownSec}s`
                        : '就緒可吹響'}
                    </span>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 5 }}>
                    <button
                      className={`battle-order-btn ${snapshot.activeOrder?.id === 'charge' ? 'active' : ''}`}
                      disabled={snapshot.orderCooldownSec > 0}
                      onClick={() => handleIssueOrder('charge')}
                      title="5.5 秒內全軍移速 +25%、鐵騎蓄力加速（熱鍵 Q）"
                    >
                      <span className="keycap-badge">Q</span>🎺 突擊
                    </button>
                    <button
                      className={`battle-order-btn ${snapshot.activeOrder?.id === 'hold_line' ? 'active' : ''}`}
                      disabled={snapshot.orderCooldownSec > 0}
                      onClick={() => handleIssueOrder('hold_line')}
                      title="5.5 秒內全軍防禦 +35%、盾兵格擋 +18%（熱鍵 E）"
                    >
                      <span className="keycap-badge">E</span>🛡️ 固守
                    </button>
                    <button
                      className={`battle-order-btn ${snapshot.activeOrder?.id === 'volley_focus' ? 'active' : ''}`}
                      disabled={snapshot.orderCooldownSec > 0}
                      onClick={() => handleIssueOrder('volley_focus')}
                      title="5.5 秒內遠程攻速大幅提升、全軍暴擊 +20%（熱鍵 R）"
                    >
                      <span className="keycap-badge">R</span>🔥 齊射
                    </button>
                  </div>
                </div>
              )}

              {snapshot.squadHud.map((sq) => {
                const isSelected = snapshot.selectedSquadId === sq.squadId;
                return (
                  <div
                    key={sq.squadId}
                    className={`squad-live-card ${isSelected ? 'selected' : ''}`}
                    onClick={() => {
                      engineRef.current?.selectSquad(sq.squadId);
                      if (engineRef.current) setSnapshot(engineRef.current.getSnapshot());
                    }}
                    title="點擊選取小隊後，右鍵場地或點擊據點即時調度進軍"
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4, gap: 4 }}>
                      <span style={{ fontWeight: 800, fontSize: 12, color: sq.color }}>
                        <Shield size={11} style={{ display: 'inline', marginRight: 3 }} />
                        {sq.soldierName}（第{sq.squadId + 1}隊）
                      </span>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                        {sq.encircledCount > 0 && (
                          <span
                            style={{
                              fontSize: 10,
                              fontWeight: 800,
                              padding: '1px 5px',
                              borderRadius: 999,
                              background: 'rgba(249, 115, 22, 0.22)',
                              border: '1px solid #f97316',
                              color: '#fdba74',
                            }}
                          >
                            ⚠️ 包圍({sq.encircledCount})
                          </span>
                        )}
                        <span style={{ fontSize: 11, fontWeight: 700, color: '#e2e8f0' }}>
                          {sq.aliveCount}/{sq.totalCount}
                        </span>
                      </div>
                    </div>
                    <div className="progress-track" style={{ height: 5, marginBottom: 3 }}>
                      <div
                        className="progress-fill"
                        style={{ width: `${Math.round(sq.hpRatio * 100)}%`, background: sq.color }}
                      />
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 10, color: '#94a3b8' }}>
                      <span>動態：{sq.statusLabel}</span>
                      {isSelected && <span style={{ color: '#fde047', fontWeight: 700 }}>右鍵場地調度</span>}
                    </div>
                    {isSelected && phase === 'fighting' && (
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 4, marginTop: 5 }}>
                        {STANCE_OPTIONS.map((opt) => (
                          <button
                            key={opt.id}
                            title={opt.hint}
                            onClick={(e) => {
                              e.stopPropagation();
                              engineRef.current?.setSquadStance(sq.squadId, opt.id);
                              if (engineRef.current) setSnapshot(engineRef.current.getSnapshot());
                            }}
                            style={{
                              padding: '2px 3px',
                              borderRadius: 5,
                              fontSize: 10,
                              fontWeight: 700,
                              background: sq.stance === opt.id ? sq.color : 'rgba(15, 23, 42, 0.9)',
                              color: sq.stance === opt.id ? '#0f172a' : '#cbd5e1',
                              border: '1px solid rgba(148, 163, 184, 0.25)',
                            }}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}

              <div className="battle-skill-bar">
                {snapshot.heroHud.map((h, idx) => {
                  const isFocused = snapshot.focusedHeroId === h.heroId;
                  return (
                  <div
                    key={h.heroId}
                    className={`skill-card-btn ${h.skillReady ? 'ready' : ''} ${isFocused ? 'focused' : ''}`}
                    style={{
                      opacity: h.alive ? 1 : 0.55,
                      padding: '6px 8px',
                      cursor: h.alive ? 'pointer' : 'default',
                    }}
                    title={
                      h.skillReady
                        ? `點擊或按 ${idx + 1} 施放【${h.skillName}】`
                        : `點擊或按 ${idx + 1} 鎖定視角追蹤【${h.name}】`
                    }
                    onClick={() => {
                      const eng = engineRef.current;
                      if (!eng || !h.alive) return;
                      if (h.skillReady && eng.manualCastHeroSkill(h.heroId)) {
                        setSnapshot(eng.getSnapshot());
                      } else {
                        eng.focusHero(isFocused ? null : h.heroId);
                        setSnapshot(eng.getSnapshot());
                      }
                    }}
                  >
                    <LiveAvatar
                      heroId={h.heroId}
                      src={h.portrait}
                      alt={h.name}
                      accentColor={HERO_TEMPLATES[h.heroId]?.accentColor ?? '#fbbf24'}
                      size={40}
                      readyGlow={h.skillReady}
                      className="skill-avatar"
                    />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 3, gap: 4 }}>
                        <span style={{ fontWeight: 800, fontSize: 12 }}>
                          {idx < 5 && <span className="keycap-badge">{idx + 1}</span>}
                          {h.name}
                          {isFocused ? ' 🎯' : ''}
                        </span>
                        <span
                          style={{
                            fontSize: 10,
                            fontWeight: h.skillReady ? 800 : 600,
                            color: !h.alive ? '#94a3b8' : h.skillReady ? '#fde047' : '#fbbf24',
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                          }}
                        >
                          {!h.alive ? '已陣亡' : h.skillReady ? `⚡ ${h.skillName}` : h.skillName}
                        </span>
                      </div>
                      <div className="progress-track" style={{ height: 5, marginBottom: 3 }}>
                        <div
                          className="progress-fill"
                          style={{
                            width: `${Math.max(0, (h.hp / h.maxHp) * 100)}%`,
                            background: '#22c55e',
                          }}
                        />
                      </div>
                      <div className="progress-track" style={{ height: 4 }}>
                        <div
                          className="progress-fill"
                          style={{
                            width: `${Math.min(100, h.skillProgress * 100)}%`,
                            background: '#fbbf24',
                          }}
                        />
                      </div>
                    </div>
                  </div>
                  );
                })}
              </div>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
};
