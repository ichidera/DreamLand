import { useEffect, type ReactNode } from 'react';

interface ModalShellProps {
  children: ReactNode;
  onClose: () => void;
  labelledBy: string;
  /** Extra class shared by the overlay and the dialog (`${className}-dialog`). */
  className?: string;
  testId?: string;
}

/**
 * Shared modal chrome: scrim, dialog role, Escape-to-close and body scroll lock.
 * Dialogs render their own header with a close button and their own content.
 */
export function ModalShell({ children, onClose, labelledBy, className = '', testId }: ModalShellProps) {
  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [onClose]);

  return (
    <div
      className={`modal-overlay ${className}`.trim()}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className={`modal-dialog ${className ? `${className}-dialog` : ''}`.trim()}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        data-testid={testId}
        tabIndex={-1}
      >
        {children}
      </div>
    </div>
  );
}
