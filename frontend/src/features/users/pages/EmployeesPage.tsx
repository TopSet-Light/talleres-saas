import { RecordSkeleton } from '../../../shared/ui/RecordSkeleton';
import { type SubmitEvent, useCallback, useEffect, useState } from 'react';
import { ApiError, toApiError } from '../../../shared/api/http';
import {
  formatDateTime,
  Role,
  ROLE_LABELS,
  ROLES,
} from '../../../shared/lib/format';
import { Alert } from '../../../shared/ui/Alert';
import { Field } from '../../../shared/ui/Field';
import { Modal } from '../../../shared/ui/Modal';
import {
  createInvitation,
  Employee,
  Invitation,
  listEmployees,
  listInvitations,
  revokeInvitation,
  updateEmployee,
} from '../api/users';
import { useMe } from '../../auth/providers/session';
import { SettingsLayout } from '../../workshop-settings/components/SettingsLayout';
import { SettingsUnsavedChanges } from '../../workshop-settings/components/SettingsUnsavedChanges';

type Data = { employees: Employee[]; invitations: Invitation[] };
type Feedback = { tone: 'success' | 'error' | 'info'; message: string } | null;

export function EmployeesPage() {
  const me = useMe();
  const canInvite = !!me?.permissions.includes('employees.invite');
  const canChangeRole = !!me?.permissions.includes('employees.changeRole');
  const canDeactivate = !!me?.permissions.includes('employees.deactivate');
  const [data, setData] = useState<Data | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [inviteDirty, setInviteDirty] = useState(false);
  const [inviteError, setInviteError] = useState<ApiError | null>(null);
  const [employeeToDeactivate, setEmployeeToDeactivate] =
    useState<Employee | null>(null);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      const [employees, invitations] = await Promise.all([
        listEmployees(),
        canInvite ? listInvitations() : Promise.resolve([]),
      ]);
      setData({ employees, invitations });
    } catch (error) {
      setLoadError(toApiError(error).message);
    }
  }, [canInvite]);

  useEffect(() => {
    void load();
  }, [load]);

  async function run(key: string, action: () => Promise<string>) {
    setBusy(key);
    setFeedback(null);
    try {
      setFeedback({ tone: 'success', message: await action() });
      await load();
    } catch (error) {
      setFeedback({ tone: 'error', message: toApiError(error).message });
    } finally {
      setBusy(null);
    }
  }

  async function onInvite(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const emailValue = form.get('email');
    const email = typeof emailValue === 'string' ? emailValue : '';
    const role = form.get('role');
    setInviteError(null);
    if (typeof role !== 'string' || !ROLES.includes(role as Role)) {
      setInviteError(toApiError(new Error('Seleccioná un rol válido.')));
      return;
    }
    setBusy('invite');
    setFeedback(null);
    try {
      const invitation = await createInvitation(email, role as Role);
      formElement.reset();
      setInviteDirty(false);
      setFeedback(
        invitation.emailSent
          ? {
              tone: 'success',
              message: `Invitación enviada a ${invitation.email}. Vence el ${formatDateTime(invitation.expiresAt)}.`,
            }
          : {
              tone: 'info',
              message: `La invitación a ${invitation.email} quedó creada, pero no pudimos enviar el email. Revocala y volvé a invitar más tarde.`,
            },
      );
      await load();
    } catch (error) {
      setInviteError(toApiError(error));
    } finally {
      setBusy(null);
    }
  }

  if (loadError) {
    return (
      <SettingsLayout
        section="Equipo y accesos"
        description="Invitaciones, roles y accesos de las personas del taller."
        className="employees-settings"
      >
        <Alert tone="error">{loadError}</Alert>
        <button type="button" onClick={() => void load()}>
          Reintentar
        </button>
      </SettingsLayout>
    );
  }
  if (!data)
    return (
      <SettingsLayout
        section="Equipo y accesos"
        description="Invitaciones, roles y accesos de las personas del taller."
        className="employees-settings"
      >
        <RecordSkeleton label="Cargando empleados…" variant="rows" />
      </SettingsLayout>
    );

  return (
    <SettingsLayout
      section="Equipo y accesos"
      description="Invitaciones, roles y accesos de las personas del taller."
      className="employees-settings"
    >
      <SettingsUnsavedChanges
        dirty={canInvite && inviteDirty}
        busy={busy !== null}
      />
      {feedback && <Alert tone={feedback.tone}>{feedback.message}</Alert>}

      <div className="employees-settings-grid">
        <section
          className="settings-card employees-team"
          aria-labelledby="equipo"
        >
          <h2 id="equipo">Equipo del taller</h2>
          <p className="settings-card-intro">
            Administrá roles y accesos de cada persona.
          </p>
          <ul className="list">
            {data.employees.map((employee) => {
              let accessButtonLabel = 'Reactivar acceso';
              if (busy === employee.id) {
                accessButtonLabel = 'Guardando…';
              } else if (employee.status === 'ACTIVE') {
                accessButtonLabel = 'Desactivar acceso';
              }

              return (
                <li
                  key={employee.id}
                  className={
                    employee.status === 'INACTIVE' ? 'row inactive' : 'row'
                  }
                >
                  <div className="employee-identity">
                    <span className="employee-avatar" aria-hidden="true">
                      {employee.name
                        .trim()
                        .split(/\s+/)
                        .slice(0, 2)
                        .map((word) => word[0])
                        .join('')
                        .toUpperCase()}
                    </span>
                    <div className="row-main">
                      <strong>
                        {employee.name}
                        {employee.isCurrentUser && ' (vos)'}
                      </strong>
                      <span className="muted">{employee.email}</span>
                    </div>
                  </div>
                  <span
                    className={
                      employee.status === 'INACTIVE'
                        ? 'badge'
                        : 'badge employee-active'
                    }
                  >
                    {employee.status === 'INACTIVE'
                      ? 'Acceso desactivado'
                      : 'Activo'}
                  </span>
                  {employee.isCurrentUser ? (
                    <span className="muted">{ROLE_LABELS[employee.role]}</span>
                  ) : (
                    <div className="row-actions">
                      <label
                        className="visually-hidden"
                        htmlFor={`rol-${employee.id}`}
                      >
                        Rol de {employee.name}
                      </label>
                      <select
                        id={`rol-${employee.id}`}
                        value={employee.role}
                        disabled={busy !== null || !canChangeRole}
                        onChange={(event) => {
                          const role = event.target.value as Role;
                          void run(employee.id, async () => {
                            await updateEmployee(employee.id, { role });
                            return `${employee.name} ahora tiene el rol ${ROLE_LABELS[role]}.`;
                          });
                        }}
                      >
                        {ROLES.map((role) => (
                          <option key={role} value={role}>
                            {ROLE_LABELS[role]}
                          </option>
                        ))}
                      </select>
                      {canDeactivate && (
                        <button
                          type="button"
                          className={
                            employee.status === 'ACTIVE'
                              ? 'danger'
                              : 'secondary'
                          }
                          disabled={busy !== null}
                          onClick={() => {
                            if (employee.status === 'ACTIVE') {
                              setEmployeeToDeactivate(employee);
                            } else {
                              void run(employee.id, async () => {
                                await updateEmployee(employee.id, {
                                  status: 'ACTIVE',
                                });
                                return `Reactivaste el acceso de ${employee.name}.`;
                              });
                            }
                          }}
                        >
                          {accessButtonLabel}
                        </button>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
        {employeeToDeactivate && (
          <Modal
            title="¿Desactivar acceso?"
            confirm={{ tone: 'danger', subject: employeeToDeactivate.name }}
            busy={busy !== null}
            hideCloseButton
            onDismiss={() => setEmployeeToDeactivate(null)}
          >
            <p className="workspace-modal-message" data-tone="danger">
              Esta persona perderá acceso al taller. Podés reactivarlo desde el
              equipo.
            </p>
            <div className="workspace-modal-actions settings-confirm-actions">
              <button
                type="button"
                className="danger-solid"
                disabled={busy !== null}
                onClick={() => {
                  const { id, name } = employeeToDeactivate;
                  setEmployeeToDeactivate(null);
                  void run(id, async () => {
                    await updateEmployee(id, { status: 'INACTIVE' });
                    return `Desactivaste el acceso de ${name}.`;
                  });
                }}
              >
                Confirmar baja
              </button>
              <button
                type="button"
                className="secondary"
                disabled={busy !== null}
                onClick={() => setEmployeeToDeactivate(null)}
              >
                Cancelar
              </button>
            </div>
          </Modal>
        )}

        {canInvite && (
          <section
            className="settings-card employees-invite"
            aria-labelledby="invitar"
          >
            <h2 id="invitar">Invitar a una persona</h2>
            <p className="settings-card-intro">
              Enviá una invitación para acceder al taller.
            </p>
            {inviteError && <Alert tone="error">{inviteError.message}</Alert>}
            <form
              onSubmit={onInvite}
              onChange={(event) => {
                const form = new FormData(event.currentTarget);
                setInviteDirty(
                  form.get('email') !== '' || form.get('role') !== 'MECHANIC',
                );
              }}
              noValidate
              className="inline-form"
            >
              <Field
                label="Email"
                name="email"
                type="email"
                autoComplete="off"
                required
                error={inviteError?.fields.email}
              />
              <div className="field">
                <label htmlFor="rol-invitacion">Rol</label>
                <select id="rol-invitacion" name="role" defaultValue="MECHANIC">
                  {ROLES.map((role) => (
                    <option key={role} value={role}>
                      {ROLE_LABELS[role]}
                    </option>
                  ))}
                </select>
              </div>
              <button type="submit" disabled={busy !== null}>
                {busy === 'invite' ? 'Enviando…' : 'Enviar invitación'}
              </button>
            </form>
          </section>
        )}

        {canInvite && (
          <section
            className="settings-card employees-invitations"
            aria-labelledby="pendientes"
          >
            <h2 id="pendientes">Invitaciones pendientes</h2>
            <p className="settings-card-intro">
              Gestioná invitaciones todavía sin aceptar.
            </p>
            {data.invitations.length === 0 ? (
              <p className="muted">No hay invitaciones pendientes.</p>
            ) : (
              <ul className="list">
                {data.invitations.map((invitation) => (
                  <li key={invitation.id} className="row">
                    <div className="row-main">
                      <strong>{invitation.email}</strong>
                      <span className="muted">
                        {ROLE_LABELS[invitation.role]} · vence el{' '}
                        {formatDateTime(invitation.expiresAt)}
                      </span>
                    </div>
                    <button
                      type="button"
                      className="secondary"
                      disabled={busy !== null}
                      onClick={() =>
                        void run(invitation.id, async () => {
                          await revokeInvitation(invitation.id);
                          return `Revocaste la invitación a ${invitation.email}.`;
                        })
                      }
                    >
                      {busy === invitation.id ? 'Revocando…' : 'Revocar'}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}
      </div>
    </SettingsLayout>
  );
}
