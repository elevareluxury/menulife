import type { MacroSet } from './types'

const es: MacroSet = {
  need_info: { title: 'Pedir más datos', body: '¡Hola! Gracias por escribirnos. Para ayudarte necesitamos un poco más de información: tu usuario de Mycen (mycen.id/usuario), si usás la app o la web, desde qué dispositivo y, si podés, una captura de lo que ves.\n\nEl equipo de Mycen' },
  confirm_email: { title: 'No le llegó el mail de confirmación', body: '¡Hola! Te acabamos de mandar un link para entrar a tu cuenta: al tocarlo, también queda confirmada. Revisá la bandeja de entrada y la carpeta de spam o promociones. El link vale por poco tiempo.\n\nEl equipo de Mycen' },
  password: { title: 'Cambiar la contraseña', body: '¡Hola! Te mandamos un link para elegir una contraseña nueva. Revisá también la carpeta de spam. El link vale por poco tiempo y sirve una sola vez. Nunca te vamos a pedir tu contraseña.\n\nEl equipo de Mycen' },
  verify_identity: { title: 'Comprobar que es la persona', body: '¡Hola! Para cuidar tu cuenta, antes de hacer cambios necesitamos confirmar que sos vos. Te mandamos un mail al email de tu cuenta con el botón "Sí, soy yo": tocalo y seguimos.\n\nEl equipo de Mycen' },
  mfa_removed: { title: 'Ya sacamos la verificación en dos pasos', body: '¡Hola! Listo: sacamos la verificación en dos pasos de tu cuenta. Ya podés entrar sólo con tu contraseña (o con Google). Te recomendamos volver a activarla en Ajustes con el celular nuevo.\n\nEl equipo de Mycen' },
  data_copy: { title: 'Copia de sus datos', body: '¡Hola! Podés descargar una copia de todos tus datos cuando quieras desde Studio → Ajustes → "Descargar mis datos" (perfil, Spaces, mensajes y Life OS). Si no podés entrar a tu cuenta, contanos y te ayudamos.\n\nEl equipo de Mycen' },
  deleted: { title: 'Cuenta borrada', body: '¡Hola! Tal como pediste, borramos tu cuenta de Mycen con tu perfil, tus fotos y todo Life OS. Gracias por haber usado Mycen; si algún día querés volver, vas a ser bienvenido.\n\nEl equipo de Mycen' },
  appeal_kept: { title: 'Revisión: la suspensión sigue', body: '¡Hola! Una persona del equipo revisó tu perfil y la suspensión se mantiene, porque incumple nuestras reglas de contenido (mycen.id/terminos#reglas). Si cambiás lo que incumple, respondé este mail y lo volvemos a mirar.\n\nEl equipo de Mycen' },
  appeal_lifted: { title: 'Revisión: levantamos la suspensión', body: '¡Hola! Revisamos tu perfil y levantamos la suspensión: ya se ve de nuevo. Gracias por la paciencia y disculpá las molestias.\n\nEl equipo de Mycen' },
  copyright: { title: 'Aviso de derechos de autor', body: '¡Hola! Recibimos tu aviso. Para revisarlo necesitamos: el link exacto en Mycen, qué obra es tuya (y un link a la original), tu nombre completo y una declaración de que la información es correcta y que sos titular o tenés permiso para actuar en su nombre.\n\nEl equipo de Mycen' },
}
export default es
