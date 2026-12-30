"use client";
import { rotuloStatusLote } from "@/lib/status-lote";
import { rotuloAcao, rotuloEntrega, rotuloResultado } from "@/lib/rotulos-log";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { useSession } from "@/lib/auth-client";
import { useConfirm } from "@/components/confirm-provider";
import { CancelamentoConectcarSecao, type CancelamentoDoLote } from "@/components/cancelamento-conectcar-secao";
import { STATUS_ATIVOS } from "@/lib/cancelamento-conectcar";
import { FORMAS_BAIXA_MANUAL, FORMAS_PAGAMENTO, STATUS_PERMITEM_BAIXA, reaisParaCentavos } from "@/lib/baixa-manual";
import { MOTIVOS_CANCELAMENTO, STATUS_PERMITEM_CANCELAMENTO } from "@/lib/cancelamento";
import { formatCpf, formatPhone } from "@/lib/pii";
import { PRAZOS_PADRAO, rotuloEtapa, type PrazosRegua } from "@/lib/regua-config";
import { STATUS_LOTE_COBRAVEL, valorDoLink } from "@/lib/links-pagamento";
type Entry = {
  id: number;
  etapa: string;
  acao: string;
  canal: string;
  resultado: string;
  detalhesResposta: string | null;
  dataHora: string;
};
type Lot = {
  id: number;
  numeroContrato: string;
  cpfCliente: string;
  nomeCliente: string | null;
  telefoneContato: string | null;
  emailCliente: string | null;
  telefoneCliente: string | null;
  quantidadePassagens: number;
  valorTotalCentavos: number;
  taxaCentavos: number;
  valorFinalCentavos: number;
  status: string;
  etapaRegua: string;
  adyenLinkId: string | null;
  adyenPaymentUrl: string | null;
  linkExpiraEm: string | null;
  dataCriacao: string;
  dataPagamento: string | null;
  formaPagamento: string | null;
  valorRecebidoCentavos: number | null;
  valorPagoCentavos: number;
  coralReguaDados: string | null;
  cancelamentosConectcar: CancelamentoDoLote[];
  coralStatusEm: string | null;
  reguaExecutor?: "coral" | "modulo";
  baixaManual: boolean;
  baixaObservacao: string | null;
  baixaPor: string | null;
  canceladoEm: string | null;
  cancelamentoMotivo: string | null;
  cancelamentoObservacao: string | null;
  canceladoPor: string | null;
  passagens: {
    id: number;
    placa: string;
    praca: string;
    rodovia: string;
    dataHora: string;
    valorCentavos: number;
    statusPagamento: string;
  }[];
  links: {
    id: number;
    valorCentavos: number;
    url: string;
    status: string;
    origem: string;
    criadoPor: string | null;
    criadoEm: string;
    expiraEm: string;
    pagoEm: string | null;
    passagens: { passagemId: number }[];
  }[];
  logs: Entry[];
};
type ReguaCoralVista = {
  etapaTexto: string | null;
  proximaEtapa: string | null;
  proximaEm: string | null;
  encerradaMotivo: string | null;
  comunicacoes: { etapa: string | null; template: number | null; canal: string | null; enviadoEm: string | null; entrega: string | null }[];
  debito: { resultado: string | null; em: string | null } | null;
};
function parseReguaCoral(json: string | null): ReguaCoralVista | null {
  if (!json) return null;
  try {
    const r = JSON.parse(json) as ReguaCoralVista;
    return r && typeof r === "object" ? { ...r, comunicacoes: Array.isArray(r.comunicacoes) ? r.comunicacoes : [] } : null;
  } catch {
    return null;
  }
}
const MOTIVO_ENCERRAMENTO: Record<string, string> = { PAGO: "Pago", EXTRAJUDICIAL: "Cobrança extrajudicial", CANCELADO: "Cancelado" };
const quando = (iso: string | null) => (iso ? new Date(iso).toLocaleString("pt-BR") : "—");
const STATUS_LINK: Record<string, string> = { ATIVO: "Ativo", PAGO: "Pago", CANCELADO: "Cancelado" };
const ORIGEM_LINK: Record<string, string> = { REGUA: "Régua", MANUAL: "Manual", LOTE: "Cobrança em lote" };
const money = (c: number) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(
    c / 100
  );
/** Etapas da régua com os dias configurados em /configuracoes/regua. */
const buildStages = (prazos: PrazosRegua) => [
  { key: "D0", label: "D+0: Cobrança inicial", desc: `Link de pagamento de ${prazos.validadeLinkHoras} h e template 1 (WhatsApp e e-mail)` },
  { key: "D5", label: `${rotuloEtapa("D5", prazos)}: 1ª Tentativa no Cartão`, desc: "Link vencido sem pagamento: débito no cartão. Aprovado: template 2. Recusado: novo link e template 3" },
  { key: "D7", label: `${rotuloEtapa("D7", prazos)}: Última Cobrança`, desc: "Novo link de pagamento e template 4" },
  { key: "D10", label: `${rotuloEtapa("D10", prazos)}: 2ª Tentativa no Cartão`, desc: "Aprovado: template 5. Recusado: template 6 (extrajudicial) e tratamento manual" },
];
export function LotDetailPage() {
  const params = useParams<{ id: string }>();
  const { data: session } = useSession();
  const confirmar = useConfirm();
  const role = (session?.user as { role?: string } | undefined)?.role;
  const isAdmin = role === "admin" || role === "master";
  const [baixaAberta, setBaixaAberta] = useState(false);
  const [salvandoBaixa, setSalvandoBaixa] = useState(false);
  const [baixaErro, setBaixaErro] = useState("");
  const [baixa, setBaixa] = useState({ forma: "PIX", dataPagamento: "", valor: "", observacao: "" });
  const [cancelAberto, setCancelAberto] = useState(false);
  const [cancelando, setCancelando] = useState(false);
  const [cancelErro, setCancelErro] = useState("");
  const [cancelamento, setCancelamento] = useState({ motivo: "CONTESTACAO", observacao: "" });
  const [lot, setLot] = useState<Lot | null>(null);
  const [prazos, setPrazos] = useState<PrazosRegua>(PRAZOS_PADRAO);
  const stages = buildStages(prazos);
  useEffect(() => {
    fetch("/api/configuracoes/regua", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((cfg) => cfg && setPrazos(cfg))
      .catch(() => undefined);
  }, []);
  const [error, setError] = useState("");
  const [queryingAdyen, setQueryingAdyen] = useState(false);
  const [queryMessage, setQueryMessage] = useState("");
  const [desmarcadas, setDesmarcadas] = useState<number[]>([]);
  const [gerandoLink, setGerandoLink] = useState(false);
  const [linkErro, setLinkErro] = useState("");
  const [copiado, setCopiado] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  async function reload() {
    const response = await fetch(`/api/lotes/${params.id}`);
    const data = await response.json().catch(() => null);
    if (!response.ok) throw new Error(data?.error || "Erro ao carregar detalhes do lote.");
    setLot(data);
  }
  useEffect(() => {
    let cancelled = false;

    async function loadLot() {
      try {
        const response = await fetch(`/api/lotes/${params.id}`);
        let data;
        try {
          data = await response.json();
        } catch {
          throw new Error(`Servidor retornou status ${response.status} (${response.statusText})`);
        }
        if (!response.ok) throw new Error(data?.error || "Erro ao carregar detalhes do lote.");
        if (!cancelled) {
          setLot(data);
          // Veio pelo link "Dar baixa →" (#baixa): abre o formulário já preenchido.
          if (window.location.hash === "#baixa" && ["EM_REGUA", "INADIMPLENTE"].includes(data.status)) {
            const hoje = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
            setBaixa({ forma: "PIX", dataPagamento: hoje, valor: (data.valorFinalCentavos / 100).toFixed(2).replace(".", ","), observacao: "" });
            setBaixaAberta(true);
          }
        }
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : "Erro ao carregar detalhes do lote.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void loadLot();
    return () => {
      cancelled = true;
    };
  }, [params.id]);
  function abrirBaixa() {
    if (!lot) return;
    const hoje = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
    setBaixa({ forma: "PIX", dataPagamento: hoje, valor: (lot.valorFinalCentavos / 100).toFixed(2).replace(".", ","), observacao: "" });
    setBaixaErro("");
    setCancelAberto(false);
    setBaixaAberta(true);
    window.setTimeout(() => document.getElementById("baixa")?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
  }

  async function registrarBaixa(event: FormEvent) {
    event.preventDefault();
    if (!lot) return;
    setBaixaErro("");
    const centavos = reaisParaCentavos(baixa.valor);
    if (centavos === null || centavos <= 0) return setBaixaErro("Informe o valor recebido, por exemplo 13,21.");
    const diferenca = centavos - lot.valorFinalCentavos;
    const ok = await confirmar({
      titulo: "Registrar baixa manual",
      mensagem: "O lote será marcado como pago e a régua de cobrança será encerrada.",
      itens: [
        { rotulo: "Lote", valor: `#${lot.id} · ${lot.numeroContrato}` },
        { rotulo: "Forma de pagamento", valor: FORMAS_BAIXA_MANUAL[baixa.forma] ?? baixa.forma },
        { rotulo: "Valor devido", valor: money(lot.valorFinalCentavos) },
        { rotulo: "Valor recebido", valor: money(centavos) },
      ],
      aviso: diferenca !== 0 ? `O valor recebido é ${diferenca < 0 ? "menor" : "maior"} que o devido em ${money(Math.abs(diferenca))}.` : undefined,
      confirmarTexto: "Registrar baixa",
    });
    if (!ok) return;
    setSalvandoBaixa(true);
    try {
      const response = await fetch(`/api/lotes/${params.id}/baixa-manual`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ forma: baixa.forma, dataPagamento: baixa.dataPagamento, valorRecebidoCentavos: centavos, observacao: baixa.observacao }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(data?.error || "Não foi possível registrar a baixa.");
      await reload();
      setBaixaAberta(false);
      setQueryMessage("Baixa manual registrada. O lote está pago e a régua de cobrança foi encerrada.");
    } catch (cause) {
      setBaixaErro(cause instanceof Error ? cause.message : "Erro ao registrar a baixa.");
    } finally {
      setSalvandoBaixa(false);
    }
  }

  async function gerarLink(passagemIds: number[] | undefined) {
    if (!lot) return;
    const aberta = lot.passagens.filter((p) => p.statusPagamento !== "PAGA");
    const escolhidas = passagemIds ? aberta.filter((p) => passagemIds.includes(p.id)) : aberta;
    const valor = valorDoLink(escolhidas, escolhidas.length === aberta.length, lot.taxaCentavos);
    const descricao = escolhidas.length === aberta.length ? "todas as passagens em aberto" : `${escolhidas.length} de ${aberta.length} passagens (${escolhidas.map((p) => `#${p.id}`).join(", ")})`;
    const ok = await confirmar({
      titulo: "Gerar link de pagamento",
      mensagem: "O link é criado no Coral e fica registrado no histórico do lote.",
      itens: [
        { rotulo: "Lote", valor: `#${lot.id} · ${lot.numeroContrato}` },
        { rotulo: "Passagens", valor: descricao },
        { rotulo: "Valor do link", valor: money(valor) },
      ],
      confirmarTexto: "Gerar link",
    });
    if (!ok) return;
    setGerandoLink(true);
    setLinkErro("");
    try {
      const response = await fetch("/api/links", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ loteId: lot.id, ...(passagemIds ? { passagemIds } : {}) }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(data?.error || "Não foi possível gerar o link.");
      setDesmarcadas([]);
      await reload();
      setQueryMessage(`Link ${data.id} gerado (${money(data.valorCentavos)}). Copie e envie ao cliente; quando for pago, o status do lote atualiza sozinho.`);
    } catch (cause) {
      setLinkErro(cause instanceof Error ? cause.message : "Erro ao gerar o link.");
    } finally {
      setGerandoLink(false);
    }
  }

  async function copiarLink(id: number, url: string) {
    try {
      await navigator.clipboard.writeText(url);
      setCopiado(id);
      window.setTimeout(() => setCopiado((atual) => (atual === id ? null : atual)), 2000);
    } catch {
      setLinkErro("Não foi possível copiar. Abra o link e copie o endereço pelo navegador.");
    }
  }

  function abrirCancelamento() {
    setCancelamento({ motivo: "CONTESTACAO", observacao: "" });
    setCancelErro("");
    setBaixaAberta(false);
    setCancelAberto(true);
    window.setTimeout(() => document.getElementById("cancelar")?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
  }

  async function cancelarLote(event: FormEvent) {
    event.preventDefault();
    if (!lot) return;
    setCancelErro("");
    if (cancelamento.observacao.trim().length < 5) return setCancelErro("Explique o cancelamento na observação.");
    const ok = await confirmar({
      titulo: "Cancelar o lote",
      mensagem: "A régua de cobrança será encerrada e o lote não poderá ser reativado.",
      itens: [
        { rotulo: "Lote", valor: `#${lot.id} · ${lot.numeroContrato}` },
        { rotulo: "Valor", valor: money(lot.valorFinalCentavos) },
      ],
      confirmarTexto: "Cancelar lote",
      cancelarTexto: "Voltar",
      tom: "perigo",
    });
    if (!ok) return;
    setCancelando(true);
    try {
      const response = await fetch(`/api/lotes/${params.id}/cancelar`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(cancelamento),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(data?.error || "Não foi possível cancelar o lote.");
      await reload();
      setCancelAberto(false);
      setQueryMessage("Lote cancelado. A régua de cobrança foi encerrada.");
    } catch (cause) {
      setCancelErro(cause instanceof Error ? cause.message : "Erro ao cancelar o lote.");
    } finally {
      setCancelando(false);
    }
  }

  async function refreshLot() {
    if (!lot) return;
    setQueryingAdyen(true);
    setError("");
    setQueryMessage("Atualizando dados do lote...");
    try {
      const response = await fetch(`/api/lotes/${params.id}`);
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(data?.error || "Erro ao atualizar os detalhes do lote.");
      if (!data || typeof data !== "object" || !Array.isArray(data.logs) || !Array.isArray(data.passagens)) {
        throw new Error("O servidor retornou dados inv\u00e1lidos para os detalhes do lote.");
      }

      const hasChanges = JSON.stringify(lot) !== JSON.stringify(data);
      setLot(data);
      setQueryMessage(
        hasChanges
          ? "Os dados do lote foram atualizados."
          : data.adyenLinkId
            ? "Nenhuma altera\u00e7\u00e3o encontrada. Os dados do lote j\u00e1 est\u00e3o atualizados."
            : "Nenhuma altera\u00e7\u00e3o encontrada. Os dados est\u00e3o atualizados; o link Adyen ainda n\u00e3o foi configurado."
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Erro ao atualizar os detalhes do lote.");
    } finally {
      setQueryingAdyen(false);
    }
  }
  async function queryAdyen() {
    if (!lot) return;
    const previousStatus = lot.status;
    if (!(await confirmar({ titulo: "Consultar pagamento no Coral", mensagem: "O Coral informa se os links do lote foram pagos e em que etapa da régua a cobrança está. Se estiver pago, o lote será baixado.", itens: [{ rotulo: "Lote", valor: `#${lot.id} · ${lot.numeroContrato}` }], confirmarTexto: "Consultar" }))) return;
    setQueryingAdyen(true);
    setError("");
    setQueryMessage("Consultando o pagamento no Coral...");
    try {
      const response = await fetch(`/api/lotes/${params.id}/consultar-pagamento`, {
        method: "POST",
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(data?.error || "Falha ao consultar o Coral.");
      if (!data || typeof data.statusLote !== "string") {
        throw new Error("A resposta da consulta veio incompleta. Tente novamente.");
      }
      if (data.statusLote !== previousStatus) {
        setQueryMessage(data.statusLote === "PAGO" ? "O Coral confirmou o pagamento. O lote foi atualizado para Pago." : `O lote foi atualizado: ${data.statusLote.replaceAll("_", " ")}.`);
      } else if (data.parciais > 0) {
        setQueryMessage("O Coral confirmou o pagamento de parte das passagens. O lote segue em aberto com o restante.");
      } else {
        setQueryMessage(`Sem atualizações: o lote permanece ${data.statusLote.replaceAll("_", " ")}. ${data.consultados ? "O Coral não registra pagamento nos links." : "Não há link em aberto para consultar."}`);
      }
      await reload();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Falha ao consultar o Coral.");
    } finally {
      setQueryingAdyen(false);
    }
  }
  async function atualizarContato() {
    if (!lot) return;
    if (!(await confirmar({ titulo: "Atualizar dados do cliente", mensagem: "O Coral informa o cadastro atual do cliente. Nome, telefone e e-mail deste lote serão atualizados com o que estiver lá hoje.", itens: [{ rotulo: "Lote", valor: `#${lot.id} · ${lot.numeroContrato}` }], confirmarTexto: "Atualizar" }))) return;
    setQueryingAdyen(true);
    setError("");
    setQueryMessage("Consultando o cadastro do cliente no Coral...");
    try {
      const response = await fetch(`/api/lotes/${params.id}/atualizar-contato`, { method: "POST" });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(data?.error || "Falha ao consultar o Coral.");
      const campos: string[] = Array.isArray(data?.campos) ? data.campos : [];
      if (campos.length) setQueryMessage(`O cadastro do cliente mudou no Coral (${campos.join(", ").toLowerCase()}). Os dados do lote foram atualizados.`);
      else if (data?.lotesAtualizados > 0) setQueryMessage("Os dados do cliente deste lote foram atualizados.");
      else if (data?.lotesConsultados > 0) setQueryMessage("Os dados do cliente já estão iguais ao cadastro atual do Coral.");
      else setQueryMessage("O Coral não devolveu passagens deste contrato; os dados do cliente ficaram como estavam.");
      await reload();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Falha ao consultar o Coral.");
    } finally {
      setQueryingAdyen(false);
    }
  }
  if (loading && !lot) {
    return (
      <main className="shell">
        <p style={{ color: "var(--muted)", padding: "40px 0" }}>Carregando dados do lote #{params.id}…</p>
      </main>
    );
  }
  if (!lot) {
    return (
      <main className="shell">
        <div className="notice error-notice">
          {error || `Lote #${params.id} não foi encontrado.`}
        </div>
        <Link href="/lotes" className="button secondary">
          ← Voltar para a lista de lotes
        </Link>
      </main>
    );
  }
  const logStages = new Set(lot.logs.map((x) => x.etapa));
  const canQueryAdyen = Boolean((lot.adyenLinkId || lot.links.length > 0) && STATUS_LOTE_COBRAVEL.includes(lot.status));
  const reguaCoral = parseReguaCoral(lot.coralReguaDados);
  const podeRegistrarCancelamento = isAdmin || role === "financeiro";
  const cancelamentosAtivos = (lot.cancelamentosConectcar ?? []).filter((c) => STATUS_ATIVOS.includes(c.status));
  const cancelamentosAbertos = cancelamentosAtivos.filter((c) => c.status !== "RESOLVIDO");
  const passagensCanceladas = new Set(cancelamentosAtivos.flatMap((c) => c.passagens.map((p) => p.passagemId)));
  const podeGerarLink = isAdmin && STATUS_LOTE_COBRAVEL.includes(lot.status);
  const abertas = lot.passagens.filter((p) => p.statusPagamento !== "PAGA" && lot.status !== "PAGO");
  const selecionadas = abertas.filter((p) => !desmarcadas.includes(p.id));
  const cobreTudo = selecionadas.length === abertas.length;
  const valorSelecionado = valorDoLink(selecionadas, cobreTudo, lot.taxaCentavos);
  const varias = lot.passagens.length > 1;
  const valorTotalAberto = valorDoLink(abertas, true, lot.taxaCentavos);
  const podeDarBaixa = isAdmin && STATUS_PERMITEM_BAIXA.includes(lot.status);
  const inadimplente = lot.status === "INADIMPLENTE";
  const podeCancelar = isAdmin && STATUS_PERMITEM_CANCELAMENTO.includes(lot.status);
  return (
    <main className="shell">
      <div className="backline">
        <Link href="/lotes">← Voltar para Lotes</Link>
        <span>/</span>
        <span>Lote #{lot.id}</span>
      </div>
      <header className="page-heading">
        <div className="page-heading-left">
          <span className="eyebrow">Contrato Coral: {lot.numeroContrato}</span>
          <h1>Lote #{lot.id} de Pedágios</h1>
          <p>
            Cliente: <span className="strong">{lot.nomeCliente || "Nome não disponível no Coral"}</span>
            {" · "}CPF: <span className="strong">{formatCpf(lot.cpfCliente)}</span>
            {" · "}Telefone: <span className="strong">{lot.telefoneContato ? formatPhone(lot.telefoneContato) : "não disponível"}</span>
            {" · "}E-mail: <span className="strong">{lot.emailCliente || "não disponível"}</span>
          </p>
          <p>
            Gerado em {new Date(lot.dataCriacao).toLocaleString("pt-BR")} · {lot.quantidadePassagens} passagem(ns) vinculada(s)
            {lot.dataPagamento && ` · Pago em ${new Date(lot.dataPagamento).toLocaleString("pt-BR")}`}
          </p>
          {lot.status === "PAGO" && lot.formaPagamento && (
            <p>
              Pagamento: <span className="strong">{FORMAS_PAGAMENTO[lot.formaPagamento] ?? lot.formaPagamento}</span>
              {lot.baixaManual && " · baixa manual"}
              {lot.valorRecebidoCentavos != null && (
                <>
                  {" · "}Recebido: <span className="strong">{money(lot.valorRecebidoCentavos)}</span>
                  {lot.valorRecebidoCentavos !== lot.valorFinalCentavos &&
                    ` (${lot.valorRecebidoCentavos < lot.valorFinalCentavos ? "desconto" : "acréscimo"} de ${money(Math.abs(lot.valorFinalCentavos - lot.valorRecebidoCentavos))})`}
                </>
              )}
              {lot.baixaPor && ` · por ${lot.baixaPor}`}
            </p>
          )}
          {lot.status === "CANCELADO" && (
            <p>
              Cancelado{lot.canceladoEm && ` em ${new Date(lot.canceladoEm).toLocaleString("pt-BR")}`}
              {lot.canceladoPor && ` por ${lot.canceladoPor}`}
              {lot.cancelamentoMotivo && (
                <>
                  {" · "}Motivo: <span className="strong">{MOTIVOS_CANCELAMENTO[lot.cancelamentoMotivo] ?? lot.cancelamentoMotivo}</span>
                </>
              )}
              {lot.cancelamentoObservacao && ` · ${lot.cancelamentoObservacao}`}
            </p>
          )}
        </div>
        <div className="page-heading-actions">
            <button
              className="button secondary refresh-icon-button"
              type="button"
              aria-label={queryingAdyen ? "Atualizando lote" : canQueryAdyen ? "Consultar pagamento no Coral" : "Atualizar detalhes do lote"}
              title={queryingAdyen ? "Atualizando lote" : canQueryAdyen ? "Consultar pagamento no Coral" : "Atualizar detalhes do lote"}
              disabled={queryingAdyen}
              onClick={() => void (canQueryAdyen ? queryAdyen() : refreshLot())}
            >
              <svg className={queryingAdyen ? "spin" : ""} width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path d="M20 7v5h-5M4 17v-5h5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                <path d="M5.6 9a7 7 0 0 1 11.55-2L20 12M4 12l2.85 5a7 7 0 0 0 11.55-2" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
          {STATUS_LOTE_COBRAVEL.includes(lot.status) && (
            <button type="button" className="button secondary" disabled={queryingAdyen} onClick={() => void atualizarContato()}>
              Atualizar dados do cliente
            </button>
          )}
          {podeDarBaixa && (
            <button type="button" className={`button ${inadimplente ? "primary" : "secondary"}`} onClick={abrirBaixa}>
              Registrar baixa manual
            </button>
          )}
          {podeCancelar && (
            <button type="button" className="button secondary" onClick={abrirCancelamento}>
              Cancelar lote
            </button>
          )}
          <span className={`status status-${lot.status.toLowerCase()}`}>
            {rotuloStatusLote(lot.status)}
            {lot.baixaManual ? " (manual)" : ""}
          </span>
        </div>
      </header>

      {error && <div className="notice error-notice" role="alert">{error}</div>}
      {queryMessage && <div className="notice" role="status">{queryMessage}</div>}
      {cancelamentosAbertos.length > 0 && (
        <div className="notice error-notice" role="status">
          A ConectCar cancelou cobrança já paga deste lote ({cancelamentosAbertos.length} caso(s) em tratamento no financeiro).{" "}
          <a href="#cancelamento-conectcar" style={{ fontWeight: 700 }}>
            Ver cancelamentos
          </a>
        </div>
      )}
      {inadimplente && !baixaAberta && (
        <div className="notice error-notice" role="status">
          Régua encerrada sem pagamento. Se o cliente pagou por outro meio (PIX, depósito, acordo), registre a baixa manual
          {isAdmin ? "." : " (somente administradores)."}
        </div>
      )}
      {baixaAberta && podeDarBaixa && (
        <section className="panel" id="baixa">
          <div className="panel-head">
            <div>
              <h2>Registrar baixa manual</h2>
              <p>
                Use quando o cliente pagou fora do link ou do cartão. O lote vira Pago, a régua para e as tarefas pendentes são canceladas.
                Fica registrado no histórico e na auditoria.
              </p>
            </div>
          </div>
          {baixaErro && <div className="notice error-notice" role="alert">{baixaErro}</div>}
          <form onSubmit={registrarBaixa} className="filter-bar" style={{ alignItems: "flex-end", flexWrap: "wrap" }}>
            <label className="filter-field">
              Forma de pagamento
              <select value={baixa.forma} onChange={(e) => setBaixa((b) => ({ ...b, forma: e.target.value }))} disabled={salvandoBaixa}>
                {Object.entries(FORMAS_BAIXA_MANUAL).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label className="filter-field">
              Data do pagamento
              <input type="date" required value={baixa.dataPagamento} onChange={(e) => setBaixa((b) => ({ ...b, dataPagamento: e.target.value }))} disabled={salvandoBaixa} />
            </label>
            <label className="filter-field">
              Valor recebido (R$)
              <input inputMode="decimal" required value={baixa.valor} onChange={(e) => setBaixa((b) => ({ ...b, valor: e.target.value }))} disabled={salvandoBaixa} style={{ width: 120 }} />
            </label>
            <label className="filter-field" style={{ flex: "1 1 320px" }}>
              Observação (comprovante, acordo…)
              <input
                required
                minLength={5}
                maxLength={500}
                placeholder="Ex.: PIX recebido, comprovante E1234…; acordo com desconto aprovado por…"
                value={baixa.observacao}
                onChange={(e) => setBaixa((b) => ({ ...b, observacao: e.target.value }))}
                disabled={salvandoBaixa}
              />
            </label>
            <button className="button primary" type="submit" disabled={salvandoBaixa}>
              {salvandoBaixa ? "Registrando…" : "Confirmar baixa"}
            </button>
            <button className="button secondary" type="button" onClick={() => setBaixaAberta(false)} disabled={salvandoBaixa}>
              Cancelar
            </button>
          </form>
          <p style={{ color: "var(--muted)", fontSize: 13, margin: "10px 0 0" }}>
            Valor devido: <span className="strong">{money(lot.valorFinalCentavos)}</span>. Se o valor recebido for diferente (acordo), explique na observação.
          </p>
        </section>
      )}
      {cancelAberto && podeCancelar && (
        <section className="panel" id="cancelar">
          <div className="panel-head">
            <div>
              <h2>Cancelar lote</h2>
              <p>
                Para cobranças geradas por engano, contestadas ou isentas. A régua é encerrada, as tarefas pendentes são canceladas e o lote não entra
                no valor cobrado do painel. Fica registrado no histórico e na auditoria.
              </p>
            </div>
          </div>
          {cancelErro && <div className="notice error-notice" role="alert">{cancelErro}</div>}
          {lot.adyenPaymentUrl && (
            <div className="notice" role="status">
              O link de pagamento já enviado ao cliente continua válido no Coral/Adyen. Se o cliente pagar mesmo assim, o pagamento é registrado normalmente.
            </div>
          )}
          <form onSubmit={cancelarLote} className="filter-bar" style={{ alignItems: "flex-end", flexWrap: "wrap" }}>
            <label className="filter-field">
              Motivo
              <select value={cancelamento.motivo} onChange={(e) => setCancelamento((c) => ({ ...c, motivo: e.target.value }))} disabled={cancelando}>
                {Object.entries(MOTIVOS_CANCELAMENTO).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label className="filter-field" style={{ flex: "1 1 360px" }}>
              Observação
              <input
                required
                minLength={5}
                maxLength={500}
                placeholder="Ex.: cliente comprovou que não passou na praça; protocolo 123…"
                value={cancelamento.observacao}
                onChange={(e) => setCancelamento((c) => ({ ...c, observacao: e.target.value }))}
                disabled={cancelando}
              />
            </label>
            <button className="button primary" type="submit" disabled={cancelando}>
              {cancelando ? "Cancelando…" : "Confirmar cancelamento"}
            </button>
            <button className="button secondary" type="button" onClick={() => setCancelAberto(false)} disabled={cancelando}>
              Voltar
            </button>
          </form>
        </section>
      )}
      <section className="summary">
        <article>
          <span>Soma dos Pedágios</span>
          <strong>{money(lot.valorTotalCentavos)}</strong>
          <small>{lot.quantidadePassagens} passagem(ns)</small>
        </article>
        <article>
          <span>Taxa Administrativa</span>
          <strong>{money(lot.taxaCentavos)}</strong>
          <small>Processamento operacional</small>
        </article>
        <article>
          <span>Total da Cobrança</span>
          <strong>{money(lot.valorFinalCentavos)}</strong>
          <small>Valor final faturado</small>
        </article>
      </section>
      <section className="panel">
        <div className="panel-head">
          <div>
            <h2>Régua de Cobrança Automatizada</h2>
            <p>
              Etapas D+0 a {rotuloEtapa("D10", prazos)} executadas pelo motor de cobrança. Pagamento em qualquer etapa encerra a régua.
              {lot.adyenPaymentUrl && lot.linkExpiraEm && (lot.status === "EM_REGUA" || lot.status === "INADIMPLENTE") && (
                <>
                  {" "}Link atual:{" "}
                  <span className="strong" style={{ color: new Date(lot.linkExpiraEm) > new Date() ? "var(--foco-green)" : "var(--link)" }}>
                    {new Date(lot.linkExpiraEm) > new Date()
                      ? `válido até ${new Date(lot.linkExpiraEm).toLocaleString("pt-BR")}`
                      : `vencido em ${new Date(lot.linkExpiraEm).toLocaleString("pt-BR")}`}
                  </span>
                  .
                </>
              )}
            </p>
          </div>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            {podeGerarLink && abertas.length > 0 && (
              <button type="button" className="button primary" disabled={gerandoLink} onClick={() => void gerarLink(undefined)}>
                {gerandoLink ? "Gerando…" : `Gerar link de pagamento (${money(valorTotalAberto)})`}
              </button>
            )}
          </div>
        </div>
        <div className="timeline">
          {stages.map((stg) => {
            const isDone = logStages.has(stg.key) || lot.etapaRegua === stg.key;
            return (
              <div
                className={`timeline-step ${isDone ? "done" : ""}`}
                key={stg.key}
              >
                <span className="timeline-dot" />
                <strong>{stg.label}</strong>
                <small>{stg.desc}</small>
              </div>
            );
          })}
        </div>
        <div className="event-list">
          <h3 style={{ fontSize: "14px", margin: "16px 0 12px" }}>
            Histórico de Eventos e Auditoria
          </h3>
          {lot.logs.length ? (
            lot.logs.map((entry) => (
              <article className="event" key={entry.id}>
                <div>
                  <strong>{rotuloAcao(entry.acao)}</strong>
                  <span>
                    Etapa: <strong>{entry.etapa}</strong> · Canal: {entry.canal} · Resultado: <strong>{rotuloResultado(entry.resultado)}</strong>
                  </span>
                  {entry.detalhesResposta && (
                    <small>{entry.detalhesResposta}</small>
                  )}
                </div>
                <time>{new Date(entry.dataHora).toLocaleString("pt-BR")}</time>
              </article>
            ))
          ) : (
            <p className="empty">Nenhum evento registrado até o momento.</p>
          )}
        </div>
      </section>
      <section className="panel">
        <div className="panel-head">
          <div>
            <h2>Passagens Vinculadas ao Lote</h2>
            <p>
              Cliente: <span className="strong">{lot.nomeCliente || "Nome não disponível"}</span>
              {" · "}CPF: <span className="strong">{formatCpf(lot.cpfCliente)}</span>
              {lot.telefoneContato && (
                <>
                  {" · "}Telefone: <span className="strong">{formatPhone(lot.telefoneContato)}</span>
                </>
              )}
            </p>
          </div>
          {podeGerarLink && varias && abertas.length > 0 && (
            <button
              type="button"
              className="button primary"
              disabled={gerandoLink || selecionadas.length === 0}
              onClick={() => void gerarLink(selecionadas.map((p) => p.id))}
            >
              {gerandoLink ? "Gerando…" : `Gerar link das passagens selecionadas (${money(valorSelecionado)})`}
            </button>
          )}
        </div>
        {linkErro && <div className="notice error-notice" role="alert">{linkErro}</div>}
        {podeGerarLink && varias && abertas.length > 0 && (
          <p style={{ color: "var(--muted)", fontSize: 13, margin: "0 0 12px" }}>
            O botão do topo gera o link do valor total. Para cobrar só algumas passagens, marque as que devem ser pagas e use o botão desta seção
            {cobreTudo && lot.taxaCentavos > 0 ? `; a taxa de ${money(lot.taxaCentavos)} vai junto com o link que cobre todas.` : lot.taxaCentavos > 0 ? "; a taxa do lote só entra no link que cobre todas as passagens em aberto." : "."}
          </p>
        )}
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                {podeGerarLink && varias && <th aria-label="Selecionar para o link"></th>}
                <th>ID</th>
                <th>Data e Hora</th>
                <th>Veículo (Placa)</th>
                <th>Praça</th>
                <th>Rodovia</th>
                <th>Valor do Pedágio</th>
                <th>Situação</th>
              </tr>
            </thead>
            <tbody>
              {lot.passagens.map((p) => (
                <tr key={p.id}>
                  {podeGerarLink && varias && (
                    <td>
                      <input
                        type="checkbox"
                        aria-label={`Incluir a passagem ${p.id} no link`}
                        disabled={p.statusPagamento === "PAGA" || gerandoLink}
                        checked={p.statusPagamento !== "PAGA" && !desmarcadas.includes(p.id)}
                        onChange={(e) => setDesmarcadas((atual) => (e.target.checked ? atual.filter((i) => i !== p.id) : [...atual, p.id]))}
                      />
                    </td>
                  )}
                  <td className="strong" style={{ fontFamily: "monospace" }}>#{p.id}</td>
                  <td>{new Date(p.dataHora).toLocaleString("pt-BR")}</td>
                  <td>
                    <span className="strong" style={{ fontFamily: "monospace" }}>
                      {p.placa}
                    </span>
                  </td>
                  <td className="strong">{p.praca}</td>
                  <td>{p.rodovia}</td>
                  <td className="strong">{money(p.valorCentavos)}</td>
                  <td>
                    {passagensCanceladas.has(p.id) ? (
                      <span style={{ color: "var(--link)", fontWeight: 700 }}>Cancelada pela ConectCar</span>
                    ) : p.statusPagamento === "PAGA" || lot.status === "PAGO" ? (
                      "Paga"
                    ) : (
                      "Em aberto"
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <CancelamentoConectcarSecao
        loteId={lot.id}
        numeroContrato={lot.numeroContrato}
        loteStatus={lot.status}
        passagens={lot.passagens.map((p) => ({ id: p.id, valorCentavos: p.valorCentavos, statusPagamento: p.statusPagamento, placa: p.placa, praca: p.praca }))}
        cancelamentos={lot.cancelamentosConectcar ?? []}
        podeRegistrar={podeRegistrarCancelamento}
        aoMudar={reload}
      />
      {(reguaCoral || lot.reguaExecutor === "coral") && (
        <section className="panel" id="regua-coral">
          <div className="panel-head">
            <div>
              <h2>Régua no Coral</h2>
              <p>
                {lot.reguaExecutor === "coral" ? "As comunicações e as tentativas de débito são executadas pelo Coral; esta é a situação informada por ele." : "Situação informada pelo Coral."}
                {lot.coralStatusEm && ` Atualizada em ${quando(lot.coralStatusEm)}.`}
              </p>
            </div>
          </div>
          {reguaCoral ? (
            <>
              <p style={{ margin: "0 0 12px" }}>
                Etapa atual: <span className="strong">{reguaCoral.etapaTexto ?? "não informada"}</span>
                {reguaCoral.proximaEtapa && (
                  <>
                    {" · "}Próxima: <span className="strong">{reguaCoral.proximaEtapa}</span>
                    {reguaCoral.proximaEm && ` em ${quando(reguaCoral.proximaEm)}`}
                  </>
                )}
                {reguaCoral.encerradaMotivo && (
                  <>
                    {" · "}Encerrada: <span className="strong">{MOTIVO_ENCERRAMENTO[reguaCoral.encerradaMotivo] ?? reguaCoral.encerradaMotivo}</span>
                  </>
                )}
                {reguaCoral.debito && (
                  <>
                    {" · "}Débito no cartão: <span className="strong">{reguaCoral.debito.resultado ?? "—"}</span>
                    {reguaCoral.debito.em && ` em ${quando(reguaCoral.debito.em)}`}
                  </>
                )}
              </p>
              {reguaCoral.comunicacoes.length > 0 && (
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Etapa</th>
                        <th>Template</th>
                        <th>Canal</th>
                        <th>Enviado em</th>
                        <th>Entrega</th>
                      </tr>
                    </thead>
                    <tbody>
                      {reguaCoral.comunicacoes.map((c, indice) => (
                        <tr key={indice}>
                          <td className="strong">{c.etapa ?? "—"}</td>
                          <td>{c.template ?? "—"}</td>
                          <td>{c.canal ?? "—"}</td>
                          <td>{quando(c.enviadoEm)}</td>
                          <td>{rotuloEntrega(c.entrega)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          ) : (
            <p className="empty">O Coral ainda não informou a situação da régua deste lote. Use o botão de consultar para atualizar.</p>
          )}
        </section>
      )}
      <section className="panel" id="links">
        <div className="panel-head">
          <div>
            <h2>Links de pagamento</h2>
            <p>
              Cada link cobre uma ou mais passagens do lote. Quando o Coral avisa o pagamento, as passagens do link ficam pagas e, sem passagem em aberto, o lote é baixado e a régua encerra.
              {lot.valorPagoCentavos > 0 && lot.status !== "PAGO" && ` Já pago por links: ${money(lot.valorPagoCentavos)}; falta ${money(Math.max(0, lot.valorFinalCentavos - lot.valorPagoCentavos))}.`}
            </p>
          </div>
        </div>
        {lot.links.length ? (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Link</th>
                  <th>Passagens</th>
                  <th>Valor</th>
                  <th>Situação</th>
                  <th>Origem</th>
                  <th>Criado em</th>
                  <th>Válido até</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {lot.links.map((l) => (
                  <tr key={l.id}>
                    <td className="strong">#{l.id}</td>
                    <td style={{ fontFamily: "monospace" }}>{l.passagens.map((p) => `#${p.passagemId}`).join(", ") || "—"}</td>
                    <td className="strong">{money(l.valorCentavos)}</td>
                    <td>{STATUS_LINK[l.status] ?? l.status}{l.pagoEm && ` em ${new Date(l.pagoEm).toLocaleString("pt-BR")}`}</td>
                    <td>{ORIGEM_LINK[l.origem] ?? l.origem}{l.criadoPor && ` · ${l.criadoPor}`}</td>
                    <td>{new Date(l.criadoEm).toLocaleString("pt-BR")}</td>
                    <td>{new Date(l.expiraEm).toLocaleString("pt-BR")}</td>
                    <td style={{ whiteSpace: "nowrap" }}>
                      {l.url && l.status === "ATIVO" && (
                        <>
                          <button type="button" className="button secondary" onClick={() => void copiarLink(l.id, l.url)}>
                            {copiado === l.id ? "Copiado!" : "Copiar"}
                          </button>{" "}
                          <a className="button secondary" href={l.url} target="_blank" rel="noreferrer">
                            Abrir ↗
                          </a>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="empty">Nenhum link gerado por este painel até o momento.</p>
        )}
      </section>
    </main>
  );
}
