-- CreateTable
CREATE TABLE "cancelamentos_conectcar" (
    "id" SERIAL NOT NULL,
    "loteId" INTEGER NOT NULL,
    "numeroContrato" TEXT NOT NULL,
    "valorCentavos" INTEGER NOT NULL,
    "motivo" TEXT NOT NULL,
    "detalhe" TEXT NOT NULL,
    "canceladoEm" TIMESTAMP(3) NOT NULL,
    "origem" TEXT NOT NULL DEFAULT 'MANUAL',
    "registradoPor" TEXT,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "status" TEXT NOT NULL DEFAULT 'PENDENTE',
    "responsavel" TEXT,
    "assumidoEm" TIMESTAMP(3),
    "tratativa" TEXT,
    "tratativaObservacao" TEXT,
    "protocolo" TEXT,
    "valorDevolvidoCentavos" INTEGER,
    "resolvidoEm" TIMESTAMP(3),
    "resolvidoPor" TEXT,

    CONSTRAINT "cancelamentos_conectcar_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cancelamentos_conectcar_passagens" (
    "cancelamentoId" INTEGER NOT NULL,
    "passagemId" INTEGER NOT NULL,

    CONSTRAINT "cancelamentos_conectcar_passagens_pkey" PRIMARY KEY ("cancelamentoId","passagemId")
);

-- CreateTable
CREATE TABLE "cancelamentos_conectcar_eventos" (
    "id" SERIAL NOT NULL,
    "cancelamentoId" INTEGER NOT NULL,
    "quando" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "usuario" TEXT,
    "acao" TEXT NOT NULL,
    "detalhe" TEXT,

    CONSTRAINT "cancelamentos_conectcar_eventos_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "cancelamentos_conectcar_status_idx" ON "cancelamentos_conectcar"("status");

-- CreateIndex
CREATE INDEX "cancelamentos_conectcar_loteId_idx" ON "cancelamentos_conectcar"("loteId");

-- CreateIndex
CREATE INDEX "cancelamentos_conectcar_eventos_cancelamentoId_idx" ON "cancelamentos_conectcar_eventos"("cancelamentoId");

-- AddForeignKey
ALTER TABLE "cancelamentos_conectcar" ADD CONSTRAINT "cancelamentos_conectcar_loteId_fkey" FOREIGN KEY ("loteId") REFERENCES "lotes_cobranca"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cancelamentos_conectcar_passagens" ADD CONSTRAINT "cancelamentos_conectcar_passagens_cancelamentoId_fkey" FOREIGN KEY ("cancelamentoId") REFERENCES "cancelamentos_conectcar"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cancelamentos_conectcar_passagens" ADD CONSTRAINT "cancelamentos_conectcar_passagens_passagemId_fkey" FOREIGN KEY ("passagemId") REFERENCES "passagens_pedagio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cancelamentos_conectcar_eventos" ADD CONSTRAINT "cancelamentos_conectcar_eventos_cancelamentoId_fkey" FOREIGN KEY ("cancelamentoId") REFERENCES "cancelamentos_conectcar"("id") ON DELETE CASCADE ON UPDATE CASCADE;
