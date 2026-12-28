import { useState } from 'react';
import { api } from '../api';
import { fileToLogo } from '../utils/ui';
import { ModalShell } from './Modals';

function LogoField({ label, value, onChange, notify }) {
  async function handleFile(e) {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try {
      onChange(await fileToLogo(file));
    } catch {
      notify('Nie udało się wczytać obrazu. Użyj pliku PNG, JPG lub WebP.', true);
    }
  }
  return (
    <div className="logo-field">
      {value ? <img src={value} alt="" /> : <span className="logo-empty" aria-hidden="true" />}
      <label className="btn btn-ghost btn-sm">
        {value ? 'Zmień' : 'Wybierz plik'}
        <input type="file" accept="image/png,image/jpeg,image/webp" aria-label={label} onChange={handleFile} />
      </label>
      {value && (
        <button type="button" className="link-btn" onClick={() => onChange('')}>
          Usuń logo
        </button>
      )}
    </div>
  );
}

/** `fields` holds [key, label, props]. Props: options, type (also textarea, checkbox, logo), wide, hint + input attributes. */
export function FormFields({ fields, form, setForm, notify }) {
  return fields.map(([key, label, { options, wide, hint, ...props } = {}]) => {
    const set = (value) => setForm((prev) => ({ ...prev, [key]: value }));
    if (props.type === 'checkbox') {
      return (
        <label key={key} className="check-row wide">
          <input type="checkbox" checked={Boolean(form[key])} onChange={(e) => set(e.target.checked)} />
          <span>{label}</span>
        </label>
      );
    }
    if (props.type === 'logo') {
      return (
        <div key={key} className={`form-group ${wide ? 'wide' : ''}`}>
          <span>{label}</span>
          <LogoField label={label} value={form[key]} onChange={set} notify={notify} />
        </div>
      );
    }
    const control = {
      ...props,
      className: `input-control ${props.type === 'color' ? 'color-input' : ''}`,
      value: form[key] ?? '',
      onChange: (e) => set(e.target.value)
    };
    return (
      <label key={key} className={`form-group ${wide ? 'wide' : ''}`}>
        <span>{label}</span>
        {options ? (
          <select {...control}>
            {options.map((o) => {
              const [value, text] = Array.isArray(o) ? o : [o, o];
              return (
                <option key={value} value={value}>
                  {text}
                </option>
              );
            })}
          </select>
        ) : props.type === 'textarea' ? (
          <textarea {...control} type={undefined} />
        ) : (
          <input {...control} />
        )}
        {hint && <small className="muted">{hint}</small>}
      </label>
    );
  });
}

/** One dialog for adding and editing any record. `toBody` can reshape or check the data before it is sent. */
export default function FormModal({
  title,
  intro,
  path,
  method = 'POST',
  initial = {},
  fields,
  toBody = (form) => form,
  submit = 'Zapisz',
  danger = false,
  done = 'Zapisano zmiany.',
  onClose,
  onSaved,
  notify
}) {
  const [form, setForm] = useState(() =>
    Object.fromEntries(fields.map(([key, , props]) => [key, initial[key] ?? (props?.type === 'checkbox' ? false : '')]))
  );
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setSaving(true);
    try {
      const result = await api(path, { method, body: toBody(form) });
      await onSaved(result);
      notify(typeof done === 'function' ? done(result) : done);
      onClose();
    } catch (err) {
      notify(err.message, true);
      setSaving(false);
    }
  }

  return (
    <ModalShell onClose={onClose} label={title} small>
      <div className="modal-header">
        <h2>{title}</h2>
        <button className="icon-btn" onClick={onClose} aria-label="Zamknij">
          &times;
        </button>
      </div>
      <div className="modal-body">
        {intro && <p className="muted">{intro}</p>}
        <form className="edit-form" onSubmit={handleSubmit}>
          <FormFields fields={fields} form={form} setForm={setForm} notify={notify} />
          <button type="submit" className={`btn wide ${danger ? 'btn-danger' : 'btn-primary'}`} disabled={saving}>
            {saving ? 'Zapisywanie...' : submit}
          </button>
        </form>
      </div>
    </ModalShell>
  );
}

export function ConfirmModal({ text, label = 'Usuń', onConfirm, onClose }) {
  return (
    <ModalShell onClose={onClose} label="Potwierdzenie" small>
      <div className="modal-body">
        <h2>Na pewno?</h2>
        <p>{text}</p>
        <div className="form-actions">
          <button
            className="btn btn-danger"
            onClick={() => {
              onClose();
              onConfirm();
            }}
          >
            {label}
          </button>
          <button className="btn btn-ghost" onClick={onClose}>
            Anuluj
          </button>
        </div>
      </div>
    </ModalShell>
  );
}
