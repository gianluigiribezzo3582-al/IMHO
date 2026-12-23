# IMHO

In my own honest opinion. Un piccolo social tra amici per consigliare film, serie TV, libri, manga, fumetti, album e canzoni. Niente voti, niente recensioni: si consiglia, o si ri-consiglia quello che ha consigliato qualcun altro.

## Metterlo online (gratis)

1. Crea un account gratuito su [dash.cloudflare.com](https://dash.cloudflare.com/sign-up).
2. Vai in **Workers & Pages**, poi **Create application**, e scegli di importare un repository GitHub.
3. Autorizza GitHub e seleziona questo repository. Lascia il nome `imho` e i valori proposti (comando di deploy: `npx wrangler deploy`), poi **Save and Deploy**.
4. Apri l'indirizzo che ti dà Cloudflare (`https://imho.<tuo-nome>.workers.dev`) e **crea subito il primo account**: chi arriva per primo gestisce il sito.
5. In **Persone** copia il link di invito e mandalo agli amici.

Ogni modifica al ramo principale viene pubblicata da sola.

### Consigliato: film e serie in italiano

Senza configurazione i film arrivano da un catalogo basato su IMDb e le serie da TVmaze, soprattutto con titoli originali. Per titoli e locandine italiani:

1. Crea una chiave gratuita su [themoviedb.org](https://www.themoviedb.org/settings/api).
2. In Cloudflare apri il Worker `imho`, **Settings**, **Variables and Secrets**, e aggiungi un segreto `TMDB_KEY` con la "API Key" (non il "Read Access Token").

Meglio farlo prima di iniziare: lo stesso film preso da due cataloghi diversi risulta come due opere distinte.

## Cataloghi

| Categoria | Fonte | Chiave |
| --- | --- | --- |
| Film | TMDB, oppure Cinemeta (dati IMDb) | facoltativa |
| Serie TV | TMDB, oppure TVmaze | facoltativa |
| Libri, fumetti | Open Library | no |
| Manga | AniList, con MyAnimeList (Jikan) di riserva | no |
| Album, canzoni | Deezer | no |

Quello che manca si può aggiungere a mano. IMDb non offre un'API ufficiale gratuita.

This product uses the TMDB API but is not endorsed or certified by TMDB.

## Tema e lingua

Il tema chiaro o scuro segue il dispositivo. La lingua anche (italiano o inglese, con l'inglese per tutte le altre) e si può cambiare dalla pagina di accesso o dall'account. I testi sono in `public/i18n.js`.

## Sicurezza

- Si entra solo con un link di invito, e senza account non si vede nulla.
- La password non lascia mai il browser: al server arriva una chiave derivata (PBKDF2, 600.000 iterazioni), salvata come hash con sale.
- Non chiediamo email. Per la password dimenticata c'è un codice di recupero, mostrato una volta sola.
- Sessioni in cookie `HttpOnly`, limiti ai tentativi di accesso, CSP restrittiva.
- Chi gestisce può rimuovere persone e cambiare il link di invito.

## Sviluppo

```sh
npm install
npm run dev   # http://localhost:8787
npm test
```

- `src/index.js`: API e database (SQLite in un Durable Object)
- `src/providers.js`: ricerca nei cataloghi
- `public/`: interfaccia, senza framework né build

I font sono Sofia Sans Extra Condensed (titoli) e Sofia Sans (testi), licenza OFL.
