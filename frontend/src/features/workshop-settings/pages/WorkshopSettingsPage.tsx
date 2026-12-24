import { RecordSkeleton } from '../../../shared/ui/RecordSkeleton';
import { useEffect, useState, type SubmitEvent } from 'react';
import { Alert } from '../../../shared/ui/Alert';
import { Field } from '../../../shared/ui/Field';
import { Modal } from '../../../shared/ui/Modal';
import { TextAreaField } from '../../../shared/ui/TextAreaField';
import {
  ApiError,
  currentSessionVersion,
  toApiError,
} from '../../../shared/api/http';
import { useSession } from '../../auth/providers/session';
import {
  deleteLogo,
  getSettings,
  saveSettings,
  uploadLogo,
  type WorkshopSettings,
  type SettingsInput,
} from '../api/workshop-settings';
import { SettingsLayout } from '../components/SettingsLayout';
import { SettingsUnsavedChanges } from '../components/SettingsUnsavedChanges';

export function WorkshopSettingsPage() {
  const { state, setMe } = useSession();
  const me = state.status === 'authenticated' ? state.me : null;
  const editable = !!me?.permissions.includes('settings.manage');
  const [settings, setSettings] = useState<WorkshopSettings>();
  const [error, setError] = useState<ApiError>();
  const [message, setMessage] = useState<string>();
  const [attempt, setAttempt] = useState(0);
  const [version, setVersion] = useState(0);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [file, setFile] = useState<File>();
  const [preview, setPreview] = useState<string>();
  const [logoError, setLogoError] = useState<string>();
  const [logoInput, setLogoInput] = useState(0);
  const [logoMessage, setLogoMessage] = useState<string>();
  const [confirmLogoRemoval, setConfirmLogoRemoval] = useState(false);

  useEffect(() => {
    let active = true;
    getSettings()
      .then((value) => {
        if (active) setSettings(value);
      })
      .catch((error_) => {
        if (active) setError(toApiError(error_));
      });
    return () => {
      active = false;
    };
  }, [attempt]);
  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  function selectLogo(selected?: File) {
    setFile(undefined);
    setPreview(undefined);
    setLogoError(undefined);
    setLogoMessage(undefined);
    if (!selected) return;
    if (
      !['image/png', 'image/jpeg', 'image/webp'].includes(selected.type) ||
      selected.size > 2 * 1024 * 1024
    ) {
      setLogoError('Elegí un PNG, JPEG o WebP de hasta 2 MB.');
      return;
    }
    setFile(selected);
  }

  async function changeLogo(remove = false) {
    if (busy || (!remove && !file)) return;
    setBusy(true);
    setLogoError(undefined);
    setLogoMessage(undefined);
    try {
      const logo = remove
        ? (await deleteLogo(), null)
        : (await uploadLogo(file!)).logo;
      // Conservar los datos comerciales que todavía no se guardaron.
      setSettings((current) => (current ? { ...current, logo } : current));
      setFile(undefined);
      setPreview(undefined);
      setLogoInput((value) => value + 1);
      setLogoMessage(remove ? 'Logo eliminado.' : 'Logo guardado.');
      if (remove) setConfirmLogoRemoval(false);
    } catch (error_) {
      setLogoError(toApiError(error_).message);
    } finally {
      setBusy(false);
    }
  }

  async function save(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const value = (name: string) => {
      const entry = form.get(name);
      return typeof entry === 'string' ? entry.trim() : '';
    };
    const nullable = (name: string) => value(name) || null;
    const numbering = (kind: 'workOrder' | 'estimate') => ({
      prefix: value('numbering.' + kind + '.prefix'),
      next: Number(value('numbering.' + kind + '.next')),
    });
    const body: SettingsInput = {
      workshopName: value('workshopName'),
      taxId: nullable('taxId'),
      address: nullable('address'),
      locality: nullable('locality'),
      contactPhone: nullable('contactPhone'),
      contactEmail: nullable('contactEmail'),
      documentFooter: nullable('documentFooter'),
      defaultTerms: nullable('defaultTerms'),
      quoteValidityDays: Number(value('quoteValidityDays')),
      numbering: {
        workOrder: numbering('workOrder'),
        estimate: numbering('estimate'),
      },
    };
    setBusy(true);
    setError(undefined);
    setMessage(undefined);
    const sessionVersion = currentSessionVersion();
    try {
      const saved = await saveSettings(body);
      setSettings(saved);
      setVersion((current) => current + 1);
      setDirty(false);
      if (me && sessionVersion === currentSessionVersion())
        setMe({
          ...me,
          workshop: { ...me.workshop, name: saved.workshopName },
        });
      setMessage('Configuración guardada.');
    } catch (error_) {
      setError(toApiError(error_));
    } finally {
      setBusy(false);
    }
  }

  const fields = error?.fields ?? {};
  const settingsFallback = error ? (
    <button
      type="button"
      onClick={() => {
        setError(undefined);
        setAttempt((value) => value + 1);
      }}
    >
      Reintentar
    </button>
  ) : (
    <RecordSkeleton label="Cargando configuración…" variant="form" />
  );

  return (
    <SettingsLayout
      section="Datos del taller"
      description="Datos comerciales, documentos y numeración del taller."
      className="workshop-settings"
    >
      <SettingsUnsavedChanges
        dirty={editable && (dirty || !!file)}
        busy={busy}
      />
      {error && !settings && <Alert tone="error">{error.message}</Alert>}
      {!settings ? (
        settingsFallback
      ) : (
        <>
          {!editable && (
            <Alert tone="info">
              Tenés acceso de lectura a la configuración.
            </Alert>
          )}
          <form
            onSubmit={save}
            onChange={(event) => {
              setDirty(
                Array.from(event.currentTarget.elements).some(
                  (element) =>
                    (element instanceof HTMLTextAreaElement ||
                      (element instanceof HTMLInputElement &&
                        element.type !== 'file')) &&
                    element.value !== element.defaultValue,
                ),
              );
            }}
            noValidate
            className="settings-grid"
            aria-busy={busy}
          >
            <fieldset
              disabled={!editable || busy}
              className="settings-card settings-commercial"
              key={version + '-commercial'}
            >
              <legend className="form-section-title">Datos comerciales</legend>
              <p className="settings-card-intro">
                Identifican al taller en presupuestos, órdenes y comprobantes.
              </p>
              <div className="settings-fields">
                <Field
                  label="Nombre comercial"
                  name="workshopName"
                  defaultValue={settings.workshopName}
                  required
                  maxLength={160}
                  error={fields.workshopName}
                />
                <Field
                  label="CUIT"
                  name="taxId"
                  inputMode="numeric"
                  maxLength={13}
                  defaultValue={settings.taxId ?? ''}
                  hint="11 dígitos, con o sin guiones."
                  error={fields.taxId}
                />
                <Field
                  label="Domicilio"
                  name="address"
                  maxLength={300}
                  autoComplete="street-address"
                  defaultValue={settings.address ?? ''}
                  error={fields.address}
                />
                <Field
                  label="Ciudad o localidad"
                  name="locality"
                  maxLength={120}
                  defaultValue={settings.locality ?? ''}
                  error={fields.locality}
                />
                <Field
                  label="Teléfono de contacto"
                  name="contactPhone"
                  type="tel"
                  maxLength={40}
                  defaultValue={settings.contactPhone ?? ''}
                  error={fields.contactPhone}
                />
                <Field
                  label="Email de contacto"
                  name="contactEmail"
                  type="email"
                  maxLength={254}
                  defaultValue={settings.contactEmail ?? ''}
                  error={fields.contactEmail}
                />
              </div>
            </fieldset>
            <section
              className="settings-card logo-card"
              aria-label="Logo del taller"
            >
              <h2 className="form-section-title">Logo del taller</h2>
              <p className="field-hint">
                Se usa en presupuestos, órdenes y comprobantes.
              </p>
              {logoError && !confirmLogoRemoval && (
                <Alert tone="error">{logoError}</Alert>
              )}
              {logoMessage && <Alert tone="success">{logoMessage}</Alert>}
              {!preview && !settings.logo && (
                <p className="muted">Todavía no hay un logo cargado.</p>
              )}
              {(preview || settings.logo) && (
                <img
                  className="workshop-logo-preview"
                  src={
                    preview ??
                    '/api/workshop-settings/logo?v=' +
                      encodeURIComponent(settings.logo!.updatedAt)
                  }
                  alt={
                    preview ? 'Vista previa del logo' : 'Logo actual del taller'
                  }
                  onError={() =>
                    setLogoError(
                      'No pudimos mostrar el logo. Volvé a cargarlo.',
                    )
                  }
                />
              )}
              {editable && (
                <>
                  <Field
                    key={logoInput}
                    label="Seleccionar logo"
                    name="logo"
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    disabled={busy}
                    hint="PNG, JPEG o WebP de hasta 2 MB. Se guarda por separado de los datos comerciales."
                    onChange={(event) =>
                      selectLogo(event.currentTarget.files?.[0])
                    }
                  />
                  <div className="actions">
                    <button
                      type="button"
                      disabled={busy || !file}
                      onClick={() => void changeLogo()}
                    >
                      Guardar logo
                    </button>
                    {settings.logo && (
                      <button
                        type="button"
                        className="danger"
                        disabled={busy}
                        onClick={() => {
                          setLogoError(undefined);
                          setConfirmLogoRemoval(true);
                        }}
                      >
                        Eliminar logo
                      </button>
                    )}
                  </div>
                </>
              )}
            </section>
            <fieldset
              disabled={!editable || busy}
              className="settings-card settings-documents"
              key={version + '-documents'}
            >
              <legend className="form-section-title">
                Presupuestos y documentos
              </legend>
              <p className="settings-card-intro">
                Valores que se proponen al crear presupuestos y se imprimen en
                los PDF.
              </p>
              <div className="settings-fields">
                <Field
                  label="Vigencia del presupuesto (días)"
                  name="quoteValidityDays"
                  type="number"
                  min={1}
                  max={365}
                  defaultValue={settings.quoteValidityDays}
                  hint="De 1 a 365 días."
                  error={fields.quoteValidityDays}
                />
              </div>
              <TextAreaField
                label="Condiciones predeterminadas"
                name="defaultTerms"
                maxLength={2000}
                defaultValue={settings.defaultTerms ?? ''}
                hint="Se proponen en cada presupuesto nuevo. Hasta 2000 caracteres."
                error={fields.defaultTerms}
              />
              <TextAreaField
                label="Pie de los documentos"
                name="documentFooter"
                maxLength={1000}
                defaultValue={settings.documentFooter ?? ''}
                hint="Aparece al final de los PDF. Hasta 1000 caracteres."
                error={fields.documentFooter}
              />
            </fieldset>
            <fieldset
              disabled={!editable || busy}
              className="settings-card settings-numbering-card"
              key={version + '-numbering'}
            >
              <legend className="form-section-title">Numeración</legend>
              <p className="settings-card-intro">
                La numeración no puede retroceder: solo se puede aumentar el
                próximo número.
              </p>
              <div className="settings-numbering">
                {(['workOrder', 'estimate'] as const).map((kind) => (
                  <div className="numbering-fields" key={kind}>
                    <Field
                      label={
                        'Prefijo de ' +
                        (kind === 'workOrder' ? 'orden' : 'presupuesto')
                      }
                      name={'numbering.' + kind + '.prefix'}
                      defaultValue={settings.numbering[kind].prefix}
                      maxLength={10}
                      hint="Letras y guiones, sin números."
                      error={fields['numbering.' + kind + '.prefix']}
                    />
                    <Field
                      label={
                        kind === 'workOrder'
                          ? 'Próxima orden'
                          : 'Próximo presupuesto'
                      }
                      name={'numbering.' + kind + '.next'}
                      type="number"
                      min={1}
                      max={999999999}
                      defaultValue={settings.numbering[kind].next}
                      error={fields['numbering.' + kind + '.next']}
                    />
                  </div>
                ))}
              </div>
            </fieldset>
            {editable && (
              <div className="settings-actions settings-save">
                {error && <Alert tone="error">{error.message}</Alert>}
                {message && <Alert tone="success">{message}</Alert>}
                <button type="submit" disabled={busy}>
                  {busy ? 'Guardando…' : 'Guardar configuración'}
                </button>
              </div>
            )}
          </form>
          {confirmLogoRemoval && (
            <Modal
              title="¿Eliminar el logo del taller?"
              confirm={{ tone: 'danger', subject: settings.workshopName }}
              busy={busy}
              hideCloseButton
              onDismiss={() => setConfirmLogoRemoval(false)}
            >
              <p className="workspace-modal-message" data-tone="danger">
                El logo dejará de aparecer en los documentos del taller. Podés
                cargar otro cuando lo necesites.
              </p>
              {logoError && (
                <Alert tone="error" persistent>
                  {logoError}
                </Alert>
              )}
              <div className="workspace-modal-actions settings-confirm-actions">
                <button
                  type="button"
                  className="danger-solid"
                  disabled={busy}
                  onClick={() => void changeLogo(true)}
                >
                  {busy ? 'Eliminando…' : 'Eliminar logo'}
                </button>
                <button
                  type="button"
                  className="secondary"
                  disabled={busy}
                  onClick={() => setConfirmLogoRemoval(false)}
                >
                  Cancelar
                </button>
              </div>
            </Modal>
          )}
        </>
      )}
    </SettingsLayout>
  );
}
