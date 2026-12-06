import type { MacroSet } from './types'

const en: MacroSet = {
  need_info: { title: 'Ask for more details', body: 'Hi! Thanks for writing to us. To help you we need a bit more information: your Mycen username (mycen.id/username), whether you use the app or the web, which device, and if possible a screenshot of what you see.\n\nThe Mycen team' },
  confirm_email: { title: 'Confirmation email didn’t arrive', body: 'Hi! We just sent you a link to log in to your account: tapping it also confirms it. Check your inbox and your spam or promotions folder. The link is valid for a short time.\n\nThe Mycen team' },
  password: { title: 'Change password', body: 'Hi! We sent you a link to choose a new password. Please also check your spam folder. The link is valid for a short time and works only once. We will never ask for your password.\n\nThe Mycen team' },
  verify_identity: { title: 'Verify it’s the person', body: 'Hi! To protect your account, before making changes we need to confirm it’s you. We sent an email to your account’s address with the button "Yes, it’s me": tap it and we’ll continue.\n\nThe Mycen team' },
  mfa_removed: { title: 'Two-step verification removed', body: 'Hi! Done: we removed two-step verification from your account. You can now log in with just your password (or Google). We recommend turning it back on in Settings with your new phone.\n\nThe Mycen team' },
  data_copy: { title: 'Copy of their data', body: 'Hi! You can download a copy of all your data anytime from Studio → Settings → "Download my data" (profile, Spaces, messages and Life OS). If you can’t log in, let us know and we’ll help.\n\nThe Mycen team' },
  deleted: { title: 'Account deleted', body: 'Hi! As you asked, we deleted your Mycen account along with your profile, your photos and all of Life OS. Thanks for using Mycen; if you ever want to come back, you’ll be welcome.\n\nThe Mycen team' },
  appeal_kept: { title: 'Review: suspension stays', body: 'Hi! A person on our team reviewed your profile and the suspension stays, because it breaks our content rules (mycen.id/terminos#reglas). If you change what breaks them, reply to this email and we’ll take another look.\n\nThe Mycen team' },
  appeal_lifted: { title: 'Review: suspension lifted', body: 'Hi! We reviewed your profile and lifted the suspension: it’s visible again. Thanks for your patience and sorry for the trouble.\n\nThe Mycen team' },
  copyright: { title: 'Copyright notice', body: 'Hi! We received your notice. To review it we need: the exact link on Mycen, which work is yours (and a link to the original), your full name, and a statement that the information is accurate and that you own the rights or are authorized to act on the owner’s behalf.\n\nThe Mycen team' },
}
export default en
