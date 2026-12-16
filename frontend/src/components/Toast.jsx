import React, { useState, useCallback } from 'react';
import { CheckCircleIcon, AlertCircleIcon, InfoIcon, CloseIcon } from './Icons.jsx';

export function ToastContainer({ toasts, onDismiss }) {
  return (
    <div className="toast-container" role="status" aria-live="polite">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={`toast ${t.type} ${t.exiting ? 'toast-exit' : ''}`}
        >
          <span className="toast-icon">
            {t.type === 'success' && <CheckCircleIcon size={18} />}
            {t.type === 'error' && <AlertCircleIcon size={18} />}
            {t.type === 'info' && <InfoIcon size={18} />}
          </span>
          <span className="toast-message">{t.message}</span>
          {onDismiss && (
            <button
              type="button"
              className="toast-dismiss"
              onClick={() => onDismiss(t.id)}
              aria-label="Dismiss notification"
            >
              <CloseIcon size={14} />
            </button>
          )}
        </div>
      ))}
    </div>
  );
}

export function useToast() {
  const [toasts, setToasts] = useState([]);

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.map((t) => (t.id === id ? { ...t, exiting: true } : t)));
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 260);
  }, []);

  const addToast = useCallback((message, type = 'info') => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev, { id, message, type, exiting: false }]);
    setTimeout(() => {
      dismissToast(id);
    }, 3600);
  }, [dismissToast]);

  return { toasts, addToast, dismissToast };
}
