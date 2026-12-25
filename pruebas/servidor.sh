#!/bin/bash
# Instala o Bodega num Ubuntu vazio, do jeito que diz HOSPEDAGEM.md, e usa cada comando «bodega».
# CUIDADO: apaga o Docker que houver. Só para máquina descartável: o GitHub o roda em cada envio (.github/workflows/testes.yml).
set -uo pipefail
[ "${CI:-}" = true ] && [ "$(id -u)" = 0 ] || { echo "Só como root e numa máquina descartável, com CI=true."; exit 1; }
REPO=$(cd "$(dirname "$0")/.." && pwd); export REPO
D=localhost; GALLETAS=$(mktemp); MAL=0

ok() { local n=$1; shift; if "$@"; then echo "ok    $n"; else echo "FALHA $n"; MAL=$((MAL + 1)); fi; }
no() { ! "$@"; }
tem() { [[ $1 == *"$2"* ]] || { echo "      esperava «$2», veio: ${1:0:600}"; false; }; }
dc() { docker compose --project-directory /opt/bodega "$@"; }
valor() { grep "^$1=" /opt/bodega/.env | cut -d= -f2-; }
api() { # método, endereço e JSON
  curl -sS -m 30 -b "$GALLETAS" -c "$GALLETAS" -H 'Content-Type: application/json' -H "Referer: https://$D/" \
    -H "X-CSRFToken: $(awk '$6 == "csrftoken" {print $7}' "$GALLETAS")" -X "$1" ${3:+-d "$3"} "https://$D/api/$2"
}
crear() { api GET yo >/dev/null; api POST cuenta "{\"codigo\":\"$1\",\"empresa\":\"$2\",\"nombre\":\"Ana\",\"email\":\"$3\",\"clave\":\"$CLAVE\"}"; }
entrar() { : > "$GALLETAS"; api GET yo >/dev/null; api POST entrar "{\"email\":\"$1\",\"clave\":\"$2\"}"; }
esperar() { for _ in $(seq 60); do curl -fsS -m 5 -o /dev/null "https://$D/api/yo" 2>/dev/null && return; sleep 2; done; return 1; }
confiar() { # em «localhost» o Caddy assina o próprio certificado; num servidor de verdade não faz falta
  dc cp caddy:/data/caddy/pki/authorities/local/root.crt /usr/local/share/ca-certificates/caddy.crt && update-ca-certificates >/dev/null
}
cerrado() { ! (exec 3<> "/dev/tcp/127.0.0.1/$1") 2>/dev/null; }
CLAVE=$(openssl rand -hex 8)

echo "== Máquina vazia"
dpkg-query -W -f '${Package}\n' | grep -E '^(docker|containerd|moby)' | xargs -r apt-get purge -yq >/dev/null
rm -rf /var/lib/docker /etc/docker
git config --system --add safe.directory '*'

echo "== Instalar"
desde=$SECONDS
DOMINIO=$D IP=127.0.0.1 bash < "$REPO/instalar.sh" | tee /tmp/instalar.txt || { echo "FALHA a instalação"; dc logs --tail 60; exit 1; }
echo "nota  instalou em $((SECONDS - desde)) s"
ok "o instalador termina com o convite" tem "$(cat /tmp/instalar.txt)" "https://$D/#/invitacion/$(valor CODIGO_ALTA)"
ok "os segredos só o root lê" tem "$(stat -c '%a %U' /opt/bodega/.env)" "600 root"
confiar

echo "== O app"
ok "responde com HTTPS" esperar
cabeza=$(curl -sSI "https://$D/")
ok "com política de conteúdo" tem "${cabeza,,}" "content-security-policy"
ok "e obriga HTTPS" tem "${cabeza,,}" "strict-transport-security"
ok "HTTP leva a HTTPS" tem "$(curl -sSI "http://$D/")" "https://$D/"
ok "o banco não se vê de fora" cerrado 5432
ok "o app sem HTTPS também não" cerrado 8000
ok "sem o código não se cria conta" tem "$(crear malo Otra otra@demo.cl)" "error"
ok "com o convite, sim" tem "$(crear "$(valor CODIGO_ALTA)" "Ferretería Ana" ana@demo.cl)" '"ADMIN"'
ok "e se entra com ela" tem "$(entrar ana@demo.cl "$CLAVE")" "ana@demo.cl"
yo=$(api GET yo)
ok "o rodapé diz que código está no ar" tem "$yo" "\"$(git -C /opt/bodega log -1 --format=%h)\""
ok "o consultor lê a ajuda" tem "$(api GET 'consultor?q=vender')" "salida"
ok "sai a planilha de exemplo" [ "$(curl -sS -b "$GALLETAS" -o /dev/null -w '%{http_code}' "https://$D/api/planilla/productos.xlsx")" = 200 ]

echo "== Aviso e backup"
ok "sem aviso ligado, o pulso cala" [ -z "$(bodega pulso 2>&1)" ]
ok "o estado diz que falta backup" tem "$(bodega estado 2>&1)" "Não há backup testado"
ok "ligar o aviso faz o primeiro backup" tem "$(bodega aviso "https://$D/api/yo" 2>&1)" "Aviso ligado"
ok "e o estado fica bem" tem "$(bodega estado 2>&1)" "Tudo bem."
ok "a noite roda como o cron a chama" tem "$(env -i HOME=/root SHELL=/bin/sh "$(head -1 /etc/cron.d/bodega)" bodega noite 2>&1)" "Backup testado"
ok "o saldo foi conferido" tem "$(bodega backup 2>&1)" "Saldo e movimentos batem"
ok "os backups só o root lê" tem "$(stat -c '%a %U' /opt/bodega/respaldos)" "700 root"
bueno=$(ls -1 /opt/bodega/respaldos/*.dump | tail -1)
sed -i "s|^AVISO=.*|AVISO=https://$D:9/|" /opt/bodega/.env
ok "o pulso chama mesmo o endereço" no bodega pulso
sed -i "s|^AVISO=.*|AVISO=https://$D/api/yo|" /opt/bodega/.env
touch -d '2 days ago' /opt/bodega/respaldos/*.dump
ok "backup velho: o pulso para" tem "$(bodega pulso 2>&1)" "Não há backup testado"
touch /opt/bodega/respaldos/*.dump
dc stop app
ok "app caído: o pulso para" tem "$(bodega pulso 2>&1)" "O app não responde"
dc start app; esperar
ok "endereço de aviso com espaço não entra" no bodega aviso "https://a b"

dc stop db
ok "sem banco, o app diz que falhou" [ "$(curl -sS -m 60 -b "$GALLETAS" -o /dev/null -w '%{http_code}' "https://$D/api/yo")" = 500 ]
ok "e o erro fica no registro, com o rastro" tem "$(bodega registro 300 2>&1)" "OperationalError"
dc start db
for _ in $(seq 60); do dc exec -T db pg_isready -q -h 127.0.0.1 -U bodega && break; sleep 1; done

echo "== Restaurar"
crear "$(valor CODIGO_ALTA)" Nueva nueva@demo.cl >/dev/null
ok "a conta criada depois do backup existe" tem "$(entrar nueva@demo.cl "$CLAVE")" "nueva@demo.cl"
ok "sem escrever SIM nada muda" no bodega restaurar "$bueno" <<< "nao"
ok "restaura" tem "$(bodega restaurar "$bueno" <<< "SIM" 2>&1)" "Restaurado"
esperar
ok "volta o que havia" tem "$(entrar ana@demo.cl "$CLAVE")" '"ADMIN"'
ok "e some o que veio depois" tem "$(entrar nueva@demo.cl "$CLAVE")" "error"

echo "== Suporte"
entrar ana@demo.cl "$CLAVE" >/dev/null
instalacion=$(api GET yo | sed -E 's/.*"instalacion": *"([^"]+)".*/\1/')
ok "o código do rodapé diz quem é e dá a chave" tem "$(bodega soporte "$instalacion" 2>&1)" "Chave da tela de parâmetros"
ok "código que não existe" no bodega soporte ZZZZ-ZZZZ
bodega contacto +56912345678; esperar
ok "o app mostra o contato" tem "$(api GET yo)" "+56912345678"
antes=$(valor CODIGO_ALTA)
bodega convite-novo; esperar
ok "convite novo é outro código" [ "$antes" != "$(valor CODIGO_ALTA)" ]
ok "e o antigo já não serve" tem "$(: > "$GALLETAS"; crear "$antes" Tarde tarde@demo.cl)" "error"
NUEVA=$(openssl rand -hex 8)
{ sleep 12; echo "$NUEVA"; sleep 3; echo "$NUEVA"; sleep 5; } | script -qec "bodega senha ana@demo.cl" /dev/null
ok "a senha esquecida se troca no servidor" tem "$(entrar ana@demo.cl "$NUEVA")" "ana@demo.cl"
ok "e a velha já não entra" tem "$(entrar ana@demo.cl "$CLAVE")" "error"

echo "== Atualizar, reiniciar e mudar de domínio"
git -C "$REPO" -c user.name=prueba -c user.email=prueba@localhost commit -q --allow-empty -m "Versão seguinte"
bodega atualizar; ok "atualizar liga de novo" esperar
ok "com o código novo" tem "$(api GET yo)" "\"$(git -C "$REPO" log -1 --format=%H | cut -c1-7)"
systemctl restart docker
ok "depois de reiniciar, volta sozinho" esperar
cp /opt/bodega/.env /tmp/env
DOMINIO=outro.cl bash < "$REPO/instalar.sh" >/dev/null 2>&1; esperar
ok "instalar outra vez não troca os segredos" cmp -s /opt/bodega/.env /tmp/env
ok "nem perde a conta" tem "$(entrar ana@demo.cl "$NUEVA")" '"ADMIN"'
ok "domínio que não aponta para cá não entra" no bodega dominio "nao-existe.invalid"
D=app.localhost
ok "domínio próprio" tem "$(bodega dominio $D 2>&1)" "No ar: https://$D"
ok "responde nele" esperar
ok "a chave do repositório privado" tem "$(bodega chave 2>&1)" "ssh-ed25519"

echo "nota  memória: $(docker stats --no-stream --format '{{.Name}} {{.MemUsage}}' | sed 's| / .*||' | paste -sd ' ')"
echo "nota  imagem: $(docker image ls bodega-app --format '{{.Size}}')"
[ $MAL = 0 ] && echo "Tudo certo." || { echo "Falhas: $MAL"; dc logs --tail 12 app caddy; exit 1; }
