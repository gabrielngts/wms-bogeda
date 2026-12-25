# Produtos

## Buscar um produto
id: productos-buscar
pantalla: productos
quien: ADMIN, BODEGA, CONSULTA
preguntas: Como busco um produto? | Quanto me resta de alguma coisa? | Onde vejo o preço de um produto? | Em que prateleira está a mercadoria? | Não acho um produto na lista

Serve para saber quanto há de um produto, quanto custa e onde está.

1. Abra **Produtos**.
2. Digite uma parte do nome, o SKU ou a categoria. Você também pode ler o código de barras.
3. Para encurtar a lista, toque em **Abaixo do mínimo** ou **Sem estoque**.
4. Toque no produto para abrir a ficha. No alto está o que você pode vender no seu depósito.
5. Se há algo reservado, vencido, a chegar ou em outro depósito, **Onde está** mostra à parte.

- Se não aparece, toque em **Todos**. O app lembra o último filtro que você usou.
- Se também não está ali, procure em **Desativados**.
- O código de barras se digita inteiro. Uma parte não o encontra.

## Criar um produto
id: productos-crear
pantalla: productos
quien: ADMIN, BODEGA
preguntas: Como adiciono um produto novo? | Como crio um item? | Que dados preciso para criar um produto? | Chegou mercadoria que não está na lista

Serve para pôr na lista algo que você vende ou usa. Só o nome é obrigatório.

1. Abra **Produtos** e toque em **Novo**.
2. Escreva o **Nome**.
3. Leia o **Código de barras** ou digite. Se não tem, deixe vazio.
4. Se você é administrador, escreva o **Preço de venda, com IVA**.
5. Escreva quantos há agora no seu depósito. Em **Custo sem IVA**, o que cada um custa para você.
6. Abra **Mais dados** se quer pôr a categoria, o fornecedor ou o mínimo.
7. Toque em **Salvar**.

- Se aparece **Já existe**, toque em **Ver o que existe** para não ter o produto duas vezes.
- Se diz «O código 7800001000019 já é de Óleo.», esse código está em outro produto. Confira lá.
- Se você marca **Tem vencimento**, o app não pergunta quanto há. Registre depois com uma entrada, que pede o lote.
- Sem sinal não dá para criar um produto. Espere o sinal voltar.

## Pôr vários códigos de barras ou o código da caixa
id: productos-codigos
pantalla: productos
quien: ADMIN, BODEGA
preguntas: Como adiciono outro código de barras? | Como ponho o código da caixa? | A caixa tem um código diferente do da unidade | O mesmo produto vem com dois códigos | Quero que ao ler o fardo entrem 12

Serve para o leitor reconhecer a unidade, a caixa e qualquer outro código do mesmo produto.

1. Abra **Produtos**, toque no produto e toque em **Editar**.
2. Toque em **Adicionar outro código**.
3. Leia o código ou digite.
4. Em **traz**, escreva `1` se é o produto solto, ou `12` se é uma caixa de 12.
5. Toque em **Salvar**. A partir de agora, ao ler a caixa entram todas as unidades dela.

- Se você lê um código que não está registrado, o app mostra **Código novo**. Toque em **Adicionar a um que já existe** e escolha o produto.
- Se diz «O código 7800001000019 já é de Óleo.», tire-o primeiro desse produto.
- Se diz «Revise quantas unidades traz cada código.», escreva um número maior que zero.

## Imprimir etiquetas com código de barras
id: productos-etiquetas
pantalla: mas/etiquetas
quien: ADMIN, BODEGA
preguntas: Como imprimo etiquetas? | Como faço o código de barras de um produto que não traz? | Que impressora de etiquetas serve? | Posso pôr o preço na etiqueta? | Como etiqueto tudo o que chegou?

Serve para colar em cada produto uma etiqueta que o seu leitor entende, com o nome e o preço.

1. Abra **Etiquetas**. No celular, fica dentro de **Mais**.
2. Leia ou busque cada produto. Com os botões de menos e mais você diz quantas quer.
3. Em **Tamanho**, escolha o rolo da sua impressora ou a **Folha carta com 30 etiquetas de 67 × 25 mm**.
4. Marque **Com o preço** se o quer na etiqueta.
5. Olhe **Assim ficam** e toque em **Imprimir**.
6. Na janela que abre, escolha a impressora, escala 100 % e sem margens.

- Se o produto não tem código de barras, a etiqueta usa o SKU dele. O seu leitor entende igual.
- Para etiquetar o que chegou, abra essa entrada em **Documentos** e toque em **Imprimir etiquetas**.
- Se diz «O código não cabe ou tem letras que um leitor não entende. Sai sem barras.», escolha um tamanho maior ou ponha um código mais curto.

## Pôr o mínimo, o máximo e a localização
id: productos-minimo
pantalla: productos
quien: ADMIN, BODEGA
preguntas: Como faço para avisar quando resta pouco? | Como ponho um estoque mínimo? | Para que serve o máximo? | Como anoto em que corredor ou prateleira está? | Como mudo a localização de um produto?

Serve para o app avisar quando comprar e dizer onde está cada coisa. Cada depósito tem os seus próprios dados.

1. Se você tem vários depósitos, escolha um no alto da tela.
2. Abra **Produtos**, toque no produto e toque em **Editar**.
3. Em **Localização**, escreva o corredor e a prateleira, como `A-03`.
4. Em **Mínimo**, escreva com quantos você quer o aviso.
5. Em **Máximo**, escreva até quantos repor.
6. Toque em **Salvar**.

- Se diz «O máximo não pode ser menor que o mínimo.», corrija um dos dois.
- Se resta pouco e não há aviso, veja se vem uma compra a caminho. O que está a chegar também conta.
- Para não receber mais o aviso, apague o mínimo.

## Ver o histórico de um produto
id: productos-historial
pantalla: productos
quien: ADMIN, BODEGA, CONSULTA
preguntas: Por que mudou o estoque de um produto? | Onde vejo as entradas e saídas de um produto? | Quando chegou pela última vez? | O estoque não bate e quero saber por quê

Serve para ver tudo o que entrou e saiu de um produto, quem registrou e quanto ficou.

1. Abra **Produtos** e toque no produto.
2. Toque em **Histórico de movimentos**. O mais novo está no alto.
3. Olhe a quantidade: com `+` entrou, com `−` saiu.
4. Embaixo diz quantas ficaram nesse depósito depois do movimento.
5. Toque em uma linha para abrir o documento dela. Com permissão de só consulta, não abre.

- Se diz «Sem movimentos», o produto ainda não entrou nem saiu.
- Para ver vários produtos de uma vez, abra o relatório **Movimentos**.

## Ajustar a quantidade de um produto
id: productos-ajustar
pantalla: productos
quien: ADMIN, BODEGA
preguntas: Como corrijo o estoque? | O app diz uma quantidade e no depósito há outra | Como dou baixa em algo que quebrou? | Falta mercadoria e quero acertar o número | Por que não vejo a opção de ajustar?

Serve para deixar no app a quantidade que há de verdade, com o motivo.

1. Conte o produto no depósito.
2. Abra **Produtos**, toque no produto e toque em **Ajustar: a quantidade não confere com a real**.
3. Se o app pede, escolha o **Depósito** e o **Lote**.
4. Em **Há de verdade**, escreva o total que você contou, não a diferença.
5. Em **Por quê?**, marque o motivo.
6. Toque em **Deixar em …**.

- Se você não vê a opção, o seu usuário não pode ajustar. Quem permite é a opção **O perfil Depósito pode ajustar**, que o suporte liga.
- Se diz «O estoque de Óleo mudou de 10 para 8 enquanto você ajustava. Revise e confirme de novo.», alguém acabou de registrar algo. Confira a quantidade e confirme.
- Para corrigir muitos produtos, faça uma contagem em **Contar**.
- Sem sinal não dá para ajustar. Espere o sinal voltar.

## Desativar ou recuperar um produto
id: productos-desactivar
pantalla: productos
quien: ADMIN, BODEGA
preguntas: Como apago um produto? | Como elimino algo que não vendo mais? | Quero tirar um produto da lista | Como recupero um produto que desativei?

Serve para tirar das listas o que você não vende mais. Um produto não se apaga, e o histórico dele continua.

1. Abra **Produtos**, toque no produto e toque em **Editar**.
2. No fim da tela, toque em **Desativar este produto**.
3. Confirme com **Desativar**.

- Se diz «Ainda há estoque. Zere antes de desativar.», registre uma saída ou um ajuste.
- Se diz «Está em um pedido, uma compra ou uma contagem que continua aberta.», feche ou anule primeiro.
- Para recuperá-lo, toque em **Desativados** na lista, abra e toque em **Editar**. No fim está **Reativar este produto**.

## Controlar lote e vencimento
id: productos-vencimiento
pantalla: productos
quien: ADMIN, BODEGA
preguntas: Como controlo a data de vencimento? | Como faço para avisar o que está para vencer? | Onde ponho o lote? | Vendo alimentos e preciso saber quando vencem | Por que não aparece a opção de vencimento?

Serve para anotar a data de cada lote. Ao vender, o app tira primeiro o que vence antes.

1. Peça ao suporte que ligue **Usar lotes e vencimento**. Faz-se uma só vez.
2. Abra **Produtos**, toque no produto e toque em **Editar**.
3. Marque **Tem vencimento** e toque em **Salvar**.
4. Ao registrar uma entrada, escreva o **Lote nº** ou a data em **Vence**. Basta um, mas sem data não há aviso.
5. Para ver o que vence em breve, abra **Produtos** e toque em **A vencer**.

- Se diz «O lote L-204 de Óleo já existe com outro vencimento.», confira a data na embalagem.
- Se diz «Ainda há lotes com estoque. Zere-os antes de tirar o vencimento.», tire ou ajuste esses lotes primeiro.
