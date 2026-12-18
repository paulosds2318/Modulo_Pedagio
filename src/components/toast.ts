/**
 * Mensagem de retorno (toast) no mesmo padrão do projeto Validação de OS: canto superior direito, fecha sozinha em 3,5 s
 * (erro 8 s, aviso 6 s), passar o mouse ou focar pausa o fechamento, botão × fecha na hora e mensagem repetida substitui a anterior.
 * É feita direto no DOM para funcionar em qualquer tela, sem precisar montar um componente no layout.
 */
type Tipo = "sucesso" | "aviso" | "erro";

const DURACAO: Record<Tipo, number> = { sucesso: 3500, aviso: 6000, erro: 8000 };
const MARCA: Record<Tipo, string> = { sucesso: "✓", aviso: "!", erro: "!" };
const MAXIMO = 4;
const ESTILO_ID = "foco-toast-estilo";

const CSS = `
.foco-toasts{position:fixed;top:16px;right:16px;z-index:2147483000;display:grid;gap:8px;width:min(380px,calc(100vw - 32px));pointer-events:none}
.foco-toast{pointer-events:auto;display:flex;gap:10px;align-items:flex-start;padding:12px 10px 12px 14px;border-radius:var(--radius-md,10px);background:var(--bg-card,#fff);color:var(--ink,#1f1f1f);box-shadow:0 8px 30px rgba(0,0,0,.16),0 1px 3px rgba(0,0,0,.08);border:1px solid var(--line,#e4e4e7);border-left:4px solid var(--foco-teal,#04625d);font-size:14px;line-height:1.45;font-family:inherit;animation:foco-toast-entra 200ms ease-out}
.foco-toast--aviso{border-left-color:var(--foco-amber-border,#f2cf5b)}
.foco-toast--erro{border-left-color:var(--foco-red,#c20000)}
.foco-toast__marca{font-weight:900;color:var(--foco-teal,#04625d)}
.foco-toast--erro .foco-toast__marca{color:var(--foco-red,#c20000)}
.foco-toast__texto{flex:1;min-width:0;overflow-wrap:anywhere;font-weight:600}
.foco-toast__fechar{border:0;background:transparent;color:var(--muted,#5a5a5a);font:inherit;font-size:20px;line-height:1;padding:0 4px;cursor:pointer;border-radius:6px}
.foco-toast__fechar:hover{color:var(--ink,#1f1f1f)}
@keyframes foco-toast-entra{from{opacity:0;transform:translateY(-6px)}to{opacity:1;transform:none}}
@media (prefers-reduced-motion:reduce){.foco-toast{animation:none}}
`;

function garantirEstilo() {
  if (document.getElementById(ESTILO_ID)) return;
  const s = document.createElement("style");
  s.id = ESTILO_ID;
  s.textContent = CSS;
  document.head.appendChild(s);
}

function garantirContainer(): HTMLElement {
  let c = document.querySelector<HTMLElement>(".foco-toasts");
  if (!c) {
    c = document.createElement("div");
    c.className = "foco-toasts";
    document.body.appendChild(c);
  }
  return c;
}

function emitir(tipo: Tipo, texto: string) {
  if (typeof document === "undefined" || !texto) return;
  garantirEstilo();
  const container = garantirContainer();
  // Mesmo texto repetido (ex.: dois cliques em Atualizar) substitui o anterior em vez de empilhar
  container.querySelectorAll<HTMLElement>(".foco-toast").forEach((el) => {
    if (el.dataset.texto === texto) el.remove();
  });
  while (container.children.length >= MAXIMO) container.firstElementChild?.remove();

  const el = document.createElement("div");
  el.className = `foco-toast foco-toast--${tipo}`;
  el.dataset.texto = texto;
  el.setAttribute("role", tipo === "erro" ? "alert" : "status");

  const marca = document.createElement("span");
  marca.className = "foco-toast__marca";
  marca.setAttribute("aria-hidden", "true");
  marca.textContent = MARCA[tipo];
  const msg = document.createElement("span");
  msg.className = "foco-toast__texto";
  msg.textContent = texto;
  const fechar = document.createElement("button");
  fechar.type = "button";
  fechar.className = "foco-toast__fechar";
  fechar.setAttribute("aria-label", "Fechar mensagem");
  fechar.textContent = "×";
  el.append(marca, msg, fechar);
  container.appendChild(el);

  let restante = DURACAO[tipo];
  let inicio = 0;
  let timer: number | undefined;
  const encerrar = () => { window.clearTimeout(timer); el.remove(); };
  const correr = () => { inicio = Date.now(); timer = window.setTimeout(encerrar, restante); };
  const pausar = () => { window.clearTimeout(timer); restante -= Date.now() - inicio; };
  el.addEventListener("mouseenter", pausar);
  el.addEventListener("mouseleave", correr);
  el.addEventListener("focusin", pausar);
  el.addEventListener("focusout", correr);
  fechar.addEventListener("click", encerrar);
  correr();
}

export const toast = {
  sucesso: (texto: string) => emitir("sucesso", texto),
  aviso: (texto: string) => emitir("aviso", texto),
  erro: (texto: string) => emitir("erro", texto),
};
