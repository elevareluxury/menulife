import type { LegalDict } from './es'
import es from './es'

const en: LegalDict = {
  ui: {
    termsTitle: "Terms and conditions",
    privacyTitle: "Privacy policy",
    termsIntro: "By creating an account or using Mycen you accept these terms. They are written to be understood.",
    privacyIntro: "What data we use, what for, who we share it with and what control you have.",
    updated: "Last updated",
    contents: "Contents",
    reference: "The Spanish version is the reference version. Translations are provided for your convenience; if there are differences, the Spanish text prevails, unless the law of your country says otherwise.",
    seeOther: { terms: "Privacy policy", privacy: "Terms and conditions" },
    language: "Language",
    back: "Back to Mycen",
    supportTitle: "Help and support",
    supportIntro: "How to reach us and answers to the most common questions.",
    deletionTitle: "Delete your Mycen account",
    deletionIntro: "How to delete your Mycen account and data (app and web), what gets deleted and what may remain.",
  },
  updated: es.updated,
  support: [
    { id: "contacto", title: "Write to us", body: [
      "For any question, problem or request, write to **team@mycen.id**. Tell us your Mycen username (or your account email) and, if you can, send a screenshot. We reply as soon as possible.",
    ] },
    { id: "acceso", title: "Getting into your account", body: [
      { list: [
        "**I forgot my password:** on the login screen tap “Forgot your password?” and follow the link we email you.",
        "**I didn’t get the confirmation email:** check spam and promotions. If it isn’t there, sign up again with the same email and we’ll send it again.",
        "**I signed in with Google:** always use the same button; you don’t need a password.",
      ] },
    ] },
    { id: "datos", title: "Your data", body: [
      { list: [
        "**Download it:** Studio → Settings → “Download my data” (your profile, modules and Life OS in one file). In Life OS → Settings → “Your data” you can also download Money as CSV.",
        "**Delete your account:** from Studio → Settings or Life OS → Settings → Account. All the steps, and what gets deleted, at **mycen.id/eliminar-cuenta**.",
      ] },
    ] },
    { id: "seguridad", title: "Report or block", body: [
      { list: [
        "**A profile:** on any public profile tap “Report”. The Mycen team reviews it and the owner won’t know who reported.",
        "**A message:** in Studio → Messages, “Report” sends the message to the team and blocks the sender; “Block” just stops their messages.",
      ] },
      "If something is urgent or puts someone at risk, write to **team@mycen.id** with the subject “Urgent”.",
    ] },
  ],
  deletion: [
    { id: "app", title: "From the app or the web", body: [
      "Log in and choose one of these options:",
      { list: [
        "**Life OS → Settings → Account → “Delete my account”**",
        "**Studio → Settings → “Delete my account”**",
      ] },
      "To confirm, type the word we ask for. The account is deleted right away.",
    ] },
    { id: "sin-acceso", title: "If you can’t log in", body: [
      "Write to **team@mycen.id** from your account email with the subject “Delete my account”. We delete it within the legal deadlines (in Argentina, 5 business days) and let you know when it’s done.",
    ] },
    { id: "que-se-borra", title: "What gets deleted", body: [
      { list: [
        "Your account and your login email.",
        "Your identity: profiles, Spaces, modules, projects, images, published versions, stats, messages and subscribers.",
        "All of Life OS: tasks, habits, goals, My day, reviews, Money and journal.",
      ] },
    ] },
    { id: "que-queda", title: "What may remain", body: [
      { list: [
        "Providers’ backups, which are overwritten in their usual cycles, and the daily backup of photos and PDFs, which keeps what was deleted for 30 days.",
        "Error logs, which are not linked to your account.",
        "Anything the law requires us to keep (for example, billing data), for the period it sets.",
        "If your account had a suspended profile, its username stays reserved so nobody can use it again, and the record of that suspension is kept for 3 years.",
        "If your account has a business in Mycen Business, write to us: we close it with you to protect your customers’ and sales data.",
      ] },
    ] },
  ],
  terms: [
    { id: "quien", title: "Who provides the service", body: [
      "Mycen is a service operated by **Luca Cazzoli** (Argentine tax ID CUIT 20-42325961-3), under the trade name **Resilio**, based in the Argentine Republic. You can write to us at **team@mycen.id**.",
      "Mycen lets you create a public digital identity (Mycen Identity), manage it from Mycen Studio and organize your personal life in Life OS. Mycen Business, for managing businesses, is not yet open to new businesses.",
      "**Point of contact:** for users and for authorities (including for the purposes of the European Union’s Digital Services Act), write to **team@mycen.id**, in Spanish or English.",
    ] },
    { id: "edad", title: "Who can use Mycen", body: [
      "To use Mycen you must be at least **13 years old**, or the higher age set by the law of your country to use a service like this without your parent’s or guardian’s consent (for example, **14** in South Korea and China, and up to **16** in some European Union countries).",
      "By creating an account you confirm that you meet the required age. If we learn that an account belongs to someone who does not, we delete it.",
      "To use Mycen Business on behalf of a business you must be of legal age and be authorized to represent it.",
    ] },
    { id: "cuenta", title: "Your account", body: [
      "You are responsible for keeping your password safe and for what happens in your account. The data you add must be true and must be yours, or you must have permission to use it.",
      "If you notice any use you did not authorize, change your password and write to us.",
    ] },
    { id: "contenido", title: "Your content", body: [
      "What you publish remains yours. You give us a free, worldwide permission to store it, show it at your public address and adapt it technically (for example, resizing images) while you keep it published. You can edit, hide, unpublish or delete it whenever you want.",
      "What you publish must follow the content rules. We may hide or suspend anything that does not.",
      "If you publish content or data about other people or brands (for example, your agency’s contact details, a press quote, a logo or your audience numbers), you must have the right to do so and what you say must be true. If something is paid advertising or a gifted collaboration, say so, as advertising laws in many countries require.",
    ] },
    { id: "reglas", title: "Content rules", body: [
      "The following is not allowed on Mycen:",
      { list: [
        "**Spam or misleading advertising:** false promises, links that don’t go where they say, or fake reviews.",
        "**Scams or fraud:** asking for money or data through deception, selling things that don’t exist.",
        "**Impersonation:** pretending to be another person, company or brand.",
        "**Hate or harassment:** attacking people or groups for who they are, or harassing someone.",
        "**Violence or threats:** threatening, inciting violence or showing it gratuitously.",
        "**Explicit sexual content**, and any sexual content involving minors (reported to the authorities).",
        "**Anything illegal:** prohibited products or services, or content that infringes other people’s rights (trademarks, photos, texts).",
        "**Malicious links:** viruses, phishing or deceptive sites.",
      ] },
      "Anyone can report a profile or a project with the \"Report\" link at the bottom of the page, without an account and anonymously. We review every report. If a profile breaks the rules, we suspend it: it stops being visible (page, projects and contact card) and its owner sees the reason in Studio. If you think it was a mistake, write to us from the account you created it with and we will review it again.",
      "While a profile is suspended, its account can’t create new profiles or delete it to start over. If the account is deleted, that username stays reserved and can’t be used again.",
      "**How we moderate:** we combine automated tools and people. For example, we check published links with Google Web Risk and set automatic limits against abuse, but no profile is suspended by an automated tool alone: a person on the team reviews every case. When we hide or suspend something, we tell you what, why and which rule it breaks, and you can ask us to review it again. If you live in the European Union, you can also turn to a certified out-of-court dispute settlement body or to the courts. If content shows a threat to someone’s life or safety, or child sexual abuse, we notify the authorities.",
    ] },
    { id: "uso", title: "Using the service properly", body: [
      "Besides the content rules, you may not:",
      { list: [
        "**Automate** account creation, visits, votes or messages, or use bots to inflate numbers.",
        "**Copy profiles or other people’s data in bulk** (scraping), except what search engines do with public pages.",
        "**Attack or test the security** of Mycen without permission. If you find a vulnerability, tell us at team@mycen.id.",
        "**Get around** a suspension, a block or the limits of the service, for example by creating another account.",
        "**Sell, rent or transfer** your account or your username.",
      ] },
    ] },
    { id: "derechos-de-autor", title: "Copyright and other rights", body: [
      "If you believe something published on Mycen infringes your copyright or other rights (for example, your trademark or your image), you can ask us to take it down. Write to **team@mycen.id** with:",
      { list: [
        "**The link to the content:** the exact address on Mycen of the profile, project or image.",
        "**Who owns the right** and how to contact them. If you are acting on behalf of another person or company, say so.",
        "**Why it infringes:** which work, trademark or other right it is and how it is being used without permission.",
        "**A statement:** that you believe in good faith that the use is not authorized by the owner, their agent or the law and, under penalty of perjury, that the information is accurate and that you are the owner or are authorized to act on their behalf.",
        "**Your signature**, physical or electronic (your full typed name is enough).",
      ] },
      "We review every request. When appropriate, we take down or block the content and notify the person who published it, with the reason. That person can reply with their side (for example, if they have permission to use it) and we review it again.",
      "**If we take down something of yours and you think it was a mistake,** send us a counter-notice with the link to the content that was removed, a statement under penalty of perjury that you believe in good faith it was removed by mistake or misidentification, your name, address and phone number, and your consent to the jurisdiction of the appropriate courts. We forward it to whoever made the request and, if within 10 to 14 business days they do not show us that they have filed a court action, we may restore it.",
      "Accounts that repeatedly publish content that infringes other people’s rights may be suspended or closed.",
    ] },
    { id: "usernames", title: "Usernames", body: [
      "Some names are reserved. Registering names to impersonate another person or brand, or to resell them, is not allowed; in those cases we may reclaim them. If you change your username, the old address redirects to the new one so your links and QR codes keep working.",
      "You can’t choose names that imitate banks, wallets, services or well-known brands (for example, with the word “bank” or a brand name): Mycen rejects them when you pick them. If your account is verified and you change your name or username, the verified badge goes back to review.",
      "At the request of a well-known person, a brand or their representative, we may reserve their username before they create an account: only that person can take it. If you think someone registered a name that belongs to you, write to us with evidence and we will look into it.",
    ] },
    { id: "propiedad", title: "What belongs to Mycen", body: [
      "The Mycen brand, the fingerprint mark, the design and the software of Mycen belong to their owners. These terms give you permission to use the service, not rights over those things. If you send us ideas or suggestions, we may use them freely to improve Mycen, with no obligation to you.",
    ] },
    { id: "pagos", title: "Price", body: [
      "Today Mycen is **free**: your identity, Studio and Life OS cost nothing and we don’t ask you for any payment method.",
      "If we add paid plans in the future (for example, when Mycen Business opens), we will tell you in advance, with their price in U.S. dollars (US$) plus your country’s taxes, and nothing you use for free today will start being charged without your agreement. There will be no minimum term, and if you are a consumer you keep the rights your country’s law gives you, such as withdrawing from a distance purchase.",
    ] },
    { id: "servicio", title: "The service", body: [
      "We work to keep Mycen running well at all times, but there may be interruptions, errors or changes. Features may change, improve or stop being available; if something important changes, we will tell you in advance whenever possible.",
      "To the extent permitted by law, Mycen is provided \"as is\", and we are not liable for indirect damages or lost profits arising from the use of the service. None of this limits the rights that your country’s law does not allow to be limited, such as the rights of people who use the service as consumers.",
      "The links, videos, songs and third-party services that appear on profiles belong to those third parties: we do not control them and are not responsible for them.",
      "If we were nonetheless liable, our total liability is limited to what you paid us in the previous 12 months or US$100, whichever is greater. This limit does not apply in cases of fraud or gross negligence, harm to life or health, or where the law does not allow liability to be limited.",
    ] },
    { id: "baja", title: "Closing and suspension", body: [
      "You can delete your account anytime from Studio → Settings, and download a copy of your data first. Accounts with an active business on Mycen Business are closed through support, because they involve customer and sales data.",
      "We may suspend or close accounts that break these terms or the law, or that put other people or the service at risk. Whenever possible, we will let you know and explain why.",
    ] },
    { id: "apps", title: "If you use the iPhone or Android app", body: [
      "If you downloaded Mycen from Apple’s App Store, the following also applies:",
      { list: [
        "These terms are between you and Mycen, not Apple. Apple is not responsible for the app or its content.",
        "You may use the app on Apple devices that you own or control, as permitted by the App Store usage rules.",
        "Apple has no obligation to provide maintenance or support for the app; for that, write to us at team@mycen.id.",
        "If the app fails to conform to an applicable warranty, you may notify Apple, which will refund the price you paid for it (the app is free); Apple has no other warranty obligation. Claims about the app (product liability, legal compliance, consumer protection or third-party intellectual property rights) are handled by Mycen, not Apple.",
        "You represent that you are not located in a country subject to a United States embargo and are not on any U.S. list of prohibited or restricted parties.",
        "Apple and its subsidiaries are third-party beneficiaries of these terms and may enforce them against you.",
      ] },
      "If you downloaded it from Google Play, the Google Play terms also apply.",
    ] },
    { id: "cambios", title: "Changes to these terms", body: [
      "If we change these terms in an important way, we will notify you by email or within Mycen before they take effect. If you don’t agree, you can stop using the service and delete your account.",
    ] },
    { id: "ley", title: "Governing law", body: [
      "These terms are governed by the laws of the Argentine Republic. If you use Mycen as a consumer from another country, you are also protected by the rules of your country that cannot be waived by contract, and you can bring a claim before the courts where you live.",
      "**Other terms:** if any part of these terms is invalid, the rest remains in effect. Not enforcing a right at some point does not mean we waive it. We are not responsible for delays or failures caused by events beyond our reasonable control. We may transfer these terms if Mycen passes to another person or company (for example, when a company is incorporated), with prior notice; you may not transfer them without our agreement. These terms and the privacy policy are the entire agreement between you and Mycen.",
      "Before any claim, write to us at **team@mycen.id**: almost everything gets solved by talking.",
    ] },
  ],
  privacy: [
    { id: "responsable", title: "Who is responsible for your data", body: [
      "The data controller is **Luca Cazzoli** (Argentine tax ID CUIT 20-42325961-3), who operates Mycen under the trade name **Resilio** and is based in the Argentine Republic. For any question about your data, write to **team@mycen.id**.",
      "When a business uses Mycen Business to manage data about its own customers (orders, reservations, appointments), that business is responsible for that data and Mycen processes it on its behalf and following its instructions.",
      "Mycen has no establishment in the European Union or the United Kingdom. For any data protection matter — including contacting the officer that the law of your country requires, such as the “encarregado” under Brazil’s LGPD or the grievance officer under India’s law — write to **team@mycen.id**.",
    ] },
    { id: "datos", title: "What data we use", body: [
      { list: [
        "**Your account:** name, email, password (stored encrypted, we never see it), language, currency, time zone and the date you accepted these terms. If you turn on two-step verification, also your authenticator app’s key (stored encrypted by Supabase).",
        "**Reserved names and fingerprint or face:** if the Mycen team reserved your username at your request or at the request of your agency or representative (who gives us that data if you don’t have an account yet), we keep your name, your email and a note while the reservation lasts, only so nobody else uses it. If you sign in with your fingerprint or face, that never leaves your device: Mycen (with Supabase) only stores a public key.",
        "**Portfolio (measurements, audience, brands, press, credits and representation):** this is information you enter yourself, it’s optional, and it’s shown on your public profile only if you fill it in and the module is visible. Mycen doesn’t verify or calculate it: audience numbers carry the date you entered and stop showing after a year. You can change or hide them at any time.",
        "**Your public profile:** what you add in Studio (name, photo, texts, links, projects, contact card). Only what you choose to show is published. Every photo is redrawn on your device before it’s uploaded, so the hidden data it carries (such as GPS location or the camera model) is removed.",
        "**Life OS:** your goals, habits, tasks, finances and notes, including the names you type (for example, who you split an expense with). They are private: only you can see them. So is your journal: the PIN, fingerprint or face lock works only on your device (it is not sent to Mycen) and entries are not end-to-end encrypted.",
        "**How you felt:** if you tap one of the faces when you close your day, we save that value (1 to 5) and the date. It may say something about your health, so it’s optional, only you can see it, and we use it only to show you your own patterns (for example, in Insights and “Your month”). Tapping a face is your consent, and you withdraw it by tapping it again (it’s deleted) or by deleting Life OS.",
        "**Mycen Business:** your business data and what you add about your customers and sales.",
        "**Visit statistics:** pseudonymized events (visits and taps on your profile): instead of knowing who each visitor is, we use an identifier that changes every day and can’t be reversed. We don’t store IP addresses or device data, and we don’t count bots. We also store which site or link the visit came from (for example, Instagram or the QR code).",
        "**Reports:** the reason and details written by the person reporting, with a pseudonymized identifier that changes every day, to prevent abuse. If the person reporting is signed in, we also store their account: only the Mycen team sees it, never the person reported. If you leave your email (and, in a copyright report, your name and the good-faith statement), we use it only to tell you what we decided; the reported person doesn’t see it.",
        "**Contact form messages:** the name, contact (email or WhatsApp) and message a visitor leaves. If the profile has the Collaborations module, a brand also leaves its company and what it’s looking for and, if it wants, its website, a budget and a deadline. Only the profile owner sees them, in Studio; they aren’t published or sent by email. To prevent abuse we use a pseudonymized identifier that changes every day, without IP or device data. If the owner reports a message, we keep a copy for the Mycen team to review. If they block a contact (or report it), we store that email or phone number on their profile to discard anything it sends again.",
        "**Subscriptions:** if you subscribe through a profile’s “Subscribe” module, we store your email (and your name, if the profile asks for it), the date you gave your consent and your language, and we give them to the owner of that profile, who sees them in Studio and can export them. Mycen sends nothing to that list: the profile owner decides how to use it and is responsible for doing so properly. To leave, ask that person or write to team@mycen.id and we’ll delete it. To prevent abuse we use a pseudonymized identifier that changes every day, without IP or device data.",
        "**Polls:** if you vote in a profile’s poll, we store your choice with a pseudonymized identifier that changes every day (no IP, no account and no device data), to count one vote per person. The owner only sees the totals. Your browser remembers what you voted, to show it to you.",
        "**Invitations:** if you create your account from “Create your identity” on someone else’s profile, we save which profile brought you and its type, to understand how Mycen grows. That person can’t see your data.",
        "**App usage:** to know whether Mycen works and how it’s growing, we save usage events (for example, that you published your profile, opened “My day” or checked off a habit) with your account, the date and short details such as the layout you chose or a number of days. Also, once a day we note that you used Mycen, from what kind of device (browser, installed app, iPhone or Android), in which language and your device’s time zone (for example, “America/Argentina/Buenos_Aires”); never your IP address or your exact location. We never save the content of your tasks, habits, notes or messages. We don’t use third-party analytics services.",
        "**Account verification:** if you request the verified-account check mark, we store your message, the link you give us and our reply. Only the Mycen team sees them, to review the request; if it’s approved, your profile shows the check mark.",
        "**Support requests:** if you write to us from Settings → Help or from /soporte, we keep your email, your language, the topic, what you write and our replies; if you write from the app, also the screen, the type of device, the Mycen version and the time zone, so we can help you. From /soporte we also use a pseudonymized identifier that changes every day, without your IP, to prevent abuse. Only the Mycen team sees it, and our replies reach you by email. If needed, we send you a single-use link to confirm the email is yours (we only keep a code that can't be reversed). If the team deletes your account at your request, a record without personal data is kept (an irreversible code of the account and the email, the date and the request number) so we can show we did it. If you can’t get into your account and ask us for your data, once we confirm it’s you we send you a copy: the file is kept in a private place, the link goes only to your account email, expires after 7 days and then the file is deleted. Nobody on the team opens it. If you use the support chat, we also store when you read the replies and when the team read your messages; if you turned on Mycen notifications on that device, we send you one when the team replies (and if you had the chat open, we don’t send the email).",
        "**Technical errors:** when something fails, we store the error message, the screen, the Mycen version and the browser (for example, \"Chrome 128 · Android\"), without IP or personal data, so we can fix it.",
        "**Notifications with the app closed (web):** if you allow Life OS notifications in your browser, we store the delivery address your browser creates, its encryption keys, the time zone and the browser name (for example, “Chrome · Android”), to send you your reminders. It’s deleted when you turn notifications off, when the browser cancels the subscription or when you delete your account.",
        "**Abuse protection:** to stop attacks, we count how many requests reach the public features (visits, messages, votes, reports) from each connection. We don’t store the IP address: we turn it into a code that can’t be reversed (a hash with a secret key) and delete it after 2 days. When you’re signed in, we also count how many changes each account makes per hour, using a code for the account that also can’t be reversed, and delete it after 2 days.",
        "**What the Mycen team does:** when the team suspends a profile, resolves a report, verifies an account or deletes files, it’s recorded who did it, when and on which account, so we can be held accountable. That record can’t be modified and is kept for 3 years. If an authority (for example, a court or the police) asks us for data or to preserve it, we record what was asked, what we handed over and when, and the affected account is put on hold (it can’t be deleted) until it’s over; that record is kept for 3 years after it’s closed.",
      ] },
    ] },
    { id: "para-que", title: "What we use it for and on what basis", body: [
      { list: [
        "**Providing the service** you asked for when you created your account: storing, showing and syncing your information (performance of the contract).",
        "**Saving how you felt** (the Life OS faces), only if you log it: with your explicit consent, which you withdraw whenever you want by deleting it.",
        "**Sending you notifications with the app closed**, only if you allow them in your browser or on your phone (consent; you withdraw it by turning them off).",
        "**Keeping Mycen safe and working:** preventing abuse, reviewing reports and fixing errors (legitimate interest).",
        "**Showing you statistics** about your profile, with pseudonymized data (legitimate interest).",
        "**Sending you necessary emails** about your account: confirmation, password recovery and important changes (performance of the contract).",
        "**Preventing impersonation:** reviewing verification requests and reserving the names of well-known people at their request (legitimate interest).",
        "**Understanding how Mycen is used and how it grows** (app usage and invitations), without advertising or third parties (legitimate interest).",
        "**Accountability and keeping evidence** when the law requires it, for example the log of what the team does or a child sexual abuse report (legal obligation and legitimate interest).",
        "**Complying with the law** when a competent authority requires it.",
      ] },
      "When the basis is legitimate interest, you can object by writing to us and we will stop, unless there are stronger legitimate grounds or it is needed for a legal claim. We do not make automated decisions with legal or similarly significant effects on you: when a tool flags something (for example, a dangerous link), a person reviews it.",
      "We don’t sell your data, we don’t use it for advertising, and there are no third-party trackers on Mycen.",
    ] },
    { id: "publico", title: "What is public", body: [
      "Your public page only shows what you publish. Hidden modules, drafts and unpublished Spaces are not visible. Public profiles may appear in search engines; if you choose \"unlisted\" or \"private\" visibility, they are not included in the sitemap that search engines read.",
    ] },
    { id: "proveedores", title: "Who we share it with", body: [
      "We use providers that process data only to provide the service and under contract:",
      { list: [
        "**Supabase:** database, sign-in and files.",
        "**Vercel:** hosting the application and delivering the pages.",
        "**Resend:** sending your account emails. It also sends the team’s replies to your support requests. If the team suspends a profile, it also sends the owner a notice with the rule it breaks and how to request a review.",
        "**Cloudflare (Turnstile):** the anti-bot check on sign-up, log-in and password recovery. When you open those screens, Cloudflare receives technical data from your browser (such as your IP address) only to check that you are not a bot.",
        "**Cloudflare R2:** keeps a daily backup of the photos and PDFs that profiles upload, so they can be recovered if something fails. What’s deleted in Mycen stays in that backup for 30 days and is then removed.",
        "**Google Web Risk:** we check the public links of published profiles and projects with Google to find scams and viruses. Only the link is sent; nothing about you or your visitors. If a link is dangerous, the Mycen team reviews it.",
        "**YouTube, Vimeo, TikTok, Spotify and SoundCloud:** only if a profile embeds a video or a song and you tap \"Play\". Nothing connects to them before that; from then on, their own policies apply. If a profile shows its \"Latest video\", the Mycen server checks the public video list of the YouTube channel chosen by the owner, without sending any of your data. When a profile owner pastes one of those links in Studio, the Mycen server fetches the public cover of that video or song and stores it as another photo of their profile, so the page shows it without connecting you to the provider. If a profile shows a podcast, the Mycen server reads the public RSS feed chosen by its owner, without sending any of your data; when you tap \"Listen\", your browser connects to the service hosting that podcast and its policies apply. If a profile has several locations and you tap \"Show the nearest\", your browser asks for permission to use your location: it’s used only on your device to sort the list and is not sent to Mycen or anyone else.",
        "**Anthropic:** only if a business uses the menu import from a PDF; that file is processed.",
        "**Mercado Pago:** only if a business sets it up to get paid; the payment happens on Mercado Pago.",
        "**Google (sign-in):** only if you choose \"Continue with Google\". Google confirms your name, email and photo to us; we never get your Google password or access anything else in your account.",
        "**Apple (sign-in):** only if you choose \"Continue with Apple\". Apple confirms your name and email to us (or a relay email Apple creates if you prefer to hide yours); we never get your password or access anything else in your account.",
        "**iOS and Android app:** if you download it, Apple (App Store) or Google (Google Play) record the download under their own policies. In the app, reminders are scheduled on your phone, without a third-party notification service.",
        "**Your browser’s notification service:** only if you allow Life OS notifications on the web. The reminder (the task or habit name and its time) travels encrypted to your device through your browser’s notification service: Google (Firebase Cloud Messaging) in Chrome and Android, Microsoft in Edge, Apple in Safari and Mozilla in Firefox. That service sees the delivery address but can’t read the content.",
        "**Google Calendar, Apple or another calendar:** only if you turn on the Life OS calendar link; that service downloads your pending tasks with a date (title, date, time and reminder). You can turn it off or change it at any time.",
        "**Your browser’s speech recognition:** only if you use \"Dictate\" in Life OS. Your browser turns your voice into text (in Chrome, Google’s speech service does it; in Safari, Apple). Mycen only receives the text.",
      ] },
      "Beyond that, we only share data if the law requires it or to protect people’s rights and safety.",
    ] },
    { id: "transferencias", title: "Data outside your country", body: [
      "Mycen is operated from Argentina, a country the European Commission recognizes as providing an adequate level of protection. Our providers may store or process data in other countries, such as the United States or European Union countries. In those cases we use the safeguards provided by law: adequacy decisions (for example, the EU-U.S. Data Privacy Framework for participating providers), the standard contractual clauses of the European Commission and the United Kingdom, and the model clauses of the Argentine authority (AAIP). You can ask us for more information or a copy of those safeguards.",
    ] },
    { id: "plazos", title: "How long we keep it", body: [
      { list: [
        "Your account, profile and Life OS data, for as long as you have the account. If you delete it, we delete them, including your photos and PDFs; providers’ backups are overwritten in their usual cycles, and the daily backup of photos and PDFs keeps what was deleted for 30 days.",
        "Visit statistics are kept pseudonymized (with the identifier that changes every day) for 13 months —Studio shows up to 90 days— and poll votes for as long as the profile exists. If the profile is deleted, they’re deleted with it.",
        "Contact form messages, until the profile owner deletes them or deletes their account.",
        "Subscription emails, until the profile owner deletes them, deletes their account or you ask us to delete them.",
        "Error records are kept for as long as they help us fix problems (a resolved one stays in case it happens again); the count of affected people, 90 days.",
        "App usage events and the record of the days you used Mycen, 25 months (after that they are deleted automatically); if you delete your account before then, they are no longer linked to you in any way.",
        "Browser notifications, until you turn them off or delete your account; the connection code used to stop abuse, 2 days; blocked contacts, until the owner unblocks them or deletes their profile; and the record of what the Mycen team does, 3 years.",
        "Reports, while the reported profile exists (they are deleted with it); verification requests and invitations, while the account exists; reserved names, while the reservation lasts; and links flagged as dangerous, 13 months. Reports and verification requests that have been resolved are deleted after 2 years, unless the law requires keeping them.",
        "Support requests, for up to 24 months after they are resolved (then they are deleted automatically); if you delete your account before that, they are no longer linked to it (they keep your email, so we can finish what you asked for). Identity-confirmation links expire after 24 hours; the record of a deletion made by the team is kept for 3 years.",
        "Whatever the law requires us to keep (for example, billing data or the evidence an authority requests in a child sexual abuse case), for the period it sets, blocked from any other use and even if deletion is requested.",
      ] },
    ] },
    { id: "dispositivo", title: "What is stored on your device", body: [
      "Mycen does not use advertising or tracking cookies. In your browser we only store what is needed for it to work: your session, your language and some drafts and preferences. You can clear it from your browser settings (you will need to sign in again). If you add something in Life OS while offline, it stays on your device until it is uploaded (only with your session). For the journal PIN we only store an encrypted fingerprint (hash), never the PIN. That is why we don’t show you a cookie banner: we only use what is strictly necessary, which the law allows without asking for consent.",
    ] },
    { id: "seguridad", title: "Security", body: [
      "We use encrypted connections, encrypted password storage, two-step verification for the team and database permissions so each person sees only their own data. No system is perfect: if a breach could affect your rights, we notify the competent authority (in the European Union, within 72 hours) and, if the risk is high, you too, without delay.",
    ] },
    { id: "derechos", title: "Your rights", body: [
      "You can ask to access your data, correct it, delete it, take it with you (portability), object to or restrict certain uses, and withdraw any consent you gave, without affecting what was done before. Many things you can do directly from Studio → Settings (download your data, delete your account) or from Life OS → Settings → Your data. For anything else, write to **team@mycen.id**; to protect your account, we may ask you to confirm it’s you (for example, by writing from your account’s email). It’s free.",
      "We respond within the legal deadlines (in Argentina, 10 calendar days for access and 5 business days to correct or delete). You can also file a complaint with the data protection authority: in Argentina, the **Agency for Access to Public Information (AAIP)**; in the European Union, the authority in your country; in Brazil, the **ANPD**.",
    ] },
    { id: "segun-pais", title: "Depending on where you live", body: [
      "In addition to the above:",
      { list: [
        "**European Union, European Economic Area, United Kingdom and Switzerland:** we respond within one month (two more if the request is complex, and we tell you). You can complain to the data protection authority of your country.",
        "**Brazil (LGPD):** you can also ask which companies we share your data with and request a review of an automated decision. Authority: the **ANPD**.",
        "**United States (California and states with privacy laws, such as Virginia, Colorado, Connecticut or Texas):** you can know what data we hold — identifiers such as your name and email, what you publish, app usage data and, only if you log it, how you felt, sensitive data we use solely to show it to you —, ask us to correct or delete it, and take it with you. We do not sell or share your data for advertising, so there is nothing to opt out of; we still honor the Global Privacy Control signal. You can act through an authorized agent, and we will not treat you differently for exercising your rights. If we deny a request, you can appeal by replying with the subject “Appeal” and, if you still disagree, complain to your state’s attorney general.",
        "**Canada, Australia, Japan and South Korea:** you can access your data, correct it and withdraw your consent. You can complain to the Privacy Commissioner of Canada, Australia’s OAIC, Japan’s PPC or Korea’s PIPC.",
        "**India (DPDP):** you can access, correct and erase your data, and nominate someone to exercise your rights if you are unable to. Grievances are first raised with us (team@mycen.id) and then with the Data Protection Board of India.",
        "**South Korea and mainland China:** since Mycen has no servers there, when you sign up we ask for a separate consent to store and process your data outside the country, with the details of what data leaves, to which providers and countries (those in “Data outside your country”), for what purpose and for how long. You can withdraw it at any time by deleting your account. In Korea you can complain to the PIPC and in China to the Cyberspace Administration (CAC).",
        "**Other countries:** we give you the rights the law of your country recognizes; write to us and we will help.",
      ] },
    ] },
    { id: "menores", title: "Children", body: [
      "Mycen is not directed at children under 13, or at anyone below the higher age required by the law of their country to use a service like this without parental consent (for example, 14 in South Korea and China, and up to 16 in some European Union countries). We do not knowingly collect data from people under that age: if we learn that an account belongs to someone who does not meet it, we delete it along with its data. If you are a parent or guardian and believe this has happened, write to **team@mycen.id**.",
      "If you are under 18, remember that anyone can see your public profile: don’t publish your address, your school or details that could be used to locate you. In Settings you can choose “Only with the link” or “Private”.",
    ] },
    { id: "cambios", title: "Changes to this policy", body: [
      "If we change this policy in an important way, we will notify you by email or within Mycen before it applies. You will always see the date of the last update at the top.",
    ] },
  ],
}

export default en
