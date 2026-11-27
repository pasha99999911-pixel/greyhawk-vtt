import { useEffect, useState, type ReactNode } from 'react';
import { AlertTriangle, Eye, EyeOff, Sparkles } from 'lucide-react';

export interface TharizdunGlitchCardProps {
  visibleToPlayers: boolean;
  isDm: boolean;
  onToggleVisibility?: (next: boolean) => void;
  onOpenDeity?: () => void;
}

const GLITCH_GLYPHS = ['░', '▒', '▓', '█', 'Δ', 'Ω', '§', '‡', '#', '?', '%'];
const BASE_TITLE = 'ТАРИЗДУН — Скованный в Бездне (333)';
const BASE_TEXT =
  '3 цепи удерживают Того, Кто Грядёт. 3 ключа утеряны в глубинах Оэрта, и 3 печати трещат на грани сна и безумия.';

function glitchTextKeepingThree(src: string): string {
  let out = '';
  for (let i = 0; i < src.length; i += 1) {
    const ch = src[i];
    if (ch === '3' || ch === ' ' || ch === '.' || ch === ',' || ch === '—' || ch === '(' || ch === ')') {
      out += ch;
    } else if (Math.random() < 0.34) {
      out += GLITCH_GLYPHS[Math.floor(Math.random() * GLITCH_GLYPHS.length)] ?? '░';
    } else {
      out += ch;
    }
  }
  return out;
}

function renderWithInvariantThree(text: string): ReactNode[] {
  const parts = text.split('3');
  const nodes: ReactNode[] = [];
  parts.forEach((part, idx) => {
    if (part) nodes.push(part);
    if (idx < parts.length - 1) {
      nodes.push(
        <span key={`three-${idx}`} className="tharizdun-three">
          3
        </span>
      );
    }
  });
  return nodes;
}

export function TharizdunGlitchCard({
  visibleToPlayers,
  isDm,
  onToggleVisibility,
  onOpenDeity
}: TharizdunGlitchCardProps) {
  const [titleText, setTitleText] = useState(BASE_TITLE);
  const [bodyText, setBodyText] = useState(BASE_TEXT);
  const [isGlitching, setIsGlitching] = useState(false);

  useEffect(() => {
    if (!visibleToPlayers && !isDm) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    if (prefersReduced) return;

    let burstTimer: number | null = null;
    const intervalId = window.setInterval(() => {
      if (document.hidden) return;
      setIsGlitching(true);
      setTitleText(glitchTextKeepingThree(BASE_TITLE));
      setBodyText(glitchTextKeepingThree(BASE_TEXT));

      burstTimer = window.setTimeout(() => {
        setIsGlitching(false);
        setTitleText(BASE_TITLE);
        setBodyText(BASE_TEXT);
      }, 240);
    }, 3200);

    return () => {
      window.clearInterval(intervalId);
      if (burstTimer) window.clearTimeout(burstTimer);
    };
  }, [visibleToPlayers, isDm]);

  if (!visibleToPlayers && !isDm) {
    return null;
  }

  return (
    <section
      className="card"
      style={{
        borderColor: isGlitching ? 'var(--text-crimson)' : 'var(--border-gold)',
        background: 'linear-gradient(135deg, rgba(120, 16, 32, 0.18), var(--bg-card))',
        display: 'flex',
        flexDirection: 'column',
        gap: '10px',
        transition: 'border-color 0.15s ease'
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <AlertTriangle size={18} style={{ color: 'var(--text-crimson)' }} />
          <h3
            style={{
              fontFamily: 'var(--font-mono)',
              fontSize: '1.05rem',
              color: 'var(--text-main)',
              letterSpacing: '0.03em'
            }}
          >
            {renderWithInvariantThree(titleText)}
          </h3>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
          {!visibleToPlayers && isDm && (
            <span className="badge badge-dm">
              <EyeOff size={13} />
              Скрыто от игроков
            </span>
          )}
          {isDm && onToggleVisibility && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => onToggleVisibility(!visibleToPlayers)}
            >
              {visibleToPlayers ? <EyeOff size={14} /> : <Eye size={14} />}
              {visibleToPlayers ? 'Скрыть' : 'Показать игрокам'}
            </button>
          )}
          {onOpenDeity && (
            <button type="button" className="btn btn-gold btn-sm" onClick={onOpenDeity}>
              <Sparkles size={14} />
              Досье
            </button>
          )}
        </div>
      </div>

      <p style={{ fontSize: '0.9rem', color: 'var(--text-color)', lineHeight: 1.55, fontFamily: 'var(--font-mono)' }}>
        {renderWithInvariantThree(bodyText)}
      </p>
    </section>
  );
}
