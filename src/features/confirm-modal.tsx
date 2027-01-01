import { uk } from '../i18n/uk.ts'

interface ConfirmModalProps {
  title: string
  message: string
  confirmLabel: string
  onConfirm: () => void
  onCancel: () => void
}

export function ConfirmModal({
  title,
  message,
  confirmLabel,
  onConfirm,
  onCancel,
}: ConfirmModalProps) {
  return (
    <div className="modal-backdrop">
      <div className="person-form" style={{ maxWidth: '380px' }}>
        <h3 className="person-form__title">{title}</h3>
        <p style={{ margin: '0 0 16px', fontSize: '14px', color: '#334155', lineHeight: '1.4' }}>
          {message}
        </p>
        <div className="person-form__actions">
          <button
            type="button"
            className="button"
            style={{ background: '#b91c1c', borderColor: '#b91c1c', color: '#ffffff' }}
            onClick={onConfirm}
          >
            {confirmLabel}
          </button>
          <button type="button" className="button button--secondary" onClick={onCancel}>
            {uk.cancel}
          </button>
        </div>
      </div>
    </div>
  )
}
