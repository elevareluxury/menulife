import type { MacroSet } from './types'

const zh: MacroSet = {
  need_info: { title: '请求更多信息', body: '你好！感谢来信。为了帮助你，我们需要更多信息：你的 Mycen 用户名（mycen.id/用户名）、使用的是应用还是网页、使用什么设备，如果可以，请附上你看到的画面截图。\n\nMycen 团队' },
  confirm_email: { title: '没收到确认邮件', body: '你好！我们刚给你发送了一个登录链接：点按后账户也会一并确认。请查看收件箱以及垃圾邮件或推广邮件文件夹。链接有效期很短。\n\nMycen 团队' },
  password: { title: '修改密码', body: '你好！我们已发送一个设置新密码的链接。也请查看垃圾邮件文件夹。链接有效期很短，且只能使用一次。我们绝不会向你索要密码。\n\nMycen 团队' },
  verify_identity: { title: '确认是本人', body: '你好！为了保护你的账户，在做任何更改之前，我们需要确认是你本人。我们已向你账户的邮箱发送了一封带有“是的，是我”按钮的邮件：点按后我们就会继续处理。\n\nMycen 团队' },
  mfa_removed: { title: '已移除两步验证', body: '你好！已完成：我们移除了你账户的两步验证。现在你只需密码（或 Google）即可登录。建议你用新手机在“设置”中重新开启。\n\nMycen 团队' },
  data_copy: { title: '数据副本', body: '你好！你可以随时在 Studio → 设置 →“下载我的数据”中下载你所有数据的副本（主页、Space、消息和 Life OS）。如果无法登录，请告诉我们，我们会帮助你。\n\nMycen 团队' },
  deleted: { title: '账户已删除', body: '你好！按照你的要求，我们已删除你的 Mycen 账户，以及你的主页、照片和全部 Life OS 数据。感谢使用 Mycen；如果哪天想回来，随时欢迎。\n\nMycen 团队' },
  appeal_kept: { title: '复审：维持停用', body: '你好！团队成员已复审你的主页，停用将继续保持，因为它违反了我们的内容规则（mycen.id/terminos#reglas）。如果你修改了违规内容，请回复此邮件，我们会再次查看。\n\nMycen 团队' },
  appeal_lifted: { title: '复审：已解除停用', body: '你好！我们复审了你的主页并解除了停用：现在已重新可见。感谢你的耐心，给你带来不便深感抱歉。\n\nMycen 团队' },
  copyright: { title: '版权通知', body: '你好！我们已收到你的通知。为了审核，我们需要：Mycen 上的确切链接、哪部作品属于你（以及原作链接）、你的全名，以及一份声明，表明信息准确，并且你是权利人或已获授权代表权利人行事。\n\nMycen 团队' },
}
export default zh
