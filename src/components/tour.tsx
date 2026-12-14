"use client";

import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useState } from "react";
import { canSee, TOUR_STEPS } from "@/lib/help-content";

export const TOUR_EVENT = "toll-manager:tour";

/** Abre o tour guiado de qualquer lugar (menu do perfil, Central de ajuda). */
export const openTour = () => window.dispatchEvent(new Event(TOUR_EVENT));

const CARD_W = 352;
const GAP = 16;
type Box = { top: number; left: number; width: number; height: number };

/** Mede o item destacado (se estiver visível): o menu pode estar recolhido ou escondido no celular. */
function medir(alvo: string | undefined): Box | null {
  const el = alvo ? document.querySelector<HTMLElement>(`[data-tour="${alvo}"]`) : null;
  const r = el?.getBoundingClientRect();
  return r && r.width > 0 && r.height > 0 ? { top: r.top, left: r.left, width: r.width, height: r.height } : null;
}

const chaveVisto = (userId: string) => `toll-manager-tour-visto:${userId}`;

/**
 * Tour de boas-vindas: abre sozinho no primeiro acesso de cada pessoa neste navegador e pode ser reaberto quando quiser.
 * Cada passo destaca um item do menu (ou o perfil) e mostra o cartão ao lado; sem item, o cartão fica no centro.
 * Concluir ou pular grava que a pessoa já viu; depois disso não abre mais sozinho.
 */
export function Tour({ userId, role }: { userId: string; role: string }) {
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState(0);
  const [box, setBox] = useState<Box | null>(null);
  const steps = TOUR_STEPS.filter((t) => canSee(role, t.audience));
  const last = steps.length - 1;
  const s = steps[Math.min(step, last)];
  const alvo = s.target;

  useEffect(() => {
    const abrir = () => {
      setStep(0);
      setOpen(true);
    };
    window.addEventListener(TOUR_EVENT, abrir);
    let visto = true;
    try {
      visto = window.localStorage.getItem(chaveVisto(userId)) === "1";
      // 'toll-manager-tour-off' impede a abertura automática (usado em testes automatizados).
      if (window.localStorage.getItem("toll-manager-tour-off") === "1") visto = true;
    } catch {
      /* sem armazenamento: não abre sozinho */
    }
    const timer = visto ? undefined : window.setTimeout(abrir, 600);
    return () => {
      window.removeEventListener(TOUR_EVENT, abrir);
      if (timer) window.clearTimeout(timer);
    };
  }, [userId]);

  const close = useCallback(() => {
    setOpen(false);
    try {
      window.localStorage.setItem(chaveVisto(userId), "1");
    } catch {
      /* vale só nesta aba */
    }
  }, [userId]);

  useLayoutEffect(() => {
    if (!open) return;
    document.querySelector<HTMLElement>(`[data-tour="${alvo}"]`)?.scrollIntoView?.({ block: "nearest" });
    const quadro = window.requestAnimationFrame(() => setBox(medir(alvo)));
    return () => window.cancelAnimationFrame(quadro);
  }, [open, step, alvo]);

  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    const remedir = () => setBox(medir(alvo));
    window.addEventListener("resize", remedir);
    window.addEventListener("keydown", esc);
    return () => {
      window.removeEventListener("resize", remedir);
      window.removeEventListener("keydown", esc);
    };
  }, [open, alvo, close]);

  if (!open) return null;

  // Cartão à direita do item (menu lateral); se o item está na metade direita (perfil), abaixo dele.
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const card: React.CSSProperties = { width: `min(${CARD_W}px, calc(100vw - 2rem))` };
  if (!box) {
    card.left = "50%";
    card.top = "50%";
    card.transform = "translate(-50%, -50%)";
  } else if (box.left > vw / 2) {
    card.left = Math.max(16, box.left + box.width - CARD_W);
    card.top = box.top + box.height + GAP;
  } else {
    card.left = Math.min(box.left + box.width + GAP, Math.max(16, vw - CARD_W - 16));
    card.top = Math.min(Math.max(16, box.top - 12), Math.max(16, vh - 300));
  }

  return (
    <div className="tour-root" role="dialog" aria-modal="true" aria-label="Tour guiado">
      {box ? (
        <div aria-hidden="true" className="tour-spot" style={{ top: box.top - 4, left: box.left - 4, width: box.width + 8, height: box.height + 8 }} />
      ) : (
        <div aria-hidden="true" className="tour-dim" />
      )}
      <div className="tour-click" onClick={close} aria-hidden="true" />
      <div style={card} className="tour-card">
        <div className="tour-top">
          <span className="tour-count">
            Tour · {step + 1} de {steps.length}
          </span>
          <button type="button" className="tour-x" onClick={close} aria-label="Fechar o tour">
            ✕
          </button>
        </div>
        <h2>{s.title}</h2>
        <p>{s.text}</p>
        <Link className="tour-more" href={s.help ? `/ajuda#${s.help}` : "/ajuda"} onClick={close}>
          Ler na ajuda →
        </Link>
        <div className="tour-dots" aria-hidden="true">
          {steps.map((_, i) => (
            <span key={i} className={i === step ? "on" : ""} />
          ))}
        </div>
        <div className="tour-actions">
          <button type="button" className="tour-skip" onClick={close}>
            {step === last ? "Fechar" : "Pular tour"}
          </button>
          <div className="tour-nav">
            {step > 0 && (
              <button type="button" className="button secondary" onClick={() => setStep(step - 1)}>
                Voltar
              </button>
            )}
            {step < last ? (
              <button type="button" className="button primary" onClick={() => setStep(step + 1)}>
                Próximo →
              </button>
            ) : (
              <button type="button" className="button primary" onClick={close}>
                Concluir
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
