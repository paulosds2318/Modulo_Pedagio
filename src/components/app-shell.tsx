"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useSession, signOut } from "@/lib/auth-client";
import { useConfirm } from "@/components/confirm-provider";
import { Tour, openTour } from "@/components/tour";
import { BrandLogo } from "@/components/brand-logo";
import { NotificationBell } from "@/components/notification-bell";

type Item = { href: string; label: string; titulo?: string; icone: string };

// Ícones de traço simples (mesmo estilo do FocoJur).
const ICONE = {
  inicio: "M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10",
  gerar: "M7 3h8l4 4v14H7zM15 3v4h4M12 11v6M9 14h6",
  lotes: "M4 7l8-4 8 4-8 4zM4 12l8 4 8-4M4 17l8 4 8-4",
  inadimplentes: "M12 3l10 18H2zM12 10v5M12 18h.01",
  cancelamentos: "M12 3a9 9 0 100 18 9 9 0 000-18zM6 6l12 12",
  indicadores: "M4 20V10M10 20V4M16 20v-7M22 20H2",
  usuarios: "M16 19v-1a4 4 0 00-4-4H8a4 4 0 00-4 4v1M10 11a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM20 19v-1a4 4 0 00-3-3.9",
  auditoria: "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6zM9 10h6M9 14h4",
  ajuda: "M12 3a9 9 0 100 18 9 9 0 000-18zM12 12m-3.5 0a3.5 3.5 0 107 0 3.5 3.5 0 10-7 0M5.6 5.6l3.9 3.9M14.5 14.5l3.9 3.9M18.4 5.6l-3.9 3.9M9.5 14.5l-3.9 3.9",
  regua: "M12 8a4 4 0 100 8 4 4 0 000-8zM12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M19.1 4.9L17 7M7 17l-2.1 2.1",
};

const stroke = { fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round" } as const;

function iniciais(nome: string) {
  const p = nome.trim().split(/\s+/).filter(Boolean);
  return ((p[0]?.[0] ?? "") + (p.length > 1 ? p[p.length - 1][0] : "")).toUpperCase() || "?";
}

/** Estrutura da aplicação no mesmo padrão do FocoJur: menu lateral, barra superior com o perfil e conteúdo à direita. */
export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const confirmar = useConfirm();
  const { data: session, isPending } = useSession();
  // Guardam a rota em que foram abertos: ao navegar, fecham sozinhos.
  const [menuAbertoEm, setMenuAbertoEm] = useState<string | null>(null);
  const [perfilAbertoEm, setPerfilAbertoEm] = useState<string | null>(null);
  const menuAberto = menuAbertoEm === pathname;
  const perfilAberto = perfilAbertoEm === pathname;
  const setMenuAberto = (v: boolean) => setMenuAbertoEm(v ? pathname : null);
  const setPerfilAberto = (v: boolean) => setPerfilAbertoEm(v ? pathname : null);
  const [tema, setTema] = useState<"light" | "dark">("light");
  const caixaPerfil = useRef<HTMLDivElement>(null);

  const user = session?.user;
  const role = (user as { role?: string } | undefined)?.role || "viewer";
  const isMaster = role === "master";
  const isAdmin = role === "admin" || isMaster;
  const isFinanceiro = isAdmin || role === "financeiro";
  const rotuloPerfil = role === "master" ? "Perfil Master" : isAdmin ? "Perfil Admin" : role === "financeiro" ? "Perfil Financeiro" : "Perfil Visualização";

  useEffect(() => {
    const salvo = window.localStorage.getItem("toll-manager-theme") === "dark" ? "dark" : "light";
    document.documentElement.setAttribute("data-theme", salvo);
    try {
      if (window.sessionStorage.getItem("toll-manager-menu") === "collapsed") document.documentElement.dataset.menu = "collapsed";
    } catch {
      /* vale só nesta aba */
    }
  }, []);

  useEffect(() => {
    if (!perfilAberto) return;
    const fechar = (e: MouseEvent) => {
      if (caixaPerfil.current && !caixaPerfil.current.contains(e.target as Node)) setPerfilAbertoEm(null);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPerfilAbertoEm(null);
    };
    document.addEventListener("mousedown", fechar);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", fechar);
      document.removeEventListener("keydown", esc);
    };
  }, [perfilAberto]);

  function alternarPerfil() {
    setTema(document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light");
    setPerfilAberto(!perfilAberto);
  }

  function escolherTema(novo: "light" | "dark") {
    document.documentElement.setAttribute("data-theme", novo);
    window.localStorage.setItem("toll-manager-theme", novo);
    setTema(novo);
  }

  function recolherMenu() {
    const recolhido = document.documentElement.dataset.menu !== "collapsed";
    document.documentElement.dataset.menu = recolhido ? "collapsed" : "open";
    try {
      window.sessionStorage.setItem("toll-manager-menu", recolhido ? "collapsed" : "open");
    } catch {
      /* vale só nesta aba */
    }
  }

  async function handleSignOut() {
    setPerfilAberto(false);
    if (!(await confirmar({ titulo: "Sair do sistema?", mensagem: "Você precisará entrar novamente para continuar.", confirmarTexto: "Sair" }))) return;
    await signOut();
    router.push("/login");
    router.refresh();
  }

  // A tela de entrada tem o próprio visual, sem menu.
  if (pathname === "/login") return <>{children}</>;

  const principais: Item[] = [
    { href: "/", label: "Visão geral", icone: ICONE.inicio },
    { href: "/compilacao", label: "Gerar cobrança", icone: ICONE.gerar },
    { href: "/lotes", label: "Lotes e cobranças", icone: ICONE.lotes },
    { href: "/tratamento-manual", label: "Inadimplentes", titulo: "Lotes que passaram por toda a régua sem pagamento", icone: ICONE.inadimplentes },
    ...(isFinanceiro ? [{ href: "/cancelamentos", label: "Cancelamentos ConectCar", titulo: "Cancelamentos da ConectCar (financeiro)", icone: ICONE.cancelamentos }] : []),
    { href: "/painel", label: "Painel", icone: ICONE.indicadores },
  ];
  const administracao: Item[] = isAdmin
    ? [
        { href: "/usuarios", label: "Usuários", icone: ICONE.usuarios },
        ...(isMaster ? [{ href: "/auditoria", label: "Auditoria", titulo: "Quem fez o quê (somente master)", icone: ICONE.auditoria }] : []),
        { href: "/configuracoes/regua", label: "Régua de cobrança", icone: ICONE.regua },
      ]
    : [];
  const todos = [...principais, ...administracao];
  // O item ativo é o de caminho mais longo que casa com a rota.
  const ativo = todos
    .concat([{ href: "/ajuda", label: "Ajuda", icone: ICONE.ajuda }])
    .filter((i) => (i.href === "/" ? pathname === "/" : pathname === i.href || pathname.startsWith(`${i.href}/`)))
    .sort((a, b) => b.href.length - a.href.length)[0]?.href;

  const renderizar = (lista: Item[]) =>
    lista.map((i) => (
      <Link key={i.href} href={i.href} className="nav-link" data-tour={i.href} title={i.titulo ?? i.label} aria-current={ativo === i.href ? "page" : undefined}>
        <svg className="nav-icon" viewBox="0 0 24 24" aria-hidden="true" {...stroke}>
          <path d={i.icone} />
        </svg>
        <span className="nav-label">{i.label}</span>
      </Link>
    ));

  return (
    <div className="app-shell">
      <nav className="menu-nav" aria-label="Menu principal">
        <div className="menu-brand">
          <Link href="/" className="menu-brand-link" title="Foco Pedágios · Foco Aluguel de Carros">
            <BrandLogo />
          </Link>
          <button type="button" className="menu-mobile-btn" aria-expanded={menuAberto} onClick={() => setMenuAberto(!menuAberto)}>
            Menu
          </button>
        </div>
        <div className={`menu-body ${menuAberto ? "open" : ""}`}>
          <div className="menu-scroll">
            {renderizar(principais)}
            {administracao.length > 0 && (
              <>
                <div className="menu-group">Administração</div>
                {renderizar(administracao)}
              </>
            )}
          </div>
          <div className="menu-foot">
            <p className="menu-sign">
              <span className="menu-sign-brand">
                Foco<span>Pedágios</span>
              </span>{" "}
              <span className="menu-sign-sub">— Cobrança e régua de pedágios</span>
            </p>
            <Link href="/ajuda" className="nav-link" data-tour="ajuda" title="Central de ajuda" aria-current={ativo === "/ajuda" ? "page" : undefined}>
              <svg className="nav-icon" viewBox="0 0 24 24" aria-hidden="true" {...stroke}>
                <path d={ICONE.ajuda} />
              </svg>
              <span className="nav-label">Ajuda</span>
            </Link>
            <button type="button" className="menu-foot-btn" onClick={recolherMenu} title="Recolher ou expandir o menu" aria-label="Recolher ou expandir o menu">
              <svg className="nav-icon menu-chevron" viewBox="0 0 24 24" aria-hidden="true" {...stroke}>
                <rect x="3" y="4" width="18" height="16" rx="2" />
                <path d="M9 4v16M15 9l-3 3 3 3" />
              </svg>
              <span className="nav-label">Recolher menu</span>
            </button>
          </div>
        </div>
      </nav>

      <div className="app-main">
        <header className="app-header">
          <div className="app-header-title">Gestão de pedágios</div>
          <div className="header-right">
          <div className="profile" ref={caixaPerfil}>
            {user ? (
              <>
                <button type="button" className="profile-btn" data-tour="perfil" onClick={alternarPerfil} aria-expanded={perfilAberto} aria-haspopup="menu" aria-label="Menu do perfil">
                  <span className="profile-text">
                    <span className="profile-role">{rotuloPerfil}</span>
                    <span className="profile-name">{user.name || user.email}</span>
                  </span>
                  <span className="profile-avatar" aria-hidden="true">
                    {iniciais(user.name || user.email)}
                  </span>
                  <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" className="profile-caret" {...stroke}>
                    <path d="M6 9l6 6 6-6" />
                  </svg>
                </button>
                {perfilAberto && (
                  <div role="menu" className="profile-pop">
                    <div className="profile-pop-head">
                      <div className="profile-pop-name">{user.name || user.email}</div>
                      <div className="profile-pop-mail">{user.email}</div>
                    </div>
                    <Link href="/ajuda" role="menuitem" className="profile-item" onClick={() => setPerfilAberto(false)}>
                      <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" {...stroke}>
                        <circle cx="12" cy="12" r="9" />
                        <path d="M9.5 9.5a2.5 2.5 0 114 2c-.9.6-1.5 1.1-1.5 2.2M12 17h.01" />
                      </svg>
                      Central de ajuda
                    </Link>
                    <button
                      type="button"
                      role="menuitem"
                      className="profile-item"
                      onClick={() => {
                        setPerfilAberto(false);
                        openTour();
                      }}
                    >
                      <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" {...stroke}>
                        <path d="M3 11l18-8-8 18-2-8z" />
                      </svg>
                      Tour guiado
                    </button>
                    <div className="profile-pop-label">Tema</div>
                    <div className="profile-themes" role="group" aria-label="Tema">
                      {(
                        [
                          { id: "light", rotulo: "Claro", d: "M12 4V2M12 22v-2M4 12H2M22 12h-2M5.6 5.6 4.2 4.2M19.8 19.8l-1.4-1.4M5.6 18.4l-1.4 1.4M19.8 4.2l-1.4 1.4M12 8a4 4 0 100 8 4 4 0 000-8z" },
                          { id: "dark", rotulo: "Escuro", d: "M20 14.5A8 8 0 019.5 4 8 8 0 1020 14.5z" },
                        ] as const
                      ).map((t) => (
                        <button key={t.id} type="button" onClick={() => escolherTema(t.id)} aria-pressed={tema === t.id} className={`profile-theme ${tema === t.id ? "on" : ""}`}>
                          <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" {...stroke}>
                            <path d={t.d} />
                          </svg>
                          {t.rotulo}
                        </button>
                      ))}
                    </div>
                    <button type="button" role="menuitem" className="profile-out" onClick={handleSignOut}>
                      <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" {...stroke}>
                        <path d="M9 4H5v16h4M16 8l4 4-4 4M20 12H9" />
                      </svg>
                      Sair
                    </button>
                  </div>
                )}
              </>
            ) : !isPending ? (
              <Link href="/login" className="button secondary">
                Entrar
              </Link>
            ) : null}
          </div>
            {user && <NotificationBell />}
          </div>
        </header>
        <div className="app-content">{children}</div>
        {user && <Tour userId={user.id} role={role} />}
      </div>
    </div>
  );
}
