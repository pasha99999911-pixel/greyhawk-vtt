import { useEffect, useRef } from 'react';
import { useUiStore } from '../stores/uiStore';

const CHARS = [
  '0', '1', '2', '3', '4', '5', '6', '7', '8', '9',
  '0x7F', '0xEF', '0xFF', '4A', 'B2', 'C0', '9D', '11', 'A7', '3E',
  '§', '‡', '±', 'Δ', 'Ω', '∑', '░', '▒', '▓', '█', '√', '∞', '×', '◈', '◆',
  'ｦ', 'ｱ', 'ｳ', 'ｴ', 'ｵ', 'ｶ', 'ｷ', 'ｹ', 'ｺ', 'ｻ', 'ｼ', 'ｽ', 'ｾ', 'ｿ', 'ﾀ', 'ﾂ', 'ﾃ'
];

const PHRASE_COLORS = ['#ff2a4b', '#ff4d6d', '#00f0ff', '#ffd700', '#ff1744', '#00e5ff', '#ff0055'];

interface FloatingPhrase {
  text: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  opacity: number;
  maxOpacity: number;
  color: string;
  state: 'in' | 'hold' | 'out';
  holdTimer: number;
}

export function BlackwallCanvas() {
  const theme = useUiStore((s) => s.theme);
  const customPhrases = useUiStore((s) => s.customPhrases);
  const activeTab = useUiStore((s) => s.activeTab);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const wordsCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const phrasesRef = useRef<string[]>(customPhrases);
  const themeRef = useRef(theme);
  const tabRef = useRef(activeTab);

  useEffect(() => {
    phrasesRef.current = customPhrases;
  }, [customPhrases]);

  useEffect(() => {
    themeRef.current = theme;
  }, [theme]);

  useEffect(() => {
    tabRef.current = activeTab;
  }, [activeTab]);

  useEffect(() => {
    if (theme !== 'cyberpunk') return;

    const canvas = canvasRef.current;
    const wordsCanvas = wordsCanvasRef.current;
    if (!canvas || !wordsCanvas) return;

    const ctx = canvas.getContext('2d');
    const wordsCtx = wordsCanvas.getContext('2d');
    if (!ctx || !wordsCtx) return;

    const isCoarsePointer = Boolean(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
    const isMobile =
      /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent) ||
      isCoarsePointer ||
      window.innerWidth <= 900;

    let width = (canvas.width = wordsCanvas.width = window.innerWidth);
    let height = (canvas.height = wordsCanvas.height = window.innerHeight);

    const fontSize = isMobile ? 28 : 15;
    let columns = Math.floor(width / fontSize);
    let drops: number[] = [];
    let speeds: number[] = [];

    const maxFloatingPhrases = isMobile ? 3 : 8;
    const floatingPhrases: FloatingPhrase[] = [];

    function createPhrase(): FloatingPhrase {
      const pool = phrasesRef.current.length > 0 ? phrasesRef.current : ['D20', 'GREYHAWK'];
      const text = pool[Math.floor(Math.random() * pool.length)] ?? 'GREYHAWK';
      return {
        text,
        x: Math.random() * Math.max(30, width - (isMobile ? 180 : 260)) + 20,
        y: Math.random() * Math.max(40, height - (isMobile ? 80 : 120)) + 40,
        vx: (Math.random() - 0.5) * 0.35,
        vy: -0.25 - Math.random() * 0.35,
        size: isMobile ? Math.floor(Math.random() * 4) + 14 : Math.floor(Math.random() * 6) + 18,
        opacity: 0,
        maxOpacity: 0.75 + Math.random() * 0.25,
        color: PHRASE_COLORS[Math.floor(Math.random() * PHRASE_COLORS.length)] ?? '#ff2a4b',
        state: 'in',
        holdTimer: Math.floor(Math.random() * 110) + 80
      };
    }

    function resetColumns() {
      if (!canvas || !wordsCanvas) return;
      width = canvas.width = wordsCanvas.width = window.innerWidth;
      height = canvas.height = wordsCanvas.height = window.innerHeight;
      columns = Math.floor(width / fontSize);
      drops = [];
      speeds = [];
      for (let i = 0; i < columns; i++) {
        drops[i] = Math.floor(Math.random() * -60);
        speeds[i] = 0.5 + Math.random() * 0.9;
      }
    }

    resetColumns();
    for (let i = 0; i < maxFloatingPhrases; i++) {
      const p = createPhrase();
      p.opacity = Math.random() * p.maxOpacity;
      p.state = Math.random() > 0.5 ? 'hold' : 'in';
      floatingPhrases.push(p);
    }

    let resizeTimer: number | null = null;
    const onResize = () => {
      if (resizeTimer) window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(resetColumns, 200);
    };
    window.addEventListener('resize', onResize);

    let isScrolling = false;
    let scrollPauseTimer: number | null = null;
    const onAnyScroll = () => {
      isScrolling = true;
      if (scrollPauseTimer) window.clearTimeout(scrollPauseTimer);
      scrollPauseTimer = window.setTimeout(() => {
        isScrolling = false;
      }, 220);
    };
    if (isMobile) {
      document.addEventListener('scroll', onAnyScroll, { passive: true, capture: true });
      window.addEventListener('touchmove', onAnyScroll, { passive: true });
    }

    const fpsInterval = isMobile ? 1000 / 10 : 1000 / 30;
    let lastTime = 0;
    let rafId = 0;
    let disposed = false;

    const draw = (currentTime: number) => {
      if (disposed) return;
      rafId = window.requestAnimationFrame(draw);

      if (document.hidden || themeRef.current !== 'cyberpunk') return;
      if (isMobile && tabRef.current === 'map') return;
      if (isMobile && (isScrolling || document.querySelector('.modal-overlay'))) return;

      const elapsed = currentTime - lastTime;
      if (elapsed < fpsInterval) return;
      lastTime = currentTime - (elapsed % fpsInterval);

      ctx.fillStyle = 'rgba(12, 17, 22, 0.12)';
      ctx.fillRect(0, 0, width, height);
      ctx.font = `${fontSize}px "JetBrains Mono", Consolas, monospace`;

      for (let i = 0; i < drops.length; i++) {
        const char = CHARS[Math.floor(Math.random() * CHARS.length)] ?? '0';
        const x = i * fontSize;
        const y = drops[i] * fontSize;
        const rand = Math.random();

        if (rand > 0.985) {
          ctx.fillStyle = '#00f0ff';
          if (!isMobile) {
            ctx.shadowColor = '#00f0ff';
            ctx.shadowBlur = 8;
          }
        } else if (rand > 0.93) {
          ctx.fillStyle = '#ffdede';
          if (!isMobile) {
            ctx.shadowColor = '#ff2a4b';
            ctx.shadowBlur = 6;
          }
        } else if (rand > 0.65) {
          ctx.fillStyle = '#ff2a4b';
          if (!isMobile) {
            ctx.shadowColor = '#991122';
            ctx.shadowBlur = 3;
          }
        } else {
          ctx.fillStyle = '#80121d';
          if (!isMobile) ctx.shadowBlur = 0;
        }

        ctx.fillText(char, x, y);
        if (!isMobile) ctx.shadowBlur = 0;

        drops[i] += speeds[i];
        if (drops[i] * fontSize > height && Math.random() > 0.975) {
          drops[i] = 0;
          speeds[i] = 0.5 + Math.random() * 0.9;
        }
      }

      wordsCtx.clearRect(0, 0, width, height);
      for (let i = 0; i < floatingPhrases.length; i++) {
        const p = floatingPhrases[i];
        p.x += p.vx;
        p.y += p.vy;

        if (p.state === 'in') {
          p.opacity += 0.02;
          if (p.opacity >= p.maxOpacity) {
            p.opacity = p.maxOpacity;
            p.state = 'hold';
          }
        } else if (p.state === 'hold') {
          p.holdTimer -= 1;
          if (p.holdTimer <= 0) {
            p.state = 'out';
          }
        } else if (p.state === 'out') {
          p.opacity -= 0.016;
          if (p.opacity <= 0) {
            floatingPhrases[i] = createPhrase();
            continue;
          }
        }

        wordsCtx.save();
        wordsCtx.font = `bold ${p.size}px "JetBrains Mono", Consolas, monospace`;
        wordsCtx.textBaseline = 'middle';
        wordsCtx.globalAlpha = Math.max(0, Math.min(1, p.opacity));
        if (!isMobile) {
          wordsCtx.shadowColor = 'rgba(0, 0, 0, 0.95)';
          wordsCtx.shadowBlur = 4;
          wordsCtx.shadowOffsetX = 1;
          wordsCtx.shadowOffsetY = 1;
        }
        wordsCtx.fillStyle = p.color;
        wordsCtx.fillText(p.text, p.x, p.y);
        wordsCtx.restore();
      }
    };

    rafId = window.requestAnimationFrame(draw);

    return () => {
      disposed = true;
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onResize);
      if (resizeTimer) window.clearTimeout(resizeTimer);
      if (isMobile) {
        document.removeEventListener('scroll', onAnyScroll, { capture: true });
        window.removeEventListener('touchmove', onAnyScroll);
        if (scrollPauseTimer) window.clearTimeout(scrollPauseTimer);
      }
    };
  }, [theme]);

  if (theme !== 'cyberpunk') {
    return null;
  }

  return (
    <div className="blackwall-backdrop" aria-hidden="true">
      <canvas id="blackwall-canvas" ref={canvasRef} />
      <div className="blackwall-blur-overlay" />
      <div className="blackwall-vignette" />
      <canvas id="blackwall-words-canvas" ref={wordsCanvasRef} />
    </div>
  );
}
