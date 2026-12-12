# EP-11 · Agenda y turnos para el MVP

El [PDF de requerimientos](<requeriments/Requerimientos-SaaS-Talleres (1).pdf>), en las páginas 5 y 16, ubica EP-11 en P2 y enumera calendario, reservas, disponibilidad, recordatorios y cancelaciones. La épica quedó definida sin historias detalladas. Este backlog incorpora una primera entrega al MVP a partir del pedido de un cliente. Los criterios operativos de abajo son decisiones propuestas para validar con Recepción.

## Primera entrega

Agenda interna de una sucursal por taller. Dueño y Recepción pueden consultar la agenda, reservar para un cliente y un vehículo registrados, editar el motivo, reprogramar, cancelar, registrar una ausencia y abrir **Nuevo ingreso** cuando llega el vehículo. Si faltan fichas, se usan los flujos de alta existentes. Cada turno representa una franja de recepción y queda vinculado a la OT cuando se confirma el ingreso.

La disponibilidad surge del horario semanal del taller y de su capacidad simultánea de recepción. Se propone capacidad inicial de un turno por franja, ajustable por el dueño. Los turnos se muestran en hora argentina, siguiendo la zona usada por el proyecto. Los estados visibles son **Agendado**, **Cancelado**, **No asistió** e **Ingresado**. Reprogramar conserva el estado Agendado y registra el horario anterior.

Antes de diseñar la migración, validar con el cliente cuántos vehículos recibe en paralelo, qué duraciones usa y con qué frecuencia necesita reservar para personas o vehículos sin ficha. El backlog toma como punto de partida una duración editable y el alta previa de las fichas.

## Backend

1. **Crear el módulo de turnos y la migración.** Agregar `backend/src/modules/appointments/` y modelar el turno en Prisma con taller, cliente, vehículo, inicio y fin, motivo, estado, responsables de los cambios, fechas y vínculo opcional con una OT. Usar relaciones acotadas al taller e índices para consultas por rango. Conservar eventos de creación, reprogramación, cancelación, ausencia e ingreso con actor y fecha.

   **Aceptación.** La migración funciona sobre una base vacía y sobre la versión anterior. La base rechaza relaciones entre talleres y el historial conserva los horarios anteriores.

2. **Configurar horarios y calcular disponibilidad.** Guardar franjas semanales y capacidad simultánea por taller. Aplicar los cambios de configuración a nuevas reservas y reprogramaciones, y conservar los turnos ya agendados. Exponer la disponibilidad para un rango y una duración, y validar el cupo en la misma transacción que confirma la reserva o reprogramación. Usar intervalos con fin exclusivo para permitir turnos consecutivos. Los turnos cancelados y las ausencias dejan de ocupar cupo.

   **Aceptación.** Se rechazan rangos inválidos, horarios fuera de las franjas configuradas y reservas que superarían el cupo, incluso con solicitudes simultáneas. Una reprogramación rechazada conserva la reserva original.

3. **Exponer la API y aplicar permisos.** Definir DTO y operaciones bajo `/api/appointments` para listar por rango, consultar detalle e historial, crear, editar el motivo, reprogramar, cancelar y marcar ausencia. Resolver el taller desde la sesión. Permitir gestionar turnos a Dueño y Recepción y configurar horarios y capacidad al Dueño. Validar que cliente y vehículo pertenezcan al taller, estén activos y correspondan entre sí al reservar.

   **Aceptación.** La API exige motivo de cancelación, habilita marcar ausencia una vez terminada la franja y aplica las transiciones en el servidor. Los conflictos de cupo o estado devuelven un error que la interfaz puede distinguir.

4. **Vincular el turno con Nuevo ingreso.** Reutilizar el alta de órdenes y su transacción. Al confirmar el ingreso, revalidar el turno y las fichas, crear la OT, vincularla y pasar el turno a Ingresado de forma atómica. Mantener el motivo del turno como dato inicial editable del ingreso.

   **Aceptación.** Un reintento o dos operadores sobre el mismo turno dejan una sola OT vinculada. Si el alta falla, el turno sigue Agendado.

5. **Cubrir las reglas con pruebas HTTP e integración.** Usar `node:test` y PostgreSQL descartable.

   **Aceptación.** Las pruebas cubren permisos por rol, acceso y referencias cruzadas entre dos talleres, límites de rango en hora argentina, turnos consecutivos, cupo concurrente, liberación del horario al cancelar y creación única de la OT.

## Frontend

1. **Agregar Agenda a la navegación y mostrar el calendario.** Crear `frontend/src/features/appointments/` y la ruta autenticada `/agenda`. Mostrar semana en escritorio y un listado por día en móvil. Incluir navegación por fecha, acceso a hoy y estados de carga, vacío y error.

   **Aceptación.** Dueño y Recepción ven los turnos del período con hora, cliente, vehículo y estado. La vista usa la hora del taller aunque el navegador tenga otra zona horaria.

2. **Crear el formulario de reserva.** Abrir **Nuevo turno** desde Agenda o desde una franja. Reutilizar los buscadores de clientes y vehículos y el cliente HTTP compartido. Mostrar los horarios disponibles para la duración elegida y pedir un motivo.

   **Aceptación.** Al guardar, el turno aparece en su horario. Si otra persona tomó el último cupo, el formulario mantiene los datos y permite elegir otra franja con la disponibilidad actualizada.

3. **Agregar el detalle y las acciones del turno.** Mostrar los datos, el historial de cambios y las acciones disponibles. Permitir editar el motivo, reprogramar, cancelar con confirmación y motivo, marcar ausencia y abrir **Nuevo ingreso** con cliente, vehículo y motivo precargados. Mostrar el enlace a la OT después de confirmar el ingreso.

   **Aceptación.** Tras cada acción, la agenda y el detalle reflejan el estado devuelto por la API. Abrir o cerrar el formulario de ingreso deja el turno Agendado hasta confirmar.

4. **Agregar la configuración de horarios del taller.** Incorporar en Configuración un formulario para que el Dueño defina las franjas de cada día y la capacidad.

   **Aceptación.** La interfaz muestra errores de franjas inválidas y la agenda usa la configuración guardada al consultar disponibilidad.

5. **Probar los recorridos de Recepción.** Usar Vitest y Testing Library para cubrir navegación, creación, reprogramación, cancelación, ausencia, conflicto de horario y enlace a la OT.

   **Aceptación.** Completar en escritorio y móvil el recorrido de reservar y reprogramar dos turnos, cancelar uno y registrar el ingreso del otro. Comprobar que el turno cancelado libera la franja y que el ingresado queda asociado a una sola orden.

## Ampliación de EP-11

- **Backend.** Definir canal y anticipación de los recordatorios. Cuando se automatice el envío, cancelar o recalcular los avisos al reprogramar o cancelar, y registrar el resultado para evitar duplicados.
- **Frontend.** Agregar desde el detalle una acción manual de WhatsApp con fecha, hora y datos del taller. Si se activa el envío automático, mostrar su estado en el detalle.
- **Después de validar el uso.** Evaluar reservas públicas, contactos sin ficha, feriados y bloqueos excepcionales, y agendas por mecánico o puesto de trabajo.

**Orden sugerido de entrega.** Modelo, permisos y disponibilidad → calendario y reserva → reprogramación, cancelación y ausencias → conexión con Nuevo ingreso y prueba del recorrido completo.
