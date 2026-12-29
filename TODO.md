# TODO

## Hosting

- [ ] Wybrać hosting z trwałym dyskiem i wdrożyć według [docs/hosting.md](docs/hosting.md) (obraz Dockera nie był jeszcze sprawdzony na serwerze)
- [ ] Ustawić `NODE_ENV=production`, `JWT_SECRET`, `ADMIN_EMAIL` i `ADMIN_PASSWORD`
- [ ] Podpiąć domenę i HTTPS
- [ ] Ustawić codzienne `npm run backup` i kopiować pliki poza serwer

## Pomysły

- [ ] Powiadomienia e-mail o nowych zgłoszeniach i zmianach terminów
- [ ] Odzyskiwanie hasła przez e-mail (teraz hasło zmienia organizator w Panel → Konta)
- [ ] Konto kapitana, który sam prowadzi skład swojej drużyny
- [ ] Eksport terminarza do kalendarza (iCal)

## Zrobione

- [x] Połączyć gałąź `panel-organizatora` z `main` i wysłać na GitHub
- [x] W ustawieniach repozytorium wybrać Pages → Source → GitHub Actions
- [x] Sprawdzić stronę pod adresem https://kkamilll.github.io/leagueWeb/
