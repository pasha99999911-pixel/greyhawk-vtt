import { X } from 'lucide-react';
import { useUiStore } from '../stores/uiStore';

export function ToastBanner() {
  const toast = useUiStore((s) => s.toast);
  const clearToast = useUiStore((s) => s.clearToast);

  if (!toast) return null;

  return (
    <div className={`toast-banner ${toast.kind === 'err' ? 'is-error' : 'is-ok'}`} role="status">
      <span>{toast.text}</span>
      <button type="button" className="btn-icon" onClick={clearToast} aria-label="Закрыть уведомление">
        <X size={14} />
      </button>
    </div>
  );
}
