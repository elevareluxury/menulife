// Respuestas preparadas de Soporte (parte 3): el panel elige la del idioma de la persona y deja editarla antes de
// mandar. El español es la fuente; cada idioma tiene las mismas claves (lo obliga el tipo).
export const MACRO_IDS = [
  'need_info', 'confirm_email', 'password', 'verify_identity', 'mfa_removed', 'data_copy', 'deleted',
  'appeal_kept', 'appeal_lifted', 'copyright',
] as const
export type MacroId = (typeof MACRO_IDS)[number]
export type MacroSet = Record<MacroId, { title: string; body: string }>
