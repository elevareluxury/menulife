import type { MacroSet } from './types'

const pt: MacroSet = {
  need_info: { title: 'Pedir mais dados', body: 'Olá! Obrigado por escrever. Para ajudar, precisamos de um pouco mais de informação: seu usuário do Mycen (mycen.id/usuario), se você usa o app ou a web, de qual dispositivo e, se puder, uma captura do que aparece.\n\nEquipe Mycen' },
  confirm_email: { title: 'O e-mail de confirmação não chegou', body: 'Olá! Acabamos de enviar um link para entrar na sua conta: ao tocar nele, ela também fica confirmada. Confira a caixa de entrada e a pasta de spam ou promoções. O link vale por pouco tempo.\n\nEquipe Mycen' },
  password: { title: 'Mudar a senha', body: 'Olá! Enviamos um link para escolher uma nova senha. Confira também a pasta de spam. O link vale por pouco tempo e funciona uma única vez. Nunca vamos pedir sua senha.\n\nEquipe Mycen' },
  verify_identity: { title: 'Comprovar que é a pessoa', body: 'Olá! Para proteger sua conta, antes de fazer mudanças precisamos confirmar que é você. Enviamos um e-mail para o endereço da sua conta com o botão "Sim, sou eu": toque nele e continuamos.\n\nEquipe Mycen' },
  mfa_removed: { title: 'Verificação em duas etapas removida', body: 'Olá! Pronto: removemos a verificação em duas etapas da sua conta. Agora você pode entrar só com a senha (ou com o Google). Recomendamos ativá-la de novo em Ajustes com o celular novo.\n\nEquipe Mycen' },
  data_copy: { title: 'Cópia dos dados', body: 'Olá! Você pode baixar uma cópia de todos os seus dados quando quiser em Studio → Ajustes → "Baixar meus dados" (perfil, Spaces, mensagens e Life OS). Se não conseguir entrar, conte para nós e ajudamos.\n\nEquipe Mycen' },
  deleted: { title: 'Conta excluída', body: 'Olá! Como você pediu, excluímos sua conta do Mycen com seu perfil, suas fotos e todo o Life OS. Obrigado por ter usado o Mycen; se um dia quiser voltar, será bem-vindo.\n\nEquipe Mycen' },
  appeal_kept: { title: 'Revisão: a suspensão continua', body: 'Olá! Uma pessoa da equipe revisou seu perfil e a suspensão continua, porque ele viola nossas regras de conteúdo (mycen.id/terminos#reglas). Se você mudar o que viola as regras, responda este e-mail e olhamos de novo.\n\nEquipe Mycen' },
  appeal_lifted: { title: 'Revisão: suspensão removida', body: 'Olá! Revisamos seu perfil e removemos a suspensão: ele já aparece de novo. Obrigado pela paciência e desculpe o transtorno.\n\nEquipe Mycen' },
  copyright: { title: 'Aviso de direitos autorais', body: 'Olá! Recebemos seu aviso. Para analisá-lo precisamos: o link exato no Mycen, qual obra é sua (e um link para a original), seu nome completo e uma declaração de que as informações são corretas e de que você é titular ou tem autorização para agir em nome do titular.\n\nEquipe Mycen' },
}
export default pt
