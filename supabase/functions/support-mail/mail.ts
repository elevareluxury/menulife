// Mail de una respuesta de soporte (puro: sin red ni Deno; lo prueba tests/unit/supportMail.test.ts). Texto plano y un
// HTML simple con la paleta Amanecer, en el idioma de la consulta. El cuerpo lo escribe el equipo: se escapa siempre.

export const SUPPORT_LOCALES = ['es', 'en', 'pt', 'fr', 'de', 'it', 'zh', 'ja', 'ko', 'hi', 'ar', 'ru'] as const
export type SupportLocale = (typeof SUPPORT_LOCALES)[number]

interface MailStrings { subject: string; intro: string; footer: string }

const STRINGS: Record<SupportLocale, MailStrings> = {
  es: { subject: 'Respuesta del equipo de Mycen', intro: 'Te respondemos tu consulta', footer: 'Podés responder este mail o seguir la conversación en Mycen → Ajustes → Ayuda.' },
  en: { subject: 'Reply from the Mycen team', intro: 'Here is our reply to your request', footer: 'You can reply to this email or continue the conversation in Mycen → Settings → Help.' },
  pt: { subject: 'Resposta da equipe Mycen', intro: 'Esta é a nossa resposta à sua solicitação', footer: 'Você pode responder este e-mail ou continuar a conversa no Mycen → Ajustes → Ajuda.' },
  fr: { subject: "Réponse de l'équipe Mycen", intro: 'Voici notre réponse à votre demande', footer: 'Vous pouvez répondre à cet e-mail ou poursuivre la conversation dans Mycen → Réglages → Aide.' },
  de: { subject: 'Antwort vom Mycen-Team', intro: 'Hier ist unsere Antwort auf deine Anfrage', footer: 'Du kannst auf diese E-Mail antworten oder das Gespräch in Mycen → Einstellungen → Hilfe fortsetzen.' },
  it: { subject: 'Risposta del team di Mycen', intro: 'Ecco la nostra risposta alla tua richiesta', footer: 'Puoi rispondere a questa email o continuare la conversazione in Mycen → Impostazioni → Aiuto.' },
  zh: { subject: 'Mycen 团队的回复', intro: '这是我们对你的咨询的回复', footer: '你可以直接回复此邮件，或在 Mycen → 设置 → 帮助 中继续对话。' },
  ja: { subject: 'Mycen チームからの返信', intro: 'お問い合わせへの返信です', footer: 'このメールに返信するか、Mycen → 設定 → ヘルプ で会話を続けられます。' },
  ko: { subject: 'Mycen 팀의 답변', intro: '문의하신 내용에 대한 답변입니다', footer: '이 메일에 답장하거나 Mycen → 설정 → 도움말에서 대화를 이어갈 수 있습니다.' },
  hi: { subject: 'Mycen टीम का जवाब', intro: 'आपके अनुरोध पर हमारा जवाब', footer: 'आप इस ईमेल का जवाब दे सकते हैं या Mycen → सेटिंग्स → मदद में बातचीत जारी रख सकते हैं।' },
  ar: { subject: 'رد من فريق Mycen', intro: 'هذا ردّنا على طلبك', footer: 'يمكنك الرد على هذه الرسالة أو متابعة المحادثة في Mycen ← الإعدادات ← المساعدة.' },
  ru: { subject: 'Ответ команды Mycen', intro: 'Вот наш ответ на ваш запрос', footer: 'Вы можете ответить на это письмо или продолжить разговор в Mycen → Настройки → Помощь.' },
}

export const supportLocale = (value: unknown): SupportLocale =>
  (SUPPORT_LOCALES as readonly string[]).includes(String(value)) ? (value as SupportLocale) : 'es'

const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')

export function buildSupportMail(input: { number: number; locale: unknown; body: string }) {
  const lang = supportLocale(input.locale)
  const s = STRINGS[lang]
  const ref = `[Mycen #${Math.trunc(Number(input.number) || 0)}]`
  const body = String(input.body ?? '').replace(/\r\n?/g, '\n').trim()
  const dir = lang === 'ar' ? 'rtl' : 'ltr'
  const subject = `${ref} ${s.subject}`
  const text = `${s.intro} ${ref}:\n\n${body}\n\n—\n${s.footer}\nhttps://mycen.id/soporte\n`
  const paragraphs = body.split(/\n{2,}/).map(p => `<p style="margin:0 0 14px">${escapeHtml(p).replace(/\n/g, '<br>')}</p>`).join('')
  const html = `<!doctype html><html lang="${lang}" dir="${dir}"><body style="margin:0;background:#FBF6EF;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#2A2420">`
    + `<div style="max-width:560px;margin:0 auto;padding:28px 20px">`
    + `<p style="margin:0 0 18px;font-weight:700;font-size:18px">mycen.</p>`
    + `<p style="margin:0 0 16px;color:#6B5F57;font-size:14px">${escapeHtml(s.intro)} ${escapeHtml(ref)}</p>`
    + `<div style="background:#FFFFFF;border-radius:14px;padding:18px 20px;font-size:15.5px;line-height:1.6">${paragraphs}</div>`
    + `<p style="margin:18px 0 0;color:#6B5F57;font-size:13px;line-height:1.5">${escapeHtml(s.footer)}</p>`
    + `</div></body></html>`
  return { subject, text, html }
}

// ─── Push del chat de soporte (20261218000001): cuando la persona no tenía el chat abierto ───
const PUSH_TITLE: Record<SupportLocale, string> = {
  es: 'El equipo de Mycen te respondió', en: 'The Mycen team replied', pt: 'A equipe do Mycen respondeu',
  fr: 'L’équipe Mycen vous a répondu', de: 'Das Mycen-Team hat geantwortet', it: 'Il team di Mycen ti ha risposto',
  zh: 'Mycen 团队回复了你', ja: 'Mycen チームから返信が届きました', ko: 'Mycen 팀이 답변했습니다',
  hi: 'Mycen टीम ने जवाब दिया', ar: 'ردّ فريق Mycen عليك', ru: 'Команда Mycen ответила',
}

/** Título en el idioma de la consulta, el comienzo de la respuesta y la pantalla donde se abre el chat */
export function supportPush(input: { locale: unknown; body: string; area: unknown; number: number }) {
  const lang = supportLocale(input.locale)
  const text = String(input.body ?? '').replace(/\s+/g, ' ').trim()
  const body = text.length > 120 ? `${text.slice(0, 119)}…` : text
  const url = input.area === 'life' ? '/life?ayuda=1' : '/studio?ayuda=1'
  return { title: PUSH_TITLE[lang], body, url, tag: `support-${Math.trunc(input.number)}` }
}
