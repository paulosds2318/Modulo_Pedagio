-- Marca, por usuário, até quando as notificações do sino já foram vistas.
CREATE TABLE "sino_leituras" (
    "userId" TEXT NOT NULL,
    "vistoEm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "sino_leituras_pkey" PRIMARY KEY ("userId")
);
