// Testi dell'interfaccia. Le due lingue devono avere le stesse chiavi (lo verifica un test).

export const texts = {
  it: {
    description: "Film, serie, libri, manga, fumetti e musica consigliati dai tuoi amici. Senza recensioni.",
    types: {
      film: { one: "Film", many: "Film", did: "Ho appena visto", hint: "il titolo del film" },
      serie: { one: "Serie TV", many: "Serie TV", did: "Ho appena finito", hint: "il titolo della serie" },
      libro: { one: "Libro", many: "Libri", did: "Ho appena letto", hint: "titolo o autore del libro" },
      manga: { one: "Manga", many: "Manga", did: "Ho appena letto", hint: "il titolo del manga" },
      fumetto: { one: "Fumetto", many: "Fumetti", did: "Ho appena letto", hint: "il titolo del fumetto" },
      album: { one: "Album", many: "Album", did: "Ho appena ascoltato", hint: "titolo o artista dell’album" },
      canzone: { one: "Canzone", many: "Canzoni", did: "Ho appena ascoltato", hint: "titolo o artista della canzone" },
    },
    all: "Tutto",
    category: "Categoria",
    more: "Mostra altri",
    now: "adesso",

    navMain: "Principale",
    navHome: "IMHO, pagina iniziale",
    people: "Persone",
    account: "Il tuo account",
    otherLanguage: "Read in English",

    recommend: "Consiglia",
    recommendToo: "Consiglio anch’io",
    recommended: "Lo consigli",
    undoHint: "Premi per togliere il consiglio",
    toastDone: "Consigliato!",
    toastUndone: "Consiglio tolto.",
    recommendedBy: "Consigliato da",
    nobody: "Nessuno lo consiglia più",
    others: (n) => (n === 1 ? " e un’altra persona" : ` e altre ${n} persone`),
    count: (n) => `${n} ${n === 1 ? "consiglio" : "consigli"}`,
    seeOn: (source) => `Scheda su ${source}`,

    motto: "In my own honest opinion: film, serie, libri, manga, fumetti e musica consigliati dai tuoi amici. Niente voti, niente recensioni.",
    name: "Nome",
    nameRule: "Da 3 a 20 caratteri: lettere, numeri o _",
    password: "Password",
    passwordRule: "Almeno 10 caratteri.",
    signupFirst: "Crea il primo account",
    signup: "Crea il tuo account",
    haveAccount: "Ho già un account",
    login: "Accedi",
    forgot: "Password dimenticata?",
    createAccount: "Crea un account",
    needInvite: "Per iscriverti chiedi un link di invito a chi è già dentro.",
    recover: "Scegli una nuova password",
    recoveryCode: "Codice di recupero",
    recoveryHint: "Quello che hai salvato dopo l’iscrizione.",
    newPassword: "Nuova password",
    changePassword: "Cambia password",
    back: "Torna indietro",

    saveCode: "Salva questo codice",
    saveCodeWhy: "Se dimentichi la password è l’unico modo per rientrare. Non lo mostreremo più.",
    saved: "L’ho salvato",
    copyCode: "Copia il codice",
    codeCopied: "Codice copiato.",
    copyFrom: "Copia da qui:",

    feedTitle: "Consigliati di recente",
    emptyShelf: "Lo scaffale è vuoto",
    emptyType: "Qui non c’è ancora niente",
    emptyHint: "Metti la prima cosa che ti è piaciuta.",
    emptyMine: "Qui non hai ancora consigliato niente.",
    emptyTheirs: (name) => `Qui ${name} non ha ancora consigliato niente.`,

    searching: "Cerco…",
    noResults: (q) => `Nessun risultato per “${q}”.`,
    addByHand: "Non lo trovi? Aggiungilo a mano",
    title: "Titolo",
    creator: "Di chi è",
    creatorHint: "Autore, regista o artista. Facoltativo.",

    inviteWhy: "Qui si entra solo con un invito. Il link vale per tutti: mandalo solo a chi vuoi dentro.",
    copyInvite: "Copia il link di invito",
    inviteCopied: "Link di invito copiato.",
    newInvite: "Cambia link",
    newInviteConfirm: "Il link attuale smetterà di funzionare. Ne creo uno nuovo?",
    newInviteDone: "Nuovo link pronto da copiare.",
    remove: "Rimuovi",
    removeConfirm: (name) => `Rimuovo ${name} e tutti i suoi consigli? Non si può annullare.`,
    removed: (name) => `${name} non è più su IMHO. Il link di invito è cambiato.`,

    yourName: (name) => `Il tuo nome è ${name}.`,
    logout: "Esci",
    changePasswordWhy: "Usciremo da tutti gli altri dispositivi e riceverai un nuovo codice di recupero.",
    currentPassword: "Password attuale",
    deleteAccount: "Elimina account",
    deleteWhy: "Cancella per sempre il tuo account e tutti i tuoi consigli.",
    deleteConfirm: "Elimino il tuo account e tutti i tuoi consigli? Non si può annullare.",

    notFound: "Non c’è",
    trouble: "Non ci siamo",
    backToShelf: "Torna allo scaffale",
    retry: "Riprova",

    errors: {
      generic: "Qualcosa è andato storto. Riprova.",
      offline: "Sei offline? Non riesco a raggiungere IMHO.",
      too_many: "Troppi tentativi. Aspetta qualche minuto e riprova.",
      bad_request: "Richiesta non valida. Ricarica la pagina e riprova.",
      bad_name: "Il nome deve avere da 3 a 20 caratteri: lettere, numeri o _.",
      login_required: "Devi accedere.",
      owner_only: "Solo chi gestisce IMHO può farlo.",
      not_found: "Questa pagina non esiste.",
      invite_required: "Per iscriverti serve un link di invito valido. Chiedilo a chi è già dentro.",
      name_taken: "Questo nome è già preso.",
      wrong_login: "Nome o password sbagliati.",
      wrong_code: "Nome o codice di recupero sbagliati.",
      wrong_password: "La password attuale è sbagliata.",
      no_person: "Questa persona non è su IMHO.",
      not_yourself: "Non puoi rimuovere te stesso da qui.",
      no_item: "Quest’opera non è su IMHO.",
      catalog_down: "Il catalogo non risponde. Riprova tra poco o aggiungi il titolo a mano.",
      title_required: "Scrivi almeno il titolo.",
    },
  },

  en: {
    description: "Films, TV shows, books, manga, comics and music recommended by your friends. No reviews.",
    types: {
      film: { one: "Film", many: "Films", did: "I just watched", hint: "film title" },
      serie: { one: "TV show", many: "TV shows", did: "I just finished", hint: "show title" },
      libro: { one: "Book", many: "Books", did: "I just read", hint: "book title or author" },
      manga: { one: "Manga", many: "Manga", did: "I just read", hint: "manga title" },
      fumetto: { one: "Comic", many: "Comics", did: "I just read", hint: "comic title" },
      album: { one: "Album", many: "Albums", did: "I just listened to", hint: "album title or artist" },
      canzone: { one: "Song", many: "Songs", did: "I just listened to", hint: "song title or artist" },
    },
    all: "All",
    category: "Category",
    more: "Show more",
    now: "just now",

    navMain: "Main",
    navHome: "IMHO, home page",
    people: "People",
    account: "Your account",
    otherLanguage: "Leggi in italiano",

    recommend: "Recommend",
    recommendToo: "Recommend it too",
    recommended: "You recommend it",
    undoHint: "Click to remove your recommendation",
    toastDone: "Recommended!",
    toastUndone: "Recommendation removed.",
    recommendedBy: "Recommended by",
    nobody: "No one recommends it any more",
    others: (n) => (n === 1 ? " and 1 other" : ` and ${n} others`),
    count: (n) => `${n} ${n === 1 ? "recommendation" : "recommendations"}`,
    seeOn: (source) => `View on ${source}`,

    motto: "In my own honest opinion: films, TV shows, books, manga, comics and music recommended by your friends. No ratings, no reviews.",
    name: "Username",
    nameRule: "3 to 20 characters: letters, numbers or _",
    password: "Password",
    passwordRule: "At least 10 characters.",
    signupFirst: "Create the first account",
    signup: "Create your account",
    haveAccount: "I already have an account",
    login: "Log in",
    forgot: "Forgot your password?",
    createAccount: "Create an account",
    needInvite: "To sign up, ask someone who’s already in for an invite link.",
    recover: "Choose a new password",
    recoveryCode: "Recovery code",
    recoveryHint: "The one you saved after signing up.",
    newPassword: "New password",
    changePassword: "Change password",
    back: "Go back",

    saveCode: "Save this code",
    saveCodeWhy: "If you forget your password, it’s the only way back in. We won’t show it again.",
    saved: "I’ve saved it",
    copyCode: "Copy the code",
    codeCopied: "Code copied.",
    copyFrom: "Copy from here:",

    feedTitle: "Recently recommended",
    emptyShelf: "The shelf is empty",
    emptyType: "Nothing here yet",
    emptyHint: "Start with something you loved.",
    emptyMine: "You haven’t recommended anything here yet.",
    emptyTheirs: (name) => `${name} hasn’t recommended anything here yet.`,

    searching: "Searching…",
    noResults: (q) => `No results for “${q}”.`,
    addByHand: "Can’t find it? Add it yourself",
    title: "Title",
    creator: "Who made it",
    creatorHint: "Author, director or artist. Optional.",

    inviteWhy: "You can only join with an invite. The same link works for everyone, so only send it to people you want in.",
    copyInvite: "Copy the invite link",
    inviteCopied: "Invite link copied.",
    newInvite: "Replace link",
    newInviteConfirm: "The current link will stop working. Create a new one?",
    newInviteDone: "New link ready to copy.",
    remove: "Remove",
    removeConfirm: (name) => `Remove ${name} and all their recommendations? This can’t be undone.`,
    removed: (name) => `${name} is no longer on IMHO. The invite link has changed.`,

    yourName: (name) => `Your username is ${name}.`,
    logout: "Log out",
    changePasswordWhy: "You’ll be logged out on all other devices and get a new recovery code.",
    currentPassword: "Current password",
    deleteAccount: "Delete account",
    deleteWhy: "Permanently deletes your account and all your recommendations.",
    deleteConfirm: "Delete your account and all your recommendations? This can’t be undone.",

    notFound: "Nothing here",
    trouble: "That didn’t work",
    backToShelf: "Back to the shelf",
    retry: "Try again",

    errors: {
      generic: "Something went wrong. Try again.",
      offline: "Are you offline? IMHO can’t be reached.",
      too_many: "Too many attempts. Wait a few minutes and try again.",
      bad_request: "Invalid request. Reload the page and try again.",
      bad_name: "Usernames must be 3 to 20 characters: letters, numbers or _.",
      login_required: "You need to log in.",
      owner_only: "Only the person who runs IMHO can do that.",
      not_found: "This page doesn’t exist.",
      invite_required: "You need a valid invite link to sign up. Ask someone who’s already in.",
      name_taken: "That username is taken.",
      wrong_login: "Wrong username or password.",
      wrong_code: "Wrong username or recovery code.",
      wrong_password: "Your current password is wrong.",
      no_person: "This person isn’t on IMHO.",
      not_yourself: "You can’t remove yourself from here.",
      no_item: "This title isn’t on IMHO.",
      catalog_down: "The catalogue isn’t responding. Try again shortly or add the title yourself.",
      title_required: "Enter a title.",
    },
  },
};

const KEY = "imho-lang";

// Vale la scelta fatta a mano; altrimenti la prima lingua del dispositivo che conosciamo, o l'inglese.
export function pickLanguage(saved, preferred) {
  if (saved in texts) return saved;
  return preferred.map((l) => l.slice(0, 2).toLowerCase()).find((l) => l in texts) || "en";
}

export function currentLanguage() {
  let saved = null;
  try {
    saved = localStorage.getItem(KEY);
  } catch {}
  return pickLanguage(saved, navigator.languages || [navigator.language || "en"]);
}

export function saveLanguage(lang) {
  try {
    localStorage.setItem(KEY, lang);
  } catch {}
}
