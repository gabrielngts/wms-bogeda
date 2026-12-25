# Bodega 1.7

Controle de estoque para pequenos negócios do Chile. Servidor em Python (Django), banco PostgreSQL, uma tela web só para celular e PC. Em espanhol, português e inglês.

## O que já funciona

- Conta, login, PIN depois de tempo parado, três papéis (Administrador, Bodega, Solo consulta).
- Produtos com vários códigos de barra, inclusive o da caixa com sua quantidade.
- Entrada (compra e stock inicial), Salida (venda, consumo, merma, devolução a fornecedor).
- Ajuste com motivo, anulação, devolução de cliente, histórico de cada produto.
- Várias bodegas, fornecedores, clientes, usuários e opções da empresa.
- Leitor USB ou Bluetooth, porque ele funciona como teclado.
- Câmera do celular como leitor, uma leitura só ou várias seguidas.
- Uso sem sinal: entrada, salida e conteo ficam guardados no aparelho e sobem sozinhos, uma vez só, quando a internet volta. O que o servidor não aceita fica à vista, com o motivo.
- Conteo da bodega inteira, de uma categoria ou de um pasillo. Várias pessoas ao mesmo tempo, sem ver o número do sistema, e sem parar de vender.
- Pedidos: a salida pode ficar pendente. Quem prepara confere com o leitor e entrega tudo ou uma parte.
- Compras por llegar: recebimento total ou parcial, com as unidades quebradas indo para a bodega de dañados.
- Traslado entre bodegas, num documento só.
- Lote e vencimento por produto. A salida escolhe sozinha o que vence primeiro.
- Rodapé com versão, instalação e sessão. Quem dá suporte acha o cliente pelo código, sem pedir senha.
- Espanhol, português ou inglês. Escolhe-se antes de entrar, no menu da pessoa ou em *Más*. O aparelho lembra e a conta também. Números e moeda seguem sempre o formato do Chile.
- Claro ou escuro, como o aparelho ou à escolha da pessoa.
- Informes: 14 prontos, como Reponer, Vencimientos, Valor del stock, ABC, Ventas por período e Merma. Cada um com filtros, busca, ordem por coluna e totais. O endereço da tela já leva os filtros: copie e mande.
- Informes próprios: parte-se de um pronto, trocam-se colunas, ordem e filtros, e salva-se com nome. Também junta linhas iguais, como venda por categoria.
- Exportar para Excel, CSV, texto ou PDF: qualquer informe e as listas de productos e documentos. Até 20.000 linhas por arquivo.
- Importar de Excel ou CSV: produtos com stock inicial, ou as vendas do dia de outro sistema. Até 5.000 linhas por arquivo.

## O que ainda não existe

Consultor e etiquetas são da etapa 4. Integração com outros sistemas vem a seguir. Recuperar senha por e-mail também não existe: o administrador troca a senha dos outros em *Más > Usuarios*. Para a dele, use `bodega senha CORREO` no servidor, ou o comando `changepassword`, mais abaixo.

Pedidos, compras por llegar, lotes e várias bodegas se ligam em *Más > Opciones*. Desligados, não aparecem na tela.

**Precisa de sinal:** ajuste, anulação, criar produto, fechar o conteo e importar.

## Instalar no seu computador

Precisa de Python 3.11 ou mais novo e PostgreSQL 14 ou mais novo.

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
| `python manage.py test` | Roda os testes |
| `python manage.py auditoria` | Confere que o saldo é a soma dos movimentos. Agende para toda noite |
| `python manage.py demo` | Cria a empresa de exemplo |
| `python manage.py changepassword CORREO` | Troca a senha de um usuário |
| `python manage.py soporte CODIGO` | Mostra de quem é o código do rodapé: empresa, pessoa, hora e versão |
| `python manage.py clearsessions` | Limpa sessões vencidas |

## Atualizar de uma etapa anterior

Faça um backup do banco. Troque os arquivos e rode `pip install -r requirements.txt` e `python manage.py migrate`. Os dados continuam lá. Reinicie o servidor.

## Colocar na internet

Um comando num servidor Ubuntu vazio. Passo a passo em [HOSPEDAGEM.md](HOSPEDAGEM.md).

## Onde está cada coisa

É um programa só, dividido em áreas. Cada área usa apenas as que vêm antes dela na lista. `servidor/pruebas/test_estructura.py` confere isso.

```
instalar.sh      prepara um servidor vazio
bodega.sh        comandos do servidor: backup, atualizar, convite
compose.yml, Dockerfile, Caddyfile

servidor/
  models.py      as tabelas
  nucleo/        o que todas as áreas usam: permissões, respostas, validação
  stock/         entradas, saídas, traslados, ajustes e pedidos
                 libro.py é o único arquivo que muda saldo e custo
  conteo/        abrir, contar, comparar e fechar uma contagem
  catalogo/      produtos, fornecedores e clientes
  importar/      Excel e CSV
  informes/      relatórios: fuentes.py diz o que se pode mostrar, listos.py traz os prontos
  cuentas/       entrar, usuários, bodegas e empresa
  aparato/       o que o celular baixa para trabalhar sem sinal
  idiomas/       as mensagens do servidor em português e inglês
  pruebas/       testes
  rutas.py       junta os endereços das áreas
  config.py      ajustes

web/
  app.js         qual tela abre em cada endereço
  base/          elementos, formatos, avisos e a conversa com o servidor
  local/         o que fica no aparelho: catálogo, fila, contagens, rascunhos
  lector/        leitor de código, câmera e busca
  marco/         o que há em volta das telas: menu, rodapé, sessão, teclado
                 menu.js é a lista das telas: dela saem o menu, Más e a busca
  pantallas/     as telas: stock, conteo, productos, informes, mas
  idiomas/       os textos da tela em português e inglês
  estilo.css     cores e medidas ficam no alto, em variáveis
  tema.js        claro ou escuro, antes de pintar
  sw.js          abre o app sem sinal
  lib/           leitor de código de terceiros (zxing-wasm, licença junto)
```

Lista nova: `base/tabla.js` recebe as colunas e faz a tabela do PC e a ficha do celular.

Informe novo: uma definição em `servidor/informes/listos.py`, com fonte, colunas, filtros e ordem. Coluna ou filtro novo: uma linha em `fuentes.py`. A tela, a exportação e o *Personalizar* saem daí, sem tela nova. A empresa de quem pede entra em toda consulta pelo montador, `consulta.py`.

Texto novo: escreva em espanhol dentro de `t('Quedan {n}', { n })`. A própria frase é a chave. Ponha a tradução em `idiomas/pt.json` e `en.json`. Se faltar uma, aparece o espanhol e o teste avisa. O que a pessoa escreveu (nomes, notas) nunca passa por `t()`.

Versão nova: mude `VERSION` em `servidor/nucleo/version.py`. O hash e a data saem do git na hora de ligar.

Dentro de cada área do servidor: `api.py` tem os endereços, `consultas.py` só lê, e os outros arquivos têm as regras.
Nas telas maiores a regra fica separada da tela: `movimiento.js` e `preparacion.js` não criam elementos.

Atalhos no PC: `/` busca, `F2` entrada, `F4` salida, `F6` traslado, `F8` contar, `F9` deixa pendente, `F10` registra, `Esc` cancela.
