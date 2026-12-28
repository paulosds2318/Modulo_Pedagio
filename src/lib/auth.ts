import { betterAuth } from "better-auth";
import { prismaAdapter } from "@better-auth/prisma-adapter";
import { admin } from "better-auth/plugins";
import { adminAc, userAc } from "better-auth/plugins/admin/access";
import { createAuthMiddleware, getSessionFromCtx } from "better-auth/api";
import { registrarAuditoria } from "./services/auditoria.ts";
import { db } from "./db.ts";
import { timingSafeEqual } from "node:crypto";
import { SESSION_EXPIRES_IN_SECONDS, SESSION_UPDATE_AGE_SECONDS } from "./session-timeout.ts";

const authSecret = process.env.BETTER_AUTH_SECRET?.trim();
export const auth = betterAuth({
  database: prismaAdapter(db, { provider: "postgresql" }),
  secret: authSecret || "local-development-secret-only-do-not-deploy",
  baseURL: process.env.BETTER_AUTH_URL || "http://localhost:3000",
  emailAndPassword: {
    enabled: true,
    disableSignUp: true,
  },
  // Sessão por inatividade: o navegador encerra após 30 min sem uso (components/session-timeout.tsx) e renova enquanto há uso.
  session: { expiresIn: SESSION_EXPIRES_IN_SECONDS, updateAge: SESSION_UPDATE_AGE_SECONDS },
  // Auditoria de acesso: entradas, saídas e tentativas de login que falharam (só o e-mail digitado, nunca a senha).
  hooks: {
    before: createAuthMiddleware(async (ctx) => {
      if (ctx.path !== "/sign-out") return;
      const sessao = await getSessionFromCtx(ctx).catch(() => null);
      if (sessao) await registrarAuditoria(sessao, ctx.request ?? null, "LOGOUT");
    }),
    after: createAuthMiddleware(async (ctx) => {
      if (ctx.path !== "/sign-in/email") return;
      const entrou = ctx.context.newSession;
      if (entrou) {
        await registrarAuditoria(entrou, ctx.request ?? null, "LOGIN");
        return;
      }
      const email = typeof (ctx.body as { email?: unknown } | undefined)?.email === "string" ? (ctx.body as { email: string }).email.trim().toLowerCase().slice(0, 200) : undefined;
      await registrarAuditoria(null, ctx.request ?? null, "LOGIN_FALHOU", { detalhes: { email: email ?? "não informado" } });
    }),
  },
  plugins: [admin({
    defaultRole: "viewer",
    adminRoles: ["admin", "master"],
    roles: { admin: adminAc, master: adminAc, financeiro: userAc, viewer: userAc, user: userAc },
  })],
});

export type UserRole = "master" | "admin" | "financeiro" | "viewer";
export const MASTER_ADMIN_EMAIL = (process.env.MASTER_ADMIN_EMAIL || "paulo.marrocos@aluguefoco.com.br").trim().toLowerCase();
export function isMasterEmail(email: string) {
  return email.trim().toLowerCase() === MASTER_ADMIN_EMAIL;
}

export async function getServerSession() {
  try {
    if (process.env.NODE_ENV === "production" && !authSecret) return null;
    const { headers } = await import("next/headers");
    return await auth.api.getSession({ headers: await headers() });
  } catch {
    return null;
  }
}

export function hasRole(session: unknown, role: UserRole): boolean {
  if (!session || typeof session !== "object" || !("user" in session)) return false;
  const user = (session as { user?: unknown }).user;
  if (!user || typeof user !== "object") return false;
  const userRole = "role" in user ? (user as { role?: unknown }).role : undefined;
  const email = "email" in user && typeof (user as { email?: unknown }).email === "string"
    ? (user as { email: string }).email.toLowerCase()
    : "";
  if (role === "master") return userRole === "master" || email === MASTER_ADMIN_EMAIL;
  if (role === "admin") return userRole === "admin" || userRole === "master" || email === MASTER_ADMIN_EMAIL;
  if (role === "financeiro") return userRole === "financeiro" || userRole === "admin" || userRole === "master" || email === MASTER_ADMIN_EMAIL;
  return userRole === role;
}

export function hasBearerSecret(request: Request, secret: string | undefined) {
  if (!secret) return false;
  const supplied = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  const left = Buffer.from(supplied);
  const right = Buffer.from(secret);
  return left.length === right.length && timingSafeEqual(left, right);
}
