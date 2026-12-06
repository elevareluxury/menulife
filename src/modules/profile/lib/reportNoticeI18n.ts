// Textos nuevos del diálogo "Denunciar" (DSA art. 16 y derechos de autor, 20261217000001). Aparte de profileI18n:
// sólo los baja quien abre el diálogo (ReportDialogPanel va en su propio chunk).
import type { ProfileLang } from './profileTypes'

/** Motivos que se suman a REPORT_REASONS en el diálogo (mismos valores que profile_reports_reason_check) */
export const NOTICE_REASONS = ['copyright', 'privacy'] as const
export type NoticeReason = (typeof NOTICE_REASONS)[number]

export interface ReportNoticeStrings {
  copyright: string
  privacy: string
  emailLabel: string
  emailRequired: string
  emailHint: string
  nameLabel: string
  copyrightIntro: string
  detailsCopyright: string
  goodFaith: string
  invalidEmail: string
  copyrightMissing: string
}

const STRINGS: Record<ProfileLang, ReportNoticeStrings> = {
  es: {
    copyright: "Usa mi obra sin permiso (derechos de autor)",
    privacy: "Publica datos privados míos o de otra persona",
    emailLabel: "Tu email (opcional)",
    emailRequired: "Tu email",
    emailHint: "Para avisarte qué decidimos. El dueño del perfil no lo ve.",
    nameLabel: "Tu nombre completo",
    copyrightIntro: "Para denunciar derechos de autor necesitamos qué obra es (con un link a la original), tu nombre y tu email. Si representás al titular, decilo en los detalles.",
    detailsCopyright: "Qué obra es y dónde está la original",
    goodFaith: "Declaro de buena fe que el uso denunciado no está autorizado por el titular, su representante ni la ley, que la información es correcta y, bajo pena de perjurio, que soy el titular o estoy autorizado/a a actuar en su nombre.",
    invalidEmail: "Revisá el email.",
    copyrightMissing: "Completá tu nombre, tu email, la declaración y qué obra es (al menos 20 caracteres).",
  },
  en: {
    copyright: "Uses my work without permission (copyright)",
    privacy: "Publishes private information about me or someone else",
    emailLabel: "Your email (optional)",
    emailRequired: "Your email",
    emailHint: "So we can tell you what we decided. The profile owner doesn’t see it.",
    nameLabel: "Your full name",
    copyrightIntro: "To report copyright we need which work it is (with a link to the original), your name and your email. If you represent the owner, say so in the details.",
    detailsCopyright: "Which work it is and where the original is",
    goodFaith: "I state in good faith that the reported use is not authorized by the owner, their agent or the law, that this information is accurate and, under penalty of perjury, that I am the owner or authorized to act on their behalf.",
    invalidEmail: "Check the email.",
    copyrightMissing: "Fill in your name, your email, the statement and which work it is (at least 20 characters).",
  },
  pt: {
    copyright: "Usa minha obra sem permissão (direitos autorais)",
    privacy: "Publica dados privados meus ou de outra pessoa",
    emailLabel: "Seu e-mail (opcional)",
    emailRequired: "Seu e-mail",
    emailHint: "Para avisar o que decidimos. O dono do perfil não vê.",
    nameLabel: "Seu nome completo",
    copyrightIntro: "Para denunciar direitos autorais precisamos saber qual é a obra (com um link para a original), seu nome e seu e-mail. Se você representa o titular, diga nos detalhes.",
    detailsCopyright: "Qual é a obra e onde está a original",
    goodFaith: "Declaro de boa-fé que o uso denunciado não é autorizado pelo titular, seu representante ou a lei, que a informação é correta e, sob pena de perjúrio, que sou o titular ou estou autorizado(a) a agir em seu nome.",
    invalidEmail: "Confira o e-mail.",
    copyrightMissing: "Preencha seu nome, seu e-mail, a declaração e qual é a obra (pelo menos 20 caracteres).",
  },
  fr: {
    copyright: "Utilise mon œuvre sans autorisation (droit d’auteur)",
    privacy: "Publie des données privées sur moi ou une autre personne",
    emailLabel: "Votre e-mail (facultatif)",
    emailRequired: "Votre e-mail",
    emailHint: "Pour vous informer de notre décision. Le propriétaire du profil ne le voit pas.",
    nameLabel: "Votre nom complet",
    copyrightIntro: "Pour signaler une atteinte au droit d’auteur, nous avons besoin de l’œuvre concernée (avec un lien vers l’original), de votre nom et de votre e-mail. Si vous représentez le titulaire, indiquez-le dans les détails.",
    detailsCopyright: "Quelle œuvre et où se trouve l’original",
    goodFaith: "Je déclare de bonne foi que l’utilisation signalée n’est autorisée ni par le titulaire, ni par son représentant, ni par la loi, que ces informations sont exactes et, sous peine de parjure, que je suis le titulaire ou autorisé(e) à agir en son nom.",
    invalidEmail: "Vérifiez l’e-mail.",
    copyrightMissing: "Indiquez votre nom, votre e-mail, la déclaration et l’œuvre concernée (au moins 20 caractères).",
  },
  de: {
    copyright: "Nutzt mein Werk ohne Erlaubnis (Urheberrecht)",
    privacy: "Veröffentlicht private Daten über mich oder jemand anderen",
    emailLabel: "Deine E-Mail (optional)",
    emailRequired: "Deine E-Mail",
    emailHint: "Damit wir dir unsere Entscheidung mitteilen können. Der Profilinhaber sieht sie nicht.",
    nameLabel: "Dein vollständiger Name",
    copyrightIntro: "Für eine Urheberrechtsmeldung brauchen wir das Werk (mit Link zum Original), deinen Namen und deine E-Mail. Wenn du den Rechteinhaber vertrittst, schreib das in die Details.",
    detailsCopyright: "Welches Werk und wo das Original ist",
    goodFaith: "Ich erkläre nach Treu und Glauben, dass die gemeldete Nutzung weder vom Rechteinhaber noch von seinem Vertreter noch vom Gesetz erlaubt ist, dass diese Angaben stimmen und – unter Strafe des Meineids –, dass ich der Rechteinhaber bin oder in seinem Namen handeln darf.",
    invalidEmail: "Prüfe die E-Mail.",
    copyrightMissing: "Gib Namen, E-Mail, die Erklärung und das Werk an (mindestens 20 Zeichen).",
  },
  it: {
    copyright: "Usa la mia opera senza permesso (diritto d’autore)",
    privacy: "Pubblica dati privati miei o di un’altra persona",
    emailLabel: "La tua email (facoltativa)",
    emailRequired: "La tua email",
    emailHint: "Per comunicarti cosa abbiamo deciso. Il proprietario del profilo non la vede.",
    nameLabel: "Il tuo nome completo",
    copyrightIntro: "Per segnalare una violazione del diritto d’autore ci servono l’opera (con un link all’originale), il tuo nome e la tua email. Se rappresenti il titolare, dillo nei dettagli.",
    detailsCopyright: "Quale opera è e dove si trova l’originale",
    goodFaith: "Dichiaro in buona fede che l’uso segnalato non è autorizzato dal titolare, dal suo rappresentante né dalla legge, che le informazioni sono corrette e, sotto pena di falsa testimonianza, di essere il titolare o autorizzato/a ad agire per suo conto.",
    invalidEmail: "Controlla l’email.",
    copyrightMissing: "Inserisci nome, email, la dichiarazione e quale opera è (almeno 20 caratteri).",
  },
  zh: {
    copyright: "未经许可使用我的作品（版权）",
    privacy: "公开我或他人的私人信息",
    emailLabel: "你的邮箱（选填）",
    emailRequired: "你的邮箱",
    emailHint: "用于告知你我们的决定。主页所有者看不到。",
    nameLabel: "你的全名",
    copyrightIntro: "举报版权需要提供：是哪部作品（附原作链接）、你的姓名和邮箱。如果你代表权利人，请在详情中说明。",
    detailsCopyright: "是哪部作品，原作在哪里",
    goodFaith: "我善意声明：被举报的使用未获权利人、其代理人或法律授权，以上信息准确无误；并在伪证罪处罚下声明，我是权利人或有权代表其行事。",
    invalidEmail: "请检查邮箱。",
    copyrightMissing: "请填写姓名、邮箱、声明以及作品信息（至少 20 个字符）。",
  },
  ja: {
    copyright: "私の作品を無断で使っている（著作権）",
    privacy: "私や他人の個人情報を公開している",
    emailLabel: "メールアドレス（任意）",
    emailRequired: "メールアドレス",
    emailHint: "判断の結果をお知らせするためです。プロフィールの持ち主には表示されません。",
    nameLabel: "フルネーム",
    copyrightIntro: "著作権の通報には、対象の作品（原作へのリンク付き）、お名前、メールアドレスが必要です。権利者の代理の場合は詳細に記載してください。",
    detailsCopyright: "対象の作品と原作の場所",
    goodFaith: "通報した使用が権利者、その代理人または法律により許可されていないこと、この情報が正確であることを誠実に表明し、偽証罪の制裁のもとで、私が権利者またはその代理権を持つ者であることを宣誓します。",
    invalidEmail: "メールアドレスを確認してください。",
    copyrightMissing: "お名前、メールアドレス、宣誓、対象の作品（20 文字以上）を入力してください。",
  },
  ko: {
    copyright: "내 저작물을 허락 없이 사용(저작권)",
    privacy: "나 또는 다른 사람의 개인정보를 공개",
    emailLabel: "이메일(선택)",
    emailRequired: "이메일",
    emailHint: "결정 결과를 알려 드리기 위한 것입니다. 프로필 주인은 볼 수 없습니다.",
    nameLabel: "실명 전체",
    copyrightIntro: "저작권 신고에는 어떤 저작물인지(원본 링크 포함), 이름, 이메일이 필요합니다. 권리자를 대리하는 경우 상세 내용에 적어 주세요.",
    detailsCopyright: "어떤 저작물이며 원본은 어디에 있는지",
    goodFaith: "신고한 사용이 권리자, 그 대리인 또는 법률에 의해 허가되지 않았고 이 정보가 정확함을 선의로 진술하며, 위증 시 처벌을 감수하고 본인이 권리자이거나 그를 대리할 권한이 있음을 선언합니다.",
    invalidEmail: "이메일을 확인하세요.",
    copyrightMissing: "이름, 이메일, 선언, 저작물 정보(20자 이상)를 입력하세요.",
  },
  hi: {
    copyright: "मेरी रचना बिना अनुमति इस्तेमाल करता है (कॉपीराइट)",
    privacy: "मेरी या किसी और की निजी जानकारी प्रकाशित करता है",
    emailLabel: "आपका ईमेल (वैकल्पिक)",
    emailRequired: "आपका ईमेल",
    emailHint: "ताकि हम आपको अपना फ़ैसला बता सकें। प्रोफ़ाइल का मालिक इसे नहीं देखता।",
    nameLabel: "आपका पूरा नाम",
    copyrightIntro: "कॉपीराइट रिपोर्ट के लिए हमें चाहिए: कौन-सी रचना (मूल के लिंक के साथ), आपका नाम और ईमेल। अगर आप स्वामी की ओर से हैं, तो विवरण में बताएँ।",
    detailsCopyright: "कौन-सी रचना है और मूल कहाँ है",
    goodFaith: "मैं सद्भावना से घोषणा करता/करती हूँ कि रिपोर्ट किया गया उपयोग स्वामी, उसके प्रतिनिधि या कानून द्वारा अधिकृत नहीं है, यह जानकारी सही है, और झूठी गवाही के दंड के अधीन, मैं स्वामी हूँ या उसकी ओर से कार्य करने के लिए अधिकृत हूँ।",
    invalidEmail: "ईमेल जाँचें।",
    copyrightMissing: "अपना नाम, ईमेल, घोषणा और रचना की जानकारी (कम से कम 20 अक्षर) भरें।",
  },
  ar: {
    copyright: "يستخدم عملي دون إذن (حقوق النشر)",
    privacy: "ينشر بيانات خاصة عني أو عن شخص آخر",
    emailLabel: "بريدك الإلكتروني (اختياري)",
    emailRequired: "بريدك الإلكتروني",
    emailHint: "لنبلغك بما قررناه. لا يراه صاحب الملف الشخصي.",
    nameLabel: "اسمك الكامل",
    copyrightIntro: "للإبلاغ عن حقوق النشر نحتاج إلى معرفة العمل (مع رابط للأصل) واسمك وبريدك. إذا كنت تمثل صاحب الحق، فاذكر ذلك في التفاصيل.",
    detailsCopyright: "ما العمل وأين الأصل",
    goodFaith: "أُقرّ بحسن نية بأن الاستخدام المُبلَّغ عنه غير مصرّح به من صاحب الحق أو وكيله أو القانون، وأن هذه المعلومات صحيحة، وتحت طائلة عقوبة شهادة الزور، بأنني صاحب الحق أو مخوَّل بالتصرف نيابةً عنه.",
    invalidEmail: "تحقّق من البريد الإلكتروني.",
    copyrightMissing: "املأ اسمك وبريدك والإقرار وما العمل (20 حرفًا على الأقل).",
  },
  ru: {
    copyright: "Использует моё произведение без разрешения (авторские права)",
    privacy: "Публикует личные данные обо мне или другом человеке",
    emailLabel: "Ваш email (необязательно)",
    emailRequired: "Ваш email",
    emailHint: "Чтобы сообщить вам о нашем решении. Владелец профиля его не видит.",
    nameLabel: "Ваше полное имя",
    copyrightIntro: "Для жалобы на нарушение авторских прав нам нужно знать произведение (со ссылкой на оригинал), ваше имя и email. Если вы представляете правообладателя, укажите это в деталях.",
    detailsCopyright: "Какое произведение и где оригинал",
    goodFaith: "Добросовестно заявляю, что указанное использование не разрешено правообладателем, его представителем или законом, что эти сведения точны и, под страхом наказания за лжесвидетельство, что я являюсь правообладателем или уполномочен(а) действовать от его имени.",
    invalidEmail: "Проверьте email.",
    copyrightMissing: "Укажите имя, email, заявление и произведение (не меньше 20 символов).",
  },
}

export const reportNotice = (lang: ProfileLang): ReportNoticeStrings => STRINGS[lang] ?? STRINGS.es
