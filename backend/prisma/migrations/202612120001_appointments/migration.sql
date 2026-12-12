BEGIN;

-- CreateEnum
CREATE TYPE "AppointmentStatus" AS ENUM ('SCHEDULED', 'CANCELLED', 'NO_SHOW');

-- CreateTable
CREATE TABLE "agenda" (
    "taller_id" UUID NOT NULL,
    "capacity" INTEGER NOT NULL,
    "windows" JSONB NOT NULL,

    CONSTRAINT "agenda_pkey" PRIMARY KEY ("taller_id")
);

-- CreateTable
CREATE TABLE "turno" (
    "id" UUID NOT NULL,
    "taller_id" UUID NOT NULL,
    "cliente_id" UUID NOT NULL,
    "vehiculo_id" UUID NOT NULL,
    "date" DATE NOT NULL,
    "startMinute" INTEGER NOT NULL,
    "endMinute" INTEGER NOT NULL,
    "reason" VARCHAR(500) NOT NULL,
    "status" "AppointmentStatus" NOT NULL DEFAULT 'SCHEDULED',

    CONSTRAINT "turno_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "turno_evento" (
    "id" SERIAL NOT NULL,
    "taller_id" UUID NOT NULL,
    "turno_id" UUID NOT NULL,
    "usuario_id" UUID NOT NULL,
    "action" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "snapshot" JSONB NOT NULL,
    "cancellationReason" VARCHAR(500),

    CONSTRAINT "turno_evento_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "turno_taller_id_date_startMinute_idx" ON "turno"("taller_id", "date", "startMinute");

-- CreateIndex
CREATE UNIQUE INDEX "turno_taller_id_id_key" ON "turno"("taller_id", "id");

-- CreateIndex
CREATE INDEX "turno_evento_taller_id_turno_id_id_idx" ON "turno_evento"("taller_id", "turno_id", "id");

-- AddForeignKey
ALTER TABLE "agenda" ADD CONSTRAINT "agenda_taller_id_fkey" FOREIGN KEY ("taller_id") REFERENCES "taller"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "turno" ADD CONSTRAINT "turno_taller_id_cliente_id_fkey" FOREIGN KEY ("taller_id", "cliente_id") REFERENCES "cliente"("taller_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "turno" ADD CONSTRAINT "turno_taller_id_vehiculo_id_fkey" FOREIGN KEY ("taller_id", "vehiculo_id") REFERENCES "vehiculo"("taller_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "turno_evento" ADD CONSTRAINT "turno_evento_taller_id_turno_id_fkey" FOREIGN KEY ("taller_id", "turno_id") REFERENCES "turno"("taller_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "turno_evento" ADD CONSTRAINT "turno_evento_taller_id_usuario_id_fkey" FOREIGN KEY ("taller_id", "usuario_id") REFERENCES "pertenencia"("taller_id", "usuario_id") ON DELETE RESTRICT ON UPDATE RESTRICT;


ALTER TABLE agenda ADD CHECK (capacity > 0 AND jsonb_typeof(windows) = 'array');
ALTER TABLE turno ADD CHECK (0 <= "startMinute" AND "startMinute" < "endMinute" AND "endMinute" <= 1440);
COMMIT;
