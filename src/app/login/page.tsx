"use client";

import { useState, useSyncExternalStore } from "react";
import { signIn } from "@/lib/auth-client";
import { useRouter } from "next/navigation";
import { BrandLogo } from "@/components/brand-logo";
import { IDLE_LOGOUT_REASON, IDLE_TIMEOUT_MINUTES, safeRedirect } from "@/lib/session-timeout";

export default function LoginPage() {
  const router = useRouter();

  // Login
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loginError, setLoginError] = useState("");
  const [loginLoading, setLoginLoading] = useState(false);
  // Lê a URL só no navegador (no servidor fica vazio), sem estado extra.
  const busca = useSyncExternalStore(
    () => () => undefined,
    () => window.location.search,
    () => "",
  );
  const porInatividade = new URLSearchParams(busca).get("motivo") === IDLE_LOGOUT_REASON;

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoginError("");
    setLoginLoading(true);
    try {
      const res = await signIn.email({ email, password });
      if (res?.error) {
        setLoginError("E-mail ou senha inválidos. Verifique suas credenciais.");
      } else {
        router.push(safeRedirect(new URLSearchParams(window.location.search).get("redirect")));
        router.refresh();
      }
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : "Erro ao efetuar login.");
    } finally {
      setLoginLoading(false);
    }
  }

  return (
    <div className="auth-shell">
      <section className="auth-brand">
        {/* Símbolo de cabine de pedágio, discreto, no fundo do painel */}
        <svg aria-hidden="true" className="auth-symbol" viewBox="0 0 200 210" preserveAspectRatio="xMaxYMax meet" fill="none" stroke="currentColor" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M20 70h160M30 70v110M170 70v110M20 180h160" />
          <path d="M60 70V40h80v30" />
          <path d="M45 125h110M45 150h110" strokeWidth="4" />
          <path d="M70 180v-30M130 180v-30" strokeWidth="4" />
          <path d="M100 18v22M88 28h24" strokeWidth="5" />
        </svg>
        <div className="auth-brand-logo">
          <BrandLogo onRed size={56} />
        </div>
        <div className="auth-brand-text">
          <h1>
            Gestão
            <br />
            de Pedágios
          </h1>
          <p>
            Passagens, lotes de cobrança, régua e cancelamentos da ConectCar em um só lugar. <em>Cada cobrança acompanhada, cada pagamento conferido.</em>
          </p>
        </div>
        <p className="auth-brand-foot">DUO Technology · Grupo Foco</p>
      </section>

      <section className="auth-side">
        <form className="auth-form" onSubmit={handleLogin}>
          <div>
            <div className="auth-eyebrow">Acesso restrito</div>
            <h2>Entre na plataforma</h2>
            <p className="auth-lead">Use seu e-mail corporativo. No primeiro acesso, use a senha temporária que o administrador te passou.</p>
          </div>
          {porInatividade && !loginError && (
            <p role="status" className="auth-notice">
              Sua sessão foi encerrada após {IDLE_TIMEOUT_MINUTES} minutos sem atividade. Entre novamente para continuar.
            </p>
          )}
          <label className="auth-label">
            <span>E-mail</span>
            <input
              className="auth-input"
              type="email"
              autoComplete="username"
              required
              placeholder="nome.sobrenome@focoalugueldecarros.com.br"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          <label className="auth-label">
            <span>Senha</span>
            <input className="auth-input" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
          </label>
          {loginError && (
            <p role="alert" className="auth-error">
              {loginError}
            </p>
          )}
          <button className="auth-submit" type="submit" disabled={loginLoading || !email || !password}>
            {loginLoading ? "Entrando…" : "Entrar"}
          </button>
          <p className="auth-help">Esqueceu a senha ou não tem acesso? Peça a um administrador do módulo uma nova senha temporária.</p>
        </form>
      </section>
    </div>
  );
}
