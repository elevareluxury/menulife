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
