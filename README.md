# Bodega 2.0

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
- Espanhol, português ou inglês. Escolhe-se dentro do app, no menu da pessoa ou em *Más*. Números e moeda seguem sempre o formato do Chile.
- Claro ou escuro, como o aparelho ou à escolha da pessoa.
- Seguir de onde parou: idioma, cores, bodega, filtros e o último que abriu ficam na conta e aparecem em outro aparelho.
- Informes: 15 prontos, como Reponer, Vencimientos, Valor del stock, ABC, Ventas por período e Merma. Cada um com filtros, busca, ordem por coluna e totais. O endereço da tela já leva os filtros: copie e mande.
- Informes próprios: parte-se de um pronto, trocam-se colunas, ordem e filtros, e salva-se com nome. Também junta linhas iguais, como venda por categoria.
- Exportar para Excel, CSV, texto ou PDF: qualquer informe e as listas de productos e documentos. Até 20.000 linhas por arquivo.
- Consultor: pergunta-se como se fala, «¿cuánto queda de aceite?» ou «¿cuánto vendí ayer?», nos três idiomas. Responde com os dados de agora ou com o passo a passo. Não inventa: se não sabe, diz.
- Repor: do informe *Reponer* sai uma compra por fornecedor, que também vai por WhatsApp.
- Etiquetas com código de barras, em rolo ou em folha carta, inclusive de tudo o que uma entrada trouxe.
- Importar de Excel, CSV, texto ou de uma tabela colada: produtos com stock inicial, fornecedores e clientes, compras e vendas do dia. Até 5.000 linhas por vez. O app reconhece os títulos em espanhol, português e inglês, e lembra as colunas que a pessoa escolheu.
- Comparar uma planilha com o stock, sem mudar nada: o que confere, o que não, e o que só está de um lado.
- Integrar com outro sistema: enlace vivo de um informe para Excel, Google Sheets ou Power BI, e uma API com chaves. Veja [Integrar](#integrar-com-outro-sistema).

## O que ainda não existe

Boleta ou factura eletrônica do SII, `.xls` antigo e envio agendado por e-mail não existem. Recuperar senha por e-mail também não existe: o administrador troca a senha dos outros em *Más > Usuarios*. Para a dele, use `bodega senha CORREO` no servidor, ou o comando `changepassword`, mais abaixo.

Várias bodegas se criam em *Más > Bodegas*. Pedidos, compras por llegar e lotes quem liga é o suporte (veja [Parâmetros](#parâmetros-só-o-suporte-muda)). Desligados, não aparecem na tela.

**Precisa de sinal:** ajuste, anulação, devolução de cliente, criar produto, fechar o conteo e importar.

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

## Parâmetros: só o suporte muda

O cliente vê as opções em *Más > Empresa y opciones*, mas não muda. Elas são um texto, como um `.ini`, que se copia de um cliente e se cola em outro:

```
[ventas]
iva = 19
vende_sin_stock = no

[funciones]
usa_pedidos = si
```

1. Peça ao cliente o código de *Instalación*, que está no rodapé do app.
2. Rode `python manage.py soporte CODIGO`, ou `bodega soporte CODIGO` no servidor. Ele mostra a chave do dia.
3. No app, como administrador, clique na versão do rodapé e escreva a chave. No celular, toque na versão no fim de *Más*.
4. Cole ou edite o texto. O app mostra o que muda antes de guardar.

A chave vale só hoje e só nesse cliente. A tela fecha sozinha em 30 minutos. Um erro diz em que linha está e não guarda nada.

## Comandos

| Comando | Faz |
|---|---|
| `python manage.py test` | Roda os testes |
| `python manage.py auditoria` | Confere que o saldo é a soma dos movimentos. Agende para toda noite |
| `python manage.py demo` | Cria a empresa de exemplo |
| `python manage.py llenar CORREO` | Enche a empresa desse administrador para testar: bodegas, pessoas, produtos e documentos de todo tipo. Só com `DESARROLLO=1` |
| `python manage.py changepassword CORREO` | Troca a senha de um usuário |
| `python manage.py soporte CODIGO` | Mostra de quem é o código do rodapé: empresa, pessoa, hora e versão. Com o da instalação, mostra também a chave dos parâmetros |
| `python manage.py clearsessions` | Limpa sessões vencidas |

## Atualizar de uma etapa anterior

Faça um backup do banco. Troque os arquivos e rode `pip install -r requirements.txt` e `python manage.py migrate`. Os dados continuam lá. Reinicie o servidor.

## Integrar com outro sistema

Só o administrador vê *Más > Integraciones*. Três formas, da mais simples à mais completa:

1. **Arquivo.** *Importar* e *Exportar*, à mão.
2. **Enlace vivo.** Em qualquer informe: *Exportar > Enlace vivo*. O endereço traz sempre os dados de agora, com os filtros que estavam na tela. A tela entrega também a fórmula do Google Sheets.
3. **API.** Em *Integraciones*, crie uma chave. Ela aparece uma vez só, com um exemplo pronto.

```
curl -H "Authorization: Bearer SUA_CHAVE" https://SEU_DOMINIO/api/v1/
```

Esse endereço é o guia: lista o que se pode ler e enviar, com campos, filtros e exemplos. Sai do próprio código, então está sempre certo.

| Para | Pedido |
|---|---|
| Ler | `GET /api/v1/stock?columnas=producto,sku,disponible&pagina=0`, 500 linhas por página |
| Enviar | `POST /api/v1/ventas` com `{"uid": "…", "filas": [{"codigo": "ACE01", "cantidad": 2}]}` |
| Só conferir | O mesmo envio com `"probar": true` |

- `uid` é um UUID novo por envio. Se a rede cair, repita o mesmo pedido: não grava duas vezes.
- Se uma linha tem problema, nada entra, e a resposta diz qual linha e por quê. Com `"parcial": true` entram as boas.
- Uma fatura que já estava registrada responde 409 e nada entra. O mesmo vale para um parâmetro que não existe, com 400.
- Quantidades, custos e preços vão como número, sem aspas.
- Cada chave age em nome de quem a criou. Se essa pessoa deixa de ser administrador, a chave para.
- Limite de 120 pedidos por minuto por chave. Num enlace vivo, 20.

CUIDADO: quem tem o enlace vivo vê o informe, sem senha. Se ele vazar, revogue em *Integraciones*.

## Colocar na internet

Um comando num servidor Ubuntu vazio. Passo a passo em [HOSPEDAGEM.md](HOSPEDAGEM.md).

## Documentação

| Para | Onde |
|---|---|
| Programar | [arquitetura](docs/dev/arquitetura.md), [banco](docs/dev/banco.md), [regras](docs/dev/regras.md), [API](docs/dev/api.md), [como fazer](docs/dev/como-fazer.md), [testes](docs/dev/testes.md), [provas no navegador](pruebas/navegador/README.md) |
| Usar | [ayuda/](ayuda/README.md), em espanhol, português e inglês. O consultor do app responde com estes arquivos |
| Instalar | [HOSPEDAGEM.md](HOSPEDAGEM.md) |

Um teste confere os dois lados. Se um botão, uma tela, uma tabela ou uma área muda, ele diz qual texto ficou velho.

## Onde está cada coisa

É um programa só, dividido em áreas. Cada área usa apenas as que vêm antes dela, e um teste confere isso.

```
servidor/   nucleo, stock, conteo, catalogo, importar, informes, consultor, cuentas, aparato, integrar
web/        base, local, lector, marco, pantallas
ayuda/      a ajuda de quem usa
docs/dev/   a documentação de quem programa
pruebas/    os roteiros que abrem o app num navegador, e o que instala num servidor vazio
bodega.sh, instalar.sh, compose.yml, Dockerfile, Caddyfile   o servidor de produção
```

Atalhos no PC: `/` busca, `Alt+1` entrada, `Alt+2` salida, `Alt+3` traslado, `Alt+4` contar, `Alt+Enter` deixa pendente, `Ctrl+Enter` registra, `Esc` cancela. `F2`, `F4`, `F6`, `F8`, `F9` e `F10` fazem o mesmo. O app mostra a lista no menu da pessoa.
