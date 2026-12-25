# Arquitetura

O servidor é Django 5.2 com PostgreSQL. Ele entrega a API e os arquivos da web.
A web é JavaScript puro em módulos ES. Não há build: o arquivo do repositório é o arquivo que o navegador lê.

## Áreas do servidor

Cada área é uma pasta em `servidor/`. A ordem abaixo é a lista `ORDEN` de `servidor/pruebas/test_estructura.py`.

| Área | O que faz | Onde começar a ler |
|---|---|---|
| `nucleo` | Peças sem regra de negócio: endereço, erro, validação, idioma, planilha, freio, versão, registro de erros, entrega da web | `nucleo/http.py`, `nucleo/base.py` |
| `stock` | Documentos, saldo, custo, lote, anulação, devolução | `stock/motor.py`, `stock/libro.py` |
| `conteo` | Contagem de bodega e ajuste da diferença | `conteo/reglas.py` |
| `catalogo` | Produtos, códigos, contatos | `catalogo/productos.py` |
| `importar` | Planilha para dentro: produtos, contatos, compras, vendas. `comparar.py` só confere | `importar/tipos.py` |
| `informes` | Relatórios declarados em dados e montados em SQL | `informes/fuentes.py`, `informes/consulta.py` |
| `consultor` | Responde perguntas escritas: dados de `catalogo` e `informes`, passos de `ayuda/` | `consultor/respuestas.py`, `consultor/palabras.py` |
| `cuentas` | Sessão, usuários, bodegas, dados da empresa e parâmetros do suporte | `cuentas/sesion.py`, `cuentas/parametros.py` |
| `aparato` | O que o celular precisa ao abrir e ao sincronizar | `aparato/api.py` |
| `integrar` | Chaves e API externa | `integrar/llaves.py`, `integrar/v1.py` |

Os nomes de arquivo se repetem entre as áreas:

- `api.py` traz os endereços da área e a lista `rutas`. Não traz regra.
- `consultas.py` só lê.
- Os outros arquivos trazem as regras.

Fora das áreas ficam `servidor/models.py` (todas as tabelas), `servidor/rutas.py` (junta os endereços), `servidor/config.py` (lê o `.env`) e `servidor/management/commands/` (`auditoria`, `demo`, `llenar`, `soporte`).

### Por que uma área só usa as anteriores

Uma área só importa áreas que vêm antes dela em `ORDEN`. Assim não há ciclo, e uma mudança só afeta o que vem depois.
`stock` não sabe que existe contagem nem importação. As duas usam `stock` para gravar, então a regra de saldo existe uma vez.
O teste `test_cada_area_solo_usa_las_anteriores` recusa um import na direção errada.

## Pastas da web

A web segue a mesma regra. A ordem é `ORDEN_WEB`, no mesmo teste.

| Pasta | O que faz |
|---|---|
| `web/base/` | Criar elementos (`h`), avisos, formatos, formulários, idioma, código de barras em SVG, chamada ao servidor (`api`) |
| `web/local/` | O que fica no aparelho: IndexedDB, rascunhos, catálogo em memória, fila, contagem, PIN |
| `web/lector/` | Leitor de código, câmera e campo de quantidade |
| `web/marco/` | O que envolve as telas: entrada, menu, navegação, teclas, sincronização periódica, versão, o que a conta lembra (`recuerdo.js`) |
| `web/pantallas/` | As telas, uma pasta por seção: `stock`, `conteo`, `productos`, `informes`, `mas`. `inicio.js` e `consultor.js` ficam soltos |

- `web/app.js` liga cada endereço `#/…` à sua tela e diz quem pode abri-la.
- `web/sw.js` guarda os arquivos do app no aparelho. Ele nunca guarda respostas de `/api/`.
- `web/lib/` traz a única biblioteca externa, que lê código de barras pela câmera.
- Uma seção de telas não importa outra seção. O que é comum fica em `web/pantallas/comun.js`.

## O caminho de uma venda

Exemplo: uma pessoa lê dois códigos em `#/salida` e aperta Registrar.

1. `web/pantallas/stock/mover.js` abre a tela e cria um `Movimiento` (`movimiento.js`). O rascunho recebe um uid e fica no aparelho (`web/local/borrador.js`).
2. `web/lector/buscador.js` procura o código na memória com `porCodigo` (`web/local/catalogo.js`). Não há pedido ao servidor.
3. Ao registrar, `registrar.js` confere a lista com `problema()` e monta o pedido com `datos()`.
4. `mandar` (`web/local/ciclo.js`) chama `api` (`web/base/servidor.js`), que faz `POST /api/documentos`. Vão junto os cabeçalhos `X-CSRFToken`, `X-Idioma` e `X-Usuario`.
5. O Django abre a sessão e confere o CSRF. `ruta` (`nucleo/http.py`) confere a sessão, o bloqueio e o papel, e lê o corpo.
6. `crear_documento` (`stock/api.py`) chama `registrar` (`stock/motor.py`).
7. `registrar` abre a transação e trava a linha da empresa com `turno`. Se o uid já existe, devolve o documento que já gravou.
8. `leer_documento` (`stock/lectura.py`) valida os dados. `salida` (`stock/libro.py`) escolhe os lotes.
9. `Libro.cerrar` grava saldo e movimentos. `tocar` sobe a versão da empresa e marca os produtos que mudaram.
10. `documento` (`stock/fichas.py`) monta a resposta: 201, ou 200 se o documento já existia.
11. A tela esvazia o rascunho e chama `ciclo`. `GET /api/sync` traz só os produtos que mudaram desde a última versão.

Um erro de regra é uma exceção `Aviso`. `ruta` a transforma em JSON, e a transação desfaz tudo. O formato está em [api.md](api.md).

## O caminho sem sinal

1. `api` lança uma `Falla` com estado 0. `mandar` entende que falta sinal e chama `encolar` (`web/local/cola.js`).
2. O pedido entra na fila com o mesmo uid, com `sin_senal: true` e com a hora do aparelho em `fecha`. A hora já vai corrigida pelo relógio do servidor.
3. `contarCola` desconta a fila do estoque que a tela mostra.
4. `web/marco/latido.js` tenta de novo a cada 12 segundos enquanto há fila. O evento `online` do navegador também dispara.
5. `subirCola` envia na ordem em que as coisas aconteceram.
6. O servidor aceita o que já aconteceu, mesmo que o saldo fique negativo. Ele marca o documento com `revisar`.

| Resposta do servidor | O que a fila faz |
|---|---|
| Aceito | Tira da fila |
| Sem sinal, 401, 423, 429, `csrf` ou `choque` | Guarda e tenta depois |
| 5xx | Tenta três vezes |
| Outra recusa | Marca `rechazado`. A pessoa decide em `#/pendientes` |

O uid impede a cópia dupla: se a resposta se perdeu no caminho, o segundo envio devolve o documento do primeiro.

| Funciona sem sinal | Precisa de sinal |
|---|---|
| Entrada, saída, traslado, pedido, compra, entregar um pendente, contar | Ajuste, anulação, devolução, criar produto, fechar contagem, importar, informes |

A contagem tem seu próprio caminho: `web/local/conteos.js` guarda o que foi contado e `subirConteo` envia.

`sincronizar` (`aparato/api.py`) manda tudo quando a versão do aparelho é 0 ou é maior que a do servidor. O segundo caso acontece quando se restaura um backup.

## O caminho de uma pergunta ao consultor

Não há inteligência artificial nem serviço de fora. O número vem sempre do banco e o passo a passo vem sempre de `ayuda/`.

1. `web/pantallas/consultor.js` pede `GET /api/consultor?q=…`, com a pergunta e o produto de antes.
2. `periodo_de` (`consultor/palabras.py`) tira o tempo: «ayer», «este mes», «en marzo».
3. `entender` reduz cada palavra à raiz, tira as que não dizem nada e corrige erros de digitação. Entende os três idiomas de uma vez.
4. `temas.parecidos` compara com cada linha `preguntas` da ajuda, e `intencion` procura o que se quer saber de um produto.
5. `_Productos.buscar` procura o que sobrou nos nomes, SKU e códigos da empresa.
6. `responder` decide: um produto, um informe com o seu link, os passos de um tema, uma lista para escolher, ou «não entendi».

| Garantia | Como |
|---|---|
| Não inventa | Um nome que não existe responde «não encontrei». Um parecido só entra numa lista para a pessoa escolher |
| Respeita papéis e opções | Usa `ficha`, `se_ve` e o `quien` do tema. O papel e a empresa são os da sessão |
| Não muda nada | Só há `GET`, e nenhuma função da área escreve |

## Segurança

| Tema | Como funciona | Onde |
|---|---|---|
| Sessão | Cookie do Django, 60 dias. Um usuário desativado perde o acesso no pedido seguinte | `servidor/config.py`, `comprobar` em `nucleo/http.py` |
| Bloqueio por inatividade | Depois de `minutos_bloqueo` a API responde 423 até o PIN ou a senha. Cinco falhas encerram a sessão | `cuentas/sesion.py` |
| Duas contas no mesmo navegador | `X-Usuario` diferente da sessão responde 401 `otro` | `comprobar` |
| Papéis | `ADMIN`, `BODEGA`, `CONSULTA`. Cada endereço declara quem entra com `admin`, `mueve`, `todos` ou `solo` | `nucleo/http.py` |
| Custo | Só o `ADMIN` recebe custo, margem e valor | `sin_costo` em `nucleo/base.py`, `Columna.costo` em `informes/fuentes.py` |
| Isolamento por empresa | `mio` e `bodega_de` respondem 404 para o que é de outra empresa. `_donde` põe a empresa em todo informe | `nucleo/base.py`, `informes/consulta.py` |
| CSRF | O do Django, em toda escrita com sessão. A falha responde 403 `csrf` em JSON | `sin_csrf` em `nucleo/http.py` |
| CSP | Só arquivos do próprio domínio. A câmera só abre no próprio site | `nucleo/web.py` |
| Registro de erros | Em produção, um erro 500 sai no log do contêiner, com o rastro, a empresa, o usuário e o código da sessão. As chaves de integração se apagam do texto | `LOGGING` em `servidor/config.py`, `nucleo/fallas.py` |
| Freio de tentativas | Em 15 minutos: 5 falhas por correio e lugar, 50 por lugar, 100 por correio | `_topes` em `cuentas/sesion.py`, `nucleo/freno.py` |
| Chaves de API | Aparecem uma vez. O banco guarda só o SHA-256. Só valem em `/api/v1/` | `integrar/llaves.py` |
| Parâmetros | O administrador do cliente não muda opções. A tela pede uma chave que vale um dia e uma empresa: HMAC da `CLAVE_SECRETA`. Cinco erros travam 15 minutos | `cuentas/parametros.py`, `clave_de_soporte` em `nucleo/version.py` |
| Alta de empresa | Aberta, com código ou fechada, conforme o `.env` | `crear_cuenta` em `cuentas/sesion.py` |

Regras que o código novo deve seguir:

- Um endereço sem `admin`, `mueve`, `todos` ou `solo` não liga: `ruta` lança `TypeError` ao iniciar.
- Só um endereço com chave dispensa o CSRF, porque a chave não viaja sozinha como o cookie.
- Um id que vem do pedido passa por `mio` ou `bodega_de`. Nunca use `objects.get(pk=…)` direto.
- O freio guarda resumos, não correios nem endereços de rede. Os endereços IPv6 contam por bloco /64.
- Uma chave age em nome de quem a criou. Ela para quando essa pessoa deixa de ser administradora ativa.
- A web cria nós com `h`, que escreve texto. Não monte HTML com dados.
