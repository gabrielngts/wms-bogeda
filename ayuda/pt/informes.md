# Relatórios

## Ver e filtrar um relatório
id: informes-ver
pantalla: informes
quien: ADMIN, BODEGA, CONSULTA
preguntas: Onde estão os relatórios? | Como vejo um relatório de outra data? | Como filtro por depósito ou categoria? | Como ordeno do maior para o menor? | Por que não vejo as vendas?

Um relatório é uma tabela pronta com os seus dados deste momento.

1. Abra **Relatórios**. No celular, está dentro de **Mais**.
2. Toque em um relatório, ou digite o nome dele em **Buscar um relatório**.
3. Mude os filtros, como **Período** ou **Categoria**. No celular, toque primeiro em **Filtros**.
4. Toque em **Consultar**.
5. Para achar uma linha, digite em **Buscar no resultado**.
6. No PC, toque no título de uma coluna para ordenar. Toque de novo para inverter a ordem. No celular, toque em **Filtros** e escolha em **Ordenar por**.

- Se diz «Nada neste relatório», tente outro período ou outros filtros.
- Se diz «Aparecem as primeiras 1.000 linhas de 3.500. Os totais contam todas.», exporte para Excel para ver todas.
- Se diz «É demais para uma só consulta. Escolha um período mais curto ou um depósito.», mude esses filtros.
- Se falta um relatório, o seu usuário não tem permissão. Os de vendas, compras e valor do estoque são do administrador.

## Exportar, imprimir ou mandar um relatório
id: informes-exportar
pantalla: informes
quien: ADMIN, BODEGA, CONSULTA
preguntas: Como passo um relatório para o Excel? | Como salvo em PDF? | Como imprimo a lista de produtos? | Como mando um relatório para o meu contador? | Como baixo uma planilha com os meus dados?

Serve para levar um relatório ao Excel, ao papel ou a outra pessoa, com os filtros que ele tem agora.

1. Abra o relatório em **Relatórios**, ponha os filtros e toque em **Consultar**.
2. Toque em **Exportar**.
3. Para baixar uma planilha, escolha **Excel**.
4. Para papel ou PDF, escolha **Imprimir ou salvar em PDF**. Na janela que se abre, escolha a impressora ou salvar como PDF.
5. Para mandar a alguém que usa o app, copie o endereço do navegador. Ele já leva os filtros.

- Quem abre o endereço entra com o seu usuário e precisa de permissão para esse relatório. A quem não usa o app, mande o arquivo.
- Um relatório próprio só você vê. O endereço dele não serve a outra pessoa.
- Ao imprimir saem até 1.000 linhas. Se há mais, use **Excel**.
- Se diz «São 25.000 linhas e um arquivo leva até 20.000. Escolha um período mais curto ou um depósito.», mude os filtros e exporte por partes.

## Criar o meu próprio relatório e juntar linhas
id: informes-propio
pantalla: informes
quien: ADMIN, BODEGA
preguntas: Como faço o meu próprio relatório? | Como ponho ou tiro colunas? | Como vejo as vendas por categoria? | Como somo as linhas iguais? | Como apago um relatório que salvei?

Serve para partir de um relatório pronto, escolher as colunas e salvar com outro nome.

1. Em **Relatórios**, abra o que mais se parece com o que você busca.
2. Toque em **Personalizar**.
3. Marque as colunas que você quer. As setas mudam a ordem.
4. Marque **Juntar as linhas iguais** para somá-las. Para ver uma linha por categoria, tire o produto e o SKU, e deixe **Categoria**.
5. Para testar sem salvar, toque em **Só ver**.
6. Para salvar, toque outra vez em **Personalizar**, escreva um **Nome** e toque em **Salvar**.
7. Ele fica em **Meus**. Só você o vê.

- Se diz «Você já tem um relatório com esse nome.», escreva outro.
- Para mudar um seu, abra, toque em **Personalizar** e depois em **Salvar**. Para fazer uma cópia, toque em **Salvar outro**.
- Para apagar, abra, toque em **Personalizar** e depois em **Apagar este relatório**. Os seus dados não mudam.

## O que tenho que comprar?
id: informes-que-comprar
pantalla: informes/reponer
quien: ADMIN, BODEGA, CONSULTA
informe: reponer?orden=disponible
preguntas: O que tenho que comprar? | O que falta no depósito? | O que peço ao fornecedor? | Que produtos estão acabando? | Quanto tenho que repor?

O relatório **Repor** mostra os produtos que chegaram ao mínimo e quanto pedir de cada um.

1. Abra **Relatórios** e toque em **Repor**.
2. Olhe **Pedir**: é o que falta para chegar ao máximo. Sem máximo, o app usa o dobro do mínimo.
3. Compare com **Saiu em 30 dias** para ver se essa quantidade basta.
4. Olhe **A chegar**: é o que você já comprou. **Pedir** já desconta isso.
5. Toque no botão **Pedir**. O app monta um grupo para cada fornecedor e depósito.
6. Toque em **Criar compra**. Revise as quantidades e toque em **Deixar a chegar**.
7. Para mandar a lista, toque em **Enviar por WhatsApp**. Usa o telefone do fornecedor.

- Se falta um produto, ele não tem mínimo ou ainda há o bastante. O mínimo se põe na ficha dele.
- O grupo usa o **Fornecedor habitual** que está na ficha de cada produto.
- Se não aparecer **Criar compra**, o seu negócio não usa compras a chegar. Peça ao suporte que as ligue.

## O que vence este mês?
id: informes-que-vence
pantalla: informes/vencimientos
quien: ADMIN, BODEGA, CONSULTA
informe: vencimientos
preguntas: O que está vencendo? | O que vence este mês? | O que está para vencer? | Tenho algo vencido? | Que mercadoria preciso vender logo?

O relatório **Vencimentos** mostra, lote por lote, o que já venceu e o que vence em breve.

1. Abra **Relatórios** e toque em **Vencimentos**.
2. Em **Vence dentro de (dias)**, digite quantos dias olhar, como `30`. Toque em **Consultar**.
3. Olhe **Vence**: é a data do lote.
4. Olhe **Dias para vencer**: é o que resta. Um número negativo diz que já venceu.
5. Olhe **Quantidade**: é o que você tem desse lote. O administrador vê também **Valor ao custo**.

- Se você não vê o relatório, peça ao suporte que ligue **Usar lotes e vencimento**.
- Se falta um produto, confira se tem **Tem vencimento** marcado e se o lote dele tem data.
- O que já está em **Avariados** aparece só se você escolhe esse depósito no filtro.

## O que não vende?
id: informes-que-no-se-vende
pantalla: informes/quietos
quien: ADMIN, BODEGA
informe: quietos
preguntas: O que não vende? | Que produtos estão parados? | Que mercadoria tenho há muito tempo? | O que vale a pena liquidar?

O relatório **Sem movimento** mostra os produtos que têm estoque e não saem há tempo.

1. Abra **Relatórios** e toque em **Sem movimento**.
2. Em **Sem sair há (dias)**, digite a partir de quantos dias você quer olhar, como `60`. Toque em **Consultar**.
3. Olhe **Dias sem sair**: no alto está o que leva mais tempo parado.
4. Olhe **Estoque**: é o que você tem. O administrador vê também **Valor ao custo**, o dinheiro que está parado ali.

- Se **Última saída** está vazia, nunca saiu. Os dias se contam desde que o produto foi criado.
- Só contam como saída a venda e o consumo interno. Uma perda ou uma transferência não contam.

## O que mais sai?
id: informes-que-mas-sale
pantalla: informes/ventas_producto
quien: ADMIN
informe: ventas_producto
preguntas: O que mais sai? | O que eu mais vendo? | Qual é o meu melhor produto? | Quais são os mais vendidos?

O relatório **Vendas por produto** mostra quanto você vendeu de cada produto e quanto ele deixou.

1. Abra **Relatórios** e toque em **Vendas por produto**.
2. Escolha o **Período** e toque em **Consultar**.
3. Olhe **Venda com IVA**: no alto está o produto que mais dinheiro trouxe.
4. Olhe **Vendidas**: é a quantidade. No PC, toque nesse título para ordenar pelo que mais sai.
5. Olhe **Margem**: é a venda sem IVA menos o custo. **Margem %** diz que parte da venda fica para você.

- Se **Margem %** diz 100 %, o produto não tinha custo quando foi vendido. Escreva o custo na próxima compra dele.
- As devoluções se descontam, e o anulado não conta.
- Para ver os poucos produtos que fazem quase toda a venda, abra o relatório **ABC**.

## Com que produto ganho mais?
id: informes-que-mas-gana
pantalla: informes/ventas_producto
quien: ADMIN
informe: ventas_producto?orden=-margen
preguntas: Com que produto ganho mais dinheiro? | O que deixa mais lucro? | Qual é o produto mais rentável? | O que me convém vender?

O que mais vende nem sempre é o que mais deixa. O relatório **Vendas por produto** mostra as duas coisas.

1. Abra **Relatórios** e toque em **Vendas por produto**.
2. Escolha o **Período** e toque em **Consultar**.
3. No PC, toque no título **Margem** para ordenar. No celular, toque em **Filtros** e escolha em **Ordenar por**.
4. Olhe **Margem %**: diz que parte da venda fica para você.

- **Margem** é a venda sem IVA menos o custo. Não desconta aluguel nem salários.
- Se **Margem %** diz 100 %, o produto não tinha custo quando foi vendido.

## O que falta entregar?
id: informes-que-falta-entregar
pantalla: informes/pendientes
quien: ADMIN, BODEGA
informe: pendientes?tipo=SALIDA
preguntas: O que falta entregar? | Que pedidos tenho pendentes? | O que é preciso preparar hoje? | Que pedidos estão atrasados? | Quantos pedidos faltam?

O relatório **A entregar e a chegar** junta todos os pedidos abertos, produto por produto.

1. Abra **Relatórios** e toque em **A entregar e a chegar**.
2. Em **Tipo**, escolha **Saída** e toque em **Consultar**.
3. Olhe **Entrega**: no alto está o que se entrega primeiro.
4. Para preparar um, toque no **Documento** dele. Abre pronto para entregar.

- Para levar a lista ao depósito, toque em **Exportar** e escolha **Imprimir ou salvar em PDF**.
- Se este relatório não aparece, o seu negócio não usa pedidos. Peça ao suporte que ligue **Usar pedidos e compras a chegar**.

## O que falta chegar?
id: informes-que-falta-llegar
pantalla: informes/pendientes
quien: ADMIN, BODEGA
informe: pendientes?tipo=ENTRADA
preguntas: O que falta chegar? | Que compras não chegaram? | O que está a caminho? | O que o fornecedor ainda deve mandar?

O relatório **A entregar e a chegar** junta também as compras que você espera.

1. Abra **Relatórios** e toque em **A entregar e a chegar**.
2. Em **Tipo**, escolha **Entrada** e toque em **Consultar**.
3. Olhe **Contato** para saber a quem ligar, e **Entrega** para saber quando chega.
4. Quando chegar, toque no **Documento** dela. Abre pronto para receber.

- Uma compra sem data fica no fim.
- Se este relatório não aparece, o seu negócio não usa compras a chegar. Peça ao suporte que ligue **Usar pedidos e compras a chegar**.

## Quanto vale o meu estoque?
id: informes-cuanto-vale
pantalla: informes/valor
quien: ADMIN
informe: valor
preguntas: Quanto vale o meu estoque? | Quanto dinheiro tenho em mercadoria? | Quanto vale o meu inventário? | Quanto tenho investido no depósito?

O relatório **Valor do estoque** mostra quanto vale o que você tem, ao custo e a preço de venda.

1. Abra **Relatórios** e toque em **Valor do estoque**.
2. Desça até a última linha, **Total**.
3. Olhe **Valor ao custo**: é o que custou para você, sem IVA.
4. Olhe **Valor a preço de venda**: é o que entra se você vende tudo, com IVA.
5. Para ver uma parte, escolha **Depósito** ou **Categoria** e toque em **Consultar**.

- Um produto sem custo vale zero. O custo dele sai das compras que você registra.
- Um estoque negativo diminui o total. Corrija antes de usar o número.
- O que está em **Avariados** não conta.

## Quanto vendi ontem?
id: informes-cuanto-vendi
pantalla: informes/ventas_periodo
quien: ADMIN
informe: ventas_periodo
preguntas: Quanto vendi ontem? | Quanto vendi hoje? | Quanto já vendi este mês? | Como foi a semana? | Quanto ganhei este mês?

O relatório **Vendas por período** soma as suas vendas por dia, semana ou mês.

1. Abra **Relatórios** e toque em **Vendas por período**. Cada linha é um dia, e o mais novo está no alto.
2. Procure a linha com a data de ontem.
3. Olhe **Venda com IVA**: é o total vendido. **Venda sem IVA** é o mesmo sem o imposto.
4. Olhe **Vendas**: é quantas vendas você fez. **Vendidas** é quantas unidades saíram.
5. Olhe **Margem**: é a venda sem IVA menos o custo.
6. Para ver semanas ou meses, mude **Agrupar por**. Para outras datas, mude **Período**. Depois toque em **Consultar**.

- Se um dia não aparece, não tem vendas registradas.
- Só conta o que você registra como venda ou o que importa do seu outro sistema.
- Uma devolução se desconta no dia em que você a registra.

## Quanto perdi este mês?
id: informes-cuanto-perdi
pantalla: informes/merma
quien: ADMIN, BODEGA
informe: merma
preguntas: Quanto perdi este mês? | Quanta mercadoria quebrou? | Quanto joguei fora por vencido? | Quanto me roubaram?

O relatório **Perda** mostra o que quebrou, venceu ou se perdeu.

1. Abra **Relatórios** e toque em **Perda**.
2. Em **Período**, escolha **Este mês** e toque em **Consultar**.
3. Olhe **Motivo**: diz por que se perdeu.
4. Olhe **Saiu**: é a quantidade.
5. O administrador vê também **Custo do que saiu**. É o dinheiro perdido, e o total está na última linha.

- O que faltou ao contar não está aqui. Procure em **Diferenças de contagem**.
- O que chegou avariado em uma compra também não está aqui. O administrador vê em **Compras por fornecedor**.

## De quem eu compro?
id: informes-a-quien-compro
pantalla: informes/compras_proveedor
quien: ADMIN
informe: compras_proveedor
preguntas: De quem eu compro mais? | Quanto já comprei de um fornecedor? | Quanto gastei em mercadoria? | Que fornecedor me manda coisas com defeito?

O relatório **Compras por fornecedor** soma o que você comprou de cada um.

1. Abra **Relatórios** e toque em **Compras por fornecedor**.
2. Escolha o **Período** e toque em **Consultar**.
3. Olhe **Valor ao custo**: é o total comprado, sem IVA. No alto está de quem você mais comprou.
4. Olhe **Compras**: é quantas compras foram. **Chegaram** é quantas unidades.
5. Olhe **Avariada**: é quantas chegaram com defeito.

- Uma linha sem nome junta as compras registradas sem fornecedor.
- As compras a chegar não contam até você recebê-las.

## Quem moveu um produto?
id: informes-quien-movio
pantalla: informes/movimientos
quien: ADMIN, BODEGA
informe: movimientos
preguntas: Quem moveu um produto? | Quem tirou mercadoria do depósito? | O que um funcionário registrou hoje? | Para onde foi o que falta?

O relatório **Movimentos** mostra tudo o que entrou e saiu, com a hora e a pessoa que registrou.

1. Abra **Relatórios** e toque em **Movimentos**.
2. Escolha o **Período** e toque em **Consultar**.
3. Em **Buscar no resultado**, digite o produto ou o nome da pessoa.
4. Olhe **Registrou**: diz quem foi. **Data e hora** diz quando.
5. Olhe **Quantidade**: com `−`, saiu. **Ficou** é o que havia depois.
6. Toque no documento para ver o movimento inteiro.

- Para um só produto, abra a ficha dele e toque em **Histórico de movimentos**.
- Uma transferência sai em duas linhas: uma no depósito que entrega e outra no que recebe.
- Um documento anulado aparece junto com a sua anulação.

## Que diferenças a contagem deixou?
id: informes-diferencias-conteo
pantalla: informes/diferencias
quien: ADMIN, BODEGA
informe: diferencias
preguntas: Que diferenças a contagem deixou? | O que faltou no inventário? | O que sobrou ao contar? | Quanto dinheiro faltou na contagem?

O relatório **Diferenças de contagem** mostra o que não bateu nas contagens fechadas.

1. Abra **Relatórios** e toque em **Diferenças de contagem**.
2. Escolha o **Período** e toque em **Consultar**.
3. Olhe **Sistema**: é o que o app dizia. **Contada** é o que havia.
4. Olhe **Diferença**: com `−`, faltou. Sem sinal, sobrou.
5. O administrador vê também **Diferença ao custo**, em dinheiro.
6. Toque no documento para ver a contagem inteira.

- Se uma contagem não aparece, continua aberta, não teve diferenças ou é de outro período.
- Se um produto falta sempre, abra a ficha dele e toque em **Histórico de movimentos**.
