import type { MacroSet } from './types'

const it: MacroSet = {
  need_info: { title: 'Chiedere più dati', body: 'Ciao! Grazie per averci scritto. Per aiutarti ci servono un po’ più di informazioni: il tuo nome utente Mycen (mycen.id/utente), se usi l’app o il web, da quale dispositivo e, se puoi, uno screenshot di ciò che vedi.\n\nIl team di Mycen' },
  confirm_email: { title: 'Non è arrivata l’email di conferma', body: 'Ciao! Ti abbiamo appena inviato un link per accedere al tuo account: toccandolo, l’account viene anche confermato. Controlla la posta in arrivo e la cartella spam o promozioni. Il link vale per poco tempo.\n\nIl team di Mycen' },
  password: { title: 'Cambiare la password', body: 'Ciao! Ti abbiamo inviato un link per scegliere una nuova password. Controlla anche la cartella spam. Il link vale per poco tempo e funziona una sola volta. Non ti chiederemo mai la password.\n\nIl team di Mycen' },
  verify_identity: { title: 'Verificare che sia la persona', body: 'Ciao! Per proteggere il tuo account, prima di fare modifiche dobbiamo confermare che sei tu. Ti abbiamo mandato un’email all’indirizzo del tuo account con il pulsante "Sì, sono io": toccalo e andiamo avanti.\n\nIl team di Mycen' },
  mfa_removed: { title: 'Verifica in due passaggi rimossa', body: 'Ciao! Fatto: abbiamo rimosso la verifica in due passaggi dal tuo account. Ora puoi accedere solo con la password (o con Google). Ti consigliamo di riattivarla in Impostazioni con il nuovo telefono.\n\nIl team di Mycen' },
  data_copy: { title: 'Copia dei dati', body: 'Ciao! Puoi scaricare una copia di tutti i tuoi dati quando vuoi da Studio → Impostazioni → "Scarica i miei dati" (profilo, Space, messaggi e Life OS). Se non riesci ad accedere, faccelo sapere e ti aiutiamo.\n\nIl team di Mycen' },
  deleted: { title: 'Account eliminato', body: 'Ciao! Come hai chiesto, abbiamo eliminato il tuo account Mycen con il profilo, le foto e tutto Life OS. Grazie per aver usato Mycen; se un giorno vorrai tornare, sarai il benvenuto.\n\nIl team di Mycen' },
  appeal_kept: { title: 'Revisione: la sospensione resta', body: 'Ciao! Una persona del team ha esaminato il tuo profilo e la sospensione resta, perché viola le nostre regole sui contenuti (mycen.id/terminos#reglas). Se modifichi ciò che le viola, rispondi a questa email e lo riesamineremo.\n\nIl team di Mycen' },
  appeal_lifted: { title: 'Revisione: sospensione rimossa', body: 'Ciao! Abbiamo esaminato il tuo profilo e rimosso la sospensione: è di nuovo visibile. Grazie per la pazienza e scusa per il disagio.\n\nIl team di Mycen' },
  copyright: { title: 'Segnalazione di diritto d’autore', body: 'Ciao! Abbiamo ricevuto la tua segnalazione. Per esaminarla ci servono: il link esatto su Mycen, quale opera è tua (e un link all’originale), il tuo nome completo e una dichiarazione che le informazioni sono corrette e che sei titolare dei diritti o autorizzato ad agire per suo conto.\n\nIl team di Mycen' },
}
export default it
