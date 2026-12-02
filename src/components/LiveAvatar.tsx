import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AVATAR_VIEWPORT, HERO_L2D_MAPS, getAvatarCropRect } from '../data/portraitConfig';
import { depthPortraitEngine } from '../engine/DepthPortraitEngine';

interface LiveAvatarProps {
  heroId: string;
  src: string;
  alt: string;
  accentColor?: string;
  size?: number;
  readyGlow?: boolean;
  className?: string;
  style?: React.CSSProperties;
}

const IMG_ASPECT = 848 / 1264;

export const LiveAvatar: React.FC<LiveAvatarProps> = ({
  heroId,
  src,
  alt,
  accentColor = '#fbbf24',
  size = 44,
  readyGlow = false,
  className = '',
  style,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [shaderReady, setShaderReady] = useState(false);
  const [hovered, setHovered] = useState(false);
  const hoveredRef = useRef(false);
  const readyGlowRef = useRef(readyGlow);
  readyGlowRef.current = readyGlow;

  const l2dAuxUrl = HERO_L2D_MAPS[heroId];

  const fallbackImgStyle = useMemo<React.CSSProperties>(() => {
    const rect = getAvatarCropRect(heroId, 848, 1264, 1);
    return {
      position: 'absolute',
      maxWidth: 'none',
      width: `${(848 / rect.sw) * 100}%`,
      height: `${(1264 / rect.sh) * 100}%`,
      left: `${-(rect.sx / rect.sw) * 100}%`,
      top: `${-(rect.sy / rect.sh) * 100}%`,
      pointerEvents: 'none',
    };
  }, [heroId]);

  const shaderViewport = useMemo(() => {
    const vp = AVATAR_VIEWPORT[heroId] ?? { cx: 0.5, cy: 0.25, zoom: 2.15 };
    const halfW = Math.min(0.5, 0.5 / vp.zoom);
    const halfH = Math.min(0.5, halfW * IMG_ASPECT);
    const cx = Math.max(halfW, Math.min(1 - halfW, vp.cx));
    const cy = Math.max(halfH, Math.min(1 - halfH, vp.cy));
    return { cx, cy, halfW, halfH };
  }, [heroId]);

  useEffect(() => {
    setShaderReady(false);
    if (!l2dAuxUrl) return;
    depthPortraitEngine.preload(src, l2dAuxUrl);

    let animId = 0;
    let firstFrame = false;
    let lastDraw = 0;

    const tick = (now: number) => {
      // Throttle slightly to ~30fps when idle to stay super light during 3D battles, 60fps on hover/ready
      const minInterval = hoveredRef.current || readyGlowRef.current ? 16 : 33;
      if (now - lastDraw >= minInterval && canvasRef.current) {
        lastDraw = now;
        const t = now / 1000;
        const px = Math.sin(t * 1.15) * (hoveredRef.current ? 0.55 : 0.32);
        const py = Math.cos(t * 0.85) * (hoveredRef.current ? 0.40 : 0.22);
        const ok = depthPortraitEngine.renderToCanvas(canvasRef.current, {
          colorUrl: src,
          auxUrl: l2dAuxUrl,
          timeSec: t,
          parallaxX: px,
          parallaxY: py,
          accentColor,
          viewport: shaderViewport,
          dofStrength: 0.55,
          parallaxScale: 0.018,
          bounce: readyGlowRef.current ? 0.22 * (0.5 + 0.5 * Math.sin(t * 4.5)) : 0,
          glowBoost: readyGlowRef.current ? 0.75 : hoveredRef.current ? 0.35 : 0.1,
        });
        if (ok && !firstFrame) {
          firstFrame = true;
          setShaderReady(true);
        }
      }
      animId = requestAnimationFrame(tick);
    };

    animId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(animId);
  }, [heroId, src, l2dAuxUrl, accentColor, shaderViewport]);

  const dpr = typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1;
  const renderPx = Math.max(64, Math.round(size * dpr));

  return (
    <div
      className={`live-avatar-wrap ${readyGlow ? 'is-ready' : ''} ${hovered ? 'is-hovered' : ''} ${className}`}
      style={{
        width: size,
        height: size,
        borderColor: readyGlow ? '#fde047' : accentColor,
        ...style,
      }}
      onMouseEnter={() => {
        hoveredRef.current = true;
        setHovered(true);
      }}
      onMouseLeave={() => {
        hoveredRef.current = false;
        setHovered(false);
      }}
    >
      <img
        src={src}
        alt={alt}
        draggable={false}
        style={{
          ...fallbackImgStyle,
          opacity: l2dAuxUrl && shaderReady ? 0 : 1,
        }}
      />
      {l2dAuxUrl && (
        <canvas
          ref={canvasRef}
          width={renderPx}
          height={renderPx}
          className="live-avatar-canvas"
          style={{ opacity: shaderReady ? 1 : 0 }}
        />
      )}
    </div>
  );
};
