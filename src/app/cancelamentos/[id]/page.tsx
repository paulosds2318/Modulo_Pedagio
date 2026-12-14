import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getServerSession, hasRole } from "@/lib/auth";
import { formatCpf, formatPhone } from "@/lib/pii";
import { formatDateTime, money } from "@/lib/painel";
import { FORMAS_PAGAMENTO } from "@/lib/baixa-manual";
import { MOTIVOS_CANCELAMENTO_CONECTCAR, TRATATIVAS_CANCELAMENTO } from "@/lib/cancelamento-conectcar";
import { CancelamentoAcoes } from "@/components/cancelamento-acoes";
import { SituacaoBadge } from "@/components/cancelamento-situacao";

export const dynamic = "force-dynamic";

const ACOES_EVENTO: Record<string, string> = { REGISTRADO: "Registrado", ASSUMIDO: "Assumido", RESOLVIDO: "Resolvido", DESCARTADO: "Descartado" };

/** Tratamento de um cancelamento da ConectCar pelo financeiro. */
export default async function CancelamentoDetalhePage({ params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession();
  const { id: idTexto } = await params;
  if (!session) redirect(`/login?redirect=/cancelamentos/${idTexto}`);
  if (!hasRole(session, "financeiro")) redirect("/");
  const id = Number(idTexto);
  if (!Number.isSafeInteger(id) || id <= 0) notFound();

  const c = await db.cancelamentoConectCar.findUnique({
    where: { id },
    include: {
      lote: true,
      passagens: { include: { passagem: true } },
      eventos: { orderBy: { quando: "asc" } },
    },
  });
  if (!c) notFound();
  const lote = c.lote;
  const aberto = c.status === "PENDENTE" || c.status === "EM_TRATAMENTO";

  return (
    <main className="shell">
      <div className="backline">
        <Link href="/cancelamentos">← Voltar para a fila do financeiro</Link>
        <span>/</span>
        <span>Cancelamento #{c.id}</span>
        <Link href="/" style={{ marginLeft: "auto" }}>
          Tela inicial
        </Link>
      </div>

      <header className="page-heading">
        <div className="page-heading-left">
          <span className="eyebrow">Contrato Coral: {c.numeroContrato}</span>
          <h1>Cancelamento #{c.id} · Lote #{c.loteId}</h1>
          <p>
            Cliente: <span className="strong">{lote.nomeCliente || "Nome não disponível"}</span>
            {" · "}CPF: <span className="strong">{formatCpf(lote.cpfCliente) ?? lote.cpfCliente}</span>
            {" · "}Telefone: <span className="strong">{lote.telefoneContato ? formatPhone(lote.telefoneContato) ?? lote.telefoneContato : "não disponível"}</span>
            {" · "}E-mail: <span className="strong">{lote.emailCliente || "não disponível"}</span>
          </p>
          <p>
            <SituacaoBadge status={c.status} />
            {c.responsavel && <> · Responsável: <span className="strong">{c.responsavel}</span></>}
          </p>
        </div>
        <div className="page-heading-actions">
          <Link className="button secondary" href={`/lotes/${c.loteId}`}>
            Abrir o lote →
          </Link>
        </div>
      </header>

      <section className="panel">
        <div className="panel-head">
          <div>
            <h2>O que aconteceu</h2>
            <p>Cobrança paga pelo cliente que a ConectCar cancelou depois.</p>
          </div>
        </div>
        <dl style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "14px 24px", margin: 0 }}>
          <div>
            <dt style={{ color: "var(--muted)", fontSize: 12, fontWeight: 700 }}>Motivo</dt>
            <dd style={{ margin: 0, fontWeight: 700 }}>{MOTIVOS_CANCELAMENTO_CONECTCAR[c.motivo] ?? c.motivo}</dd>
          </div>
          <div>
            <dt style={{ color: "var(--muted)", fontSize: 12, fontWeight: 700 }}>Valor cancelado</dt>
            <dd style={{ margin: 0, fontWeight: 800, fontSize: 20 }}>{money(c.valorCentavos)}</dd>
          </div>
          <div>
            <dt style={{ color: "var(--muted)", fontSize: 12, fontWeight: 700 }}>Cancelado pela ConectCar em</dt>
            <dd style={{ margin: 0, fontWeight: 700 }}>{c.canceladoEm.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}</dd>
          </div>
          <div>
            <dt style={{ color: "var(--muted)", fontSize: 12, fontWeight: 700 }}>Registrado por</dt>
            <dd style={{ margin: 0, fontWeight: 700 }}>
              {c.origem === "CORAL" ? "Coral (automático)" : c.registradoPor || "—"}
              <span style={{ display: "block", fontWeight: 400, color: "var(--muted)", fontSize: 12 }}>{formatDateTime(c.criadoEm)}</span>
            </dd>
          </div>
          <div>
            <dt style={{ color: "var(--muted)", fontSize: 12, fontWeight: 700 }}>Pagamento do lote</dt>
            <dd style={{ margin: 0, fontWeight: 700 }}>
              {lote.valorRecebidoCentavos != null ? money(lote.valorRecebidoCentavos) : money(lote.valorFinalCentavos)}
              <span style={{ display: "block", fontWeight: 400, color: "var(--muted)", fontSize: 12 }}>
                {lote.formaPagamento ? FORMAS_PAGAMENTO[lote.formaPagamento] ?? lote.formaPagamento : "Pagamento por link"}
                {lote.dataPagamento ? ` · ${lote.dataPagamento.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}` : ""}
              </span>
            </dd>
          </div>
        </dl>
        <div style={{ marginTop: 16 }}>
          <div style={{ color: "var(--muted)", fontSize: 12, fontWeight: 700 }}>Descrição informada pela ConectCar</div>
          <p style={{ margin: "4px 0 0", whiteSpace: "pre-wrap" }}>{c.detalhe}</p>
        </div>
      </section>

      <section className="panel">
        <div className="panel-head">
          <div>
            <h2>Passagens canceladas</h2>
            <p>{c.passagens.length} passagem(ns), somando {money(c.valorCentavos)} (sem a taxa do lote).</p>
          </div>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>ID</th>
                <th>Data e Hora</th>
                <th>Veículo (Placa)</th>
                <th>Praça</th>
                <th>Rodovia</th>
                <th>Valor</th>
              </tr>
            </thead>
            <tbody>
              {c.passagens.map(({ passagem: p }) => (
                <tr key={p.id}>
                  <td className="strong" style={{ fontFamily: "monospace" }}>
                    #{p.id}
                  </td>
                  <td>{p.dataHora.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}</td>
                  <td style={{ fontFamily: "monospace" }}>{p.placa}</td>
                  <td className="strong">{p.praca}</td>
                  <td>{p.rodovia}</td>
                  <td className="strong">{money(p.valorCentavos)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {c.status === "RESOLVIDO" && (
        <section className="panel">
          <div className="panel-head">
            <div>
              <h2>Tratativa registrada</h2>
              <p>
                Resolvido por {c.resolvidoPor ?? "—"}
                {c.resolvidoEm ? ` em ${formatDateTime(c.resolvidoEm)}` : ""}.
              </p>
            </div>
          </div>
          <p style={{ margin: "0 0 6px" }}>
            <span className="strong">{c.tratativa ? TRATATIVAS_CANCELAMENTO[c.tratativa] : "—"}</span>
            {c.valorDevolvidoCentavos ? <> · Valor devolvido: <span className="strong">{money(c.valorDevolvidoCentavos)}</span></> : null}
            {c.protocolo ? <> · Protocolo: <span className="strong">{c.protocolo}</span></> : null}
          </p>
          <p style={{ margin: 0, whiteSpace: "pre-wrap" }}>{c.tratativaObservacao}</p>
        </section>
      )}

      {aberto && <CancelamentoAcoes id={c.id} status={c.status} valorCentavos={c.valorCentavos} podeDescartar={hasRole(session, "admin")} />}

      <section className="panel">
        <div className="panel-head">
          <div>
            <h2>Histórico</h2>
            <p>Quem fez o quê neste caso.</p>
          </div>
        </div>
        <div className="event-list">
          {c.eventos.map((e) => (
            <article className="event" key={e.id}>
              <div>
                <strong>{ACOES_EVENTO[e.acao] ?? e.acao}</strong>
                <span>{e.usuario ?? "Sistema"}</span>
                {e.detalhe && <small>{e.detalhe}</small>}
              </div>
              <time>{e.quando.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}</time>
            </article>
          ))}
        </div>
      </section>
    </main>
  );
}
