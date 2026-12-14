"use client";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { useConfirm } from "@/components/confirm-provider";
import { SituacaoBadge } from "@/components/cancelamento-situacao";
import { MOTIVOS_CANCELAMENTO_CONECTCAR, STATUS_ATIVOS, passagemPaga } from "@/lib/cancelamento-conectcar";

export type CancelamentoDoLote = {
  id: number;
  status: string;
  valorCentavos: number;
  motivo: string;
  canceladoEm: string;
  passagens: { passagemId: number }[];
};

type PassagemDoLote = { id: number; valorCentavos: number; statusPagamento: string; placa: string; praca: string };

const money = (c: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(c / 100);
const hoje = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());

/** Cancelamento, pela ConectCar, de cobrança já paga: lista os casos do lote e deixa registrar um novo (financeiro e administradores). */
export function CancelamentoConectcarSecao({
  loteId,
  numeroContrato,
  loteStatus,
  passagens,
  cancelamentos,
  podeRegistrar,
  aoMudar,
}: {
  loteId: number;
  numeroContrato: string;
  loteStatus: string;
  passagens: PassagemDoLote[];
  cancelamentos: CancelamentoDoLote[];
  podeRegistrar: boolean;
  aoMudar: () => Promise<void>;
}) {
  const confirmar = useConfirm();
  const [aberto, setAberto] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState("");
  const [form, setForm] = useState({ motivo: "", detalhe: "", canceladoEm: hoje() });
  const [desmarcadas, setDesmarcadas] = useState<number[]>([]);

  const emCancelamento = new Set(cancelamentos.filter((c) => STATUS_ATIVOS.includes(c.status)).flatMap((c) => c.passagens.map((p) => p.passagemId)));
  const disponiveis = passagens.filter((p) => passagemPaga(loteStatus, p) && !emCancelamento.has(p.id));
  const escolhidas = disponiveis.filter((p) => !desmarcadas.includes(p.id));
  const valor = escolhidas.reduce((soma, p) => soma + p.valorCentavos, 0);

  if (!cancelamentos.length && !(podeRegistrar && disponiveis.length > 0)) return null;

  async function registrar(evento: FormEvent) {
    evento.preventDefault();
    setErro("");
    if (!form.motivo) return setErro("Escolha o motivo do cancelamento.");
    if (form.detalhe.trim().length < 5) return setErro("Descreva o motivo informado pela ConectCar (mínimo de 5 caracteres).");
    if (!escolhidas.length) return setErro("Escolha ao menos uma passagem.");
    const ok = await confirmar({
      titulo: "Registrar cancelamento da ConectCar",
      mensagem: "O caso vai para a fila do financeiro, que decide o que fazer com o valor já recebido. O lote continua como pago.",
      itens: [
        { rotulo: "Lote", valor: `#${loteId} · ${numeroContrato}` },
        { rotulo: "Motivo", valor: MOTIVOS_CANCELAMENTO_CONECTCAR[form.motivo] },
        { rotulo: "Passagens", valor: escolhidas.map((p) => `#${p.id}`).join(", ") },
        { rotulo: "Valor cancelado", valor: money(valor) },
      ],
      confirmarTexto: "Registrar cancelamento",
    });
    if (!ok) return;
    setEnviando(true);
    try {
      const resposta = await fetch(`/api/lotes/${loteId}/cancelamentos-conectcar`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ motivo: form.motivo, detalhe: form.detalhe, canceladoEm: form.canceladoEm, passagemIds: escolhidas.map((p) => p.id) }),
      });
      const dados = await resposta.json().catch(() => null);
      if (!resposta.ok) throw new Error(dados?.error || "Não foi possível registrar o cancelamento.");
      setAberto(false);
      setForm({ motivo: "", detalhe: "", canceladoEm: hoje() });
      setDesmarcadas([]);
      await aoMudar();
    } catch (causa) {
      setErro(causa instanceof Error ? causa.message : "Erro ao registrar o cancelamento.");
    } finally {
      setEnviando(false);
    }
  }

  return (
    <section className="panel" id="cancelamento-conectcar">
      <div className="panel-head">
        <div>
          <h2>Cancelamento pela ConectCar</h2>
          <p>
            Quando a ConectCar cancela uma cobrança que já estava paga, registre aqui. O caso vai para a fila do financeiro, que faz o estorno, o crédito ou
            a nova cobrança.
          </p>
        </div>
        {podeRegistrar && disponiveis.length > 0 && !aberto && (
          <button type="button" className="button secondary" onClick={() => setAberto(true)}>
            Registrar cancelamento da ConectCar
          </button>
        )}
      </div>

      {aberto && (
        <form onSubmit={registrar} style={{ display: "grid", gap: 14, margin: "0 0 18px" }}>
          {erro && (
            <div className="notice error-notice" role="alert">
              {erro}
            </div>
          )}
          <div className="filter-bar" style={{ alignItems: "flex-end", flexWrap: "wrap" }}>
            <label className="filter-field">
              Motivo
              <select value={form.motivo} onChange={(e) => setForm((f) => ({ ...f, motivo: e.target.value }))} disabled={enviando} required>
                <option value="">Escolha o motivo…</option>
                {Object.entries(MOTIVOS_CANCELAMENTO_CONECTCAR).map(([chave, rotulo]) => (
                  <option key={chave} value={chave}>
                    {rotulo}
                  </option>
                ))}
              </select>
            </label>
            <label className="filter-field">
              Cancelado pela ConectCar em
              <input type="date" value={form.canceladoEm} max={hoje()} onChange={(e) => setForm((f) => ({ ...f, canceladoEm: e.target.value }))} disabled={enviando} required />
            </label>
            <label className="filter-field" style={{ flex: "1 1 320px" }}>
              O que a ConectCar informou
              <input
                value={form.detalhe}
                onChange={(e) => setForm((f) => ({ ...f, detalhe: e.target.value }))}
                disabled={enviando}
                placeholder="Ex.: protocolo 12345: passagem em duplicidade na praça X"
                required
                minLength={5}
                maxLength={1000}
              />
            </label>
          </div>

          <div>
            <div style={{ color: "var(--muted)", fontSize: 12, fontWeight: 700, marginBottom: 6 }}>Passagens canceladas</div>
            <div style={{ display: "grid", gap: 6 }}>
              {disponiveis.map((p) => (
                <label key={p.id} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 14 }}>
                  <input
                    type="checkbox"
                    checked={!desmarcadas.includes(p.id)}
                    disabled={enviando || disponiveis.length === 1}
                    onChange={(e) => setDesmarcadas((atual) => (e.target.checked ? atual.filter((i) => i !== p.id) : [...atual, p.id]))}
                  />
                  <span style={{ fontFamily: "monospace" }}>#{p.id}</span> · {p.placa} · {p.praca} · <strong>{money(p.valorCentavos)}</strong>
                </label>
              ))}
            </div>
            <p style={{ color: "var(--muted)", fontSize: 13, margin: "8px 0 0" }}>
              Valor cancelado: <strong>{money(valor)}</strong> (soma das passagens, sem a taxa do lote).
            </p>
          </div>

          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <button type="submit" className="button primary" disabled={enviando}>
              {enviando ? "Registrando…" : "Registrar e enviar ao financeiro"}
            </button>
            <button type="button" className="button secondary" onClick={() => { setAberto(false); setErro(""); }} disabled={enviando}>
              Cancelar
            </button>
          </div>
        </form>
      )}

      {cancelamentos.length > 0 ? (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Caso</th>
                <th>Motivo</th>
                <th>Passagens</th>
                <th>Valor cancelado</th>
                <th>Cancelado em</th>
                <th>Situação</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {cancelamentos.map((c) => (
                <tr key={c.id}>
                  <td className="strong">#{c.id}</td>
                  <td>{MOTIVOS_CANCELAMENTO_CONECTCAR[c.motivo] ?? c.motivo}</td>
                  <td style={{ fontFamily: "monospace" }}>{c.passagens.map((p) => `#${p.passagemId}`).join(", ")}</td>
                  <td className="strong">{money(c.valorCentavos)}</td>
                  <td>{new Date(c.canceladoEm).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}</td>
                  <td>
                    <SituacaoBadge status={c.status} />
                  </td>
                  <td>
                    <Link href={`/cancelamentos/${c.id}`}>Abrir →</Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        !aberto && <p className="empty">Nenhum cancelamento registrado para este lote.</p>
      )}
    </section>
  );
}
