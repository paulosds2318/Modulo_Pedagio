-- Quando a passagem chegou ao módulo (alimenta o sininho de notificações).
ALTER TABLE "passagens_pedagio" ADD COLUMN "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- As passagens que já existem não contam como novidade: usam a data da própria passagem.
UPDATE "passagens_pedagio" SET "criadoEm" = LEAST("dataHora", CURRENT_TIMESTAMP);

CREATE INDEX "passagens_pedagio_criadoEm_idx" ON "passagens_pedagio"("criadoEm");
