#!/bin/bash
# Instala o Bodega num servidor Ubuntu 24.04 vazio. Rode como root. Pode rodar de novo sem perder nada.
set -euo pipefail
REPO=${REPO:-https://github.com/gabrielngts/wms-bogeda.git}
export DEBIAN_FRONTEND=noninteractive
PASTA=/opt/bodega

# O endereço da própria máquina. Se for de rede interna, pergunta para fora.
mi_ip() {
  local a; a=$(ip -4 route get 1.1.1.1 2>/dev/null | sed -n 's/.* src \([0-9.]*\).*/\1/p')
  if [ -n "$a" ] && ! [[ $a =~ ^(10|127|192\.168|169\.254|172\.(1[6-9]|2[0-9]|3[01])|100\.(6[4-9]|[7-9][0-9]|1[01][0-9]|12[0-7]))\. ]]; then echo "$a"; return; fi
  curl -4 -fsS --max-time 15 https://api.ipify.org || curl -4 -fsS --max-time 15 https://ifconfig.me
}

main() {
  [ "$(id -u)" = 0 ] || { echo "Rode como root."; exit 1; }
  command -v apt-get >/dev/null || { echo "Este instalador é só para Ubuntu."; exit 1; }

  echo "== 1/4 Programas"
  # Servidor recém-criado costuma estar se atualizando sozinho: espera a vez.
  apt-get -o DPkg::Lock::Timeout=600 update -q
  apt-get -o DPkg::Lock::Timeout=600 install -yq git curl openssl cron docker.io docker-buildx docker-compose-v2

  if [ "$(awk '/MemTotal/ {print int($2/1024)}' /proc/meminfo)" -lt 2500 ] && [ -z "$(swapon --noheadings 2>/dev/null)" ]; then
    { fallocate -l 1G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile &&
      echo '/swapfile none swap sw 0 0' >> /etc/fstab; } >/dev/null || echo "Sem memória extra em disco. Segue assim mesmo."
  fi
  if command -v ufw >/dev/null && [[ $(ufw status) == *"Status: active"* ]]; then
    ufw allow 80/tcp >/dev/null; ufw allow 443 >/dev/null
  fi

  echo "== 2/4 Código"
  if [ -d $PASTA/.git ]; then git -C $PASTA pull --ff-only -q; else git clone -q "$REPO" $PASTA; fi
  cd $PASTA

  echo "== 3/4 Configuração"
  if [ ! -f .env ]; then
    ip=${IP:-$(mi_ip || true)}
    [[ $ip =~ ^[0-9]+(\.[0-9]+){3}$ ]] || { echo "Não descobri o IP. Rode de novo com IP=1.2.3.4 na frente do comando."; exit 1; }
    # Vazio e fechado antes de escrever: há pastas em que o umask não manda.
    install -m 600 /dev/null .env.novo
    cat > .env.novo <<FIM
DOMINIO=${DOMINIO:-${ip//./-}.sslip.io}
CLAVE_BANCO=$(openssl rand -hex 24)
CLAVE_SECRETA=$(openssl rand -hex 40)
CODIGO_ALTA=$(openssl rand -hex 6)
FIM
    mv .env.novo .env
  fi
  unset DOMINIO # daqui em diante vale o que está no .env, também para quem instala de novo
  chmod +x bodega.sh
  ln -sf $PASTA/bodega.sh /usr/local/bin/bodega
  # Toda noite, às 8 de Londres (4 ou 5 de Santiago): backup, teste de restauração e conferência do saldo.
  # A cada 10 minutos: o sinal de que está tudo bem, para quem ligou «bodega aviso».
  cat > /etc/cron.d/bodega <<FIM
PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
0 8 * * * root bodega noite >> /var/log/bodega.log 2>&1
*/10 * * * * root bodega pulso >> /var/log/bodega.log 2>&1
FIM

  echo "== 4/4 Ligar (uns minutos na primeira vez)"
  bodega ligar
  echo
  bodega convite
  echo "Crie a sua conta por esse endereço. Comandos: bodega ajuda"
}
main "$@"
