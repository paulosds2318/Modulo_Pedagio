"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Notificacao } from "@/lib/sino";

const INTERVALO_MS = 45_000;
const chaveVisto = (userId: string) => `toll-manager-sino-visto:${userId}`;

const ROTULO_TIPO: Record<Notificacao["tipo"], string> = {
  passagem: "Passagem",
  lote: "Lote",
  regua: "Régua",
  pagamento: "Pagamento",
  alerta: "Atenção",
};

function quando(iso: string) {
  const min = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (min < 1) return "agora há pouco";
  if (min < 60) return `há ${min} min`;
  if (min < 24 * 60) return `há ${Math.floor(min / 60)} h`;
  return new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
}

/**
 * Sininho do topo: avisa de cada passagem ou lote que chega e de cada atualização da régua.
 * O contador mostra o que é novo desde a última vez que a pessoa olhou (guardado neste navegador, por usuário).
 */
export function NotificationBell({ userId }: { userId: string }) {
  const [aberto, setAberto] = useState(false);
  const [itens, setItens] = useState<Notificacao[]>([]);
  const [naoLidas, setNaoLidas] = useState(0);
  const agoraServidor = useRef<string | null>(null);
  const caixa = useRef<HTMLDivElement>(null);

  const buscar = useCallback(async () => {
    let desde = "";
    try {
      desde = window.localStorage.getItem(chaveVisto(userId)) ?? "";
    } catch {
      /* sem armazenamento: tudo conta como lido */
    }
    try {
      const r = await fetch(`/api/notificacoes${desde ? `?desde=${encodeURIComponent(desde)}` : ""}`, { cache: "no-store" });
      if (!r.ok) return;
      const dados = (await r.json()) as { agora: string; itens: Notificacao[]; naoLidas: number };
      agoraServidor.current = dados.agora;
      if (!desde) {
        // Primeiro uso neste navegador: o que já existe não é novidade.
        try {
          window.localStorage.setItem(chaveVisto(userId), dados.agora);
        } catch {
          /* ignora */
        }
        setNaoLidas(0);
        setItens(dados.itens.map((i) => ({ ...i, novo: false })));
        return;
      }
      setItens(dados.itens);
      setNaoLidas(dados.naoLidas);
    } catch {
      /* sem rede: tenta no próximo ciclo */
    }
  }, [userId]);

  useEffect(() => {
    const inicial = window.setTimeout(() => void buscar(), 0);
    const ciclo = window.setInterval(() => void buscar(), INTERVALO_MS);
    const foco = () => {
      if (document.visibilityState === "visible") void buscar();
    };
    document.addEventListener("visibilitychange", foco);
    return () => {
      window.clearTimeout(inicial);
      window.clearInterval(ciclo);
      document.removeEventListener("visibilitychange", foco);
    };
  }, [buscar]);

  const marcarComoLidas = useCallback(() => {
    if (agoraServidor.current) {
      try {
        window.localStorage.setItem(chaveVisto(userId), agoraServidor.current);
      } catch {
        /* ignora */
      }
    }
    setNaoLidas(0);
    setItens((lista) => lista.map((i) => ({ ...i, novo: false })));
  }, [userId]);

  const fechar = useCallback(() => {
    setAberto(false);
    marcarComoLidas();
  }, [marcarComoLidas]);

  useEffect(() => {
    if (!aberto) return;
    const fora = (e: MouseEvent) => {
      if (caixa.current && !caixa.current.contains(e.target as Node)) fechar();
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") fechar();
    };
    document.addEventListener("mousedown", fora);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", fora);
      document.removeEventListener("keydown", esc);
    };
  }, [aberto, fechar]);

  return (
    <div ref={caixa} className="bell" data-tour="sino">
      <button
        type="button"
        className="bell-btn"
        onClick={() => (aberto ? fechar() : setAberto(true))}
        aria-expanded={aberto}
        aria-haspopup="true"
        aria-label={naoLidas ? `Notificações: ${naoLidas} novas` : "Notificações: nenhuma nova"}
      >
        <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
          <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
        </svg>
        {naoLidas > 0 && <span className="bell-count">{naoLidas > 99 ? "99+" : naoLidas}</span>}
      </button>
      {aberto && (
        <div role="region" aria-label="Notificações" className="bell-pop">
          <div className="bell-head">
            <span>{naoLidas === 0 ? "Nenhuma notificação nova" : `${naoLidas} ${naoLidas === 1 ? "notificação nova" : "notificações novas"}`}</span>
            {naoLidas > 0 && (
              <button type="button" onClick={marcarComoLidas}>
                Marcar como lidas
              </button>
            )}
          </div>
          <ul className="bell-list">
            {itens.map((i) => (
              <li key={i.id} className={i.novo ? "novo" : ""}>
                <Link href={i.href} onClick={fechar}>
                  <span className="bell-line">
                    <span className={`bell-tag ${i.tipo}`}>{ROTULO_TIPO[i.tipo]}</span>
                    <span className="bell-when">{quando(i.quando)}</span>
                  </span>
                  <span className="bell-title">{i.titulo}</span>
                  <span className="bell-text">{i.texto}</span>
                </Link>
              </li>
            ))}
            {itens.length === 0 && <li className="bell-empty">Nada chegou nos últimos 7 dias.</li>}
          </ul>
          <div className="bell-foot">Passagens, lotes, régua e pagamentos dos últimos 7 dias.</div>
        </div>
      )}
    </div>
  );
}
