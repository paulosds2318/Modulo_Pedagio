import Link from "next/link";
import { redirect } from "next/navigation";
import { getServerSession } from "@/lib/auth";
import { AUDIENCE_TITLE, canSee, HELP_AREAS, HELP_FAQ, type Audience } from "@/lib/help-content";
import { TourButton } from "@/components/tour-button";

export const dynamic = "force-dynamic";
export const metadata = { title: "Central de ajuda | Gestão de Pedágios" };

/** Central de ajuda: o que cada tela faz e, principalmente, o que ela não faz. O conteúdo respeita o perfil de quem está lendo. */
export default async function AjudaPage() {
  const session = await getServerSession();
  if (!session) redirect("/login?redirect=/ajuda");
  const role = (session.user as { role?: string }).role ?? "viewer";
  const areas = HELP_AREAS.filter((a) => canSee(role, a.audience));
  const faq = HELP_FAQ.filter((f) => canSee(role, f.audience));
  const grupos = (["all", "financeiro", "admin", "master"] as Audience[])
    .map((g) => ({ g, lista: areas.filter((a) => (a.audience ?? "all") === g) }))
    .filter((x) => x.lista.length > 0);

  return (
    <main className="shell help-page">
      <header className="dashboard-heading">
        <div>
          <span className="eyebrow">Ajuda · Módulo de Pedágios</span>
          <h1>Central de ajuda</h1>
          <p>
            Tudo o que o módulo faz e, tão importante quanto, o que ele não faz. Em dúvida sobre uma regra, fale com um administrador.
          </p>
        </div>
        <div className="dashboard-heading-actions">
          <TourButton />
        </div>
      </header>

      <nav aria-label="Áreas da ajuda" className="help-pills">
        {areas.map((a) => (
          <a key={a.id} href={`#${a.id}`}>
            {a.title}
          </a>
        ))}
        <a href="#duvidas">Dúvidas frequentes</a>
      </nav>

      <section className="panel help-card" aria-label="Princípios">
        <h2>Em três linhas</h2>
        <ul>
          <li>
            <strong>O módulo organiza e cobra; as pessoas decidem.</strong> Baixa manual, cancelamento e tratativa financeira são sempre feitos por uma pessoa, com confirmação.
          </li>
          <li>
            <strong>O pagamento só é confirmado pelo Coral</strong> ou por uma baixa manual registrada com a forma de pagamento e a data.
          </li>
          <li>
            <strong>Tudo fica registrado:</strong> o histórico de cada lote mostra o que aconteceu, e a Auditoria mostra quem fez o quê.
          </li>
        </ul>
      </section>

      {grupos.map((x) => (
        <div key={x.g} className="help-group">
          <h2 className="help-group-title">{AUDIENCE_TITLE[x.g]}</h2>
          {x.lista.map((a) => (
            <section key={a.id} id={a.id} className="panel help-card" aria-labelledby={`h-${a.id}`}>
              <div className="help-card-head">
                <h2 id={`h-${a.id}`}>{a.title}</h2>
                {a.href && <Link href={a.href}>Abrir a tela →</Link>}
              </div>
              <div className="help-cols">
                <div className="help-does">
                  <h3>O que faz</h3>
                  <ul>
                    {a.does.map((t) => (
                      <li key={t}>{t}</li>
                    ))}
                  </ul>
                </div>
                <div className="help-doesnot">
                  <h3>O que não faz</h3>
                  {a.doesNot?.length ? (
                    <ul>
                      {a.doesNot.map((t) => (
                        <li key={t}>{t}</li>
                      ))}
                    </ul>
                  ) : (
                    <p>Sem limites a destacar aqui.</p>
                  )}
                </div>
              </div>
            </section>
          ))}
        </div>
      ))}

      <section id="duvidas" className="panel help-card" aria-labelledby="h-duvidas">
        <h2 id="h-duvidas">Dúvidas frequentes</h2>
        <div className="help-faq">
          {faq.map((f) => (
            <details key={f.q}>
              <summary>{f.q}</summary>
              <p>{f.a}</p>
            </details>
          ))}
        </div>
      </section>
    </main>
  );
}
