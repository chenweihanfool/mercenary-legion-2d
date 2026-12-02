import React, { useEffect, useRef, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { HERO_LORE } from '../data/heroLore';
import { HERO_L2D_MAPS } from '../data/portraitConfig';
import { computeCoverViewport, depthPortraitEngine } from '../engine/DepthPortraitEngine';

interface LivePortraitProps {
  heroId: string;
  src: string;
  alt: string;
  accentColor: string;
  compact?: boolean;
}

interface AmbientParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  rot: number;
  vRot: number;
  color: string;
  life: number;
  maxLife: number;
  layer: 'bg' | 'fg';
}

export const LivePortrait: React.FC<LivePortraitProps> = ({
  heroId,
  src,
  alt,
  accentColor,
}) => {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const depthCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const particleCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const burstQueueRef = useRef<number>(0);
  const pointerTargetRef = useRef({ x: 0, y: 0 });
  const pointerSmoothRef = useRef({ x: 0, y: 0 });
  const bounceRef = useRef(0);
  const visibleRef = useRef(true);
  const hoveredRef = useRef(false);
  const stageSizeRef = useRef({ w: 300, h: 400 });

  const l2dAuxUrl = HERO_L2D_MAPS[heroId];

  const [shaderReady, setShaderReady] = useState(false);
  const [tilt, setTilt] = useState({ rx: 0, ry: 0, tx: 0, ty: 0 });
  const [bouncing, setBouncing] = useState(false);
  const [lineIndex, setLineIndex] = useState(0);
  const [bubbleText, setBubbleText] = useState<string | null>(null);
  const bubbleTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setShaderReady(false);
    if (l2dAuxUrl) {
      depthPortraitEngine.preload(src, l2dAuxUrl);
    }
  }, [heroId, src, l2dAuxUrl]);

  // Track stage dimensions & viewport visibility so offscreen cards don't waste GPU/CPU
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;

    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 10 && rect.height > 10) {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const w = Math.round(rect.width * dpr);
        const h = Math.round(rect.height * dpr);
        stageSizeRef.current = { w, h };
        if (depthCanvasRef.current) {
          depthCanvasRef.current.width = w;
          depthCanvasRef.current.height = h;
        }
      }
    };
    updateSize();

    const ro = new ResizeObserver(updateSize);
    ro.observe(el);

    const io = new IntersectionObserver(
      (entries) => {
        visibleRef.current = entries[0]?.isIntersecting ?? true;
      },
      { threshold: 0.05 }
    );
    io.observe(el);

    return () => {
      ro.disconnect();
      io.disconnect();
    };
  }, []);

  // Main animation loop: WebGL Depth-Map render + layered ambient particles
  useEffect(() => {
    const pCanvas = particleCanvasRef.current;
    if (!pCanvas) return;
    const pCtx = pCanvas.getContext('2d');
    if (!pCtx) return;

    let animId = 0;
    const particles: AmbientParticle[] = [];

    const spawnAmbient = (burst = false) => {
      const w = pCanvas.width;
      const h = pCanvas.height;
      const isMage = heroId === 'mage';
      const isArcher = heroId === 'archer';
      const isKnight = heroId === 'knight';
      const isPriest = heroId === 'priest';
      const isAssassin = heroId === 'assassin';
      const isFrost = heroId === 'frost';
      const isSamurai = heroId === 'samurai';
      const isDancer = heroId === 'dancer';
      const isGunner = heroId === 'gunner';

      const colorPool = isMage
        ? ['#fb923c', '#fde047', '#f43f5e']
        : isArcher
        ? ['#4ade80', '#34d399', '#a7f3d0']
        : isKnight
        ? ['#7dd3fc', '#e0f2fe', '#fde047']
        : isPriest
        ? ['#fde047', '#fef9c3', '#fbbf24']
        : isAssassin
        ? ['#c084fc', '#e879f9', '#7e22ce']
        : isFrost
        ? ['#67e8f9', '#e0f2fe', '#38bdf8']
        : isSamurai
        ? ['#fda4af', '#f43f5e', '#fecdd3']
        : isDancer
        ? ['#fbbf24', '#f97316', '#fde047']
        : isGunner
        ? ['#38bdf8', '#fbbf24', '#bae6fd']
        : ['#fda4af', '#fef08a', '#fb7185'];

      const color = burst
        ? '#fef08a'
        : colorPool[Math.floor(Math.random() * colorPool.length)];
      const isBgBokeh = !burst && Math.random() < 0.36;

      particles.push({
        x: burst ? w * 0.5 + (Math.random() - 0.5) * 80 : Math.random() * w,
        y: burst
          ? h * 0.45 + (Math.random() - 0.5) * 70
          : isMage || isPriest || isAssassin || isDancer || isGunner
          ? h + 6
          : isArcher
          ? Math.random() * h
          : -6,
        vx: burst
          ? (Math.random() - 0.5) * 95
          : isArcher
          ? 24 + Math.random() * 26
          : isSamurai
          ? -14 + Math.random() * 28
          : (Math.random() - 0.5) * 20,
        vy: burst
          ? -30 - Math.random() * 65
          : isMage || isPriest || isAssassin || isDancer || isGunner
          ? -22 - Math.random() * 30
          : 18 + Math.random() * 24,
        size: burst ? 3.8 : isBgBokeh ? 6.5 + Math.random() * 6.0 : 2.2 + Math.random() * 2.4,
        alpha: burst ? 0.95 : isBgBokeh ? 0.22 : 0.76,
        rot: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 3.5,
        color,
        life: burst ? 0.9 : 3.2 + Math.random() * 2.4,
        maxLife: burst ? 0.9 : 5.6,
        layer: isBgBokeh ? 'bg' : 'fg',
      });
    };

    let lastTime = performance.now();
    let spawnAcc = 0;
    let firstFrameNotified = false;

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      const timeSec = now / 1000;

      // Smooth pointer & click bounce decay
      const lerpRate = Math.min(1, dt * 8.5);
      pointerSmoothRef.current.x +=
        (pointerTargetRef.current.x - pointerSmoothRef.current.x) * lerpRate;
      pointerSmoothRef.current.y +=
        (pointerTargetRef.current.y - pointerSmoothRef.current.y) * lerpRate;
      bounceRef.current = Math.max(0, bounceRef.current - dt * 2.6);

      // Render WebGL Depth-Map Portrait when visible & configured
      if (l2dAuxUrl && visibleRef.current && depthCanvasRef.current) {
        const { w, h } = stageSizeRef.current;
        if (depthCanvasRef.current.width !== w || depthCanvasRef.current.height !== h) {
          depthCanvasRef.current.width = w;
          depthCanvasRef.current.height = h;
        }
        // Subtle autonomous idle figure-8 camera sway blended with mouse parallax
        const idleX = Math.sin(timeSec * 0.85) * 0.28;
        const idleY = Math.cos(timeSec * 0.62) * 0.20;
        const px = hoveredRef.current
          ? pointerSmoothRef.current.x + idleX * 0.25
          : pointerSmoothRef.current.x * 0.5 + idleX;
        const py = hoveredRef.current
          ? pointerSmoothRef.current.y + idleY * 0.25
          : pointerSmoothRef.current.y * 0.5 + idleY;

        const ok = depthPortraitEngine.renderToCanvas(depthCanvasRef.current, {
          colorUrl: src,
          auxUrl: l2dAuxUrl,
          timeSec,
          parallaxX: px,
          parallaxY: py,
          accentColor,
          viewport: computeCoverViewport(w, h),
          dofStrength: 1.12,
          parallaxScale: 0.036,
          bounce: bounceRef.current,
          glowBoost: hoveredRef.current ? 0.42 : 0.08,
        });
        if (ok && !firstFrameNotified) {
          firstFrameNotified = true;
          setShaderReady(true);
        }
      }

      if (visibleRef.current) {
        if (burstQueueRef.current > 0) {
          const count = burstQueueRef.current;
          burstQueueRef.current = 0;
          for (let i = 0; i < count; i++) spawnAmbient(true);
        }

        spawnAcc += dt;
        if (spawnAcc >= 0.16 && particles.length < 30) {
          spawnAcc = 0;
          spawnAmbient(false);
        }

        pCtx.clearRect(0, 0, pCanvas.width, pCanvas.height);

        const parShiftX = pointerSmoothRef.current.x;
        const parShiftY = pointerSmoothRef.current.y;

        for (let i = particles.length - 1; i >= 0; i--) {
          const p = particles[i];
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          p.rot += p.vRot * dt;
          p.life -= dt;
          if (p.life <= 0) {
            particles.splice(i, 1);
            continue;
          }

          const fade = Math.min(1, p.life * 2) * p.alpha;
          const depthOffset = p.layer === 'fg' ? -8 : 3;
          pCtx.save();
          pCtx.globalAlpha = fade;
          pCtx.translate(p.x + parShiftX * depthOffset, p.y + parShiftY * depthOffset);
          pCtx.rotate(p.rot);
          pCtx.fillStyle = p.color;

          if (p.layer === 'bg') {
            // Soft bokeh light orb
            const g = pCtx.createRadialGradient(0, 0, 0, 0, 0, p.size);
            g.addColorStop(0, p.color);
            g.addColorStop(1, 'rgba(255,255,255,0)');
            pCtx.fillStyle = g;
            pCtx.beginPath();
            pCtx.arc(0, 0, p.size, 0, Math.PI * 2);
            pCtx.fill();
          } else if (heroId === 'valkyrie' || heroId === 'archer' || heroId === 'samurai') {
            pCtx.beginPath();
            pCtx.ellipse(0, 0, p.size * 1.45, p.size * 0.72, 0, 0, Math.PI * 2);
            pCtx.fill();
          } else if (heroId === 'knight' || heroId === 'gunner') {
            pCtx.beginPath();
            pCtx.moveTo(0, -p.size * 1.5);
            pCtx.lineTo(p.size * 0.9, 0);
            pCtx.lineTo(0, p.size * 1.5);
            pCtx.lineTo(-p.size * 0.9, 0);
            pCtx.closePath();
            pCtx.fill();
          } else {
            pCtx.beginPath();
            pCtx.arc(0, 0, p.size, 0, Math.PI * 2);
            pCtx.fill();
          }
          pCtx.restore();
        }
      }

      animId = requestAnimationFrame(tick);
    };

    animId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(animId);
      if (bubbleTimerRef.current) window.clearTimeout(bubbleTimerRef.current);
    };
  }, [heroId, src, l2dAuxUrl, accentColor]);

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / rect.width - 0.5) * 2; // -1..1
    const ny = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
    hoveredRef.current = true;
    pointerTargetRef.current = { x: nx, y: ny };

    // Subtle container perspective tilt (reduced when WebGL depth handles parallax)
    const tiltFactor = l2dAuxUrl ? 0.35 : 1.0;
    setTilt({
      rx: -ny * 6.5 * tiltFactor,
      ry: nx * 7.5 * tiltFactor,
      tx: -nx * 6 * tiltFactor,
      ty: -ny * 5 * tiltFactor,
    });
  };

  const handleMouseLeave = () => {
    hoveredRef.current = false;
    pointerTargetRef.current = { x: 0, y: 0 };
    setTilt({ rx: 0, ry: 0, tx: 0, ty: 0 });
  };

  const handleInteract = () => {
    const lines = HERO_LORE[heroId]?.quotes ?? HERO_LORE.valkyrie.quotes;
    const text = lines[lineIndex % lines.length];
    setLineIndex((i) => i + 1);
    setBubbleText(text);
    burstQueueRef.current += 14;
    bounceRef.current = 1.0;

    setBouncing(true);
    window.setTimeout(() => setBouncing(false), 360);

    if (bubbleTimerRef.current) window.clearTimeout(bubbleTimerRef.current);
    bubbleTimerRef.current = window.setTimeout(() => {
      setBubbleText(null);
    }, 2600);
  };

  const isDepthActive = Boolean(l2dAuxUrl && shaderReady);

  return (
    <div
      ref={stageRef}
      className="live-portrait-stage"
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      onClick={handleInteract}
      title="點擊與英雄互動"
    >
      <div
        className={`live-portrait-parallax ${bouncing ? 'bouncing' : ''}`}
        style={{
          transform: `perspective(820px) rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg) translate3d(${tilt.tx}px, ${tilt.ty}px, 0)`,
        }}
      >
        <img
          src={src}
          alt={alt}
          className={`live-portrait-img ${isDepthActive ? 'is-hidden-by-gl' : ''}`}
          draggable={false}
        />
        {l2dAuxUrl && (
          <canvas
            ref={depthCanvasRef}
            className="live-portrait-depth-canvas"
            style={{ opacity: shaderReady ? 1 : 0 }}
          />
        )}
        <div
          className="live-portrait-sheen"
          style={{
            background: `linear-gradient(115deg, transparent 25%, ${accentColor}28 48%, rgba(255,255,255,0.22) 52%, transparent 72%)`,
          }}
        />
      </div>

      <canvas
        ref={particleCanvasRef}
        width={300}
        height={400}
        className="live-portrait-canvas"
      />

      <span
        className={`live-badge ${isDepthActive ? 'l2d' : ''}`}
        style={{ borderColor: accentColor }}
      >
        <Sparkles size={10} color={accentColor} />
        {isDepthActive ? 'LIVE2D DEPTH' : 'LIVE 2.5D'}
      </span>

      {bubbleText && (
        <div className="live-speech-bubble" style={{ borderColor: accentColor }}>
          {bubbleText}
        </div>
      )}
    </div>
  );
};
