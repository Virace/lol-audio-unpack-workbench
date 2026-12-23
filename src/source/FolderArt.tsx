import { Icon } from '../shared/Icon';

export function FolderArt({ selected }: { selected: boolean }) {
  return (
    <svg className="folder-art" aria-hidden="true" width="94" height="72" viewBox="0 0 94 72" fill="none">
      <defs>
        <linearGradient id="rim" x2=".85" y2="1">
          <stop stopColor="var(--pale)" />
          <stop offset=".36" stopColor="var(--gold)" />
          <stop offset=".53" stopColor="var(--pale)" />
          <stop offset="1" stopColor="var(--ochre)" />
        </linearGradient>
        <linearGradient id="outside" x1=".25" x2=".7" y2="1">
          <stop stopColor="var(--ink-bright)" />
          <stop offset="1" stopColor="var(--ink)" />
        </linearGradient>
        <linearGradient id="edge" x2=".2" y2="1">
          <stop stopColor="var(--glow)" />
          <stop offset="1" stopColor="var(--ink)" />
        </linearGradient>
      </defs>
      <path d="M14 55 9 16l3-3h20l6 5h35l3 3v34" fill="var(--ink)" stroke="url(#rim)" strokeWidth="1.6" />
      <path d="M13 19h17l7 5h35" stroke="var(--gold)" opacity=".5" />
      <g transform="translate(53 26) rotate(16)">
        <circle r="20" fill="#08172b" stroke="url(#rim)" strokeWidth="1.6" />
        <path d="M0 0-17-6A18 18 0 0 1 -7-16Z" fill="url(#edge)" opacity=".65" />
        {[10, 13, 16, 18].map((r) => (
          <circle key={r} r={r} stroke="var(--glow)" opacity=".38" strokeWidth=".8" />
        ))}
        <circle r="6.5" fill="url(#edge)" stroke="var(--glow)" />
        <circle r="2.5" fill="#132b40" stroke="var(--glow)" />
      </g>
      <path d="M15 58 20 29l3-3h59l2 2-6 30-3 2H18z" fill="url(#outside)" stroke="url(#rim)" strokeWidth="1.65" />
      <path d="M19 56 24 30h55l-5 26z" stroke="var(--gold)" opacity=".28" />
      <g transform="translate(39 33) skewX(-9)" color="var(--glow)">
        <Icon name={selected ? 'check' : 'waveform'} size={20} />
      </g>
    </svg>
  );
}
