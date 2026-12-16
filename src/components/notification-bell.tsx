"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Notificacao } from "@/lib/sino";

const INTERVALO_MS = 45_000;
const LEITURA_MIN_MS = 3000;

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
 * O contador soma o que é novo desde a última leitura (guardada no banco, por usuário) e o que ainda exige ação do financeiro.
 */
export function NotificationBell() {
  const [aberto, setAberto] = useState(false);
  const [itens, setItens] = useState<Notificacao[]>([]);
  const [contador, setContador] = useState(0);
  const [naoLidas, setNaoLidas] = useState(0);
  const [exigemAcao, setExigemAcao] = useState(0);
  const agoraServidor = useRef<string | null>(null);
  const abertoEm = useRef(0);
  const caixa = useRef<HTMLDivElement>(null);

  const buscar = useCallback(async () => {
    try {
      const r = await fetch("/api/notificacoes", { cache: "no-store" });
      if (!r.ok) return;
      const dados = (await r.json()) as { agora: string; itens: Notificacao[]; naoLidas: number; exigemAcao: number; contador: number };
      agoraServidor.current = dados.agora;
      setItens(dados.itens);
      setNaoLidas(dados.naoLidas);
      setExigemAcao(dados.exigemAcao);
      setContador(dados.contador);
    } catch {
      /* sem rede: tenta no próximo ciclo */
    }
  }, []);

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

  // Marca no banco até o horário da última consulta exibida. O que exige ação continua em destaque até ser tratado.
  const marcarComoLidas = useCallback(() => {
    const ate = agoraServidor.current;
    if (ate) {
      void fetch("/api/notificacoes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ate }) }).catch(() => undefined);
    }
    setNaoLidas(0);
    setContador(exigemAcao);
    setItens((lista) => lista.map((i) => ({ ...i, novo: false })));
  }, [exigemAcao]);

  // Abrir e fechar de relance não conta como leitura: só marca se a lista ficou aberta por alguns segundos.
  const fechar = useCallback(() => {
    setAberto(false);
    if (Date.now() - abertoEm.current >= LEITURA_MIN_MS) marcarComoLidas();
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
        onClick={() => {
          if (aberto) fechar();
          else {
            abertoEm.current = Date.now();
            setAberto(true);
          }
        }}
        aria-expanded={aberto}
        aria-haspopup="true"
        aria-label={contador ? `Notificações: ${contador} para ver` : "Notificações: nenhuma nova"}
      >
        <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
          <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
        </svg>
        {contador > 0 && <span className="bell-count">{contador > 99 ? "99+" : contador}</span>}
      </button>
      {aberto && (
        <div role="region" aria-label="Notificações" className="bell-pop">
          <div className="bell-head">
            <span>
              {naoLidas === 0 && exigemAcao === 0
                ? "Nenhuma notificação nova"
                : [naoLidas > 0 ? `${naoLidas} ${naoLidas === 1 ? "nova" : "novas"}` : "", exigemAcao > 0 ? `${exigemAcao} ${exigemAcao === 1 ? "exige ação" : "exigem ação"}` : ""].filter(Boolean).join(" · ")}
            </span>
            {naoLidas > 0 && (
              <button type="button" onClick={marcarComoLidas}>
                Marcar como lidas
              </button>
            )}
          </div>
          <ul className="bell-list">
            {itens.map((i) => (
              <li key={i.id} className={`${i.novo ? "novo" : ""} ${i.exigeAcao ? "acao" : ""}`}>
                <Link href={i.href} onClick={fechar}>
                  <span className="bell-line">
                    <span className={`bell-tag ${i.tipo}`}>{i.exigeAcao ? "Exige ação" : ROTULO_TIPO[i.tipo]}</span>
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
