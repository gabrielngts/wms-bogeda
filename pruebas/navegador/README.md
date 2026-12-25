# Provas no navegador

Usam o app como uma pessoa usa: um Chrome de verdade, no PC e no celular, com e sem sinal. Completam os testes do servidor (`python manage.py test`), que não veem a tela.

## O que precisa

- O app instalado neste computador, com a `.venv` e o banco (veja o [README do app](../../README.md)).
- Node 20.12 ou mais novo.
- Google Chrome. Sem ele, rode `npx playwright install chromium` e use `NAVEGADOR=chromium`.

Uma vez só, nesta pasta:

```
npm install
```

## Rodar

**1. Ligar o servidor**, na pasta do app, com `DESARROLLO=1` no `.env`. No Windows o Python fica em `.venv\Scripts\python.exe`, no Linux em `.venv/bin/python`:

```
.venv\Scripts\python.exe manage.py runserver 127.0.0.1:8200 --noreload
```

**2. Rodar as provas**, nesta pasta:

```
node corre.js                    todas
node corre.js salida conteo      só estas
node corre.js salida --detalle   mostra também o que passou
node corre.js medidas --fotos    guarda as telas em fotos/
node corre.js --sin-traducir     lista o texto que ninguém traduziu
```

Só aparece o que falhou, e um resumo. Se algo falhou, o comando sai com código 1. Se um cenário quebra no meio, a tela daquele momento fica em `fotos/<cenário>/falla-1.png`.

| Variável | Para |
|---|---|
| `URL_APP` | Outro endereço. Padrão: `http://127.0.0.1:8200` |
| `PYTHON` | Outro Python, se não há `.venv` |
| `NAVEGADOR` | Outro navegador: `chromium`, `msedge` |

CUIDADO: os cenários criam dados, e um deles tenta ataques. Por isso só aceitam `127.0.0.1` ou `localhost`. Cada um cria a sua empresa de exemplo com `manage.py demo`, e ela fica no banco. Use um banco de desenvolvimento.

## O que cada cenário protege

| Cenário | Protege |
|---|---|
| `entrada` | Leitor, caixa com quantidade, fatura repetida, lotes, código novo, mercadoria vencida |
| `salida` | Quantidade, preço, motivos, lote, lista pela metade, devolução, anulação, rede lenta |
| `pedidos` | Preparar, entregar uma parte, receber com quebradas, mudar, anular, atrasados |
| `stock` | Traslado e ajuste, também quando outra pessoa mexe no mesmo produto |
| `productos` | Criar, nome repetido, editar ao mesmo tempo que outra pessoa, busca |
| `conteo` | Contagem com lotes, entre duas pessoas, de outra bodega, e anular o que já se contou |
| `sin-senal` | Trabalhar sem rede: o aparelho e o servidor chegam ao mesmo estoque |
| `cola` | O que o servidor recusa depois: explica, deixa corrigir ou descartar, e pede o PIN |
| `consultor` | Perguntar, escolher entre parecidos, seguir a conversa, e que nada se inventa |
| `comprar` | Do informe *Reponer* à compra por fornecedor, e a mensagem de WhatsApp |
| `etiquetas` | Etiquetas: quantidade, tamanho, preço, e barras que um leitor entende |
| `importar` | Contatos, compras, vendas e produtos, de arquivo ou de tabela colada |
| `informes` | Filtros, ordem, períodos, baixar, imprimir, informes próprios, o que vê cada papel |
| `integraciones` | Chaves, API e enlace vivo: o que cada chave pode, e revogar |
| `cuenta` | Contatos, empresa, clave, duas abas com pessoas diferentes, sair, conta nova |
| `marco` | Rodapé do suporte, menu, atalhos, e o que o aparelho lembra |
| `soporte` | Os parâmetros: a chave, o texto, o erro com a linha, e que o cliente não muda |
| `recuerdo` | A conta lembra idioma, cores, bodega e o último que abriu, também em outro aparelho |
| `seguridad` | Outra empresa, números absurdos, entrega repetida, papéis, CSRF, HTML nos textos |
| `idiomas` | Vender e contar em espanhol, português e inglês, com e sem sinal |
| `medidas` | Nada cortado nem fora da tela, de 320 a 1440 px, nos três idiomas |
| `botones` | Aperta todos os botões de todas as telas: nenhum dá erro de JavaScript |

Em todos, um erro de JavaScript na página é uma falha.

## Os arquivos

- `corre.js`: cria a empresa, roda cada cenário no seu processo e resume.
- `base.js`: abre o navegador, entra na conta, confere (`ok`) e fecha tudo.
- `pasos.js`: o que se repete entre cenários, como registrar ou abrir um pedido, e os códigos dos produtos de exemplo.
- `entorno.js`: a pasta do app, o Python e o endereço permitido.
- `copia.js` e `traduccion.js`: só para `--sin-traducir`. Ligam uma cópia do app com cada tradução entre marcas invisíveis e acham o que está fora delas.

## Escrever um novo

Crie `escenarios/<nome>.js`, em espanhol e sem acento. Ele já entra na lista sozinho.

```js
// Uma linha que diz o que este cenário protege.
const { abrir, ana, ok, correr } = require('../base');
const { CODIGO, producto, registrar } = require('../pasos');

async function venderUno(p) {
  const antes = await producto(p, 'aceite');
  await p.ir('salida');
  await p.leer(CODIGO.aceite);
  await registrar(p);
  const despues = await producto(p, 'aceite');
  ok('vender um baixa um', despues.disponible === antes.disponible - 1, [antes, despues]);
}

correr(async () => {
  const p = await abrir(ana, { ancho: 1280 });
  await venderUno(p);
});
```

- `abrir(ana)` abre no celular (390 px); com `{ ancho: 1280 }`, no PC. `ana` é administradora e `luis` é da bodega.
- A página traz `ir`, `leer`, `texto`, `api`, `espera` e `foto`. O resto é do [Playwright](https://playwright.dev/docs/api/class-page).
- O terceiro valor de `ok` só aparece se falhar: ponha ali o que ajuda a entender.
- Confira o efeito, como o estoque pela API, e não só o que a tela diz.
- Uma função por assunto, com nome. O cenário não depende de outro nem de datas fixas: use `fecha(dias)`.
