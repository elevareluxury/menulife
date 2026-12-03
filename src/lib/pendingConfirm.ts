// Después de registrarse con email, la cuenta espera la confirmación por mail: /login muestra un aviso fijo (no un
// error) con "Reenviar el mail". El email viaja en sessionStorage (sólo esta pestaña), nunca en la URL.

const KEY = 'mycen_pending_confirm'

export function rememberPendingConfirm(email: string): void {
  try { sessionStorage.setItem(KEY, email.trim()) } catch { /* sin almacenamiento: el aviso sale igual, sin el email */ }
}

export function pendingConfirmEmail(): string {
  try { return sessionStorage.getItem(KEY) ?? '' } catch { return '' }
}

export function clearPendingConfirm(): void {
  try { sessionStorage.removeItem(KEY) } catch { /* nada */ }
}
