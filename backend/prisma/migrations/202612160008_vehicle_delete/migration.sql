-- Allow only the nested removal of the initial owner during a vehicle deletion.
CREATE OR REPLACE FUNCTION proteger_titularidad() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF pg_trigger_depth() < 2 THEN
    RAISE EXCEPTION 'La titularidad se registra al crear o actualizar el vehículo' USING ERRCODE = '23514';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION retirar_titularidad_inicial() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  -- Closed ownership periods stay protected by the restrictive foreign key.
  DELETE FROM titularidad_vehiculo
  WHERE taller_id = OLD.taller_id AND vehiculo_id = OLD.id
    AND cliente_id = OLD.cliente_id AND hasta IS NULL;
  RETURN OLD;
END;
$$;
CREATE TRIGGER vehiculo_retirar_titularidad_inicial
BEFORE DELETE ON vehiculo
FOR EACH ROW EXECUTE FUNCTION retirar_titularidad_inicial();
