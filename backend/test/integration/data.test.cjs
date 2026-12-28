const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createHash, randomUUID } = require('node:crypto');
const { spawnSync } = require('node:child_process');
const {
  mkdtempSync,
  mkdirSync,
  copyFileSync,
  cpSync,
  readFileSync,
  readdirSync,
  rmSync,
} = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { PrismaClient } = require('@prisma/client');
const { ids, seedDemo } = require('../../prisma/demo-data.cjs');

// Este archivo solo es ejecutado por el lanzador que crea su propio PostgreSQL.
if (process.env.POINT07_DISPOSABLE !== '1')
  throw new Error('Usar pnpm --filter backend test:data');
const baseUrl = new URL(process.env.DATABASE_URL);
if (baseUrl.hostname !== '127.0.0.1' || baseUrl.pathname !== '/point07_test') {
  throw new Error('La integración requiere la base descartable point07_test.');
}
const backend = path.resolve(__dirname, '../..');
const first = '202611050001_initial_data';
const second = '202611050002_data_integrity';
const third = '202611090001_access';
const fourth = '202611100001_pending_registration';
const fifth = '202611130001_recovery_settings_google';
const sixth = '202611140001_review_ts20';
const seventh = '202611180001_google_link_session';
// SHA-256 del SQL en main (5f162ab), con saltos LF para admitir checkouts de Windows.
// Esta referencia protege la historia aplicada antes de TS-21, no solo una instalación vacía.
const mainMigrations = [
  [first, '38d2d8ba541b7e1bfd62918e0dd30bbe245cb361a5596817d11ef68eec59e4e9'],
  [second, 'ed9f91e4dcc8a7d08b8536bf72a64141f4699ddfd5780cd0000a131a2acbbfad'],
  [third, '4e8eec9ff6993bcbe9f611f07ef0aa0e5f359b99b7b683c8af417a397648c2fa'],
  [fourth, 'f7d72c65624125874587398bb4b843d8c091f6cd3ca0818b2dc50c98da442dbd'],
  [fifth, '5855592c6de0be2f622c34b11732e558c92773a08fb8d0c2fc1b55483d145a53'],
  [sixth, '152997fd931ae854eabd7e1de772e3283cd796b3bc65ae774cf5c587b3e2fc66'],
  [seventh, 'db6507fa32f11657ed4a9324afcaea7970f22216680c3c6d11eb49bce1487d7b'],
];
function urlFor(schema) {
  const url = new URL(baseUrl);
  url.searchParams.set('schema', schema);
  return url.toString();
}
function client(schema) {
  return new PrismaClient({ datasourceUrl: urlFor(schema), log: [] });
}
function deploy(
  schema,
  schemaFile = path.join(backend, 'prisma/schema.prisma'),
) {
  const result = spawnSync(
    process.execPath,
    [
      require.resolve('prisma/build/index.js'),
      'migrate',
      'deploy',
      '--schema',
      schemaFile,
    ],
    {
      cwd: backend,
      env: { ...process.env, DATABASE_URL: urlFor(schema) },
      encoding: 'utf8',
      windowsHide: true,
    },
  );
  // No imprimir salida de Prisma que pueda contener la URL de conexión.
  assert.equal(
    result.status,
    0,
    'prisma migrate deploy debe finalizar correctamente',
  );
}
const rejects = (operation, code) =>
  assert.rejects(operation, code ? (error) => error.code === code : undefined);
const vehicle = (data = {}) => ({
  workshopId: ids.workshopA,
  customerId: ids.customerA,
  ...data,
});

test('punto 07: migraciones e integridad en PostgreSQL real', async (t) => {
  const prisma = client('empty_install');
  const upgrade = client('previous_version');
  const mainUpgrade = client('main_upgrade');
  const temp = mkdtempSync(path.join(os.tmpdir(), 'talleres-point07-'));
  try {
    await t.test(
      'instalación vacía y deploy repetido sin cambios',
      async () => {
        deploy('empty_install');
        deploy('empty_install');
        assert.equal(await prisma.workshop.count(), 0);
        const migrations =
          await prisma.$queryRaw`SELECT migration_name FROM _prisma_migrations WHERE finished_at IS NOT NULL ORDER BY migration_name`;
        assert.deepEqual(
          migrations.map((row) => row.migration_name),
          [
            first,
            second,
            third,
            fourth,
            fifth,
            sixth,
            seventh,
            '202611180003_google_registration',
            '202611220001_review_ts21_integrity',
            '202612070001_vehicle_photos',
            '202612080001_work_orders',
            '202612080002_vehicle_photo_uploads',
            '202612080003_work_order_statuses',
            '202612080004_work_order_management',
            '202612090001_work_order_reception',
            '202612090002_work_order_status_version',
            '202612100001_estimates',
            '202612100002_estimate_statuses',
            '202612100003_estimate_decisions',
            '202612100004_estimate_revisions',
            '202612100005_audit_events',
            '202612100005_settlement_document_kind',
            '202612100006_work_order_billing',
            '202612100007_payment_adjustments',
            '202612110001_products',
            '202612110002_stock_movements',
            '202612120001_appointments',
            '202612120002_appointment_intake',
            '202612130001_provisional_appointments',
            '202612130002_appointment_vehicle_fields',
            '202612140001_vehicle_inspection',
            '202612140002_order_settings',
            '202612140003_work_order_edits',
            '202612150001_estimate_vehicle_plate',
            '202612150002_estimate_vehicle_fields',
            '202612150003_estimate_soft_delete',
            '202612160001_manual_settlement',
            '202612160002_settlement_supplements',
            '202612160003_payment_receipts',
            '202612160004_settlement_concepts',
            '202612160005_settlement_discounts',
            '202612160006_receipt_work_description',
            '202612160007_quick_settlement_breakdown',
            '202612160008_payment_receipt_counter',
            '202612160008_vehicle_delete',
            '202612220001_google_invitation',
            '202612230001_purchases',
            '202612230002_purchase_optional_document',
            '202612230003_purchase_readings',
            '202612230004_purchase_photo_hash',
            '202612280001_purchase_photo_retention',
          ],
        );
      },
    );

    await t.test(
      'actualización de la primera migración conserva registros y agrega reglas e historial',
      async () => {
        copyFileSync(
          path.join(backend, 'prisma/schema.prisma'),
          path.join(temp, 'schema.prisma'),
        );
        mkdirSync(path.join(temp, 'migrations', first), { recursive: true });
        copyFileSync(
          path.join(backend, 'prisma/migrations/migration_lock.toml'),
          path.join(temp, 'migrations/migration_lock.toml'),
        );
        copyFileSync(
          path.join(backend, 'prisma/migrations', first, 'migration.sql'),
          path.join(temp, 'migrations', first, 'migration.sql'),
        );
        deploy('previous_version', path.join(temp, 'schema.prisma'));
        await seedDemo(upgrade);
        assert.equal(await upgrade.vehicleOwnership.count(), 0);
        await rejects(
          upgrade.vehicleOwnership.create({
            data: {
              workshopId: ids.workshopB,
              vehicleId: ids.vehicleA,
              customerId: ids.customerB,
            },
          }),
          'P2003',
        );
        await rejects(
          upgrade.vehicleOwnership.create({
            data: {
              workshopId: ids.workshopA,
              vehicleId: ids.vehicleA,
              customerId: ids.customerB,
            },
          }),
          'P2003',
        );
        await upgrade.vehicle.update({
          select: { id: true },
          where: { id: ids.vehicleA },
          data: { plate: ' ab-123 cd ' },
        });
        deploy('previous_version');
        assert.equal(await upgrade.workshop.count(), 2);
        const legacy = await upgrade.workshopSettings.findUniqueOrThrow({
          where: { workshopId: ids.workshopA },
        });
        assert.deepEqual(
          [legacy.contactPhone, legacy.locality, legacy.address],
          [null, null, null],
        );
        assert.equal(await upgrade.user.count(), 4);
        assert.equal(await upgrade.vehicle.count(), 2);
        assert.equal(
          (
            await upgrade.vehicle.findUniqueOrThrow({
              where: { id: ids.vehicleA },
            })
          ).plate,
          'AB123CD',
        );
        assert.equal(await upgrade.vehicleOwnership.count(), 2);
        // TS-20: los talleres existentes reciben configuración y numeración iniciales.
        assert.equal(await upgrade.workshopSettings.count(), 2);
        assert.deepEqual(
          (
            await upgrade.documentNumbering.findMany({
              where: { workshopId: ids.workshopA },
              orderBy: { kind: 'asc' },
            })
          ).map((n) => [n.kind, n.prefix, n.next]),
          [
            ['WORK_ORDER', 'OT-', 1],
            ['ESTIMATE', 'PRE-', 1],
            ['SETTLEMENT', 'LIQ-', 1],
          ],
        );
        await rejects(
          upgrade.vehicle.create({ data: vehicle({ plate: 'ab 123-cd' }) }),
        );
        await rejects(
          upgrade.vehicle.create({
            data: vehicle({ customerId: ids.customerB }),
          }),
        );
      },
    );

    await t.test(
      'TS-21 actualiza main sin cambiar checksums ni perder contacto o registros pendientes',
      async () => {
        const baseline = path.join(temp, 'main');
        mkdirSync(path.join(baseline, 'migrations'), { recursive: true });
        const schemaFile = path.join(baseline, 'schema.prisma');
        copyFileSync(path.join(backend, 'prisma/schema.prisma'), schemaFile);
        copyFileSync(
          path.join(backend, 'prisma/migrations/migration_lock.toml'),
          path.join(baseline, 'migrations/migration_lock.toml'),
        );
        const copyMigration = (name) => {
          mkdirSync(path.join(baseline, 'migrations', name), {
            recursive: true,
          });
          copyFileSync(
            path.join(backend, 'prisma/migrations', name, 'migration.sql'),
            path.join(baseline, 'migrations', name, 'migration.sql'),
          );
        };
        for (const [name, checksum] of mainMigrations) {
          const sql = readFileSync(
            path.join(backend, 'prisma/migrations', name, 'migration.sql'),
            'utf8',
          ).replace(/\r\n/g, '\n');
          assert.equal(
            createHash('sha256').update(sql).digest('hex'),
            checksum,
            `migración histórica intacta: ${name}`,
          );
          copyMigration(name);
        }
        deploy('main_upgrade', schemaFile);
        await seedDemo(mainUpgrade);
        const contact = {
          contactPhone: '+54 11 5555-0123',
          locality: 'Córdoba',
          address: 'Calle ficticia 123',
        };
        await mainUpgrade.workshopSettings.upsert({
          where: { workshopId: ids.workshopA },
          create: { workshopId: ids.workshopA, ...contact },
          update: contact,
        });
        const pending = await mainUpgrade.pendingRegistration.create({
          data: {
            email: 'pendiente@example.invalid',
            workshopName: 'Taller pendiente',
            ownerName: 'Dueña pendiente',
            ...contact,
            tokenHash: 'a'.repeat(64),
            expiresAt: new Date(Date.now() + 86400000),
          },
        });
        const history =
          await mainUpgrade.$queryRaw`SELECT migration_name, checksum FROM _prisma_migrations ORDER BY migration_name`;

        // La migración original de Google ya fue aplicada en desarrollo. Su extensión
        // debe conservar incluso los registros anteriores vencidos y usados.
        copyMigration('202611180003_google_registration');
        deploy('main_upgrade', schemaFile);
        const oldId = randomUUID();
        const expiry = new Date('2026-01-01T12:00:00Z');
        await mainUpgrade.$executeRaw`INSERT INTO registro_google (id, token_hash, sub, email, nombre_dueno, expira_at, usada_at)
        VALUES (${oldId}::uuid, ${'b'.repeat(64)}, 'sub-anterior', 'anterior@gmail.com', 'Dueña anterior', ${expiry}, ${expiry})`;

        copyMigration('202611220001_review_ts21_integrity');
        copyMigration('202612070001_vehicle_photos');
        deploy('main_upgrade', schemaFile);
        const oldPhotoId = randomUUID();
        await mainUpgrade.$executeRaw`INSERT INTO foto_vehiculo (id, taller_id, vehiculo_id, clave_objeto, tipo_contenido, bytes)
        VALUES (${oldPhotoId}::uuid, ${ids.workshopA}::uuid, ${ids.vehicleA}::uuid, 'foto-de-prueba.png', 'image/png', 100)`;

        deploy('main_upgrade');
        deploy('main_upgrade');
        const after =
          await mainUpgrade.$queryRaw`SELECT migration_name, checksum FROM _prisma_migrations ORDER BY migration_name`;
        assert.deepEqual(
          after.slice(0, history.length),
          history,
          'las migraciones aplicadas mantienen sus checksums',
        );
        assert.deepEqual(
          await mainUpgrade.pendingRegistration.findUniqueOrThrow({
            where: { id: pending.id },
          }),
          pending,
        );
        assert.deepEqual(
          await mainUpgrade.workshopSettings.findUniqueOrThrow({
            where: { workshopId: ids.workshopA },
            select: { contactPhone: true, locality: true, address: true },
          }),
          contact,
        );
        assert.equal(await mainUpgrade.workshop.count(), 2);
        const old = await mainUpgrade.googleRegistration.findUniqueOrThrow({
          where: { id: oldId },
        });
        assert.equal(old.createdAt.getTime(), expiry.getTime() - 30 * 60000);
        assert.deepEqual(old.usedAt, expiry);
        assert.deepEqual(old.expiresAt, expiry);
        const oldPhoto = await mainUpgrade.vehiclePhoto.findUniqueOrThrow({
          where: { id: oldPhotoId },
        });
        assert.equal(oldPhoto.status, 'READY');
        assert.equal(oldPhoto.cleanupAfter, null);
        const duplicates =
          await mainUpgrade.$queryRaw`SELECT table_name, column_name FROM information_schema.columns
        WHERE table_schema = 'main_upgrade' AND (
          (table_name = 'taller' AND column_name IN ('telefono_contacto', 'pais', 'localidad', 'direccion')) OR
          (table_name = 'registro_pendiente' AND column_name IN ('telefono_contacto', 'pais', 'direccion'))) `;
        assert.deepEqual(duplicates, [], 'sin columnas duplicadas');
      },
    );

    await t.test(
      'SQL rechaza registros Google inválidos e intentos que mezclan registro y vinculación',
      async () => {
        const registration = {
          tokenHash: 'c'.repeat(64),
          subject: 'sub-integridad',
          email: 'integridad@gmail.com',
          ownerName: 'Dueña ficticia',
          createdAt: new Date('2026-01-01T12:00:00Z'),
          expiresAt: new Date('2026-01-01T12:30:00Z'),
        };
        for (const invalid of [
          { tokenHash: 'z'.repeat(64) },
          { email: ' Mayuscula@gmail.com ' },
          { email: '' },
          { subject: '  ' },
          { expiresAt: registration.createdAt },
        ]) {
          await rejects(
            prisma.googleRegistration.create({
              data: { ...registration, ...invalid },
            }),
          );
        }
        await prisma.googleRegistration.create({ data: registration });
        const attempt = {
          registration: true,
          stateHash: 'd'.repeat(64),
          nonce: 'nonce',
          codeVerifier: 'verificador',
          expiresAt: new Date(Date.now() + 600000),
        };
        await rejects(
          prisma.googleLoginAttempt.create({
            data: { ...attempt, invitationTokenHash: 'a'.repeat(64) },
          }),
        );
        await rejects(
          prisma.googleLoginAttempt.create({
            data: {
              ...attempt,
              registration: false,
              invitationTokenHash: 'z'.repeat(64),
            },
          }),
        );
        await prisma.googleLoginAttempt.create({ data: attempt });
        // En main_upgrade hay usuarios existentes; las referencias deben ser válidas
        // para comprobar específicamente la nueva restricción de propósito.
        const session = await mainUpgrade.session.create({
          data: {
            userId: ids.ownerA,
            tokenHash: 'e'.repeat(64),
            expiresAt: attempt.expiresAt,
            idleExpiresAt: attempt.expiresAt,
          },
        });
        for (const link of [
          { userId: ids.ownerA, sessionId: session.id },
          { sessionId: session.id },
        ]) {
          await rejects(
            mainUpgrade.googleLoginAttempt.create({
              data: { ...attempt, ...link },
            }),
          );
        }
        await mainUpgrade.googleLoginAttempt.create({
          data: {
            ...attempt,
            registration: false,
            userId: ids.ownerA,
            sessionId: session.id,
          },
        });
      },
    );

    await t.test(
      'seed explícito de dos talleres repetible sin borrar cambios',
      async () => {
        await seedDemo(prisma);
        await prisma.workshop.update({
          where: { id: ids.workshopA },
          data: { name: 'Demostración editada' },
        });
        await seedDemo(prisma);
        assert.equal(await prisma.workshop.count(), 2);
        assert.equal(await prisma.user.count(), 4);
        assert.equal(await prisma.membership.count(), 4);
        assert.equal(await prisma.vehicleOwnership.count(), 2);
        assert.equal(
          (
            await prisma.workshop.findUniqueOrThrow({
              where: { id: ids.workshopA },
            })
          ).name,
          'Demostración editada',
        );
        const roles = await prisma.membership.findMany({
          where: { workshopId: ids.workshopA },
        });
        assert.deepEqual(roles.map((row) => row.role).sort(), [
          'MECHANIC',
          'OWNER',
          'RECEPTION',
        ]);
      },
    );

    await t.test(
      'un usuario no admite una segunda pertenencia, tampoco estando inactivo',
      async () => {
        await rejects(
          prisma.membership.create({
            data: {
              workshopId: ids.workshopA,
              userId: ids.ownerA,
              role: 'MECHANIC',
            },
          }),
          'P2002',
        );
        await prisma.membership.update({
          where: { userId: ids.ownerA },
          data: { status: 'INACTIVE' },
        });
        await rejects(
          prisma.membership.create({
            data: {
              workshopId: ids.workshopB,
              userId: ids.ownerA,
              role: 'OWNER',
            },
          }),
          'P2002',
        );
        await prisma.membership.update({
          where: { userId: ids.ownerA },
          data: { status: 'ACTIVE' },
        });
      },
    );

    await t.test(
      'cliente ajeno rechazado tanto al crear como al editar un vehículo',
      async () => {
        await rejects(
          prisma.vehicle.create({
            data: vehicle({ customerId: ids.customerB }),
          }),
          'P2003',
        );
        await rejects(
          prisma.vehicle.update({
            where: { id: ids.vehicleA },
            data: { customerId: ids.customerB },
          }),
          'P2003',
        );
        assert.equal(
          (
            await prisma.vehicle.findUniqueOrThrow({
              where: { id: ids.vehicleA },
            })
          ).customerId,
          ids.customerA,
        );
        assert.equal(
          await prisma.vehicleOwnership.count({
            where: { vehicleId: ids.vehicleA },
          }),
          1,
        );
      },
    );

    await t.test(
      'los registros no pueden trasladarse entre talleres alterando taller_id',
      async () => {
        await rejects(
          prisma.customer.update({
            where: { id: ids.customerA },
            data: { workshopId: ids.workshopB },
          }),
        );
        await rejects(
          prisma.vehicle.update({
            where: { id: ids.vehicleA },
            data: { workshopId: ids.workshopB, customerId: ids.customerB },
          }),
        );
        await rejects(
          prisma.membership.update({
            where: { userId: ids.ownerA },
            data: { workshopId: ids.workshopB },
          }),
        );
      },
    );

    await t.test(
      'patentes normalizadas, unicidad por taller y archivo/reactivación',
      async () => {
        const a = await prisma.vehicle.create({
          data: vehicle({ plate: ' aa-070 zz ' }),
        });
        assert.equal(a.plate, 'AA070ZZ');
        await rejects(
          prisma.vehicle.create({ data: vehicle({ plate: 'AA070ZZ' }) }),
          'P2002',
        );
        const b = await prisma.vehicle.create({
          data: vehicle({
            workshopId: ids.workshopB,
            customerId: ids.customerB,
            plate: 'AA070ZZ',
          }),
        });
        assert.equal(b.plate, a.plate);
        await prisma.vehicle.update({
          where: { id: a.id },
          data: { active: false },
        });
        await prisma.vehicle.create({ data: vehicle({ plate: 'aa070zz' }) });
        await rejects(
          prisma.vehicle.update({
            where: { id: a.id },
            data: { active: true },
          }),
        );
        await rejects(
          prisma.vehicle.create({ data: vehicle({ plate: '???' }) }),
        );
      },
    );

    await t.test(
      'la unicidad de patente resiste escrituras concurrentes',
      async () => {
        const results = await Promise.allSettled(
          [1, 2].map(() =>
            prisma.vehicle.create({ data: vehicle({ plate: 'RACE070' }) }),
          ),
        );
        assert.equal(
          results.filter((row) => row.status === 'fulfilled').length,
          1,
        );
        assert.equal(
          await prisma.vehicle.count({
            where: { workshopId: ids.workshopA, plate: 'RACE070' },
          }),
          1,
        );
      },
    );

    await t.test(
      'datos incompletos y contactos repetidos entre talleres',
      async () => {
        const contact = {
          phone: 'CONTACTO-COMPARTIDO',
          taxId: 'DOCUMENTO-DEMO',
          email: 'cliente@example.invalid',
        };
        const a = await prisma.customer.create({
          data: { workshopId: ids.workshopA, ...contact },
        });
        const b = await prisma.customer.create({
          data: { workshopId: ids.workshopB, type: 'COMPANY', ...contact },
        });
        assert.equal(a.name, null);
        assert.equal(b.taxId, a.taxId);
        for (const plate of [null, null, ' - ']) {
          const row = await prisma.vehicle.create({ data: vehicle({ plate }) });
          assert.equal(row.plate, null);
          assert.equal(row.vin, null);
        }
        await rejects(
          prisma.customer.create({
            data: { workshopId: ids.workshopA, phone: ' ' },
          }),
        );
        await rejects(
          prisma.vehicle.create({ data: vehicle({ mileage: -1 }) }),
        );
        await rejects(prisma.vehicle.create({ data: vehicle({ year: 0 }) }));
      },
    );

    await t.test(
      'cambios de propietario conservan períodos y son atómicos con rollback',
      async () => {
        const next = await prisma.customer.create({
          data: { workshopId: ids.workshopA, phone: 'NUEVO-PROPIETARIO' },
        });
        await prisma.vehicle.update({
          where: { id: ids.vehicleA },
          data: { customerId: next.id },
        });
        const history = await prisma.vehicleOwnership.findMany({
          where: { vehicleId: ids.vehicleA },
          orderBy: [
            { startedAt: 'asc' },
            { endedAt: { sort: 'asc', nulls: 'last' } },
          ],
        });
        assert.equal(history.length, 2);
        assert.equal(history[0].customerId, ids.customerA);
        assert.equal(
          history[0].endedAt.getTime(),
          history[1].startedAt.getTime(),
        );
        assert.equal(history[1].customerId, next.id);
        assert.equal(history[1].endedAt, null);
        await prisma.vehicle.update({
          where: { id: ids.vehicleA },
          data: { mileage: 100 },
        });
        assert.equal(
          await prisma.vehicleOwnership.count({
            where: { vehicleId: ids.vehicleA },
          }),
          2,
        );
        await assert.rejects(
          prisma.$transaction(async (tx) => {
            await tx.vehicle.update({
              where: { id: ids.vehicleA },
              data: { customerId: ids.customerA },
            });
            throw new Error('Fallo simulado');
          }),
          /Fallo simulado/,
        );
        assert.equal(
          (
            await prisma.vehicle.findUniqueOrThrow({
              where: { id: ids.vehicleA },
            })
          ).customerId,
          next.id,
        );
        assert.equal(
          await prisma.vehicleOwnership.count({
            where: { vehicleId: ids.vehicleA },
          }),
          2,
        );
        await rejects(
          prisma.vehicleOwnership.update({
            where: { id: history[0].id },
            data: { customerId: next.id },
          }),
        );
        await rejects(
          prisma.vehicleOwnership.delete({ where: { id: history[0].id } }),
        );
        await rejects(
          prisma.vehicleOwnership.create({
            data: {
              workshopId: ids.workshopB,
              vehicleId: ids.vehicleA,
              customerId: ids.customerB,
            },
          }),
        );
        const future = await prisma.vehicle.create({
          data: vehicle({ createdAt: new Date(Date.now() + 60000) }),
        });
        await prisma.vehicle.update({
          where: { id: future.id },
          data: { customerId: next.id },
        });
        const closed = await prisma.vehicleOwnership.findFirstOrThrow({
          where: { vehicleId: future.id, endedAt: { not: null } },
        });
        assert.ok(closed.endedAt >= closed.startedAt);
      },
    );

    await t.test(
      'actualizaciones concurrentes del propietario dejan una sola titularidad actual',
      async () => {
        const row = await prisma.vehicle.create({ data: vehicle() });
        const other = await prisma.customer.create({
          data: { workshopId: ids.workshopA, phone: 'CONCURRENTE' },
        });
        const third = await prisma.customer.create({
          data: { workshopId: ids.workshopA, phone: 'CONCURRENTE-2' },
        });
        await Promise.all(
          [other, third].map((customer) =>
            prisma.vehicle.update({
              where: { id: row.id },
              data: { customerId: customer.id },
            }),
          ),
        );
        const current = await prisma.vehicleOwnership.findMany({
          where: { vehicleId: row.id, endedAt: null },
        });
        assert.equal(current.length, 1);
        assert.equal(
          current[0].customerId,
          (await prisma.vehicle.findUniqueOrThrow({ where: { id: row.id } }))
            .customerId,
        );
        assert.equal(
          await prisma.vehicleOwnership.count({ where: { vehicleId: row.id } }),
          3,
        );
      },
    );

    await t.test(
      'SQL directo respeta normalización, relaciones y conservación del historial',
      async () => {
        const id = randomUUID();
        await prisma.$executeRaw`INSERT INTO vehiculo(id, taller_id, cliente_id, patente) VALUES (${id}::uuid, ${ids.workshopA}::uuid, ${ids.customerA}::uuid, ' sql-070 ')`;
        assert.equal(
          (await prisma.vehicle.findUniqueOrThrow({ where: { id } })).plate,
          'SQL070',
        );
        await rejects(
          prisma.$executeRaw`UPDATE vehiculo SET cliente_id = ${ids.customerB}::uuid WHERE id = ${id}::uuid`,
        );
        await rejects(prisma.customer.delete({ where: { id: ids.customerA } }));
        const nextOwner = await prisma.customer.create({
          data: { workshopId: ids.workshopA, phone: '1110000789' },
        });
        await prisma.$executeRaw`UPDATE vehiculo SET cliente_id = ${nextOwner.id}::uuid WHERE id = ${id}::uuid`;
        await rejects(prisma.vehicle.delete({ where: { id } }));
        assert.equal(
          await prisma.vehicleOwnership.count({ where: { vehicleId: id } }),
          2,
        );
        await rejects(prisma.workshop.delete({ where: { id: ids.workshopA } }));
      },
    );

    await t.test(
      'TS-62 actualiza la versión previa con talleres y vehículos existentes',
      async () => {
        const db = client('ts62_upgrade');
        try {
          const baseline = path.join(temp, 'ts62');
          cpSync(path.join(backend, 'prisma'), baseline, {
            recursive: true,
            filter: (source) =>
              !/^\d{12}_/.test(path.basename(source)) ||
              path.basename(source) < '202612120001',
          });
          deploy('ts62_upgrade', path.join(baseline, 'schema.prisma'));
          await seedDemo(db);
          const agenda = '202612120001_appointments';
          cpSync(
            path.join(backend, 'prisma/migrations', agenda),
            path.join(baseline, 'migrations', agenda),
            { recursive: true },
          );
          deploy('ts62_upgrade', path.join(baseline, 'schema.prisma'));
          const appointmentId = randomUUID();
          await db.$executeRaw`INSERT INTO turno
            (id, taller_id, cliente_id, vehiculo_id, date, "startMinute", "endMinute", reason)
            VALUES (${appointmentId}::uuid, ${ids.workshopA}::uuid, ${ids.customerA}::uuid,
              ${ids.vehicleA}::uuid, '2099-01-05', 480, 540, 'Control')`;
          deploy('ts62_upgrade');
          const vehicle = await db.vehicle.findUniqueOrThrow({
            where: { id: ids.vehicleA },
          });
          assert.equal(vehicle.customerId, ids.customerA);
          const existing = await db.appointment.findUniqueOrThrow({
            where: { id: appointmentId },
          });
          assert.equal(existing.status, 'SCHEDULED');
          assert.equal(existing.workOrderId, null);
          await rejects(
            db.appointment.create({
              data: {
                workshopId: ids.workshopA,
                customerId: ids.customerB,
                vehicleId: ids.vehicleA,
                date: new Date('2099-01-05'),
                startMinute: 480,
                endMinute: 540,
                reason: 'Control',
              },
            }),
          );
        } finally {
          await db.$disconnect();
        }
      },
    );

    await t.test(
      'TS-36 conserva las órdenes existentes y les crea el historial inicial',
      async () => {
        const ts36 = client('ts36_upgrade');
        try {
          const baseline = path.join(temp, 'ts36');
          mkdirSync(path.join(baseline, 'migrations'), { recursive: true });
          const schemaFile = path.join(baseline, 'schema.prisma');
          copyFileSync(path.join(backend, 'prisma/schema.prisma'), schemaFile);
          copyFileSync(
            path.join(backend, 'prisma/migrations/migration_lock.toml'),
            path.join(baseline, 'migrations/migration_lock.toml'),
          );
          const previous = readdirSync(path.join(backend, 'prisma/migrations'))
            .filter((name) => /^\d{12}_/.test(name) && name < '202612080003')
            .sort();
          for (const name of previous) {
            mkdirSync(path.join(baseline, 'migrations', name), {
              recursive: true,
            });
            copyFileSync(
              path.join(backend, 'prisma/migrations', name, 'migration.sql'),
              path.join(baseline, 'migrations', name, 'migration.sql'),
            );
          }
          deploy('ts36_upgrade', schemaFile);
          await seedDemo(ts36);
          const orderId = randomUUID();
          const createdAt = new Date('2026-12-01T10:00:00Z');
          await ts36.$executeRaw`INSERT INTO orden_trabajo
            (id, taller_id, cliente_id, vehiculo_id, creada_por_id, correlativo, numero, ingreso_at, mileage, problema_informado, created_at)
            VALUES (${orderId}::uuid, ${ids.workshopA}::uuid, ${ids.customerA}::uuid, ${ids.vehicleA}::uuid, ${ids.ownerA}::uuid,
              1, 'OT-0001', ${createdAt}, 1000, 'Ruido al frenar', ${createdAt})`;

          deploy('ts36_upgrade');
          const [order] =
            await ts36.$queryRaw`SELECT estado::text AS estado, version_estado, problema_informado, estado_actualizado_at, mecanico_id, diagnostico
            FROM orden_trabajo WHERE id = ${orderId}::uuid`;
          assert.deepEqual(
            {
              ...order,
              estado_actualizado_at: order.estado_actualizado_at.getTime(),
            },
            {
              estado: 'RECEIVED',
              version_estado: 0,
              problema_informado: 'Ruido al frenar',
              estado_actualizado_at: createdAt.getTime(),
              mecanico_id: null,
              diagnostico: null,
            },
          );
          const history =
            await ts36.$queryRaw`SELECT estado_anterior::text AS desde, estado_nuevo::text AS hacia, usuario_id, created_at
            FROM historial_estado_ot WHERE orden_id = ${orderId}::uuid`;
          assert.deepEqual(
            history.map((row) => ({
              ...row,
              created_at: row.created_at.getTime(),
            })),
            [
              {
                desde: null,
                hacia: 'RECEIVED',
                usuario_id: ids.ownerA,
                created_at: createdAt.getTime(),
              },
            ],
          );
          // El historial solo se agrega y las líneas solo se anulan.
          await rejects(
            ts36.$executeRaw`DELETE FROM historial_estado_ot WHERE orden_id = ${orderId}::uuid`,
          );
          await rejects(
            ts36.$executeRaw`UPDATE historial_estado_ot SET observacion = 'cambiada' WHERE orden_id = ${orderId}::uuid`,
          );
          await rejects(
            ts36.$executeRaw`UPDATE orden_trabajo SET estado = 'DELIVERED' WHERE id = ${orderId}::uuid`,
            undefined,
          );
          await rejects(
            ts36.$executeRaw`UPDATE orden_trabajo SET taller_id = ${ids.workshopB}::uuid WHERE id = ${orderId}::uuid`,
          );
          await rejects(
            ts36.$executeRaw`UPDATE orden_trabajo SET mecanico_id = ${ids.ownerB}::uuid WHERE id = ${orderId}::uuid`,
          );
        } finally {
          await ts36.$disconnect();
        }
      },
    );
  } finally {
    await Promise.all([
      prisma.$disconnect(),
      upgrade.$disconnect(),
      mainUpgrade.$disconnect(),
    ]);
    // Solo se elimina el directorio absoluto creado arriba, dentro del temp del sistema.
    assert.equal(path.dirname(temp), path.resolve(os.tmpdir()));
    assert.ok(path.basename(temp).startsWith('talleres-point07-'));
    rmSync(temp, { recursive: true, force: true });
  }
});
