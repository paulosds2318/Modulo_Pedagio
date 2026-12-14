import { FORMAS_PAGAMENTO } from "@/lib/baixa-manual";
import { BackToHome } from "@/components/back-to-home";
import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getServerSession, hasRole } from "@/lib/auth";
import { formatCpf } from "@/lib/pii";
import { formatDateTime, money, pageParam } from "@/lib/painel";
import { MOTIVOS_CANCELAMENTO_CONECTCAR, TRATATIVAS_CANCELAMENTO } from "@/lib/cancelamento-conectcar";
import { SituacaoBadge } from "@/components/cancelamento-situacao";
import { LinkPagination } from "@/components/link-pagination";
import { RefreshPageButton } from "@/components/refresh-page-button";

export const dynamic = "force-dynamic";
const PAGE_SIZE = 30;
type Params = Record<string, string | string[] | undefined>;

/** Fila do financeiro: cobranças já pagas que a ConectCar cancelou depois, para estorno, crédito ou nova cobrança. */
export default async function CancelamentosPage({ searchParams }: { searchParams: Promise<Params> }) {
  const session = await getServerSession();
  if (!session) redirect("/login?redirect=/cancelamentos");
  if (!hasRole(session, "financeiro")) redirect("/");
  const params = await searchParams;
  const page = pageParam(params, "p");
  const situacaoParam = typeof params.situacao === "string" ? params.situacao : "abertos";
  const situacao = ["abertos", "todos", "PENDENTE", "EM_TRATAMENTO", "RESOLVIDO", "DESCARTADO"].includes(situacaoParam) ? situacaoParam : "abertos";
  const motivo = typeof params.motivo === "string" && params.motivo in MOTIVOS_CANCELAMENTO_CONECTCAR ? params.motivo : "";
  const busca = typeof params.busca === "string" ? params.busca.trim().slice(0, 100) : "";

  const numero = /^#?\d{1,9}$/.test(busca) ? Number(busca.replace("#", "")) : null;
  const where = {
    ...(situacao === "todos" ? {} : situacao === "abertos" ? { status: { in: ["PENDENTE", "EM_TRATAMENTO"] } } : { status: situacao }),
    ...(motivo ? { motivo } : {}),
    ...(busca
      ? {
          OR: [
            { numeroContrato: { contains: busca, mode: "insensitive" as const } },
            { lote: { nomeCliente: { contains: busca, mode: "insensitive" as const } } },
            { lote: { cpfCliente: { contains: busca.replace(/\D/g, "") || busca } } },
            ...(numero ? [{ id: numero }, { loteId: numero }] : []),
          ],
        }
      : {}),
  };

  const [itens, total, resumo] = await Promise.all([
    db.cancelamentoConectCar.findMany({
      where,
      orderBy: [{ criadoEm: "asc" }],
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      include: { lote: { select: { nomeCliente: true, cpfCliente: true, status: true, formaPagamento: true, dataPagamento: true, valorRecebidoCentavos: true, valorFinalCentavos: true } }, _count: { select: { passagens: true } } },
    }),
    db.cancelamentoConectCar.count({ where }),
    db.cancelamentoConectCar.groupBy({ by: ["status"], _count: { _all: true }, _sum: { valorCentavos: true, valorDevolvidoCentavos: true } }),
  ]);
  const por = (status: string) => resumo.find((r) => r.status === status);
  const pendentes = por("PENDENTE");
  const emTratamento = por("EM_TRATAMENTO");
  const resolvidos = por("RESOLVIDO");

  const query = (extra: Record<string, string>) =>
    new URLSearchParams({ ...(situacao !== "abertos" ? { situacao } : {}), ...(motivo ? { motivo } : {}), ...(busca ? { busca } : {}), ...extra }).toString();

  return (
    <main className="shell dashboard-shell">
      <BackToHome />
      <header className="dashboard-heading">
        <div>
          <span className="eyebrow">Financeiro · ConectCar</span>
          <h1>Cancelamentos da ConectCar</h1>
          <p>
            Cobranças que já estavam pagas e foram canceladas depois pela ConectCar. O financeiro assume o caso, define o que fazer com o valor recebido
            (estorno, crédito, nova cobrança) e registra a tratativa. Para registrar um novo cancelamento, abra o lote pago e use o botão &quot;Registrar
            cancelamento da ConectCar&quot;.
          </p>
        </div>
        <div className="dashboard-heading-actions">
          <RefreshPageButton />
        </div>
      </header>

      <section className="dashboard-metrics dashboard-metrics-auto">
        <div className="dashboard-metric">
          <span>Aguardando o financeiro</span>
          <strong>{pendentes?._count._all ?? 0}</strong>
          <small>{money(pendentes?._sum.valorCentavos ?? 0)} a tratar</small>
        </div>
        <div className="dashboard-metric">
          <span>Em tratamento</span>
          <strong>{emTratamento?._count._all ?? 0}</strong>
          <small>{money(emTratamento?._sum.valorCentavos ?? 0)} em andamento</small>
        </div>
        <div className="dashboard-metric">
          <span>Resolvidos</span>
          <strong>{resolvidos?._count._all ?? 0}</strong>
          <small>{money(resolvidos?._sum.valorDevolvidoCentavos ?? 0)} devolvidos aos clientes</small>
        </div>
      </section>

      <section className="panel dashboard-filters">
        <form className="filter-bar" action="/cancelamentos">
          <label className="filter-field">
            Situação
            <select name="situacao" defaultValue={situacao}>
              <option value="abertos">Em aberto (aguardando e em tratamento)</option>
              <option value="PENDENTE">Aguardando o financeiro</option>
              <option value="EM_TRATAMENTO">Em tratamento</option>
              <option value="RESOLVIDO">Resolvidos</option>
              <option value="DESCARTADO">Descartados</option>
              <option value="todos">Todos</option>
            </select>
          </label>
          <label className="filter-field">
            Motivo
            <select name="motivo" defaultValue={motivo}>
              <option value="">Todos</option>
              {Object.entries(MOTIVOS_CANCELAMENTO_CONECTCAR).map(([chave, rotulo]) => (
                <option key={chave} value={chave}>
                  {rotulo}
                </option>
              ))}
            </select>
          </label>
          <label className="search-field">
            Buscar por contrato, cliente, CPF ou nº do lote
            <input name="busca" defaultValue={busca} placeholder="Ex.: CGH000005-26, Maria, 123.456.789-01, #6" />
          </label>
          <button className="button primary" type="submit">
            Filtrar
          </button>
          {(busca || motivo || situacao !== "abertos") && (
            <Link className="button secondary" href="/cancelamentos">
              Limpar
            </Link>
          )}
        </form>
      </section>

      <section className="panel dashboard-recent">
        <div className="table-wrap">
          <table className="dashboard-table">
            <thead>
              <tr>
                <th>Caso</th>
                <th>Cliente</th>
                <th>Motivo informado</th>
                <th>Pagamento do cliente</th>
                <th>Valor cancelado</th>
                <th>Situação</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {itens.map((c) => (
                <tr key={c.id}>
                  <td className="strong" style={{ minWidth: 170, maxWidth: 190, whiteSpace: "normal" }}>
                    #{c.id}
                    <span className="subcell">
                      <Link href={`/lotes/${c.loteId}`}>Lote #{c.loteId}</Link> · {c.numeroContrato}
                    </span>
                    <span className="subcell" style={{ fontWeight: 400, overflowWrap: "anywhere" }}>
                      {c.origem === "CORAL" ? "Coral (automático)" : c.registradoPor || "—"} · {formatDateTime(c.criadoEm)}
                    </span>
                  </td>
                  <td>
                    {c.lote.nomeCliente || "—"}
                    <span className="subcell">CPF {formatCpf(c.lote.cpfCliente) ?? c.lote.cpfCliente}</span>
                  </td>
                  <td style={{ minWidth: 170, maxWidth: 220, whiteSpace: "normal", overflowWrap: "anywhere" }}>
                    {MOTIVOS_CANCELAMENTO_CONECTCAR[c.motivo] ?? c.motivo}
                    <span className="subcell" title={c.detalhe}>
                      {c.detalhe.length > 90 ? `${c.detalhe.slice(0, 90)}…` : c.detalhe}
                    </span>
                  </td>
                  <td style={{ maxWidth: 190, whiteSpace: "normal" }}>
                    <span className="nav-badge" style={{ fontSize: 11, padding: "3px 10px", background: "var(--foco-green-light)", color: "var(--foco-green)", border: "1px solid var(--foco-green-border)", whiteSpace: "nowrap" }}>Pago pelo cliente</span>
                    <span className="subcell">
                      {money(c.lote.valorRecebidoCentavos ?? c.lote.valorFinalCentavos)}
                      {c.lote.formaPagamento ? ` · ${FORMAS_PAGAMENTO[c.lote.formaPagamento] ?? c.lote.formaPagamento}` : ""}
                      {c.lote.dataPagamento ? ` · ${c.lote.dataPagamento.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}` : ""}
                    </span>
                  </td>
                  <td className="strong" style={{ maxWidth: 150, whiteSpace: "normal" }}>
                    {money(c.valorCentavos)}
                    <span className="subcell">
                      {c._count.passagens} passagem(ns) · cancelado em {c.canceladoEm.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}
                    </span>
                  </td>
                  <td>
                    <SituacaoBadge status={c.status} />
                    <span className="subcell">
                      {c.status === "RESOLVIDO" && c.tratativa ? TRATATIVAS_CANCELAMENTO[c.tratativa] : c.responsavel ? `Com ${c.responsavel}` : ""}
                    </span>
                  </td>
                  <td>
                    <Link href={`/cancelamentos/${c.id}`}>{c.status === "PENDENTE" || c.status === "EM_TRATAMENTO" ? "Tratar →" : "Ver →"}</Link>
                  </td>
                </tr>
              ))}
              {!itens.length && (
                <tr>
                  <td className="empty" colSpan={7}>
                    {busca || motivo || situacao !== "abertos" ? "Nenhum cancelamento encontrado com esses filtros." : "Nenhum cancelamento em aberto. O financeiro está em dia."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <LinkPagination page={page} total={total} pageSize={PAGE_SIZE} href={(p) => `/cancelamentos?${query(p > 1 ? { p: String(p) } : {})}`} />
      </section>
    </main>
  );
}
