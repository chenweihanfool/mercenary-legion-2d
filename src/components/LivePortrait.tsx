import React, { useEffect, useRef, useState } from 'react';
import { Sparkles } from 'lucide-react';

interface LivePortraitProps {
  heroId: string;
  src: string;
  alt: string;
  accentColor: string;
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
}

const HERO_DIALOGUES: Record<string, string[]> = {
  valkyrie: [
    '「領主大人，前線防線交給我的槍盾就夠了！」',
    '「有我在，沒有任何一支箭能傷到後排姐妹！」',
    '「只要你一聲令下，聖光必將貫穿敵陣！」',
  ],
  mage: [
    '「呵呵，想看敵人的陣地化作流星火海嗎？」',
    '「別離火焰太近哦……除了領主大人你♪」',
    '「魔力已經沸騰了，隨時準備轟炸全場！」',
  ],
  archer: [
    '「風向完美，三百步外也能貫穿敵將咽喉。」',
    '「聽見弓弦齊鳴的聲音了嗎？那就是勝利的訊號。」',
    '「領主大人的視線，比敵人的箭還要讓人心跳加速呢。」',
  ],
  knight: [
    '「銀翼騎士團整裝待發！讓我們從側翼撕碎敵陣！」',
    '「白馬所指之處，便是戰線崩潰之時！跟上我，領主大人！」',
    '「想和我的長槍比速度？他們連塵土都追不上！」',
  ],
  priest: [
    '「願聖光庇佑你，領主大人。受傷了就請回到我身邊吧。」',
    '「只要這根聖杖還在閃耀，我絕不會讓任何一位夥伴倒下。」',
    '「偶爾也請放下軍務，讓我替您泡一杯蜂蜜花茶吧♪」',
  ],
  assassin: [
    '「敵方主將的頭顱，三秒內就能替領主大人取來。」',
    '「別回頭哦……我一直都在你的影子里守著呢。」',
    '「暗夜是我的主場，至於白天嘛，就歸領主大人管囉。」',
  ],
  frost: [
    '「……真是屈辱，居然敗在你的軍團手下。既然立下誓約，我的劍便為你而揮。」',
    '「極北的風雪不會融化，但如果是領主大人的命令……我可以稍微收斂寒氣。」',
    '「膽敢阻擋在前的敵人，就由我親手將他們封進永恆冰晶吧。」',
  ],
  samurai: [
    '「刀鋒所指，櫻落無聲。領主大人，請在後方靜觀勝負吧。」',
    '「千軍萬馬之中，吾亦能一刀兩斷！」',
    '「只有在賞櫻與擦拭刀刃時，我才會稍微放下戒心……但你的話，隨時都可以靠近。」',
  ],
  dancer: [
    '「聽見金鈴與戰鼓的節奏了嗎？這一支紅蓮戰舞，專為領主大人而獻♪」',
    '「別被我的絲綢飄帶迷惑了喔——下一秒飛輪就會落在敵陣正中央。」',
    '「大漠的星光雖美，卻不及領主大人眼中的光芒耀眼呢。」',
  ],
  gunner: [
    '「風速、仰角、魔晶壓力全部校準完畢！皇家重砲隊，隨時可以轟平敵營。」',
    '「再堅固的鐵盾，在三百磅重的魔導穿甲彈面前也跟紙糊的一樣。」',
    '「作戰結束後，能請領主大人陪我喝一杯加了雙倍方糖的伯爵紅茶嗎？」',
  ],
};

export const LivePortrait: React.FC<LivePortraitProps> = ({
  heroId,
  src,
  alt,
  accentColor,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const burstQueueRef = useRef<number>(0);

  const [tilt, setTilt] = useState({ rx: 0, ry: 0, tx: 0, ty: 0 });
  const [bouncing, setBouncing] = useState(false);
  const [lineIndex, setLineIndex] = useState(0);
  const [bubbleText, setBubbleText] = useState<string | null>(null);
  const bubbleTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId = 0;
    const particles: AmbientParticle[] = [];

    const spawnAmbient = (burst = false) => {
      const w = canvas.width;
      const h = canvas.height;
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
          : (Math.random() - 0.5) * 22,
        vy: burst
          ? -30 - Math.random() * 65
          : isMage || isPriest || isAssassin || isDancer || isGunner
          ? -24 - Math.random() * 34
          : 20 + Math.random() * 28,
        size: burst ? 3.8 : 2.4 + Math.random() * 2.6,
        alpha: burst ? 0.95 : 0.72,
        rot: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 3.5,
        color,
        life: burst ? 0.9 : 3.2 + Math.random() * 2.4,
        maxLife: burst ? 0.9 : 5.6,
      });
    };

    let lastTime = performance.now();
    let spawnAcc = 0;

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      if (burstQueueRef.current > 0) {
        const count = burstQueueRef.current;
        burstQueueRef.current = 0;
        for (let i = 0; i < count; i++) spawnAmbient(true);
      }

      spawnAcc += dt;
      if (spawnAcc >= 0.16 && particles.length < 28) {
        spawnAcc = 0;
        spawnAmbient(false);
      }

      ctx.clearRect(0, 0, canvas.width, canvas.height);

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
        ctx.save();
        ctx.globalAlpha = fade;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;

        if (heroId === 'valkyrie' || heroId === 'archer' || heroId === 'samurai') {
          // Petal / wind leaf shape
          ctx.beginPath();
          ctx.ellipse(0, 0, p.size * 1.45, p.size * 0.72, 0, 0, Math.PI * 2);
          ctx.fill();
        } else if (heroId === 'knight' || heroId === 'gunner') {
          // Diamond starlight / brass glint mote
          ctx.beginPath();
          ctx.moveTo(0, -p.size * 1.5);
          ctx.lineTo(p.size * 0.9, 0);
          ctx.lineTo(0, p.size * 1.5);
          ctx.lineTo(-p.size * 0.9, 0);
          ctx.closePath();
          ctx.fill();
        } else {
          ctx.beginPath();
          ctx.arc(0, 0, p.size, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      animId = requestAnimationFrame(tick);
    };

    animId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(animId);
      if (bubbleTimerRef.current) window.clearTimeout(bubbleTimerRef.current);
    };
  }, [heroId]);

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / rect.width - 0.5) * 2; // -1..1
    const ny = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
    setTilt({
      rx: -ny * 6.5,
      ry: nx * 7.5,
      tx: -nx * 6,
      ty: -ny * 5,
    });
  };

  const handleMouseLeave = () => {
    setTilt({ rx: 0, ry: 0, tx: 0, ty: 0 });
  };

  const handleInteract = () => {
    const lines = HERO_DIALOGUES[heroId] || HERO_DIALOGUES.valkyrie;
    const text = lines[lineIndex % lines.length];
    setLineIndex((i) => i + 1);
    setBubbleText(text);
    burstQueueRef.current += 12;

    setBouncing(true);
    window.setTimeout(() => setBouncing(false), 360);

    if (bubbleTimerRef.current) window.clearTimeout(bubbleTimerRef.current);
    bubbleTimerRef.current = window.setTimeout(() => {
      setBubbleText(null);
    }, 2600);
  };

  return (
    <div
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
          className="live-portrait-img"
          draggable={false}
        />
        <div
          className="live-portrait-sheen"
          style={{
            background: `linear-gradient(115deg, transparent 25%, ${accentColor}28 48%, rgba(255,255,255,0.22) 52%, transparent 72%)`,
          }}
        />
      </div>

      <canvas
        ref={canvasRef}
        width={300}
        height={400}
        className="live-portrait-canvas"
      />

      <span className="live-badge" style={{ borderColor: accentColor }}>
        <Sparkles size={10} color={accentColor} />
        LIVE 2.5D
      </span>

      {bubbleText && (
        <div className="live-speech-bubble" style={{ borderColor: accentColor }}>
          {bubbleText}
        </div>
      )}
    </div>
  );
};
