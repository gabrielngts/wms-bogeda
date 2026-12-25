# Importar

## Importar produtos e estoque inicial
id: importar-productos
pantalla: mas/importar
quien: ADMIN
preguntas: Como subo os meus produtos do Excel? | Como ponho o meu estoque inicial? | Tenho uma planilha com a minha mercadoria | Como passo o meu inventário para o app? | Como mudo muitos preços de uma vez?

Serve para criar ou atualizar muitos produtos de uma vez, com o que você tem de cada um.

1. Se você tem vários depósitos, escolha no alto o que recebe o estoque.
2. Abra **Importar**. No celular, está dentro de **Mais**.
3. Marque **Produtos e estoque inicial**.
4. Toque em **Escolher arquivo**. Para ver um modelo, toque em **Baixar uma planilha de exemplo**.
5. Confira **O que é cada coluna**. Só **Nome** é obrigatório.
6. Em **Revisão**, veja quantos são novos e quantos se atualizam.
7. Toque em **Importar …**.

- Se um produto já tem movimentos, o estoque dele não muda. Para corrigir, faça uma contagem.
- Se diz «o preço diz 1,99. Escreva sem pontos, vírgulas nem decimais», escreva `1990` na planilha.
- Se diz «Óleo tem vencimento: registre o estoque com uma entrada», faça assim, porque a entrada pede o lote.
- Para mudar muitos preços, exporte o relatório **Lista de produtos** para Excel, corrija e suba aqui.

## Importar fornecedores e clientes
id: importar-contactos
pantalla: mas/importar
quien: ADMIN
preguntas: Como subo a minha lista de clientes? | Como ponho os meus fornecedores do Excel? | Tenho os contatos em uma planilha | Eles se repetem se eu subir de novo?

Serve para criar ou atualizar muitos fornecedores e clientes de uma vez.

1. Abra **Importar** e marque **Fornecedores e clientes**.
2. Em **Quem são?**, escolha **Fornecedores** ou **Clientes**. Se a planilha já indica, deixe **O arquivo diz**.
3. Toque em **Escolher arquivo**.
4. Confira **O que é cada coluna**. Só **Nome** é obrigatório.
5. Toque em **Importar …**.

- Se um contato já existe com esse RUT ou esse nome, ele se atualiza e não se repete. Uma célula vazia não apaga nada.
- Se diz «não diz se é fornecedor ou cliente», escolha em **Quem são?**.
- Se diz «o RUT é de Distribuidora Sur e o nome é de Almacén Norte», são dois contatos diferentes. Corrija essa linha.

## Importar compras
id: importar-compras
pantalla: mas/importar
quien: ADMIN
preguntas: Como subo as notas de compra? | Como registro muitas compras juntas? | Posso importar a mesma nota duas vezes? | Subi duas vezes a mesma planilha de compras

Serve para registrar compras que já chegaram. Cada nota fica como uma entrada.

1. Abra **Importar** e marque **Compras recebidas**.
2. Em **De que dia são?**, escolha a data. Pode ser dos últimos 30 dias.
3. Toque em **Escolher arquivo**.
4. Confira **O que é cada coluna**. **Código ou SKU** e **Quantidade** são obrigatórios.
5. Se uma linha tem um problema, a nota inteira fica de fora. Corrija e escolha o arquivo outra vez.
6. Em **Revisão**, veja as compras, as unidades e o **Total sem IVA**.
7. Toque em **Registrar …**.

- Uma linha sem **Nota Nº** vai sozinha. Se ela ficou de fora, importe depois outro arquivo só com essas linhas.
- Se diz «nota já foi registrada.», essa nota do mesmo fornecedor não entra outra vez. Toque em **São outras compras, com os mesmos números** só se de verdade são outras.
- Se diz «não existe o código ACE01», crie primeiro o produto.
- Se diz «não há fornecedor com o RUT 76543210-3. Importe-o primeiro», crie-o em **Fornecedores e clientes**.
- Se diz «Óleo chegou vencido: registre com uma entrada», faça isso em **Entrada**.

## Importar as vendas do dia
id: importar-ventas
pantalla: mas/importar
quien: ADMIN
preguntas: Como desconto o que vendi no caixa? | Vendo com outro sistema, como baixo o estoque? | Como subo as vendas do dia? | Posso pôr os recibos de ontem? | O que acontece se eu subir as vendas duas vezes?

Serve para descontar do estoque o que você vendeu com outro sistema, como o caixa.

1. Abra **Importar** e marque **Vendas do dia**.
2. Em **De que dia são?**, escolha a data. Pode ser dos últimos 30 dias.
3. Toque em **Escolher arquivo**.
4. Confira **O que é cada coluna**. **Código ou SKU** e **Quantidade vendida** são obrigatórios.
5. Se há linhas com problemas, corrija na planilha e escolha o arquivo outra vez.
6. Em **Revisão**, veja as unidades e o total. Toque em **Descontar …**.

- Se diz «Estas vendas já foram importadas.», o mesmo arquivo não desconta duas vezes. Toque em **São outras vendas, com os mesmos números** só se de verdade são outras.
- Se algumas linhas ficaram de fora, importe outro arquivo só com essas linhas. O arquivo inteiro, já corrigido, desconta tudo outra vez.
- Se diz «Você já importou vendas deste dia: Saída 5. Se este arquivo é o mesmo corrigido, deixe só as linhas que faltavam.», tire do arquivo as vendas que já descontou.
- Se diz «3 produtos ficam abaixo de zero. A importação segue e fica a revisar.», falta registrar uma compra ou contar esses produtos.
- Se avisa que um produto foi contado nesse dia ou depois, tire do arquivo o que você vendeu antes da contagem.

## Comparar uma planilha com o estoque
id: importar-comparar
pantalla: mas/importar
quien: ADMIN
preguntas: Como comparo o meu Excel com o app? | A minha planilha confere com o estoque? | Que produtos não conferem com o meu inventário? | Como confiro sem mudar nada? | Tenho outro sistema e quero ver as diferenças

Serve para saber o que confere e o que não entre a sua planilha e o app. Só olha: não muda nada.

1. Escolha em cima o depósito que quer comparar.
2. Abra **Importar** e marque **Só comparar**.
3. Toque em **Escolher arquivo**. A planilha precisa de **Código ou SKU** e **Quantidade**.
4. Olhe quantos há em **Conferem**, **Não conferem**, **Só na planilha** e **Só no app**.
5. Para guardar a lista completa, toque em **Baixar em Excel**.

- A diferença é o que há no app menos o que diz a planilha.
- **Só na planilha** são códigos que o app não conhece. Veja se estão mal escritos ou se falta criar o produto.
- Para corrigir o estoque, conte esses produtos em **Contar**.

## Colar uma tabela e conferir as colunas
id: importar-columnas
pantalla: mas/importar
quien: ADMIN
preguntas: Posso colar uma tabela copiada do Excel? | O app não reconhece as minhas colunas | Como digo o que é cada coluna? | Por que há linhas com problemas? | Não entraram todas as linhas da minha planilha

Serve para o app entender a sua planilha, com os títulos que ela tiver. Nada se grava até você tocar no botão final.

1. No Excel ou no Google Sheets, copie a tabela com os títulos.
2. Em **Importar**, marque o que ela traz e cole onde diz **Ou cole aqui a tabela copiada do Excel**.
3. Se você escolheu um arquivo com várias abas, escolha uma em **Aba**.
4. Em **O que é cada coluna**, corrija o que estiver errado. Se um dado não está, escolha **não vem**.
5. Abra a lista de linhas com problemas. Cada uma diz o número e o motivo.
6. Corrija essas linhas na sua planilha e cole outra vez. Uma linha com problemas não se importa.

- Se diz «Falta dizer qual coluna é: Quantidade.», escolha essa coluna na lista.
- Se diz «Não encontrei os títulos das colunas. A primeira linha deve dizer o que é cada uma.», ponha os títulos e copie de novo.
- Se diz «É um Excel antigo (.xls). Abra e salve como .xlsx.», faça isso no Excel e escolha o arquivo novo.
- Se diz «São linhas demais. Separe em arquivos de 5.000 linhas.», suba por partes.
