// Mails de las acciones de soporte (puro: sin red ni Deno; lo prueba tests/unit/adminSupportMail.test.ts). Van al email
// de la cuenta, en su idioma: comprobar identidad, link para entrar, cambiar la contraseña y aviso de que se sacó la
// verificación en dos pasos. El link se escapa siempre en el HTML.

export const MAIL_LOCALES = ['es', 'en', 'pt', 'fr', 'de', 'it', 'zh', 'ja', 'ko', 'hi', 'ar', 'ru'] as const
export type MailLocale = (typeof MAIL_LOCALES)[number]
export type SupportMailKind = 'identity' | 'login' | 'recovery' | 'mfa_removed'

interface Copy { subject: string; body: string; button?: string; footer: string }
type Pack = Record<SupportMailKind, Omit<Copy, 'footer'>> & { footer: string }

const P: Record<MailLocale, Pack> = {
  es: {
    identity: { subject: 'Confirmá que sos vos', body: 'Nos escribiste al soporte de Mycen. Para que podamos ayudarte con tu cuenta, tocá el botón y confirmá que este email es tuyo. El link vale 24 horas.', button: 'Sí, soy yo' },
    login: { subject: 'Tu link para entrar a Mycen', body: 'Te mandamos este link a pedido tuyo. Tocalo para entrar a tu cuenta (y confirmarla, si todavía no lo hiciste). Vale por poco tiempo y sirve una sola vez.', button: 'Entrar a Mycen' },
    recovery: { subject: 'Elegí una contraseña nueva', body: 'Te mandamos este link a pedido tuyo. Tocalo para elegir una contraseña nueva. Vale por poco tiempo y sirve una sola vez.', button: 'Cambiar la contraseña' },
    mfa_removed: { subject: 'Sacamos la verificación en dos pasos de tu cuenta', body: 'A pedido tuyo sacamos la verificación en dos pasos de tu cuenta de Mycen. Ya podés entrar sólo con tu contraseña (o con Google). Te recomendamos volver a activarla en Ajustes. Si no lo pediste vos, respondé este mail enseguida.' },
    footer: 'Si no pediste nada, ignorá este mail o escribinos a team@mycen.id. Nunca te vamos a pedir tu contraseña.',
  },
  en: {
    identity: { subject: 'Confirm it’s you', body: 'You contacted Mycen support. So we can help you with your account, tap the button to confirm this email is yours. The link is valid for 24 hours.', button: 'Yes, it’s me' },
    login: { subject: 'Your link to log in to Mycen', body: 'We sent you this link at your request. Tap it to log in to your account (and confirm it, if you haven’t yet). It’s valid for a short time and works only once.', button: 'Log in to Mycen' },
    recovery: { subject: 'Choose a new password', body: 'We sent you this link at your request. Tap it to choose a new password. It’s valid for a short time and works only once.', button: 'Change password' },
    mfa_removed: { subject: 'We removed two-step verification from your account', body: 'At your request, we removed two-step verification from your Mycen account. You can now log in with just your password (or Google). We recommend turning it back on in Settings. If you didn’t ask for this, reply to this email right away.' },
    footer: 'If you didn’t ask for anything, ignore this email or write to team@mycen.id. We will never ask for your password.',
  },
  pt: {
    identity: { subject: 'Confirme que é você', body: 'Você escreveu para o suporte do Mycen. Para podermos ajudar com sua conta, toque no botão e confirme que este e-mail é seu. O link vale por 24 horas.', button: 'Sim, sou eu' },
    login: { subject: 'Seu link para entrar no Mycen', body: 'Enviamos este link a seu pedido. Toque nele para entrar na sua conta (e confirmá-la, se ainda não fez isso). Vale por pouco tempo e funciona uma única vez.', button: 'Entrar no Mycen' },
    recovery: { subject: 'Escolha uma nova senha', body: 'Enviamos este link a seu pedido. Toque nele para escolher uma nova senha. Vale por pouco tempo e funciona uma única vez.', button: 'Mudar a senha' },
    mfa_removed: { subject: 'Removemos a verificação em duas etapas da sua conta', body: 'A seu pedido, removemos a verificação em duas etapas da sua conta do Mycen. Agora você pode entrar só com sua senha (ou com o Google). Recomendamos ativá-la de novo em Ajustes. Se não foi você quem pediu, responda este e-mail imediatamente.' },
    footer: 'Se você não pediu nada, ignore este e-mail ou escreva para team@mycen.id. Nunca vamos pedir sua senha.',
  },
  fr: {
    identity: { subject: 'Confirmez que c’est bien vous', body: 'Vous avez contacté l’assistance Mycen. Pour que nous puissions vous aider avec votre compte, touchez le bouton pour confirmer que cet e-mail vous appartient. Le lien est valable 24 heures.', button: 'Oui, c’est moi' },
    login: { subject: 'Votre lien pour vous connecter à Mycen', body: 'Nous vous envoyons ce lien à votre demande. Touchez-le pour vous connecter à votre compte (et le confirmer si ce n’est pas encore fait). Il est valable peu de temps et ne fonctionne qu’une fois.', button: 'Se connecter à Mycen' },
    recovery: { subject: 'Choisissez un nouveau mot de passe', body: 'Nous vous envoyons ce lien à votre demande. Touchez-le pour choisir un nouveau mot de passe. Il est valable peu de temps et ne fonctionne qu’une fois.', button: 'Changer le mot de passe' },
    mfa_removed: { subject: 'Nous avons désactivé la validation en deux étapes de votre compte', body: 'À votre demande, nous avons désactivé la validation en deux étapes de votre compte Mycen. Vous pouvez maintenant vous connecter avec votre seul mot de passe (ou Google). Nous vous conseillons de la réactiver dans Réglages. Si ce n’est pas vous qui l’avez demandé, répondez immédiatement à cet e-mail.' },
    footer: 'Si vous n’avez rien demandé, ignorez cet e-mail ou écrivez à team@mycen.id. Nous ne vous demanderons jamais votre mot de passe.',
  },
  de: {
    identity: { subject: 'Bestätige, dass du es bist', body: 'Du hast den Mycen-Support kontaktiert. Damit wir dir mit deinem Konto helfen können, tippe auf den Button und bestätige, dass diese E-Mail-Adresse dir gehört. Der Link ist 24 Stunden gültig.', button: 'Ja, ich bin es' },
    login: { subject: 'Dein Link zum Einloggen bei Mycen', body: 'Wir schicken dir diesen Link auf deinen Wunsch. Tippe darauf, um dich in dein Konto einzuloggen (und es zu bestätigen, falls noch nicht geschehen). Er gilt kurz und funktioniert nur einmal.', button: 'Bei Mycen einloggen' },
    recovery: { subject: 'Wähle ein neues Passwort', body: 'Wir schicken dir diesen Link auf deinen Wunsch. Tippe darauf, um ein neues Passwort zu wählen. Er gilt kurz und funktioniert nur einmal.', button: 'Passwort ändern' },
    mfa_removed: { subject: 'Wir haben die Zwei-Schritt-Verifizierung deines Kontos entfernt', body: 'Auf deinen Wunsch haben wir die Zwei-Schritt-Verifizierung deines Mycen-Kontos entfernt. Du kannst dich jetzt nur mit deinem Passwort (oder Google) einloggen. Wir empfehlen, sie in den Einstellungen wieder zu aktivieren. Wenn du das nicht angefordert hast, antworte sofort auf diese E-Mail.' },
    footer: 'Wenn du nichts angefordert hast, ignoriere diese E-Mail oder schreib an team@mycen.id. Wir fragen dich niemals nach deinem Passwort.',
  },
  it: {
    identity: { subject: 'Conferma che sei tu', body: 'Hai scritto all’assistenza di Mycen. Per poterti aiutare con il tuo account, tocca il pulsante e conferma che questa email è tua. Il link vale 24 ore.', button: 'Sì, sono io' },
    login: { subject: 'Il tuo link per accedere a Mycen', body: 'Ti mandiamo questo link su tua richiesta. Toccalo per accedere al tuo account (e confermarlo, se non l’hai ancora fatto). Vale per poco tempo e funziona una sola volta.', button: 'Accedi a Mycen' },
    recovery: { subject: 'Scegli una nuova password', body: 'Ti mandiamo questo link su tua richiesta. Toccalo per scegliere una nuova password. Vale per poco tempo e funziona una sola volta.', button: 'Cambia la password' },
    mfa_removed: { subject: 'Abbiamo rimosso la verifica in due passaggi dal tuo account', body: 'Su tua richiesta abbiamo rimosso la verifica in due passaggi dal tuo account Mycen. Ora puoi accedere solo con la password (o con Google). Ti consigliamo di riattivarla in Impostazioni. Se non l’hai chiesto tu, rispondi subito a questa email.' },
    footer: 'Se non hai chiesto nulla, ignora questa email o scrivi a team@mycen.id. Non ti chiederemo mai la password.',
  },
  zh: {
    identity: { subject: '请确认是你本人', body: '你联系了 Mycen 客服。为了帮助你处理账户，请点按按钮，确认这个邮箱属于你。链接 24 小时内有效。', button: '是的，是我' },
    login: { subject: '你的 Mycen 登录链接', body: '应你的要求，我们发送了这个链接。点按即可登录你的账户（如果尚未确认账户，也会一并确认）。链接有效期很短，且只能使用一次。', button: '登录 Mycen' },
    recovery: { subject: '设置新密码', body: '应你的要求，我们发送了这个链接。点按即可设置新密码。链接有效期很短，且只能使用一次。', button: '修改密码' },
    mfa_removed: { subject: '我们已移除你账户的两步验证', body: '应你的要求，我们已移除你 Mycen 账户的两步验证。现在你只需密码（或 Google）即可登录。建议你在“设置”中重新开启。如果这不是你的请求，请立即回复此邮件。' },
    footer: '如果你没有提出任何请求，请忽略此邮件或写信至 team@mycen.id。我们绝不会向你索要密码。',
  },
  ja: {
    identity: { subject: 'ご本人確認のお願い', body: 'Mycen サポートへのお問い合わせありがとうございます。アカウントについてお手伝いするため、ボタンをタップして、このメールアドレスがご本人のものであることを確認してください。リンクの有効期限は24時間です。', button: 'はい、本人です' },
    login: { subject: 'Mycen へのログインリンク', body: 'ご依頼によりこのリンクをお送りします。タップするとアカウントにログインできます（未確認のアカウントは確認も完了します）。有効期限は短く、1回だけ使えます。', button: 'Mycen にログイン' },
    recovery: { subject: '新しいパスワードを設定してください', body: 'ご依頼によりこのリンクをお送りします。タップして新しいパスワードを設定してください。有効期限は短く、1回だけ使えます。', button: 'パスワードを変更' },
    mfa_removed: { subject: 'アカウントの2段階認証を解除しました', body: 'ご依頼により、Mycen アカウントの2段階認証を解除しました。今後はパスワード（または Google）だけでログインできます。設定から再度有効にすることをおすすめします。ご依頼に心当たりがない場合は、すぐにこのメールに返信してください。' },
    footer: 'お心当たりがない場合は、このメールを無視するか team@mycen.id までご連絡ください。パスワードをお尋ねすることは絶対にありません。',
  },
  ko: {
    identity: { subject: '본인임을 확인해 주세요', body: 'Mycen 고객 지원에 문의하셨습니다. 계정 관련 도움을 드리기 위해 버튼을 눌러 이 이메일이 본인 것임을 확인해 주세요. 링크는 24시간 동안 유효합니다.', button: '네, 본인입니다' },
    login: { subject: 'Mycen 로그인 링크', body: '요청하신 링크를 보내드립니다. 누르면 계정에 로그인됩니다(아직 계정을 인증하지 않았다면 인증도 완료됩니다). 유효 시간이 짧고 한 번만 사용할 수 있습니다.', button: 'Mycen에 로그인' },
    recovery: { subject: '새 비밀번호를 설정하세요', body: '요청하신 링크를 보내드립니다. 눌러서 새 비밀번호를 설정하세요. 유효 시간이 짧고 한 번만 사용할 수 있습니다.', button: '비밀번호 변경' },
    mfa_removed: { subject: '계정의 2단계 인증을 해제했습니다', body: '요청에 따라 Mycen 계정의 2단계 인증을 해제했습니다. 이제 비밀번호(또는 Google)만으로 로그인할 수 있습니다. 설정에서 다시 켜시길 권장합니다. 직접 요청하지 않으셨다면 지금 바로 이 메일에 답장해 주세요.' },
    footer: '요청하신 적이 없다면 이 메일을 무시하거나 team@mycen.id로 연락해 주세요. 비밀번호는 절대 묻지 않습니다.',
  },
  hi: {
    identity: { subject: 'पुष्टि करें कि यह आप ही हैं', body: 'आपने Mycen सहायता से संपर्क किया। आपके खाते में मदद के लिए, बटन दबाकर पुष्टि करें कि यह ईमेल आपका है। लिंक 24 घंटे तक मान्य है।', button: 'हाँ, मैं ही हूँ' },
    login: { subject: 'Mycen में लॉग इन करने का आपका लिंक', body: 'आपके अनुरोध पर हमने यह लिंक भेजा है। अपने खाते में लॉग इन करने के लिए इसे दबाएँ (और अगर अभी तक नहीं किया है तो खाते की पुष्टि भी हो जाएगी)। यह थोड़े समय के लिए मान्य है और सिर्फ़ एक बार काम करता है।', button: 'Mycen में लॉग इन करें' },
    recovery: { subject: 'नया पासवर्ड चुनें', body: 'आपके अनुरोध पर हमने यह लिंक भेजा है। नया पासवर्ड चुनने के लिए इसे दबाएँ। यह थोड़े समय के लिए मान्य है और सिर्फ़ एक बार काम करता है।', button: 'पासवर्ड बदलें' },
    mfa_removed: { subject: 'हमने आपके खाते से दो-चरणीय सत्यापन हटा दिया', body: 'आपके अनुरोध पर हमने आपके Mycen खाते से दो-चरणीय सत्यापन हटा दिया है। अब आप सिर्फ़ अपने पासवर्ड (या Google) से लॉग इन कर सकते हैं। हम सलाह देते हैं कि इसे सेटिंग्स में फिर से चालू करें। अगर आपने यह अनुरोध नहीं किया, तो तुरंत इस ईमेल का जवाब दें।' },
    footer: 'अगर आपने कुछ नहीं माँगा, तो इस ईमेल को अनदेखा करें या team@mycen.id पर लिखें। हम कभी आपका पासवर्ड नहीं माँगेंगे।',
  },
  ar: {
    identity: { subject: 'أكّد أنك أنت', body: 'راسلت دعم Mycen. لنتمكن من مساعدتك في حسابك، اضغط الزر لتأكيد أن هذا البريد يخصك. الرابط صالح لمدة 24 ساعة.', button: 'نعم، أنا' },
    login: { subject: 'رابط الدخول إلى Mycen', body: 'أرسلنا هذا الرابط بناءً على طلبك. اضغطه للدخول إلى حسابك (وتأكيده إن لم تفعل بعد). صالح لوقت قصير ويعمل مرة واحدة فقط.', button: 'الدخول إلى Mycen' },
    recovery: { subject: 'اختر كلمة مرور جديدة', body: 'أرسلنا هذا الرابط بناءً على طلبك. اضغطه لاختيار كلمة مرور جديدة. صالح لوقت قصير ويعمل مرة واحدة فقط.', button: 'تغيير كلمة المرور' },
    mfa_removed: { subject: 'أزلنا التحقق بخطوتين من حسابك', body: 'بناءً على طلبك، أزلنا التحقق بخطوتين من حسابك في Mycen. يمكنك الآن الدخول بكلمة المرور فقط (أو بحساب Google). ننصحك بتفعيله مجددًا من الإعدادات. إن لم تطلب ذلك، ردّ على هذه الرسالة فورًا.' },
    footer: 'إن لم تطلب شيئًا، تجاهل هذه الرسالة أو راسل team@mycen.id. لن نطلب منك كلمة المرور أبدًا.',
  },
  ru: {
    identity: { subject: 'Подтвердите, что это вы', body: 'Вы обратились в поддержку Mycen. Чтобы мы могли помочь с вашим аккаунтом, нажмите кнопку и подтвердите, что эта почта ваша. Ссылка действует 24 часа.', button: 'Да, это я' },
    login: { subject: 'Ваша ссылка для входа в Mycen', body: 'Мы отправили эту ссылку по вашему запросу. Нажмите её, чтобы войти в аккаунт (и подтвердить его, если вы ещё этого не сделали). Она действует недолго и срабатывает один раз.', button: 'Войти в Mycen' },
    recovery: { subject: 'Выберите новый пароль', body: 'Мы отправили эту ссылку по вашему запросу. Нажмите её, чтобы выбрать новый пароль. Она действует недолго и срабатывает один раз.', button: 'Сменить пароль' },
    mfa_removed: { subject: 'Мы отключили двухэтапную проверку в вашем аккаунте', body: 'По вашему запросу мы отключили двухэтапную проверку в аккаунте Mycen. Теперь можно входить только с паролем (или через Google). Рекомендуем снова включить её в Настройках. Если вы этого не просили, сразу ответьте на это письмо.' },
    footer: 'Если вы ничего не запрашивали, проигнорируйте письмо или напишите на team@mycen.id. Мы никогда не попросим ваш пароль.',
  },
}

export const mailLocale = (value: unknown): MailLocale =>
  (MAIL_LOCALES as readonly string[]).includes(String(value)) ? (value as MailLocale) : 'es'

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')

/** Sólo links de Mycen o de la API de Supabase (https); cualquier otra cosa no se pone en un botón */
export function safeMailLink(url: string | undefined): string | null {
  if (!url) return null
  try {
    const u = new URL(url)
    return u.protocol === 'https:' ? u.toString() : null
  } catch {
    return null
  }
}

export function buildActionMail(kind: SupportMailKind, input: { locale: unknown; link?: string; number?: number }) {
  const lang = mailLocale(input.locale)
  const pack = P[lang]
  const c = pack[kind]
  const link = safeMailLink(input.link)
  const ref = input.number ? ` [Mycen #${Math.trunc(input.number)}]` : ''
  const subject = `${c.subject}${ref}`
  const text = `${c.body}\n\n${link && c.button ? `${c.button}: ${link}\n\n` : ''}—\n${pack.footer}\n`
  const dir = lang === 'ar' ? 'rtl' : 'ltr'
  const button = link && c.button
    ? `<p style="margin:20px 0"><a href="${esc(link)}" style="display:inline-block;background:#2A2420;color:#FBF6EF;text-decoration:none;font-weight:700;padding:12px 20px;border-radius:12px">${esc(c.button)}</a></p>`
    : ''
  const html = `<!doctype html><html lang="${lang}" dir="${dir}"><body style="margin:0;background:#FBF6EF;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#2A2420">`
    + `<div style="max-width:560px;margin:0 auto;padding:28px 20px">`
    + `<p style="margin:0 0 18px;font-weight:700;font-size:18px">mycen.</p>`
    + `<div style="background:#FFFFFF;border-radius:14px;padding:18px 20px;font-size:15.5px;line-height:1.6">`
    + `<p style="margin:0">${esc(c.body)}</p>${button}</div>`
    + `<p style="margin:18px 0 0;color:#6B5F57;font-size:13px;line-height:1.5">${esc(pack.footer)}</p>`
    + `</div></body></html>`
  return { subject, text, html }
}

// ─── Aviso de suspensión (DSA art. 17): qué se restringió, por qué (la regla), el detalle y cómo pedir revisión ───
export const SUSPENSION_RULES = ['spam', 'scam', 'impersonation', 'hate', 'violence', 'sexual', 'illegal', 'copyright', 'privacy', 'other'] as const
type Rule = (typeof SUSPENSION_RULES)[number]
interface SuspensionCopy {
  subject: string
  body: (handle: string, rule: string) => string
  detail: string
  appeal: string
  rules: Record<Rule, string>
}
const S: Record<MailLocale, SuspensionCopy> = {
  es: { subject: 'Suspendimos tu perfil de Mycen', body: (h, r) => `Una persona del equipo de Mycen suspendió tu perfil mycen.id/${h} porque incumple esta regla de contenido: ${r}. Mientras tanto no se ve tu página, ni tus proyectos, ni tu tarjeta de contacto. Podés seguir entrando y editando.`, detail: 'Detalle', appeal: 'Si creés que es un error, entrá a Mycen Studio y tocá "Pedir revisión", o respondé este mail. Lo revisa una persona. Reglas: mycen.id/terminos#reglas',
    rules: { spam: 'spam o contenido engañoso', scam: 'estafa o fraude', impersonation: 'suplantación de identidad', hate: 'odio o acoso', violence: 'violencia o amenazas', sexual: 'contenido sexual', illegal: 'contenido ilegal', copyright: 'derechos de autor', privacy: 'datos privados de otra persona', other: 'otra regla de contenido' } },
  en: { subject: 'We suspended your Mycen profile', body: (h, r) => `A person on the Mycen team suspended your profile mycen.id/${h} because it breaks this content rule: ${r}. In the meantime your page, projects and contact card aren’t visible. You can still log in and edit.`, detail: 'Details', appeal: 'If you think it’s a mistake, open Mycen Studio and tap "Request a review", or reply to this email. A person will review it. Rules: mycen.id/terminos#reglas',
    rules: { spam: 'spam or misleading content', scam: 'scam or fraud', impersonation: 'impersonation', hate: 'hate or harassment', violence: 'violence or threats', sexual: 'sexual content', illegal: 'illegal content', copyright: 'copyright', privacy: 'someone else’s private data', other: 'another content rule' } },
  pt: { subject: 'Suspendemos seu perfil do Mycen', body: (h, r) => `Uma pessoa da equipe do Mycen suspendeu seu perfil mycen.id/${h} porque ele viola esta regra de conteúdo: ${r}. Enquanto isso, sua página, seus projetos e seu cartão de contato não aparecem. Você continua podendo entrar e editar.`, detail: 'Detalhe', appeal: 'Se achar que é um erro, entre no Mycen Studio e toque em "Pedir revisão", ou responda este e-mail. Uma pessoa vai revisar. Regras: mycen.id/terminos#reglas',
    rules: { spam: 'spam ou conteúdo enganoso', scam: 'golpe ou fraude', impersonation: 'falsa identidade', hate: 'ódio ou assédio', violence: 'violência ou ameaças', sexual: 'conteúdo sexual', illegal: 'conteúdo ilegal', copyright: 'direitos autorais', privacy: 'dados privados de outra pessoa', other: 'outra regra de conteúdo' } },
  fr: { subject: 'Nous avons suspendu votre profil Mycen', body: (h, r) => `Une personne de l’équipe Mycen a suspendu votre profil mycen.id/${h} car il enfreint cette règle de contenu : ${r}. En attendant, votre page, vos projets et votre carte de contact ne sont plus visibles. Vous pouvez toujours vous connecter et modifier.`, detail: 'Détail', appeal: 'Si vous pensez qu’il s’agit d’une erreur, ouvrez Mycen Studio et touchez « Demander un réexamen », ou répondez à cet e-mail. Une personne l’examinera. Règles : mycen.id/terminos#reglas',
    rules: { spam: 'spam ou contenu trompeur', scam: 'arnaque ou fraude', impersonation: 'usurpation d’identité', hate: 'haine ou harcèlement', violence: 'violence ou menaces', sexual: 'contenu sexuel', illegal: 'contenu illégal', copyright: 'droit d’auteur', privacy: 'données privées d’une autre personne', other: 'autre règle de contenu' } },
  de: { subject: 'Wir haben dein Mycen-Profil gesperrt', body: (h, r) => `Eine Person aus dem Mycen-Team hat dein Profil mycen.id/${h} gesperrt, weil es gegen diese Inhaltsregel verstößt: ${r}. Solange sind deine Seite, deine Projekte und deine Kontaktkarte nicht sichtbar. Du kannst dich weiter einloggen und bearbeiten.`, detail: 'Details', appeal: 'Wenn du denkst, dass es ein Fehler ist, öffne Mycen Studio und tippe auf „Überprüfung beantragen" oder antworte auf diese E-Mail. Eine Person prüft es. Regeln: mycen.id/terminos#reglas',
    rules: { spam: 'Spam oder irreführende Inhalte', scam: 'Betrug', impersonation: 'Identitätsanmaßung', hate: 'Hass oder Belästigung', violence: 'Gewalt oder Drohungen', sexual: 'sexuelle Inhalte', illegal: 'illegale Inhalte', copyright: 'Urheberrecht', privacy: 'private Daten einer anderen Person', other: 'andere Inhaltsregel' } },
  it: { subject: 'Abbiamo sospeso il tuo profilo Mycen', body: (h, r) => `Una persona del team di Mycen ha sospeso il tuo profilo mycen.id/${h} perché viola questa regola sui contenuti: ${r}. Nel frattempo la tua pagina, i tuoi progetti e il tuo biglietto da visita non sono visibili. Puoi continuare ad accedere e a modificare.`, detail: 'Dettaglio', appeal: 'Se pensi che sia un errore, apri Mycen Studio e tocca "Chiedi una revisione", oppure rispondi a questa email. La esaminerà una persona. Regole: mycen.id/terminos#reglas',
    rules: { spam: 'spam o contenuti ingannevoli', scam: 'truffa o frode', impersonation: 'furto d’identità', hate: 'odio o molestie', violence: 'violenza o minacce', sexual: 'contenuti sessuali', illegal: 'contenuti illegali', copyright: 'diritto d’autore', privacy: 'dati privati di un’altra persona', other: 'altra regola sui contenuti' } },
  zh: { subject: '我们已停用你的 Mycen 主页', body: (h, r) => `Mycen 团队成员停用了你的主页 mycen.id/${h}，因为它违反了以下内容规则：${r}。在此期间，你的页面、项目和联系人卡片都不可见。你仍然可以登录并编辑。`, detail: '详情', appeal: '如果你认为这是误判，请打开 Mycen Studio 并点按“申请复审”，或直接回复此邮件。会有工作人员审核。规则：mycen.id/terminos#reglas',
    rules: { spam: '垃圾信息或误导性内容', scam: '诈骗或欺诈', impersonation: '冒充他人', hate: '仇恨或骚扰', violence: '暴力或威胁', sexual: '色情内容', illegal: '违法内容', copyright: '版权', privacy: '他人的隐私数据', other: '其他内容规则' } },
  ja: { subject: 'Mycen のプロフィールを停止しました', body: (h, r) => `Mycen チームの担当者が、プロフィール mycen.id/${h} を停止しました。次のコンテンツのルールに違反しているためです：${r}。その間、ページ、プロジェクト、連絡先カードは表示されません。ログインと編集は引き続きできます。`, detail: '詳細', appeal: '誤りだと思われる場合は、Mycen Studio を開いて「再審査を依頼」をタップするか、このメールに返信してください。担当者が確認します。ルール：mycen.id/terminos#reglas',
    rules: { spam: 'スパムや誤解を招く内容', scam: '詐欺', impersonation: 'なりすまし', hate: 'ヘイトや嫌がらせ', violence: '暴力や脅迫', sexual: '性的なコンテンツ', illegal: '違法なコンテンツ', copyright: '著作権', privacy: '他人の個人情報', other: 'その他のコンテンツのルール' } },
  ko: { subject: 'Mycen 프로필을 정지했어요', body: (h, r) => `Mycen 팀원이 프로필 mycen.id/${h}을(를) 정지했어요. 다음 콘텐츠 규칙을 어겼기 때문이에요: ${r}. 그동안 페이지, 프로젝트, 연락처 카드는 보이지 않아요. 로그인과 편집은 계속할 수 있어요.`, detail: '세부 내용', appeal: '잘못됐다고 생각하면 Mycen Studio를 열고 "재검토 요청"을 누르거나 이 메일에 답장해 주세요. 팀원이 직접 검토해요. 규칙: mycen.id/terminos#reglas',
    rules: { spam: '스팸 또는 오해를 부르는 콘텐츠', scam: '사기', impersonation: '사칭', hate: '혐오 또는 괴롭힘', violence: '폭력 또는 위협', sexual: '성적인 콘텐츠', illegal: '불법 콘텐츠', copyright: '저작권', privacy: '다른 사람의 개인 정보', other: '기타 콘텐츠 규칙' } },
  hi: { subject: 'हमने आपकी Mycen प्रोफ़ाइल निलंबित की', body: (h, r) => `Mycen टीम के एक व्यक्ति ने आपकी प्रोफ़ाइल mycen.id/${h} निलंबित की है, क्योंकि यह सामग्री का यह नियम तोड़ती है: ${r}। इस दौरान आपका पेज, प्रोजेक्ट और संपर्क कार्ड नहीं दिखेंगे। आप लॉग इन और बदलाव करते रह सकते हैं।`, detail: 'विवरण', appeal: 'अगर आपको लगता है कि यह गलती है, तो Mycen Studio खोलें और "समीक्षा का अनुरोध करें" दबाएँ, या इस ईमेल का जवाब दें। एक व्यक्ति इसकी समीक्षा करेगा। नियम: mycen.id/terminos#reglas',
    rules: { spam: 'स्पैम या भ्रामक सामग्री', scam: 'घोटाला या धोखाधड़ी', impersonation: 'किसी और की पहचान अपनाना', hate: 'नफ़रत या उत्पीड़न', violence: 'हिंसा या धमकी', sexual: 'यौन सामग्री', illegal: 'गैरकानूनी सामग्री', copyright: 'कॉपीराइट', privacy: 'किसी और का निजी डेटा', other: 'सामग्री का कोई और नियम' } },
  ar: { subject: 'أوقفنا ملفك في Mycen', body: (h, r) => `أوقف شخص من فريق Mycen ملفك mycen.id/${h} لأنه يخالف قاعدة المحتوى هذه: ${r}. خلال ذلك لا تظهر صفحتك ولا مشاريعك ولا بطاقة الاتصال. ما زال بإمكانك الدخول والتعديل.`, detail: 'التفاصيل', appeal: 'إن كنت تعتقد أنه خطأ، افتح Mycen Studio واضغط "طلب مراجعة"، أو ردّ على هذه الرسالة. سيراجعه شخص من الفريق. القواعد: mycen.id/terminos#reglas',
    rules: { spam: 'رسائل مزعجة أو محتوى مضلل', scam: 'احتيال', impersonation: 'انتحال الهوية', hate: 'كراهية أو تحرش', violence: 'عنف أو تهديد', sexual: 'محتوى جنسي', illegal: 'محتوى غير قانوني', copyright: 'حقوق النشر', privacy: 'بيانات خاصة لشخص آخر', other: 'قاعدة محتوى أخرى' } },
  ru: { subject: 'Мы заблокировали ваш профиль Mycen', body: (h, r) => `Сотрудник команды Mycen заблокировал ваш профиль mycen.id/${h}, потому что он нарушает правило контента: ${r}. Пока что ваша страница, проекты и карточка контакта не видны. Входить и редактировать по-прежнему можно.`, detail: 'Подробности', appeal: 'Если вы считаете это ошибкой, откройте Mycen Studio и нажмите «Запросить пересмотр» или ответьте на это письмо. Его рассмотрит человек. Правила: mycen.id/terminos#reglas',
    rules: { spam: 'спам или вводящий в заблуждение контент', scam: 'мошенничество', impersonation: 'выдача себя за другого', hate: 'ненависть или травля', violence: 'насилие или угрозы', sexual: 'сексуальный контент', illegal: 'незаконный контент', copyright: 'авторские права', privacy: 'личные данные другого человека', other: 'другое правило контента' } },
}

export function buildSuspensionMail(input: { locale: unknown; handle: string; rule: unknown; detail?: string | null }) {
  const lang = mailLocale(input.locale)
  const c = S[lang]
  const rule: Rule = (SUSPENSION_RULES as readonly string[]).includes(String(input.rule)) ? (input.rule as Rule) : 'other'
  const handle = String(input.handle ?? '').replace(/[^\p{L}\p{N}/_.-]/gu, '').slice(0, 80)
  const body = c.body(handle, c.rules[rule])
  const detail = String(input.detail ?? '').replace(/\s+/g, ' ').trim().slice(0, 300)
  const text = `${body}\n\n${detail ? `${c.detail}: ${detail}\n\n` : ''}${c.appeal}\n\n—\n${P[lang].footer}\n`
  const dir = lang === 'ar' ? 'rtl' : 'ltr'
  const html = `<!doctype html><html lang="${lang}" dir="${dir}"><body style="margin:0;background:#FBF6EF;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#2A2420">`
    + `<div style="max-width:560px;margin:0 auto;padding:28px 20px">`
    + `<p style="margin:0 0 18px;font-weight:700;font-size:18px">mycen.</p>`
    + `<div style="background:#FFFFFF;border-radius:14px;padding:18px 20px;font-size:15.5px;line-height:1.6">`
    + `<p style="margin:0 0 12px">${esc(body)}</p>`
    + (detail ? `<p style="margin:0 0 12px"><strong>${esc(c.detail)}:</strong> ${esc(detail)}</p>` : '')
    + `<p style="margin:0">${esc(c.appeal)}</p></div>`
    + `<p style="margin:18px 0 0;color:#6B5F57;font-size:13px;line-height:1.5">${esc(P[lang].footer)}</p>`
    + `</div></body></html>`
  return { subject: c.subject, text, html }
}

// Diseño compartido de los mails nuevos: párrafos escapados, botón opcional (sólo https) y el pie del idioma
function layout(lang: MailLocale, paragraphs: string[], button?: { label: string; link: string | null }) {
  const dir = lang === 'ar' ? 'rtl' : 'ltr'
  const btn = button?.link
    ? `<p style="margin:20px 0"><a href="${esc(button.link)}" style="display:inline-block;background:#2A2420;color:#FBF6EF;text-decoration:none;font-weight:700;padding:12px 20px;border-radius:12px">${esc(button.label)}</a></p>`
    : ''
  const html = `<!doctype html><html lang="${lang}" dir="${dir}"><body style="margin:0;background:#FBF6EF;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#2A2420">`
    + `<div style="max-width:560px;margin:0 auto;padding:28px 20px">`
    + `<p style="margin:0 0 18px;font-weight:700;font-size:18px">mycen.</p>`
    + `<div style="background:#FFFFFF;border-radius:14px;padding:18px 20px;font-size:15.5px;line-height:1.6">`
    + paragraphs.map((p, i) => `<p style="margin:${i ? '12px' : '0'} 0 0">${esc(p)}</p>`).join('') + btn + `</div>`
    + `<p style="margin:18px 0 0;color:#6B5F57;font-size:13px;line-height:1.5">${esc(P[lang].footer)}</p>`
    + `</div></body></html>`
  const text = `${paragraphs.join('\n\n')}\n\n${button?.link ? `${button.label}: ${button.link}\n\n` : ''}—\n${P[lang].footer}\n`
  return { text, html }
}

// ─── Copia de los datos de quien no puede entrar (GDPR art. 15/20): link firmado de 7 días al email de la cuenta ───
const X: Record<MailLocale, { subject: string; body: string; button: string; note: string }> = {
  es: { subject: 'Tu copia de los datos de Mycen', body: 'A pedido tuyo armamos una copia de todos los datos de tu cuenta de Mycen (perfiles, módulos, mensajes, suscriptores y Life OS) en un archivo JSON.', button: 'Descargar mis datos', note: 'El link vale 7 días; después el archivo se borra. Nadie del equipo lo abre.' },
  en: { subject: 'Your copy of your Mycen data', body: 'At your request, we put together a copy of all the data in your Mycen account (profiles, modules, messages, subscribers and Life OS) in a JSON file.', button: 'Download my data', note: 'The link is valid for 7 days; after that the file is deleted. Nobody on the team opens it.' },
  pt: { subject: 'Sua cópia dos dados do Mycen', body: 'A seu pedido, montamos uma cópia de todos os dados da sua conta do Mycen (perfis, módulos, mensagens, inscritos e Life OS) em um arquivo JSON.', button: 'Baixar meus dados', note: 'O link vale por 7 dias; depois o arquivo é apagado. Ninguém da equipe o abre.' },
  fr: { subject: 'Votre copie de vos données Mycen', body: 'À votre demande, nous avons préparé une copie de toutes les données de votre compte Mycen (profils, modules, messages, abonnés et Life OS) dans un fichier JSON.', button: 'Télécharger mes données', note: 'Le lien est valable 7 jours ; ensuite le fichier est supprimé. Personne de l’équipe ne l’ouvre.' },
  de: { subject: 'Deine Kopie deiner Mycen-Daten', body: 'Auf deinen Wunsch haben wir eine Kopie aller Daten deines Mycen-Kontos (Profile, Module, Nachrichten, Abonnenten und Life OS) als JSON-Datei erstellt.', button: 'Meine Daten herunterladen', note: 'Der Link ist 7 Tage gültig; danach wird die Datei gelöscht. Niemand aus dem Team öffnet sie.' },
  it: { subject: 'La tua copia dei dati di Mycen', body: 'Su tua richiesta abbiamo preparato una copia di tutti i dati del tuo account Mycen (profili, moduli, messaggi, iscritti e Life OS) in un file JSON.', button: 'Scarica i miei dati', note: 'Il link vale 7 giorni; poi il file viene eliminato. Nessuno del team lo apre.' },
  zh: { subject: '你的 Mycen 数据副本', body: '应你的要求，我们已将你 Mycen 账户中的全部数据（主页、模块、消息、订阅者和 Life OS）整理成一个 JSON 文件。', button: '下载我的数据', note: '链接 7 天内有效，之后文件会被删除。团队中没有人会打开它。' },
  ja: { subject: 'Mycen のデータのコピー', body: 'ご依頼により、Mycen アカウントのすべてのデータ（プロフィール、モジュール、メッセージ、購読者、Life OS）を JSON ファイルにまとめました。', button: 'データをダウンロード', note: 'リンクの有効期限は 7 日間で、その後ファイルは削除されます。チームの誰も開きません。' },
  ko: { subject: 'Mycen 데이터 사본', body: '요청하신 대로 Mycen 계정의 모든 데이터(프로필, 모듈, 메시지, 구독자, Life OS)를 JSON 파일로 준비했습니다.', button: '내 데이터 다운로드', note: '링크는 7일 동안 유효하며, 그 후 파일은 삭제됩니다. 팀의 누구도 파일을 열지 않습니다.' },
  hi: { subject: 'आपके Mycen डेटा की कॉपी', body: 'आपके अनुरोध पर हमने आपके Mycen खाते का सारा डेटा (प्रोफ़ाइल, मॉड्यूल, संदेश, सब्सक्राइबर और Life OS) एक JSON फ़ाइल में तैयार किया है।', button: 'मेरा डेटा डाउनलोड करें', note: 'लिंक 7 दिन तक मान्य है; उसके बाद फ़ाइल मिटा दी जाती है। टीम में कोई इसे नहीं खोलता।' },
  ar: { subject: 'نسختك من بياناتك على Mycen', body: 'بناءً على طلبك، جهّزنا نسخة من كل بيانات حسابك على Mycen (الملفات الشخصية والوحدات والرسائل والمشتركين وLife OS) في ملف JSON.', button: 'تنزيل بياناتي', note: 'الرابط صالح لمدة 7 أيام، وبعدها يُحذف الملف. لا يفتحه أحد من الفريق.' },
  ru: { subject: 'Копия ваших данных Mycen', body: 'По вашей просьбе мы подготовили копию всех данных вашего аккаунта Mycen (профили, модули, сообщения, подписчики и Life OS) в файле JSON.', button: 'Скачать мои данные', note: 'Ссылка действует 7 дней, после этого файл удаляется. Никто из команды его не открывает.' },
}

export function buildExportMail(input: { locale: unknown; link: string; number?: number }) {
  const lang = mailLocale(input.locale)
  const c = X[lang]
  const ref = input.number ? ` [Mycen #${Math.trunc(input.number)}]` : ''
  const { text, html } = layout(lang, [c.body, c.note], { label: c.button, link: safeMailLink(input.link) })
  return { subject: `${c.subject}${ref}`, text, html }
}

// ─── Resultado de una denuncia (DSA art. 16.5): a quien dejó su email al denunciar ───
export type ReportOutcome = 'actioned' | 'dismissed'
const R: Record<MailLocale, { subject: string; intro: (handle: string) => string; actioned: string; dismissed: string; appeal: string }> = {
  es: { subject: 'Revisamos tu denuncia', intro: h => `Gracias por avisarnos sobre mycen.id/${h}. Una persona del equipo de Mycen revisó tu denuncia.`, actioned: 'Encontramos que incumple nuestras reglas y tomamos medidas: el perfil ya no se puede ver.', dismissed: 'No encontramos que incumpla nuestras reglas de contenido, así que el perfil sigue visible.', appeal: 'Si no estás de acuerdo, respondé este mail contando por qué y lo volvemos a mirar.' },
  en: { subject: 'We reviewed your report', intro: h => `Thanks for telling us about mycen.id/${h}. A person on the Mycen team reviewed your report.`, actioned: 'We found that it breaks our rules and took action: the profile can no longer be viewed.', dismissed: 'We didn’t find that it breaks our content rules, so the profile remains visible.', appeal: 'If you disagree, reply to this email explaining why and we’ll take another look.' },
  pt: { subject: 'Analisamos sua denúncia', intro: h => `Obrigado por nos avisar sobre mycen.id/${h}. Uma pessoa da equipe do Mycen analisou sua denúncia.`, actioned: 'Constatamos que viola nossas regras e tomamos medidas: o perfil não pode mais ser visto.', dismissed: 'Não constatamos que viole nossas regras de conteúdo, então o perfil continua visível.', appeal: 'Se não concordar, responda este e-mail explicando o motivo e vamos analisar de novo.' },
  fr: { subject: 'Nous avons examiné votre signalement', intro: h => `Merci de nous avoir signalé mycen.id/${h}. Une personne de l’équipe Mycen a examiné votre signalement.`, actioned: 'Nous avons constaté qu’il enfreint nos règles et avons agi : le profil n’est plus visible.', dismissed: 'Nous n’avons pas constaté qu’il enfreint nos règles de contenu ; le profil reste donc visible.', appeal: 'Si vous n’êtes pas d’accord, répondez à cet e-mail en expliquant pourquoi et nous l’examinerons à nouveau.' },
  de: { subject: 'Wir haben deine Meldung geprüft', intro: h => `Danke für deinen Hinweis zu mycen.id/${h}. Eine Person aus dem Mycen-Team hat deine Meldung geprüft.`, actioned: 'Wir haben festgestellt, dass es gegen unsere Regeln verstößt, und Maßnahmen ergriffen: Das Profil ist nicht mehr sichtbar.', dismissed: 'Wir haben keinen Verstoß gegen unsere Inhaltsregeln festgestellt, daher bleibt das Profil sichtbar.', appeal: 'Wenn du nicht einverstanden bist, antworte auf diese E-Mail und erkläre warum – wir sehen es uns noch einmal an.' },
  it: { subject: 'Abbiamo esaminato la tua segnalazione', intro: h => `Grazie per averci segnalato mycen.id/${h}. Una persona del team di Mycen ha esaminato la tua segnalazione.`, actioned: 'Abbiamo rilevato che viola le nostre regole e siamo intervenuti: il profilo non è più visibile.', dismissed: 'Non abbiamo rilevato violazioni delle nostre regole sui contenuti, quindi il profilo resta visibile.', appeal: 'Se non sei d’accordo, rispondi a questa email spiegando il motivo e lo esamineremo di nuovo.' },
  zh: { subject: '我们已审核你的举报', intro: h => `感谢你告诉我们 mycen.id/${h} 的情况。Mycen 团队的工作人员已审核了你的举报。`, actioned: '我们发现它违反了我们的规则并已采取措施：该主页已无法查看。', dismissed: '我们没有发现它违反我们的内容规则，因此该主页仍然可见。', appeal: '如果你不同意，请回复此邮件说明理由，我们会再次审核。' },
  ja: { subject: '通報を確認しました', intro: h => `mycen.id/${h} についてお知らせいただきありがとうございます。Mycen チームの担当者が通報を確認しました。`, actioned: 'ルール違反が確認されたため対応しました。このプロフィールは表示されなくなりました。', dismissed: 'コンテンツのルールに違反しているとは確認できなかったため、プロフィールは引き続き表示されます。', appeal: 'ご納得いただけない場合は、このメールに理由をご返信ください。もう一度確認します。' },
  ko: { subject: '신고를 검토했습니다', intro: h => `mycen.id/${h}에 대해 알려 주셔서 감사합니다. Mycen 팀 담당자가 신고를 검토했습니다.`, actioned: '규칙 위반이 확인되어 조치했습니다. 이 프로필은 더 이상 볼 수 없습니다.', dismissed: '콘텐츠 규칙 위반을 확인하지 못해 프로필은 계속 표시됩니다.', appeal: '동의하지 않으시면 이 메일에 이유를 적어 회신해 주세요. 다시 검토하겠습니다.' },
  hi: { subject: 'हमने आपकी रिपोर्ट की समीक्षा की', intro: h => `mycen.id/${h} के बारे में बताने के लिए धन्यवाद। Mycen टीम के एक व्यक्ति ने आपकी रिपोर्ट की समीक्षा की।`, actioned: 'हमने पाया कि यह हमारे नियमों का उल्लंघन करता है और कार्रवाई की: प्रोफ़ाइल अब नहीं दिखती।', dismissed: 'हमें यह हमारे कंटेंट नियमों का उल्लंघन करता नहीं मिला, इसलिए प्रोफ़ाइल दिखती रहेगी।', appeal: 'अगर आप सहमत नहीं हैं, तो इस ईमेल का जवाब देकर कारण बताएँ, हम फिर से देखेंगे।' },
  ar: { subject: 'راجعنا بلاغك', intro: h => `شكرًا لإبلاغنا عن mycen.id/${h}. راجع أحد أعضاء فريق Mycen بلاغك.`, actioned: 'وجدنا أنه يخالف قواعدنا واتخذنا إجراءً: لم يعد بالإمكان عرض الملف الشخصي.', dismissed: 'لم نجد أنه يخالف قواعد المحتوى لدينا، لذلك يبقى الملف الشخصي ظاهرًا.', appeal: 'إذا كنت لا توافق، فرد على هذه الرسالة موضحًا السبب وسنراجعه مرة أخرى.' },
  ru: { subject: 'Мы рассмотрели вашу жалобу', intro: h => `Спасибо, что сообщили нам о mycen.id/${h}. Сотрудник команды Mycen рассмотрел вашу жалобу.`, actioned: 'Мы установили, что профиль нарушает наши правила, и приняли меры: он больше не виден.', dismissed: 'Мы не обнаружили нарушения наших правил о контенте, поэтому профиль остаётся видимым.', appeal: 'Если вы не согласны, ответьте на это письмо и объясните почему — мы посмотрим ещё раз.' },
}

export function buildReportOutcomeMail(input: { locale: unknown; handle: string; outcome: unknown }) {
  const lang = mailLocale(input.locale)
  const c = R[lang]
  const handle = String(input.handle ?? '').replace(/[^\p{L}\p{N}/_.-]/gu, '').slice(0, 80)
  const outcome: ReportOutcome = input.outcome === 'actioned' ? 'actioned' : 'dismissed'
  const { text, html } = layout(lang, [c.intro(handle), c[outcome], c.appeal])
  return { subject: c.subject, text, html }
}
