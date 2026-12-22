-- Passagem cancelada pelo provedor (via Coral)
ALTER TABLE "passagens_pedagio" ADD COLUMN "canceladaEm" TIMESTAMP(3);

-- Marca da última consulta incremental ao Coral (updatedSince)
CREATE TABLE "cursores_coral" (
    "chave" TEXT NOT NULL,
    "valor" TEXT NOT NULL,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "cursores_coral_pkey" PRIMARY KEY ("chave")
);
