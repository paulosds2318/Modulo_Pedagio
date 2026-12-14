/** Marca do módulo: quadrado vermelho com a cancela de pedágio, no mesmo estilo da marca do FocoJur. */
export function BrandMark({ size = 44, onRed = false }: { size?: number; onRed?: boolean }) {
  const fundo = onRed ? "#FFFFFF" : "#F20000";
  const traco = onRed ? "#F20000" : "#FFFFFF";
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" role="img" aria-label="Foco Pedágios" className="brand-mark">
      <rect width="48" height="48" rx="12" fill={fundo} />
      {/* cabine, poste e braço levantado da cancela, com as listras */}
      <rect x="9" y="31" width="14" height="8" rx="2" fill={traco} />
      <rect x="13" y="13" width="6" height="19" rx="2" fill={traco} />
      <g transform="rotate(-22 19 17)">
        <rect x="19" y="14.5" width="22" height="5.5" rx="2.75" fill={traco} />
        <path d="M27 14.5v5.5M34 14.5v5.5" stroke={fundo} strokeWidth="2.2" />
      </g>
    </svg>
  );
}

/** Marca com o nome: "Foco" em destaque e "Pedágios" na cor da marca. */
export function BrandLogo({ onRed = false, size = 44 }: { onRed?: boolean; size?: number }) {
  return (
    <span className={`brand-logo ${onRed ? "on-red" : ""}`}>
      <BrandMark size={size} onRed={onRed} />
      <span className="brand-name">
        Foco<span className="brand-name-accent">Pedágios</span>
      </span>
    </span>
  );
}
