const assert = require('node:assert/strict');
const { Readable } = require('node:stream');
const { test } = require('node:test');
const { NoSuchKey } = require('@aws-sdk/client-s3');
const {
  R2VehiclePhotoStorage,
} = require('../dist/modules/files/r2-vehicle-photo-storage.service');

// Cliente sustituido: no se contacta a R2.
function storageWith(send) {
  const storage = new R2VehiclePhotoStorage({
    vehiclePhotosR2: {
      accountId: 'a'.repeat(32),
      bucket: 'fotos',
      accessKeyId: 'clave',
      secretAccessKey: 'secreto',
    },
  });
  storage.client.send = send;
  return storage;
}
const object = (text, length = text.length) => ({
  Body: Readable.from([Buffer.from(text)]),
  ContentLength: length,
});

test('TS-76 · lee del bucket hasta el máximo y distingue lo que falta de una falla', async () => {
  const key = 'workshops/a/purchases/b.jpg';
  let input;
  const ok = storageWith(async (command) => {
    input = command.input;
    return object('foto');
  });
  assert.equal((await ok.readUpTo(key, 4)).toString(), 'foto');
  assert.deepEqual(input, { Bucket: 'fotos', Key: key });
  await assert.rejects(ok.readUpTo(key, 3));

  const missing = storageWith(async () => {
    throw new NoSuchKey({ message: 'no existe', $metadata: {} });
  });
  assert.equal(await missing.readUpTo(key, 10), null);
  await assert.rejects(missing.read(key, 4), NoSuchKey);

  const down = storageWith(async () => {
    throw new Error('sin conexión');
  });
  await assert.rejects(down.readUpTo(key, 10), /sin conexión/);
});

test('las fotos de vehículos siguen exigiendo el tamaño registrado', async () => {
  const storage = storageWith(async () => object('foto'));
  assert.equal((await storage.read('a.jpg', 4)).toString(), 'foto');
  await assert.rejects(storage.read('a.jpg', 5));
  const cut = storageWith(async () => object('fo', 4));
  await assert.rejects(cut.read('a.jpg', 4), /incompleto/);
});
