# Testes

Os testes do servidor estão em `servidor/pruebas/`. Usam o corredor do Django e um PostgreSQL de verdade.
O usuário do banco precisa de `createdb`, porque cada execução cria um banco temporário e o apaga no fim.

## Como rodar

Os comandos são para o Windows, na pasta do projeto. No Linux e no Mac, troque `.venv/Scripts/python.exe` por `.venv/bin/python`.

| O quê | Comando |
|---|---|
| Tudo | `.venv/Scripts/python.exe -X utf8 manage.py test` |
| Um arquivo | `.venv/Scripts/python.exe -X utf8 manage.py test servidor.pruebas.test_stock` |
| Uma classe | `.venv/Scripts/python.exe -X utf8 manage.py test servidor.pruebas.test_stock.Motor` |
| Um teste | `.venv/Scripts/python.exe -X utf8 manage.py test servidor.pruebas.test_stock.Motor.test_t05_mismo_uid` |
| Por nome | `.venv/Scripts/python.exe -X utf8 manage.py test -k lote` |

`-X utf8` evita erros de acento no console do Windows.

CUIDADO: não rode duas execuções ao mesmo tempo. As duas usam o mesmo banco temporário.

## O que cada arquivo protege

| Arquivo | O que protege |
|---|---|
| `test_stock.py` | O motor: custo, lote, negativo, anulação, devolução, ajuste, uid e vendas simultâneas |
| `test_pedidos.py` | Pedidos, compras por chegar, traslado, danificados, lotes e entregas simultâneas |
| `test_conteo.py` | Contagem com vendas no meio, várias pessoas, tolerância e fechamento |
| `test_api.py` | Sessão, PIN, freio, CSRF, papéis, isolamento por empresa, cadastro e pedidos malformados |
| `test_consultor.py` | As perguntas do dia nos três idiomas, o que cada papel pode saber, e que nada se inventa |
| `test_cuentas.py` | Os parâmetros do suporte e o que a conta lembra |
| `test_aparato.py` | Sincronização, arquivos para instalar o app, versão e código de suporte |
| `test_importar.py` | Planilhas de produtos e vendas: formatos, colunas, repetição e linhas ruins |
| `test_integrar.py` | Chaves, leitura e envio pela API externa, enlace vivo, importação de contatos e compras |
| `test_informes.py` | Os números de cada informe, quem vê o quê, SQL fechado, arquivos e informes próprios |
| `test_idiomas.py` | Nenhum texto sem tradução e nenhuma tradução sobrando |
| `test_fallas.py` | Em produção, um erro do programa fica no registro, com a quem aconteceu e sem chaves |
| `test_estructura.py` | A ordem das áreas, quem escreve saldo, quem entra em cada endereço e os imports da web |
| `test_documentacion.py` | A ajuda diz os nomes que o app usa. `docs/dev/` cita todas as áreas e tabelas |

`test_fallas.py`, `test_estructura.py` e parte de `test_idiomas.py` e `test_documentacion.py` não usam o banco. Rodam em segundos.

## Como escrever um teste

As peças comuns estão em `servidor/pruebas/base.py`.

| Peça | O que dá |
|---|---|
| `Base` | Uma empresa com bodegas, produto e os três papéis: `admin`, `luis` (`BODEGA`) e `eva` (`CONSULTA`) |
| `ConConteo` | O mesmo, com atalhos para contar |
| `ConPedidos` | O mesmo, com pedidos e lotes ligados |
| `Base.juntos` | Roda várias funções ao mesmo tempo, em threads |

- Herde de `Base` e de `TestCase`, e chame `preparar` em `setUp`.
- Use `entra`, `sale` e `doc` para mover estoque pelo motor. Não escreva em `Saldo`.
- `tearDown` confere que o saldo é a soma dos movimentos. Um teste que quebra o livro falha, mesmo que não olhe o saldo.
- Um teste de simultaneidade herda de `TransactionTestCase`, porque precisa de transações de verdade.
- Um erro corrigido ganha um teste que falha sem a correção. Dê a ele o nome da regra, em espanhol.

## Outras verificações

| Comando | O que confere |
|---|---|
| `manage.py auditoria` | No banco em uso, o saldo é a soma dos movimentos. Sai com erro 1 se não é |
| `manage.py makemigrations --check --dry-run` | Nenhuma mudança em `servidor/models.py` ficou sem migração |
| `ruff check servidor --select E4,E7,E9,F` | Imports, nomes sem uso e erros de sintaxe |

Os comandos de `manage.py` levam o mesmo prefixo da primeira tabela.
O ruff não está em `requirements.txt`, porque o app não precisa dele. Instale-o à parte: `pip install ruff`.

## No GitHub

Cada envio para `main` roda `.github/workflows/testes.yml`, com duas partes. Se uma falha, o GitHub manda um e-mail a quem enviou.

| Parte | O que faz |
|---|---|
| `servidor` | Ruff, migrações e todos os testes do servidor, com um PostgreSQL limpo |
| `instalacao` | `pruebas/servidor.sh`: num Ubuntu vazio, roda `instalar.sh`, usa cada comando `bodega`, derruba o app, restaura um backup e muda de domínio |

CUIDADO: não rode `pruebas/servidor.sh` no seu PC nem num servidor em uso. Ele apaga o Docker da máquina.

NOTA: com o repositório privado, o GitHub cobra os minutos. O plano grátis inclui US$ 12 por mês, uns 2.000 minutos. Cada envio gasta uns 7.

## Antes de publicar

1. Rode todos os testes.
2. Rode `makemigrations --check --dry-run`.
3. Rode o ruff.
4. Rode os roteiros do navegador, se mudou algo em `web/`.
5. Siga «Versão nova e publicação» em [como-fazer.md](como-fazer.md).

## No navegador

Os testes do servidor não abrem telas. Os roteiros que usam o app num navegador estão em `pruebas/navegador/`.
O `README.md` dessa pasta explica como rodar.
