# Colocar o Bodega na internet

No fim você tem um endereço com HTTPS que abre no celular, com câmera e uso sem sinal funcionando. Leva uns 15 minutos. Não precisa comprar domínio para começar.

## 1. Criar o servidor

Qualquer provedor que dê um **Ubuntu 24.04** com IP público serve. O instalador foi feito para o caso mais simples: máquina vazia, só para o Bodega.

- **Tamanho:** 1 vCPU e 1 GB de memória bastam para o teste e os primeiros clientes. O app parado usa uns 160 MB.
- **Lugar:** Santiago, se o provedor tiver. Quanto mais perto, mais rápido.
- **Backup do provedor:** ligue. O backup do Bodega fica dentro do próprio servidor. Se a máquina se perder, só o do provedor salva.
- **Firewall do provedor:** se houver, libere as portas 22, 80 e 443.

## 2. Instalar

No Windows, abra o PowerShell, troque o IP e entre com a senha que o provedor mostra:

```
ssh root@IP-DO-SERVIDOR
```

Lá dentro:

```
curl -fsSL https://raw.githubusercontent.com/gabrielngts/wms-bogeda/main/instalar.sh | bash
```

No fim aparece um **endereço de convite**. Abra e crie a sua conta. O endereço do app é algo como `https://203-0-113-7.sslip.io`: o sslip.io é um serviço grátis que transforma o IP em nome, e é isso que permite ter HTTPS sem domínio.

Se a página não abrir na hora, espere um minuto: o certificado está sendo emitido. Se continuar, veja o motivo com `bodega registro`.

## 3. Testar no celular

1. Abra o endereço no celular e entre na conta.
2. Instale: no Android, Chrome, menu ⋮ > *Instalar aplicación*. No iPhone, Safari, compartilhar > *Agregar a inicio*.
3. Importe uma planilha com 100 produtos, ou use os seus.
4. Ligue o modo avião. Conte os 100 produtos com a câmera. Feche e abra o app no meio.
5. Desligue o modo avião. Tudo tem que subir sozinho, uma vez só.

Deu errado? Anote o aparelho, a versão do Android ou iPhone e o que apareceu na tela.

## 4. Ligar o aviso

O servidor manda um sinal a cada 10 minutos, enquanto está tudo bem. Quando o sinal para, um serviço de fora manda um e-mail para você. Funciona até com a máquina desligada.

1. Crie uma conta grátis em [healthchecks.io](https://healthchecks.io).
2. Crie um *check* com *Period* de 10 minutos e *Grace Time* de 20 minutos.
3. Copie o endereço que ele mostra, do tipo `https://hc-ping.com/...`.
4. No servidor: `bodega aviso ENDEREÇO`.

O sinal para em três casos: o servidor caiu, o app não responde com HTTPS, ou não há backup testado das últimas 26 horas. Para saber qual, rode `bodega estado`.

Serve qualquer serviço que avise quando um endereço deixa de ser chamado. Esse endereço não leva nenhum dado do cliente.

## 5. Fechar o código

O repositório público deixa qualquer um copiar o que você quer vender. Para fechar sem o servidor perder as atualizações:

1. No servidor: `bodega chave`. Copie a linha que aparece.
2. No GitHub: *Settings > Deploy keys > Add deploy key*. Cole, sem marcar *Allow write access*.
3. No servidor: `bodega atualizar`, para ver que funciona.
4. No GitHub: *Settings > General > Danger Zone > Change visibility > Private*.

## Preparar cada cliente

1. `bodega contacto +569...`, uma vez: o app mostra ao cliente como falar com você.
2. Mande o convite e espere o cliente criar a conta.
3. Peça o código de *Instalación*, do rodapé, e rode `bodega soporte CODIGO`.
4. No app dele, como administrador, clique na versão do rodapé, escreva a chave e cole os parâmetros.

Confira o `iva` antes da primeira venda. Mudar depois vale só para o que se registrar dali em diante.

O texto dos parâmetros serve de um cliente para outro. Guarde um modelo por tipo de negócio.

## Quem pode criar conta

Só quem tem o convite. `bodega convite` mostra o endereço para mandar ao cliente. `bodega convite-novo` troca o código, e o antigo deixa de servir. Cada conta criada é uma empresa separada, que não vê as outras.

## Domínio próprio

Antes do primeiro cliente, use um domínio seu:

1. No DNS do domínio, crie um registro `A` de `app` para o IP do servidor.
2. No servidor: `bodega dominio app.seunegocio.cl`.

**Faça isso cedo.** Para o celular é outro app: tem que instalar e entrar de novo, e o que ainda não subiu no endereço antigo se perde. Antes de trocar, confira que nenhum aparelho mostra *por subir*.

## Dia a dia

| Comando | Faz |
|---|---|
| `bodega estado` | O que está ligado, disco, memória, último backup e o que está mal |
| `bodega atualizar` | Backup, baixa o código novo do GitHub e religa. O app fica fora do ar alguns segundos |
| `bodega backup` | Backup agora |
| `bodega restaurar respaldos/ARQUIVO` | Volta tudo para aquele backup. O que havia antes fica guardado noutro banco |
| `bodega senha CORREO` | Troca a senha de um usuário |
| `bodega soporte CODIGO` | De quem é o código do rodapé do app: empresa, pessoa, hora e versão. Com o da instalação, mostra a chave do dia para mudar os parâmetros |
| `bodega contacto TELEFONE` | Põe no app como o cliente fala com você: telefone, e-mail ou endereço |
| `bodega aviso ENDEREÇO` | Liga o e-mail de quando o servidor cai ou um backup falha |
| `bodega registro` | Últimas mensagens e erros. Um erro do app traz a empresa, o usuário e o código de *Sesión* do rodapé: com ele, `bodega soporte CODIGO` diz quem é |

Toda madrugada o servidor faz um backup, restaura num banco à parte e confere se o saldo bate com os movimentos. Só então o backup conta como bom. Guarda os 14 últimos em `/opt/bodega/respaldos`. O resultado fica em `/var/log/bodega.log`.

Para levar um backup para o seu PC, no PowerShell:

```
scp "root@IP-DO-SERVIDOR:/opt/bodega/respaldos/*.dump" .
```
