import { useEffect, useState, type ReactNode } from 'react';
import { AlertTriangle, Eye, EyeOff, Sparkles } from 'lucide-react';

export interface TharizdunGlitchCardProps {
  visibleToPlayers: boolean;
  isDm: boolean;
  poemText?: string;
  onToggleVisibility?: (next: boolean) => void;
  onOpenDeity?: () => void;
}

const GLITCH_GLYPHS = ['░', '▒', '▓', '█', 'Δ', 'Ω', '§', '‡', '#', '?', '%', '/', '\\', 'Ψ', 'Ξ', 'Ø', '¤', '◊', '※', '╬'];
const BASE_TITLE_DM = 'ТАРИЗДУН — Скованный в Бездне (333)';
const ANON_TITLE_TEMPLATE = '▓▓▓▓▓▓▓▓ — ▓▓▓▓▓▓▓▓ ▓ ▓▓▓▓▓▓ (333)';
const ANON_FOOTER_TEMPLATE = '▓▓▓▓▓▓▓▓▓ ▓▓▓▓ // 3 • 3 • 3 // ▓▓▓▓▓▓';

const DEFAULT_POEM = [
  'В безмолвии за гранью звёздных врат,',
  'Где гаснет свет и рушится уклад,',
  '3 цепи держат Того, Кто Грядёт,',
  '3 бездны стерегут Его оплот.',
  '',
  '3 имени стёрты из книг и скрижалей,',
  '3 храма рассыпались в пепел печалей,',
  'Но шёпот сквозь трещины снова звучит —',
  '3 раза в тиши замирает гранит.',
  '',
  'Когда 3 ключа соберутся во тьме,',
  'И 3 печати растают в огне,',
  'Проснётся Скованный, вечный, слепой —',
  'И 333 удара накроют покой.'
].join('\n');

const CORRUPTED_INJECTIONS = [
  ' [333] ',
  ' // 3 // ',
  ' ▓3▒3░3 ',
  ' ###3### '
];

function scrambleCompletelyKeepingThree(src: string): string {
  return Array.from(src)
    .map((ch) => {
      // ONLY digit '3', spaces, and line breaks survive; EVERY other character is scrambled
      if (ch === '3' || ch === ' ' || ch === '\n' || ch === '\r') return ch;
      return GLITCH_GLYPHS[Math.floor(Math.random() * GLITCH_GLYPHS.length)];
    })
    .join('');
}

function glitchPoemCompletely(src: string, spike: boolean): string {
  const lines = src.split('\n');
  return lines
    .map((line, idx) => {
      if (!line.trim()) return '';
      let corrupted = scrambleCompletelyKeepingThree(line);
      if (spike && idx === Math.floor(Math.random() * lines.length)) {
        corrupted = `${corrupted}${CORRUPTED_INJECTIONS[Math.floor(Math.random() * CORRUPTED_INJECTIONS.length)]}`;
      }
      return corrupted;
    })
    .join('\n');
}

function highlightThrees(text: string): ReactNode[] {
  return text.split(/(3+)/g).map((part, idx) =>
    /^3+$/.test(part) ? (
      <span
        key={idx}
        style={{
          color: '#ff3b3b',
          fontWeight: 800,
          textShadow: '0 0 9px rgba(239, 68, 68, 0.9)'
        }}
      >
        {part}
      </span>
    ) : (
      <span key={idx}>{part}</span>
    )
  );
}

/**
 * Anonymized, continuously glitching list label for players (never reveals the name "Тариздун")
 */
export function TharizdunListTitle() {
  const [nameTxt, setNameTxt] = useState(() => scrambleCompletelyKeepingThree('▓▓▓▓▓▓▓▓ (333)'));
  const [subTxt, setSubTxt] = useState(() => scrambleCompletelyKeepingThree('▓▓▓▓▓ 3 • ▓▓▓▓▓▓▓ 3'));

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNameTxt(scrambleCompletelyKeepingThree('▓▓▓▓▓▓▓▓ (333)'));
      setSubTxt(scrambleCompletelyKeepingThree('▓▓▓▓▓ 3 • ▓▓▓▓▓▓▓ 3'));
    }, 240);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <div style={{ minWidth: 0 }}>
      <div
        style={{
          fontWeight: 700,
          fontFamily: 'var(--font-mono)',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
          color: '#fca5a5'
        }}
      >
        {highlightThrees(nameTxt)}
      </div>
      <div style={{ fontSize: '0.74rem', fontFamily: 'var(--font-mono)', color: 'rgba(248, 113, 113, 0.78)' }}>
        {highlightThrees(subTxt)}
      </div>
    </div>
  );
}

export function TharizdunGlitchCard({
  visibleToPlayers,
  isDm,
  poemText,
  onToggleVisibility,
  onOpenDeity
}: TharizdunGlitchCardProps) {
  const cleanPoem = poemText?.trim() ? poemText : DEFAULT_POEM;
  const [dmPreviewGlitch, setDmPreviewGlitch] = useState(false);

  // DM sees clean readable text by default; players ALWAYS see 100% unreadable glitch + site lag
  const glitchActive = !isDm || dmPreviewGlitch;

  const [titleText, setTitleText] = useState(() => scrambleCompletelyKeepingThree(ANON_TITLE_TEMPLATE));
  const [bodyText, setBodyText] = useState(() => glitchPoemCompletely(cleanPoem, false));
  const [footerText, setFooterText] = useState(() => scrambleCompletelyKeepingThree(ANON_FOOTER_TEMPLATE));
  const [isSpike, setIsSpike] = useState(false);

  useEffect(() => {
    if (!glitchActive) {
      setTitleText(BASE_TITLE_DM);
      setBodyText(cleanPoem);
      setIsSpike(false);
    } else {
      setTitleText(scrambleCompletelyKeepingThree(ANON_TITLE_TEMPLATE));
      setBodyText(glitchPoemCompletely(cleanPoem, false));
      setFooterText(scrambleCompletelyKeepingThree(ANON_FOOTER_TEMPLATE));
    }
  }, [glitchActive, cleanPoem]);

  // Continuous 100% unreadable glitch mutation + site-wide lag effect while glitchActive
  useEffect(() => {
    if (!glitchActive) return;

    document.body.classList.add('tharizdun-corrupted');

    let spikeTimeout: number | null = null;

    const textTimer = window.setInterval(() => {
      const spikeNow = Math.random() < 0.35;
      setTitleText(scrambleCompletelyKeepingThree(ANON_TITLE_TEMPLATE));
      setBodyText(glitchPoemCompletely(cleanPoem, spikeNow));
      setFooterText(scrambleCompletelyKeepingThree(ANON_FOOTER_TEMPLATE));
      if (spikeNow) {
        setIsSpike(true);
        document.body.classList.add('tharizdun-lag-spike');
        if (spikeTimeout) window.clearTimeout(spikeTimeout);
        spikeTimeout = window.setTimeout(() => {
          setIsSpike(false);
          document.body.classList.remove('tharizdun-lag-spike');
        }, 170 + Math.floor(Math.random() * 160));
      }
    }, 125);

    return () => {
      window.clearInterval(textTimer);
      if (spikeTimeout) window.clearTimeout(spikeTimeout);
      document.body.classList.remove('tharizdun-corrupted', 'tharizdun-lag-spike');
    };
  }, [glitchActive, cleanPoem]);

  if (!visibleToPlayers && !isDm) {
    return null;
  }

  return (
    <div
      className={`card tharizdun-card ${glitchActive ? 'is-haunted' : 'is-dm-clean'} ${isSpike ? 'is-glitching' : ''}`}
      style={{
        borderColor: glitchActive ? 'rgba(239, 68, 68, 0.78)' : 'rgba(220, 38, 38, 0.45)',
        background: glitchActive
          ? 'linear-gradient(135deg, rgba(24, 6, 10, 0.97), rgba(45, 9, 14, 0.94))'
          : 'linear-gradient(135deg, rgba(20, 12, 16, 0.95), rgba(32, 14, 18, 0.92))',
        boxShadow: isSpike
          ? '0 0 30px rgba(239, 68, 68, 0.65), -4px 0 0 rgba(0, 240, 255, 0.5), 4px 0 0 rgba(255, 0, 80, 0.6)'
          : '0 0 18px rgba(185, 28, 28, 0.25)',
        display: 'flex',
        flexDirection: 'column',
        gap: '12px',
        transition: 'box-shadow 0.06s ease'
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
          <AlertTriangle size={18} style={{ color: '#ef4444', flexShrink: 0 }} />
          <strong
            style={{
              fontFamily: 'var(--font-mono)',
              color: '#fca5a5',
              letterSpacing: '0.04em',
              fontSize: '0.96rem'
            }}
          >
            {highlightThrees(glitchActive ? titleText : BASE_TITLE_DM)}
          </strong>
        </div>

        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }}>
          {isDm && (
            <span className="badge badge-dm">
              {dmPreviewGlitch ? 'Предпросмотр глитча (игрок)' : 'Режим Мастера — читаемо'}
            </span>
          )}
          {onOpenDeity && (
            <button type="button" className="btn btn-sm" onClick={onOpenDeity}>
              Открыть досье
            </button>
          )}
          {isDm && (
            <button
              type="button"
              className={`btn btn-sm ${dmPreviewGlitch ? 'btn-danger' : ''}`}
              onClick={() => setDmPreviewGlitch((v) => !v)}
            >
              <Sparkles size={14} />
              {dmPreviewGlitch ? 'Вернуть читаемый текст' : 'Показать глитч игроков'}
            </button>
          )}
          {isDm && onToggleVisibility && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => onToggleVisibility(!visibleToPlayers)}
            >
              {visibleToPlayers ? <Eye size={14} /> : <EyeOff size={14} />}
              {visibleToPlayers ? 'Скрыть от игроков' : 'Показать игрокам'}
            </button>
          )}
        </div>
      </div>

      <div
        className="tharizdun-poem-box"
        style={{
          fontFamily: glitchActive ? 'var(--font-mono)' : 'var(--font-heading)',
          fontStyle: glitchActive ? 'normal' : 'italic',
          fontSize: glitchActive ? '0.88rem' : '0.96rem',
          color: glitchActive ? '#fecaca' : '#f3e8e8',
          lineHeight: 1.65,
          whiteSpace: 'pre-wrap',
          padding: '12px 14px',
          borderRadius: '8px',
          border: '1px solid rgba(239, 68, 68, 0.28)',
          background: 'rgba(8, 3, 6, 0.58)',
          userSelect: glitchActive ? 'none' : 'text'
        }}
      >
        {highlightThrees(glitchActive ? bodyText : cleanPoem)}
      </div>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.76rem', color: '#f87171', opacity: 0.9, flexWrap: 'wrap', gap: '6px' }}>
        <span style={{ fontFamily: glitchActive ? 'var(--font-mono)' : undefined }}>
          {glitchActive
            ? highlightThrees(footerText)
            : 'Игроки не видят имени «Тариздун» и не могут прочесть текст — остаётся только цифра 3 и сбой сайта.'}
        </span>
        {isDm && !visibleToPlayers && <span>Сейчас скрыт от игроков</span>}
      </div>
    </div>
  );
}
