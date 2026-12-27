# Volley Pro League

Strona i panel organizatora dla ligi siatkarskiej: tabele, terminarz, wyniki, play-offy i głosowanie na MVP.

## Funkcje

- **Dywizje:** osobne tabele, terminarze, rankingi MVP i play-offy
- **Tabela:** punktacja FIVB, sety i małe punkty, forma z 5 meczów, eksport CSV i PNG
- **Mecze:** kolejki, godziny, hale, wideo, grafika 1080×1080 na Instagram i Facebook
- **Play-off:** automatyczne pary Top 4 i awans zwycięzców
- **Kibice:** głosowanie na MVP, aktualności, zgłaszanie nowych drużyn
- **Panel organizatora:** wyniki, generator terminarza, drużyny, zawodnicy, sponsorzy, wygląd ligi

## Uruchomienie

Wymaga Node.js 22.13 lub nowszego.

```bash
npm install
npm run build
npm start    # http://localhost:3001
```

Praca nad kodem: `npm --prefix client install`, potem `npm run dev` (`http://localhost:5173`).

| Konto demo (tylko lokalnie) | E-mail | Hasło |
| --- | --- | --- |
| Organizator | `admin@liga.pl` | `admin123` |
| Kibic | `kibic@liga.pl` | `kibic123` |

## Konfiguracja

| Zmienna | Opis |
| --- | --- |
| `NODE_ENV` | `production` na serwerze |
| `JWT_SECRET` | Losowy klucz, min. 24 znaki; w produkcji wymagany |
| `DB_PATH` | Plik bazy na trwałym dysku, np. `/data/league.db` |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Pierwsze konto organizatora; bez hasła serwer wylosuje je i raz pokaże w logach |
| `CORS_ORIGIN` | Tylko gdy strona działa na innej domenie |
| `TRUST_PROXY` | Liczba proxy przed aplikacją, w produkcji domyślnie `1` |

## Hosting

Potrzebny jest serwer z Node.js lub Dockerem i trwałym dyskiem: VPS, Railway, Render albo Fly.io.

```bash
docker build -t volley-league .
docker run -d -p 3001:3001 -v league-data:/data \
  -e JWT_SECRET=<losowy-klucz> -e ADMIN_PASSWORD=<silne-haslo> volley-league
```

Bez Dockera: build `npm install && npm run build`, start `npm start`. Wymagany HTTPS. Lista kontrolna przed publikacją: [docs/hosting.md](docs/hosting.md).

## Bezpieczeństwo

Hasła haszowane scryptem, podpisane sesje unieważniane po zmianie hasła, limity logowania, rejestracji i głosów, zapytania parametryzowane, nagłówki CSP i HSTS. W produkcji serwer nie wystartuje bez `JWT_SECRET` ani z hasłem demo.

## Budowa

React 18, Vite 6, Express 4 i wbudowane w Node.js SQLite.

```
client/   interfejs
server/   API i baza (league.db)
```

## Autor

[Kamil](https://github.com/kkamilll)
