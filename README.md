# Bodega · etapa 1

Controle de estoque para pequenos negócios do Chile. Servidor em Python (Django), banco PostgreSQL, uma tela web só para celular e PC. A tela está em espanhol.

## O que já funciona

- Conta, login, PIN depois de tempo parado, três papéis (Administrador, Bodega, Solo consulta).
- Produtos com vários códigos de barra, inclusive o da caixa com sua quantidade.
- Entrada (compra e stock inicial), Salida (venda, consumo, merma, devolução a fornecedor).
- Ajuste com motivo, anulação, devolução de cliente, histórico de cada produto.
- Várias bodegas, fornecedores, clientes, usuários e opções da empresa.
- Leitor USB ou Bluetooth, porque ele funciona como teclado.

## O que ainda não existe

Câmera como leitor, uso sem internet, importar Excel e contagem são da etapa 2. Pedido, traslado, lote na tela e recebimento com avaria são da etapa 3. Listas, consultor e etiquetas são da etapa 4. Recuperar senha por e-mail também não existe: o administrador troca a senha dos outros em *Más > Usuarios*. Para a dele, use o comando `changepassword`, mais abaixo.

## Instalar no seu computador

Precisa de Python 3.10 ou mais novo e PostgreSQL 14 ou mais novo.

**1. Criar o banco.** No `psql`, como usuário `postgres`, trocando a senha:

```sql
create role bodega login createdb password 'SUA_SENHA';
create database bodega owner bodega encoding 'UTF8' template template0;
```

O `createdb` só serve para rodar os testes, que criam um banco temporário. Em produção, tire.

**2. Instalar.** Dentro desta pasta, no Windows:

```
py -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
copy .env.ejemplo .env
```

No Linux ou Mac:

```
python3 -m venv .venv
. .venv/bin/activate
pip install -r requirements.txt
cp .env.ejemplo .env
```

**3. Preencher o `.env`.** Coloque a senha do banco em `DATABASE_URL`. Se a senha tiver `@`, `/`, `#` ou `%`, escreva esses sinais no formato de endereço (`@` vira `%40`). Para gerar a `CLAVE_SECRETA`:

```
python -c "import secrets; print(secrets.token_urlsafe(50))"
```

**4. Criar as tabelas e abrir.**

```
python manage.py migrate
python manage.py demo
python manage.py runserver
```

Abra http://localhost:8000. O `demo` é opcional: cria uma ferretería com 30 dias de movimento e mostra o correo e a clave na tela.

**No celular, na mesma rede Wi-Fi:** rode `python manage.py runserver 0.0.0.0:8000` e abra `http://IP-DO-PC:8000`. Use só com `DESARROLLO=1`, na sua rede.

## Comandos

| Comando | Faz |
|---|---|
| `python manage.py test servidor.pruebas` | Roda os testes |
| `python manage.py auditoria` | Confere que o saldo é a soma dos movimentos. Agende para toda noite |
| `python manage.py demo` | Cria a empresa de exemplo |
| `python manage.py changepassword CORREO` | Troca a senha de um usuário |
| `python manage.py clearsessions` | Limpa sessões vencidas |

## Colocar na internet

1. Servidor Linux com PostgreSQL e um domínio.
2. No `.env`: `DESARROLLO=0`, `DOMINIO=app.seudominio.cl` e uma `CLAVE_SECRETA` nova.
3. `gunicorn servidor.wsgi -w 3 -b 127.0.0.1:8000`
4. Na frente, nginx ou Caddy com HTTPS. Ele precisa enviar `Host` e `X-Forwarded-Proto`, e apagar o `X-Forwarded-Proto` que vier de fora. Sem HTTPS o login não funciona, de propósito.
5. Backup do banco todo dia, fora do servidor. Teste a restauração.

**Antes de abrir ao público:** qualquer pessoa pode criar conta e não há limite de contas por endereço. Coloque esse limite no nginx ou no Caddy.

## Onde está cada coisa

```
servidor/
  models.py      as 12 tabelas
  motor.py       o único lugar que muda saldo e custo
  listas.py      consultas de leitura
  api.py         endereços, permissões e respostas
  validar.py     leitura do que chega de fora
  rut.py         valida RUT
  config.py      ajustes
  pruebas.py     testes
web/
  app.js         navegação, PIN e atalhos
  piezas.js      peças comuns
  buscador.js    leitor de código e busca
  pantallas/     uma tela por arquivo
  estilo.css
```

Atalhos no PC: `/` busca, `F2` entrada, `F4` salida, `F10` registra, `Esc` cancela.
