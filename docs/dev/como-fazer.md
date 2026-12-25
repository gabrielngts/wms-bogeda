# Como fazer

Cada receita lista os arquivos a tocar, na ordem. No fim de todas, rode os testes ([testes.md](testes.md)).

NOTA: em desenvolvimento (`DESARROLLO=1`) o servidor relê a web a cada pedido. Em produção ele a lê uma vez, ao ligar.

## Tela nova

1. Crie o arquivo em `web/pantallas/<seção>/`. Exporte uma função que recebe `{ arg, q }` e devolve um nó criado com `h`.
2. Em `web/app.js`, importe a função e acrescente uma linha: expressão do endereço, tela, seção e quem pode abrir.
3. Em `web/marco/menu.js`, acrescente uma linha em `grupos`, se a tela vai ao menu.
4. Se a seção é nova, desenhe o ícone em `TRAZOS`, em `web/base/elementos.js`. O nome do ícone é o da seção.
5. Traduza os textos (receita «Texto novo»).
6. Escreva o tema de ajuda (receita «Tema novo na ajuda»). `test_cada_pantalla_tiene_su_tema` cobra um tema por linha do menu.

Não toque em `web/sw.js` nem em `web/index.html`: `servidor/nucleo/web.py` preenche a lista de arquivos nos dois.
Não importe outra seção de telas. O que serve a duas fica em `web/pantallas/comun.js`.

## Endereço novo

1. Em `servidor/<área>/api.py`, escreva a função `(request, datos, …)`. Marque quem entra com `@admin`, `@mueve`, `@todos` ou `@solo(…)`.
2. Acrescente o `path` à lista `rutas` do mesmo arquivo, com `ruta(GET=…, POST=…)`.
3. Ponha a regra em outro arquivo da área. `api.py` só lê o pedido e monta a resposta.
4. Leia cada dado com uma função de `servidor/nucleo/validar.py`. Leia cada id com `mio` ou `bodega_de`.
5. Se escreve: abra `transaction.atomic()` e chame `turno`. Se muda produto ou saldo, chame `tocar`, ou os aparelhos não ficam sabendo.
6. Se responde custo, passe por `sin_costo`.
7. Em `servidor/pruebas/test_api.py`, acrescente o endereço a `test_t24_otra_empresa_no_existe` e a `test_basura_nunca_da_500`.
8. Se o endereço é aberto ou serve ao papel `CONSULTA`, acrescente a função a `ABIERTAS` ou `SOLO_LECTURA`, em `servidor/pruebas/test_estructura.py`.
9. Acrescente a linha em [api.md](api.md).

Uma área nova também precisa entrar em `AREAS` (`servidor/rutas.py`), em `ORDEN` (`test_estructura.py`) e em [arquitetura.md](arquitetura.md).

## Coluna nova numa tabela

1. Siga «Como mudar uma tabela» em [banco.md](banco.md).
2. Leia e devolva a coluna na área dona da tabela. Para um produto: `_leer` e `ficha` em `servidor/catalogo/productos.py`.
3. Se a tela precisa dela sem sinal, acrescente-a em `catalogo` (`servidor/aparato/consultas.py`) e suba `FORMATO` em `web/local/almacen.js`. O aparelho então baixa tudo de novo.
4. Se um informe a mostra, siga «Fonte, coluna ou filtro novo».
5. Se a planilha a traz, acrescente o campo a `CAMPOS` do tipo, em `servidor/importar/`.

## Parâmetro novo

1. Crie a coluna em `Empresa` (receita «Coluna nova numa tabela»).
2. Em `PARAMETROS`, em `servidor/cuentas/parametros.py`, acrescente uma linha: como se lê o valor e o que ele faz, em espanhol.
3. Traduza a explicação em `servidor/idiomas/`.
4. Se desligar esconde uma tela, recuse em `_se_puede` enquanto houver algo pendente nela.
5. Se o cliente precisa ver o valor, acrescente-o a `web/pantallas/mas/empresa.js` e ao tema `administrar-opciones` da ajuda.

A tela do suporte e o texto que se copia saem sozinhos.

## Informe pronto novo

1. Acrescente uma entrada a `LISTOS`, em `servidor/informes/listos.py`. Ela só cita colunas e filtros que já existem na fonte.
2. Escolha `roles`. Escolha `si` se ele depende de uma opção da empresa.
3. Traduza nome e ajuda em `servidor/idiomas/pt.json` e `servidor/idiomas/en.json`.
4. Se `roles` não é `MUEVE`, ajuste `test_cada_papel_ve_lo_suyo`, em `servidor/pruebas/test_informes.py`.

Tela, menu, arquivo para baixar e enlace vivo saem sozinhos.

## Fonte, coluna ou filtro novo

Tudo fica em `servidor/informes/fuentes.py`.

- **Coluna:** acrescente um `Columna`, `suma` ou `cuenta` em `columnas` da fonte. Se mostra custo ou margem, ponha `costo=True`.
- **Filtro:** acrescente um `Filtro` em `filtros` da fonte. O valor entra como parâmetro: `%(nome)s`, nunca dentro do texto do SQL.
- **Fonte:** crie um `Fuente` e acrescente-o a `FUENTES`. O texto `desde` precisa filtrar por `%(empresa)s`. Crie também um informe em `LISTOS` que a use, porque os testes a montam por ele. Acrescente o nome em `test_la_guia_dice_lo_que_hay` (`servidor/pruebas/test_integrar.py`).

Depois, traduza os nomes novos em `servidor/idiomas/`. A API externa mostra a novidade sem mais mudanças.

| Se o tipo é novo | Mexa também em |
|---|---|
| Tipo de coluna | `FORMATOS` em `servidor/nucleo/planilla.py`, `ESCRIBE` em `web/pantallas/informes/hoja.js` |
| Tipo de filtro | `servidor/informes/consulta.py`, `web/pantallas/informes/filtros.js` |

CUIDADO: uma consulta que passa de 10 segundos é cortada. Meça a fonte nova com muitos movimentos.

## Tipo de importação novo

1. Crie `servidor/importar/<tipo>.py` com `TITULO`, `CAMPOS`, `OBLIGATORIOS`, `EJEMPLO` e `leer`. Use `ventas.py` como modelo.
2. `leer` devolve pelo menos `correctos`, `problemas` e, se gravou, `hecho`. Sem `grabar`, não escreve nada.
3. Grave estoque com `documentos` (`servidor/importar/comun.py`), que passa por `motor.registrar`. Não escreva saldo.
4. Acrescente o módulo a `TIPOS`, em `servidor/importar/tipos.py`. O envio pela API e o guia já funcionam.
5. Em `web/pantallas/mas/importar.js`, acrescente a opção `trae(…)` e as entradas em `RESUMEN`, `IMPORTA` e `HECHO`. Se o tipo tem data, acrescente-o à condição de `cajaFecha`.
6. Acrescente o tipo em `test_la_guia_dice_lo_que_hay` e traduza os textos.

## Texto novo e tradução

O texto em espanhol é a chave. Não há códigos de mensagem.

1. Escreva o texto em espanhol no código:

| Onde | Como |
|---|---|
| Web | `t('Falta el nombre.')`, com aspas simples |
| Web, com um número | `varios(n, 'producto', 'productos')` |
| Web, com um nó no meio | `tn('Están en {documentos}.', { documentos })` |
| Servidor, erro | `Aviso("Falta el motivo.")` |
| Servidor, com partes que mudam | `t("Solo quedan {n} de {nombre}.", n=…, nombre=…)` |

2. Acrescente a tradução em `web/idiomas/pt.json` e `en.json`, ou em `servidor/idiomas/pt.json` e `en.json`.
3. Se apagou um texto, apague a tradução.
4. Rode `servidor.pruebas.test_idiomas`. Ele acusa o que falta, o que sobra, um campo `{x}` diferente e um ponto final diferente.

Não traduza o que a pessoa escreveu: nomes, notas, categorias.

## Tema novo na ajuda

O formato está em `ayuda/README.md`.

1. Escreva o tema em `ayuda/es/`, no arquivo da parte do app.
2. Escreva o mesmo tema em `ayuda/pt/` e `ayuda/en/`, no arquivo de mesmo nome e com o mesmo `id`.
3. Copie cada botão e cada mensagem como o app mostra naquele idioma.
4. Rode `servidor.pruebas.test_documentacion`.

Se você muda o nome de um botão, esse teste diz quais temas ficaram velhos.

## Ensinar o consultor

| Quando | Faça |
|---|---|
| Não entende uma pergunta de como se faz algo, ou de um informe | Acrescente a frase a `preguntas` do tema, em `ayuda/`, no idioma dela. Basta isso |
| Não conhece uma palavra sobre um produto, como «bodeguear» | Acrescente-a à linha certa de `VOZ`, em `servidor/consultor/palabras.py` |
| Uma palavra comum atrapalha a busca do produto | Acrescente-a a `VACIAS` ou `GENERICAS`, no mesmo arquivo |
| Um informe pronto deve responder perguntas | Escreva o tema com a linha `informe` e uma entrada em `DE_INFORME`, em `servidor/consultor/respuestas.py` |
| Um dado novo de um produto | Uma linha em `VOZ`, outra em `REGLAS` e uma função em `_RESPUESTAS` |

`test_cada_pregunta_de_la_ayuda_encuentra_su_tema` recusa duas frases iguais em temas diferentes.

## Idioma novo

1. Acrescente o código a `IDIOMAS` e à função `usar`, em `servidor/nucleo/idioma.py`. O código tem duas letras.
2. Acrescente-o a `IDIOMAS` e a `region`, em `web/base/idioma.js`.
3. Crie `servidor/idiomas/<código>.json`, `web/idiomas/<código>.json` e a pasta `ayuda/<código>/`, com tudo traduzido.
4. Acrescente o código às listas de idiomas em `servidor/pruebas/test_idiomas.py` e `servidor/pruebas/test_documentacion.py`.
5. Acrescente os títulos de coluna desse idioma a `CAMPOS`, nos arquivos de `servidor/importar/`.
6. Se o idioma tem acentos novos, acrescente-os a `LIMPIO` e `SIN_TILDES`, em `servidor/nucleo/base.py`. A busca os ignora por ali.
7. Confira o separador da fórmula do Google Sheets em `web/pantallas/informes/informe.js`.

Números e moeda não mudam com o idioma. Seguem sempre o formato do Chile.

## Versão nova e publicação

1. Mude `VERSION` em `servidor/nucleo/version.py` e o título do `README.md`.
2. Rode todos os testes, `makemigrations --check` e o ruff.
3. Faça commit e push na `main`.
4. No servidor, rode `bodega atualizar`. Ele faz um backup, baixa o código, monta a imagem e religa. O app para por alguns segundos.
5. Abra o app e confira a versão no rodapé.

O contêiner roda `migrate` antes de ligar. Os celulares recebem um `sw.js` novo e recarregam na próxima troca de tela (`web/marco/version.js`).

CUIDADO: um aparelho sem sinal pode ficar dias com a versão velha e depois enviar a fila. Não mude o formato do `POST /api/documentos` sem aceitar também o formato anterior.
