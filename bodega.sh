#!/bin/bash
# Comandos do servidor. Instalado como «bodega» por instalar.sh.
set -euo pipefail
cd "$(dirname "$(readlink -f "$0")")"
GUARDAR=14
dc() { docker compose "$@"; }
valor() { grep "^$1=" .env | cut -d= -f2-; }
poner() { if grep -q "^$1=" .env; then sed -i "s|^$1=.*|$1=$2|" .env; else echo "$1=$2" >> .env; fi; }
sql() { dc exec -T -e PGOPTIONS='-c client_min_messages=warning' db psql -qAtX -v ON_ERROR_STOP=1 -U bodega "$@"; }

ligar() {
  # O rodapé do app mostra que código está no ar.
  HASH=$(git log -1 --format=%h 2>/dev/null || true); FECHA=$(git log -1 --format=%cs 2>/dev/null || true); export HASH FECHA
  dc up -d --build --remove-orphans --wait --wait-timeout 300 || { dc ps; dc logs --tail 40 app; echo "NÃO LIGOU. O motivo está acima."; exit 1; }
  docker image prune -f >/dev/null
}

# Restaura o arquivo num banco com outro nome. O banco em uso não é tocado.
restaurar_em() {
  sql -d postgres -c "drop database if exists $1 with (force)" -c "create database $1 template template0 encoding 'UTF8'"
  dc exec -T db pg_restore --exit-on-error --no-owner -U bodega -d "$1" < "$2"
}

backup() {
  umask 077
  mkdir -p respaldos; chmod 700 respaldos
  local f; f=respaldos/bodega-$(TZ=America/Santiago date +%Y%m%d-%H%M%S).dump
  dc exec -T db pg_dump -Fc -U bodega bodega > "$f.parcial"
  # Backup que nunca foi restaurado não é backup: restaura ao lado e confere o saldo.
  restaurar_em prueba "$f.parcial"
  dc run --rm --no-deps -T -e DATABASE_URL="postgres://bodega:$(valor CLAVE_BANCO)@db:5432/prueba" app python manage.py auditoria
  sql -d postgres -c "drop database prueba with (force)"
  mv "$f.parcial" "$f"
  ls -1 respaldos/bodega-*.dump | sort -r | tail -n +$((GUARDAR + 1)) | xargs -r rm --
  echo "Backup testado: $PWD/$f ($(du -h "$f" | cut -f1))"
}

# Diz o que está mal. O app responde pelo endereço do cliente, com HTTPS, e o último backup testado é de hoje ou de ontem.
tudo_bem() {
  local d; d=$(valor DOMINIO)
  curl -fsS -m 20 --retry 2 -o /dev/null "https://$d/api/yo" || { echo "$(date '+%F %T') O app não responde em https://$d"; return 1; }
  [ -n "$(find respaldos -name 'bodega-*.dump' -mmin -1560 2>/dev/null)" ] || { echo "$(date '+%F %T') Não há backup testado das últimas 26 horas"; return 1; }
}
# A cada 10 minutos. Só chama o endereço do aviso se está tudo bem: o silêncio é que dispara o e-mail, até com a máquina desligada.
pulso() {
  local a; a=$(valor AVISO || true)
  [ -z "$a" ] || { tudo_bem && curl -fsS -m 20 --retry 2 -o /dev/null "$a"; }
}

case "${1:-ajuda}" in
  ligar) ligar; echo "No ar: https://$(valor DOMINIO)" ;;
  atualizar)
    backup
    git pull --ff-only
    dc pull -q --ignore-buildable
    dc build -q --pull # correções de segurança do sistema de base
    exec ./bodega.sh ligar ;;
  noite)
    echo "--- $(date)"
    find respaldos -name '*.parcial' -mmin +600 -delete 2>/dev/null || true
    dc exec -T app python manage.py clearsessions
    backup ;;
  backup) backup ;;
  restaurar)
    f=$(readlink -f "${2:?Falta o arquivo. Os que existem: $(ls respaldos 2>/dev/null | tr '\n' ' ')}")
    [ -f "$f" ] || { echo "Não achei $f"; exit 1; }
    read -rp "Isto troca TODOS os dados atuais pelos de $(basename "$f"). Escreva SIM: " r
    [ "$r" = SIM ] || { echo "Nada mudou."; exit 1; }
    restaurar_em nuevo "$f"
    dc stop app
    viejo=viejo_$(date +%Y%m%d%H%M%S)
    sql -d postgres -c "select pg_terminate_backend(pid) from pg_stat_activity where datname = 'bodega'" >/dev/null
    sql -d postgres -c "alter database bodega rename to $viejo" -c "alter database nuevo rename to bodega"
    ligar
    echo "Restaurado. O que havia antes ficou no banco $viejo." ;;
  convite)
    echo "Endereço de convite: https://$(valor DOMINIO)/#/invitacion/$(valor CODIGO_ALTA)"
    echo "Quem tem esse endereço cria conta. Para trocar o código: bodega convite-novo" ;;
  convite-novo) poner CODIGO_ALTA "$(openssl rand -hex 6)"; ligar; exec ./bodega.sh convite ;;
  dominio)
    d=${2:?Falta o domínio. Exemplo: bodega dominio app.meunegocio.cl}
    [[ $d =~ ^[a-z0-9-]+(\.[a-z0-9-]+)+$ ]] || { echo "Só o nome, em minúsculas, sem https://"; exit 1; }
    getent ahostsv4 "$d" >/dev/null || { echo "$d ainda não aponta para nenhum servidor. Crie o registro A no DNS e espere."; exit 1; }
    poner DOMINIO "$d"; ligar; echo "No ar: https://$d" ;;
  senha) dc exec app python manage.py changepassword "${2:?Falta o correo}" ;;
  soporte) dc exec -T app python manage.py soporte "${2:?Falta o código que aparece no rodapé do app}" ;;
  contacto)
    [[ ${2:?Falta o contacto. Exemplo: bodega contacto +56912345678} =~ ^[[:alnum:]@.+:/_-]+$ ]] || { echo "Só um telefone, um correio ou um endereço, sem espaços."; exit 1; }
    poner SOPORTE "$2"; ligar; echo "O app já mostra: $2" ;;
  pulso) pulso ;;
  aviso)
    [[ ${2:?Falta o endereço que recebe o aviso. Exemplo: bodega aviso https://hc-ping.com/CODIGO} =~ ^https://[[:alnum:]./_~?=%-]+$ ]] || { echo "Só um endereço https://, sem espaços."; exit 1; }
    poner AVISO "$2"
    [ -n "$(ls respaldos/bodega-*.dump 2>/dev/null)" ] || backup
    pulso; echo "Aviso ligado. Se o servidor cair ou um backup falhar, quem recebe esse endereço avisa você." ;;
  chave)
    # Para o repositório privado: o servidor lê o código com uma chave só dele.
    [ -f /root/.ssh/bodega ] || { mkdir -p /root/.ssh; chmod 700 /root/.ssh; ssh-keygen -qt ed25519 -N '' -C servidor-bodega -f /root/.ssh/bodega; }
    git config core.sshCommand "ssh -i /root/.ssh/bodega -o StrictHostKeyChecking=accept-new"
    git remote set-url origin "$(git remote get-url origin | sed -E 's|^https://github.com/|git@github.com:|')"
    echo "No GitHub: Settings > Deploy keys > Add deploy key. Cole isto, sem marcar «Allow write access»:"
    cat /root/.ssh/bodega.pub ;;
  estado)
    dc ps --format 'table {{.Service}}\t{{.Status}}'
    echo; df -h / | tail -1 | awk '{print "Disco livre: " $4}'; free -m | awk '/Mem/ {print "Memória livre: " $7 " MB"}'
    echo "Último backup: $(ls -1 respaldos/*.dump 2>/dev/null | tail -1 || true)"
    grep -q '^AVISO=.' .env && echo "Aviso: ligado" || echo "Aviso: desligado. Ligue com «bodega aviso»"
    tudo_bem && echo "Tudo bem." ;;
  registro) dc logs --tail "${2:-100}" app caddy ;;
  *) cat <<FIM
bodega estado               o que está ligado, disco, memória, último backup e o que está mal
bodega atualizar            backup, baixa o código novo e religa
bodega backup               faz um backup agora e testa a restauração
bodega restaurar ARQUIVO    volta os dados para um backup
bodega convite              endereço para criar conta
bodega convite-novo         troca o código de convite
bodega dominio NOME         usa um domínio seu
bodega senha CORREO         troca a senha de um usuário
bodega soporte CODIGO       de quem é o código do rodapé: empresa, pessoa, hora e versão.
                            Com o da instalação, dá também a chave de hoje para a tela de parâmetros
bodega contacto TELEFONE    como o cliente fala com o suporte (telefone, correio ou endereço)
bodega aviso ENDEREÇO       manda um e-mail se o servidor cair ou um backup falhar (veja HOSPEDAGEM.md)
bodega chave                deixa o servidor ler o repositório privado
bodega registro             últimas mensagens de erro
FIM
    ;;
esac
