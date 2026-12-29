# Hosting

## Porównanie

| | GitHub Pages (demo) | Na komputerze (teraz) | Własny serwer (VPS) | Render, Railway, Fly.io | Później: kilka serwerów |
| --- | --- | --- | --- | --- | --- |
| Baza | w przeglądarce | SQLite | SQLite | SQLite na płatnym trwałym dysku | PostgreSQL, np. Neon lub Supabase |
| Gdzie są dane | localStorage, tylko na tym urządzeniu | `server/league.db` | ścieżka w `DB_PATH`, w Dockerze `/data/league.db` | dysk podłączony do usługi | w usłudze bazodanowej |
| HTTPS | jest | niepotrzebny | Caddy | jest | jest |
| Zmiany w kodzie | nie | nie | nie | nie | tak: `server/db.js` i zapytania w `server/api.js` |
| Konta | pokazowe | tak | tak | tak | tak |

SQLite to jeden plik obsługiwany przez samą aplikację, więc nie trzeba instalować ani opłacać serwera bazy. Wystarcza, dopóki aplikacja działa w jednej kopii.

## GitHub Pages

1. Wypchnij repozytorium na GitHub.
2. Settings → Pages → Source: **GitHub Actions**.
3. Actions → GitHub Pages → Run workflow (kolejne pushe na `main` publikują stronę same).

To wersja pokazowa. Pages nie uruchamia serwera, więc konta, głosy i wyniki istnieją tylko w przeglądarce danej osoby. Do prawdziwej ligi potrzebny jest serwer.

## Serwer

1. Wygeneruj klucz: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`.
2. Ustaw `NODE_ENV=production`, `JWT_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` i `DB_PATH` na trwałym dysku. Obraz Dockera ma już `NODE_ENV` i `DB_PATH=/data/league.db`.
3. Uruchom aplikację za HTTPS (Railway, Render i Fly.io dają go same; na VPS użyj Caddy lub Nginx).
4. Zaloguj się. Liga jest pusta: dodaj drużyny, zawodników i wygeneruj terminarz.
5. Usuń `ADMIN_PASSWORD` z konfiguracji. Hasło zmienisz po kliknięciu swojego imienia w nagłówku.

Jeśli wgrywasz lokalną bazę, najpierw zmień w niej hasło organizatora. Z hasłem `admin123` serwer nie wystartuje.

`TRUST_PROXY` musi odpowiadać liczbie proxy przed aplikacją. Gdy aplikacja jest wystawiona bezpośrednio, ustaw `0`, inaczej limity zapytań da się obejść.

## Kopie zapasowe

`npm run backup` zapisuje spójną kopię także przy działającym serwerze. Inny katalog: `npm run backup -- /sciezka`. W Dockerze:

```bash
docker exec <kontener> node server/backup.js
```

Kopiuj pliki również poza serwer. Zawierają adresy e-mail i hasze haseł. Przywracanie: zatrzymaj serwer, usuń `league.db-wal` i `league.db-shm`, podmień `league.db`.

## Strona na Pages, API na serwerze

Zbuduj interfejs z adresem API i wgraj `client/dist` na hosting statyczny:

```bash
VITE_API_URL=https://api.twojaliga.pl npm run build
```

Na serwerze ustaw `CORS_ORIGIN=https://twoja-nazwa.github.io`.

## Głosowanie

W produkcji głosowanie na MVP domyślnie wymaga konta. Można to wyłączyć w ustawieniach, ale anonimowe głosy da się mnożyć, czyszcząc dane przeglądarki.

Stan serwera: `GET /api/health`.
