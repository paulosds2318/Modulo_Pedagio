"use client";
import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useConfirm } from "@/components/confirm-provider";
import { TRATATIVAS_CANCELAMENTO } from "@/lib/cancelamento-conectcar";

const money = (c: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(c / 100);

/** Ações do financeiro sobre um cancelamento em aberto: assumir, registrar a tratativa e, para administradores, descartar. */
export function CancelamentoAcoes({ id, status, valorCentavos, podeDescartar }: { id: number; status: string; valorCentavos: number; podeDescartar: boolean }) {
  const router = useRouter();
  const confirmar = useConfirm();
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState("");
  const [form, setForm] = useState({ tratativa: "ESTORNO_CLIENTE", valorDevolvido: (valorCentavos / 100).toFixed(2).replace(".", ","), protocolo: "", observacao: "" });
  const [descarteAberto, setDescarteAberto] = useState(false);
  const [motivoDescarte, setMotivoDescarte] = useState("");

  if (status !== "PENDENTE" && status !== "EM_TRATAMENTO") return null;
  const devolve = form.tratativa === "ESTORNO_CLIENTE" || form.tratativa === "CREDITO_CLIENTE";

  async function chamar(corpo: Record<string, unknown>) {
    setEnviando(true);
    setErro("");
    try {
      const resposta = await fetch(`/api/cancelamentos/${id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
      const dados = await resposta.json().catch(() => null);
      if (!resposta.ok) throw new Error(dados?.error || "Não foi possível concluir a ação.");
      router.refresh();
    } catch (causa) {
      setErro(causa instanceof Error ? causa.message : "Erro ao concluir a ação.");
    } finally {
      setEnviando(false);
    }
  }

  async function assumir() {
    const ok = await confirmar({
      titulo: "Assumir o tratamento",
      mensagem: "Você passa a ser o responsável por este cancelamento. Os demais verão que ele está com você.",
      itens: [
        { rotulo: "Caso", valor: `#${id}` },
        { rotulo: "Valor cancelado", valor: money(valorCentavos) },
      ],
      confirmarTexto: "Assumir",
    });
    if (ok) await chamar({ acao: "ASSUMIR" });
  }

  async function resolver(evento: FormEvent) {
    evento.preventDefault();
    setErro("");
    if (form.observacao.trim().length < 5) return setErro("Descreva a tratativa (mínimo de 5 caracteres).");
    const ok = await confirmar({
      titulo: "Registrar a tratativa e resolver",
      mensagem: "O cancelamento sai da fila do financeiro e fica registrado no histórico do lote.",
      itens: [
        { rotulo: "Caso", valor: `#${id}` },
        { rotulo: "Tratativa", valor: TRATATIVAS_CANCELAMENTO[form.tratativa] },
        ...(devolve ? [{ rotulo: "Valor devolvido", valor: `R$ ${form.valorDevolvido}` }] : []),
        ...(form.protocolo.trim() ? [{ rotulo: "Protocolo", valor: form.protocolo.trim() }] : []),
      ],
      confirmarTexto: "Resolver",
    });
    if (!ok) return;
    await chamar({ acao: "RESOLVER", tratativa: form.tratativa, valorDevolvido: form.valorDevolvido, protocolo: form.protocolo, observacao: form.observacao });
  }

  async function descartar(evento: FormEvent) {
    evento.preventDefault();
    setErro("");
    if (motivoDescarte.trim().length < 5) return setErro("Informe por que o registro está sendo descartado (mínimo de 5 caracteres).");
    const ok = await confirmar({
      titulo: "Descartar o registro",
      mensagem: "Use quando o cancelamento foi registrado por engano. As passagens ficam livres para um novo registro, e o descarte fica no histórico.",
      itens: [{ rotulo: "Caso", valor: `#${id}` }],
      confirmarTexto: "Descartar registro",
      cancelarTexto: "Voltar",
      tom: "perigo",
    });
    if (ok) await chamar({ acao: "DESCARTAR", motivo: motivoDescarte });
  }

  return (
    <section className="panel" id="tratamento">
      <div className="panel-head">
        <div>
          <h2>Tratamento do financeiro</h2>
          <p>Assuma o caso, decida o que fazer com o valor já recebido e registre a tratativa.</p>
        </div>
        {status === "PENDENTE" && (
          <button type="button" className="button secondary" onClick={() => void assumir()} disabled={enviando}>
            Assumir tratamento
          </button>
        )}
      </div>
      {erro && (
        <div className="notice error-notice" role="alert">
          {erro}
        </div>
      )}

      <form onSubmit={resolver} className="filter-bar" style={{ alignItems: "flex-end", flexWrap: "wrap" }}>
        <label className="filter-field">
          O que foi feito
          <select value={form.tratativa} onChange={(e) => setForm((f) => ({ ...f, tratativa: e.target.value }))} disabled={enviando}>
            {Object.entries(TRATATIVAS_CANCELAMENTO).map(([chave, rotulo]) => (
              <option key={chave} value={chave}>
                {rotulo}
              </option>
            ))}
          </select>
        </label>
        {devolve && (
          <label className="filter-field">
            Valor devolvido (R$)
            <input inputMode="decimal" value={form.valorDevolvido} onChange={(e) => setForm((f) => ({ ...f, valorDevolvido: e.target.value }))} disabled={enviando} style={{ width: 130 }} required />
          </label>
        )}
        <label className="filter-field">
          Protocolo / comprovante (opcional)
          <input value={form.protocolo} onChange={(e) => setForm((f) => ({ ...f, protocolo: e.target.value }))} disabled={enviando} maxLength={100} style={{ width: 200 }} />
        </label>
        <label className="filter-field" style={{ flex: "1 1 320px" }}>
          Descrição da tratativa
          <input value={form.observacao} onChange={(e) => setForm((f) => ({ ...f, observacao: e.target.value }))} disabled={enviando} placeholder="Ex.: estorno de R$ 35,00 no cartão final 1234, solicitado em 14/12" required minLength={5} maxLength={1000} />
        </label>
        <button type="submit" className="button primary" disabled={enviando}>
          {enviando ? "Salvando…" : "Registrar tratativa e resolver"}
        </button>
      </form>

      {podeDescartar && (
        <div style={{ marginTop: 18, paddingTop: 14, borderTop: "1px solid var(--line)" }}>
          {!descarteAberto ? (
            <button type="button" className="button secondary" onClick={() => setDescarteAberto(true)} disabled={enviando}>
              Descartar registro (feito por engano)
            </button>
          ) : (
            <form onSubmit={descartar} className="filter-bar" style={{ alignItems: "flex-end", flexWrap: "wrap" }}>
              <label className="filter-field" style={{ flex: "1 1 320px" }}>
                Por que descartar?
                <input value={motivoDescarte} onChange={(e) => setMotivoDescarte(e.target.value)} disabled={enviando} placeholder="Ex.: registrado no lote errado" required minLength={5} maxLength={1000} />
              </label>
              <button type="submit" className="button danger" disabled={enviando}>
                Descartar
              </button>
              <button type="button" className="button secondary" onClick={() => setDescarteAberto(false)} disabled={enviando}>
                Cancelar
              </button>
            </form>
          )}
        </div>
      )}
    </section>
  );
}
