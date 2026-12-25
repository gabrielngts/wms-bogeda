# API

Há duas. A interna (`/api/…`) serve a web e usa a sessão do navegador. A externa (`/api/v1/…`) serve outros sistemas e usa uma chave.

## Formato comum

- Pedido e resposta em JSON UTF-8. Só a importação de planilha usa `multipart/form-data`. Datas em ISO, preços em pesos inteiros.
- A web manda `X-CSRFToken` em toda escrita, `X-Idioma` (`es`, `pt`, `en`) e `X-Usuario` (o id de quem abriu a aba).
- Uma lista responde `{"filas": […], "hay_mas": true}` em páginas de 50 (`?pagina=0`). O `total` vem só na primeira página.

### Erros

Um erro esperado é uma exceção `Aviso(texto, estado, codigo, **datos)` de `nucleo/validar.py`. Ela vira:

```json
{"error": "Texto para a pessoa, já no idioma dela", "codigo": "sin_stock"}
```

`error` é para mostrar. `codigo` é para o programa decidir, e pode vir vazio. Os `datos` entram no mesmo nível, como `documento` em `ya_guardado`.

| Estado | `codigo` | Significado |
|---|---|---|
| 400 | vazio, `motivo`, `cliente`, `misma_bodega` | Dado que falta ou que não serve |
| 401 | `entrar`, `otro` | Sem sessão, ou outra pessoa entrou neste navegador |
| 403 | vazio, `csrf`, `soporte` | Sem permissão, página velha, ou falta a chave do suporte |
| 404 | vazio, `codigo_nuevo` | Não existe, ou é de outra empresa |
| 409 | `sin_stock`, `cambio`, `vencido`, `repetida`, `faltan`, `contado`, `recontar`, `no_contados` | A pessoa precisa decidir ou corrigir |
| 409 | `ya_guardado`, `anulado`, `conteo_abierto`, `conteo_cerrado`, `repetido`, `codigo_ajeno`, `choque` | Já existe ou já mudou. `choque`: o banco recusou dois pedidos iguais ao mesmo tempo |
| 405, 413, 422 | vazio | Método errado, corpo grande demais, consulta ou arquivo grande demais |
| 423 | `pin` | Sessão bloqueada por inatividade |
| 429 | vazio | Tentativas demais de entrar |

## Endereços internos

Todos começam com `/api/`. «Todos» é qualquer papel com sessão. «Movem» é `ADMIN` e `BODEGA`.

### Sessão e configuração (`cuentas`)

| Método | Endereço | Papel | Para que serve |
|---|---|---|---|
| GET | `yo` | Aberto | Quem entrou, a empresa e as opções |
| PATCH | `yo` | Todos | Mudar o próprio idioma, PIN ou senha, ou guardar `recuerdo`: cores, bodega, filtros e o último que abriu |
| POST | `entrar`, `salir`, `cuenta` | Aberto | Entrar, sair, criar empresa |
| POST | `desbloquear` | Todos | PIN ou senha depois da inatividade |
| GET, POST | `usuarios`, `bodegas` | `ADMIN` | Listar e criar |
| PATCH | `usuarios/<id>`, `bodegas/<id>` | `ADMIN` | Mudar ou desativar. Num usuário, também o papel e a senha |
| GET, PATCH | `empresa` | `ADMIN` | Ver dados e opções. Só os dados mudam por aqui |
| POST | `soporte` | `ADMIN` | Abrir os parâmetros nesta sessão, por 30 minutos, com a chave do dia |
| GET, PATCH | `parametros` | `ADMIN`, com a chave | O texto dos parâmetros. Com `probar`, só diz o que mudaria |

### Produtos e contatos (`catalogo`)

| Método | Endereço | Papel | Para que serve |
|---|---|---|---|
| GET | `productos` | Todos | Buscar. `q`, `filtro` (`bajo`, `sin`, `vence`, `inactivos`), `bodega`, `pagina` |
| POST | `productos` | Movem | Criar |
| GET | `productos/<id>` | Todos | Ficha completa |
| PATCH | `productos/<id>` | Movem | Mudar. O preço, só o `ADMIN` |
| GET | `productos/<id>/historial` | Todos | Movimentos do produto |
| GET | `codigo/<codigo>` | Todos | Achar por código de barras ou SKU |
| GET | `categorias` | Todos | Nomes já usados |
| GET, POST | `contactos` | Movem | Listar (`tipo=proveedor` ou `cliente`) e criar |
| PATCH | `contactos/<id>` | Movem | Mudar ou desativar |

### Documentos (`stock`)

| Método | Endereço | Papel | Para que serve |
|---|---|---|---|
| GET | `documentos` | Movem | Listar. `filtro` (`pendientes`, `revisar`), `tipo`, `q`, `pagina` |
| POST | `documentos` | Movem | Registrar entrada, saída, traslado, ajuste, pedido ou compra |
| GET | `documentos/<id>` | Movem | Um documento com as linhas |
| PATCH | `documentos/<id>` | `ADMIN` | Só `{"revisar": false}` |
| POST | `documentos/<id>/entregar` | Movem | Fechar um pendente |
| POST | `documentos/<id>/anular` | Movem | Desfazer. `confirmar` se foi contado depois |
| POST | `documentos/<id>/devolver` | Movem | Devolução de cliente |

### Contagem, importação, informes, aparelho e chaves

| Método | Endereço | Papel | Para que serve |
|---|---|---|---|
| GET, POST | `conteos` | Movem | Contagens abertas, e abrir uma |
| GET | `conteos/<id>` | Movem | O que já se contou, sem o saldo do sistema |
| POST | `conteos/<id>/contar` | Movem | Gravar linhas. Cada linha responde sozinha |
| GET | `conteos/<id>/revision` | Movem | Diferenças. Quem não pode ajustar só vê o que falta recontar |
| POST | `conteos/<id>/cerrar` | Quem pode ajustar | Fechar e ajustar o saldo |
| POST | `conteos/<id>/descartar` | Quem abriu, ou `ADMIN` | Descartar |
| GET | `pasillos` | Todos | Corredores de uma bodega |
| POST | `importar` | `ADMIN` | Ler uma planilha. Só grava com `importar: true`. O tipo `comparar` nunca grava |
| GET | `planilla/<tipo>.xlsx` | Sem sessão | Planilha de exemplo. Não tem dados de ninguém |
| GET | `informes` | Todos | Os informes que a pessoa pode ver |
| GET | `informes/<clave>` | Todos | O resultado, até 1.000 linhas |
| GET | `informes/<clave>.<formato>` | Todos | Arquivo `xlsx`, `csv` ou `txt`, até 20.000 linhas |
| POST | `informes` | Movem | Guardar um próprio |
| PATCH, DELETE | `informes/<clave>` | Movem | Mudar ou apagar um próprio |
| GET | `consultor` | Todos | Responder a pergunta `q`. `antes` e `producto` dizem de que se falava. Sem `q`, com o que começar |
| GET | `inicio` | Todos | Tela inicial |
| GET | `sync` | Todos | O que mudou desde `desde`. Não conta como atividade |
| GET, POST | `llaves` | `ADMIN` | Listar e criar chaves |
| DELETE | `llaves/<id>` | `ADMIN` | Revogar |

## API externa `/api/v1/`

A chave se cria no app, em `#/mas/integraciones`. Ela aparece uma vez e vai no cabeçalho `Authorization: Bearer CHAVE`.

| Permissão | Pode |
|---|---|
| `LEER` | Ler o guia e todas as fontes |
| `ENVIAR` | O mesmo, e enviar dados |
| `ENLACE` | Só baixar um informe fixo. A chave vai no próprio endereço |

`GET /api/v1/` é o guia: fontes, colunas, filtros, tipos de envio, campos e bodegas. Sai do código, então está sempre certo. Consulte o guia, não uma cópia.

### Ler: `GET /api/v1/<fuente>`

Fontes: `stock`, `lotes`, `movimientos`, `ventas`, `documentos`, `productos`, `contactos`.
O que nomeia algo leva também o id. Os códigos vêm crus, sem tradução: `VENTA`, `SALIDA 15`.

| Parâmetro | O que faz |
|---|---|
| `columnas` | Nomes separados por vírgula. Sem ele vêm todas |
| `orden` | Uma coluna. Com `-` na frente, do maior ao menor |
| `junta` | Com `1`, soma as linhas iguais |
| `q` | Texto a buscar |
| `pagina` | Desde 0. Cada página traz 500 linhas. Peça a seguinte enquanto `hay_mas` for verdadeiro |
| Filtros da fonte | `periodo`, `bodega`, `motivo` e outros. Um nome que não existe responde 400 |

Só se ordena por uma coluna que vem na resposta. Outra responde 400.

```bash
curl -H "Authorization: Bearer $CHAVE" \
  "https://SEU_DOMINIO/api/v1/stock?columnas=producto,sku,disponible&orden=producto&pagina=0"
```

```json
{"filas": [{"producto": "Aceite 1 L", "producto_id": 12, "sku": "ACE01", "disponible": 48}], "pagina": 0, "hora": "2026-12-25T13:00:00-03:00", "hay_mas": false, "total": 1}
```

### Enviar: `POST /api/v1/<tipo>`

Tipos: `productos`, `contactos`, `compras`, `ventas`. Os campos de cada um estão no guia e em `CAMPOS`, em `servidor/importar/`.

| Campo | O que faz |
|---|---|
| `uid` | Obrigatório. Um UUID novo por envio. Repita o mesmo se a resposta se perdeu |
| `filas` | Obrigatório. Até 5.000. Um campo que não existe responde 400 |
| `bodega` | Id da bodega. Sem ele, a primeira |
| `fecha` | Só em `ventas` e `compras`, até 29 dias atrás |
| `papel` | Só em `contactos`: `proveedor` ou `cliente`, para as linhas que não o dizem |
| `probar` | Com `true`, confere e não grava |
| `parcial` | Com `true`, grava as linhas boas e devolve os problemas das outras. Em `compras`, uma fatura com um problema fica inteira de fora |
| `confirmar` | Em `compras`, grava uma fatura mesmo que o número já exista |

- `cantidad`, `costo`, `precio`, `stock`, `minimo` e `maximo` vão como número JSON. Um texto responde 400, porque «1.500» tem dois significados.
- Um parâmetro que não está nesta tabela responde 400. Assim `"provar": true` não grava por engano.

```bash
curl -X POST -H "Authorization: Bearer $CHAVE" -H "Content-Type: application/json" \
  -d '{"uid": "5b0f3a52-0d0e-4b52-9a50-0c6f3a1f7e11", "filas": [{"codigo": "ACE01", "cantidad": 2, "precio": 1990}]}' \
  "https://SEU_DOMINIO/api/v1/ventas"
```

| Resposta | Significado |
|---|---|
| 201 | Gravado |
| 200 | Nada novo se gravou: `probar`, um envio já feito (`"repetido": true`) ou linhas que já estavam (`"hecho": false`) |
| 400 | Pedido mal armado. `error` diz qual linha, campo ou parâmetro |
| 409 `uid` | O mesmo uid com outros dados |
| 409 `repetida` | Uma fatura já estava registrada e nada se gravou. `documentos_previos` diz onde. Com `parcial`, entram as outras |
| 422 `problemas` | Há linhas com erro e nada se gravou. A lista vem em `problemas` |

O servidor lembra cada uid por 90 dias. Uma venda enviada entra mesmo sem estoque, porque já aconteceu. O documento fica com a nota «Enviado por» e o nome da chave.

### Enlace vivo: `GET /api/v1/enlace/<llave>.<formato>`

Baixa sempre o mesmo informe com os dados de agora, para Excel, Power BI ou Google Sheets. Não leva cabeçalho. Quem tem o endereço vê o informe: por isso só uma chave `ENLACE` funciona aqui, e ela não abre mais nada.

```bash
curl -o informe.csv "https://SEU_DOMINIO/api/v1/enlace/$CHAVE_DE_ENLACE.csv"
```

### Limites

| Limite | Valor | Resposta |
|---|---|---|
| Pedidos por chave | 120 por minuto. Um enlace vivo, 20 | 429 `rapido` |
| Chaves erradas de um mesmo lugar | 50 em 15 minutos. A chave certa continua a entrar | 429 |
| Chave que falta, que já não vale, ou sem a permissão | | 401 `llave`, 403 `permiso` |
| Corpo do envio | 2,5 MB | 413 |
| Tempo de uma consulta | 10 segundos | 422 |
| Chaves ativas por empresa | 30 | 409 ao criar outra |
