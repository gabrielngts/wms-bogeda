# Bodega · etapa 3

Controle de estoque para pequenos negócios do Chile. Servidor em Python (Django), banco PostgreSQL, uma tela web só para celular e PC. A tela está em espanhol.

## O que já funciona

- Conta, login, PIN depois de tempo parado, três papéis (Administrador, Bodega, Solo consulta).
- Produtos com vários códigos de barra, inclusive o da caixa com sua quantidade.
- Entrada (compra e stock inicial), Salida (venda, consumo, merma, devolução a fornecedor).
- Ajuste com motivo, anulação, devolução de cliente, histórico de cada produto.
- Várias bodegas, fornecedores, clientes, usuários e opções da empresa.
- Leitor USB ou Bluetooth, porque ele funciona como teclado.
- Câmera do celular como leitor, uma leitura só ou várias seguidas.
- Uso sem sinal: entrada, salida, traslado, pedido, recebimento e conteo ficam guardados no aparelho e sobem sozinhos, uma vez só, quando a internet volta. O que o servidor não aceita fica à vista, com o motivo.
- Pedido de cliente: reserva o stock, se prepara lendo cada produto e se entrega completo ou em partes. O que falta vira outro pedido ou se cancela.
- Compra por chegar e recebimento: conta o que chegou, separa o que veio quebrado para a bodega *Dañados* e deixa o resto por chegar.
- Traslado entre bodegas, inclusive para *Dañados* e de volta.
- Lote e vencimento, produto por produto. Sai primeiro o que vence primeiro, o vencido não se vende, e o app avisa antes.
- Conteo da bodega inteira, de uma categoria ou de um pasillo. Várias pessoas ao mesmo tempo, sem ver o número do sistema, e sem parar de vender.
- Importar de Excel ou CSV: produtos com stock inicial, ou as vendas do dia de outro sistema. Até 5.000 linhas por arquivo.

## O que ainda não existe

Listas, consultor e etiquetas são da etapa 4. Recuperar senha por e-mail também não existe: o administrador troca a senha dos outros em *Más > Usuarios*. Para a dele, use o comando `changepassword`, mais abaixo.

**Precisa de sinal:** ajuste, criar produto, mudar ou anular um pedido, fechar o conteo e importar.

**Pedidos e vencimento vêm desligados.** O administrador liga em *Más > Empresa y opciones* e depois marca, em cada produto, *Tiene vencimiento*. O stock que já existia fica sem data até ser contado ou ajustado. *Traslado* aparece quando há duas bodegas ou mais.

**O que se marca ao preparar um pedido ou receber uma compra fica só naquele aparelho** até fechar. Outra pessoa não vê o avanço.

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

**No celular, na mesma rede Wi-Fi:** rode `python manage.py runserver 0.0.0.0:8000` e abra `http://IP-DO-PC:8000`. Use só com `DESARROLLO=1`, na sua rede. Assim a câmera e o uso sem sinal **não funcionam**: o navegador do celular só libera os dois com HTTPS.

## Instalar no celular

Precisa do app na internet, com HTTPS (veja mais abaixo). Abra o endereço no celular e entre na conta com sinal pelo menos uma vez.

- Android, no Chrome: menu ⋮ > *Instalar aplicación*.
- iPhone, no Safari: compartilhar > *Agregar a inicio*.

Crie um PIN em *Más*. Sem PIN, quem pegar o aparelho sem sinal vê o que está guardado nele.

## Comandos

| Comando | Faz |
|---|---|
| `python manage.py test servidor.pruebas servidor.pruebas_uso servidor.pruebas_operacion` | Roda os testes |
| `python manage.py auditoria` | Confere que o saldo é a soma dos movimentos. Agende para toda noite |
| `python manage.py demo` | Cria a empresa de exemplo |
| `python manage.py changepassword CORREO` | Troca a senha de um usuário |
| `python manage.py clearsessions` | Limpa sessões vencidas |

## Atualizar de uma etapa anterior

No servidor instalado com `instalar.sh`, rode `bodega atualizar`. Ele faz o backup antes.

Em outra instalação, faça um backup do banco. Troque os arquivos e rode `pip install -r requirements.txt` e `python manage.py migrate`. Os dados continuam lá. Reinicie o servidor.

## Colocar na internet

Um comando num servidor Ubuntu vazio. Passo a passo em [HOSPEDAGEM.md](HOSPEDAGEM.md).

## Onde está cada coisa

```
instalar.sh      prepara um servidor vazio
bodega.sh        comandos do servidor: backup, atualizar, convite
compose.yml, Dockerfile, Caddyfile
servidor/
  models.py      as tabelas
  motor.py       o único lugar que muda saldo e custo
  pedidos.py     mudar e fechar pedidos e compras por chegar
  conteo.py      abrir, contar, comparar e fechar
  importar.py    leitura de Excel e CSV
  listas.py      consultas de leitura
  api.py         endereços, permissões e respostas
  validar.py     leitura do que chega de fora
  rut.py         valida RUT
  config.py      ajustes
  pruebas.py, pruebas_uso.py, pruebas_operacion.py   testes
web/
  app.js         navegação, PIN e atalhos
  piezas.js      peças comuns
  buscador.js    leitor de código e busca
  camara.js      câmera como leitor
  local.js       o que fica no aparelho e a fila sem sinal
  sw.js          abre o app sem sinal
  lib/           leitor de código de terceiros (zxing-wasm, licença junto)
  pantallas/     uma tela por arquivo
  estilo.css
```

Atalhos no PC: `/` busca, `F2` entrada, `F4` salida, `F6` traslado, `F8` contar, `F9` guarda como pedido ou deixa por chegar, `F10` registra, `Esc` cancela.
